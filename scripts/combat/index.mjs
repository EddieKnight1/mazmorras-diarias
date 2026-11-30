// Combate (v0.7.0): integración con Midi-QOL y el plan B del módulo.
//
// main.mjs llama a initCombat(ctx) en "init" (ajustes) y usa lo que devuelve:
//   - useMidi()                     ¿resuelve Midi-QOL los ataques y conjuros?
//   - npcAttack(...)                ataque de la IA con Midi (o null → plan B)
//   - npcRiders(...)                efectos secundarios de los ataques de la IA (plan B y reglas de texto)
//   - pcAttackResolved(...)         maestrías y Hostigar (Vex) tras un ataque de un PJ (plan B; con Midi lo envía el cliente)
//   - turnStart(...)                caducidad de Debilitar, Ralentizar y Hostigar al empezar el turno del atacante
//   - activityEffects(...)          efectos de una actividad sobre un objetivo (salvaciones sin daño, plan B)
//   - handleRequest(userId, data)   peticiones dg.combat (daño directo, maestrías desde el cliente con Midi)
//   - clientInit()                  hooks del cliente (economía de acciones, crítico del daño extra, Midi)
//   - api                           game.modules.get(MOD).api.combat
// ctx: funciones internas de main.mjs (visión, estados, daño, chat, registro, rejilla…).

import * as P from "./pure.mjs";
import { midiStatus, useMidi, midiConfig, npcAttackMidi, registerMidiClientHooks, registerAiRollGuard, aiRollOf, beginAiRoll, endAiRoll } from "./midi.mjs";
import RIDERS from "../rules/rider-rules.js";
import { Prompts, ownerUserOf } from "./prompt.mjs";
import * as G from "../rules/generic.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
const DAMAGE_ES = { acid: "ácido", bludgeoning: "contundente", cold: "frío", fire: "fuego", force: "fuerza", lightning: "relámpago", necrotic: "necrótico",
  piercing: "perforante", poison: "veneno", psychic: "psíquico", radiant: "radiante", slashing: "cortante", thunder: "trueno" };

