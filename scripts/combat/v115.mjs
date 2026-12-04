// v1.1.5 – resolución en Foundry de los puntos del backlog 1.1.5 que tienen estado o hooks (claude/backlog-1.1.5.md).
// Las reglas puras están en ../rules/v115.mjs (probadas en Node: tests/v115.test.mjs). Aquí: hooks, peticiones y escrituras.
//
//   1  Sigilo: un intento fuera de combate (se recupera al empezar y al terminar un combate); en combate, la acción de
//      Esconderse (economía). El cliente cancela la tirada; el ejecutor guarda la marca y la borra.
//   2  la acción de un ataque que no llega a tirarse se devuelve (y se vuelve a anotar si la tirada llega tarde)
//   3  (en main.mjs: checkStealth, Buscar) Percepción pasiva al ver a un PJ escondido y tirada al moverse él
//   5  Derribado: ventana al empezar el turno del PJ para levantarse (mitad de la velocidad); macro «Mazmorra: levantarse»
//   6  motivo de la ventaja o la desventaja en `pc-attack` (`advWhy`)
// (4, Ataque furtivo, está en combat/v114.mjs: es la misma comprobación de los daños acompañantes.)
//
// Autoridad (regla de trabajo 6): el cliente del jugador decide antes del uso (cancelar la tirada, la ventana de
// levantarse) y escribe en su combatiente y su actor como ya hacía la economía; el ejecutor escribe la marca de Sigilo y
// registra. Correlación de un uso de ataque: activity.uuid (una sola vigilancia por actividad a la vez).
//
// ctx: { MOD, addEvent, isPC, isAlive, isExecutor, combatApi(), canSee(sc, a, b), tokenDistFt(sc, a, b) }

import * as V115 from "../rules/v115.mjs";
import { ownerUserOf } from "./prompt.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const INCAP = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];

