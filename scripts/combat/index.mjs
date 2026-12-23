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

import * as V1118 from "../rules/v1118.mjs";
import * as V1113 from "../rules/v1113.mjs"; // v1.1.13
import * as V1119 from "../rules/v1119.mjs"; // v1.1.19
import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#15)
import * as V1111 from "../rules/v1111.mjs"; // v1.1.11 (#5)
import * as P from "./pure.mjs";
import { midiStatus, useMidi, midiConfig, npcAttackMidi, registerMidiClientHooks, registerAiRollGuard, aiRollOf, beginAiRoll, endAiRoll } from "./midi.mjs";
import RIDERS from "../rules/rider-rules.js";
import { Prompts, ownerUserOf } from "./prompt.mjs";
import * as G from "../rules/generic.mjs";
import * as V112 from "../rules/v112.mjs"; // v1.1.2
import * as V113 from "../rules/v113.mjs"; // v1.1.3
import * as V114 from "../rules/v114.mjs"; // v1.1.4
import * as V115 from "../rules/v115.mjs"; // v1.1.5
import * as P116 from "../rules/v116.mjs"; // v1.1.6
import { registerLateMidiGuard } from "./v117.mjs"; // v1.1.7 (#5)
import { initEngineClient, setTargets } from "./engine.mjs"; // v1.1.15
import { cardData, midiSaveEdge } from "../rules/v1115.mjs";
import * as V117 from "../rules/v117.mjs"; // v1.1.7
import * as V119 from "../rules/v119.mjs"; // v1.1.9
import * as Refunds from "./refunds.mjs"; // v1.1.9 (#1)
import { penaltyOfText } from "../rules/creature-rules.mjs"; // v1.1.15
import { interposeShieldOn } from "./v1119.mjs"; // v1.1.19 (#9)
import * as V1121 from "../rules/v1121.mjs"; // v1.1.21

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
const DAMAGE_ES = { acid: "ácido", bludgeoning: "contundente", cold: "frío", fire: "fuego", force: "fuerza", lightning: "relámpago", necrotic: "necrótico",
  piercing: "perforante", poison: "veneno", psychic: "psíquico", radiant: "radiante", slashing: "cortante", thunder: "trueno" };

