// v1.1.7 (backlog 1.1.7 #22): zonas que dependen del movimiento.
//  - Espíritus guardianes (Spirit Guardians, 2024): emanación de 15 ft que se mueve con el clérigo. Log del 05/12 y del
//    08/12: `zone-unsupported` 4 veces (no hacía nada).
//  - Crecimiento espinoso (Spike Growth, 2024): 2d4 de perforante por cada 5 ft recorridos dentro (feedback de Tito,
//    05/12: solo hacía daño al lanzarlo). La regla estaba en la tabla (rules/zone-rules.js) sin nadie que la aplicara.
// Quién decide: las reglas puras de rules/v117.mjs. Quién aplica: el ejecutor (GM-Auto), desde los hooks de movimiento,
// turno y concentración. Correlación: la zona del clérigo se identifica por el id del efecto de concentración.

import { dungeonSceneOfActor } from "../dungeon/scope.mjs"; // v1.1.10 (#17)
import * as V117 from "../rules/v117.mjs";
import { inDungeon } from "../dungeon/scope.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const SG_RE = /spirit guardians|esp[ií]ritus guardianes/i;

/**
 * ¿Es *Spirit Guardians*? Por identificador; el nombre (y el original de Babele) solo de respaldo.
 * @param {Item|null} item
 * @returns {boolean}
 */
export function isSpiritGuardians(item) {
  if (!item) return false;
  if (String(item.system?.identifier ?? "").toLowerCase() === "spirit-guardians") return true;
  return SG_RE.test(`${item.name ?? ""} ${item.flags?.babele?.originalPayload?.name ?? ""}`);
}

/**
 * @param {object} ctx  MOD, addEvent, say, isPC, isAlive, hpOf, tokensOfActor, markDefeated, checkCombatEnd, combatOfToken,
 *   turnKey, isExecutor, pointInRegion, v114 (zonas de región de la 1.1.4)
 */
