// v1.1.0 – Bloque A: conjuros y rasgos de los hostiles (opciones y ejecución). Necesita Foundry; las decisiones puras
// están en ./tactics.mjs.
//
// Por la característica (principio del usuario, 30/11): las opciones salen de las ACTIVIDADES de los objetos (ataque,
// salvación, daño, curación), de su área (target.template), de su alcance y de su coste (espacios, usos, recarga,
// cantidad de un consumible), nunca del nombre del conjuro.
//
// Los conjuros y rasgos de los hostiles los resuelve siempre el módulo (plan B), también con Midi-QOL activo: las
// salvaciones de los PJ se piden a los jugadores en su navegador (30 s) y el daño y los efectos los aplica el ejecutor.

import { damageTaken, defendsSelf } from "../rules/v1118.mjs";
import { saveMultiplier } from "../rules/creature-rules.mjs"; // v1.1.15
import { optionValue, castLevel, saveDamage, acReactionBonus } from "./tactics.mjs";
import { isDeathTrait, effectSleeps, immunityBlocks, conditionImmunities } from "../rules/v111.mjs"; // v1.1.1
import { classifyTrait, traitCanUse } from "../rules/v112.mjs"; // v1.1.2 (punto 21)
import * as V114 from "../rules/v114.mjs"; // v1.1.4
import * as V117 from "../rules/v117.mjs"; // v1.1.7
import * as V119 from "../rules/v119.mjs"; // v1.1.9 (#16)
import * as V1112 from "../rules/v1112.mjs"; // v1.1.12 (#11: habilidades por datos)
import { raysOf } from "../rules/v1115.mjs"; // v1.1.15
import { charmEndsOnDamage } from "../rules/v1116.mjs";
import * as V1113 from "../rules/v1113.mjs"; // v1.1.13 (CD única, recarga, uso de habilidades)
import { interposeShieldOn } from "../combat/v1119.mjs"; // v1.1.19 (#9)
import { rechargeFromText } from "../rules/v1120.mjs"; // v1.1.20 (#5)
const MODID = "mazmorras-diarias"; // v1.1.19 (#10): marca de daño de ataque

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const AREA_TYPES = new Set(["sphere", "radius", "cylinder", "cube", "square", "cone", "line", "emanation"]);
const SKIP_ACTIVATION = new Set(["reaction", "legendary", "lair", "mythic", "crew", "minute", "hour", "day"]);