export function initCombat(ctx) {
  // v1.1.2 (punto 3): la red del cliente. Antes la ventana de cobertura usaba `net`, que solo existía dentro de
  // clientInit: el ReferenceError se tragaba en el .then y tras "Atacar" no pasaba nada (ni nota ni ataque).
  let netRef = null;
  const masteryExecs = new V112.ExecRegistry(); // v1.1.2 (punto 8)
  const netOf = () => netRef ?? ctx.net?.() ?? null;
  // v1.1.6 (#3): el tipo de la nota va DESPUÉS de los datos (antes `kind` de los datos lo pisaba: "Nota desconocida" y
  // ningún pc-economy en el log desde la 1.1.4). El hueco gastado de la economía viaja en `slot`.
  const clientNote = (kind, data) => { try { netOf()?.request?.("dg.combat", { ...P116.noteData(data), op: "pc-note", kind }, 10000).catch(() => {}); } catch (err) { /* sin red */ } };
  /**
   * v1.1.2 (punto 3): relanza un uso cancelado por una ventana del módulo sobre la actividad REAL del actor (la que llega
   * al hook es una copia de trabajo de dnd5e/Midi). Devuelve { ok, error }.
   */
  async function relaunch(activity, why) {
    const item = itemOf(activity);
    const actor = activity?.actor ?? item?.actor;
    const live = actor?.items?.get?.(item?.id)?.system?.activities?.get?.(activity?.id) ?? activity;
    try {
      const r = await live.use();
      return { ok: r !== false && r !== undefined && r !== null, error: r ? null : "el uso no se completó (cancelado o sin resultado)" };
    } catch (err) {
      console.warn(`${MOD} | relanzar ${why}`, err);
      return { ok: false, error: err.message };
    }
  }
  const MOD = ctx.MOD;
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };

  // v1.1.0: preguntas a los jugadores con plazo (salvaciones, ataques de oportunidad, reparto del loot).
  const prompts = new Prompts({ MOD, game: () => game, net: () => ctx.net?.(), addEvent: (e) => ctx.addEvent(e) });

  /* ======================= Ajustes ======================= */
  const reg = (key, data) => game.settings.register(MOD, key, { scope: "world", config: true, ...data });
  // v1.1.15: retirado. Se registra oculto para no romper mundos que lo tengan guardado. Quién resuelve lo decide engine.mjs.
  reg("midiMode", { name: "Integración con Midi-QOL (retirado en la 1.1.15)", type: String, default: "auto", config: false });
  reg("autoPcDamage", { name: "Daño de los PJ automático al impactar", hint: "v1.1.15: cuando el ejecutor confirma el impacto (contando Parada y las demás reacciones), el navegador del jugador tira el daño solo. También el de los conjuros de salvación. Desactivado: lo pulsa el jugador en la tarjeta.", type: Boolean, default: true });
  reg("economyMode", {
    name: "Economía de acciones de los PJ en combate", hint: "Una acción (con los ataques de Ataque adicional), una acción adicional y una reacción. Avisar: pregunta antes de pasarse y lo anota en el chat. Bloquear: no deja. Fuera de su turno solo reacciones.",
    type: String, default: "soft", choices: { soft: "Avisar y preguntar", strict: "Bloquear", off: "Sin control" }
  });
  reg("npcOpenDoors", {
    name: "Los hostiles abren puertas", hint: "Una puerta cerrada (no atrancada) entre el hostil y su objetivo: la abre al llegar a ella (una por turno). Inteligentes: Inteligencia 5 o más y no bestias, cienos ni plantas.",
    type: String, default: "smart", choices: { smart: "Solo los inteligentes", all: "Todos", none: "Ninguno" }
  });
  // v1.1.11 (#11): decisión del usuario (13/12): Atacante salvaje también repite los dados extra que hace el propio arma.
  reg("savageWeaponExtra", { name: "Atacante salvaje: también los dados extra del arma", hint: "v1.1.11: además del dado del arma, repite los dados de daño extra que da el propio arma mágica (Matadragones, Lengua de fuego…). Nunca los de rasgos o conjuros (Ataque furtivo, Hex…).", type: Boolean, default: true });
  reg("masteryAuto", { name: "Maestrías de arma automáticas (PJ)", hint: "Derribar, Debilitar, Hostigar, Ralentizar, Empujar y Rozar se aplican solas; Hender y Mella dan el ataque extra en la economía de acciones.", type: Boolean, default: true });
  // v1.1.0 (decisión del usuario, 29/11): las salvaciones de los PJ las tira el jugador en su navegador; si no responde a
  // tiempo, las tira el ejecutor.
  reg("pcSavesInBrowser", { name: "Salvaciones de los PJ en el navegador del jugador", hint: "Contra los efectos y conjuros de los hostiles, se le pide la tirada al jugador. Si no responde en el plazo, se tira sola.", type: Boolean, default: true });
  reg("pcSaveTimeoutSec", { name: "Plazo para tirar una salvación (s)", type: Number, default: 30, range: { min: 5, max: 120, step: 5 } });
  reg("keepConcentration", { name: "Mantener la concentración al volver a usar un conjuro", hint: "Si el PJ ya se concentra en ese conjuro, sus otras actividades (daño de Hex, mover la marca de Marca del cazador…) no empiezan una concentración nueva y no se pierden sus efectos. Vale para cualquier conjuro con varias actividades.", type: Boolean, default: true });
  reg("npcRiders", { name: "Efectos secundarios de los ataques de los hostiles", hint: "Efectos de la actividad y salvaciones del mismo ataque. Con o sin Midi: drenajes que solo están en el texto (scripts/rules/rider-rules.js).", type: Boolean, default: true });
  reg("pcSaveEffects", { name: "Efectos de los conjuros de salvación de los PJ", hint: "El ejecutor tira la salvación de los hostiles marcados y aplica los efectos de la actividad (p. ej. Expulsar muertos vivientes, Inmovilizar persona).", type: Boolean, default: true });
  reg("pcHealAllies", { name: "Aplicar las curaciones de los PJ", hint: "La curación de un PJ (a otro PJ marcado o, sin objetivo, a sí mismo) la aplica el ejecutor.", type: Boolean, default: true });
  reg("movementMode", {
    name: "Movimiento de los PJ en su turno", hint: "Cuenta lo que recorre cada PJ en su turno (camino real) contra su velocidad; Correr (macro «Mazmorra: correr» o una actividad llamada Correr/Dash) la duplica y levantarse de Derribado cuesta la mitad. El teletransporte no cuenta. Avisar: deja moverse y lo anota en el chat. Bloquear: no deja pasarse.",
    type: String, default: "soft", choices: { soft: "Avisar (lo anota en el chat)", strict: "Bloquear", off: "Sin control" }
  });
  reg("autoAttackMode", { name: "Modo de ataque automático (sin ventana)", hint: "Los ataques con arma de los PJ no muestran la ventana de tirada: cuerpo a cuerpo si el objetivo está al alcance; lanzada si está más lejos y el arma es arrojadiza (desventaja a larga distancia). El ataque extra de arma ligera usa el modo «mano torpe» (sin modificador al daño). No modifica las armas.", type: Boolean, default: true });
  // v1.1.7 (#21): retirado. Se registra oculto para no romper mundos que lo tengan guardado; no se usa.
  reg("directDamage", { name: "Daño directo de los jugadores (retirado)", hint: "Retirado en la 1.1.7: toda petición se bloquea.", type: Boolean, default: false, config: false });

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
  // v1.1.4 (#23): arma del pacto (dato del objeto si existe; si no, la que ataca con Carisma o se llama "del pacto").
  const isPactWeapon = (item, activity = null) => !!(item?.system?.properties?.has?.("pac") || item?.flags?.dnd5e?.pactWeapon || item?.flags?.[MOD]?.pactWeapon
    || (activity?.attack?.ability ?? activity?.ability) === "cha" || /\b(pact|pacto)\b/i.test(item?.name ?? ""));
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
  async function activityEffects(activity, targetActor, { success = false, why = "", extraFlags = null } = {}) {
    const item = itemOf(activity);
    const refs = list(activity?.effects);
    const out = [];
    const v = ctx.v111?.();
    const effOf = (ref) => ref?.effect ?? item?.effects?.get?.(ref?._id ?? ref?.id);
    // v1.1.13: «Primer fallo / Segundo fallo» en una sola actividad: primero solo la primera fase; la segunda, al fallar la
    // salvación del final de su siguiente turno (followUpFinal). Y la CD y la característica quedan en el efecto para las
    // salvaciones que se repiten (antes no se guardaban y el PJ no volvía a tirar).
    const phases = activity?.type === "save" ? V1113.failurePhases(refs.map((r) => [...(effOf(r)?.statuses ?? [])]), `${item?.flags?.babele?.originalPayload?.description ?? ""} ${descriptionOf(item)}`) : null;
    const skipPhase = new Set(phases ? (extraFlags?.followUpFinal ? phases.first : phases.second) : []);
    const save = activity?.save ? { saveDc: V1113.saveDcOf(activity, { item }).dc, saveAbility: [...(activity.save.ability ?? [])][0] ?? null, activityId: activity.id } : {};
    for (const [i, ref] of refs.entries()) {
      const eff = effOf(ref);
      if (!eff || eff.transfer || skipPhase.has(i)) continue;
      if (success && !ref?.onSave) continue;
      const data = eff.toObject();
      delete data._id;
      data.origin = item?.uuid ?? data.origin;
      data.transfer = false;
      data.disabled = false;
      data.flags = { ...(data.flags ?? {}), [MOD]: { ...(data.flags?.[MOD] ?? {}), applied: why || true, at: Date.now(), ...save, ...(extraFlags ?? {}) } };
      // v1.1.15 (T4): «resta 1d6 a su daño y desventaja con Fuerza» (Aliento debilitador), «ensordecido: desventaja al atacar». Lo aplica
      // el módulo con esta marca; el compendio trae en su lugar −1d6 a las PRUEBAS de Fuerza, que el texto no dice.
      const penalty = penaltyOfText(`${item?.flags?.babele?.originalPayload?.description ?? ""} ${descriptionOf(item)}`);
      if (penalty) {
        data.flags[MOD].penalty = penalty;
        if (penalty.damageDie) { if (data.changes) data.changes = []; if (data.system?.changes) data.system.changes = []; }
      }
      // Petrificado no caduca solo (el de la Gorgona trae «1 turno» en los datos).
      if (extraFlags?.followUpFinal && [...(data.statuses ?? [])].includes("petrified")) data.duration = { ...(data.duration ?? {}), value: null, expiry: null };
      // v1.1.1 (punto 30.1): inmunidad del objetivo (el hook de creación también lo bloquea; aquí se dice en el resultado).
      const statuses = [...(data.statuses ?? [])];
      const imm = v ? v.V.immunityBlocks(v.immunitiesOf(targetActor), { statuses, name: data.name, sourceName: item?.name ?? "" }) : null;
      if (imm) { out.push(`inmune a ${data.name}`); continue; }
      // v1.1.1 (punto 23): ya tiene todos los estados que aplica el efecto (y no trae cambios): no se repite.
      if (statuses.length && statuses.every((st) => targetActor.statuses?.has?.(st)) && !list(data.changes ?? data.system?.changes).length) { out.push(`ya ${data.name}`); continue; }
      const [made] = await targetActor.createEmbeddedDocuments("ActiveEffect", [data]);
      if (made) out.push(made.name ?? data.name);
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
      applyFallback: (damages) => targetToken.actor.applyDamage(damages, { [MOD]: { attack: true } }) // v1.1.19 (#10)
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
      // v1.1.4 (#14): efectos con condición en el texto ("si el ataque deja al objetivo a 0 PG": Familiar vampírico, Araña
      // de fase). Con los PG reales tras el daño; sin condición, como antes.
      const cond = V114.riderConditionOf(`${activity?.description?.chatFlavor ?? ""} ${descriptionOf(item)}`);
      const condOk = V114.riderConditionMet(cond, { hp: Number(tActor.system?.attributes?.hp?.value), size: tActor.system?.traits?.size ?? null });
      if (!midi?.used && ok() && !condOk) notes.push(`condición no cumplida (${cond.kind === "zeroHp" ? `objetivo a ${tActor.system?.attributes?.hp?.value} PG` : `tamaño ${tActor.system?.traits?.size ?? "?"}`}): sin efectos`);
      if (!midi?.used && ok() && condOk) {
        const made = await activityEffects(activity, tActor, { why: `${token.name}: ${item.name}`, extraFlags: { sourceToken: token.uuid } });
        if (made.length) notes.push(`efectos: ${made.join(", ")}`);
        if (made.length && cond?.kind === "zeroHp" && ctx.isPC(targetToken)) { await tActor.setFlag(MOD, "stable", true).catch(() => {}); notes.push("estable"); }
      }
      // Salvaciones del mismo ataque (otra actividad de tipo salvación del objeto). Con Midi solo si no las tiró.
      if (!midi?.used || !midi.saves) {
        for (const act of list(item.system?.activities)) {
          if (act.id === activity.id || act.type !== "save") continue;
          // v1.1.13: la segunda salvación (Mordisco petrificante de la Cocatriz) la programa el módulo para más tarde: si se
          // tiraba aquí, un solo mordisco petrificaba.
          { const acts = list(item.system?.activities);
            if (V114.isFollowUpActivity({ name: act.name ?? "", activationType: act.activation?.type ?? "", siblings: acts.length, isFirst: acts.indexOf(act) === 0, type: act.type })) continue; }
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
    const { dc } = V1113.saveDcOf(act, { actor: source?.actor ?? null }); // v1.1.13: CD única
    if (!dc) { await ctx.addEvent({ type: "ai-cast-skip", npc: source?.name ?? null, spell: act.item?.name ?? act.name, why: "sin CD" }); return null; }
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
      let mult = !success ? 1 : onSave === "full" ? 1 : onSave === "none" ? 0 : 0.5;
      if (mult > 0) {
        const rolls = await act.rollDamage({}, { configure: false }, { create: true });
        // v1.1.19 (#9): Shield Master (Interpose Shield).
        const rawPre = (rolls ?? []).reduce((s, r) => s + Math.max(0, Number(r.total) || 0), 0);
        mult = await interposeShieldOn({ token: tToken, ability, success, onSave, mult, damage: rawPre, what: act.item?.name ?? act.name ?? "efecto" });
        const damages = (rolls ?? []).map((r) => ({ value: Math.max(0, Number(r.total) || 0), type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
        const before = ctx.hpOf(tToken).value;
        if (mult > 0) await tActor.applyDamage(damages, { multiplier: mult });
        const after = ctx.hpOf(tToken).value;
        const raw = damages.reduce((s, d) => s + d.value, 0);
        if (ctx.isPC(tToken)) await ctx.onPcDamaged(tActor, before, after, Math.round(raw * mult), false).catch(() => {});
        parts.push(`${Math.round(raw * mult)} de daño`);
      }
    }
    const effs = await activityEffects(act, tActor, { success, why: `${source?.name}: ${act.item?.name}`, extraFlags: source?.uuid ? { sourceToken: source.uuid } : null });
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
  async function rollPcSave(tActor, tToken, { ability, dc = null, what = "", source = null, conditions = [], concentration = false } = {}) {
    const timeoutMs = Math.max(5, Number(S("pcSaveTimeoutSec", 30)) || 30) * 1000;
    // v1.1.1 (punto 30.2): ventaja por un rasgo de la ficha leído de la descripción (Ascendencia feérica contra hechizado…).
    const v = ctx.v111?.();
    let edge = v ? v.V.saveAdvantageFor(v.saveRulesOf(tActor), conditions) : null;
    // v1.1.11 (#5): Esquivar da ventaja en las salvaciones de Destreza.
    if (!edge && ability === "dex") {
      const mv = tActor.system?.attributes?.movement ?? {};
      const speedFt = Math.max(0, ...["walk", "fly", "swim", "climb", "burrow"].map((k) => Number(mv[k]) || 0));
      if (V1111.dodgeDexSaveAdvantage({ statuses: [...(tActor.statuses ?? [])], speedFt })) edge = { condition: "efectos que piden Destreza (esquivando)" };
    }
    // v1.1.15: ventaja o desventaja de los efectos con claves de Midi, y caducidad de los que duran «hasta su próxima salvación».
    const flags = useMidi(MOD) ? { advantage: false, disadvantage: false } : midiSaveEdge(tActor.flags?.["midi-qol"], ability);
    // v1.1.18 (#11): la de concentración tiene sus propias ventajas (War Caster, la ficha, Midi).
    if (concentration) {
      const mf = tActor.flags?.["midi-qol"] ?? {}, on = (v) => v === true || v === 1 || v === "1" || v === "true";
      const ce = V1118.concentrationEdge({ warCaster: list(tActor.items).some((i) => i.type === "feat" && V1118.isWarCaster({ identifier: i.system?.identifier, name: i.name, originalName: i.flags?.babele?.originalName ?? i.flags?.babele?.originalPayload?.name })),
        mode: tActor.system?.attributes?.concentration?.roll?.mode, flags: { advantage: on(mf.advantage?.concentration), disadvantage: on(mf.disadvantage?.concentration) } });
      if (ce.advantage && !edge) edge = { condition: "perder la concentración", from: ce.why };
      if (ce.disadvantage) flags.disadvantage = true;
    }
    if (tToken?.parent) setTimeout(() => { v?.fire?.(tToken.parent, { type: "save", tokenId: tToken.id })?.catch?.(() => {}); }, 0);
    const user = S("pcSavesInBrowser", true) ? ownerUserOf(tActor, game.users) : null;
    let asked = null;
    if (user) {
      const combat = combatOfToken(tToken);
      if (combat) ctx.extendAiDeadline(combat.id, timeoutMs + 5000);
      const abil = CONFIG.DND5E?.abilities?.[ability]?.label ?? ability;
      asked = await prompts.ask({ userId: user.id, kind: "save", title: `Salvación de ${abil}`, timeoutMs,
        html: `<p><b>${esc(source?.name ?? "Un enemigo")}</b> → <b>${esc(tActor.name)}</b>: ${esc(what)}.</p><p>Tira una salvación de <b>${esc(abil)}</b>${dc ? ` (CD ${dc})` : ""}${edge ? ` <b>con ventaja</b> (${esc(edge.from ?? "un rasgo tuyo")}: contra ${esc(edge.condition)})` : ""}.</p><p><i>Si no tiras a tiempo, se tira sola.</i></p>`,
        buttons: [{ id: "roll", label: "Tirar la salvación" }], data: { actorUuid: tActor.uuid, ability, dc, advantage: !!edge || flags.advantage, disadvantage: flags.disadvantage, concentration } });
      const t = Number(asked?.payload?.total);
      await ctx.addEvent({ type: "pc-save-ask", pc: tActor.name, user: user.name, ability, dc, what, answered: !!asked.answered, advantage: !!edge || flags.advantage, total: Number.isFinite(t) ? t : null, ms: asked.ms, timedOut: !!asked.timedOut, lateMs: asked.lateMs ?? null });
      if (asked.answered && Number.isFinite(t)) return { total: t, by: "jugador", ms: asked.ms };
    }
    const cfg = { target: dc ?? undefined, ...(edge || flags.advantage ? { advantage: true } : {}), ...(flags.disadvantage ? { disadvantage: true } : {}) };
    const res = concentration && typeof tActor.rollConcentration === "function" ? await tActor.rollConcentration(cfg, { configure: false }, { create: true }) : await tActor.rollSavingThrow({ ability, ...cfg }, { configure: false }, { create: true });
    const roll = Array.isArray(res) ? res[0] : res;
    return { total: roll?.total ?? null, by: asked?.timedOut ? "plazo" : "ejecutor", ms: asked?.ms ?? 0, advantage: !!edge };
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
          // v1.1.1 (punto 1): Debilitar es una marca visible en el objetivo (se gasta en su próximo ataque o al empezar tu turno).
          const v = ctx.v111?.();
          if (v) await v.addMark(tTok, attackerToken, { mode: "disadvantage", on: "attack", by: "any", uses: 1, until: { event: "turnStart", of: "source" } }, "Debilitar", "icons/svg/downgrade.svg");
          else await tTok.setFlag(MOD, "sap", { by: attackerToken.id, round: combat?.round ?? 0 });
          notes.push(`Debilitar: ${tTok.name} tiene desventaja en su próximo ataque`);
        } else if (a.do === "vex") {
          // v1.1.1: Hostigar también es una marca en el objetivo (solo para quien la puso, hasta el fin de tu próximo turno).
          const v = ctx.v111?.();
          if (v) await v.addMark(tTok, attackerToken, { mode: "advantage", on: "attacked", by: "source", uses: 1, until: { event: "turnEnd", of: "source" } }, "Hostigar", "icons/svg/target.svg");
          else await attackerToken.setFlag(MOD, "vex", { target: tTok.id, round: combat?.round ?? 0 });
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
          // v1.1.1 (punto 30.3): propiedades del arma (mágica, plata, adamantina) para las resistencias del objetivo.
          const props = [...(item?.system?.properties ?? [])].filter((x) => ["mgc", "sil", "ada"].includes(x));
          await tTok.actor.applyDamage([{ value: mod, type, properties: new Set(props) }]);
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
      // v1.1.1 (punto 18): de dónde sale la maestría (arma o arma base 2024) y las armas que domina el PJ.
      const mi = masteryInfo(item, actor);
      const known = actor?.system?.traits?.weaponProf?.mastery?.value;
      await ctx.addEvent({ type: "pc-mastery", pc: actor?.name, item: item?.name, mastery, notes, by: mi.by ?? null, base: item?.system?.type?.baseItem ?? null, masteries: known ? [...(known.values?.() ?? known)] : [] });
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
  // v1.1.1 (punto 2): resultados de los ataques de oportunidad de los PJ, por id de la pregunta.
  const oaWaiters = new Map();
  const oaEarly = new Map();
  function waitOaResult(id, ms = 20000) {
    if (!id) return Promise.resolve({ timeout: true });
    if (oaEarly.has(id)) { const r = oaEarly.get(id); oaEarly.delete(id); return Promise.resolve(r); }
    return new Promise((resolve) => {
      const timer = setTimeout(() => { oaWaiters.delete(id); resolve({ timeout: true }); }, ms);
      oaWaiters.set(id, (r) => { clearTimeout(timer); oaWaiters.delete(id); resolve(r); });
    });
  }

  async function handleRequest(userId, data) {
    const user = game.users.get(userId);
    const err = (code, text) => { const e = new Error(text ?? code); e.code = code; throw e; };
    // v1.1.7 (backlog 1.1.7 #21, decisión del usuario 08/12): el daño directo no debe ocurrir. Log del 07/12: 10d8 y
    // 1d100+100 para rematar a los súcubos. Toda petición se bloquea y queda como posible "hack". El daño de Booming Blade
    // al moverse lo aplica el módulo solo (combat/v114.mjs, marca boomingBlade).
    if (data.op === "direct") {
      const v = V117.directDamageVerdict(data);
      const targets = [];
      for (const u of (data.targetUuids ?? []).slice(0, 6)) { const t = await fromUuid(u).catch(() => null); if (t) targets.push(t.name ?? u); }
      const tok = [...(game.scenes ?? [])].flatMap((sc) => [...(sc.tokens ?? [])]).find((t) => ctx.isPC(t) && t.actor?.testUserPermission?.(user, "OWNER") && inInstance(t.parent));
      const combat = tok ? game.combats.find((c) => c.combatants.some((x) => x.tokenId === tok.id)) : null;
      await ctx.addEvent({ type: "integrity-hack", user: user?.name ?? null, pc: tok?.name ?? null, category: v.category, why: v.why,
        formula: String(data.formula ?? "").slice(0, 60), damageType: data.type ?? null, label: String(data.label ?? "").slice(0, 60), targets, combat: combat?.id ?? null, round: combat?.round ?? null });
      if (tok) await ctx.say(tok.parent, `<p><i>${esc(tok.name)}: acción bloqueada por seguridad (daño directo). Queda registrada.</i></p>`).catch(() => {});
      err("blocked", "Acción bloqueada por seguridad: el daño directo no está permitido. Si el combate está atascado, usa la macro \"Mazmorra: combate atascado\".");
    }
    // v1.1.7 (#20): un jugador del combate avisa de que está atascado.
    if (data.op === "unstuck") {
      const tok = [...(game.scenes ?? [])].flatMap((sc) => [...(sc.tokens ?? [])]).find((t) => ctx.isPC(t) && t.actor?.testUserPermission?.(user, "OWNER") && inInstance(t.parent));
      const combat = tok ? game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tok.id)) : null;
      if (!combat) err("no-combat", "Tu personaje no está en un combate de la mazmorra.");
      return { result: await ctx.unstickCombat(combat, user?.name ?? null) };
    }
    if (data.op === "answer") return prompts.answer(userId, data);
    if (data.op === "ask-seen") return prompts.seen(userId, data); // v1.1.20 (#10)
    if (data.op === "turn-clock") return { clock: ctx.clockFor?.(userId) ?? null }; // v1.1.20 (#4)
    // v1.1.1
    if (data.op === "oa-result") {
      const r = { hit: data.hit ?? null, total: data.total ?? null, item: data.item ?? null, error: data.error ?? null };
      const w = oaWaiters.get(data.id);
      if (w) w(r); else { oaEarly.set(data.id, r); setTimeout(() => oaEarly.delete(data.id), 60000); }
      return { ok: true };
    }
    if (data.op === "pc-roll") return ctx.v111?.()?.handlePcRoll(user, data) ?? { ok: false };
    // v1.1.1 (punto 5): opciones de un rasgo al impactar que mueven (Enjambre reunido).
    if (data.op === "on-hit-move") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      if (!actor?.testUserPermission?.(user, "OWNER")) err("not-allowed");
      const t = data.targetUuid ? await fromUuid(data.targetUuid).catch(() => null) : null;
      const tTok = t?.documentName === "Token" ? t : t?.token ?? null;
      const scene = tTok?.parent ?? game.scenes.find((sc) => sc.tokens.some((x) => x.actor?.id === actor.id && inDungeon(sc)));
      const pcTok = tokenOfActorInScene(actor, scene);
      if (!pcTok) err("bad-target", "Tu personaje no está en la mazmorra.");
      if (data.kind === "step") {
        const c = combatOfToken(pcTok);
        const cbt = c?.combatants.find((x) => x.tokenId === pcTok.id);
        if (cbt) {
          const eco = P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(c), isTurn: c.combatant?.id === cbt.id });
          await cbt.setFlag(MOD, "economy", { ...eco, freeStepPending: true });
        }
        await ctx.addEvent({ type: "pc-on-hit", pc: actor.name, feature: String(data.feature ?? "").slice(0, 60), option: "moverse 5 ft" });
        await ctx.say(scene, `<p><i>${esc(actor.name)} (${esc(data.feature ?? "rasgo")}): puede moverse 5 ft sin gastar movimiento ni provocar ataques de oportunidad.</i></p>`);
        return { ok: true };
      }
      if (data.kind === "push" && tTok?.actor && !ctx.isPC(tTok)) {
        const dc = Number(data.dc) || Number(actor.system?.attributes?.spell?.dc) || 13;
        const res = await tTok.actor.rollSavingThrow({ ability: data.ability ?? "str", target: dc }, { configure: false }, { create: true });
        const total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
        const saved = total !== null && total >= dc;
        let moved = null;
        if (!saved) moved = await ctx.pushToken(scene, pcTok, tTok, Math.max(1, Math.round((Number(data.feet) || 15) / 5)));
        await ctx.addEvent({ type: "pc-on-hit", pc: actor.name, feature: String(data.feature ?? "").slice(0, 60), option: "mover al objetivo", target: tTok.name, dc, total, saved, cells: moved?.cells ?? 0 });
        await ctx.say(scene, `<p><i>${esc(actor.name)} (${esc(data.feature ?? "rasgo")}): ${esc(tTok.name)} ${saved ? `resiste (${total} vs CD ${dc})` : `falla (${total} vs CD ${dc}) y ${moved?.cells ? `se desplaza ${moved.cells * 5} ft` : `no se puede mover (${moved?.why ?? "sin sitio"})`}`}.</i></p>`);
        return { ok: true, saved };
      }
      return { ok: false };
    }
    if (data.op === "mark-move") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      if (actor?.testUserPermission?.(user, "OWNER")) ctx.v111?.()?.noteMarkMove(actor);
      return { ok: true };
    }
    // v1.1.2 (regla de trabajo 8): notas del cliente para el log (solo tipos conocidos, campos recortados, sin datos ajenos).
    if (data.op === "pc-note") {
      const KINDS = { "use-blocked": "pc-use-blocked", "cover-error": "pc-cover-error", grant: "pc-grant", savage: "pc-on-hit", heal: "pc-heal",
        "deflect-skip": "pc-reaction", "mark-choice": "pc-mark-choice", "relaunch-error": "pc-relaunch-error",
        economy: "pc-economy", "pc-cast": "pc-cast", "heal-retarget": "pc-heal-retarget", "damage-ignored": "pc-damage-ignored", "mark-move-denied": "mark-move-denied",
        "use-cancelled": "pc-use-cancelled", "midi-late": "midi-late-workflow", // v1.1.7 (#5)
        // v1.1.9 (#6): estos tres estaban detrás del comentario anterior y salían como `pc-note-unknown` desde la 1.1.7.
        ammo: "pc-ammo", maneuver: "pc-maneuver-use", "blade-cantrip": "pc-blade-cantrip", // v1.1.4
        "use-refund": "pc-use-refund", "no-target": "pc-use-blocked", "thrown-confirm": "pc-thrown-confirm", "thrown-empty": "pc-thrown-empty", // v1.1.9 (#1, #4)
        "combat-viewed": "combat-viewed-mismatch", "foreign-combatant": "foreign-combatant-blocked", // v1.1.9 (#13)
        "economy-denied": "pc-economy-denied", "economy-revert": "pc-economy-revert", "economy-reapply": "pc-economy-reapply", // v1.1.5 (#2)
        "stealth-denied": "stealth-reroll-denied", "stealth-roll": "pc-stealth-attempt", stand: "pc-stand", "stand-declined": "pc-stand-declined", "stand-denied": "pc-stand-denied", // v1.1.5 (#1, #5)
        "roll-dialog": "pc-roll-dialog", "attack-mode-reset": "pc-attack-mode-reset", "sneak-check": "pc-sneak-check", // v1.1.6 (#18, #7)
        "feature-denied": "pc-feature-denied", // v1.1.10 (#6, #16)
        "ammo-auto": "pc-ammo-auto", "target-confirm": "pc-target-confirm", "reaction-denied": "pc-reaction-denied", // v1.1.11 (#4, #14)
        "usage-dialog": "pc-usage-dialog", "charmed-denied": "pc-charmed-denied", // v1.1.16
        "foreign-dialog": "pc-foreign-dialog", "rider-retarget": "pc-rider-retarget", // v1.1.17
        "cast-cost": "pc-cast-cost", "use-no-charges": "pc-use-no-charges", "use-warning": "pc-use-warning", "damage-type": "pc-damage-type", // v1.1.19
        "turn-clock": "pc-turn-clock", disengage: "pc-disengage", "range-warning": "pc-range-warning", "oa-damage-late": "pc-oa-damage-late",
        zephyr: "pc-zephyr", "target-choice": "pc-target-choice" }; // v1.1.21 // v1.1.19
      // v1.1.6 (#3): una nota desconocida se registra (antes se descartaba sin rastro).
      const type = KINDS[data.kind] ?? "pc-note-unknown";
      const clean = {};
      for (const [k, v] of Object.entries(data)) {
        if (k === "op" || k === "kind") continue;
        if (v === null || typeof v === "number" || typeof v === "boolean") clean[k] = v;
        else if (typeof v === "string") clean[k] = v.slice(0, 200);
        else if (Array.isArray(v)) clean[k] = v.slice(0, 12).map((x) => (typeof x === "object" ? JSON.parse(JSON.stringify(x)) : x));
      }
      if (type === "pc-note-unknown") clean.noteKind = String(data.kind ?? "").slice(0, 40);
      await ctx.addEvent({ type, user: user?.name ?? null, ...clean, via: "cliente" });
      if (type === "pc-cast") try { ctx.v117?.()?.noteCast(clean); } catch (err) { /* nada */ } // v1.1.7 (#22)
      return { ok: true };
    }
    if (data.op === "cover-note") {
      await ctx.addEvent({ type: "pc-cover", user: user?.name ?? null, pc: String(data.pc ?? "").slice(0, 60), target: String(data.target ?? "").slice(0, 60), level: data.level, decision: data.decision,
        cause: data.cause ? String(data.cause).slice(0, 120) : null, item: data.item ? String(data.item).slice(0, 60) : null, ...(data.decision === "atacar" ? { launched: !!data.launched, bonusBy: data.bonusBy ?? null, error: data.error ? String(data.error).slice(0, 200) : null } : {}) });
      return { ok: true };
    }
    if (data.op === "cover") {
      const t = await fromUuid(data.targetUuid).catch(() => null);
      const tok = t?.documentName === "Token" ? t : t?.token ?? null;
      const ac = Number(data.ac);
      if (!tok?.actor || ctx.isPC(tok) || ![2, 5].includes(ac)) return { ok: false };
      // Si Midi ya calcula la cobertura, no se suma otra vez.
      let midiCover = "none";
      try { midiCover = game.settings.get("midi-qol", "ConfigSettings")?.optionalRules?.coverCalculation ?? "none"; } catch (err) { /* sin Midi */ }
      if (useMidi(MOD) && midiCover && midiCover !== "none") return { ok: true, by: "midi" };
      const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
      // v1.1.6 (#5): una sola cobertura del módulo a la vez (log del 04/12, 14:14–14:15: tres efectos apilados).
      const prevCover = [...(tok.actor.effects ?? [])].filter((e) => e.flags?.[MOD]?.cover).map((e) => e.id);
      if (prevCover.length) await tok.actor.deleteEmbeddedDocuments("ActiveEffect", prevCover).catch(() => {});
      await tok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${ac === 2 ? "Cobertura media" : "Cobertura de tres cuartos"} (+${ac} CA)`, img: "icons/svg/shield.svg",
        changes: [{ key: "system.attributes.ac.bonus", mode: ADD, value: `+${ac}` }, { key: "system.abilities.dex.bonuses.save", mode: ADD, value: `+${ac}` }],
        flags: { dae: { specialDuration: ["isAttacked", "turnEndSource"] }, [MOD]: { cover: ac } } }]);
      return { ok: true, by: "módulo" };
    }
    if (String(data.op ?? "").startsWith("v119-")) return (await ctx.v119?.()?.handle?.(user, data)) ?? { ok: false }; // v1.1.9 (#4)
    if (data.op === "cover-clear") {
      // v1.1.6 (#5): quitar la cobertura que puso un ataque que no llegó a tirarse.
      const t = await fromUuid(data.targetUuid).catch(() => null);
      const tok = t?.documentName === "Token" ? t : t?.token ?? null;
      const list = [...(tok?.actor?.effects ?? [])].filter((e) => e.flags?.[MOD]?.cover);
      if (list.length) await tok.actor.deleteEmbeddedDocuments("ActiveEffect", list.map((e) => e.id)).catch(() => {});
      await ctx.addEvent({ type: "pc-cover-cleared", user: user?.name ?? null, target: tok?.name ?? null, removed: list.length });
      return { ok: true, removed: list.length };
    }
    if (data.op === "mastery-skip") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      // v1.1.10 (#17): fuera de una mazmorra no se registra (log del 11/12 22:15).
      if (actor?.testUserPermission?.(user, "OWNER") && dungeonSceneOfActor(actor, game.scenes)) await noteMasterySkip(actor, String(data.item ?? "?"), String(data.why ?? "").slice(0, 200));
      return { ok: true };
    }
    if (data.op === "mastery") {
      const actor = await fromUuid(data.actorUuid).catch(() => null);
      if (!actor || !actor.testUserPermission?.(user, "OWNER")) err("not-allowed");
      // v1.1.2 (punto 8): una maestría por impacto (identificador del ataque).
      if (!masteryExecs.first(data.execId)) {
        await ctx.addEvent({ type: "dup-request", op: "mastery", pc: actor.name, execId: String(data.execId).slice(0, 120), total: masteryExecs.dups });
        return { notes: [], dup: true };
      }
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
  const oaUses = new Set(); // v1.1.1 (punto 2): actividades lanzadas como ataque de oportunidad (cuentan como reacción)
  const INCAP_PC = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified"];

  function economyContext(actor) {
    for (const c of game.combats) {
      if (!c.getFlag(MOD, "encounter") || !c.started) continue;
      const cbt = c.combatants.find((x) => x.actor?.id === actor.id || x.token?.actor?.id === actor.id);
      if (!cbt) continue;
      return { combat: c, cbt, isTurn: c.combatant?.id === cbt.id, turnKey: ctx.turnKey(c) };
    }
    return null;
  }

  /**
   * v1.1.1 (punto 7, decisión del usuario 01/12): cobertura del objetivo (SRD 5.2.1) antes de gastar la acción. Total: no se
   * puede elegir como objetivo (solo Cancelar). Media o tres cuartos: Atacar (con +2 / +5 a la CA del objetivo en este
   * ataque) o Cancelar. Cancelar no gasta nada.
   */
  /**
   * v1.1.6 (#6): sin munición no hay ataque (regla 2024, *Ammunition*). Log del 04/12, 14:10:02: un disparo con Flechas a 0.
   * Se cancela antes de gastar la acción y se avisa al jugador.
   */
  function onPreUseAmmo(activity) {
    try {
      if (game.user.isGM || activity?.type !== "attack") return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.type !== "weapon") return undefined;
      const scene = tokenOfActor(actor)?.parent;
      if (!inDungeon(scene)) return undefined; // v1.1.16 (#3): antes ctx.isDungeonScene, que no existía: nunca se comprobaba
      const props = item.system?.properties;
      const needsAmmo = !!(props?.has?.("amm") || (Array.isArray(props) && props.includes("amm")));
      if (!needsAmmo) return undefined;
      const ammoType = item.system?.ammunition?.type ?? null;
      const ammo = [...(actor.items ?? [])].filter((i) => i.type === "consumable" && i.system?.type?.value === "ammo")
        .map((i) => ({ id: i.id, name: i.name, qty: Number(i.system?.quantity) || 0, type: i.system?.type?.subtype ?? null }));
      const selectedId = item.flags?.dnd5e?.last?.[activity.id]?.ammunition ?? null;
      const d = P116.ammoDecision({ needsAmmo, ammoType, selectedId, ammo });
      if (d.ok) {
        // v1.1.16: la pila con munición la pone presetAmmo al tirar. Aquí se tocaba el objeto (updateSource), que deja el arma
        // sin bonificadores (ver onPreUseMode); no se notó porque esta comprobación nunca llegaba a ejecutarse.
        return undefined;
      }
      // Un arma con cargador dispara lo que lleva dentro, aunque no queden balas en el inventario (combat/v114.mjs).
      if (Number(item.system?.uses?.max) > 0 && list(activity.consumption?.targets).some((t) => t?.type === "itemUses")) return undefined;
      ui.notifications.warn(`${item.name}: ${d.why}. No se gasta tu acción.`);
      clientNote("ammo", { pc: actor.name, item: item.name, why: d.why, ammo: d.name ?? null, qty: 0 });
      return false;
    } catch (err) {
      console.warn(`${MOD} | munición`, err);
      return undefined;
    }
  }

  /**
   * v1.1.10 (#9, log del 11/12 11:08:42 y 11:12:20): un ataque de oportunidad no abre la ventana de cobertura. Antes, la
   * ventana paraba el uso, el resultado salía vacío al momento (`hit: false, total: null`), la IA seguía y el ataque real
   * llegaba en el turno siguiente (y coincidió con el combate colgado del punto 2). Ahora la cobertura se aplica sola
   * antes de atacar; con cobertura total no se ataca.
   * @returns {Promise<{ level: string, ac?: number, cause?: string }>}
   */
  async function oaApplyCover(actor, tok) {
    try {
      const target = tok?.document ?? tok;
      const me = tokenOfActor(actor);
      const scene = me?.parent ?? target?.parent;
      if (!scene || !target || !ctx.coverOf) return { level: "none" };
      const c = ctx.coverOf(scene, me, target) ?? { level: "none" };
      if (c.level === "none") return c;
      netOf()?.request?.("dg.combat", { op: "cover-note", pc: actor.name, target: target.name, level: c.level, cause: c.cause ?? null, decision: "automática (ataque de oportunidad)", item: null }, 10000).catch(() => {});
      if (c.level !== "total") await netOf()?.request?.("dg.combat", { op: "cover", targetUuid: target.uuid, level: c.level, ac: c.ac }, 10000).catch(() => null);
      return c;
    } catch (err) { return { level: "none" }; }
  }

  function onPreUseCover(activity) {
    try {
      if (game.user.isGM || activity?.type !== "attack") return undefined;
      if (oaUses.has(activity.uuid)) return undefined; // v1.1.10 (#9): la cobertura del ataque de oportunidad ya está aplicada
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.flags?.[MOD]?.flee) return undefined;
      if (bypass.has(`c:${activity.uuid}`)) { bypass.delete(`c:${activity.uuid}`); return undefined; }
      const token = tokenOfActor(actor);
      const scene = token?.parent;
      if (!inDungeon(scene) || !ctx.coverOf) return undefined;
      const targets = [...(game.user?.targets ?? [])].map((t) => t.document).filter((t) => t?.parent?.id === scene.id && !ctx.isPC(t));
      if (!targets.length) return undefined;
      const RANK = { none: 0, half: 1, threeQuarters: 2, total: 3 };
      const covers = targets.map((t) => ({ t, c: ctx.coverOf(scene, token, t) })).sort((a, b) => RANK[b.c.level] - RANK[a.c.level]);
      const worst = covers[0];
      // v1.1.20 (#9): alcance largo (u otro motivo) que anula una ventaja que tendría: se avisa antes de gastar la acción.
      const edge = targets.length === 1 ? ctx.edgeLost?.(token, targets[0], activity) ?? null : null;
      const warned = edge?.lost ? `<p>${esc(edge.text)}</p>` : "";
      if (!worst || (worst.c.level === "none" && !warned)) return undefined;
      if (warned) clientNote("range-warning", { pc: actor.name, item: item?.name ?? null, target: targets[0].name, why: edge.why.join("; ") });
      const covered = worst.c.level !== "none";
      const V = ctx.v111?.()?.V;
      const label = V?.COVER_ES?.[worst.c.level] ?? worst.c.level;
      if (worst.c.level === "total") {
        foundry.applications.api.DialogV2.wait({ window: { title: "Cobertura total" }, rejectClose: false,
          content: `<p><b>${esc(worst.t.name)}</b> tiene <b>cobertura total</b>: no puedes elegirlo como objetivo de un ataque.</p><p>No se gasta tu acción.</p>`,
          buttons: [{ action: "cancel", label: "Cancelar", default: true }] }).catch(() => {});
        netOf()?.request?.("dg.combat", { op: "cover-note", pc: actor.name, target: worst.t.name, level: "total", cause: worst.c.cause ?? null, decision: "cancelar", item: item?.name ?? null }, 10000).catch(() => {});
        return false;
      }
      foundry.applications.api.DialogV2.wait({ window: { title: covered ? "Cobertura" : "Pierdes la ventaja" }, rejectClose: false,
        content: `${warned}${!covered ? "<p>¿Atacas igualmente? Si cancelas, no se gasta tu acción.</p>" : `<p><b>${esc(worst.t.name)}</b> tiene <b>${esc(label)}</b>${worst.c.cause ? ` (${esc(worst.c.cause)})` : ""}: +${worst.c.ac} a su CA (y a sus salvaciones de Destreza).</p><p>¿Atacas igualmente? Si cancelas, no se gasta tu acción.</p>`}`,
        buttons: [{ action: "attack", label: "Atacar", default: true }, { action: "cancel", label: "Cancelar" }] })
        .then(async (choice) => {
          const note = { pc: actor.name, target: worst.t.name, level: worst.c.level, cause: worst.c.cause ?? null, decision: choice === "attack" ? "atacar" : "cancelar", item: item?.name ?? null };
          if (choice !== "attack") { if (covered) netOf()?.request?.("dg.combat", { op: "cover-note", ...note }, 10000).catch(() => {}); return; }
          let bonus = null;
          if (covered) try { bonus = await netOf()?.request?.("dg.combat", { op: "cover", targetUuid: worst.t.uuid, level: worst.c.level, ac: worst.c.ac }, 10000); } catch (err) { bonus = { ok: false, error: err.message }; }
          bypass.add(`c:${activity.uuid}`);
          // v1.1.6 (#5): la economía ya se comprobó en este uso (hook anterior): no se vuelve a preguntar al relanzar.
          if (pending.has(activity.uuid)) bypass.add(activity.uuid);
          const r = await relaunch(activity, "cobertura");
          bypass.delete(`c:${activity.uuid}`);
          bypass.delete(activity.uuid);
          if (!r.ok) {
            // v1.1.9 (#5): la acción se devuelve ya (antes, a los 10 s: el segundo intento se bloqueaba).
            const back = await ctx.v115?.()?.revertNow?.(activity.uuid, "el ataque no se hizo (ventana de cobertura)").catch(() => false);
            ui.notifications.warn(`${item?.name ?? "Ataque"}: no se llegó a hacer el ataque (${r.error}). No se gasta tu acción${back ? ": puedes volver a atacar" : ""}.`);
            // v1.1.6 (#5): sin ataque no hay cobertura que caduque con él: se quita el efecto que se puso para este ataque.
            if (bonus?.by === "módulo") netOf()?.request?.("dg.combat", { op: "cover-clear", targetUuid: worst.t.uuid }, 10000).catch(() => {});
            pending.delete(activity.uuid);
          }
          if (covered) netOf()?.request?.("dg.combat", { op: "cover-note", ...note, bonusBy: bonus?.by ?? null, launched: r.ok, error: r.error }, 10000).catch(() => {});
        }).catch((err) => { console.warn(`${MOD} | cobertura`, err); clientNote("cover-error", { pc: actor.name, error: err?.message ?? String(err) }); });
      return false;
    } catch (err) {
      console.warn(`${MOD} | cobertura`, err);
      return undefined;
    }
  }

  function onPreUse(activity, usage = null) {
    try {
      const mode = S("economyMode", "soft");
      if (mode === "off" || game.user.isGM) return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.flags?.[MOD]?.flee) return undefined;
      if (bypass.has(activity.uuid)) { bypass.delete(activity.uuid); return undefined; }
      const ec = economyContext(actor);
      if (!ec) return undefined;
      const zephyr = V1121.isZephyr({ identifier: identifierOf(item), name: item?.name, originalName: item?.flags?.babele?.originalName }); // v1.1.21: es para uno mismo, esté marcado quien esté
      // v1.1.1 (punto 2): ataque de oportunidad lanzado por el módulo: es la reacción del PJ (fuera de su turno).
      if (oaUses.has(activity.uuid)) {
        oaUses.delete(activity.uuid);
        const eco0 = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
        pending.set(activity.uuid, { at: Date.now(), combatId: ec.combat.id, combatantId: ec.cbt.id, next: { ...eco0, reaction: (eco0.reaction || 0) + 1 }, kind: "reaction", note: "ataque de oportunidad" });
        return undefined;
      }
      // v1.1.1 (punto 17): incapacitado (dormido, aturdido…): no puede actuar ni reaccionar.
      const incap = INCAP_PC.find((st) => actor.statuses?.has?.(st));
      if (incap && !bypass.has(`i:${activity.uuid}`)) {
        const why = `estás ${({ incapacitated: "incapacitado", unconscious: "inconsciente", paralyzed: "paralizado", stunned: "aturdido", petrified: "petrificado" })[incap]}: no puedes actuar ni reaccionar`;
        if (mode === "strict") { ui.notifications.warn(`${item?.name ?? "Acción"}: ${why}.`); return false; }
        foundry.applications.api.DialogV2.confirm({ window: { title: "Economía de acciones" }, rejectClose: false,
          content: `<p><b>${esc(item?.name ?? "Esta acción")}</b>: ${esc(why)}.</p><p>¿Usarla igualmente?</p>` })
          .then((yes) => { if (yes) { bypass.add(`i:${activity.uuid}`); relaunch(activity, "incapacitado"); } }).catch(() => {});
        return false;
      }
      bypass.delete(`i:${activity.uuid}`);
      // v1.1.9 (#1): conjuro o rasgo de «una criatura» sin objetivo marcado. Midi gasta el uso y después aborta (log del
      // 10/12 09:45:16: Shield of Faith de Darian). Se para antes de gastar nada.
      {
        const tk = tokenOfActor(actor);
        const rg = activity.range ?? {};
        if (!zephyr && inDungeon(tk?.parent) && V119.needsTarget({ affectsType: activity.target?.affects?.type ?? "", count: activity.target?.affects?.count ?? null,
          rangeUnits: rg.units ?? item?.system?.range?.units ?? "", template: activity.target?.template?.type ?? "", targets: game.user?.targets?.size ?? 0, activityType: activity.type })) {
          clientNote("no-target", { pc: actor.name, item: item?.name ?? null, activity: activity?.name ?? activity?.type, why: "sin objetivo marcado", mode });
          ui.notifications.warn(`${item?.name ?? "Acción"}: marca antes a quién va dirigido (si es para ti, márcate a ti mismo). No se ha gastado nada.`);
          return false;
        }
      }
      // v1.1.0 (punto 13): alcance, objetivo aliado y número de objetivos (mismo ajuste que la economía).
      const vc = zephyr ? null : useCheck(activity, item, actor);
      if (vc && !vc.ok) {
        // v1.1.2 (punto 6): el aviso deja rastro en el log (motivo, distancia y de dónde sale el alcance).
        clientNote("use-blocked", { pc: actor.name, item: item?.name ?? null, activity: activity?.name ?? activity?.type, why: vc.why, distFt: vc.distFt ?? null, reachFt: vc.reach?.ft ?? null, reachSource: vc.reach?.source ?? null, mode });
        if (mode === "strict") { ui.notifications.warn(`${item?.name ?? "Acción"}: ${vc.why}.`); return false; }
        if (!bypass.has(`v:${activity.uuid}`)) {
          foundry.applications.api.DialogV2.confirm({ window: { title: "Comprobación de la acción" }, rejectClose: false,
            content: `<p><b>${esc(item?.name ?? "Esta acción")}</b>: ${esc(vc.why)}.</p><p>¿Usarla igualmente?</p>` })
            .then((yes) => { if (yes) { bypass.add(`v:${activity.uuid}`); relaunch(activity, "comprobación"); } }).catch(() => {});
          return false;
        }
        bypass.delete(`v:${activity.uuid}`);
      }
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
      // v1.1.10 (#15, log del 12/12 23:08:45): una poción cuenta como acción adicional (2024) aunque la ficha diga otra cosa.
      // v1.1.21 (#7): un conjuro cobra al menos su tiempo de lanzamiento (Golpe de céfiro salía gratis: su actividad es la del daño).
      const consume = usage && typeof usage === "object" ? usage.consume : undefined;
      const casts = zephyr || (activity.consumption?.spellSlot && consume !== false && consume?.spellSlot !== false) || list(activity.consumption?.targets).some((t) => ["itemUses", "activityUses"].includes(t?.type));
      const activation = V1121.castActivation({ itemType: item?.type, level: item?.system?.level, activityActivation: activity.activation?.type ?? "", itemActivation: item?.system?.activation?.type ?? (zephyr ? "bonus" : ""), casts });
      const use = { activation: V1110.economyActivation({ activation, itemType: item?.type, consumableType: item?.system?.type?.value }),
        isWeaponAttack: isWeaponAttack(activity, item) || !!V1111.unarmedOption({ itemIdentifier: identifierOf(item), itemName: `${item?.name ?? ""} ${item?.flags?.babele?.originalName ?? ""}`, activityName: activity?.name, activityIdentifier: activity?.identifier }), // v1.1.11 (#7)
        isLight: isLight(item), identifier: identifierOf(item) };
      // v1.1.19: el Arma de aliento 2024 sustituye a uno de los ataques de la acción de Atacar, no a la acción entera.
      if (use.activation === "action" && V1119.replacesAttack({ identifier: identifierOf(item), text: `${item?.flags?.babele?.originalPayload?.description ?? ""} ${item?.system?.description?.value ?? ""}` })) use.isWeaponAttack = true;
      // v1.1.2 (punto 4): concesiones (Ráfaga de golpes: dos golpes por una acción adicional y un punto).
      const classLevels = Object.fromEntries(Object.entries(actor.classes ?? {}).map(([k, c]) => [k, Number(c?.system?.levels) || 0]));
      // v1.1.4 (#23, #30): Hoja sedienta da Ataque extra solo con el arma del pacto (también si la importación añadió un
      // rasgo "Extra Attack" aparte y el PJ no tiene nivel 5 de una clase marcial).
      const feats = actorFeatureIds(actor);
      let apa = P.attacksPerAction(feats);
      if (feats.includes?.("thirsting-blade") && use.isWeaponAttack) {
        const martial = ["fighter", "paladin", "ranger", "barbarian", "monk"].some((k) => (classLevels[k] || 0) >= 5);
        apa = V114.attacksWithWeapon({ base: Math.max(apa, 2), thirstingOnly: !martial, isPactWeapon: isPactWeapon(item, activity) });
      }
      const grantRule = V112.grantRuleFor({ identifier: identifierOf(item), activationType: activity.activation?.type ?? "", text: `${item?.flags?.babele?.originalPayload?.description ?? ""} ${item?.system?.description?.value ?? ""}`, classLevels });
      // v1.1.4 (#23): los rayos de un mismo conjuro comparten la concesión aunque se tiren con una copia del objeto
      // (misma clave por identificador): la copia ya no cuenta como "otro conjuro".
      const gKey = grantRule?.kind === "pack" && identifierOf(item) ? `id:${identifierOf(item)}` : `${item?.id}|${activity.id}`;
      const chk = V112.economyWithGrants(eco, { ...use, grantKey: gKey, grantRule, label: item?.name }, { isTurn: ec.isTurn, attacksPerAction: apa, nick: masteryOf(item, actor) === "nick" }, P.economyCheck);
      if (chk.ok && chk.noConsume && usage && typeof usage === "object") usage.consume = { ...(typeof usage.consume === "object" ? usage.consume : {}), resources: false, spellSlot: false };
      if (chk.grant) clientNote("grant", { pc: actor.name, item: item?.name ?? null, used: chk.grant.used, total: chk.grant.total, created: !!chk.grant.created, consumed: !chk.noConsume, source: grantRule?.source ?? "registrada" });
      if (chk.ok) {
        pending.set(activity.uuid, { at: Date.now(), combatId: ec.combat.id, combatantId: ec.cbt.id, next: chk.next, note: chk.note, kind: chk.kind,
          lightExtra: !!chk.next?.lightExtraUsed && !eco.lightExtraUsed, grantLeft: chk.grant && grantRule?.kind === "pack" ? Math.max(0, chk.grant.total - chk.grant.used) : 0 });
        return undefined;
      }
      // v1.1.5 (#2): el bloqueo de la economía deja rastro (log del 04/12: el segundo intento con el arco no dejó nada).
      clientNote("economy-denied", { pc: actor.name, item: item?.name ?? null, activity: activity?.name ?? activity?.type ?? null, why: chk.why, mode,
        actions: eco.actions ?? null, attacks: eco.attacks ?? null, bonus: eco.bonus ?? null });
      if (mode === "strict") { ui.notifications.warn(`${item?.name ?? "Acción"}: ${chk.why}.`); return false; }
      foundry.applications.api.DialogV2.confirm({
        window: { title: "Economía de acciones" },
        content: `<p><b>${esc(item?.name ?? "Esta acción")}</b>: ${esc(chk.why)}.</p><p>${esc(P.economyText(eco, { attacksPerAction: apa }))}</p><p>¿Usarla igualmente? Quedará anotado en el chat para el grupo.</p>`,
        rejectClose: false
      }).then((yes) => {
        if (!yes) return;
        bypass.add(activity.uuid);
        const next = { ...eco, overrides: (eco.overrides || 0) + 1 };
        pending.set(activity.uuid, { at: Date.now(), combatId: ec.combat.id, combatantId: ec.cbt.id, next, override: chk.why });
        relaunch(activity, "economía");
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
    if (!inDungeon(scene)) return null;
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
    // v1.1.2 (punto 6): alcance de la ACTIVIDAD primero (Látigo de espinas: ataque cuerpo a cuerpo de conjuro a 30 ft).
    const reach = V112.useReachFt({ activityRange: activity.range, itemRange: item?.system?.range, melee, reachProp: has("rch"), isWeapon: item?.type === "weapon" });
    const res = G.validateUseProxy({ kind: activity.type, melee, reachFt: melee ? reach.ft ?? 5 : 5,
      rangeFt: melee ? null : Number(r?.value) || null, longFt: melee ? null : Number(r?.long) || null, distFt, targets: targets.length, maxTargets: activity.target?.template?.type ? null : maxTargets,
      friendlyTarget: friendly, heals: activity.type === "heal" });
    return { ...res, distFt: Math.round(distFt), reach };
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
    if (p.grantLeft > 0) ui.notifications.info(`${itemOf(activity)?.name ?? "Ataque"}: te queda${p.grantLeft > 1 ? `n ${p.grantLeft} golpes` : " 1 golpe"}. Vuelve a usarlo: no gasta nada más.`); // v1.1.16
    // v1.1.9 (#1): el sistema ya devolvió el uso (lanzamiento abortado): no se cobra el hueco.
    if (Refunds.refundedRecently(itemOf(activity)?.id)) {
      clientNote("economy-revert", { pc: cbt.name, item: itemOf(activity)?.name ?? null, done: true, why: "el uso no se aplicó (el sistema lo devolvió): no se cobra", waitedMs: 0 });
      ui.notifications.info(`${itemOf(activity)?.name ?? "La acción"}: no se aplicó, así que no se gasta ni el uso ni la acción. Puedes intentarlo de nuevo.`);
      return;
    }
    // v1.0.0: una actividad de Correr (Dash, p. ej. en Acción astuta) duplica el movimiento del turno.
    // v1.0.2: también "esprintar"/"sprint".
    if (P.isDashUse({ name: activity?.name, itemName: itemOf(activity)?.name, identifier: activity?.identifier })) p.next = { ...p.next, dash: (p.next.dash || 0) + 1, ...(p.next.speedBonusFt ? { bonusDash: (p.next.bonusDash || 0) + 1 } : {}) };
    // v1.1.6 (#19): Esconderse de Acción astuta (o una actividad de Esconderse): la tirada de Sigilo que la sigue no se cobra otra vez.
    if (P116.isHideUse({ name: activity?.name, itemName: itemOf(activity)?.name })) p.next = { ...p.next, hidePaid: p.kind ?? "action" };
    // v1.1.0 (punto 8): Retirarse: este turno no provoca ataques de oportunidad.
    if (G.isDisengageUse({ name: activity?.name, itemName: itemOf(activity)?.name, identifier: itemOf(activity)?.system?.identifier })) p.next = { ...p.next, disengaged: true };
    if (V1121.stepRider({ activityName: activity?.name })) p.next = { ...p.next, stepRiderUsed: true }; // v1.1.21 (#1)
    // v1.0.2: conjuro o actividad de teletransporte (Paso brumoso, Puerta dimensional…): el siguiente movimiento no cuenta.
    {
      const tpFt = P.teleportRangeFt({ type: activity?.type, name: activity?.name, itemName: itemOf(activity)?.name, identifier: itemOf(activity)?.system?.identifier,
        rangeFt: Number(activity?.range?.value ?? itemOf(activity)?.system?.range?.value) || null, units: activity?.range?.units ?? itemOf(activity)?.system?.range?.units });
      if (tpFt > 0) {
        // v1.1.21 (#1): el permiso sabe de dónde sale y si la animación ya movió el token antes de llegar aquí.
        const tk = tokenOfActor(a), g = tk ? preGrants.get(tk.id) : null;
        if (tk) preGrants.delete(tk.id);
        p.next = { ...p.next, teleportFt: g?.movedAt ? 0 : tpFt, teleport: { ft: tpFt, x: g?.x ?? tk?.x ?? null, y: g?.y ?? tk?.y ?? null, movedAt: g?.movedAt ?? null },
          ...(V1121.isMistyStep({ identifier: itemOf(activity)?.system?.identifier, name: `${itemOf(activity)?.name ?? ""} ${activity?.name ?? ""}` }) ? { mistyCast: true, stepRiderUsed: false } : {}) };
        ui.notifications.info(`${cbt.name}: mueve el token hasta ${tpFt} ft en línea recta; no gasta movimiento.`);
      }
    }
    // v1.1.5 (#2): registro anterior, para devolver la acción si el ataque no llega a tirarse.
    const prevEco = foundry.utils.deepClone(cbt.getFlag(MOD, "economy") ?? null);
    try { await cbt.setFlag(MOD, "economy", p.next); } catch (err) { console.warn(`${MOD} | economía: no se pudo anotar`, err); }
    const item = itemOf(activity);
    Refunds.rememberCommit(item?.id, { combatId: c.id, cbtId: cbt.id, previous: prevEco, committed: p.next, pc: cbt.name, item: item?.name ?? null }); // v1.1.9 (#1)
    if (activity?.type === "attack") ctx.v115?.()?.watchAttackRoll({ activity, combat: c, cbt, previous: prevEco, committed: p.next, item: item?.name ?? null, startedAt: p.at ?? null });
    // v1.1.4 (#13): cada uso deja en el log el hueco gastado (acción, ataque n/N, adicional, reacción, concesión).
    { const n = p.next ?? {}; clientNote("economy", { pc: cbt.name, item: item?.name ?? null, activity: activity?.name ?? activity?.type ?? null, slot: p.kind ?? null, note: p.note ?? null, override: p.override ?? null,
      actions: n.actions ?? null, attacks: n.attacks ?? null, bonus: n.bonus ?? null, reaction: n.reaction ?? null, extraActions: n.extraActions ?? null }); }
    if (p.override) {
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(cbt.name)} usa ${esc(item?.name ?? "una acción")} aunque ${esc(p.override)}.</i></p>` });
    } else if (p.note) ui.notifications.info(p.note);
    const n = p.next;
    if (c.combatant?.id === cbt.id && n.actions >= 1 + (n.extraActions || 0) && !n.attackAction && n.bonus >= 1) {
      ui.notifications.info("Has usado tu acción y tu acción adicional. Cuando termines de moverte, pasa el turno.");
    }
  }

  /** v1.1.9 (#1): devuelve el hueco de la economía de un uso que el sistema devolvió (si nada cambió desde el cobro). */
  async function refundEconomy(item) {
    const cm = Refunds.takeCommit(item?.id);
    if (!cm) return;
    const cbt = game.combats.get(cm.combatId)?.combatants?.get?.(cm.cbtId);
    if (!cbt) return;
    const cur = cbt.getFlag(MOD, "economy") ?? null;
    if (JSON.stringify(cur) !== JSON.stringify(cm.committed)) { clientNote("economy-revert", { pc: cm.pc, item: cm.item, done: false, why: "uso devuelto, pero la economía cambió después: no se toca" }); return; }
    await cbt.unsetFlag(MOD, "economy");
    if (cm.previous) await cbt.setFlag(MOD, "economy", cm.previous);
    clientNote("economy-revert", { pc: cm.pc, item: cm.item, done: true, why: "el uso no se aplicó (el sistema lo devolvió)", waitedMs: 0 });
    ui.notifications.info(`${cm.item ?? "La acción"}: no se aplicó, así que no se gasta ni el uso ni la acción. Puedes intentarlo de nuevo.`);
  }

  /** Memoria del cliente: último ataque de mis PJ a cada objetivo (para el crítico del daño extra). */
  function rememberAttack(msg) {
    const d = cardData(msg); // v1.1.15: dnd5e 5.3 y 6.x
    if (V113.rollKindOf(msg).type !== "attack") return; // v1.1.3 (#11): dnd5e 5.3.3 y 6.x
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
      if (!dungeonSceneOfActor(actor, game.scenes, "bonusCritDefault")) return; // v1.1.6 (#1)
      const targets = [...(game.user.targets ?? [])].map((t) => t.document?.actor?.uuid ?? t.actor?.uuid).filter(Boolean);
      if (!actor || targets.length !== 1) return;
      const last = lastAttack.get(`${actor.id}|${targets[0]}`);
      const rider = ctx.v114?.()?.riderCrit?.(act) ?? null; // v1.1.19 (#2): el crítico del impacto al que va, no el del último ataque
      if (rider === null ? !last || Date.now() - last.at > P.BONUS_WINDOW_MS || !last.crit : !rider) return;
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
      // v1.1.1 (punto 5): el paso libre de un rasgo (Enjambre reunido) tampoco provoca.
      return !!eco.disengaged || !!eco.freeStepPending || (!!eco.freeStepAt && Date.now() - eco.freeStepAt < 15000);
    }
    return false;
  }

  /* ======================= Movimiento en el turno (v1.0.0) ======================= */
  const FREE_MOVES = new Set(["teleport", "displace", "blink"]);
  const preGrants = new Map(); // v1.1.21 (#1): tokenId → { ft, x, y, at, movedAt }: teletransporte que se está lanzando
  /** Último hook antes de usar: el lanzamiento sigue adelante. Si después se cancela, no vale para andar: solo para el teletransporte. */
  function onPreUseTeleport(activity) {
    try {
      const item = itemOf(activity), actor = activity?.actor ?? item?.actor;
      if (game.user.isGM || actor?.type !== "character" || !actor.isOwner) return;
      const tok = tokenOfActor(actor);
      const ft = P.teleportRangeFt({ type: activity?.type, name: activity?.name, itemName: item?.name, identifier: item?.system?.identifier, rangeFt: Number(activity?.range?.value ?? item?.system?.range?.value) || null, units: activity?.range?.units ?? item?.system?.range?.units });
      if (ft > 0 && inDungeon(tok?.parent)) preGrants.set(tok.id, { ft, x: tok.x, y: tok.y, at: Date.now(), movedAt: null });
    } catch (err) { console.warn(`${MOD} | teletransporte`, err); }
  }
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
      exhaustion: Number(actor?.system?.attributes?.exhaustion) || 0, // v1.1.4 (#10)
      raw: { movement: { ...(src.speeds ?? {}), walk: src.walk ?? src.speeds?.walk ?? null }, prepared: m[action] ?? m.speeds?.[action] ?? null },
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
  /** v1.1.2 (punto 7): ¿la casilla final la ocupa otra criatura? Los muertos, los NPC a 0 PG, los incapacitados y los Diminutos no ocupan. */
  function endOccupied(doc, changes) {
    const scene = doc.parent;
    if (!inDungeon(scene)) return null;
    const size = scene.grid?.size ?? 100;
    const x = changes.x ?? doc.x, y = changes.y ?? doc.y;
    const c0 = Math.round(x / size), r0 = Math.round(y / size);
    const cells = [];
    for (let i = 0; i < Math.max(1, Math.round(doc.width)); i++) for (let j = 0; j < Math.max(1, Math.round(doc.height)); j++) cells.push({ c: c0 + i, r: r0 + j });
    const INC = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified"];
    const occupants = scene.tokens.filter((t) => t.id !== doc.id && !t.hidden && t.actor).map((t) => {
      const tc = Math.round(t.x / size), tr = Math.round(t.y / size), out = [];
      for (let i = 0; i < Math.max(1, Math.round(t.width)); i++) for (let j = 0; j < Math.max(1, Math.round(t.height)); j++) out.push({ c: tc + i, r: tr + j });
      const hp = Number(t.actor.system?.attributes?.hp?.value) || 0;
      return { id: t.id, name: t.name, cells: out, dead: !!t.actor.statuses?.has?.("dead") || INC.some((st) => t.actor.statuses?.has?.(st)),
        npcDown: t.actor.type !== "character" && hp <= 0, size: t.actor.system?.traits?.size ?? "med" };
    });
    const r = V112.endCellCheck(cells, occupants, { selfId: doc.id });
    return r.ok ? null : { ...r, cell: `${c0},${r0}` };
  }

  function movementCheck(doc, changes, options) {
    try {
      const mode = S("movementMode", "soft");
      if (mode === "off" || game.user.isGM || options?.[MOD]?.setup) return null;
      if (!["x", "y"].some((k) => k in (changes ?? {}))) return null;
      const actor = doc.actor;
      if (!actor || actor.type !== "character") return null;
      // v1.1.2 (punto 7, regla 2024): se atraviesa a otra criatura, pero no se termina el movimiento en su espacio.
      const occ = endOccupied(doc, changes);
      if (occ) {
        return { why: `No puedes terminar tu movimiento en la casilla de ${occ.by}; puedes atravesarla (ocupada, ${occ.cell}).`, occupied: true };
      }
      const ec = economyContext(actor);
      if (!ec?.isTurn || !ec.combat.started) return null;
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: true });
      const { ft, free, action } = moveCostFt(doc, changes, options);
      // v1.1.21 (#1): un lanzamiento cubre todos sus movimientos hasta su alcance, contados desde donde se lanzó; y todo movimiento con la
      // acción de teletransporte se marca para GM-Auto, aunque el permiso no se haya guardado todavía (lo mueve la animación).
      {
        const pre = preGrants.get(doc.id), early = pre && Date.now() - pre.at < 20000 ? pre : null;
        const byProgram = options?.movement?.[doc.id]?.method === "api" || (!options?.movement?.[doc.id] && options?.animate === false);
        const saved = eco.teleport?.ft ? eco.teleport : Number(eco.teleportFt) > 0 ? { ft: Number(eco.teleportFt), x: doc.x, y: doc.y, movedAt: null } : null;
        const grant = early && (free || byProgram) ? early : saved;
        const step = straightFt(doc, changes);
        const from = grant && Number.isFinite(grant.x) && Number.isFinite(grant.y) ? straightFt({ parent: doc.parent, x: grant.x, y: grant.y }, { x: changes.x ?? doc.x, y: changes.y ?? doc.y }) : step;
        const tm = V1121.teleportMove({ grant, fromOriginFt: from, stepFt: step, free });
        if (tm.kind === "too-far") return { block: true, why: `No puedes moverte ahí: ${tm.why}. Elige una casilla más cercana.` };
        if (tm.kind === "teleport") {
          if (grant === early && early) early.movedAt ??= Date.now();
          pendingMove.set(doc.id, { cost: 0, teleport: true, granted: !!saved && grant === saved, again: !!grant?.movedAt, ft: step, at: Date.now() });
          if (options && typeof options === "object") options[MOD] = { ...(options[MOD] ?? {}), teleport: true };
          return null;
        }
      }
      if (free) return null;
      // v1.1.1 (punto 5): paso libre de un rasgo al impactar (Enjambre reunido: 5 ft sin gastar movimiento ni provocar AO).
      if (eco.freeStepPending && ft <= 5.01) {
        pendingMove.set(doc.id, { cost: 0, freeStep: true, ft, at: Date.now() });
        return null;
      }
      const speed = speedFor(actor, action);
      const limit = V1121.moveLimit({ speed, dash: eco.dash, bonusFt: action === "walk" ? eco.speedBonusFt : 0, bonusDash: eco.bonusDash }); // v1.1.21 (#7)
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
    if (p.freeStep) {
      try { await ec.cbt.setFlag(MOD, "economy", { ...eco, freeStepPending: false, freeStepAt: Date.now() }); } catch (err) { /* nada */ }
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(doc.name)} se mueve ${Math.round(p.ft)} ft gracias a su rasgo (no gasta movimiento ni provoca ataques de oportunidad).</i></p>` });
      return;
    }
    if (p.teleport) {
      if (p.granted) try { await ec.cbt.setFlag(MOD, "economy", { ...eco, teleportFt: 0, teleport: eco.teleport ? { ...eco.teleport, movedAt: eco.teleport.movedAt ?? p.at } : null }); } catch (err) { console.warn(`${MOD} | teletransporte: no se pudo anotar`, err); }
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(doc.name)} se teletransporta ${p.ft} ft (no gasta movimiento).</i></p>` });
      return;
    }
    const next = { ...eco, moveFt: Math.round(((Number(eco.moveFt) || 0) + p.cost) * 100) / 100, stood: eco.stood || p.stood };
    try { await ec.cbt.setFlag(MOD, "economy", next); } catch (err) { console.warn(`${MOD} | movimiento: no se pudo anotar`, err); }
    if (p.stood) {
      // v1.1.1 (punto 19): se quitan TODOS los efectos que dan Derribado (no solo el estado de dnd5e).
      try { if (ctx.v111?.()) await ctx.v111().removeStatus(actor, "prone"); else await actor.toggleStatusEffect?.("prone", { active: false }); } catch (err) { /* nada */ }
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
    const next = { ...(chk.next ?? eco), dash: (eco.dash || 0) + 1, ...(eco.speedBonusFt ? { bonusDash: (eco.bonusDash || 0) + 1 } : {}) };
    await ec.cbt.setFlag(MOD, "economy", next);
    const speed = speedFor(actor);
    const txt = `${actor.name} corre (${kind === "bonus" ? "acción adicional" : "acción"}): movimiento ${next.moveFt || 0}/${speed * (1 + next.dash)} ft.`;
    ui.notifications.info(txt);
    return txt;
  }

  /**
   * v1.1.5 (#1, decisión del usuario 04/12): en combate, esconderse es la acción de Esconderse (con Acción astuta, la
   * acción adicional primero). Comprobación síncrona para dnd5e.preRollSkillV2. → { ok, kind, why, mode, none }
   * none = no está en un combate empezado (no hay economía que mirar).
   */
  function hideCheck(actor) {
    const mode = S("economyMode", "soft");
    const ec = actor ? economyContext(actor) : null;
    if (!ec) return { ok: true, none: true };
    if (mode === "off") return { ok: true, kind: null, mode };
    const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
    // v1.1.6 (#19): la actividad Esconderse de Acción astuta ya pagó la adicional → la tirada no se cobra otra vez.
    const r = P116.hideCost({ eco, cunning: actorFeatureIds(actor).includes("cunning-action"), check: (e, use) => P.economyCheck(e, use, { isTurn: ec.isTurn }) });
    return r.ok ? { ok: true, kind: r.kind, mode } : { ok: false, why: r.why, mode };
  }

  /** v1.1.5 (#1): tras la tirada de Sigilo en combate, apunta la acción (o la adicional) de Esconderse. */
  async function hideCommit(actor, kind = "action", override = null) {
    const ec = actor ? economyContext(actor) : null;
    if (!ec) return null;
    const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
    if (kind === "paid" || eco.hidePaid) {
      // v1.1.6 (#19): ya pagado con la actividad de Esconderse; se gasta la marca (un Sigilo por pago).
      const next = { ...eco, hidePaid: false, hideAt: Date.now() };
      try { await ec.cbt.setFlag(MOD, "economy", next); } catch (err) { /* nada */ }
      clientNote("economy", { pc: ec.cbt.name, item: "Esconderse (Sigilo)", activity: "Sigilo", slot: "pagado con la actividad", note: null, override,
        actions: next.actions ?? null, attacks: next.attacks ?? null, bonus: next.bonus ?? null, reaction: next.reaction ?? null, extraActions: next.extraActions ?? null });
      return next;
    }
    const chk = P.economyCheck(eco, { activation: kind === "bonus" ? "bonus" : "action", isWeaponAttack: false }, { isTurn: ec.isTurn });
    const next = { ...(chk.ok ? chk.next : { ...eco, overrides: (eco.overrides || 0) + 1 }), hideAt: Date.now() }; // v1.1.6 (#4): marca para el ejecutor
    try { await ec.cbt.setFlag(MOD, "economy", next); } catch (err) { console.warn(`${MOD} | esconderse: no se pudo anotar`, err); }
    clientNote("economy", { pc: ec.cbt.name, item: "Esconderse (Sigilo)", activity: "Sigilo", slot: kind === "bonus" ? "bonus" : "action", note: null, override,
      actions: next.actions ?? null, attacks: next.attacks ?? null, bonus: next.bonus ?? null, reaction: next.reaction ?? null, extraActions: next.extraActions ?? null });
    return next;
  }

  /**
   * v1.1.5 (#5): levantarse de Derribado gastando la mitad de la velocidad (regla 2024). Lo hace el cliente del dueño: anota
   * el movimiento en la economía y quita el estado (todos los efectos que lo dan, como al moverse derribado).
   * → { ok, costFt, leftFt, why }
   */
  async function standUp(actor, { source = "macro" } = {}) {
    if (!actor) return { ok: false, why: "sin personaje" };
    const ec = economyContext(actor);
    const eco = ec ? P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn }) : null;
    const hp = Number(actor.system?.attributes?.hp?.value);
    const down = (Number.isFinite(hp) && hp <= 0) || ["unconscious", "dead"].some((s) => actor.statuses?.has?.(s));
    const speed = speedFor(actor);
    const dec = V115.standUpDecision({ prone: !!actor.statuses?.has?.("prone"), speedFt: speed, movedFt: eco?.moveFt ?? 0, dash: eco?.dash ?? 0,
      inCombat: !!ec, isTurn: !!ec?.isTurn, down });
    if (!dec.offer) {
      clientNote("stand-denied", { pc: actor.name, why: dec.why, speedFt: speed, movedFt: eco?.moveFt ?? null, source });
      return { ok: false, why: dec.why, costFt: dec.costFt };
    }
    if (ec && eco) {
      const next = { ...eco, moveFt: (Number(eco.moveFt) || 0) + dec.costFt, stood: true };
      try { await ec.cbt.setFlag(MOD, "economy", next); } catch (err) { console.warn(`${MOD} | levantarse: no se pudo anotar`, err); }
    }
    try { if (ctx.v111?.()) await ctx.v111().removeStatus(actor, "prone"); else await actor.toggleStatusEffect?.("prone", { active: false }); } catch (err) { /* nada */ }
    clientNote("stand", { pc: actor.name, speedFt: speed, costFt: dec.costFt, leftFt: dec.leftFt, inCombat: !!ec, source, still: !!actor.statuses?.has?.("prone") });
    ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(actor.name)} se levanta${dec.costFt ? ` (gasta ${dec.costFt} ft de movimiento; le quedan ${dec.leftFt} ft)` : ""}.</i></p>` });
    return { ok: true, costFt: dec.costFt, leftFt: dec.leftFt };
  }

  /** v1.1.5 (#5): datos para la ventana de levantarse al empezar el turno. */
  function standInfo(actor) {
    const ec = actor ? economyContext(actor) : null;
    const eco = ec ? P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn }) : null;
    const hp = Number(actor?.system?.attributes?.hp?.value);
    const down = (Number.isFinite(hp) && hp <= 0) || ["unconscious", "dead"].some((s) => actor?.statuses?.has?.(s));
    return V115.standUpDecision({ prone: !!actor?.statuses?.has?.("prone"), speedFt: speedFor(actor), movedFt: eco?.moveFt ?? 0, dash: eco?.dash ?? 0, inCombat: !!ec, isTurn: !!ec?.isTurn, down });
  }

  /**
   * v1.1.3 (backlog 1.1.3 #7a): soltar las criaturas adheridas (Estirge) del PJ propio o de otro a 5 ft. Es una acción:
   * en su turno se apunta en la economía; lo escribe el ejecutor (dg.combat op "detach").
   */
  async function detachAttached() {
    const actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
    const tok = actor ? tokenOfActor(actor) : null;
    if (!tok) { ui.notifications.warn("Selecciona tu PJ (o asígnalo a tu usuario) para soltar una criatura adherida."); return null; }
    const ec = economyContext(actor);
    if (ec?.isTurn) {
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: true });
      const chk = P.economyCheck(eco, { activation: "action", isWeaponAttack: false }, { isTurn: true });
      if (!chk.ok && S("economyMode", "soft") === "strict") { ui.notifications.warn(`Soltar: ${chk.why}.`); return null; }
      if (chk.next) await ec.cbt.setFlag(MOD, "economy", chk.next).catch(() => {});
    }
    const r = await netOf()?.request?.("dg.combat", { op: "detach", tokenUuid: tok.uuid ?? tok.document?.uuid }, 15000).catch((err) => ({ ok: false, why: err.message }));
    if (r?.freed?.length) ui.notifications.info(`Sueltas: ${r.freed.join(", ")}.`);
    else ui.notifications.info(r?.ok === false ? `No se pudo: ${r.why}` : "No hay ninguna criatura adherida a 5 ft.");
    return r;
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
    if (!inDungeon(scene)) return null; // solo en las escenas del módulo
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

  // v1.1.3 (backlog 1.1.3 #6, log K): antes se hacía item.updateSource() con el modo en CADA cambio de modo. updateSource
  // reinicia los datos del objeto y crea actividades nuevas sin la preparación final del actor (competencia, modificador):
  // el ataque principal con daga tras un ataque de Nick (último modo "offhand") salía sin +BC (o sin nada) y Midi cerraba
  // el uso SIN DAÑO. Ahora el modo va en la configuración del uso (usage.attackMode y workflowOptions de Midi) y en la de
  // la tirada (onPreRollMode). Solo las arrojadizas a distancia tocan el objeto (Midi comprueba el alcance con el último
  // modo), y entonces se vuelve a preparar entero (prepareFinalAttributes).
  function onPreUseMode(activity, usage) {
    try {
      if (activity?.type !== "attack") return;
      const item = itemOf(activity);
      const current = item?.flags?.dnd5e?.last?.[activity.id]?.attackMode ?? null;
      const d = attackModeFor(activity, { current });
      const plan = V113.preUseModePlan({ mode: d?.mode ?? null, current, thrown: !!d?.thrown });
      if (!plan.mode) return;
      if (usage && typeof usage === "object") {
        usage.attackMode = plan.mode;
        usage.midiOptions = { ...(usage.midiOptions ?? {}), workflowOptions: { ...(usage.midiOptions?.workflowOptions ?? {}), attackMode: plan.mode } };
      }
      if (!plan.touchItem) return;
      item.updateSource({ [`flags.dnd5e.last.${activity.id}.attackMode`]: plan.mode });
      try { item.prepareFinalAttributes?.(); } catch (err) { console.warn(`${MOD} | modo de ataque: preparar el objeto`, err); }
    } catch (err) { console.warn(`${MOD} | modo de ataque (uso)`, err); }
  }

  /**
   * v1.1.11 (#14): fija `config.ammunition` en el ataque de un PJ con un arma de munición (la elegida antes o la de
   * `V117.pickAmmo`). Devuelve true si la deja fijada.
   */
  function presetAmmo(activity, config) {
    try {
      if (game.user.isGM) return false;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.type !== "weapon") return false;
      const props = item.system?.properties;
      if (!(props?.has?.("amm") || (Array.isArray(props) && props.includes("amm")))) return false;
      if (!inDungeon(tokenOfActor(actor)?.parent)) return false;
      const ammoType = item.system?.ammunition?.type ?? null;
      const ammo = [...(actor.items ?? [])].filter((i) => i.type === "consumable" && i.system?.type?.value === "ammo")
        .map((i) => ({ id: i.id, name: i.name, qty: Number(i.system?.quantity) || 0, type: i.system?.type?.subtype ?? null }));
      // v1.1.16 (#1): dnd5e 6 ya trae una munición puesta (la última o la primera de la lista, aunque esté a 0). Se da por buena
      // si le queda; si no, se cambia también en la tirada, que ya la lleva copiada.
      const selectedId = config.ammunition || (item.flags?.dnd5e?.last?.[activity.id]?.ammunition ?? null);
      const pick = V117.pickAmmo({ ammoType, selectedId, ammo });
      if (!pick.ok || !pick.id) return false;
      config.ammunition = pick.id;
      for (const r of config.rolls ?? []) if (r?.options && "ammunition" in r.options) r.options.ammunition = pick.id;
      clientNote("ammo-auto", { pc: actor.name, item: item.name, ammo: pick.name, qty: pick.qty });
      return true;
    } catch (err) { return false; }
  }

  /** v1.1.16 (#1): ¿es un ataque de un PJ de este jugador dentro de la mazmorra? (con el modo automático activado). */
  function ownDungeonAttack(activity) {
    const actor = activity?.actor ?? itemOf(activity)?.actor;
    return !game.user.isGM && S("autoAttackMode", true) && actor?.type === "character" && inDungeon(tokenOfActor(actor)?.parent);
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
      // v1.1.11 (#14): con munición elegida (o una sola válida), sin la ventana de «elegir munición» (log del 12/12: 8 de 8
      // ataques con el arco corto de Yago abrían el diálogo de dnd5e).
      const ammoSet = presetAmmo(activity, config);
      const d = attackModeFor(activity, { current: config.attackMode ?? null });
      if (!d) {
        // v1.1.16 (#1): arcos, golpes de rasgos (Ráfaga) y conjuros de ataque: la ventaja ya la ha decidido el módulo.
        if ((ammoSet || ownDungeonAttack(activity)) && dialog && typeof dialog === "object") dialog.configure = false;
        return;
      }
      if (d.mode) {
        config.attackMode = d.mode;
        // v1.1.3 (#6): el mismo modo para el daño que tire Midi en este uso.
        config.midiOptions = { ...(config.midiOptions ?? {}), workflowOptions: { ...(config.midiOptions?.workflowOptions ?? {}), attackMode: d.mode } };
      }
      if (d.long) config.disadvantage = true;
      if (dialog && typeof dialog === "object") dialog.configure = false;
      if (d.block) ui.notifications.warn(`${d.item.name}: ${d.why}.`);
      else if (d.thrown) ui.notifications.info(`${d.actor.name} lanza ${d.item.name}${d.long ? " (larga distancia: desventaja)" : ""}.`);
    } catch (err) { console.warn(`${MOD} | modo de ataque (tirada)`, err); }
  }

  // v1.1.15: motor propio en el navegador del jugador. El daño espera a la ventana de Atacante salvaje, si está abierta.
  const savageAsking = new Map(); // actorId → promesa
  // v1.1.18 (#10): lo que se pregunta al impactar espera a que el ejecutor confirme el impacto (la Parada puede convertirlo en fallo).
  const onConfirmed = new Map(); // uuid de la actividad → función
  const engineClient = initEngineClient({ MOD, onLateDamage: (act, rolls) => { clientNote("oa-damage-late", { pc: act.actor?.name ?? null, item: itemOf(act)?.name ?? null, total: list(rolls).reduce((s, r) => s + (Number(r.total) || 0), 0) }); ui.notifications.info("Daño de tu reacción tirado con el tipo por defecto."); }, own: () => !useMidi(MOD), isWaiting: (id) => savageAsking.get(id) ?? null,
    onResolved: (uuid, hit, msg) => { try { ctx.v114?.()?.onAttackConfirmed?.(msg); } catch (err) { /* solo memoria */ } const fn = onConfirmed.get(uuid); onConfirmed.delete(uuid); if (hit) fn?.(); }, send: (data) => netRef?.request?.("dg.combat", data, 45000).catch(() => {}) });

  function clientInit(net) {
    netRef = net; // v1.1.2 (punto 3)
    engineClient.clientInit(net);
    // v1.0.0: registrados aquí (en "ready"), después de los de Midi-QOL: se ejecutan los últimos.
    Hooks.on("dnd5e.preRollAttack", (config, dialog) => onPreRollMode(config, dialog));
    // v1.0.2: daño de un ataque de la IA en curso: sin diálogo.
    Hooks.on("dnd5e.preRollDamage", (config, dialog) => { try { if (aiRollOf(config?.subject) && dialog && typeof dialog === "object") dialog.configure = false; } catch (err) { /* nada */ } });
    registerAiRollGuard(MOD);
    // v1.1.6 (#5, #6): primero la munición y la economía; la ventana de cobertura solo sale si el ataque se puede hacer
    // (log del 04/12, 14:14–14:15 y 18:33:16: la cobertura salía, ponía su efecto y luego la economía o la munición
    // impedían el ataque, dejando el efecto y la acción gastada).
    Hooks.on("dnd5e.preUseActivity", (activity) => onPreUseAmmo(activity));
    Hooks.on("dnd5e.preUseActivity", (activity, usage) => onPreUse(activity, usage)); // v1.1.2 (punto 4): usage para no consumir
    Hooks.on("dnd5e.preUseActivity", (activity) => ctx.v119?.()?.onPreUseThrown?.(activity)); // v1.1.9 (#4): aviso antes de lanzar un arma
    Hooks.on("dnd5e.preUseActivity", (activity) => onPreUseCover(activity)); // v1.1.1 (punto 7)
    // v1.1.9 (#1): el sistema devuelve el uso después de que la economía lo cobrara → se devuelve también el hueco.
    Hooks.on(`${MOD}.useRefund`, (item) => { refundEconomy(item).catch(() => {}); });
    // v1.1.3 (#6): el modo se decide DESPUÉS de la economía (onPreUse crea `pending` con lightExtra: ataque extra de arma
    // Ligera / Nick → "offhand"); antes se decidía antes y el ataque de Nick se preparaba como principal.
    Hooks.on("dnd5e.preUseActivity", (activity, usage) => onPreUseMode(activity, usage));
    Hooks.on("dnd5e.preUseActivity", (activity) => { onPreUseTeleport(activity); }); // v1.1.21 (#1)
    Hooks.on("dnd5e.postUseActivity", (activity) => { onPostUse(activity); });
    Hooks.on("createChatMessage", (msg) => { try { rememberAttack(msg); } catch (err) { /* nada */ } });
    Hooks.on("dnd5e.preRollDamage", (config, dialog) => bonusCritDefault(config, dialog));
    registerMidiClientHooks({ MOD, send: (data) => net.request("dg.combat", data, 20000), masteryOf, isWeaponAttack, masteryInfo });
    // v1.1.7 (#5): flujos de Midi que llegan con el combate ya cerrado.
    try { registerLateMidiGuard({ MOD, inDungeon, note: (d) => (ctx.isExecutor?.() ? ctx.addEvent({ type: "midi-late-workflow", ...d }) : clientNote("midi-late", d)) }); } catch (err) { /* nada */ }
    // v1.1.0: preguntas del ejecutor (salvaciones en este navegador).
    if (net) {
      prompts.clientListen(net);
      // v1.1.0 (punto 8): ataque de oportunidad: marca al hostil como objetivo; el jugador ataca con su arma.
      // v1.1.1 (punto 2, logs D–E: 5 de 5 "Atacar" sin ataque): el ataque lo lanza el módulo con el arma elegida, cuenta
      // como reacción y el resultado se manda al ejecutor (op "oa-result"), que sigue en cuanto llega.
      // v1.1.7 (#24): reacción al recibir daño en el plan B (Hellish Rebuke): se lanza contra el atacante y cuenta como
      // reacción; el resultado vuelve al ejecutor por "oa-result" (mismo canal que el ataque de oportunidad).
      prompts.onKind("reaction", async (ask, button) => {
        if (!String(button ?? "").startsWith("reaccion")) return { used: false };
        const tok = await fromUuid(ask.data?.targetUuid).catch(() => null);
        const actor = await fromUuid(ask.data?.pcUuid).catch(() => null);
        const it = actor?.items?.get(String(button).split(":")[1] ?? "");
        const act = it ? list(it.system?.activities)[0] : null;
        const done = (res) => net.request("dg.combat", { op: "oa-result", id: ask.id, item: it?.name ?? null, ...res }, 15000).catch(() => {});
        if (!act || !tok) { done({ error: "reacción no disponible" }); return { used: false }; }
        setTargets([tok.id]);
        ui.notifications.info(`${it.name} contra ${tok.name} (reacción).`);
        (async () => {
          try {
            oaUses.add(act.uuid);
            if (useMidi(MOD) && globalThis.MidiQOL?.completeActivityUse) {
              const wf = await globalThis.MidiQOL.completeActivityUse(act, { midiOptions: { targetUuids: [tok.uuid] } }, { configure: false }, {});
              done({ hit: act.type === "attack" ? (wf?.hitTargets?.size ?? 0) > 0 : null, total: wf?.attackTotal ?? null });
            } else {
              if (act.type === "attack") done(await engineClient.attackWith(act));
              else { await act.use({}, { configure: false }, {}); done({ hit: null, total: null }); }
            }
          } catch (err) { done({ error: err.message }); }
          finally { oaUses.delete(act.uuid); }
        })();
        return { used: true, item: it.name };
      });
      prompts.onKind("oa", async (ask, button) => {
        if (!/^(atacar|conjuro)/.test(String(button ?? ""))) return { attack: false };
        const tok = await fromUuid(ask.data?.targetUuid).catch(() => null);
        const actor = await fromUuid(ask.data?.pcUuid).catch(() => null);
        setTargets([tok?.id]);
        const itemId = String(button).split(":")[1] ?? null;
        // v1.1.4 (#24): War Caster: el conjuro elegido contra esa criatura sola, como reacción.
        if (String(button).startsWith("conjuro")) {
          const sp = actor?.items?.get(itemId);
          // v1.1.7 (#23): truco de hoja con War Caster: ataque con el arma (reacción) y el efecto del truco si impacta.
          const blade = sp && tok ? ctx.v114?.()?.bladeForOa?.(actor, sp) : null;
          if (blade) {
            const doneB = (res) => net.request("dg.combat", { op: "oa-result", id: ask.id, item: sp.name, ...res }, 15000).catch(() => {});
            ui.notifications.info(`War Caster: ${sp.name} contra ${tok.name} (reacción).`);
            (async () => {
              let wact = null;
              try {
                const r = await ctx.v114().bladeForOaStart(actor, sp, tok, blade);
                if (!r?.act) { doneB({ error: r?.why ?? "sin arma cuerpo a cuerpo" }); return; }
                wact = r.act;
                { const cov = await oaApplyCover(actor, tok); if (cov.level === "total") { doneB({ error: "cobertura total", hit: false, total: null, refundReaction: true }); return; } } // v1.1.10 (#9)
                oaUses.add(wact.uuid);
                if (useMidi(MOD) && globalThis.MidiQOL?.completeActivityUse) {
                  const wf = await globalThis.MidiQOL.completeActivityUse(wact, { midiOptions: { targetUuids: [tok.uuid] } }, { configure: false }, {});
                  doneB({ hit: (wf?.hitTargets?.size ?? 0) > 0, total: wf?.attackTotal ?? null });
                } else {
                  doneB(await engineClient.attackWith(wact));
                }
              } catch (err) { doneB({ error: err.message }); }
              finally { if (wact) oaUses.delete(wact.uuid); }
            })();
            return { attack: true, item: sp.name };
          }
          const sact = sp ? list(sp.system?.activities).find((a) => ["attack", "save", "damage"].includes(a.type)) : null;
          const done2 = (res) => net.request("dg.combat", { op: "oa-result", id: ask.id, item: sp?.name ?? null, ...res }, 15000).catch(() => {});
          if (!sact || !tok) { done2({ error: "conjuro no disponible" }); return { attack: false }; }
          ui.notifications.info(`War Caster: ${sp.name} contra ${tok.name} (reacción).`);
          (async () => {
            try {
              if (sact.type === "attack") { const cov = await oaApplyCover(actor, tok); if (cov.level === "total") { done2({ error: "cobertura total", hit: false, total: null, refundReaction: true }); return; } } // v1.1.10 (#9)
              oaUses.add(sact.uuid);
              if (useMidi(MOD) && globalThis.MidiQOL?.completeActivityUse) {
                const wf = await globalThis.MidiQOL.completeActivityUse(sact, { midiOptions: { targetUuids: [tok.uuid] } }, { configure: false }, {});
                done2({ hit: sact.type === "attack" ? (wf?.hitTargets?.size ?? 0) > 0 : null, total: wf?.attackTotal ?? null });
              } else {
                if (sact.type === "attack") done2(await engineClient.attackWith(sact));
                else { await sact.use({}, { configure: false }, {}); done2({ hit: null, total: null }); }
              }
            } catch (err) { done2({ error: err.message }); }
            finally { oaUses.delete(sact.uuid); }
          })();
          return { attack: true, item: sp.name };
        }
        const isMelee = (it) => it?.type === "weapon" && list(it.system?.activities).some((a) => a.type === "attack" && (a.attack?.type?.value ?? "melee") === "melee");
        const item = (itemId ? actor?.items?.get(itemId) : null) ?? list(actor?.items).find((it) => isMelee(it) && it.system?.equipped) ?? list(actor?.items).find(isMelee);
        const act = item ? list(item.system?.activities).find((a) => a.type === "attack") : null;
        const done = (res) => net.request("dg.combat", { op: "oa-result", id: ask.id, item: item?.name ?? null, ...res }, 15000).catch(() => {});
        if (!act || !tok) { done({ error: "sin arma cuerpo a cuerpo" }); return { attack: false }; }
        ui.notifications.info(`Ataque de oportunidad con ${item.name} contra ${tok.name}.`);
        (async () => {
          try {
            const cov = await oaApplyCover(actor, tok); // v1.1.10 (#9)
            if (cov.level === "total") { ui.notifications.warn(`${tok.name} tiene cobertura total: no hay ataque de oportunidad.`); done({ error: "cobertura total", hit: false, total: null, refundReaction: true }); return; }
            oaUses.add(act.uuid);
            if (useMidi(MOD) && globalThis.MidiQOL?.completeActivityUse) {
              const wf = await globalThis.MidiQOL.completeActivityUse(act, { midiOptions: { targetUuids: [tok.uuid] } }, { configure: false }, {});
              const total = wf?.attackTotal ?? wf?.attackRoll?.total ?? null;
              done({ hit: (wf?.hitTargets?.size ?? 0) > 0, total });
            } else {
              done(await engineClient.attackWith(act));
            }
          } catch (err) { done({ error: err.message }); }
          finally { oaUses.delete(act.uuid); }
        })();
        return { attack: true, item: item.name };
      });
      prompts.onKind("save", async (ask) => {
        const actor = await fromUuid(ask.data?.actorUuid).catch(() => null);
        if (!actor?.isOwner) return null;
        const cfg = { target: ask.data.dc ?? undefined, ...(ask.data.advantage ? { advantage: true } : {}), ...(ask.data.disadvantage ? { disadvantage: true } : {}) };
        // v1.1.18 (#11): la de concentración, sin la segunda ventana de dnd5e.
        const res = ask.data.concentration && typeof actor.rollConcentration === "function" ? await actor.rollConcentration(cfg, { configure: false }, { create: true })
          : await actor.rollSavingThrow({ ability: ask.data.ability, ...cfg }, ask.data.concentration ? { configure: false } : {}, { create: true });
        const roll = Array.isArray(res) ? res[0] : res;
        return roll ? { total: roll.total, d20: roll.d20?.total ?? null } : null;
      });
    }
    // v1.1.1 (punto 5): rasgos "una vez en cada uno de tus turnos, al impactar" con varias opciones (Enjambre reunido):
    // tras un impacto en tu turno, se pregunta cuál usar (o ninguno). Por la característica (descripción), no por el nombre.
    // v1.1.2 (punto 5): Atacante salvaje. Decisión del usuario (01/12): se pregunta en cada impacto con un arma mientras no
    // se haya usado en el turno; si lo usa, los dados del arma se tiran dos veces y se aplica el total mayor.
    const savageUsed = new Set(); // `${turnKey}|${actorId}`
    const savagePending = new Map(); // actorId → { activityId, turnKey, feat }
    const savageFeat = (actor) => list(actor?.items).find((i) => V112.isSavageAttacker({ identifier: i.system?.identifier ?? "", text: `${i.flags?.babele?.originalPayload?.description ?? ""} ${i.system?.description?.value ?? ""}` })) ?? null;
    async function savageOffer(actor, act, turnKey, feat, targetName) {
      const k = `${turnKey}|${actor.id}`;
      if (savagePending.has(actor.id) && savagePending.get(actor.id).turnKey !== turnKey) savagePending.delete(actor.id); // v1.1.18 (#10): no pasa al turno siguiente
      if (savageUsed.has(k) || savagePending.has(actor.id)) return false;
      const yes = await foundry.applications.api.DialogV2.confirm({ window: { title: feat.name }, rejectClose: false,
        content: `<p>Has impactado${targetName ? ` a <b>${esc(targetName)}</b>` : ""}. ¿Usas <b>${esc(feat.name)}</b>? Se tiran dos veces los dados de daño del arma y se aplica el total mayor (una vez por turno).</p>` }).catch(() => false);
      if (!yes) { clientNote("savage", { pc: actor.name, feature: feat.name, option: "no" }); return false; }
      savageUsed.add(k);
      savagePending.set(actor.id, { activityId: act?.id ?? null, turnKey, feat });
      if (Number(feat.system?.uses?.max) > 0) await feat.update({ "system.uses.spent": (Number(feat.system.uses.spent) || 0) + 1 }, { [MOD]: { v116: "savage" } }).catch(() => {});
      return true;
    }
    // Con Midi el daño puede tirarse solo justo tras el impacto: se pregunta en midi-qol.preDamageRoll (Midi lo espera).
    if (useMidi(MOD)) {
      Hooks.on("midi-qol.preDamageRoll", async (wf) => {
        try {
          const act = wf?.activity, item = itemOf(act), actor = wf?.actor;
          if (!actor?.isOwner || actor.type !== "character" || game.user.isGM || !isWeaponAttack(act, item)) return true;
          const hits = wf.hitTargets?.size ?? wf.hitTargets?.length ?? 0;
          if (!hits) return true;
          const feat = savageFeat(actor);
          const ec = economyContext(actor);
          if (!feat || !ec) return true; // v1.1.19 (#15): también en un ataque de reacción
          const tgt = [...(wf.hitTargets ?? [])][0];
          await savageOffer(actor, act, ec.turnKey, feat, tgt?.name ?? tgt?.document?.name ?? null);
        } catch (err) { console.warn(`${MOD} | Atacante salvaje (Midi)`, err); }
        return true;
      });
    }
    Hooks.on("dnd5e.preRollDamage", (config) => {
      try {
        const act = config?.subject;
        const actor = act?.actor ?? itemOf(act)?.actor;
        const p = actor ? savagePending.get(actor.id) : null;
        if (!p || (p.activityId && p.activityId !== act?.id) || !Array.isArray(config?.rolls) || !config.rolls.length) return;
        savagePending.delete(actor.id);
        const r0 = config.rolls[0];
        const parts = [...(r0.parts ?? [])];
        const i = parts.findIndex((f) => V112.savageFormula(f));
        if (i < 0) { clientNote("savage", { pc: actor.name, feature: p.feat.name, option: "sin dados de arma" }); return; }
        const before = parts[i];
        parts[i] = V112.savageFormula(before);
        r0.parts = parts;
        // v1.1.11 (#11, decisión del usuario 13/12: opción b): también los dados extra que hace el propio arma (las otras
        // partes de daño de la actividad: Matadragones, Lengua de fuego…). Las bonificaciones del actor (conjuros, rasgos)
        // van dentro de la primera tirada y no se tocan.
        const extra = [];
        if (S("savageWeaponExtra", true)) {
          for (const r of config.rolls.slice(1)) {
            const ps = [...(r?.parts ?? [])];
            const j = ps.findIndex((f) => V112.savageFormula(f));
            if (j < 0) continue;
            const b = ps[j];
            ps[j] = V112.savageFormula(b);
            r.parts = ps;
            extra.push(`${b} → ${ps[j]}`);
          }
        }
        clientNote("savage", { pc: actor.name, feature: p.feat.name, option: "usado", formulaBefore: before, formulaAfter: parts[i], ...(extra.length ? { weaponExtra: extra } : {}),
          rule: "dados del arma dos veces, el mayor (regla de casa aprobada); también los dados extra del propio arma (decisión 13/12)" });
      } catch (err) { console.warn(`${MOD} | Atacante salvaje`, err); }
    });
    const ONHIT_RE = /once on each of your turns when you hit|once per turn when you hit|una vez en cada uno de tus turnos,? cuando (?:impactas|golpeas|aciertas)|una vez por turno,? cuando (?:impactas|golpeas|aciertas)/i;
    const onHitUsed = new Set();
    Hooks.on("dnd5e.rollAttack", (rolls, data) => {
      try {
        const act = data?.subject;
        const item = itemOf(act);
        const actor = act?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character" || game.user.isGM) return;
        const ec = economyContext(actor);
        // v1.1.19 (#15): Atacante salvaje es «una vez por turno», también en el de otro (reacciones). Los demás rasgos al
        // impactar siguen siendo solo de su turno (más abajo).
        if (!ec) return;
        const r = rolls?.[0];
        const tgt = [...(game.user.targets ?? [])][0]?.document;
        const ac = Number(tgt?.actor?.system?.attributes?.ac?.value) || null;
        const hit = !!r && !r.isFumble && (!!r.isCritical || (ac !== null && r.total >= ac));
        if (!tgt || r?.isFumble || (!hit && useMidi(MOD))) return;
        const ask = () => {
        // v1.1.2 (punto 5): Atacante salvaje no va en esta ventana (su actividad no automatiza nada): lo pregunta savageOffer.
        const savage = savageFeat(actor);
        if (savage && !useMidi(MOD) && isWeaponAttack(act, item)) {
          const asking = savageOffer(actor, act, ec.turnKey, savage, tgt.name).catch(() => {}).finally(() => { if (savageAsking.get(actor.id) === asking) savageAsking.delete(actor.id); });
          savageAsking.set(actor.id, asking);
        }
        if (!ec.isTurn) return;
        const feats = list(actor.items).filter((i) => i.type === "feat" && list(i.system?.activities).length && i !== savage
          && ONHIT_RE.test(`${i.flags?.babele?.originalPayload?.description ?? ""} ${i.system?.description?.value ?? ""}`.replace(/<[^>]+>/g, " ")));
        for (const f of feats) {
          const key = `${ec.turnKey}|${f.id}`;
          if (onHitUsed.has(key)) continue;
          const acts = list(f.system.activities);
          const kindOf = (a) => {
            const d = `${a.name ?? ""} ${a.description?.value ?? ""}`.toLowerCase();
            if (a.type === "damage" || (a.damage?.parts?.length && a.type !== "save")) return "damage";
            if (a.type === "save" && /move|moved|push|mueve|mover|empuj/.test(`${d} ${f.system?.description?.value ?? ""}`.toLowerCase())) return "push";
            if (/\b(move|moves|moved|teleport|mueves|moverte|te mueves)\b/.test(d) || (a.type === "utility" && acts.some((x) => x.type === "save"))) return "step";
            return "use";
          };
          const label = (a) => a.name || ({ damage: "Daño", push: "Mover al objetivo", step: "Moverte 5 ft", use: f.name })[kindOf(a)];
          foundry.applications.api.DialogV2.wait({ window: { title: f.name }, rejectClose: false,
            content: `<p>Has impactado a <b>${esc(tgt.name)}</b>. ¿Usas <b>${esc(f.name)}</b>? (una vez por turno)</p>`,
            buttons: [...acts.slice(0, 4).map((a, i) => ({ action: `a${i}`, label: label(a), default: i === 0 })), { action: "none", label: "Nada" }] })
            .then(async (choice) => {
              if (!choice || choice === "none") return;
              const a = acts[Number(String(choice).slice(1))];
              if (!a) return;
              onHitUsed.add(key);
              const k = kindOf(a);
              if (k === "push" || k === "step") {
                const { dc } = V1113.saveDcOf(a); // v1.1.13
                await net.request("dg.combat", { op: "on-hit-move", kind: k, actorUuid: actor.uuid, targetUuid: tgt.uuid, feature: f.name, dc, ability: [...(a.save?.ability ?? [])][0] ?? "str", feet: 15 }, 30000).catch((e) => ui.notifications.warn(e.message));
                return;
              }
              await a.use({}, { configure: false }, {});
            }).catch(() => {});
        }
        };
        if (useMidi(MOD)) ask(); else onConfirmed.set(act.uuid, ask);
      } catch (err) { console.warn(`${MOD} | rasgo al impactar`, err); }
    });
    // v1.1.0 (punto 32, Espada matadragones): el daño extra que la descripción condiciona a un tipo de criatura ("contra
    // dragones", "when you hit an undead"…) solo se tira si el objetivo marcado es de ese tipo. Vale para cualquier objeto.
    Hooks.on("dnd5e.preRollDamage", (config) => {
      try {
        const act = config?.subject;
        const item = itemOf(act);
        const actor = act?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character" || !Array.isArray(config?.rolls)) return;
        if (!dungeonSceneOfActor(actor, game.scenes, "type-damage")) return; // v1.1.6 (#1)
        // v1.1.1: Babele guarda el original en flags.babele.originalPayload.description (texto) o .system.description.value.
        const bp = item?.flags?.babele?.originalPayload ?? {};
        const desc = `${typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;
        const rule = G.typeConditionalRule(desc);
        if (!rule || act?.type !== "attack") return;
        const targets = [...(game.user.targets ?? [])].map((t) => t.document?.actor ?? t.actor).filter(Boolean);
        if (targets.length !== 1) return;
        const type = targets[0].system?.details?.type?.value ?? null;
        const parts = config.rolls.map((r, i) => ({ formula: (r.parts ?? []).join("+"), index: i }));
        const drop = G.partsToDrop(parts, rule, type);
        const V = ctx.v111?.()?.V;
        const send = (what) => ctx.net?.()?.request?.("dg.trace", { step: "pc-type-damage", pc: actor.name, item: item?.name, rule: rule.types.join(","), target: targets[0].name, targetType: type, what }).catch(() => {});
        if (drop.length) {
          config.rolls = config.rolls.filter((r, i) => !drop.includes(i));
          ui.notifications.info(`${item.name}: el daño extra es solo contra ${rule.types.join(", ")}; ${targets[0].name} no lo es.`);
          send("quitada");
          return;
        }
        // v1.1.1 (punto 3, JSON de la Espada solar del 01/12): la parte extra solo está en la descripción → se AÑADE
        // cuando el objetivo es de ese tipo.
        const add = V?.typePartToAdd(rule, parts, type, V.damageTypeFromText(desc));
        if (!add) { send(rule.types.includes(String(type)) ? "ya estaba" : "sin cambios"); return; }
        const base = config.rolls[0] ?? {};
        const props = [...(item?.system?.properties ?? [])].filter((x) => ["mgc", "sil", "ada"].includes(x));
        config.rolls.push({ parts: [add.formula], data: base.data ?? {}, options: { ...(base.options ?? {}), type: add.type ?? base.options?.type, types: [add.type ?? base.options?.type].filter(Boolean), properties: props, flavor: `${item.name} contra ${type}` } });
        ui.notifications.info(`${item.name}: +${add.formula} ${add.type ?? ""} contra ${targets[0].name} (${type}).`);
        send(`añadida ${add.formula} ${add.type ?? ""}`);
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
        if (!dungeonSceneOfActor(actor, game.scenes, "keepConcentration")) return; // v1.1.6 (#1)
        const conc = actor.concentration ?? {};
        const on = [...(conc.items ?? [])].some((i) => i?.id === item?.id || i === item?.id)
          || list(conc.effects).some((e) => e?.origin === item?.uuid || String(e?.origin ?? "").startsWith(`${item?.uuid}.`));
        const d = G.keepConcentrationDecision({ alreadyOnItem: on, activityConcentration: !!activity?.duration?.concentration, consumesSlot: G.consumesSpellSlot(activity, usage), isSpell: item?.type === "spell" });
        if (!d.keep) return;
        usage.concentration = { ...(usage.concentration ?? {}), begin: false, end: null };
        net?.request?.("dg.trace", { step: "concentration-kept", actor: actor.name, item: item?.name, activity: activity?.name ?? activity?.type }).catch(() => {});
        // v1.1.1 (punto 29): actividad secundaria de un conjuro concentrado (mover la marca): el ejecutor quitará los mismos
        // efectos de los demás objetivos cuando se apliquen al nuevo.
        net?.request?.("dg.combat", { op: "mark-move", actorUuid: actor.uuid }, 10000).catch(() => {});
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

  /** v1.1.11 (#6): avisos de la ficha de un PNJ (daño sin tipo), una vez por actor y sesión. */
  const npcWarned = new Set();
  async function npcSheetCheck(actor) {
    if (!actor || actor.type !== "npc" || npcWarned.has(actor.id)) return;
    npcWarned.add(actor.id);
    const items = [];
    for (const it of (actor.items?.contents ?? [...(actor.items ?? [])])) {
      const acts = [...(it.system?.activities?.values?.() ?? Object.values(it.system?.activities ?? {}))].filter((a) => a?.type === "attack");
      if (!acts.length) continue;
      items.push({ name: it.name, attacks: acts.map((a) => {
        const parts = [...(a.damage?.parts ?? [])];
        let untyped = parts.filter((p) => !(p?.types?.size ?? p?.types?.length)).length;
        if (a.damage?.includeBase !== false && it.system?.damage?.base && !(it.system.damage.base.types?.size ?? it.system.damage.base.types?.length) && (it.system.damage.base.number || it.system.damage.base.custom?.formula)) untyped++;
        return { name: a.name ?? "", untypedParts: untyped };
      }) });
    }
    const warnings = V1111.npcSheetWarnings(items);
    if (warnings.length) await ctx.addEvent({ type: "npc-sheet-warnings", actor: actor.name, warnings, note: "pon el tipo de daño en la ficha (Desviar ataques y las resistencias lo necesitan)" });
  }

  /** Token e imagen del actor: si uno falta y el otro existe, se copia; si faltan los dos, se registra. */
  async function ensureArt(actor) {
    if (!actor || !game.user.isGM) return { actor: actor?.name, fixed: false };
    npcSheetCheck(actor).catch(() => {}); // v1.1.11 (#6)
    const img = actor.img, tok = actor.prototypeToken?.texture?.src;
    const [hasImg, hasTok] = await Promise.all([artExists(img), artExists(tok)]);
    if (hasImg && hasTok) return { actor: actor.name, fixed: false, ok: true };
    if (!hasTok && hasImg) { await actor.update({ "prototypeToken.texture.src": img }); return { actor: actor.name, fixed: "token ← retrato" }; }
    if (!hasImg && hasTok) { await actor.update({ img: tok }); return { actor: actor.name, fixed: "retrato ← token" }; }
    // v1.1.7 (#29): sin ninguna de las dos, una imagen por defecto (de Foundry) según el tipo, para que el token se vea.
    const kind = String(actor.system?.details?.type?.value ?? "").toLowerCase();
    const def = kind === "undead" ? "icons/svg/skull.svg" : "icons/svg/mystery-man.svg";
    try { await actor.update({ img: def, "prototypeToken.texture.src": def }); } catch (err) { /* sin permiso */ }
    await ctx.addEvent({ type: "art-missing", actor: actor.name, img, token: tok, fallback: def, note: "imagen por defecto puesta: pon la buena en la ficha" });
    return { actor: actor.name, fixed: `por defecto (${def})`, missing: true, img, token: tok };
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
        { ajuste: "Midi-QOL", recomendado: "da igual", actual: st.installed ? `${st.active ? "activo" : "instalado, inactivo"} ${st.version ?? ""}` : "no instalado", estado: "ok", motivo: "Dentro de la mazmorra no se usa" },
        { ajuste: "Quién resuelve en la mazmorra", recomendado: "el módulo", actual: st.use ? "Midi-QOL" : "el módulo", estado: st.use ? "revisar" : "ok", motivo: st.use ? "esta versión de Midi no se puede apartar: las criaturas que dependen del motor propio no entran" : st.active ? "Midi-QOL apartado en la mazmorra; fuera sigue igual" : "Midi-QOL no hace falta" },
        { ajuste: "DAE", recomendado: "activo (14.6+)", actual: st.dae ? `${st.dae.active ? "activo" : "inactivo"} ${st.dae.version}` : "no instalado", estado: st.dae?.active ? "ok" : "revisar", motivo: "Midi-QOL lo necesita" },
        { ajuste: "Times-up", recomendado: "desactivado", actual: st.timesUp ? `activo ${st.timesUp}` : "no", estado: st.timesUp ? "revisar" : "ok", motivo: "No es compatible con Foundry 14 (lo sustituye DAE)" },
        { ajuste: "Sistema dnd5e", recomendado: "el que pida Midi (14.7 → dnd5e 6.1)", actual: st.system ?? "?", estado: "desconocido", motivo: "La 0.7.0 se verificó en Node; falta la prueba en Foundry con esta versión" }
      ];
      return [...head, ...(st.use ? P.midiSettingsRows(midiConfig()) : [])]; // v1.1.15: los ajustes de Midi solo importan si resuelve Midi
    },
    usesAudit, usesFix, artAudit, ensureArt,
    // v1.1.7 (#21): el daño directo está bloqueado; la macro antigua solo avisa.
    async directDamageDialog() {
      ui.notifications.warn("El daño directo ya no está permitido. Si el combate está atascado, usa la macro \"Mazmorra: combate atascado\".");
      return null;
    },
    /** v1.1.7 (#20): avisa al ejecutor de que el combate del PJ está atascado. */
    async unstuck() {
      try {
        const res = await ctx.net().request("dg.combat", { op: "unstuck" }, 15000);
        ui.notifications.info(`Combate: ${res.result}.`);
        return res;
      } catch (err) { ui.notifications.warn(err.message); return null; }
    },
    dash: (kind = "action") => dash(kind),
    speedOf: (actor) => speedFor(actor), // v1.1.20 (#3)
    defend: (kind) => ctx.defend?.(kind) ?? null, // v1.1.18 (#13)
    detach: () => detachAttached(), // v1.1.3
    myEconomy() {
      const actor = game.user.character;
      const ec = actor ? economyContext(actor) : null;
      if (!ec) { ui.notifications.info("No estás en un combate de la mazmorra."); return null; }
      const eco = P.currentEconomy(ec.cbt.getFlag(MOD, "economy"), { turnKey: ec.turnKey, isTurn: ec.isTurn });
      const speed = speedFor(actor);
      // v1.0.2: por qué la velocidad es menor que la de la ficha, y teletransporte pendiente.
      const why = P.speedExplain(speedBreakdown(actor));
      const txt = `${ec.isTurn ? "Tu turno" : "No es tu turno"} · ${P.economyText(eco, { attacksPerAction: P.attacksPerAction(actorFeatureIds(actor)) })} · movimiento ${eco.moveFt || 0}/${V1121.moveLimit({ speed, dash: eco.dash, bonusFt: eco.speedBonusFt, bonusDash: eco.bonusDash })} ft`
        + `${eco.teleportFt > 0 ? ` · teletransporte pendiente: ${eco.teleportFt} ft` : ""}${why ? ` · ${why}` : ""}`;
      ui.notifications.info(txt);
      return txt;
    },
    pure: P
  };

  return {
    useMidi: () => useMidi(MOD), npcAttack, npcAttackMode, npcPlanBRoll, npcRiders, pcAttackResolved, applyMastery, turnStart, activityEffects, handleRequest,
    prompts, rollPcSave, masteryInfo, speedBreakdown, // v1.1.0
    waitOaResult, // v1.1.1
    commitUse: (activity) => onPostUse(activity), economyBypass: (uuid) => { if (uuid) bypass.add(uuid); }, // v1.1.4 (#25)
    hideCheck, hideCommit, standUp, standInfo, economyNote: (kind, data) => clientNote(kind, data), // v1.1.5 (#1, #2, #5)
    clientInit, ensureArt, masteryOf, isWeaponAttack, itemOf, api, P, attackModesOf, movementCheck, movementRecord, moveCostFt,
    pcDisengaged // v1.1.6 (#19): main.mjs lo llamaba como combatApi.pcDisengaged, pero no se exportaba: Retirarse nunca evitaba los AO
  };
}
