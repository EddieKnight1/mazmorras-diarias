// v1.1.3 – resolución en Foundry de los puntos del backlog 1.1.3 que tienen estado o hooks:
//   4  Armadura adamantina (o efecto sin críticos): un crítico contra el portador es un impacto normal. Con Midi (ataques
//      de la IA en el ejecutor y de los PJ en su navegador) en `midi-qol.AttackRollComplete`, antes de tirar el daño;
//      sin Midi, en `dnd5e.preRollDamage` / `postDamageRollConfiguration`. El plan B de la IA lo aplica main.mjs.
//   7a criaturas que se adhieren (Estirge): al impactar quedan adheridas; al empezar su turno drenan con la actividad de
//      daño de inicio de turno y no atacan; se sueltan si el objetivo cae, si alguien las suelta (acción) o al morir.
//      Mientras están adheridas viajan con su objetivo.
// Las reglas puras están en ../rules/v113.mjs (probadas en Node). Aquí: hooks y escrituras.
//
// Autoridad (regla de trabajo 6): el ejecutor escribe los flags de adherido y aplica el drenaje; el jugador pide soltarla
// con `dg.combat` op "detach" (su acción). Correlación: cada adhesión guarda el id del workflow o del ataque del plan B.
//
// ctx: { MOD, addEvent, say, isPC, hpOf, isAlive, isExecutor, tokenDistFt(sc,a,b), onPcDamaged(actor,b,a,raw,crit) }

