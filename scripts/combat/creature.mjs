// v1.1.15, lote 1 – rasgos de criatura que tocan las tiradas y el daño recibido (reglas puras en ../rules/creature-rules.mjs):
//   T1 Resistencia mágica (y la superior) y Evasión.                T2 sol, luz brillante, ensangrentado, aura de autoridad, forma borrosa.
//   T3 ataques con ventaja o daño distinto según la situación.      T4 marcas y penalizadores que deja un impacto o un aliento.
//   P1 absorber un tipo de daño, Fortaleza de no muerto y las cabezas de la Hidra.
//
// Dónde engancha: la ventaja, en conditionMods (IA y jugador: el mismo cálculo); las salvaciones, en dnd5e.preRollSavingThrow, así que
// vale para todas, las pida quien las pida; el daño, en los hooks de Actor#applyDamage, venga del PJ, de un área o del GM.
// Autoridad: las marcas, la Fortaleza y las cabezas las escribe el ejecutor; los hooks de tirada y daño corren en quien tira o aplica.

import { hasEvasion } from "../rules/v1120.mjs"; // v1.1.20
import * as R from "../rules/creature-rules.mjs";
import { inInstance } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const INCAP = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];
const EMPTY = R.creatureTraits([]);

/**
 * @param {object} ctx { MOD, addEvent, say, isPC, isAlive, hpOf, isExecutor(), tokensOfActor(a), tokenDistFt(sc,a,b), inSun(sc,t), inBright(sc,t),
 *   statusSource(t, st), v111(), combatOfToken(t), turnKey(c), markDefeated(t), checkCombatEnd(c, via) }
 */