export function initCombat(ctx) {
  const MOD = ctx.MOD;
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };

  // v1.1.0: preguntas a los jugadores con plazo (salvaciones, ataques de oportunidad, reparto del loot).
  const prompts = new Prompts({ MOD, game: () => game, net: () => ctx.net?.(), addEvent: (e) => ctx.addEvent(e) });

  /* ======================= Ajustes ======================= */
  const reg = (key, data) => game.settings.register(MOD, key, { scope: "world", config: true, ...data });
  reg("midiMode", {
    name: "Integración con Midi-QOL", hint: "Automático: si Midi-QOL está activo, resuelve los ataques de la IA (con las reacciones de los jugadores) y los de los jugadores; el módulo deja de aplicar ese daño. Sin Midi: plan B del módulo (como en la 0.6.2).",
    type: String, default: "auto", choices: { auto: "Automático (usar Midi-QOL si está activo)", off: "No usar Midi-QOL (plan B)" }
  });
  reg("economyMode", {
    name: "Economía de acciones de los PJ en combate", hint: "Una acción (con los ataques de Ataque adicional), una acción adicional y una reacción. Avisar: pregunta antes de pasarse y lo anota en el chat. Bloquear: no deja. Fuera de su turno solo reacciones.",
    type: String, default: "soft", choices: { soft: "Avisar y preguntar", strict: "Bloquear", off: "Sin control" }
  });
  reg("npcOpenDoors", {
    name: "Los hostiles abren puertas", hint: "Una puerta cerrada (no atrancada) entre el hostil y su objetivo: la abre al llegar a ella (una por turno). Inteligentes: Inteligencia 5 o más y no bestias, cienos ni plantas.",
    type: String, default: "smart", choices: { smart: "Solo los inteligentes", all: "Todos", none: "Ninguno" }
  });
  reg("masteryAuto", { name: "Maestrías de arma automáticas (PJ)", hint: "Derribar, Debilitar, Hostigar, Ralentizar, Empujar y Rozar se aplican solas; Hender y Mella dan el ataque extra en la economía de acciones.", type: Boolean, default: true });
  // v1.1.0 (decisión del usuario, 29/11): las salvaciones de los PJ las tira el jugador en su navegador; si no responde a
  // tiempo, las tira el ejecutor.
  reg("pcSavesInBrowser", { name: "Salvaciones de los PJ en el navegador del jugador", hint: "Contra los efectos y conjuros de los hostiles, se le pide la tirada al jugador. Si no responde en el plazo, se tira sola.", type: Boolean, default: true });
  reg("pcSaveTimeoutSec", { name: "Plazo para tirar una salvación (s)", type: Number, default: 30, range: { min: 5, max: 120, step: 5 } });
  reg("keepConcentration", { name: "Mantener la concentración al volver a usar un conjuro", hint: "Si el PJ ya se concentra en ese conjuro, sus otras actividades (daño de Hex, mover la marca de Marca del cazador…) no empiezan una concentración nueva y no se pierden sus efectos. Vale para cualquier conjuro con varias actividades.", type: Boolean, default: true });
  reg("npcRiders", { name: "Efectos secundarios de los ataques de los hostiles (plan B)", hint: "Sin Midi-QOL: efectos de la actividad y salvaciones del mismo ataque. Con o sin Midi: drenajes que solo están en el texto (scripts/rules/rider-rules.js).", type: Boolean, default: true });
  reg("pcSaveEffects", { name: "Efectos de los conjuros de salvación de los PJ (plan B)", hint: "Sin Midi-QOL: el ejecutor tira la salvación de los hostiles marcados y aplica los efectos de la actividad (p. ej. Expulsar muertos vivientes, Inmovilizar persona).", type: Boolean, default: true });
  reg("pcHealAllies", { name: "Curar a aliados (plan B)", hint: "Sin Midi-QOL: la curación de un PJ a otro PJ marcado (poción administrada, Curar heridas…) la aplica el ejecutor. La propia la aplica cada uno con la tarjeta.", type: Boolean, default: true });
  reg("movementMode", {
    name: "Movimiento de los PJ en su turno", hint: "Cuenta lo que recorre cada PJ en su turno (camino real) contra su velocidad; Correr (macro «Mazmorra: correr» o una actividad llamada Correr/Dash) la duplica y levantarse de Derribado cuesta la mitad. El teletransporte no cuenta. Avisar: deja moverse y lo anota en el chat. Bloquear: no deja pasarse.",
    type: String, default: "soft", choices: { soft: "Avisar (lo anota en el chat)", strict: "Bloquear", off: "Sin control" }
  });
  reg("autoAttackMode", { name: "Modo de ataque automático (sin ventana)", hint: "Los ataques con arma de los PJ no muestran la ventana de tirada: cuerpo a cuerpo si el objetivo está al alcance; lanzada si está más lejos y el arma es arrojadiza (desventaja a larga distancia). El ataque extra de arma ligera usa el modo «mano torpe» (sin modificador al daño). No modifica las armas.", type: Boolean, default: true });
  reg("directDamage", { name: "Daño directo de los jugadores", hint: "Macro \"Mazmorra: daño directo\": el jugador marca el objetivo y pone la fórmula (Booming Blade al moverse, efectos condicionales). Lo tira y aplica GM-Servidor y queda en el chat.", type: Boolean, default: true });

  /* ======================= Utilidades ======================= */
  const combatOfToken = (tok) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tok?.id)) ?? null;
  const tokenOfActorInScene = (actor, scene) => (actor?.isToken ? actor.token : null) ?? scene?.tokens.find((t) => t.actor?.id === actor?.id) ?? null;
  const itemOf = (activity) => activity?.item ?? activity?.parent?.parent ?? null;
  const identifierOf = (item) => item?.system?.identifier ?? null;
  const isWeaponAttack = (activity, item = itemOf(activity)) => {
    if (activity?.type !== "attack") return false;
    const cls = activity.attack?.type?.classification;
    if (cls) return cls === "weapon" || cls === "unarmed";
    return item?.type === "weapon";
  };
  const isLight = (item) => !!(item?.system?.properties?.has?.("lgt") || (Array.isArray(item?.system?.properties) && item.system.properties.includes("lgt")));
  const abilityModOf = (actor, activity, item) => {
    let ab = activity?.ability ?? activity?.attack?.ability ?? null;
    if (!ab || ab === "none") {
      const fin = item?.system?.properties?.has?.("fin");
      const str = Number(actor?.system?.abilities?.str?.mod) || 0, dex = Number(actor?.system?.abilities?.dex?.mod) || 0;
      ab = fin ? (dex > str ? "dex" : "str") : activity?.attack?.type?.value === "ranged" ? "dex" : "str";
    }
    return { ability: ab, mod: Number(actor?.system?.abilities?.[ab]?.mod) || 0 };
  };
  /** Maestría que usa el actor con esta arma (la elegida en el diálogo, si la hay; si no, la del arma si la domina). */
  const masteryOf = (item, actor, rollOptions = null) => masteryInfo(item, actor, rollOptions).mastery;
  /**
   * v1.1.0 (comentario de los jugadores, 30/11: "la maestría del Estoque no se aplica"): maestría y motivo si no la hay.
   * Por la característica: si el arma no trae la maestría en sus datos (importada de DDB), se usa la de su arma base de
   * las reglas 2024 (Estoque → Hostigar…). La maestría debe estar elegida en la ficha del PJ.
   */
  function masteryInfo(item, actor, rollOptions = null) {
    const chosen = rollOptions?.mastery ?? rollOptions?.options?.mastery ?? null;
    if (chosen && P.MASTERIES.includes(chosen)) return { mastery: chosen, by: "diálogo" };
    const base = item?.system?.type?.baseItem ?? null;
    const own = item?.system?.mastery;
    const fromBase = G.baseWeaponMastery(base);
    const m = own && P.MASTERIES.includes(own) ? own : fromBase;
    const by = own && P.MASTERIES.includes(own) ? "arma" : fromBase ? "arma base (2024)" : null;
    if (!m) return { mastery: null, why: base ? `el arma base (${base}) no tiene maestría` : "el arma no tiene maestría ni arma base" };
    const known = actor?.system?.traits?.weaponProf?.mastery?.value;
    const list0 = known ? [...(known.values?.() ?? known)] : [];
    if (!base) return { mastery: null, why: "el arma no tiene arma base (system.type.baseItem)" };
    if (!list0.length) return { mastery: null, why: "el PJ no tiene maestrías elegidas en su ficha" };
    if (!list0.includes(base)) return { mastery: null, why: `el PJ no domina el arma base ${base} (domina: ${list0.join(", ")})` };
    return { mastery: m, by };
  }
  const actorFeatureIds = (actor) => list(actor?.items).filter((i) => i.type === "feat").map((i) => identifierOf(i)).filter(Boolean);
  const whisperGMs = () => game.users.filter((u) => u.isGM).map((u) => u.id);

  /** Efectos de una actividad aplicados a un actor (copias con origen). onlyOnSave: solo los marcados para salvación superada. */
  async function activityEffects(activity, targetActor, { success = false, why = "" } = {}) {
    const item = itemOf(activity);
    const refs = list(activity?.effects);
    const out = [];
    for (const ref of refs) {
      const eff = ref?.effect ?? item?.effects?.get?.(ref?._id ?? ref?.id);
      if (!eff || eff.transfer) continue;
      if (success && !ref?.onSave) continue;
      const data = eff.toObject();
      delete data._id;
      data.origin = item?.uuid ?? data.origin;
      data.transfer = false;
      data.disabled = false;
      data.flags = { ...(data.flags ?? {}), [MOD]: { ...(data.flags?.[MOD] ?? {}), applied: why || true, at: Date.now() } };
      const [made] = await targetActor.createEmbeddedDocuments("ActiveEffect", [data]);
      out.push(made?.name ?? data.name);
    }
    return out;
  }

  /* ======================= IA: ataque con Midi ======================= */
  async function npcAttack({ scene, combat, token, targetToken, pick, advantage, disadvantage }) {
    if (!useMidi(MOD)) return null;
    const attackMode = npcAttackMode(pick.activity, token, targetToken)?.mode ?? null;
    return npcAttackMidi({
      MOD, addEvent: ctx.addEvent,
      extendAiDeadline: (ms) => ctx.extendAiDeadline(combat?.id, ms),
      applyFallback: (damages) => targetToken.actor.applyDamage(damages)
    }, { token, targetToken, activity: pick.activity, advantage, disadvantage, attackMode });
  }

  /**
   * v1.0.2: modo de ataque de la IA (cuerpo a cuerpo, a dos manos, lanzada…) según la distancia al objetivo. Sin él, Midi
   * abre el diálogo de tirada con las armas arrojadizas y el ataque se queda esperando. null si el arma no tiene modos.
   */
  function npcAttackMode(activity, token, targetToken) {
    try {
      const item = itemOf(activity);
      if (!item || !token || !targetToken) return null;
      const sysModes = list(item.system?.attackModes).map((m) => m?.value ?? m).filter((m) => typeof m === "string");
      const modes = sysModes.length ? sysModes : attackModesOf(activity, item);
      if (!modes.length) return null;
      const scene = token.parent;
      const size = scene?.grid?.size ?? 100, dist = scene?.grid?.distance ?? 5;
      const distFt = P.tokenGapFt(boxOf(token, size), boxOf(targetToken, size), size, dist);
      const props = item.system?.properties;
      const has = (k) => !!(props?.has?.(k) || (Array.isArray(props) && props.includes(k)));
      const reachFt = Number(item.system?.range?.reach) || (has("rch") ? 10 : 5);
      const shield = Number(token.actor?.system?.attributes?.ac?.shield) > 0
        || list(token.actor?.items).some((i) => i.type === "equipment" && i.system?.type?.value === "shield" && i.system?.equipped);
      return P.npcAttackModeDecision({ modes, distFt, reachFt, rangeFt: item.system?.range?.value, longFt: item.system?.range?.long, shield });
    } catch (err) {
      console.warn(`${MOD} | modo de ataque de la IA`, err);
      return null;
    }
  }

  /** v1.0.2: plan B con Midi activo: Midi también envuelve rollAttack. Marca el ataque de la IA y devuelve la config. */
  function npcPlanBRoll(activity, token, targetToken, cfg, advMode) {
    const d = npcAttackMode(activity, token, targetToken);
    if (d?.mode) {
      cfg.attackMode = d.mode;
      cfg.midiOptions = { ...(cfg.midiOptions ?? {}), workflowOptions: { ...(cfg.midiOptions?.workflowOptions ?? {}), attackMode: d.mode } };
    }
    beginAiRoll(activity, { npc: token.name, target: targetToken.name, mode: d?.mode ?? null, adv: advMode, addEvent: ctx.addEvent });
    return { mode: d?.mode ?? null, done: () => endAiRoll(activity, { closeDialogs: true }) };
  }

  /* ======================= IA: efectos secundarios ======================= */
  function descriptionOf(item) {
    const orig = item?.flags?.babele?.originalPayload?.system?.description?.value ?? "";
    const tr = item?.system?.description?.value ?? "";
    return `${orig}\n${tr}`.replace(/<[^>]+>/g, " ");
  }

  /**
   * Tras un impacto de la IA: efectos de la actividad y salvaciones del mismo objeto (plan B) y drenajes del texto
   * (siempre). damageTaken = PG perdidos por el objetivo en este ataque. midi = { used, saves }.
   */
  async function npcRiders({ scene, token, targetToken, activity, damageTaken = 0, midi = null, guard = null }) {
    if (!S("npcRiders", true)) return [];
    const tActor = targetToken?.actor;
    const item = itemOf(activity);
    if (!tActor || !item) return [];
    const notes = [];
    const t0 = Date.now();
    // v1.1.0 (punto 21): guarda contra resultados tardíos (log del 30/11: Envenenado aplicado 8 h después).
    const ok = () => !guard || guard.ok();
    try {
      if (!midi?.used && ok()) {
        const made = await activityEffects(activity, tActor, { why: `${token.name}: ${item.name}` });
        if (made.length) notes.push(`efectos: ${made.join(", ")}`);
      }
      // Salvaciones del mismo ataque (otra actividad de tipo salvación del objeto). Con Midi solo si no las tiró.
      if (!midi?.used || !midi.saves) {
        for (const act of list(item.system?.activities)) {
          if (act.id === activity.id || act.type !== "save") continue;
          if (ctx.isDead(tActor) || !ok()) break;
          const r = await pcSaveAgainst(act, tActor, targetToken, token, guard);
          if (r) notes.push(r);
        }
      }
      // Reglas de texto (drenajes). Si ya hay un efecto reciente de ese objeto en el objetivo, no se duplica.
      const recent = list(tActor.effects).some((e) => e.origin === item.uuid && (Number(e.flags?.[MOD]?.at) || 0) >= t0 - 5000 && !e.flags?.[MOD]?.rider);
      const desc = descriptionOf(item);
      for (const rule of RIDERS) {
        if (!rule.match.some((re) => re.test(desc))) continue;
        if (!ok()) break;
        if (recent && midi?.used) { notes.push(`${rule.label}: ya aplicado por Midi`); continue; }
        const r = await textRider(rule, { tActor, targetToken, item, damageTaken, token });
        if (r) notes.push(r);
      }
    } catch (err) {
      await ctx.addEvent({ type: "error", where: "npcRiders", npc: token?.name, msg: err.message });
    }
    if (notes.length) {
      await ctx.addEvent({ type: "ai-riders", npc: token.name, target: targetToken.name, item: item.name, notes, midi: !!midi?.used });
      await ctx.say(scene, `<p><i>${esc(item.name)} (${esc(token.name)} → ${esc(targetToken.name)}): ${esc(notes.join("; "))}.</i></p>`);
    }
    return notes;
  }

  /** Salvación de un PJ contra una actividad de salvación de un hostil: tira el módulo, daño y efectos. */
  async function pcSaveAgainst(act, tActor, tToken, source, guard = null) {
    const abilities = [...(act.save?.ability ?? [])].filter(Boolean);
    const ability = abilities[0] ?? "con";
    const dc = Number(act.save?.dc?.value) || null;
    const auto = ["str", "dex"].includes(ability) ? ctx.SAVE_AUTOFAIL.find((s) => ctx.hasStatus(tToken, s)) : null;
    let success = false, total = null, by = null;
    if (!auto) {
      const r = await rollPcSave(tActor, tToken, { ability, dc, what: `${act.item?.name ?? act.name ?? "efecto"}`, source });
      total = r.total; by = r.by;
      success = dc !== null && total !== null && total >= dc;
    }
    // v1.1.0 (punto 21): si el resultado llega tarde (combate cerrado, PJ fuera de la mazmorra), no se aplica nada.
    if (guard && !guard.ok()) { await guard.late?.(`salvación de ${ability} ${total ?? "?"} (${by ?? "auto"})`); return null; }
    const parts = [];
    const hasDamage = (act.damage?.parts?.length ?? 0) > 0;
    if (hasDamage) {
      const onSave = act.damage?.onSave ?? "half";
      const mult = !success ? 1 : onSave === "full" ? 1 : onSave === "none" ? 0 : 0.5;
      if (mult > 0) {
        const rolls = await act.rollDamage({}, { configure: false }, { create: true });
        const damages = (rolls ?? []).map((r) => ({ value: Math.max(0, Number(r.total) || 0), type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
        const before = ctx.hpOf(tToken).value;
        await tActor.applyDamage(damages, { multiplier: mult });
        const after = ctx.hpOf(tToken).value;
        const raw = damages.reduce((s, d) => s + d.value, 0);
        if (ctx.isPC(tToken)) await ctx.onPcDamaged(tActor, before, after, Math.round(raw * mult), false).catch(() => {});
        parts.push(`${Math.round(raw * mult)} de daño`);
      }
    }
    const effs = await activityEffects(act, tActor, { success, why: `${source?.name}: ${act.item?.name}` });
    if (effs.length) parts.push(effs.join(", "));
    const abil = CONFIG.DND5E?.abilities?.[ability]?.abbreviation ?? ability;
    const txt = auto ? `falla sola la salvación de ${abil}` : `salvación de ${abil} ${total ?? "?"} vs CD ${dc ?? "?"}${by === "jugador" ? "" : by === "plazo" ? " (tirada sola: no respondió a tiempo)" : ""}: ${success ? "salva" : "falla"}`;
    return `${act.name ?? "salvación"}: ${txt}${parts.length ? ` → ${parts.join(", ")}` : ""}`;
  }

  /**
   * v1.1.0 (decisión del usuario, 29/11): salvación de un PJ. La tira el jugador en su navegador (pregunta con plazo); si
   * no responde, no está conectado o el ajuste está desactivado, la tira el ejecutor sin diálogo.
   * Devuelve { total, by: "jugador" | "plazo" | "ejecutor", ms }.
   */
  async function rollPcSave(tActor, tToken, { ability, dc = null, what = "", source = null } = {}) {
    const timeoutMs = Math.max(5, Number(S("pcSaveTimeoutSec", 30)) || 30) * 1000;
    const user = S("pcSavesInBrowser", true) ? ownerUserOf(tActor, game.users) : null;
    let asked = null;
    if (user) {
      const combat = combatOfToken(tToken);
      if (combat) ctx.extendAiDeadline(combat.id, timeoutMs + 5000);
      const abil = CONFIG.DND5E?.abilities?.[ability]?.label ?? ability;
      asked = await prompts.ask({ userId: user.id, kind: "save", title: `Salvación de ${abil}`, timeoutMs,
        html: `<p><b>${esc(source?.name ?? "Un enemigo")}</b> → <b>${esc(tActor.name)}</b>: ${esc(what)}.</p><p>Tira una salvación de <b>${esc(abil)}</b>${dc ? ` (CD ${dc})` : ""}.</p><p><i>Si no tiras a tiempo, se tira sola.</i></p>`,
        buttons: [{ id: "roll", label: "Tirar la salvación" }], data: { actorUuid: tActor.uuid, ability, dc } });
      const t = Number(asked?.payload?.total);
      await ctx.addEvent({ type: "pc-save-ask", pc: tActor.name, user: user.name, ability, dc, what, answered: !!asked.answered, total: Number.isFinite(t) ? t : null, ms: asked.ms, timedOut: !!asked.timedOut, lateMs: asked.lateMs ?? null });
      if (asked.answered && Number.isFinite(t)) return { total: t, by: "jugador", ms: asked.ms };
    }
    const res = await tActor.rollSavingThrow({ ability, target: dc ?? undefined }, { configure: false }, { create: true });
    const roll = Array.isArray(res) ? res[0] : res;
    return { total: roll?.total ?? null, by: asked?.timedOut ? "plazo" : "ejecutor", ms: asked?.ms ?? 0 };
  }

  async function textRider(rule, { tActor, targetToken, item, damageTaken, token }) {
    const mk = (changes, extra = "") => ({
      name: `${rule.label}${extra}`, img: item.img ?? "icons/svg/degen.svg", origin: item.uuid, transfer: false, disabled: false,
      changes, flags: { [MOD]: { rider: rule.id, at: Date.now(), by: token?.name ?? null } }
    });
    const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    if (rule.kind === "hpMaxDrain") {
      const n = Math.max(0, Math.round(Number(damageTaken) || 0));
      if (!n) return null;
      await tActor.createEmbeddedDocuments("ActiveEffect", [mk([{ key: "system.attributes.hp.tempmax", mode: ADD, value: String(-n) }], ` (−${n})`)]);
      const max = Number(tActor.system?.attributes?.hp?.max) || 0;
      if (rule.deadAtZero && max <= 0) await ctx.markPcDead?.(tActor, `${rule.label}: máximo de PG a 0`);
      return `${rule.label}: máximo de PG −${n} (hasta salir de la mazmorra)`;
    }
    if (rule.kind === "abilityDrain") {
      const roll = await new Roll(rule.formula).evaluate();
      const n = Math.max(0, roll.total);
      if (!n) return null;
      await tActor.createEmbeddedDocuments("ActiveEffect", [mk([{ key: `system.abilities.${rule.ability}.value`, mode: ADD, value: String(-n) }], ` (−${n})`)]);
      const val = Number(tActor.system?.abilities?.[rule.ability]?.value) || 0;
      if (rule.deadAtZero && val <= 0) await ctx.markPcDead?.(tActor, `${rule.label}: característica a 0`);
      const ab = CONFIG.DND5E?.abilities?.[rule.ability]?.label ?? rule.ability;
      return `${rule.label}: ${ab} −${n} (${rule.formula}, hasta salir de la mazmorra)`;
    }
    return null;
  }

  /* ======================= Maestrías (ejecutor) ======================= */
  async function applyMastery({ scene, attackerToken, actor, item, activity, mastery, targets, combat }) {
    if (!S("masteryAuto", true) || !mastery) return [];
    const notes = [];
    const { mod } = abilityModOf(actor, activity, item);
    const prof = Number(actor?.system?.attributes?.prof) || 0;
    const melee = (activity?.attack?.type?.value ?? "melee") === "melee";
    for (const { token: tTok, hit } of targets) {
      if (!tTok?.actor || ctx.isPC(tTok) || !ctx.isAlive(tTok)) continue;
      const a = P.masteryAction({ mastery, hit, melee, targetSize: tTok.actor.system?.traits?.size ?? "med", abilityMod: mod });
      if (!a.do) continue;
      try {
        if (a.do === "topple") {
          const dc = P.toppleDc(mod, prof);
          const res = await tTok.actor.rollSavingThrow({ ability: "con", target: dc }, { configure: false }, { create: true });
          const roll = Array.isArray(res) ? res[0] : res;
          const ok = (roll?.total ?? 0) >= dc;
          if (!ok && !ctx.hasStatus(tTok, "prone")) await tTok.actor.toggleStatusEffect("prone", { active: true });
          notes.push(`Derribar: ${tTok.name} salvación de Con ${roll?.total ?? "?"} vs CD ${dc} → ${ok ? "aguanta" : "derribado"}`);
        } else if (a.do === "sap") {
          await tTok.setFlag(MOD, "sap", { by: attackerToken.id, round: combat?.round ?? 0 });
          notes.push(`Debilitar: ${tTok.name} tiene desventaja en su próximo ataque`);
        } else if (a.do === "vex") {
          await attackerToken.setFlag(MOD, "vex", { target: tTok.id, round: combat?.round ?? 0 });
          notes.push(`Hostigar: ventaja en tu próximo ataque contra ${tTok.name}`);
        } else if (a.do === "slow") {
          const has = list(tTok.actor.effects).some((e) => e.flags?.[MOD]?.mastery === "slow");
          if (!has) {
            const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
            await tTok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Ralentizado (maestría)", img: "icons/svg/net.svg", origin: item?.uuid, transfer: false,
              changes: [{ key: "system.attributes.movement.walk", mode: ADD, value: "-10" }], flags: { [MOD]: { mastery: "slow", by: attackerToken.id, at: Date.now() } } }]);
          }
          notes.push(`Ralentizar: ${tTok.name} −10 ft de velocidad hasta tu próximo turno`);
        } else if (a.do === "push") {
          const r = await ctx.pushToken(scene, attackerToken, tTok, 2);
          notes.push(`Empujar: ${tTok.name} ${r.cells ? `retrocede ${r.cells * 5} ft` : `no se mueve (${r.why})`}`);
        } else if (a.do === "graze") {
          const type = [...(activity?.damage?.parts?.[0]?.types ?? item?.system?.damage?.base?.types ?? [])][0] ?? "slashing";
          await tTok.actor.applyDamage([{ value: mod, type, properties: new Set() }]);
          notes.push(`Rozar: ${tTok.name} recibe ${mod} de daño ${DAMAGE_ES[type] ?? type} aunque fallas`);
          if (!ctx.isAlive(tTok)) await ctx.markDefeated(tTok);
        } else if (a.do === "cleave") {
          const cbt = combat?.combatants.find((x) => x.tokenId === attackerToken.id);
          const key = ctx.turnKey(combat);
          // v1.0.0: sobre el registro de ESTE turno (si el guardado es de otro, se empieza de cero).
          const eco = P.currentEconomy(cbt?.getFlag(MOD, "economy"), { turnKey: key, isTurn: true });
          if (cbt && eco.cleaveTurn !== key) await cbt.setFlag(MOD, "economy", { ...eco, extraAttacks: (eco.extraAttacks || 0) + 1, cleaveTurn: key });
          notes.push("Hender: puedes hacer un ataque más contra otra criatura a 5 ft del objetivo (sin el modificador al daño)");
        } else if (a.do === "nick") {
          // v1.0.0: sin nota. El aviso de Mella lo da la economía de acciones solo en el ataque extra.
        }
      } catch (err) {
        await ctx.addEvent({ type: "error", where: `mastery ${a.do}`, msg: err.message });
      }
    }
    if (notes.length) {
      await ctx.addEvent({ type: "pc-mastery", pc: actor?.name, item: item?.name, mastery, notes });
      await ctx.say(scene, `<p><i>${esc(actor?.name)} (${esc(item?.name)}, ${esc(P.MASTERY_ES[mastery] ?? mastery)}): ${esc(notes.join("; "))}.</i></p>`);
    }
    return notes;
  }

  /** Plan B: tras procesar un ataque de un PJ (ejecutor). info: { scene, attackerToken, actor, activity, roll, results: [{token, hit}] } */
  async function pcAttackResolved({ scene, attackerToken, actor, activity, roll, results }) {
    if (!attackerToken) return;
    // Hostigar se gasta en el siguiente ataque (impacte o no).
    if (attackerToken.getFlag(MOD, "vex")) await attackerToken.unsetFlag(MOD, "vex").catch(() => {});
    if (useMidi(MOD)) return; // con Midi, las maestrías las manda el cliente al terminar el uso
    const item = itemOf(activity);
    if (!isWeaponAttack(activity, item)) return;
    const mi = masteryInfo(item, actor, roll?.options ?? null);
    if (!mi.mastery) { await noteMasterySkip(actor, item, mi.why); return; }
    const mastery = mi.mastery;
    await applyMastery({ scene, attackerToken, actor, item, activity, mastery, targets: results, combat: combatOfToken(attackerToken) });
  }

  /** v1.1.0 (punto 30): por qué un arma no aplica maestría, una vez por PJ y arma en la sesión. */
  const masterySkips = new Set();
  async function noteMasterySkip(actor, item, why) {
    const k = `${actor?.id}|${item?.id ?? item}`;
    if (!why || masterySkips.has(k)) return;
    masterySkips.add(k);
    await ctx.addEvent({ type: "pc-mastery-skip", pc: actor?.name ?? null, item: item?.name ?? item ?? null, why });
  }

  /** Al empezar el turno de un PJ: caducan Debilitar y Ralentizar que puso él, y su Hostigar de hace más de un turno. */
  async function turnStart(combat, cbt) {
    const scene = game.scenes.get(combat?._source?.scene ?? combat?.scene?.id);
    const tok = cbt?.token;
    if (!scene || !tok) return;
    for (const t of scene.tokens) {
      const sap = t.getFlag(MOD, "sap");
      if (sap?.by === tok.id) await t.unsetFlag(MOD, "sap").catch(() => {});
      const slow = list(t.actor?.effects).filter((e) => e.flags?.[MOD]?.mastery === "slow" && e.flags?.[MOD]?.by === tok.id).map((e) => e.id);
      if (slow.length) await t.actor.deleteEmbeddedDocuments("ActiveEffect", slow).catch(() => {});
    }
    const vex = tok.getFlag(MOD, "vex");
    if (vex && (Number(vex.round) || 0) < (combat.round ?? 0) - 1) await tok.unsetFlag(MOD, "vex").catch(() => {});
  }

  /* ======================= Peticiones dg.combat (ejecutor) ======================= */
  async function handleRequest(userId, data) {
    const user = game.users.get(userId);
    const err = (code, text) => { const e = new Error(text ?? code); e.code = code; throw e; };
    if (data.op === "direct") {
      if (!S("directDamage", true)) err("not-allowed", "El daño directo está desactivado.");
      const formula = P.validDirectFormula(data.formula);
      if (!formula) err("bad-formula", "Fórmula de daño no válida (ejemplo: 2d8 o 1d6+3).");
      const type = DAMAGE_TYPES.includes(data.type) ? data.type : "force";
      const targets = [];
      for (const u of (data.targetUuids ?? []).slice(0, 6)) {
        const t = await fromUuid(u).catch(() => null);
        const tok = t?.documentName === "Token" ? t : t?.token ?? null;
        if (tok?.actor && !ctx.isPC(tok) && tok.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE) targets.push(tok);
      }
      if (!targets.length) err("bad-target", "Marca (tecla T) un hostil del combate en tu mazmorra.");
      const scene = targets[0].parent;
      const pc = scene.tokens.find((t) => ctx.isPC(t) && t.actor?.testUserPermission?.(user, "OWNER"));
      if (!pc) err("bad-target", "Tu personaje no está en la escena de ese hostil.");
      const roll = await new Roll(formula).evaluate();
      const label = String(data.label ?? "").slice(0, 60) || "Daño directo";
      await roll.toMessage({ speaker: { alias: pc.name }, flavor: `${esc(label)}: daño ${DAMAGE_ES[type] ?? type} (daño directo pedido por ${esc(user.name)})`, flags: { [MOD]: { direct: true } } });
      const out = [];
      for (const tok of targets) {
        const before = ctx.hpOf(tok).value;
        if (!ctx.isAlive(tok)) { out.push(`${tok.name}: ya derrotado`); continue; }
        await tok.actor.applyDamage([{ value: roll.total, type, properties: new Set() }]);
        const after = ctx.hpOf(tok).value;
        out.push(`${tok.name}: ${before} → ${after} PG`);
        if (!ctx.isAlive(tok)) await ctx.markDefeated(tok);
        const c = combatOfToken(tok);
        if (c) await ctx.checkCombatEnd(c, "daño-directo");
      }
      await ctx.addEvent({ type: "pc-direct-damage", user: user.name, pc: pc.name, formula, total: roll.total, damageType: type, label, targets: out });
      return { total: roll.total, targets: out };
    }
    if (data.op === "answer") return prompts.answer(userId, data);
    if (data.op === "mastery-skip") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      if (actor?.testUserPermission?.(user, "OWNER")) await noteMasterySkip(actor, String(data.item ?? "?"), String(data.why ?? "").slice(0, 200));
      return { ok: true };
    }
    if (data.op === "mastery") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      if (!actor || !actor.testUserPermission?.(user, "OWNER")) err("not-allowed");
      const attacker = data.attackerUuid ? await fromUuid(data.attackerUuid).catch(() => null) : null;
      const item = data.itemUuid ? await fromUuid(data.itemUuid).catch(() => null) : null;
      const activity = data.activityUuid ? await fromUuid(data.activityUuid).catch(() => null) : null;
      const mastery = P.MASTERIES.includes(data.mastery) ? data.mastery : null;
      const targets = [];
      for (const t of data.targets ?? []) {
        const d = await fromUuid(t.uuid).catch(() => null);
        const tok = d?.documentName === "Token" ? d : d?.token ?? null;
        if (tok) targets.push({ token: tok, hit: !!t.hit });
      }
      const atkTok = attacker?.documentName === "Token" ? attacker : tokenOfActorInScene(actor, targets[0]?.token?.parent);
      if (!atkTok || !targets.length || !mastery) return { notes: [] };
      return { notes: await applyMastery({ scene: atkTok.parent, attackerToken: atkTok, actor, item, activity, mastery, targets, combat: combatOfToken(atkTok) }) };
    }
    err("bad-request", "Operación de combate desconocida.");
    return null;
  }

  /* ======================= Cliente ======================= */
  const lastAttack = new Map(); // `${actorId}|${targetUuid}` → { hit, crit, at }
  const pending = new Map(); // activity.uuid → { combatId, combatantId, next }
  const bypass = new Set();

  function economyContext(actor) {
    for (const c of game.combats) {
      if (!c.getFlag(MOD, "encounter") || !c.started) continue;
      const cbt = c.combatants.find((x) => x.actor?.id === actor.id || x.token?.actor?.id === actor.id);
      if (!cbt) continue;
      return { combat: c, cbt, isTurn: c.combatant?.id === cbt.id, turnKey: ctx.turnKey(c) };
    }
    return null;
  }

  function onPreUse(activity) {
    try {
      const mode = S("economyMode", "soft");
      if (mode === "off" || game.user.isGM) return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.flags?.[MOD]?.flee) return undefined;
      if (bypass.has(activity.uuid)) { bypass.delete(activity.uuid); return undefined; }
      const ec = economyContext(actor);
      if (!ec) return undefined;
      // v1.1.0 (punto 13): alcance, objetivo aliado y número de objetivos (mismo ajuste que la economía).
      const vc = useCheck(activity, item, actor);
      if (vc && !vc.ok) {
        if (mode === "strict") { ui.notifications.warn(`${item?.name ?? "Acción"}: ${vc.why}.`); return false; }
        if (!bypass.has(`v:${activity.uuid}`)) {
          foundry.applications.api.DialogV2.confirm({ window: { title: "Comprobación de la acción" }, rejectClose: false,
            content: `<p><b>${esc(item?.name ?? "Esta acción")}</b>: ${esc(vc.why)}.</p><p>¿Usarla igualmente?</p>` })
            .then((yes) => { if (yes) { bypass.add(`v:${activity.uuid}`); activity.use(); } }).catch(() => {});
          return false;
        }
        bypass.delete(`v:${activity.uuid}`);
      }
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
      const use = { activation: activity.activation?.type, isWeaponAttack: isWeaponAttack(activity, item), isLight: isLight(item), identifier: identifierOf(item) };
      const apa = P.attacksPerAction(actorFeatureIds(actor));
      const chk = P.economyCheck(eco, use, { isTurn: ec.isTurn, attacksPerAction: apa, nick: masteryOf(item, actor) === "nick" });
      if (chk.ok) {
        pending.set(activity.uuid, { combatId: ec.combat.id, combatantId: ec.cbt.id, next: chk.next, note: chk.note, kind: chk.kind,
          lightExtra: !!chk.next?.lightExtraUsed && !eco.lightExtraUsed });
        return undefined;
      }
      if (mode === "strict") { ui.notifications.warn(`${item?.name ?? "Acción"}: ${chk.why}.`); return false; }
      foundry.applications.api.DialogV2.confirm({
        window: { title: "Economía de acciones" },
        content: `<p><b>${esc(item?.name ?? "Esta acción")}</b>: ${esc(chk.why)}.</p><p>${esc(P.economyText(eco, { attacksPerAction: apa }))}</p><p>¿Usarla igualmente? Quedará anotado en el chat para el grupo.</p>`,
        rejectClose: false
      }).then((yes) => {
        if (!yes) return;
        bypass.add(activity.uuid);
        const next = { ...eco, overrides: (eco.overrides || 0) + 1 };
        pending.set(activity.uuid, { combatId: ec.combat.id, combatantId: ec.cbt.id, next, override: chk.why });
        activity.use();
      }).catch(() => {});
      return false;
    } catch (err) {
      console.warn(`${MOD} | economía`, err);
      return undefined;
    }
  }

  /** v1.1.0 (punto 13): datos para validar una acción con los objetivos marcados. null si no aplica. */
  function useCheck(activity, item, actor) {
    if (!["attack", "save", "damage", "heal"].includes(activity?.type)) return null;
    const token = tokenOfActor(actor);
    const scene = token?.parent;
    if (!scene?.getFlag?.(MOD, "watch")) return null;
    const targets = [...(game.user?.targets ?? [])].map((t) => t.document).filter((t) => t?.parent?.id === scene.id);
    if (!targets.length) return null;
    const size = scene.grid?.size ?? 100, dist = scene.grid?.distance ?? 5;
    const distFt = Math.max(...targets.map((tt) => P.tokenGapFt(boxOf(token, size), boxOf(tt, size), size, dist)));
    const r = activity.range?.override ? activity.range : item?.system?.range ?? {};
    const units = r?.units ?? "ft";
    if (["self", "touch", "spec", "any"].includes(units) && activity.type !== "attack") return null;
    const props = item?.system?.properties;
    const has = (k) => !!(props?.has?.(k) || (Array.isArray(props) && props.includes(k)));
    const melee = activity.type === "attack" && (activity.attack?.type?.value ?? "melee") === "melee" && !(item?.system?.attackModes ?? []).length && !has("thr");
    const friendly = targets.some((tt) => tt.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY || tt.actor?.type === "character");
    const maxTargets = Number(activity.target?.affects?.count) || null;
    return G.validateUseProxy({ kind: activity.type, melee, reachFt: Number(item?.system?.range?.reach) || (has("rch") ? 10 : 5),
      rangeFt: Number(r?.value) || null, longFt: Number(r?.long) || null, distFt, targets: targets.length, maxTargets: activity.target?.template?.type ? null : maxTargets,
      friendlyTarget: friendly, heals: activity.type === "heal" });
  }

  async function onPostUse(activity) {
    const p = pending.get(activity?.uuid);
    if (!p) return;
    pending.delete(activity.uuid);
    // v1.0.0: el modo de ataque (ataque extra de arma ligera → mano torpe) se decide al tirar, después de este hook.
    const a = activity?.actor ?? itemOf(activity)?.actor;
    if (a) lastUse.set(a.id, { uuid: activity.uuid, lightExtra: !!p.lightExtra, at: Date.now() });
    const c = game.combats.get(p.combatId);
    const cbt = c?.combatants.get(p.combatantId);
    if (!cbt) return;
    // v1.0.0: una actividad de Correr (Dash, p. ej. en Acción astuta) duplica el movimiento del turno.
    // v1.0.2: también "esprintar"/"sprint".
    if (P.isDashUse({ name: activity?.name, itemName: itemOf(activity)?.name, identifier: activity?.identifier })) p.next = { ...p.next, dash: (p.next.dash || 0) + 1 };
    // v1.1.0 (punto 8): Retirarse: este turno no provoca ataques de oportunidad.
    if (G.isDisengageUse({ name: activity?.name, itemName: itemOf(activity)?.name, identifier: itemOf(activity)?.system?.identifier })) p.next = { ...p.next, disengaged: true };
    // v1.0.2: conjuro o actividad de teletransporte (Paso brumoso, Puerta dimensional…): el siguiente movimiento no cuenta.
    {
      const tpFt = P.teleportRangeFt({ type: activity?.type, name: activity?.name, itemName: itemOf(activity)?.name, identifier: itemOf(activity)?.system?.identifier,
        rangeFt: Number(activity?.range?.value ?? itemOf(activity)?.system?.range?.value) || null, units: activity?.range?.units ?? itemOf(activity)?.system?.range?.units });
      if (tpFt > 0) {
        p.next = { ...p.next, teleportFt: tpFt };
        ui.notifications.info(`${cbt.name}: mueve el token hasta ${tpFt} ft en línea recta; no gasta movimiento.`);
      }
    }
    try { await cbt.setFlag(MOD, "economy", p.next); } catch (err) { console.warn(`${MOD} | economía: no se pudo anotar`, err); }
    const item = itemOf(activity);
    if (p.override) {
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(cbt.name)} usa ${esc(item?.name ?? "una acción")} aunque ${esc(p.override)}.</i></p>` });
    } else if (p.note) ui.notifications.info(p.note);
    const n = p.next;
    if (c.combatant?.id === cbt.id && n.actions >= 1 + (n.extraActions || 0) && !n.attackAction && n.bonus >= 1) {
      ui.notifications.info("Has usado tu acción y tu acción adicional. Cuando termines de moverte, pasa el turno.");
    }
  }

  /** Memoria del cliente: último ataque de mis PJ a cada objetivo (para el crítico del daño extra). */
  function rememberAttack(msg) {
    const d = msg.flags?.dnd5e ?? {};
    if (d.roll?.type !== "attack") return;
    const actor = msg.speakerActor ?? game.actors.get(msg.speaker?.actor);
    if (!actor?.isOwner) return;
    const roll = msg.rolls?.[0];
    for (const t of d.targets ?? []) {
      const ac = t.ac ?? null;
      const hit = !!roll && !roll.isFumble && (roll.isCritical || (ac !== null && roll.total >= ac));
      lastAttack.set(`${actor.id}|${t.uuid}`, { hit, crit: !!roll?.isCritical, at: Date.now() });
    }
  }

  /** Cliente: daño de una actividad sin ataque tras un crítico al mismo objetivo → el diálogo propone Crítico. */
  function bonusCritDefault(config, dialog) {
    try {
      if (useMidi(MOD)) return;
      const act = config?.subject;
      if (!act || act.type === "attack" || act.type === "save" || config.isCritical) return;
      const actor = act.actor ?? itemOf(act)?.actor;
      const targets = [...(game.user.targets ?? [])].map((t) => t.document?.actor?.uuid ?? t.actor?.uuid).filter(Boolean);
      if (!actor || targets.length !== 1) return;
      const last = lastAttack.get(`${actor.id}|${targets[0]}`);
      if (!last || Date.now() - last.at > P.BONUS_WINDOW_MS || !last.crit) return;
      config.isCritical = true;
      for (const r of config.rolls ?? []) { r.options ??= {}; r.options.isCritical = true; }
      if (dialog) dialog.options = { ...(dialog.options ?? {}), defaultButton: "critical" };
      ui.notifications.info("Tu último ataque a este objetivo fue crítico: este daño extra también lo es.");
    } catch (err) {
      console.warn(`${MOD} | crítico del daño extra`, err);
    }
  }

  /** v1.1.0 (punto 8): ¿se ha retirado (Disengage) este PJ en su turno actual? */
  function pcDisengaged(tokenDoc) {
    for (const c of game.combats) {
      if (!c.getFlag(MOD, "encounter") || !c.started) continue;
      const cbt = c.combatants.find((x) => x.tokenId === tokenDoc?.id);
      if (!cbt) continue;
      const eco = P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(c), isTurn: c.combatant?.id === cbt.id });
      return !!eco.disengaged;
    }
    return false;
  }

  /* ======================= Movimiento en el turno (v1.0.0) ======================= */
  const FREE_MOVES = new Set(["teleport", "displace", "blink"]);
  const pendingMove = new Map(); // tokenId → { cost, stood, over, limit, used, why }

  function speedFor(actor, action = "walk") {
    const m = actor?.system?.attributes?.movement ?? {};
    const walk = Number(m.walk) || 0;
    if (["fly", "swim", "climb", "burrow"].includes(action) && Number(m[action]) > 0) return Number(m[action]);
    return walk;
  }

  /** Coste en pies del movimiento que se va a hacer (camino real si Foundry da los puntos de paso). */
  function moveCostFt(doc, changes, options) {
    const mv = options?.movement?.[doc.id];
    const wps = Array.isArray(mv?.waypoints) && mv.waypoints.length ? mv.waypoints
      : [{ x: changes.x ?? doc.x, y: changes.y ?? doc.y, elevation: changes.elevation ?? doc.elevation }];
    const action = wps[wps.length - 1]?.action ?? mv?.method ?? "walk";
    if (wps.some((w) => FREE_MOVES.has(w?.action)) || FREE_MOVES.has(mv?.method)) return { ft: 0, free: true, action };
    const start = { x: doc.x, y: doc.y, elevation: doc.elevation ?? 0 };
    try {
      const r = doc.measureMovementPath?.([start, ...wps]);
      const v = Number.isFinite(r?.cost) ? r.cost : Number.isFinite(r?.distance) ? r.distance : null;
      if (v !== null) return { ft: v, action };
    } catch (err) { /* sigue con la cuenta propia */ }
    const g = doc.parent?.grid ?? canvas?.grid;
    const size = g?.size ?? 100, dist = g?.distance ?? 5;
    let ft = 0, prev = start;
    for (const w of wps) {
      const cells = Math.max(Math.abs((w.x ?? prev.x) - prev.x), Math.abs((w.y ?? prev.y) - prev.y)) / size;
      ft += Math.round(cells) * dist;
      prev = { x: w.x ?? prev.x, y: w.y ?? prev.y };
    }
    return { ft, action };
  }

  /** v1.0.2: datos de la velocidad del PJ para explicar por qué es menor que la de su ficha. */
  function speedBreakdown(actor, action = "walk") {
    const m = actor?.system?.attributes?.movement ?? {};
    const src = actor?._source?.system?.attributes?.movement ?? {};
    const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
    const base = num(src.speeds?.[action]) ?? num(src[action]) ?? num(m.fromSpecies?.[action]) ?? null;
    const st = actor?.statuses ?? new Set();
    const has = (k) => !!st.has?.(k);
    const armor = actor?.system?.attributes?.ac?.equippedArmor ?? null;
    return {
      action, base, now: speedFor(actor, action),
      encumbered: has("encumbered"), heavilyEncumbered: has("heavilyEncumbered"), exceeding: has("exceedingCarryingCapacity"),
      armor: armor?.name ?? null, armorStr: Number(armor?.system?.strength) || 0, str: Number(actor?.system?.abilities?.str?.value) || null,
      ignoreArmor: !!actor?.flags?.dnd5e?.ignoreArmorSpeedReduction,
      statuses: [...st].filter((x) => !["encumbered", "heavilyEncumbered", "exceedingCarryingCapacity"].includes(x)),
      // v1.1.0 (log del 30/11: Pulga con velocidad 0 y solo Envenenado): efectos activos que cambian la velocidad.
      effects: G.movementEffects(list(actor?.appliedEffects ?? actor?.effects).filter((e) => e.active !== false && !e.disabled), action)
    };
  }

  /** Nombre de la acción de movimiento de teletransporte de Foundry (v13+: "blink"). */
  function teleportActionLabel() {
    const acts = globalThis.CONFIG?.Token?.movement?.actions ?? {};
    for (const k of ["blink", "teleport"]) {
      const a = acts[k];
      if (a) { const l = a.label ? game.i18n?.localize?.(a.label) ?? a.label : k; return l; }
    }
    return null;
  }

  /** Distancia en línea recta (pies, casillas 5-5-5) de un movimiento de token. null si no se puede calcular. */
  function straightFt(doc, changes) {
    const scene = doc.parent;
    const size = scene?.grid?.size ?? 100, dist = scene?.grid?.distance ?? 5;
    const x = changes.x ?? doc.x, y = changes.y ?? doc.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const cells = Math.max(Math.abs(x - doc.x), Math.abs(y - doc.y)) / size;
    return Math.round(cells) * dist;
  }

  /** Antes de mover (síncrono, en el cliente que mueve). null = sin control; { block, why } si no puede. */
  function movementCheck(doc, changes, options) {
    try {
      const mode = S("movementMode", "soft");
      if (mode === "off" || game.user.isGM || options?.[MOD]?.setup) return null;
      if (!["x", "y"].some((k) => k in (changes ?? {}))) return null;
      const actor = doc.actor;
      if (!actor || actor.type !== "character") return null;
      const ec = economyContext(actor);
      if (!ec?.isTurn || !ec.combat.started) return null;
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: true });
      const { ft, free, action } = moveCostFt(doc, changes, options);
      if (free) return null;
      // v1.0.2: tras un conjuro de teletransporte (Paso brumoso…), el siguiente movimiento en línea recta hasta su alcance
      // no cuenta (antes había que saber elegir la acción de movimiento de teletransporte del token).
      if ((Number(eco.teleportFt) || 0) > 0) {
        const tp = straightFt(doc, changes);
        if (tp !== null && tp <= eco.teleportFt + 0.01) {
          pendingMove.set(doc.id, { cost: 0, teleport: true, ft: tp, at: Date.now() });
          return null;
        }
      }
      const speed = speedFor(actor, action);
      const limit = speed * (1 + (eco.dash || 0));
      const prone = !!actor.statuses?.has?.("prone") && !eco.stood;
      const stand = prone ? Math.floor(speed / 2) : 0;
      const used = Number(eco.moveFt) || 0;
      const total = used + stand + ft;
      const over = total > limit + 0.01;
      const why = `${Math.round(ft)} ft${stand ? ` + ${stand} ft por levantarse` : ""}; llevas ${used} de ${limit} ft${eco.dash ? " (corriendo)" : ""}`;
      // v1.0.1: mensaje claro (antes "No te quedan pies de movimiento: 30 ft; llevas 0 de 20 ft").
      const left = Math.max(0, limit - used);
      if (over && mode === "strict") {
        // v1.0.2: el porqué de la velocidad (carga, armadura, estados) y cómo correr o teletransportarse.
        const sb = speedBreakdown(actor, action);
        const reason = P.speedExplain(sb);
        const help = P.moveHelpText({ dashed: !!eco.dash, teleportLabel: teleportActionLabel() });
        return { block: true, speed: sb, why: `Ese movimiento es de ${Math.round(ft + stand)} ft${stand ? ` (${stand} ft por levantarse)` : ""} y solo te quedan ${left} ft (llevas ${used} de ${limit} ft${eco.dash ? ", corriendo" : ""}).${reason ? ` ${reason}` : ""} ${help}` };
      }
      pendingMove.set(doc.id, { cost: ft + stand, stood: prone, over, limit, used, why, at: Date.now() });
      return null;
    } catch (err) {
      console.warn(`${MOD} | movimiento`, err);
      return null;
    }
  }

  /** Después de mover (en el mismo cliente): suma lo recorrido, quita Derribado si se levantó y avisa si se pasó. */
  async function movementRecord(doc, changes, options, userId) {
    const p = pendingMove.get(doc.id);
    if (!p || userId !== game.user.id) return;
    pendingMove.delete(doc.id);
    if (Date.now() - p.at > 15000) return;
    const actor = doc.actor;
    const ec = economyContext(actor);
    if (!ec?.isTurn) return;
    const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: true });
    if (p.teleport) {
      try { await ec.cbt.setFlag(MOD, "economy", { ...eco, teleportFt: 0 }); } catch (err) { console.warn(`${MOD} | teletransporte: no se pudo anotar`, err); }
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(doc.name)} se teletransporta ${p.ft} ft (no gasta movimiento).</i></p>` });
      return;
    }
    const next = { ...eco, moveFt: Math.round(((Number(eco.moveFt) || 0) + p.cost) * 100) / 100, stood: eco.stood || p.stood };
    try { await ec.cbt.setFlag(MOD, "economy", next); } catch (err) { console.warn(`${MOD} | movimiento: no se pudo anotar`, err); }
    if (p.stood) {
      try { await actor.toggleStatusEffect?.("prone", { active: false }); } catch (err) { /* nada */ }
    }
    if (p.over) {
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" },
        content: `<p><i>${esc(doc.name)} se mueve más de su velocidad: ${esc(p.why)} (ahora ${next.moveFt} ft).</i></p>` });
    }
  }

  /** Correr: gasta la acción (o la adicional) y duplica el movimiento del turno. */
  async function dash(kind = "action") {
    const actor = game.user.character;
    const ec = actor ? economyContext(actor) : null;
    if (!ec?.isTurn) { ui.notifications.warn("Solo puedes correr en tu turno, dentro de un combate de la mazmorra."); return null; }
    const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: true });
    const chk = P.economyCheck(eco, { activation: kind === "bonus" ? "bonus" : "action", isWeaponAttack: false }, { isTurn: true });
    if (!chk.ok && S("economyMode", "soft") !== "off") { ui.notifications.warn(`Correr: ${chk.why}.`); return null; }
    const next = { ...(chk.next ?? eco), dash: (eco.dash || 0) + 1 };
    await ec.cbt.setFlag(MOD, "economy", next);
    const speed = speedFor(actor);
    const txt = `${actor.name} corre (${kind === "bonus" ? "acción adicional" : "acción"}): movimiento ${next.moveFt || 0}/${speed * (1 + next.dash)} ft.`;
    ui.notifications.info(txt);
    return txt;
  }

  /* ======================= Modo de ataque automático (v1.0.0) ======================= */
  // Midi abre la ventana de tirada con las armas arrojadizas (para elegir cuerpo a cuerpo o lanzar). El módulo decide el
  // modo por la distancia al objetivo y quita la ventana en ESE ataque, sin tocar el arma:
  //  1) al usar el arma (preUseActivity): deja el modo elegido como "último usado" SOLO en la copia local del objeto
  //     (updateSource, no se guarda), para que Midi compruebe el alcance con el modo correcto;
  //  2) al tirar (preRollAttack, registrado después del de Midi): fija config.attackMode y dialog.configure = false.
  const lastUse = new Map(); // actorId → { uuid, lightExtra, at }

  const tokenOfActor = (actor) => {
    const toks = actor?.getActiveTokens?.(true, true) ?? [];
    return toks.find((t) => t.parent?.id === canvas?.scene?.id) ?? toks[0] ?? null;
  };
  const boxOf = (t, size) => ({ x: t.x, y: t.y, w: (Number(t.width) || 1) * size, h: (Number(t.height) || 1) * size });

  function attackModesOf(activity, item) {
    const raw = activity?.attackModes;
    const list = Array.isArray(raw) ? raw.map((m) => m?.value ?? m).filter(Boolean) : [];
    if (list.length) return list;
    const props = item?.system?.properties;
    const has = (k) => !!(props?.has?.(k) || (Array.isArray(props) && props.includes(k)));
    if (activity?.attack?.type?.value === "ranged" && !has("thr")) return [];
    const out = ["oneHanded"];
    if (has("ver")) out.push("twoHanded");
    if (has("lgt")) out.push("offhand");
    if (has("thr")) { out.push("thrown"); if (has("lgt")) out.push("thrown-offhand"); }
    return out;
  }

  function attackModeFor(activity, { current = null } = {}) {
    if (!S("autoAttackMode", true)) return null;
    const item = itemOf(activity);
    const actor = activity?.actor ?? item?.actor;
    if (!actor || actor.type !== "character" || item?.type !== "weapon") return null;
    const token = tokenOfActor(actor);
    const scene = token?.parent;
    if (!scene?.getFlag?.(MOD, "watch")) return null; // solo en las escenas del módulo
    const modes = attackModesOf(activity, item);
    if (!modes.length) return null;
    const target = [...(game.user?.targets ?? [])][0]?.document ?? null;
    const size = scene.grid?.size ?? canvas?.grid?.size ?? 100, dist = scene.grid?.distance ?? canvas?.grid?.distance ?? 5;
    const distFt = target && target.parent?.id === scene.id ? P.tokenGapFt(boxOf(token, size), boxOf(target, size), size, dist) : null;
    const props = item.system?.properties;
    const reachFt = Number(item.system?.range?.reach) || ((props?.has?.("rch") || (Array.isArray(props) && props.includes("rch"))) ? 10 : 5);
    const lu = lastUse.get(actor.id);
    const lightExtra = pending.has(activity.uuid) ? !!pending.get(activity.uuid).lightExtra
      : !!(lu && lu.uuid === activity.uuid && Date.now() - lu.at < 30000 && lu.lightExtra);
    const d = P.attackModeDecision({ modes, current, distFt, reachFt, rangeFt: item.system?.range?.value, longFt: item.system?.range?.long, lightExtra });
    return { ...d, actor, item, distFt };
  }

  function onPreUseMode(activity) {
    try {
      if (activity?.type !== "attack") return;
      const item = itemOf(activity);
      const current = item?.flags?.dnd5e?.last?.[activity.id]?.attackMode ?? null;
      const d = attackModeFor(activity, { current });
      if (!d?.mode || d.mode === current) return;
      // Solo en memoria (no se guarda en la base de datos): dnd5e y Midi leen el "último modo" al preparar el ataque.
      item.updateSource({ [`flags.dnd5e.last.${activity.id}.attackMode`]: d.mode });
    } catch (err) { console.warn(`${MOD} | modo de ataque (uso)`, err); }
  }

  function onPreRollMode(config, dialog) {
    try {
      const activity = config?.subject;
      if (activity?.type !== "attack") return;
      // v1.0.2: ataque de la IA en curso (en el ejecutor): el modo que decidió la IA y sin diálogo.
      const ai = aiRollOf(activity);
      if (ai) {
        if (ai.mode) config.attackMode = ai.mode;
        if (dialog && typeof dialog === "object") dialog.configure = false;
        return;
      }
      const d = attackModeFor(activity, { current: config.attackMode ?? null });
      if (!d) return;
      if (d.mode) config.attackMode = d.mode;
      if (d.long) config.disadvantage = true;
      if (dialog && typeof dialog === "object") dialog.configure = false;
      if (d.block) ui.notifications.warn(`${d.item.name}: ${d.why}.`);
      else if (d.thrown) ui.notifications.info(`${d.actor.name} lanza ${d.item.name}${d.long ? " (larga distancia: desventaja)" : ""}.`);
    } catch (err) { console.warn(`${MOD} | modo de ataque (tirada)`, err); }
  }

  function clientInit(net) {
    // v1.0.0: registrados aquí (en "ready"), después de los de Midi-QOL: se ejecutan los últimos.
    Hooks.on("dnd5e.preUseActivity", (activity) => onPreUseMode(activity));
    Hooks.on("dnd5e.preRollAttack", (config, dialog) => onPreRollMode(config, dialog));
    // v1.0.2: daño de un ataque de la IA en curso: sin diálogo.
    Hooks.on("dnd5e.preRollDamage", (config, dialog) => { try { if (aiRollOf(config?.subject) && dialog && typeof dialog === "object") dialog.configure = false; } catch (err) { /* nada */ } });
    registerAiRollGuard(MOD);
    Hooks.on("dnd5e.preUseActivity", (activity) => onPreUse(activity));
    Hooks.on("dnd5e.postUseActivity", (activity) => { onPostUse(activity); });
    Hooks.on("createChatMessage", (msg) => { try { rememberAttack(msg); } catch (err) { /* nada */ } });
    Hooks.on("dnd5e.preRollDamage", (config, dialog) => bonusCritDefault(config, dialog));
    registerMidiClientHooks({ MOD, send: (data) => net.request("dg.combat", data, 20000), masteryOf, isWeaponAttack, masteryInfo });
    // v1.1.0: preguntas del ejecutor (salvaciones en este navegador).
    if (net) {
      prompts.clientListen(net);
      // v1.1.0 (punto 8): ataque de oportunidad: marca al hostil como objetivo; el jugador ataca con su arma.
      prompts.onKind("oa", async (ask, button) => {
        if (button !== "atacar") return { attack: false };
        const tok = await fromUuid(ask.data?.targetUuid).catch(() => null);
        try { game.user.updateTokenTargets?.([tok?.id].filter(Boolean)); } catch (err) { /* nada */ }
        ui.notifications.info(`Ataque de oportunidad: ${tok?.name ?? "el hostil"} está marcado. Usa tu arma cuerpo a cuerpo ahora.`);
        return { attack: true };
      });
      prompts.onKind("save", async (ask) => {
        const actor = await fromUuid(ask.data?.actorUuid).catch(() => null);
        if (!actor?.isOwner) return null;
        const res = await actor.rollSavingThrow({ ability: ask.data.ability, target: ask.data.dc ?? undefined }, {}, { create: true });
        const roll = Array.isArray(res) ? res[0] : res;
        return roll ? { total: roll.total, d20: roll.d20?.total ?? null } : null;
      });
    }
    // v1.1.0 (punto 32, Espada matadragones): el daño extra que la descripción condiciona a un tipo de criatura ("contra
    // dragones", "when you hit an undead"…) solo se tira si el objetivo marcado es de ese tipo. Vale para cualquier objeto.
    Hooks.on("dnd5e.preRollDamage", (config) => {
      try {
        const act = config?.subject;
        const item = itemOf(act);
        const actor = act?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character" || !Array.isArray(config?.rolls)) return;
        const rule = G.typeConditionalRule(`${item?.flags?.babele?.originalPayload?.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`);
        if (!rule) return;
        const targets = [...(game.user.targets ?? [])].map((t) => t.document?.actor ?? t.actor).filter(Boolean);
        if (targets.length !== 1) return;
        const type = targets[0].system?.details?.type?.value ?? null;
        const parts = config.rolls.map((r, i) => ({ formula: (r.parts ?? []).join("+"), index: i }));
        const drop = G.partsToDrop(parts, rule, type);
        if (!drop.length) return;
        config.rolls = config.rolls.filter((r, i) => !drop.includes(i));
        ui.notifications.info(`${item.name}: el daño extra es solo contra ${rule.types.join(", ")}; ${targets[0].name} no lo es.`);
      } catch (err) { console.warn(`${MOD} | daño contra un tipo de criatura`, err); }
    });
    // v1.1.0 (comentario de los jugadores, 30/11): volver a usar Hex o Marca del cazador abría otra concentración y dnd5e
    // borraba la marca. Por la característica: si el actor ya se concentra en ESE objeto y esta actividad no gasta un
    // espacio de conjuro, no empieza una concentración nueva.
    Hooks.on("dnd5e.preUseActivity", (activity, usage) => {
      try {
        if (!S("keepConcentration", true)) return;
        const item = itemOf(activity);
        const actor = activity?.actor ?? item?.actor;
        if (!actor?.isOwner || !usage) return;
        const conc = actor.concentration ?? {};
        const on = [...(conc.items ?? [])].some((i) => i?.id === item?.id || i === item?.id)
          || list(conc.effects).some((e) => e?.origin === item?.uuid || String(e?.origin ?? "").startsWith(`${item?.uuid}.`));
        const d = G.keepConcentrationDecision({ alreadyOnItem: on, activityConcentration: !!activity?.duration?.concentration, consumesSlot: G.consumesSpellSlot(activity, usage), isSpell: item?.type === "spell" });
        if (!d.keep) return;
        usage.concentration = { ...(usage.concentration ?? {}), begin: false, end: null };
        net?.request?.("dg.trace", { step: "concentration-kept", actor: actor.name, item: item?.name, activity: activity?.name ?? activity?.type }).catch(() => {});
      } catch (err) { console.warn(`${MOD} | mantener la concentración`, err); }
    });
  }

  /* ======================= Auditorías (GM) ======================= */
  const playerPcs = () => game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  const pickActors = (name) => {
    if (!name) return playerPcs();
    const a = game.actors.getName(name);
    if (!a) throw new Error(`No encuentro el actor "${name}".`);
    return [a];
  };
  const CONSUMING = ["action", "bonus", "reaction", "special", "minute", "hour", "day", "legendary", "mythic", "lair", "crew"];

  /** Objetos con usos cuyo uso no los gasta (sin objetivo de consumo). */
  function usesAudit(name = null) {
    const rows = [];
    for (const actor of pickActors(name)) {
      for (const item of list(actor.items)) {
        if (item.flags?.[MOD]?.flee) continue;
        const itemMax = Number(item.system?.uses?.max) || 0;
        const acts = list(item.system?.activities).filter((a) => CONSUMING.includes(a.activation?.type) || !a.activation?.type);
        if (!acts.length) continue;
        const targets = (a) => list(a.consumption?.targets);
        const consumesItem = acts.some((a) => targets(a).some((t) => t.type === "itemUses" && (!t.target || t.target === item.id)));
        if (itemMax > 0 && !consumesItem && item.type !== "spell") {
          rows.push({ actor: actor.name, objeto: item.name, problema: `usos del objeto (${itemMax}) que ninguna actividad gasta`, actividades: acts.map((a) => a.name || a.type).join(", "), arreglo: "itemUses 1 en la primera actividad" });
        }
        for (const a of acts) {
          const max = Number(a.uses?.max) || 0;
          if (max > 0 && !targets(a).some((t) => t.type === "activityUses")) {
            rows.push({ actor: actor.name, objeto: item.name, problema: `usos de la actividad "${a.name || a.type}" (${max}) sin consumo`, actividades: a.name || a.type, arreglo: "activityUses 1" });
          }
        }
      }
    }
    return rows.length ? rows : [{ actor: "—", objeto: "—", problema: "ninguno", actividades: "", arreglo: "" }];
  }

  /** Añade el consumo que falta (itemUses o activityUses, 1 por uso). */
  async function usesFix(name = null) {
    if (!game.user.isGM) throw new Error("Solo un GM.");
    const out = [];
    for (const actor of pickActors(name)) {
      for (const item of list(actor.items)) {
        if (item.flags?.[MOD]?.flee || item.type === "spell") continue;
        const itemMax = Number(item.system?.uses?.max) || 0;
        const acts = list(item.system?.activities).filter((a) => CONSUMING.includes(a.activation?.type) || !a.activation?.type);
        if (!acts.length) continue;
        const update = {};
        const targets = (a) => list(a.consumption?.targets).map((t) => (t.toObject ? t.toObject() : { ...t }));
        const consumesItem = acts.some((a) => targets(a).some((t) => t.type === "itemUses" && (!t.target || t.target === item.id)));
        if (itemMax > 0 && !consumesItem) {
          const a = acts[0];
          update[`system.activities.${a.id}.consumption.targets`] = [...targets(a), { type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
        }
        for (const a of acts) {
          const max = Number(a.uses?.max) || 0;
          if (max > 0 && !targets(a).some((t) => t.type === "activityUses")) {
            const base = update[`system.activities.${a.id}.consumption.targets`] ?? targets(a);
            update[`system.activities.${a.id}.consumption.targets`] = [...base, { type: "activityUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
          }
        }
        if (Object.keys(update).length) {
          await item.update(update);
          out.push({ actor: actor.name, objeto: item.name, cambios: Object.keys(update).length });
        }
      }
    }
    return out.length ? out : [{ actor: "—", objeto: "nada que arreglar", cambios: 0 }];
  }

  /* ======================= Imagen de las criaturas ======================= */
  const DEFAULT_ART = ["icons/svg/mystery-man.svg", "icons/svg/mystery-man-black.svg", ""];
  const artCache = new Map();
  async function artExists(src) {
    if (!src || DEFAULT_ART.includes(src)) return false;
    if (artCache.has(src)) return artCache.get(src);
    let ok = false;
    try { ok = (await fetch(src, { method: "HEAD" })).ok; } catch (err) { ok = false; }
    artCache.set(src, ok);
    return ok;
  }

  /** Token e imagen del actor: si uno falta y el otro existe, se copia; si faltan los dos, se registra. */
  async function ensureArt(actor) {
    if (!actor || !game.user.isGM) return { actor: actor?.name, fixed: false };
    const img = actor.img, tok = actor.prototypeToken?.texture?.src;
    const [hasImg, hasTok] = await Promise.all([artExists(img), artExists(tok)]);
    if (hasImg && hasTok) return { actor: actor.name, fixed: false, ok: true };
    if (!hasTok && hasImg) { await actor.update({ "prototypeToken.texture.src": img }); return { actor: actor.name, fixed: "token ← retrato" }; }
    if (!hasImg && hasTok) { await actor.update({ img: tok }); return { actor: actor.name, fixed: "retrato ← token" }; }
    await ctx.addEvent({ type: "art-missing", actor: actor.name, img, token: tok });
    return { actor: actor.name, fixed: false, missing: true, img, token: tok };
  }

  async function artAudit() {
    const actors = game.actors.filter((a) => a.type === "npc" && a.getFlag(MOD, "source"));
    const rows = [];
    for (const a of actors) {
      const r = await ensureArt(a);
      if (!r.ok) rows.push({ criatura: a.name, resultado: r.fixed ? `arreglado (${r.fixed})` : "sin imagen: asígnale una en su ficha", retrato: r.img ?? a.img, token: r.token ?? a.prototypeToken?.texture?.src });
    }
    return rows.length ? rows : [{ criatura: "—", resultado: "todas tienen imagen" }];
  }

  /* ======================= API ======================= */
  const api = {
    midiStatus: () => midiStatus(MOD),
    midiReport() {
      const st = midiStatus(MOD);
      const head = [
        { ajuste: "Midi-QOL", recomendado: "activo", actual: st.installed ? `${st.active ? "activo" : "instalado, inactivo"} ${st.version ?? ""}` : "no instalado", estado: st.active ? "ok" : "revisar", motivo: "" },
        { ajuste: "Integración del módulo", recomendado: "Automático", actual: st.mode, estado: st.use ? "ok" : "revisar", motivo: st.use ? "Midi resuelve los ataques" : "plan B del módulo" },
        { ajuste: "API completeActivityUse", recomendado: "sí", actual: st.api?.completeActivityUse ? "sí" : "no", estado: st.api?.completeActivityUse ? "ok" : "revisar", motivo: "Ataques de la IA con reacciones" },
        { ajuste: "DAE", recomendado: "activo (14.6+)", actual: st.dae ? `${st.dae.active ? "activo" : "inactivo"} ${st.dae.version}` : "no instalado", estado: st.dae?.active ? "ok" : "revisar", motivo: "Midi-QOL lo necesita" },
        { ajuste: "Times-up", recomendado: "desactivado", actual: st.timesUp ? `activo ${st.timesUp}` : "no", estado: st.timesUp ? "revisar" : "ok", motivo: "No es compatible con Foundry 14 (lo sustituye DAE)" },
        { ajuste: "Sistema dnd5e", recomendado: "el que pida Midi (14.7 → dnd5e 6.1)", actual: st.system ?? "?", estado: "desconocido", motivo: "La 0.7.0 se verificó en Node; falta la prueba en Foundry con esta versión" }
      ];
      return [...head, ...(st.active ? P.midiSettingsRows(midiConfig()) : [])];
    },
    usesAudit, usesFix, artAudit, ensureArt,
    async directDamageDialog() {
      const targets = [...(game.user.targets ?? [])].map((t) => t.document);
      if (!targets.length) { ui.notifications.warn("Marca primero el objetivo (tecla T)."); return null; }
      const opts = DAMAGE_TYPES.map((t) => `<option value="${t}">${DAMAGE_ES[t]}</option>`).join("");
      const r = await foundry.applications.api.DialogV2.prompt({
        window: { title: "Daño directo" },
        content: `<div class="mazmorra-dg"><p>Objetivo: <b>${esc(targets.map((t) => t.name).join(", "))}</b>. Lo tira y aplica GM-Servidor y queda en el chat.</p>
          <div class="form-group"><label>Fórmula</label><input type="text" name="f" value="1d8" autofocus></div>
          <div class="form-group"><label>Tipo</label><select name="t">${opts}</select></div>
          <div class="form-group"><label>Motivo</label><input type="text" name="l" value="Booming Blade (se movió)"></div></div>`,
        ok: { label: "Aplicar", callback: (event, button) => ({ formula: button.form.elements.f.value, type: button.form.elements.t.value, label: button.form.elements.l.value }) },
        rejectClose: false
      });
      if (!r) return null;
      try {
        const res = await ctx.net().request("dg.combat", { op: "direct", ...r, targetUuids: targets.map((t) => t.uuid) }, 15000);
        ui.notifications.info(`Daño directo ${res.total}: ${res.targets.join(" · ")}`);
        return res;
      } catch (err) {
        ui.notifications.warn(err.message);
        return null;
      }
    },
    dash: (kind = "action") => dash(kind),
    myEconomy() {
      const actor = game.user.character;
      const ec = actor ? economyContext(actor) : null;
      if (!ec) { ui.notifications.info("No estás en un combate de la mazmorra."); return null; }
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
      const speed = speedFor(actor);
      // v1.0.2: por qué la velocidad es menor que la de la ficha, y teletransporte pendiente.
      const why = P.speedExplain(speedBreakdown(actor));
      const txt = `${ec.isTurn ? "Tu turno" : "No es tu turno"} · ${P.economyText(eco, { attacksPerAction: P.attacksPerAction(actorFeatureIds(actor)) })} · movimiento ${eco.moveFt || 0}/${speed * (1 + (eco.dash || 0))} ft`
        + `${eco.teleportFt > 0 ? ` · teletransporte pendiente: ${eco.teleportFt} ft` : ""}${why ? ` · ${why}` : ""}`;
      ui.notifications.info(txt);
      return txt;
    },
    pure: P
  };

  return {
    useMidi: () => useMidi(MOD), npcAttack, npcAttackMode, npcPlanBRoll, npcRiders, pcAttackResolved, applyMastery, turnStart, activityEffects, handleRequest,
    prompts, rollPcSave, masteryInfo, speedBreakdown, // v1.1.0
    clientInit, ensureArt, masteryOf, isWeaponAttack, itemOf, api, P, attackModesOf, movementCheck, movementRecord, moveCostFt
  };
}