/** ctx: { MOD, addEvent, say, hpOf, isPC, isAlive, markDefeated, onPcDamaged, combatApi(), avgDamage, checkEndFor(token) } */
export function initAiActions(ctx) {
  const toFt = (v, units) => {
    const n = Number(v) || 0;
    if (units === "m") return Math.round(n / 0.3);
    if (units === "mi") return n * 5280;
    return n;
  };

  /**
   * v1.1.2 (punto 21): familia de una actividad (motor de rasgos en código; la IA solo elige entre lo que se puede usar).
   * Orden de reconocimiento: datos → identificador → tabla (rules/trait-rules.js) → texto acotado (original de Babele).
   */
  const textOf = (item) => {
    const bp = item?.flags?.babele?.originalPayload ?? {};
    return `${typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;
  };
  function familyOf(item, a, { isDeath = false } = {}) {
    return classifyTrait({
      itemType: item?.type, identifier: item?.system?.identifier ?? "", activityType: a?.type, activationType: a?.activation?.type ?? "",
      hasDamage: (a?.damage?.parts?.length ?? 0) > 0, effectStatuses: statusesOf(a), hasEffects: list(a?.effects).length > 0, isDeath,
      text: textOf(item), siblingTypes: list(item?.system?.activities).filter((x) => x !== a).map((x) => x.type)
    });
  }
  // Un aviso por criatura y rasgo (no en cada turno).
  const filtered = new Set();
  function noteFiltered(actor, item, a, fam) {
    const k = `${actor?.id}|${item?.id}|${a?.id}`;
    if (filtered.has(k)) return;
    filtered.add(k);
    ctx.addEvent({ type: fam.family === "unsupported" ? "ai-trait-unsupported" : "ai-trait-filter", npc: actor?.name, trait: `${item?.name}${a?.name ? ` / ${a.name}` : ""}`,
      family: fam.family, source: fam.source, why: fam.why }).catch?.(() => {});
  }

  /** v1.1.12 (#11): descripción original (inglés, Babele) de un objeto. */
  function originalText(item) {
    const bp = item?.flags?.babele?.originalPayload ?? {};
    return typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? "";
  }
  /** v1.1.12 (#11): nivel al que lanza el rasgo de origen («cast» con spell.level) un conjuro guardado en la ficha. */
  const castSourceLevel = (actor, item) => Number(castSource(actor, item)?.activity?.spell?.level) || null;
  /** v1.1.13: rasgo y actividad «lanzar» de los que sale un conjuro guardado en la ficha ({ item, activity } o null). */
  function castSource(actor, item) {
    const m = String(item?.flags?.dnd5e?.cachedFor ?? "").match(/Item\.([^.]+)\.Activity\.([^.]+)/);
    const src = m ? actor?.items?.get?.(m[1]) : null;
    const activity = src ? (src.system?.activities?.get?.(m[2]) ?? list(src.system?.activities).find((x) => x.id === m[2])) : null;
    return activity ? { item: src, activity } : null;
  }
  /**
   * v1.1.12 (#11): opción de conjuro de un rasgo con actividad «lanzar» (Encantar de la Súcubo): el conjuro que el rasgo
   * guarda en la ficha (flag cachedFor). null si no lo hay o no se puede usar.
   */
  function castOptionForFeature(actor, item) {
    if (!item || !list(item.system?.activities).some((a) => a.type === "cast")) return null;
    const key = `Item.${item.id}.Activity.`;
    return castOptions(actor).find((o) => String(o.item?.flags?.dnd5e?.cachedFor ?? "").includes(key) && !o.unavailable) ?? null;
  }

  /** Espacios libres por nivel { 1: n, … } (y el de pacto como su nivel). */
  function freeSlots(actor) {
    const sp = actor?.system?.spells ?? {};
    const out = {};
    for (let lv = 1; lv <= 9; lv++) {
      const s = sp[`spell${lv}`];
      if (s && Number(s.value) > 0) out[lv] = Number(s.value);
    }
    if (sp.pact && Number(sp.pact.value) > 0 && Number(sp.pact.level) > 0) out[sp.pact.level] = (out[sp.pact.level] ?? 0) + Number(sp.pact.value);
    return out;
  }

  /**
   * v1.1.20 (#5): usos que lleva el módulo: un rasgo con «Recarga» en su texto y sin usos en la ficha, o uno cuyo gasto no se ha
   * guardado. Sin esto se podían usar todos los turnos. `${actor}|${objeto}` → { min: resultado mínimo del d6, o null }
   */
  const spentHere = new Map();
  const spentKey = (actor, item) => `${actor?.uuid ?? actor?.id}|${item?.id}`;
  const rechargeText = (item) => (item?.type === "feat" || item?.type === "weapon" ? rechargeFromText(item.name, item.flags?.babele?.originalName, originalText(item), item.system?.description?.value) : null);
  /** Para la tirada de recarga del principio del turno (main.mjs): { min, spent } o null. */
  function moduleRecharge(actor, item) {
    const s = spentHere.get(spentKey(actor, item));
    return s?.min ? { on: "module", min: s.min, spent: 1 } : null;
  }
  const moduleRecharged = (actor, item) => { spentHere.delete(spentKey(actor, item)); };

  const usesLeft = (u) => (Number(u?.max) > 0 ? Math.max(0, Number(u.max) - (Number(u.spent) || 0)) : null);

  /**
   * Coste de usar la actividad: null = gratis; { type, … }; o { unavailable: motivo }.
   * Orden: usos de la actividad (recarga incluida) → usos del objeto (X/día) → cantidad (consumible) → espacio de conjuro.
   */
  function costOf(actor, item, activity) {
    // Conjuros de un rasgo de lanzamiento (Spellcasting del MM 2024: actividad "cast" con usos, p. ej. 1/día): el
    // coste es el de la actividad de origen (flags.dnd5e.cachedFor), no un espacio.
    const cached = item?.flags?.dnd5e?.cachedFor;
    if (cached) {
      const m = String(cached).match(/Item\.([^.]+)\.Activity\.([^.]+)/);
      const srcItem = m ? actor?.items?.get?.(m[1]) : null;
      const srcAct = srcItem ? (srcItem.system?.activities?.get?.(m[2]) ?? list(srcItem.system?.activities).find((x) => x.id === m[2])) : null;
      if (srcAct) {
        const su = usesLeft(srcAct.uses);
        if (su !== null) return su > 0 ? { type: "activityUses", item: srcItem, activity: srcAct } : { unavailable: "sin usos del rasgo de lanzamiento" };
        const siu = usesLeft(srcItem.system?.uses);
        if (siu !== null) return siu > 0 ? { type: "itemUses", item: srcItem } : { unavailable: "sin usos del rasgo de lanzamiento" };
        return null; // a voluntad
      }
    }
    if (spentHere.has(spentKey(actor, item))) return { unavailable: "sin recargar" }; // v1.1.20 (#5)
    const au = usesLeft(activity?.uses);
    if (au !== null) return au > 0 ? { type: "activityUses" } : { unavailable: "sin usos de la actividad (o sin recargar)" };
    const iu = usesLeft(item?.system?.uses);
    if (iu !== null) return iu > 0 ? { type: "itemUses" } : { unavailable: "sin usos del objeto" };
    { const min = rechargeText(item); if (min) return { type: "module", min }; } // v1.1.20 (#5)
    if (item?.type === "consumable") return Number(item.system?.quantity) > 0 ? { type: "quantity" } : { unavailable: "sin cantidad" };
    if (item?.type === "spell") {
      const level = Number(item.system?.level) || 0;
      const mode = item.system?.preparation?.mode ?? item.system?.method ?? "prepared";
      if (!level || ["atwill", "innate", "ritual"].includes(mode) || activity?.consumption?.spellSlot === false) return null;
      const slots = freeSlots(actor);
      if (!Object.keys(slots).some((k) => Number(k) >= level)) return { unavailable: "sin espacios de conjuro" };
      return { type: "slot", base: level, slots };
    }
    return null;
  }

  function areaOf(activity, item) {
    const tpl = activity?.target?.template ?? item?.system?.target?.template ?? {};
    const type = String(tpl.type ?? "");
    if (!AREA_TYPES.has(type)) return null;
    const sizeFt = toFt(tpl.size, tpl.units) || 0;
    if (!sizeFt) return null;
    return { shape: type, sizeFt, widthFt: toFt(tpl.width, tpl.units) || 5 };
  }

  function rangeOf(activity, item) {
    const r = activity?.range?.override ? activity.range : (activity?.range?.units ? activity.range : item?.system?.range ?? {});
    const units = r?.units ?? "ft";
    if (units === "self") return { self: true, rangeFt: 0 };
    if (units === "touch") return { touch: true, rangeFt: 5 };
    return { rangeFt: toFt(r?.value, units) || 0 };
  }

  /** Daño medio con un nivel de escalado (0 = base). */
  function avgAt(activity, scaling = 0) {
    try { return ctx.avgDamage(activity, { scaling }); } catch (err) { return 0; }
  }

  /**
   * Opciones de conjuros y rasgos (no las de arma: esas siguen en attackOptions de main.mjs). Incluye los conjuros de
   * ataque con espacio, las salvaciones (con o sin área), el daño automático (Proyectil mágico) y las curaciones
   * (conjuros, rasgos y pociones). Las no disponibles quedan con `unavailable` (para el registro).
   */
  function castOptions(actor, { deathOnly = false } = {}) {
    const out = [];
    const concentrating = list(actor?.effects).some((e) => e.statuses?.has?.("concentrating"));
    for (const item of list(actor?.items)) {
      if (!["spell", "feat", "consumable", "weapon", "equipment"].includes(item.type)) continue;
      const level = item.type === "spell" ? Number(item.system?.level) || 0 : 0;
      const acts = list(item.system?.activities);
      // v1.1.13: la activación de un conjuro que sale de un rasgo es la del rasgo (Lentitud del Gólem de piedra: adicional).
      const src = castSource(actor, item);
      for (const a of acts) {
        if (!["attack", "save", "damage", "heal"].includes(a.type)) continue;
        const activation = src?.activity?.activation?.type || a.activation?.type || "action";
        // v1.1.4 (#15): la actividad de seguimiento (Basilisco: "Mirada petrificante / Second Save") nunca es una acción.
        if (V114.isFollowUpActivity({ name: a.name ?? "", activationType: a.activation?.type ?? "", siblings: acts.length, isFirst: acts.indexOf(a) === 0, type: a.type })) {
          noteFiltered(actor, item, a, { family: "follow-up", source: "datos", why: "actividad de seguimiento (la programa la primera)" });
          continue;
        }
        // v1.1.1 (punto 20, log E): los rasgos "al morir" (Estallido mortal…) no son acciones; los lanza el ejecutor al morir.
        const death = isDeathTrait({ activationType: a.activation?.type ?? "", name: `${item.name} ${a.name ?? ""}`, description: `${item.flags?.babele?.originalPayload?.description ?? ""} ${item.system?.description?.value ?? ""}`, itemType: item.type });
        if (death !== deathOnly) continue;
        if (!deathOnly && SKIP_ACTIVATION.has(src ? activation : a.activation?.type)) continue;
        // v1.1.2 (puntos 10, 16, 21): rasgos reactivos o pasivos (Cubo de moco), drenar y curarse (Consumir vida, va por
        // drainOptions) y rasgos sin mecánica no se ofrecen como acciones.
        const fam = death ? { family: "on-death", source: "datos", params: {}, why: "rasgo al morir" } : familyOf(item, a);
        if (!death && ["reactive", "unsupported", "drain-heal"].includes(fam.family)) { if (fam.family !== "drain-heal") noteFiltered(actor, item, a, fam); continue; }
        // Los ataques de arma y los trucos de ataque ya los da attackOptions; aquí solo los conjuros de ataque con nivel.
        if (a.type === "attack" && !(item.type === "spell" && level > 0)) continue;
        if (item.type === "consumable" && a.type !== "heal") continue; // de los consumibles, solo pociones de curación
        if (item.type === "weapon" && a.type !== "save") continue;
        const cost = costOf(actor, item, a);
        const conc = !!(a.duration?.concentration ?? item.system?.duration?.concentration ?? item.system?.properties?.has?.("concentration"));
        const area = areaOf(a, item);
        const rg = rangeOf(a, item);
        const kind = a.type;
        const base = {
          activity: a, item, itemId: item.id, name: item.name, label: `${item.name}${list(item.system?.activities).length > 1 ? ` / ${a.name}` : ""}`,
          kind, spellLevel: level, area, concentration: conc, cost: cost?.unavailable ? null : cost,
          unavailable: cost?.unavailable ?? (conc && concentrating ? "ya se concentra en otro conjuro" : null),
          mode: rg.touch || (rg.rangeFt || 0) <= 5 ? (rg.self && area ? "ranged" : "melee") : "ranged", reachFt: rg.touch ? 5 : 5,
          rangeFt: rg.self ? 0 : rg.rangeFt || 5, longFt: rg.self ? 0 : rg.rangeFt || 5, self: !!rg.self,
          onSave: a.damage?.onSave ?? "half", recharge: !!V1113.rechargeOf(item.system?.uses, a.uses), // v1.1.13: en los usos del objeto (compendio 2024) o de la actividad
          noDisadvantage: kind !== "attack", forcePlanB: true, activation, // v1.1.4 (#9, #15)
          isSpell: item.type === "spell", sourceItemId: src?.item?.id ?? null, sourceActivityId: src?.activity?.id ?? null, sourceSpellUuid: src?.activity?.spell?.uuid ?? null, usesSlot: cost?.type === "slot", limited: !!cost && cost.type !== "slot", // v1.1.13
          family: fam.family, familyWhy: fam.why, conditions: fam.params?.conditions ?? [] // v1.1.2 (punto 21)
        };
        base.statuses = statusesOf(a).length ? statusesOf(a) : [...base.conditions]; // v1.1.13
        // Lo que deja en el objetivo además del daño: estados, un efecto sin estado (Aliento debilitante) o un drenaje.
        base.imposes = base.statuses.length ? base.statuses : list(a.effects).length ? ["efecto"]
          : a.type === "save" && V119.drainRule({ identifier: item.system?.identifier ?? "", text: textOf(item) }) ? ["drenaje"] : [];
        // v1.1.12 (#11): requisitos del objetivo («Grappled by», «Charmed by»: Tentáculos del Chuul, Beso drenador) y nivel
        // del conjuro de un rasgo «lanzar» (Encantar → Dominar persona de nivel 8).
        { // v1.1.13: con los [[lookup …]] resueltos (Engullir: «agarrado por» solo está en target.affects.special)
          const lk = (h) => V1113.resolveLookups(h, { activities: item.system?.activities, name: actor.name });
          base.requires = V1112.targetRequirements(lk(originalText(item)), lk(item.system?.description?.value ?? ""));
        }
        const srcLevel = castSourceLevel(actor, item);
        if (srcLevel) base.spellLevel = Math.max(level, srcLevel);
        base.avg = avgAt(a);
        base.rays = kind === "attack" ? raysOf({ identifier: item.system?.identifier, level: base.spellLevel }) : 1; // v1.1.15
        base.value = optionValue({ avg: base.avg * base.rays, kind: kind === "attack" ? "attack" : "save", slotLevel: cost?.type === "slot" ? level : 0, slotsLeft: cost?.type === "slot" ? (cost.slots?.[level] ?? 0) : 0 });
        out.push(base);
      }
    }
    return out;
  }

  /**
   * v1.1.2 (punto 16): rasgos de drenar y curarse (Consumir vida). Solo se ofrecen por esta vía, con canUse (una criatura a
   * 0 PG a su alcance) y la preferencia táctica (necesita curarse). [{ item, heal, save, params, cost, activation }]
   */
  function drainOptions(actor) {
    const out = [];
    for (const item of list(actor?.items)) {
      const acts = list(item.system?.activities);
      const heal = acts.find((a) => a.type === "heal");
      if (!heal) continue;
      const fam = familyOf(item, heal);
      if (fam.family !== "drain-heal") continue;
      const save = acts.find((a) => a.type === "save") ?? null;
      const cost = costOf(actor, item, heal);
      if (cost?.unavailable) continue;
      out.push({ item, heal, save, params: { ...fam.params, dc: (save ? V1113.saveDcOf(save, { item, actor }).dc : null) || fam.params.dc || 10, ability: [...(save?.save?.ability ?? [])][0] ?? fam.params.ability ?? "con" },
        cost, activation: heal.activation?.type ?? "action", name: item.name, label: item.name, why: fam.why, source: fam.source });
    }
    return out;
  }

  /** Ejecuta un drenaje: salvación del objetivo (PJ en su navegador); si falla, muere y el hostil se cura. */
  async function drainHeal(scene, token, targetTok, d, canUse) {
    const combatApi = ctx.combatApi();
    const actor = token.actor;
    const { dc, ability } = d.params;
    const sv = ctx.isPC(targetTok) && combatApi?.rollPcSave
      ? await combatApi.rollPcSave(targetTok.actor, targetTok, { ability, dc, what: d.name, source: token }).catch((err) => ({ total: null, by: `error: ${err.message}` }))
      : await npcSaveRoll(targetTok.actor, ability, dc).catch(() => ({ total: null }));
    const success = sv?.total !== null && sv?.total !== undefined && sv.total >= dc;
    let healed = 0, before = ctx.hpOf(token).value;
    if (!success) {
      if (ctx.isPC(targetTok)) await ctx.markPcDead?.(targetTok.actor, `${token.name}: ${d.name}`).catch?.(() => {});
      else await ctx.markDefeated(targetTok).catch(() => {});
      const rolls = await d.heal.rollDamage({}, { configure: false }, { create: true });
      healed = (rolls ?? []).reduce((s, r) => s + (Number(r.total) || 0), 0);
      await actor.applyDamage([{ value: healed, type: "healing", properties: new Set() }]);
    }
    await payCost(actor, { cost: d.cost, item: d.item, activity: d.heal }, 0).catch(() => null);
    await ctx.addEvent({ type: "ai-drain", npc: token.name, trait: d.name, family: "drain-heal", canUse: canUse?.why ?? null, target: targetTok.name, ability, dc,
      save: sv?.total ?? null, saved: success, healed, hp: `${before} → ${ctx.hpOf(token).value}`, activation: d.activation });
    await ctx.say(scene, `<p>${esc(token.name)} usa <b>${esc(d.name)}</b> sobre ${esc(targetTok.name)}: ${ability.toUpperCase()} ${sv?.total ?? "?"} vs CD ${dc} → ${success ? "salva" : `falla${healed ? ` y ${esc(token.name)} recupera ${healed} PG` : ""}`}.</p>`);
    return success ? "salva" : "drena";
  }

  /** Nivel al que se lanza (espacio) y escalado; null si no hay espacio. */
  function prepareCast(actor, pick, { targetHp = null } = {}) {
    if (pick.cost?.type !== "slot") return { slotLevel: pick.spellLevel || 0, scaling: 0 };
    const scales = !!(pick.activity?.damage?.parts ?? []).some?.((p) => p?.scaling?.mode || p?.scaling?.formula) || (pick.activity?.healing?.scaling?.mode ?? "") !== "";
    const lv = castLevel({ base: pick.spellLevel, slots: freeSlots(actor), scales, targetHp, avgAt: (L) => avgAt(pick.activity, L - pick.spellLevel) });
    if (!lv) return null;
    return { slotLevel: lv, scaling: Math.max(0, lv - pick.spellLevel) };
  }

  /** Gasta el coste (espacio, usos, recarga o cantidad). */
  async function payCost(actor, pick, slotLevel) {
    const c = pick.cost;
    if (!c) return null;
    const item = c.item ?? pick.item, a = c.activity ?? pick.activity;
    if (c.type === "slot" && slotLevel > 0) {
      const sp = actor.system?.spells ?? {};
      const key = Number(sp[`spell${slotLevel}`]?.value) > 0 ? `spell${slotLevel}` : (sp.pact?.level === slotLevel && Number(sp.pact?.value) > 0 ? "pact" : null);
      if (key) await actor.update({ [`system.spells.${key}.value`]: Number(sp[key].value) - 1 });
      return key;
    }
    if (c.type === "activityUses") { await item.update({ [`system.activities.${a.id}.uses.spent`]: (Number(a.uses?.spent) || 0) + 1 }); return "activityUses"; }
    if (c.type === "module") { spentHere.set(spentKey(actor, item), { min: c.min }); return "module"; } // v1.1.20 (#5)
    if (c.type === "itemUses") {
      const before = Number(item.system?.uses?.spent) || 0;
      await item.update({ "system.uses.spent": before + 1 });
      // v1.1.20 (#5): si el gasto no se ha guardado, el rasgo queda bloqueado en esta criatura hasta que recargue.
      const after = Number((actor.items?.get?.(item.id) ?? item).system?.uses?.spent) || 0;
      pick.usesNote = `${before} → ${after} de ${item.system?.uses?.max}`;
      if (after <= before) {
        spentHere.set(spentKey(actor, item), { min: V1113.rechargeOf(item.system?.uses, a?.uses)?.min ?? null });
        await ctx.addEvent({ type: "ai-uses-not-saved", npc: actor.name, trait: item.name, uses: pick.usesNote });
      }
      return "itemUses";
    }
    if (c.type === "quantity") {
      const q = Number(item.system?.quantity) || 0;
      if (q <= 1) await item.delete(); else await item.update({ "system.quantity": q - 1 });
      return "quantity";
    }
    return null;
  }

  /**
   * v1.1.1 (punto 21, log E): los conjuros de un rasgo de lanzamiento (Dormir del Mefit) no son objetos "spell" y dnd5e
   * no deja concentrarse con ellos ("You may not begin concentrating on this item!"). Entonces se crea el efecto de
   * concentración a mano. Devuelve el efecto de concentración (sus efectos en los objetivos se vinculan con concOf).
   */
  async function beginConcentration(actor, item, label = null) {
    try {
      if (typeof actor.beginConcentrating === "function" && item?.type === "spell") {
        const e = await actor.beginConcentrating(item);
        if (e) return e;
      }
    } catch (err) { /* se crea a mano abajo */ }
    try {
      const [e] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: `Concentrándose: ${label ?? item?.name ?? "conjuro"}`, img: "icons/svg/aura.svg", statuses: ["concentrating"],
        origin: item?.uuid ?? null, flags: { [ctx.MOD]: { manualConcentration: true } } }]);
      await ctx.addEvent({ type: "ai-concentration-begin", npc: actor.name, spell: label ?? item?.name, how: "efecto del módulo" });
      return e ?? null;
    } catch (err) { await ctx.addEvent({ type: "error", where: "ai-concentration", msg: err.message }); return null; }
  }
  const statusesOf = (a) => list(a?.effects).flatMap((ref) => [...((ref?.effect ?? a?.item?.effects?.get?.(ref?._id ?? ref?.id))?.statuses ?? [])]);

  /** Tirada de salvación de un hostil (o aliado no PJ) contra el conjuro de otro hostil (raro, p. ej. área con aliados). */
  async function npcSaveRoll(actor, ability, dc, conditions = [], activity = null) {
    // v1.1.1 (punto 30.2): ventaja por un rasgo leído de la descripción (p. ej. contra hechizado).
    const v = ctx.v111?.();
    const edge = v && conditions.length ? v.V.saveAdvantageFor(v.saveRulesOf(actor), conditions) : null;
    const res = await actor.rollSavingThrow({ ability, target: dc ?? undefined, dgMagic: !!ctx.creature?.()?.isMagical(activity), ...(edge ? { advantage: true } : {}) }, { configure: false }, { create: true });
    const roll = Array.isArray(res) ? res[0] : res;
    return { total: roll?.total ?? null, by: "ejecutor" };
  }

  /**
   * Lanza un conjuro o rasgo de salvación, daño automático o curación sobre uno o varios objetivos (tokens).
   * Devuelve el resultado para el turno ("lanza", "cura", …).
   */
  /**
   * v1.1.9 (#16): reduce el máximo de PG de un PJ (Drenaje de vida). Un efecto por drenaje, con `system.attributes.hp.tempmax`
   * ADD −N; la restauración al salir borra los efectos creados dentro y devuelve los PG (restore.mjs, regla hp).
   */
  async function reduceMaxHp(actor, amount, why) {
    const n = Math.max(0, Math.round(Number(amount) || 0));
    if (!n || !actor) return;
    const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    await actor.createEmbeddedDocuments("ActiveEffect", [{ name: `Drenaje de vida (−${n} PG máximos)`, img: "icons/skills/wounds/injury-pain-body-orange.webp",
      changes: [{ key: "system.attributes.hp.tempmax", mode: ADD, value: `-${n}` }], flags: { [ctx.MOD]: { lifeDrain: n } } }]);
    await ctx.addEvent({ type: "pc-max-hp-reduced", pc: actor.name, amount: n, why, note: "hasta salir de la mazmorra" });
  }

  async function cast(scene, token, targetsIn, pick, { reason = null, areaInfo = null, guardOk = () => true } = {}) {
    let targets = [...targetsIn];
    const actor = token.actor;
    const combatApi = ctx.combatApi();
    // v1.1.12 (#11): requisitos del objetivo (agarrado o encantado por la criatura). Sin objetivo que los cumpla, no se usa.
    if (pick.requires?.length) {
      const ok = targets.filter((t) => V1112.meetsRequirements(pick.requires, t.actor?.statuses ?? []));
      if (ok.length < targets.length) await ctx.addEvent({ type: "ai-cast-filter", npc: token.name, spell: pick.label, removed: targets.filter((t) => !ok.includes(t)).map((t) => t.name), why: `requisito: ${pick.requires.join(", ")}` });
      if (!ok.length) return "requisito";
      targets = ok;
    }
    const prep = prepareCast(actor, pick, { targetHp: targets.length === 1 ? ctx.hpOf(targets[0]).value : null });
    if (!prep) { await ctx.addEvent({ type: "ai-cast-skip", npc: token.name, spell: pick.label, why: "sin espacio" }); return "sin-espacio"; }
    const a = pick.activity;
    // v1.1.13: CD única (rules/v1113.mjs). Sin CD no se lanza ni se gasta: antes contaba como «todos fallan».
    const { dc, from: dcFrom } = pick.kind === "save" ? V1113.saveDcOf(a, { actor, item: pick.item }) : { dc: null, from: null };
    if (pick.kind === "save" && !dc) { await ctx.addEvent({ type: "ai-cast-skip", npc: token.name, spell: pick.label, why: `sin CD (${dcFrom})` }); return "sin-cd"; }
    // v1.1.1 (puntos 17 y 23): no se cuenta a quien ya tiene todos los estados del efecto o es inmune a él (Dormir sobre un
    // PJ dormido o con "Sleep" en sus inmunidades). Si no queda nadie, no se lanza (y no se gasta).
    const applied = statusesOf(a).length ? statusesOf(a) : [...(pick.conditions ?? [])]; // v1.1.2 (punto 12): estados del texto
    const sleeps = effectSleeps({ statuses: applied, name: list(a.effects).map((ref) => (ref?.effect ?? pick.item?.effects?.get?.(ref?._id ?? ref?.id))?.name ?? "").join(" "), sourceName: pick.name });
    if ((applied.length || sleeps) && !(a.damage?.parts?.length)) {
      const useful = targets.filter((t) => {
        const imm = conditionImmunities(t.actor?.system?.traits?.ci ?? {}, list(t.actor?.items).filter((i) => i.type === "feat").map((i) => `${i.flags?.babele?.originalPayload?.description ?? ""} ${i.system?.description?.value ?? ""}`));
        if (immunityBlocks(imm, { statuses: applied, name: sleeps ? "sleep" : "", sourceName: pick.name })) return false;
        if (applied.length && t.actor?.statuses?.has?.("petrified")) return false; // v1.1.13: ya es de piedra
        return !(applied.length && applied.every((st) => t.actor?.statuses?.has?.(st)));
      });
      if (useful.length < targets.length) await ctx.addEvent({ type: "ai-cast-filter", npc: token.name, spell: pick.label, removed: targets.filter((t) => !useful.includes(t)).map((t) => t.name), why: "ya lo tiene o es inmune" });
      if (!useful.length) return "sin-objetivo-util";
      targets = useful;
    }
    const paid = await payCost(actor, pick, prep.slotLevel);
    const conc = pick.concentration ? await beginConcentration(actor, pick.item, pick.name) : null;
    const lvTxt = pick.spellLevel > 0 ? ` (nivel ${prep.slotLevel})` : "";
    const names = targets.map((t) => t.name);
    const results = [];
    // Daño o curación: una tirada para todos.
    let rolls = null, total = 0, types = [];
    const hasDamage = pick.kind === "heal" ? true : (a.damage?.parts?.length ?? 0) > 0;
    if (hasDamage) {
      rolls = await a.rollDamage({ scaling: prep.scaling }, { configure: false }, { create: true });
      total = (rolls ?? []).reduce((s, r) => s + (Number(r.total) || 0), 0);
      types = (rolls ?? []).map((r) => r.options?.type).filter(Boolean);
    }
    // v1.1.9 (#16): Drenaje de vida (Guight) trae el daño sin tipo y reduce el máximo de PG. Tipo por defecto y reducción.
    const drain = V119.drainRule({ identifier: pick.item?.system?.identifier ?? "", text: `${pick.item?.flags?.babele?.originalPayload?.description ?? ""} ${pick.item?.system?.description?.value ?? ""}` });
    if (drain?.defaultType && rolls?.length && !types.length) {
      for (const r of rolls) { r.options ??= {}; if (!r.options.type) r.options.type = drain.defaultType; }
      types = rolls.map((r) => r.options?.type).filter(Boolean);
    }
    if (pick.kind === "heal") {
      for (const t of targets) {
        if (!guardOk()) break;
        const before = ctx.hpOf(t).value;
        await t.actor.applyDamage([{ value: total, type: "healing", properties: new Set() }]);
        results.push(`${t.name}: ${before} → ${ctx.hpOf(t).value} PG`);
      }
      await ctx.addEvent({ type: "ai-heal", npc: token.name, family: pick.family ?? "heal", spell: pick.label, level: prep.slotLevel, paid, total, targets: results, reason });
      await ctx.say(scene, `<p>${esc(token.name)} usa <b>${esc(pick.name)}</b>${lvTxt}: cura ${total} PG (${esc(results.join("; "))}).</p>`);
      return "cura";
    }
    const abilities = [...(a.save?.ability ?? [])].filter(Boolean);
    const ability = abilities[0] ?? "dex";
    // Salvaciones a la vez (los jugadores tiran en su navegador con un solo plazo).
    const hurt = []; // v1.1.18 (#12): PJ dañados, para ofrecerles su reacción
    const saves = pick.kind === "save"
      ? await Promise.all(targets.map((t) => (ctx.isPC(t) && combatApi?.rollPcSave
        ? combatApi.rollPcSave(t.actor, t, { ability, dc, what: pick.name, source: token, conditions: applied })
        : npcSaveRoll(t.actor, ability, dc, applied, a)).catch((err) => ({ total: null, by: `error: ${err.message}` }))))
      : targets.map(() => null);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!guardOk()) { await ctx.addEvent({ type: "ai-late-cast", npc: token.name, spell: pick.label, target: t.name, note: "resultado tardío: no se aplica" }); break; }
      const sv = saves[i];
      const success = !!sv && dc !== null && sv.total !== null && sv.total >= dc;
      let dmg = 0;
      if (hasDamage) {
        dmg = pick.kind === "save" ? (ctx.creature?.()?.evades(t) ? Math.floor(total * saveMultiplier({ success, onSave: pick.onSave, ability, evasion: true })) : saveDamage(total, success, pick.onSave)) : total;
        // v1.1.19 (#9): Shield Master (Interpose Shield) tras superar la salvación de Destreza.
        if (pick.kind === "save" && dmg > 0 && ctx.isPC(t) && (await interposeShieldOn({ token: t, ability, success, onSave: pick.onSave, mult: total ? dmg / total : 1, damage: total, what: pick.name })) === 0) dmg = 0;
        if (dmg > 0) {
          const before = ctx.hpOf(t).value, hp0 = { ...(t.actor.system?.attributes?.hp ?? {}) };
          const parts = (rolls ?? []).map((r) => ({ value: Number(r.total) || 0, type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
          await t.actor.applyDamage(parts, { multiplier: total ? dmg / total : 1, ...(pick.kind !== "save" ? { [MODID]: { attack: true } } : {}) }); // v1.1.19 (#10)
          const after = ctx.hpOf(t).value;
          // v1.1.9 (#16): el máximo de PG baja lo mismo que el daño recibido (efecto en el PJ; se borra al salir de la mazmorra).
          if (drain?.reducesMax && ctx.isPC(t) && before - after > 0) await reduceMaxHp(t.actor, before - after, `${token.name}: ${pick.name}`).catch(() => {});
          if (ctx.isPC(t)) await ctx.onPcDamaged(t.actor, before, after, dmg, false).catch(() => {});
          else if (!ctx.isAlive(t)) await ctx.markDefeated(t).catch(() => {});
          if (ctx.isPC(t)) hurt.push({ t, lost: damageTaken(hp0, t.actor.system?.attributes?.hp) });
        }
      }
      let effs = [];
      if (combatApi?.activityEffects && (pick.kind !== "save" || !success || list(a.effects).some((r) => r?.onSave))) {
        // v1.1.1: vínculo con la concentración del lanzador (punto 21) y Dormir 2024 (punto 17: segunda salvación).
        const extraFlags = { sourceToken: token.uuid, ...(conc ? { concOf: conc.uuid } : {}), ...(sleeps && !hasFollowUp(pick.item, a) ? { sleep: { stage: 1, dc, ability } } : {}) };
        effs = await combatApi.activityEffects(a, t.actor, { success: pick.kind === "save" && success, why: `${token.name}: ${pick.name}`, extraFlags }).catch(() => []);
      }
      // v1.1.2 (punto 12): salvación con estado que solo está en el texto (Encantar): si falla, el estado (con inmunidades).
      if (!effs.length && !success && pick.kind === "save" && !list(a.effects).length && (pick.conditions ?? []).length) effs = await applyConditions(t, pick.conditions, `${token.name}: ${pick.name}`, { token, item: pick.item });
      const svTxt = sv ? `${ability} ${sv.total ?? "?"}${dc ? ` vs CD ${dc}` : ""}${sv.by === "plazo" ? " (sola)" : ""} → ${success ? "salva" : "falla"}` : "";
      results.push(`${t.name}: ${[svTxt, hasDamage ? (dmg > 0 && immuneTo(t, types) ? "inmune, 0 de daño" : `${dmg} de daño`) : "", effs.length ? effs.join(", ") : ""].filter(Boolean).join(", ")}`);
    }
    await ctx.addEvent({ type: "ai-cast", npc: token.name, spell: pick.label, kind: pick.kind, family: pick.family ?? null, familyWhy: pick.familyWhy ?? null, level: prep.slotLevel, scaling: prep.scaling, paid, ...(pick.usesNote ? { uses: pick.usesNote } : {}), area: areaInfo ?? null,
      dc, dcFrom, ability: pick.kind === "save" ? ability : null, total, types, targets: results, reason, concentration: !!pick.concentration });
    await ctx.say(scene, `<p>${esc(token.name)} usa <b>${esc(pick.name)}</b>${lvTxt}${areaInfo ? ` (área: ${names.length} objetivo${names.length > 1 ? "s" : ""})` : ""}${hasDamage ? `, ${total} de daño${types.length ? ` ${esc([...new Set(types)].join("/"))}` : ""}` : ""}: ${esc(results.join("; "))}.</p>`);
    for (const { t, lost } of hurt) { try { await ctx.onPcHurt?.({ scene, attacker: token, target: t, lost }); } catch (err) { /* nada */ } }
    for (const t of targets) { try { await ctx.checkEndFor?.(t); } catch (err) { /* nada */ } }
    return "lanza";
  }

  /** v1.1.20 (#5): ¿es inmune a todos los tipos de este daño? Solo para el texto: el daño ya lo descuenta dnd5e. */
  function immuneTo(t, types) {
    const di = new Set([...(t.actor?.system?.traits?.di?.value ?? [])]);
    return types.length > 0 && types.every((x) => di.has(x));
  }

  /** v1.1.13: ¿tiene la habilidad una segunda salvación programada por el módulo (actividad de seguimiento o dos fases)? */
  function hasFollowUp(item, a) {
    const acts = list(item?.system?.activities);
    return acts.some((x, i) => x !== a && V114.isFollowUpActivity({ name: x.name ?? "", activationType: x.activation?.type ?? "", siblings: acts.length, isFirst: i === 0, type: x.type }))
      || !!V1113.failurePhases(list(a.effects).map((r) => [...((r?.effect ?? item?.effects?.get?.(r?._id ?? r?.id))?.statuses ?? [])]), textOf(item));
  }

  /** v1.1.2 (punto 12): aplica estados (sin efecto en la actividad) respetando las inmunidades. Devuelve los aplicados. */
  async function applyConditions(t, conditions, why, { token = null, item = null } = {}) {
    const out = [];
    // v1.1.7 (backlog 1.1.7 #20): los estados pueden llegar como Set, texto u objeto. Log del 07/12 (09:45:59): "conditions
    // is not iterable" cortó el turno de los dos súcubos y el combate se colgó.
    conditions = V117.conditionList(conditions);
    const imm = conditionImmunities(t.actor?.system?.traits?.ci ?? {}, list(t.actor?.items).filter((i) => i.type === "feat").map((i) => textOf(i)));
    for (const st of conditions) {
      if (immunityBlocks(imm, { statuses: [st], name: "", sourceName: why })) { out.push(`${st}: inmune`); continue; }
      if (t.actor?.statuses?.has?.(st)) continue;
      try {
        await t.actor.toggleStatusEffect(st, { active: true });
        out.push(st);
        // v1.1.16 (#9): quién lo puso (el efecto estándar de un estado no lo dice) y si acaba al recibir daño.
        const made = st === "charmed" && token ? list(t.actor.effects).filter((e) => [...(e.statuses ?? [])].includes(st) && !e.flags?.[ctx.MOD]?.sourceToken).at(-1) : null;
        if (made) await made.update?.({ [`flags.${ctx.MOD}.sourceToken`]: token.uuid, [`flags.${ctx.MOD}.endsOnDamage`]: charmEndsOnDamage(textOf(item)) });
      } catch (err) { out.push(`${st}: error ${err.message}`); }
    }
    return out;
  }

  /** v1.1.2 (puntos 12 y 21): rasgo de utilidad con salvación y estado en el texto (Encantar). null si no lo es. */
  function textConditionTrait(item) {
    const a = list(item?.system?.activities)[0] ?? null;
    const fam = familyOf(item, a ?? { type: "utility" });
    return fam.family === "save-condition" && fam.params?.dc ? { ...fam.params, family: fam.family, why: fam.why } : { family: fam.family, why: fam.why, unsupported: fam.family !== "save-condition" };
  }
  async function useConditionTrait(scene, token, t, item, info) {
    const combatApi = ctx.combatApi();
    // v1.1.7 (#20): sin CD o sin estados el rasgo no se puede resolver: se registra y el turno sigue con otra acción.
    info = { ...info, conditions: V117.conditionList(info?.conditions) };
    // v1.1.12 (#11): la CD de los datos de la actividad manda sobre la del texto (la traducción la pierde: «CD ,»).
    const sa = list(item?.system?.activities).find((x) => x.type === "save");
    const dcData = sa ? V1113.saveDcOf(sa, { actor: token.actor, item }) : { dc: null, from: "texto" };
    if (dcData.dc) info.dc = dcData.dc;
    // v1.1.13: la característica también sale de los datos (Doppelgänger: el turno se cortaba con «toUpperCase»).
    info.ability = [...(sa?.save?.ability ?? [])][0] ?? info.ability ?? "wis";
    if (!info.conditions.length && sa) info.conditions = statusesOf(sa);
    if (!info.dc || !info.conditions.length) {
      await ctx.addEvent({ type: "ai-use", npc: token.name, trait: item.name, family: "save-condition", target: t.name, skipped: true, why: !info.dc ? "sin CD en los datos ni en el texto" : "sin estados en los datos ni en el texto" });
      return null;
    }
    const sv = ctx.isPC(t) && combatApi?.rollPcSave
      ? await combatApi.rollPcSave(t.actor, t, { ability: info.ability, dc: info.dc, what: item.name, source: token, conditions: info.conditions }).catch((err) => ({ total: null, by: `error: ${err.message}` }))
      : await npcSaveRoll(t.actor, info.ability, info.dc, info.conditions).catch(() => ({ total: null }));
    const success = sv?.total !== null && sv?.total !== undefined && sv.total >= info.dc;
    const effs = success ? [] : await applyConditions(t, info.conditions, `${token.name}: ${item.name}`, { token, item });
    await ctx.addEvent({ type: "ai-use", npc: token.name, trait: item.name, family: "save-condition", why: info.why, target: t.name, ability: info.ability, dc: info.dc, dcFrom: dcData.from, save: sv?.total ?? null, saved: success, applied: effs });
    await ctx.say(scene, `<p>${esc(token.name)} usa <b>${esc(item.name)}</b> sobre ${esc(t.name)}: ${info.ability.toUpperCase()} ${sv?.total ?? "?"} vs CD ${info.dc} → ${success ? "salva" : `falla${effs.length ? ` (${esc(effs.join(", "))})` : ""}`}.</p>`);
    return success ? "salva" : "estado";
  }

  /**
   * v1.1.0 (punto 9): reacciones defensivas del actor (Parada, Escudo…) por la característica: actividad de reacción con
   * un efecto que suma a la CA o una descripción que lo dice. [{ id, name, item, activity, bonus, meleeOnly, cost, spellLevel }].
   */
  function defenseOptions(actor) {
    const out = [];
    for (const item of list(actor?.items)) {
      for (const a of list(item.system?.activities)) {
        if (a.activation?.type !== "reaction") continue;
        const changes = list(a.effects).flatMap((ref) => list((ref?.effect ?? item.effects?.get?.(ref?._id ?? ref?.id))?.changes));
        const bp = item.flags?.babele?.originalPayload ?? {}; // v1.1.14: el original llega como `description` (como en el resto del módulo)
        const text = `${bp.description ?? bp.system?.description?.value ?? ""} ${item.system?.description?.value ?? ""}`;
        if (!defendsSelf(`${text} ${a.activation?.condition ?? ""}`)) continue; // v1.1.18 (#9): «Protection» del Guardián escudo es para quien lleva su amuleto
        // v1.1.12 (#11): la Parada del compendio 2024 trae el bono en la fórmula de la actividad, no en el texto.
        const r = V1112.reactionAcBonus({ activity: a, changes, text, prof: Number(actor?.system?.attributes?.prof) || 2 });
        if (!r) continue;
        const cost = costOf(actor, item, a);
        if (cost?.unavailable) continue;
        out.push({ id: `${item.id}.${a.id}`, name: item.name, item, activity: a, bonus: r.bonus, meleeOnly: r.meleeOnly, cost, spellLevel: item.type === "spell" ? Number(item.system?.level) || 0 : 0 });
      }
    }
    return out;
  }

  /** ¿Tiene el hostil Retirarse como acción adicional (Huida ágil…)? Por el nombre de la actividad o del rasgo. */
  function hasBonusDisengage(actor) {
    return list(actor?.items).some((it) => list(it.system?.activities).some((a) => a.activation?.type === "bonus"
      && /\b(disengage|retirar(?:se)?|destrabarse)\b/i.test(`${a.name ?? ""} ${it.name ?? ""} ${it.system?.description?.value ?? ""}`)));
  }

  return { moduleRecharge, moduleRecharged, castOptions, prepareCast, payCost, beginConcentration, cast, freeSlots, areaOf, rangeOf, costOf, defenseOptions, hasBonusDisengage,
    familyOf, drainOptions, drainHeal, textConditionTrait, useConditionTrait, traitCanUse, // v1.1.2
    castOptionForFeature, originalText, // v1.1.12
    statusesOf }; // v1.1.13
}