import { inInstance } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V113 from "../rules/v113.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const docsOf = (set) => (set ? (set.documents ? [...set.documents] : [...set]).map((t) => t?.document ?? t).filter(Boolean) : []);
const textOf = (item) => {
  const bp = item?.flags?.babele?.originalPayload ?? {};
  return `${typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;
};

/**
 * @param {object} ctx ver cabecera
 * @returns {{ critImmunityOf(actor): ({source,item}|null), takeCritCancel(id): boolean, lastCritCancel: string|null,
 *   onAiHit(args): Promise<void>, attachedTurn(args): Promise<string|null>, detach(token, why): Promise<boolean>,
 *   handleRequest(userId, data): Promise<object|null>, executorHooks(): void, clientInit(net): void }}
 */
export function initV113(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  const api = { lastCritCancel: null };

  /* ======================= 4: críticos anulados ======================= */

  /** Inmunidad a críticos de un actor (datos, propiedad/identificador de la armadura equipada o texto). */
  function critImmunityOf(actor) {
    if (!actor) return null;
    try {
      const items = list(actor.items).filter((i) => i.type === "equipment" || i.type === "weapon" || i.type === "consumable" || i.type === "feat")
        .map((i) => ({ name: i.name, type: i.type, equipped: i.type === "feat" ? true : !!i.system?.equipped, armorType: i.system?.type?.value ?? null,
          properties: i.system?.properties ?? [], identifier: i.system?.identifier ?? "", text: i.type === "feat" ? "" : textOf(i) }));
      return V113.critImmunity({ flags: actor.flags ?? {}, items });
    } catch (err) { return null; }
  }

  const critCancels = new Map(); // workflow id → texto
  api.takeCritCancel = (id) => {
    if (!id || !critCancels.has(id)) return false;
    api.lastCritCancel = critCancels.get(id);
    critCancels.delete(id);
    return true;
  };

  let netRef = null;
  function registerCritHooks() {
    // Midi: tras comprobar el impacto y antes del daño (Midi espera a este hook). Vale para la IA (ejecutor) y los PJ.
    Hooks.on("midi-qol.AttackRollComplete", (wf) => {
      try {
        if (!wf?.isCritical) return;
        const hits = docsOf(wf.hitTargets);
        if (!hits.length || !hits.every((t) => inInstance(t.parent, "v113-crit"))) return; // v1.1.6 (#1): solo en la mazmorra
        const imm = hits.map((t) => critImmunityOf(t.actor)).find(Boolean);
        if (!imm || hits.some((t) => !critImmunityOf(t.actor))) return; // con varios objetivos, solo si todos son inmunes
        wf.isCritical = false;
        const label = imm.item ?? "efecto sin críticos";
        if (wf.id) critCancels.set(wf.id, label);
        const ev = { type: "crit-cancelled", attacker: wf.actor?.name ?? null, targets: hits.map((t) => t.name), item: label, source: imm.source, via: "midi", workflow: wf.id ?? null };
        if (isExec()) ctx.addEvent(ev).catch?.(() => {});
        else netRef?.request?.("dg.trace", { step: "crit-cancelled", ...ev }).catch(() => {});
        ui.notifications?.info?.(`${hits.map((t) => t.name).join(", ")}: ${label}. El crítico es un impacto normal.`);
      } catch (err) { console.warn(`${MOD} | v1.1.3 críticos anulados (Midi)`, err); }
    });
  }

  // Sin Midi (o daño tirado aparte): el daño de un PJ contra un objetivo inmune no es crítico aunque se elija.
  const noCritConfigs = new WeakSet();
  function registerCritDamageHooks(net) {
    Hooks.on("dnd5e.preRollDamage", (config) => {
      try {
        const act = config?.subject;
        if (act?.type === "save" || act?.type === "heal") return;
        if ((act?.actor ?? act?.item?.actor)?.type !== "character") return; // la IA ya lo resuelve en el ejecutor
        const targets = [...(game.user?.targets ?? [])].map((t) => t.document ?? t);
        if (targets.length !== 1) return;
        if (!inInstance(targets[0].parent, "v113-crit-damage")) return; // v1.1.6 (#1)
        const imm = critImmunityOf(targets[0].actor);
        if (!imm) return;
        noCritConfigs.add(config);
        if (config.isCritical) {
          config.isCritical = false;
          for (const r of config.rolls ?? []) { r.options ??= {}; r.options.isCritical = false; }
          ui.notifications?.info?.(`${targets[0].name}: ${imm.item ?? "sin críticos"}. El crítico es un impacto normal.`);
          net?.request?.("dg.trace", { step: "crit-cancelled", attacker: act?.actor?.name ?? null, targets: [targets[0].name], item: imm.item, source: imm.source, via: "dnd5e" }).catch(() => {});
        }
      } catch (err) { console.warn(`${MOD} | v1.1.3 críticos anulados (daño)`, err); }
    });
    Hooks.on("dnd5e.postDamageRollConfiguration", (rolls, config) => {
      try {
        if (!noCritConfigs.has(config)) return;
        for (const r of rolls ?? []) if (r.options?.isCritical) { r.options.isCritical = false; r.configureDamage?.({ critical: {} }); }
        config.isCritical = false;
      } catch (err) { /* nada */ }
    });
  }

  /* ======================= 7a: criaturas que se adhieren ======================= */

  const attachRuleOfItem = (item) => item ? V113.attachRuleOf({ name: item.name, text: textOf(item),
    activities: list(item.system?.activities).map((a) => ({ id: a.id, type: a.type, activation: a.activation?.type ?? null, name: a.name })) }) : null;

  /** Tras un impacto de la IA: si el objeto tiene la regla de adherirse, queda adherida a su objetivo. */
  async function onAiHit({ scene, token, targetToken, activity }) {
    if (!isExec() || !token || !targetToken || !activity) return;
    const item = activity.item ?? activity.parent?.parent ?? null;
    const rule = attachRuleOfItem(item);
    if (!rule || (rule.attackId && rule.attackId !== activity.id)) return;
    if (!ctx.isAlive(targetToken)) return;
    await token.setFlag(MOD, "attached", { targetId: targetToken.id, itemId: item.id, drainId: rule.drainId, at: Date.now() });
    await ctx.addEvent({ type: "ai-attach", npc: token.name, target: targetToken.name, item: item.name, drain: rule.drainId, rule: "2024: se adhiere; drena al inicio de su turno" });
    await ctx.say(scene, `<p><i>${esc(token.name)} se adhiere a <b>${esc(targetToken.name)}</b>. Al inicio de cada turno de ${esc(token.name)}, ${esc(targetToken.name)} sufre daño. Soltarla: acción (macro «Mazmorra: soltar criatura adherida»).</i></p>`).catch(() => {});
  }

  /** Suelta una criatura adherida (quita el flag). */
  async function detach(token, why) {
    if (!token?.getFlag?.(MOD, "attached")) return false;
    const a = token.getFlag(MOD, "attached");
    const target = token.parent?.tokens?.get(a.targetId);
    await token.unsetFlag(MOD, "attached").catch(() => {});
    await ctx.addEvent({ type: "ai-detach", npc: token.name, target: target?.name ?? null, why });
    await ctx.say(token.parent, `<p><i>${esc(token.name)} se suelta${target ? ` de ${esc(target.name)}` : ""} (${esc(why)}).</i></p>`).catch(() => {});
    return true;
  }

  /**
   * Inicio del turno de la IA: si está adherida, drena y termina su turno ("drena (adherida)"); si debe soltarse, se suelta
   * y sigue el turno normal (null). Sin adhesión → null.
   */
  async function attachedTurn({ scene, token, tell = null }) {
    if (!isExec()) return null;
    const a = token?.getFlag?.(MOD, "attached");
    if (!a) return null;
    const target = scene.tokens.get(a.targetId) ?? null;
    const d = V113.attachedTurn({ sameScene: !!target, targetAlive: !!target && ctx.isAlive(target), distFt: target ? ctx.tokenDistFt(scene, token, target) : 999 });
    if (d.action === "detach") { await detach(token, d.why); return null; }
    const item = token.actor?.items?.get(a.itemId);
    const act = item?.system?.activities?.get?.(a.drainId) ?? list(item?.system?.activities).find((x) => x.id === a.drainId);
    if (!act) { await detach(token, "sin la actividad de drenaje"); return null; }
    const rolls = await act.rollDamage({}, { configure: false }, { create: true });
    const damages = (rolls ?? []).map((r) => ({ value: Math.max(0, Number(r.total) || 0), type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
    const raw = damages.reduce((s, x) => s + x.value, 0);
    const before = ctx.hpOf(target).value;
    if (damages.length) await target.actor.applyDamage(damages);
    const after = ctx.hpOf(target).value;
    if (ctx.isPC(target)) await ctx.onPcDamaged(target.actor, before, after, raw, false).catch(() => {});
    await ctx.addEvent({ type: "ai-attach-drain", npc: token.name, target: target.name, item: item.name, activity: act.name ?? act.id, raw,
      formulas: (rolls ?? []).map((r) => `${r.formula} = ${r.total}`), hpBefore: before, hpAfter: after });
    const say = tell ?? ((html) => ctx.say(scene, html));
    await say(`<p>${esc(token.name)} (adherida) drena a <b>${esc(target.name)}</b>: ${raw} de daño (${esc(target.name)}: ${after}/${ctx.hpOf(target).max} PG).</p>`).catch(() => {});
    if (!ctx.isAlive(target) || (Number(after) || 0) <= 0) await detach(token, "el objetivo ha caído");
    return "drena (adherida)";
  }

  /** Criaturas adheridas a un token. */
  const attachedTo = (target) => list(target?.parent?.tokens).filter((t) => t.getFlag?.(MOD, "attached")?.targetId === target.id);

  /** Petición del jugador: soltar las criaturas adheridas a su PJ (o a otro a 5 ft). Gasta su acción (lo dice el chat). */
  async function handleRequest(userId, data) {
    if (data?.op !== "detach") return null;
    const pc = await fromUuid(data.tokenUuid).catch(() => null);
    const user = game.users.get(userId);
    if (!pc?.actor || !user || !pc.actor.testUserPermission?.(user, "OWNER")) return { ok: false, why: "sin permiso" };
    const scene = pc.parent;
    const near = list(scene?.tokens).filter((t) => t.id === pc.id || (ctx.isPC(t) && ctx.tokenDistFt(scene, pc, t) <= 5));
    const freed = [];
    for (const t of near) for (const c of attachedTo(t)) if (await detach(c, `${pc.name} la suelta (acción)`)) freed.push(c.name);
    await ctx.addEvent({ type: "pc-detach", pc: pc.name, user: user.name, freed });
    if (!freed.length) await ctx.say(scene, `<p><i>${esc(pc.name)}: no hay ninguna criatura adherida a 5 ft.</i></p>`).catch(() => {});
    return { ok: true, freed };
  }

  function executorHooks() {
    // Mientras está adherida, viaja con su objetivo (las Diminutas comparten casilla).
    Hooks.on("updateToken", (doc, changes, options) => {
      try {
        if (!isExec() || !("x" in changes || "y" in changes) || options?.[MOD]?.attach) return;
        for (const c of attachedTo(doc)) c.update({ x: doc.x, y: doc.y }, { animate: false, [MOD]: { attach: true, setup: true } }).catch(() => {});
      } catch (err) { /* nada */ }
    });
    registerCritHooks(); // en todos los clientes: el workflow de Midi corre donde se usa la actividad
  }

  function clientInit(net) {
    netRef = net;
    registerCritDamageHooks(net);
  }

  return Object.assign(api, { critImmunityOf, onAiHit, attachedTurn, detach, handleRequest, executorHooks, clientInit, attachRuleOfItem });
}