export function initV115(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  let netRef = null;
  const note = (kind, data) => { try { netRef?.request?.("dg.combat", { op: "pc-note", kind, ...data }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const warn = (text) => { try { ui.notifications.warn(text); } catch (err) { /* nada */ } };
  const encounterCombats = () => game.combats.filter((c) => c.getFlag(MOD, "encounter"));
  /** ¿En qué combate del módulo está el actor? "none" | "waiting" (esperando iniciativa) | "started". */
  function combatStateOf(actor) {
    for (const c of encounterCombats()) {
      if (!c.combatants.some((x) => x.actor?.id === actor?.id)) continue;
      return c.started ? "started" : "waiting";
    }
    return "none";
  }
  const tokenOf = (actor, scene = canvas?.scene) => (actor?.isToken ? actor.token : null) ?? scene?.tokens?.find?.((t) => t.actor?.id === actor?.id) ?? null;

  /* =================================================================================================================
   *                                                  CLIENTE
   * ================================================================================================================= */

  /* ---------- 1: Sigilo ---------- */
  const localUsed = new Map(); // actorId → { scene, ok: null, at } (hasta que llegue la marca del ejecutor)
  const pendingHide = new Map(); // actorId → { kind, override, at }
  const bypassStealth = new Set(); // actorId: relanzada tras confirmar en la ventana de la economía

  function onPreRollSkill(config) {
    try {
      if (game.user.isGM || String(config?.skill ?? "").toLowerCase() !== "ste") return undefined;
      const actor = config?.subject;
      if (!actor || actor.type !== "character" || !actor.isOwner) return undefined;
      const scene = canvas?.scene;
      if (!scene?.getFlag?.(MOD, "watch") || !tokenOf(actor, scene)) return undefined;
      if (bypassStealth.has(actor.id)) { bypassStealth.delete(actor.id); return undefined; }
      const combat = combatStateOf(actor);
      const flag = actor.getFlag(MOD, "stealthUsed") ?? null;
      const loc = localUsed.get(actor.id);
      const used = flag ?? (loc && Date.now() - loc.at < 60000 ? loc : null);
      const dec = V115.stealthAttemptDecision({ combat, used, sceneId: scene.id, hidden: !!actor.statuses?.has?.("hiding") });
      if (!dec.allow) {
        warn(`Sigilo: ${dec.why}.`);
        note("stealth-denied", { pc: actor.name, code: dec.code, why: dec.why, total: used?.total ?? null });
        return false;
      }
      if (combat === "started") {
        const chk = ctx.combatApi()?.hideCheck?.(actor) ?? { ok: true, none: true };
        if (chk.none) return undefined;
        if (chk.ok) { pendingHide.set(actor.id, { kind: chk.kind, override: null, at: Date.now() }); return undefined; }
        note("economy-denied", { pc: actor.name, item: "Esconderse (Sigilo)", why: chk.why, mode: chk.mode });
        if (chk.mode === "strict") { warn(`Esconderse: ${chk.why}.`); return false; }
        foundry.applications.api.DialogV2.confirm({ window: { title: "Economía de acciones" }, rejectClose: false,
          content: `<p><b>Esconderse</b> (tirada de Sigilo): ${esc(chk.why)}.</p><p>¿Tirar igualmente? Quedará anotado en el chat para el grupo.</p>` })
          .then((yes) => {
            if (!yes) return;
            pendingHide.set(actor.id, { kind: "action", override: chk.why, at: Date.now() });
            bypassStealth.add(actor.id);
            actor.rollSkill?.({ skill: "ste" }).catch?.(() => {});
          }).catch(() => {});
        return false;
      }
      return undefined;
    } catch (err) {
      console.warn(`${MOD} | v1.1.5 Sigilo`, err);
      return undefined;
    }
  }

  function onRollSkill(rolls, data) {
    try {
      if (game.user.isGM || String(data?.skill ?? "").toLowerCase() !== "ste") return;
      const actor = data?.subject;
      if (!actor || actor.type !== "character" || !actor.isOwner) return;
      const scene = canvas?.scene;
      if (!scene?.getFlag?.(MOD, "watch")) return;
      const p = pendingHide.get(actor.id);
      pendingHide.delete(actor.id);
      if (p && Date.now() - p.at < 120000) {
        ctx.combatApi()?.hideCommit?.(actor, p.kind ?? "action", p.override)?.catch?.(() => {});
        if (p.override) ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${esc(actor.name)} intenta esconderse aunque ${esc(p.override)}.</i></p>` });
      }
      if (combatStateOf(actor) === "none") localUsed.set(actor.id, { scene: scene.id, ok: null, total: rolls?.[0]?.total ?? null, at: Date.now() });
    } catch (err) { /* nada */ }
  }

  /* ---------- 2: la acción de un ataque sin tirada se devuelve ---------- */
  const watching = new Map(); // activity.uuid → { combatId, cbtId, previous, committed, at, timer, rolled, reverted, pc, item }

  /**
   * Llamado por la economía (combat/index.mjs, onPostUse) justo después de anotar un uso de ataque.
   * @param {{ activity: object, combat: Combat, cbt: Combatant, previous: object|null, committed: object, item: string|null }} w
   */
  function watchAttackRoll({ activity, combat, cbt, previous, committed, item }) {
    try {
      if (game.user.isGM || !activity?.uuid || !cbt) return;
      const old = watching.get(activity.uuid);
      if (old?.timer) clearTimeout(old.timer);
      const w = { combatId: combat?.id ?? null, cbtId: cbt.id, previous: previous ?? null, committed, at: Date.now(), rolled: false, reverted: false, pc: cbt.name, item };
      w.timer = setTimeout(() => onRollTimeout(activity.uuid).catch(() => {}), V115.ROLL_WAIT_MS);
      watching.set(activity.uuid, w);
    } catch (err) { /* nada */ }
  }

  const cbtOf = (w) => game.combats.get(w.combatId)?.combatants?.get?.(w.cbtId) ?? null;

  async function setEconomy(cbt, value) {
    // setFlag fusiona: se borra primero para no dejar claves del uso devuelto.
    await cbt.unsetFlag(MOD, "economy");
    if (value) await cbt.setFlag(MOD, "economy", value);
  }

  async function onRollTimeout(uuid) {
    const w = watching.get(uuid);
    if (!w) return;
    w.timer = null;
    const cbt = cbtOf(w);
    if (!cbt) { watching.delete(uuid); return; }
    const dec = V115.economyRollDecision({ phase: "timeout", rolled: w.rolled, current: cbt.getFlag(MOD, "economy") ?? null, committed: w.committed });
    if (dec.action === "keep") { watching.delete(uuid); return; }
    if (dec.action === "skip") {
      note("economy-revert", { pc: w.pc, item: w.item, done: false, why: dec.why, waitedMs: Date.now() - w.at });
      watching.delete(uuid);
      return;
    }
    try { await setEconomy(cbt, w.previous); } catch (err) { console.warn(`${MOD} | economía: no se pudo devolver`, err); return; }
    w.reverted = true;
    note("economy-revert", { pc: w.pc, item: w.item, done: true, why: `${dec.why} en ${Math.round(V115.ROLL_WAIT_MS / 1000)} s`, waitedMs: Date.now() - w.at,
      actions: w.previous?.actions ?? 0, attacks: w.previous?.attacks ?? 0 });
    try { ui.notifications.info(`${w.item ?? "El ataque"}: no se llegó a tirar el ataque, así que no se gasta tu acción.`); } catch (err) { /* nada */ }
    // Se sigue vigilando un rato por si la tirada llega tarde (ventana abierta mucho tiempo).
    setTimeout(() => { if (watching.get(uuid) === w) watching.delete(uuid); }, 120000);
  }

  async function onAttackRolled(activity) {
    const uuid = activity?.uuid;
    const w = uuid ? watching.get(uuid) : null;
    if (!w) return;
    w.rolled = true;
    if (w.timer) { clearTimeout(w.timer); w.timer = null; }
    if (!w.reverted) { watching.delete(uuid); return; }
    watching.delete(uuid);
    const cbt = cbtOf(w);
    if (!cbt) return;
    const dec = V115.economyRollDecision({ phase: "late-roll", reverted: true, current: cbt.getFlag(MOD, "economy") ?? null, committed: w.committed, previous: w.previous });
    if (dec.action !== "reapply") { note("economy-reapply", { pc: w.pc, item: w.item, done: false, why: dec.why }); return; }
    try { await setEconomy(cbt, w.committed); } catch (err) { return; }
    note("economy-reapply", { pc: w.pc, item: w.item, done: true, why: dec.why, lateMs: Date.now() - w.at });
  }

  /* ---------- 5: levantarse ---------- */
  const standAsked = new Set(); // turnKey|actorId

  async function onTurnChange(combat, changed) {
    try {
      if (game.user.isGM || !combat?.started || !combat.getFlag(MOD, "encounter")) return;
      if (!("turn" in (changed ?? {})) && !("round" in (changed ?? {}))) return;
      const cbt = combat.combatant;
      const actor = cbt?.actor;
      if (!actor || actor.type !== "character" || !actor.isOwner) return;
      const owner = ownerUserOf(actor, game.users);
      if (owner && owner.id !== game.user.id) return; // un solo cliente pregunta (el del jugador del PJ)
      if (!actor.statuses?.has?.("prone")) return;
      const key = `${combat.id}|${combat.round}|${combat.turn}|${actor.id}`;
      if (standAsked.has(key)) return;
      standAsked.add(key);
      // Espera un momento: la economía del turno nuevo se crea al empezar el turno.
      await new Promise((r) => setTimeout(r, 400));
      const info = ctx.combatApi()?.standInfo?.(actor);
      if (!info) return;
      if (!info.offer) {
        if (info.why !== "está inconsciente" && info.why !== "no está derribado") {
          warn(`Estás Derribado y no puedes levantarte: ${info.why}.`);
          note("stand-denied", { pc: actor.name, why: info.why, source: "inicio del turno" });
        }
        return;
      }
      const choice = await foundry.applications.api.DialogV2.wait({ window: { title: "Derribado" }, rejectClose: false,
        content: `<p><b>${esc(actor.name)}</b> está <b>Derribado</b>: tus ataques tienen desventaja y los cuerpo a cuerpo contra ti, ventaja.</p><p>¿Te levantas? Gasta <b>${info.costFt} ft</b> de movimiento (te quedarán ${info.leftFt} ft).</p>`,
        buttons: [{ action: "stand", label: "Levantarme", default: true }, { action: "stay", label: "Seguir en el suelo" }] }).catch(() => null);
      if (choice === "stand") await ctx.combatApi()?.standUp?.(actor, { source: "inicio del turno" });
      else note("stand-declined", { pc: actor.name, costFt: info.costFt, choice: choice ?? "cerrada" });
    } catch (err) { console.warn(`${MOD} | v1.1.5 levantarse`, err); }
  }

  /** Macro «Mazmorra: levantarse». */
  async function standUpMacro() {
    const actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
    if (!actor) { warn("Selecciona tu token."); return null; }
    if (!actor.statuses?.has?.("prone")) { ui.notifications.info(`${actor.name} no está derribado.`); return null; }
    const r = await ctx.combatApi()?.standUp?.(actor, { source: "macro" });
    if (r && !r.ok) warn(`No puedes levantarte: ${r.why}.`);
    return r;
  }

  function clientInit(net) {
    netRef = net ?? netRef;
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preRollSkillV2", (config) => onPreRollSkill(config));
    Hooks.on("dnd5e.rollSkillV2", (rolls, data) => onRollSkill(rolls, data));
    Hooks.on("dnd5e.rollAttackV2", (rolls, data) => { onAttackRolled(data?.subject).catch?.(() => {}); });
    Hooks.on("updateCombat", (combat, changed) => { onTurnChange(combat, changed).catch?.(() => {}); });
  }

  /* =================================================================================================================
   *                                                  EJECUTOR
   * ================================================================================================================= */

  /** 1: guarda el intento de Sigilo fuera de combate (lo llama onStealthRoll de main.mjs). */
  async function recordStealthAttempt(actor, scene, { total, ok }) {
    if (!isExec() || !actor || combatStateOf(actor) !== "none") return null;
    const v = { scene: scene?.id ?? null, ok: !!ok, total: Number.isFinite(Number(total)) ? Number(total) : null, at: Date.now() };
    await actor.setFlag(MOD, "stealthUsed", v).catch(() => {});
    return v;
  }

  async function resetStealth(actor, why) {
    if (!isExec() || !actor?.getFlag?.(MOD, "stealthUsed")) return;
    await actor.unsetFlag(MOD, "stealthUsed").catch(() => {});
    await ctx.addEvent({ type: "stealth-reset", pc: actor.name, why });
  }

  /** 6: motivos visibles de la ventaja o la desventaja de un ataque de un PJ (para `pc-attack`). */
  function advWhy(attacker, target, data = {}) {
    try {
      const scene = attacker?.parent;
      if (!scene || !target) return null;
      const ranged = String(data.rangeType ?? "").toLowerCase() === "ranged" || /thrown/i.test(String(data.attackMode ?? ""));
      const HOSTILE = CONST.TOKEN_DISPOSITIONS.HOSTILE;
      const near = ranged ? scene.tokens.filter((t) => t.id !== attacker.id && !ctx.isPC(t) && t.disposition === HOSTILE && !t.hidden && ctx.isAlive(t)
        && !INCAP.some((s) => t.actor?.statuses?.has?.(s)) && (ctx.tokenDistFt(scene, attacker, t) ?? 99) <= 5.01).map((t) => t.name) : [];
      const r = V115.advReasons({ ranged, attackerStatuses: [...(attacker.actor?.statuses ?? [])], targetStatuses: [...(target.actor?.statuses ?? [])],
        distFt: ctx.tokenDistFt(scene, attacker, target), hostileWithin5: near, attackerHidden: !!attacker.actor?.statuses?.has?.("hiding"),
        targetUnseen: !ctx.canSee(scene, attacker, target)?.seen, attackerUnseen: !ctx.canSee(scene, target, attacker)?.seen });
      const out = [...r.adv.map((x) => `ventaja: ${x}`), ...r.dis.map((x) => `desventaja: ${x}`)];
      return out.length ? out : [];
    } catch (err) { return null; }
  }

  function executorHooks() {
    // 1: el intento de Sigilo se recupera al empezar un combate y vuelve a estar libre al terminarlo.
    Hooks.on("createCombatant", (cbt) => {
      if (!isExec() || !cbt?.parent?.getFlag?.(MOD, "encounter")) return;
      const a = cbt.actor;
      if (a?.type === "character" && a.hasPlayerOwner) resetStealth(a, "empieza un combate").catch(() => {});
    });
    Hooks.on("deleteCombat", (combat) => {
      if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
      for (const c of combat.combatants) {
        const a = c.actor;
        if (a?.type === "character" && a.hasPlayerOwner) resetStealth(a, "termina el combate").catch(() => {});
      }
    });
  }

  return { clientInit, executorHooks, watchAttackRoll, standUp: standUpMacro, recordStealthAttempt, resetStealth, advWhy, combatStateOf };
}