export function initV117(ctx) {
  const { MOD } = ctx;
  const auras = new Map(); // concentrationEffectId → aura
  const auraHits = new Set(); // `${auraId}|${turnKey}|${tokenId}`
  const lastPos = new Map(); // tokenId → { x, y } antes de moverse
  const lastCbt = new Map(); // combatId → tokenId del turno anterior
  const castLevels = new Map(); // actorId → { level, at } del último lanzamiento (nota pc-cast)
  const isExec = () => !!ctx.isExecutor();

  const hostile = (t) => t?.actor && !ctx.isPC(t) && t.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && !t.hidden && ctx.isAlive(t);
  const keyOf = (tok) => { const c = ctx.combatOfToken(tok); return c ? ctx.turnKey(c) : `fuera|${Math.floor(Date.now() / 6000)}`; };

  /** Nota de un lanzamiento (desde la nota pc-cast del cliente): el nivel real del espacio. */
  function noteCast({ pc, level, spell }) {
    for (const sc of game.scenes ?? []) for (const t of sc.tokens ?? []) {
      if (t.actor && ctx.isPC(t) && t.actor.name === pc) castLevels.set(t.actor.id, { level: Number(level) || 0, spell, at: Date.now() });
    }
  }

  /* ---------------- Espíritus guardianes ---------------- */

  function startAura(effect, item) {
    const actor = effect.parent;
    const tok = ctx.tokensOfActor(actor)?.find((t) => inDungeon(t.parent)) ?? null;
    if (!tok) return null;
    const cl = castLevels.get(actor.id);
    const slotLevel = cl && Date.now() - cl.at < 15000 ? Math.max(3, cl.level) : Math.max(3, Number(item.system?.level) || 3);
    const spec = V117.spiritGuardiansSpec({ slotLevel, alignment: actor.system?.details?.alignment ?? "", dc: Number(actor.system?.attributes?.spell?.dc) || 13 });
    const aura = { id: effect.id, actorId: actor.id, tokenId: tok.id, sceneId: tok.parent.id, source: actor.name, spell: item.name, ...spec };
    auras.set(effect.id, aura);
    ctx.addEvent({ type: "zone-start", spell: item.name, kind: "aura", pc: actor.name, radiusFt: spec.radiusFt, dice: spec.dice, damageType: spec.type, dc: spec.dc,
      inside: auraTargets(aura).map((t) => t.name), note: "al lanzarlo no se salva (2024): velocidad a la mitad dentro" }).catch(() => {});
    return aura;
  }

  function auraToken(aura) { return game.scenes.get(aura.sceneId)?.tokens?.get(aura.tokenId) ?? null; }
  /**
   * Distancia en pies entre dos huecos de token en la cuadrícula (2024: cada casilla, también en diagonal, son 5 ft).
   * Se calcula aquí, con posiciones explícitas, para poder medir también la posición anterior a un movimiento.
   */
  function gapFt(scene, a, pa, b, pb) {
    const size = Number(scene.grid?.size) || 100, ftPer = Number(scene.grid?.distance) || 5;
    const ra = { c: Math.round(pa.x / size), r: Math.round(pa.y / size), w: Math.max(1, Math.round(Number(a.width) || 1)), h: Math.max(1, Math.round(Number(a.height) || 1)) };
    const rb = { c: Math.round(pb.x / size), r: Math.round(pb.y / size), w: Math.max(1, Math.round(Number(b.width) || 1)), h: Math.max(1, Math.round(Number(b.height) || 1)) };
    const dx = Math.max(0, ra.c - (rb.c + rb.w - 1), rb.c - (ra.c + ra.w - 1));
    const dy = Math.max(0, ra.r - (rb.r + rb.h - 1), rb.r - (ra.r + ra.h - 1));
    return Math.max(dx, dy) * ftPer;
  }
  const posNow = (t) => ({ x: t._source?.x ?? t.x, y: t._source?.y ?? t.y });
  /** ¿El token está en la emanación? `tokPos` / `srcPos`: posiciones a usar (por defecto, las actuales). */
  function inAura(aura, tok, { tokPos = null, srcPos = null } = {}) {
    const src = auraToken(aura);
    if (!src || !tok || tok.id === src.id) return false;
    return gapFt(src.parent, src, srcPos ?? posNow(src), tok, tokPos ?? posNow(tok)) <= aura.radiusFt + 0.01;
  }
  const auraTargets = (aura) => { const sc = game.scenes.get(aura.sceneId); return sc ? sc.tokens.filter((t) => hostile(t) && inAura(aura, t)) : []; };

  async function auraSave(aura, tok, event, wasInside = false) {
    const tk = keyOf(tok);
    const hitKey = `${aura.id}|${tk}|${tok.id}`;
    const dec = V117.zoneTrigger({ event, inside: true, wasInside, turnKey: hitKey, hitKeys: auraHits });
    if (!dec.save) return null;
    auraHits.add(hitKey);
    const res = await tok.actor.rollSavingThrow({ ability: aura.save, target: aura.dc, dgMagic: true }, { configure: false }, { create: true }).catch(() => null);
    const total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
    const ok = total !== null && total >= aura.dc;
    const roll = await new Roll(aura.dice).evaluate();
    const dmg = ok ? Math.floor(roll.total / 2) : roll.total;
    const before = ctx.hpOf(tok).value;
    if (dmg > 0) await tok.actor.applyDamage([{ value: dmg, type: aura.type, properties: new Set(["mgc"]) }]);
    const after = ctx.hpOf(tok).value;
    await ctx.addEvent({ type: event === "turn-end" ? "zone-turn-end" : "zone-enter", spell: aura.spell, pc: aura.source, token: tok.name, why: dec.why, ability: aura.save, total, dc: aura.dc, ok,
      damage: dmg, roll: `${roll.formula} = ${roll.total}`, damageType: aura.type, hp: `${before} → ${after}` });
    await ctx.say(tok.parent, `<p><i>${esc(aura.spell)} de ${esc(aura.source)}: ${esc(tok.name)} (${dec.why}) Sab ${total ?? "?"} vs CD ${aura.dc} → ${ok ? "salva" : "falla"}, ${dmg} de daño ${aura.type === "necrotic" ? "necrótico" : "radiante"}.</i></p>`);
    if (!ctx.isAlive(tok)) { await ctx.markDefeated(tok); const c = ctx.combatOfToken(tok); if (c) await ctx.checkCombatEnd(c, "zona"); }
    return ok;
  }

  /** Velocidad a la mitad: efecto temporal en el hostil que empieza su turno dentro; se quita al terminar su turno. */
  async function auraSlow(aura, tok) {
    if (list(tok.actor?.effects).some((e) => e.flags?.[MOD]?.auraSlow)) return;
    const M = CONST.ACTIVE_EFFECT_MODES?.MULTIPLY ?? 1;
    const changes = ["walk", "fly", "swim", "climb", "burrow"].map((k) => ({ key: `system.attributes.movement.${k}`, mode: M, value: "0.5" }));
    await tok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${aura.spell}: velocidad a la mitad`, img: "icons/svg/angel.svg", changes, duration: {}, flags: { [MOD]: { auraSlow: aura.id } } }], { [MOD]: { v117: "aura-slow" } }).catch(() => {});
    await ctx.addEvent({ type: "zone-slow", spell: aura.spell, token: tok.name, why: "empieza su turno en la emanación" });
  }
  async function clearSlow(tok, auraId = null) {
    const ids = list(tok?.actor?.effects).filter((e) => e.flags?.[MOD]?.auraSlow && (!auraId || e.flags[MOD].auraSlow === auraId)).map((e) => e.id);
    if (ids.length) await tok.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v117: "aura-slow-end" } }).catch(() => {});
  }

  async function endAura(id, why) {
    const aura = auras.get(id);
    if (!aura) return;
    auras.delete(id);
    const sc = game.scenes.get(aura.sceneId);
    for (const t of sc?.tokens ?? []) await clearSlow(t, id);
    await ctx.addEvent({ type: "zone-end", spell: aura.spell, kind: "aura", pc: aura.source, why });
  }

  /* ---------------- Spike Growth (zonas de región de la 1.1.4) ---------------- */

  /** Casillas recorridas dentro de la región entre dos posiciones (muestreo de la recta, sin contar la de salida). */
  function cellsInsideAlong(region, scene, from, to, tok) {
    const size = Number(scene.grid?.size) || 100;
    const w = (Number(tok.width) || 1) * size, h = (Number(tok.height) || 1) * size;
    const a = { x: from.x + w / 2, y: from.y + h / 2 }, b = { x: to.x + w / 2, y: to.y + h / 2 };
    const steps = Math.max(1, Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / size));
    let n = 0;
    for (let i = 1; i <= steps; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps, elevation: tok.elevation ?? 0 };
      if (ctx.pointInRegion(region, p)) n++;
    }
    return n;
  }

  async function spikeGrowthMove(doc, from, to) {
    const zones = ctx.v114?.()?.zones;
    if (!zones) return;
    for (const z of zones.values()) {
      if (z.sceneId !== doc.parent.id || !z.rule?.damagePer5ft) continue;
      const region = doc.parent.regions?.get(z.regionId);
      if (!region) continue;
      const cells = cellsInsideAlong(region, doc.parent, from, to, doc);
      const d = V117.spikeGrowthDamage({ cellsInside: cells, gridFt: Number(doc.parent.grid?.distance) || 5 });
      if (!d.formula) continue;
      const roll = await new Roll(d.formula).evaluate();
      const before = ctx.hpOf(doc).value;
      await doc.actor.applyDamage([{ value: roll.total, type: "piercing", properties: new Set(["mgc"]) }]);
      const after = ctx.hpOf(doc).value;
      await ctx.addEvent({ type: "zone-move-damage", spell: z.spell, pc: z.source, token: doc.name, cells, roll: `${roll.formula} = ${roll.total}`, damageType: "piercing", hp: `${before} → ${after}` });
      await ctx.say(doc.parent, `<p><i>${esc(doc.name)} cruza ${esc(z.spell)} (${cells * (Number(doc.parent.grid?.distance) || 5)} ft): ${roll.total} de daño perforante.</i></p>`);
      if (!ctx.isAlive(doc)) {
        if (ctx.isPC(doc)) continue;
        await ctx.markDefeated(doc); const c = ctx.combatOfToken(doc); if (c) await ctx.checkCombatEnd(c, "zona");
      }
    }
  }

  /* ---------------- hooks del ejecutor ---------------- */

  function executorHooks() {
    // v1.1.10 (#17): `zone-unsupported` solo dentro de una mazmorra (log del 11/12 22:11: Laker fuera de una).
    Hooks.on("createActiveEffect", (effect) => {
      if (!isExec() || !effect.statuses?.has?.("concentrating")) return;
      const actor = effect.parent;
      if (actor?.documentName !== "Actor" || actor.type !== "character") return;
      const m = String(effect.origin ?? "").match(/Item\.([^.]+)/);
      const item = (m ? actor.items.get(m[1]) : null) ?? (effect.flags?.dnd5e?.item?.id ? actor.items.get(effect.flags.dnd5e.item.id) : null);
      if (!isSpiritGuardians(item)) return;
      setTimeout(() => { try { const a = startAura(effect, item); if (!a && dungeonSceneOfActor(actor, game.scenes)) ctx.addEvent({ type: "zone-unsupported", pc: actor.name, spell: item.name, why: "Espíritus guardianes: no se pudo crear la zona" }).catch(() => {}); } catch (err) { ctx.addEvent({ type: "error", where: "aura-start", msg: err.message }).catch(() => {}); } }, 1500);
    });
    Hooks.on("deleteActiveEffect", (effect) => {
      if (!isExec()) return;
      if (auras.has(effect.id)) endAura(effect.id, "termina la concentración").catch(() => {});
    });
    Hooks.on("deleteToken", (doc) => {
      if (!isExec()) return;
      for (const [id, a] of auras) if (a.tokenId === doc.id) endAura(id, "el clérigo sale de la escena").catch(() => {});
    });
    Hooks.on("preUpdateToken", (doc, changes) => {
      if (!isExec() || !("x" in changes || "y" in changes)) return;
      lastPos.set(doc.id, { x: doc._source?.x ?? doc.x, y: doc._source?.y ?? doc.y });
    });
    Hooks.on("updateToken", (doc, changes, options) => {
      if (!isExec() || !("x" in changes || "y" in changes) || options?.[MOD]?.setup || !inDungeon(doc.parent)) return;
      const from = lastPos.get(doc.id);
      lastPos.delete(doc.id);
      const to = { x: changes.x ?? doc._source?.x ?? doc.x, y: changes.y ?? doc._source?.y ?? doc.y };
      const teleport = !!(options?.teleport || options?.[MOD]?.teleport);
      (async () => {
        // Spike Growth: cualquier criatura que se mueve dentro (no al teletransportarse).
        if (from && !teleport && doc.actor && ctx.isAlive(doc)) await spikeGrowthMove(doc, from, to);
        if (!auras.size) return;
        for (const aura of [...auras.values()]) {
          if (aura.sceneId !== doc.parent.id) continue;
          if (doc.id === aura.tokenId) {
            // El clérigo se mueve: los hostiles a los que alcanza ahora la emanación (y antes no) salvan.
            for (const t of doc.parent.tokens) {
              if (!hostile(t) || !inAura(aura, t, { srcPos: to })) continue;
              const wasInside = !!from && inAura(aura, t, { srcPos: from });
              await auraSave(aura, t, "enter", wasInside);
            }
          } else if (hostile(doc) && inAura(aura, doc, { tokPos: to })) {
            const wasInside = !!from && inAura(aura, doc, { tokPos: from });
            await auraSave(aura, doc, "enter", wasInside);
          }
        }
      })().catch((err) => ctx.addEvent({ type: "error", where: "v117-move", msg: err.message }));
    });
    Hooks.on("updateCombat", (combat, changed) => {
      if (!isExec() || !("turn" in (changed ?? {}) || "round" in (changed ?? {})) || !combat?.getFlag?.(MOD, "encounter")) return;
      const prevTokId = lastCbt.get(combat.id) ?? null;
      const curTokId = combat.combatant?.tokenId ?? null;
      lastCbt.set(combat.id, curTokId);
      const scene = combat.scene ?? game.scenes.get(combat._source?.scene);
      if (!scene) return;
      (async () => {
        // Fin del turno de un hostil dentro de la emanación: salvación; y se le quita la velocidad a la mitad.
        const prev = prevTokId ? scene.tokens.get(prevTokId) : null;
        if (prev) {
          for (const aura of auras.values()) if (aura.sceneId === scene.id && hostile(prev) && inAura(aura, prev)) await auraSave(aura, prev, "turn-end");
          await clearSlow(prev);
        }
        // Empieza el turno de un hostil dentro: velocidad a la mitad.
        const cur = curTokId ? scene.tokens.get(curTokId) : null;
        if (cur && hostile(cur)) for (const aura of auras.values()) if (aura.sceneId === scene.id && inAura(aura, cur)) await auraSlow(aura, cur);
      })().catch((err) => ctx.addEvent({ type: "error", where: "v117-turn", msg: err.message }));
    });
    Hooks.on("deleteCombat", (combat) => { lastCbt.delete(combat.id); });
  }

  /** Para la regla de zonas de la 1.1.4: Espíritus guardianes no es una región, no se anota como sin regla. */
  function handlesSpell(item) { return isSpiritGuardians(item); }

  /** Diagnóstico: auras activas. */
  function report() { return [...auras.values()].map((a) => ({ spell: a.spell, pc: a.source, dice: a.dice, type: a.type, dc: a.dc })); }

  /** v1.1.8 (#13): último lanzamiento anotado de un actor (nivel real del espacio). */
  const castLevelOf = (actorId) => castLevels.get(actorId) ?? null;

  return { executorHooks, noteCast, handlesSpell, report, auras, castLevelOf };
}

/**
 * v1.1.7 (backlog 1.1.7 #5): descarta los flujos de Midi (de la IA y de los PJ) que empezaron con un combate de la
 * mazmorra que ya se ha cerrado: sin daño ni efectos fuera de combate, y se anota `midi-late-workflow`.
 * Se registra en todos los navegadores (cada flujo corre en el de quien lo lanza).
 * @param {{ MOD: string, inDungeon: (scene: any) => boolean, note: (data: object) => void }} o
 */
export function registerLateMidiGuard({ MOD, inDungeon, note }) {
  if (!game.modules.get("midi-qol")?.active) return;
  const started = new Map(); // id del flujo → ms
  const ended = new Map(); // sceneId → ms del cierre del último combate de la mazmorra
  const idOf = (wf) => wf?.id ?? wf?.uuid ?? wf?.itemCardUuid ?? null;
  const sceneOf = (wf) => wf?.token?.document?.parent ?? wf?.token?.parent ?? wf?.actor?.getActiveTokens?.()?.[0]?.document?.parent ?? null;
  const inCombatNow = (wf) => {
    const tokId = wf?.token?.document?.id ?? wf?.token?.id ?? null;
    return game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tokId || x.actor?.id === wf?.actor?.id));
  };
  Hooks.on("deleteCombat", (c) => {
    try { if (c.getFlag(MOD, "encounter")) ended.set(c.scene?.id ?? c._source?.scene, Date.now()); } catch (err) { /* nada */ }
  });
  Hooks.on("midi-qol.preItemRoll", (wf) => {
    try {
      const id = idOf(wf);
      if (id) started.set(id, Date.now());
      if (started.size > 200) started.delete(started.keys().next().value);
    } catch (err) { /* nada */ }
    return true;
  });
  const guard = (stage) => (wf) => {
    try {
      const scene = sceneOf(wf);
      if (!scene || !inDungeon(scene)) return true;
      const late = V117.lateWorkflow({ startedAt: started.get(idOf(wf)) ?? null, endedAt: ended.get(scene.id) ?? null, inCombatNow: inCombatNow(wf) });
      if (!late) return true;
      note({ actor: wf.actor?.name ?? null, activity: wf.activity?.name ?? wf.item?.name ?? null, stage, scene: scene.name });
      return false;
    } catch (err) { return true; }
  };
  Hooks.on("midi-qol.preDamageRoll", guard("daño"));
  Hooks.on("midi-qol.preApplyDynamicEffects", guard("efectos"));
}