export function initCreature(ctx) {
  const MOD = ctx.MOD;
  const cache = new WeakMap(); // actor → { key, traits }

  /** Rasgos de un actor. Un PJ no tiene ninguno de estos: son de las fichas de criatura. */
  function traits(actor) {
    if (!actor || actor.type === "character") return EMPTY;
    const items = list(actor.items);
    const key = `${items.length}|${items[0]?.id ?? ""}`;
    const hit = cache.get(actor);
    if (hit?.key === key) return hit.traits;
    const t = R.creatureTraits(items.filter((i) => i.type === "feat").map((i) => ({ identifier: i.system?.identifier, text: R.originalText(i),
      size: list(i.system?.activities).map((a) => Number(a.target?.template?.size)).find((n) => n > 0) })));
    cache.set(actor, { key, traits: t });
    return t;
  }
  const incap = (t) => INCAP.some((s) => t?.actor?.statuses?.has?.(s));
  const bloodied = (t) => { const h = ctx.hpOf(t); return !!h.max && Number(h.value) > 0 && Number(h.value) <= Number(h.max) / 2; };
  const hurt = (t) => { const h = ctx.hpOf(t); return !!h.max && Number(h.value) < Number(h.max); };

  /** Aliado (o él mismo) con aura de autoridad que lo alcanza y no está incapacitado. */
  function auraBy(scene, t) {
    if (!scene || !t?.actor || ctx.isPC(t)) return null;
    for (const o of scene.tokens) {
      if (!o.actor || o.hidden || ctx.isPC(o) || o.disposition !== t.disposition) continue;
      const ft = traits(o.actor).aura;
      if (ft && ctx.isAlive(o) && !incap(o) && (o.id === t.id || ctx.tokenDistFt(scene, o, t) <= ft + 0.01)) return o.name;
    }
    return null;
  }

  /** Penalizador que lleva encima (Aliento debilitador, Cacofonía): el flag de sus efectos. */
  function penaltyOf(actor) {
    const out = {};
    for (const e of list(actor?.effects)) {
      const p = e.disabled ? null : e.flags?.[MOD]?.penalty;
      if (p) Object.assign(out, p, { name: e.name });
    }
    return Object.keys(out).length ? out : null;
  }

  const side = (scene, t, ability = "") => {
    const tr = traits(t.actor);
    return { name: t.name, traits: tr, bloodied: tr.bloodied ? bloodied(t) : false, hurt: hurt(t), incapacitated: incap(t), ability,
      inSun: !!tr.sun && ctx.inSun(scene, t), inBright: tr.brightLight && ctx.inBright(scene, t), auraBy: auraBy(scene, t), penalty: penaltyOf(t.actor) };
  };

  /** T2: ventaja y desventaja por los rasgos de los dos. La llama conditionMods (IA, diálogo del jugador y registro). */
  const attackEdge = (scene, attacker, target, ability = "") => R.traitAttackEdge({ attacker: side(scene, attacker, ability), target: side(scene, target) });

  const facts = (scene, attacker, target, advantage = false) => ({ targetBloodied: bloodied(target), selfBloodied: bloodied(attacker), targetHurt: hurt(target), advantage,
    targetGrappled: !!target.actor?.statuses?.has?.("grappled") && ctx.statusSource(target, "grappled")?.id === attacker.id, round: ctx.combatOfToken(attacker)?.round ?? null });

  /** T3: «with Advantage if…» del propio ataque. Modifica `m`. */
  function activityEdge(m, scene, attacker, target, activity) {
    const key = R.advantageCondition(activity);
    if (!key || !R.conditionMet(key, facts(scene, attacker, target))) return m;
    m.advantage = true;
    m.why.push({ "target-grappled": `${target.name} agarrado por ${attacker.name}`, "target-hurt": `${target.name} no tiene todos sus PG`, "first-round": "primera ronda" }[key] ?? key);
    return m;
  }

  /** T3: la versión del ataque que toca («si tuvo ventaja», «si está ensangrentado»). Devuelve la actividad que se tira. */
  function variantFor(scene, attacker, target, activity, { advantage = false } = {}) {
    const item = activity?.item;
    const acts = list(item?.system?.activities);
    const vs = R.attackVariants(acts, R.originalText(item ?? {}));
    if (!vs.size) return activity;
    const f = facts(scene, attacker, target, advantage);
    return acts.find((a) => vs.has(a.id) && R.conditionMet(vs.get(a.id), f)) ?? acts.find((a) => a.type === "attack" && !vs.has(a.id)) ?? activity;
  }
  /** ¿Es una versión condicionada? (attackOptions solo ofrece la normal: la otra la elige variantFor al tirar.) */
  const isVariant = (activity) => R.attackVariants(list(activity?.item?.system?.activities), R.originalText(activity?.item ?? {})).has(activity?.id);

  /* ---------- T1: salvaciones ---------- */

  /** ¿Es un conjuro o un efecto mágico? (objeto de conjuro o con la propiedad «mágico»). */
  function isMagical(activity) {
    const item = activity?.item;
    return item?.type === "spell" || !!item?.system?.properties?.has?.("mgc");
  }
  /** Resistencia mágica superior: un ataque de conjuro contra ella siempre falla. */
  const spellMisses = (actor, activity) => traits(actor).magicImmunity && activity?.item?.type === "spell";
  // v1.1.20: también la de los PJ (pícaro y monje de nivel 7).
  const evades = (t) => !!t?.actor && !incap(t) && (ctx.isPC(t) ? hasEvasion([...(t.actor.items ?? [])].filter((i) => i.type === "feat").map((i) => ({ identifier: i.system?.identifier, name: i.name, originalName: i.flags?.babele?.originalName }))) : traits(t.actor).evasion);

  function onPreRollSave(config) {
    const actor = config?.subject;
    const t = actor ? ctx.tokensOfActor(actor).find((x) => inInstance(x.parent)) : null;
    if (!t) return;
    const e = R.traitSaveEdge(side(t.parent, t), { ability: config.ability, magic: !!config.dgMagic });
    if (e.advantage) config.advantage = true;
    if (e.disadvantage) config.disadvantage = true;
    // «Automatically succeeds»: la tirada se hace y se ve por qué la supera; sirve para cualquiera que compare el total con la CD.
    if (e.auto && config.rolls?.[0]) (config.rolls[0].parts ??= []).push("100[Resistencia mágica superior]");
  }
  function onPreRollCheck(config) {
    const actor = config?.subject;
    const t = actor ? ctx.tokensOfActor(actor).find((x) => inInstance(x.parent)) : null;
    if (!t) return;
    const s = side(t.parent, t);
    if (s.penalty?.check || (s.penalty?.str && config.ability === "str") || (s.traits.sun && s.inSun)) config.disadvantage = true;
  }

  /* ---------- T4 ---------- */

  /** Marca que deja un impacto de la criatura (Huargo, Ettin, Gigante de fuego, Capitán pirata). */
  async function onNpcHit({ scene, token, targetToken, activity }) {
    const item = activity?.item;
    const rule = R.hitMarkOfText(R.originalText(item ?? {}));
    if (!rule) return null;
    const bearer = rule.bearer === "self" ? token : targetToken;
    if (!ctx.isAlive(bearer)) return null;
    await ctx.v111()?.addMark(bearer, token, rule.mark, item.name, item.img);
    // v1.1.18 (#7): el efecto de la ficha que dice lo mismo («Siguiente ataque: Desventaja») sobra y podía alcanzar a un segundo ataque.
    const twin = list(bearer.actor?.effects).filter((e) => !e.flags?.[MOD]?.edge && !(e.statuses?.size) && String(e.origin ?? "").startsWith(item.uuid ?? "\0") && /ataque|attack/i.test(e.name ?? "") && /ventaja|advantage/i.test(e.name ?? "")).map((e) => e.id);
    if (twin.length) await bearer.actor.deleteEmbeddedDocuments("ActiveEffect", twin, { [MOD]: { v1118: "repetido" } }).catch(() => {});
    await ctx.addEvent({ type: "ai-mark", npc: token.name, target: bearer.name, item: item.name, mode: rule.mark.mode, on: rule.mark.on });
    return rule;
  }

  /** Aliento debilitador: lo que el PJ debilitado resta a una tirada de daño. Devuelve { n, formula, name } o null. */
  async function weakenDamage(actor) {
    const p = penaltyOf(actor);
    if (!p?.damageDie) return null;
    const roll = await new Roll(p.damageDie).evaluate();
    return { n: Math.max(0, Number(roll.total) || 0), formula: p.damageDie, name: p.name };
  }

  /* ---------- P1: daño recibido ---------- */

  const pending = new Map(); // uuid del actor → { types, critical } del daño que se está aplicando
  const saving = new Map(); // uuid del actor → promesa de su Fortaleza

  const tokenIn = (actor) => (actor && actor.type !== "character" ? ctx.tokensOfActor(actor).find((x) => inInstance(x.parent)) ?? null : null);

  /** Absorción: ese tipo de daño cura en vez de dañar (dnd5e trata «healing» como daño negativo, y respeta la mitad por salvar). */
  function onPreCalculate(actor, damages) {
    const ab = actor?.type === "character" ? [] : traits(actor).absorb;
    if (!ab.length || !tokenIn(actor)) return;
    for (const d of damages) if (ab.includes(d.type) && Number(d.value) > 0) { d.dgAbsorbed = d.type; d.type = "healing"; }
  }
  function onCalculate(actor, damages, options) {
    const t = traits(actor);
    if (!t.fortitude && !t.heads && !t.absorb.length) return;
    pending.set(actor.uuid, { types: damages.filter((d) => Number(d.value) > 0).map((d) => d.type), absorbed: damages.filter((d) => d.dgAbsorbed), critical: !!options?.dgCritical });
  }
  function onPreApply(actor, amount, updates) {
    const t = traits(actor), tok = t.fortitude || t.heads || t.absorb.length ? tokenIn(actor) : null;
    if (!tok) return;
    const p = pending.get(actor.uuid) ?? { types: [], absorbed: [], critical: false };
    pending.delete(actor.uuid);
    if (p.absorbed.length) ctx.addEvent({ type: "ai-absorb", npc: tok.name, types: p.absorbed.map((d) => d.dgAbsorbed), heal: p.absorbed.reduce((s, d) => s - (Number(d.value) || 0), 0) });
    const hp = "system.attributes.hp.value";
    if (t.fortitude && amount > 0 && Number(ctx.hpOf(tok).value) > 0 && Number(updates[hp]) <= 0) {
      const c = R.fortitudeCheck({ amount, types: p.types, critical: p.critical });
      if (!c.save) ctx.addEvent({ type: "ai-fortitude", npc: tok.name, damage: amount, saved: false, why: c.why });
      else { updates[hp] = 1; saving.set(actor.uuid, fortitude(tok, c.dc, amount)); } // a 1 PG hasta saber el resultado: nadie lo da por muerto antes
    }
    if (t.heads && amount > 0) heads(tok, { amount, fire: p.types.includes("fire") });
  }
  async function fortitude(tok, dc, damage) {
    const actor = tok.actor;
    await null; // después de que applyDamage escriba los PG
    const res = await actor.rollSavingThrow({ ability: "con", target: dc }, { configure: false }, { create: true }).catch(() => null);
    const total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
    const saved = total !== null && total >= dc;
    await ctx.addEvent({ type: "ai-fortitude", npc: tok.name, damage, dc, total, saved });
    if (saved) await ctx.say(tok.parent, `<p><b>${esc(tok.name)}</b> se niega a caer: queda a 1 PG (Constitución ${total} vs CD ${dc}).</p>`);
    else await actor.update({ "system.attributes.hp.value": 0 });
    return saved;
  }
  /** Espera a la Fortaleza en curso de un actor (antes de mirar cómo quedan sus PG). */
  async function settle(actor) {
    const p = actor && saving.get(actor.uuid);
    if (!p) return;
    await p.catch((err) => ctx.addEvent({ type: "error", where: "fortitude", msg: err.message }));
    if (saving.get(actor.uuid) === p) saving.delete(actor.uuid);
  }

  const headQueue = new Map();
  const START_HEADS = 5;
  const headState = (actor) => ({ heads: START_HEADS, died: 0, fire: false, turn: "", taken: 0, ...(actor.getFlag?.(MOD, "headState") ?? {}) });
  const writeHeads = async (actor, s) => { await actor.setFlag(MOD, "headState", { heads: s.heads, died: s.died, fire: s.fire, turn: s.turn, taken: s.taken }); await actor.setFlag(MOD, "heads", s.heads); };
  /** Cabezas de la Hidra: 25 o más de daño en un turno mata una; sin cabezas, muere. En cola: dos daños seguidos no se pisan. */
  function heads(tok, dmg) {
    const actor = tok.actor, c = ctx.combatOfToken(tok);
    const job = (headQueue.get(actor.uuid) ?? Promise.resolve()).then(async () => {
      const s = R.headsAfterDamage(headState(actor), { ...dmg, turn: c ? ctx.turnKey(c) : "" });
      await writeHeads(actor, s);
      if (!s.lost) return;
      await ctx.addEvent({ type: "ai-heads", npc: tok.name, why: "25 o más de daño en un turno", heads: s.heads });
      await ctx.say(tok.parent, `<p><b>${esc(tok.name)}</b> pierde una cabeza (le quedan ${s.heads}).</p>`);
      if (s.heads <= 0 && ctx.isAlive(tok)) { await actor.update({ "system.attributes.hp.value": 0 }); await ctx.markDefeated(tok); if (c) await ctx.checkCombatEnd(c, "sin cabezas"); }
    }).catch((err) => ctx.addEvent({ type: "error", where: "heads", msg: err.message }));
    headQueue.set(actor.uuid, job);
    return job;
  }
  /** Fin del turno de una criatura: crecen las cabezas de la Hidra. */
  async function onTurnEnd(tok) {
    const actor = tok?.actor;
    if (!actor || ctx.isPC(tok) || !traits(actor).heads || !ctx.isAlive(tok)) return;
    await headQueue.get(actor.uuid);
    const before = headState(actor);
    if (!before.died && !before.fire) return;
    const s = R.headsAtTurnEnd(before);
    await writeHeads(actor, s);
    if (!s.grew) { if (before.died) await ctx.addEvent({ type: "ai-heads", npc: tok.name, why: "el fuego impide que crezcan", heads: s.heads }); return; }
    await actor.applyDamage([{ value: s.heal, type: "healing", properties: new Set() }]);
    await ctx.addEvent({ type: "ai-heads", npc: tok.name, why: "crecen dos por cada una perdida", heads: s.heads, grew: s.grew, heal: s.heal });
    await ctx.say(tok.parent, `<p>A <b>${esc(tok.name)}</b> le crecen ${s.grew} cabezas (tiene ${s.heads}) y recupera ${s.heal} PG.</p>`);
  }

  /** Hooks de tirada y de daño: en todos los navegadores (los dispara quien tira o aplica). */
  function clientInit() {
    const safe = (fn) => (...a) => { try { fn(...a); } catch (err) { console.warn(`${MOD} | rasgos de criatura`, err); } };
    Hooks.on("dnd5e.preRollSavingThrow", safe(onPreRollSave));
    Hooks.on("dnd5e.preRollAbilityCheck", safe(onPreRollCheck));
    Hooks.on("dnd5e.preCalculateDamage", safe(onPreCalculate));
    Hooks.on("dnd5e.calculateDamage", safe(onCalculate));
    Hooks.on("dnd5e.preApplyDamage", safe(onPreApply));
  }

  return { traits, attackEdge, activityEdge, variantFor, isVariant, isMagical, spellMisses, evades, penaltyOf, onNpcHit, weakenDamage, settle, onTurnEnd, clientInit };
}
