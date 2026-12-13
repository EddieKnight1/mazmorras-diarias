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

import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V115 from "../rules/v115.mjs";
import * as V116 from "../rules/v116.mjs"; // v1.1.6
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#8)
import { ownerUserOf } from "./prompt.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const toList = (x) => (Array.isArray(x) ? x : x && typeof x[Symbol.iterator] === "function" ? [...x] : []); // v1.1.6
const INCAP = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];

export function initV115(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  let netRef = null;
  const note = (kind, data) => { try { netRef?.request?.("dg.combat", { ...(data ?? {}), op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } }; // v1.1.6 (#3): el tipo, después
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
      if (!inDungeon(scene) || !tokenOf(actor, scene)) return undefined;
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
      if (!inDungeon(scene)) return;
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
  // v1.1.6 (#15): tiradas de ataque recientes por actividad y por objeto. Con Midi la tirada llega ANTES de postUseActivity
  // (log del 04/12, 16:55:02): el vigilante no la veía y devolvía la acción del último ataque del turno (ataques de más).
  const recentRolls = new Map(); // clave (uuid de la actividad u objeto) → [ms]
  const keysOf = (activity) => [activity?.uuid, activity?.item?.uuid ?? activity?.parent?.parent?.uuid ?? null].filter(Boolean);
  function noteRoll(activity) {
    const now = Date.now();
    for (const k of keysOf(activity)) {
      const list = (recentRolls.get(k) ?? []).filter((t) => now - t < 120000);
      list.push(now);
      recentRolls.set(k, list);
    }
  }
  const rollsOf = (activity) => keysOf(activity).flatMap((k) => recentRolls.get(k) ?? []);

  /**
   * Llamado por la economía (combat/index.mjs, onPostUse) justo después de anotar un uso de ataque.
   * @param {{ activity: object, combat: Combat, cbt: Combatant, previous: object|null, committed: object, item: string|null }} w
   */
  function watchAttackRoll({ activity, combat, cbt, previous, committed, item, startedAt = null }) {
    try {
      if (game.user.isGM || !activity?.uuid || !cbt) return;
      const old = watching.get(activity.uuid);
      if (old?.timer) clearTimeout(old.timer);
      // v1.1.6 (#15): la tirada ya llegó entre preUseActivity y este momento (Midi): no hay nada que vigilar.
      const since = Number(startedAt) || Date.now();
      if (V116.rolledSinceUse({ startedAt: since, rolls: rollsOf(activity) })) { watching.delete(activity.uuid); return; }
      const w = { combatId: combat?.id ?? null, cbtId: cbt.id, previous: previous ?? null, committed, at: Date.now(), since, activity, rolled: false, reverted: false, pc: cbt.name, item };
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

  /** v1.1.11 (#14): ¿hay abierta una ventana de tirada de esta actividad en este navegador? */
  function rollDialogOpen(uuid) {
    try {
      for (const app of globalThis.foundry?.applications?.instances?.values?.() ?? []) {
        if (app?.config?.subject?.uuid === uuid && app.rendered !== false && /RollConfigurationDialog/.test(app.constructor?.name ?? "")) return true;
      }
    } catch (err) { /* sin interfaz */ }
    return false;
  }

  async function onRollTimeout(uuid) {
    const w = watching.get(uuid);
    if (!w) return;
    w.timer = null;
    // v1.1.11 (#14, log del 12/12 13:14: Yago tardó 13 s en la ventana de munición y se le devolvió la acción a los 10 s):
    // con la ventana de tirada abierta se espera (de 5 en 5 s, hasta 2 min).
    if (rollDialogOpen(uuid) && Date.now() - w.at < 120000) { w.timer = setTimeout(() => onRollTimeout(uuid).catch(() => {}), 5000); w.waitedDialog = true; return; }
    const cbt = cbtOf(w);
    if (!cbt) { watching.delete(uuid); return; }
    if (!w.rolled && V116.rolledSinceUse({ startedAt: w.since, rolls: rollsOf(w.activity) })) w.rolled = true; // v1.1.6 (#15)
    const current = cbt.getFlag(MOD, "economy") ?? null;
    const dec = V115.economyRollDecision({ phase: "timeout", rolled: w.rolled, current, committed: w.committed });
    if (dec.action === "keep") { watching.delete(uuid); return; }
    // v1.1.10 (#8, log del 12/12 23:14: Laker perdió espacio y acción de un Guiding Bolt sin tirada porque se movió): si lo
    // único que cambió desde el cobro es el movimiento, se devuelve el uso conservando el movimiento hecho.
    let target = w.previous;
    let why = dec.why;
    if (dec.action === "skip") {
      const keep = V1110.refundKeepingMove({ previous: w.previous, committed: w.committed, current });
      if (!keep.ok) {
        note("economy-revert", { pc: w.pc, item: w.item, done: false, why: dec.why, waitedMs: Date.now() - w.at });
        watching.delete(uuid);
        return;
      }
      target = keep.value;
      why = "sin tirada de ataque (se conserva el movimiento)";
    }
    try { await setEconomy(cbt, target); } catch (err) { console.warn(`${MOD} | economía: no se pudo devolver`, err); return; }
    w.reverted = true;
    w.revertedTo = target;
    const slot = await refundSlot(w).catch(() => null);
    note("economy-revert", { pc: w.pc, item: w.item, done: true, why: `${why} en ${Math.round(V115.ROLL_WAIT_MS / 1000)} s`, waitedMs: Date.now() - w.at,
      actions: target?.actions ?? 0, attacks: target?.attacks ?? 0, ...(slot ? { slotRefunded: slot } : {}) });
    try { ui.notifications.info(`${w.item ?? "El ataque"}: no se llegó a tirar el ataque, así que no se gasta tu acción${slot ? " ni el espacio de conjuro" : ""}.`); } catch (err) { /* nada */ }
    // Se sigue vigilando un rato por si la tirada llega tarde (ventana abierta mucho tiempo).
    setTimeout(() => { if (watching.get(uuid) === w) watching.delete(uuid); }, 120000);
  }

  /**
   * v1.1.9 (#5): devolver la acción YA (no a los 10 s) cuando el módulo sabe que el ataque no se hizo (relanzamiento
   * desde la ventana de cobertura que no se completa). Log del 10/12 10:22:18–29: Darian perdió el ataque de Action Surge
   * porque el segundo intento llegó antes de la devolución.
   * @param {string} uuid  actividad
   * @param {string} why   motivo para el registro
   * @returns {Promise<boolean>} true si se devolvió
   */
  async function revertNow(uuid, why) {
    const w = watching.get(uuid);
    if (!w || w.reverted) return false;
    if (w.timer) { clearTimeout(w.timer); w.timer = null; }
    const cbt = cbtOf(w);
    if (!cbt) { watching.delete(uuid); return false; }
    if (!w.rolled && V116.rolledSinceUse({ startedAt: w.since, rolls: rollsOf(w.activity) })) w.rolled = true;
    const dec = V115.economyRollDecision({ phase: "timeout", rolled: w.rolled, current: cbt.getFlag(MOD, "economy") ?? null, committed: w.committed });
    if (dec.action !== "revert") { watching.delete(uuid); return false; }
    try { await setEconomy(cbt, w.previous); } catch (err) { console.warn(`${MOD} | economía: no se pudo devolver`, err); return false; }
    w.reverted = true;
    note("economy-revert", { pc: w.pc, item: w.item, done: true, why, waitedMs: Date.now() - w.at, actions: w.previous?.actions ?? 0, attacks: w.previous?.attacks ?? 0 });
    setTimeout(() => { if (watching.get(uuid) === w) watching.delete(uuid); }, 120000);
    return true;
  }

  /* v1.1.10 (#8): espacio de conjuro de un ataque de conjuro sin tirada. El lanzamiento lo anota combat/v114.mjs
     (`${MOD}.pcCastSlot`: actividad, espacio y hora); se devuelve con la acción y se vuelve a gastar si la tirada llega. */
  const castSlots = new Map(); // activity.uuid → { actorId, slot, at }
  Hooks.on(`${MOD}.pcCastSlot`, (d) => { try { if (d?.activity?.uuid && d.slot) castSlots.set(d.activity.uuid, { actorId: d.actorId, slot: d.slot, at: d.at ?? Date.now() }); } catch (err) { /* nada */ } });
  async function refundSlot(w) {
    const c = castSlots.get(w.activity?.uuid);
    castSlots.delete(w.activity?.uuid);
    const actor = w.activity?.actor ?? game.actors.get(c?.actorId);
    const plan = V1110.slotRefundPlan({ slot: c?.slot ?? null, castAt: c?.at ?? null, useAt: w.since, value: Number(actor?.system?.spells?.[c?.slot]?.value), max: Number(actor?.system?.spells?.[c?.slot]?.max) });
    if (!plan.ok || !actor?.isOwner) return null;
    await actor.update({ [`system.spells.${c.slot}.value`]: plan.value }, { [MOD]: { v1110: "slot-refund" } });
    w.slotRefunded = { slot: c.slot, actorId: actor.id };
    return c.slot;
  }
  async function respendSlot(w) {
    const r = w.slotRefunded;
    w.slotRefunded = null;
    const actor = game.actors.get(r?.actorId);
    const v = Number(actor?.system?.spells?.[r?.slot]?.value);
    if (!actor?.isOwner || !(v > 0)) return;
    await actor.update({ [`system.spells.${r.slot}.value`]: v - 1 }, { [MOD]: { v1110: "slot-respend" } });
    note("economy-reapply", { pc: w.pc, item: w.item, done: true, why: "la tirada llegó tarde: el espacio se vuelve a gastar", slot: r.slot });
  }

  async function onAttackRolled(activity) {
    noteRoll(activity); // v1.1.6 (#15)
    const uuid = activity?.uuid;
    const w = uuid ? watching.get(uuid) : null;
    if (!w) return;
    w.rolled = true;
    if (w.timer) { clearTimeout(w.timer); w.timer = null; }
    if (!w.reverted) { watching.delete(uuid); return; }
    watching.delete(uuid);
    const cbt = cbtOf(w);
    if (!cbt) return;
    const dec = V115.economyRollDecision({ phase: "late-roll", reverted: true, current: cbt.getFlag(MOD, "economy") ?? null, committed: w.committed, previous: w.revertedTo ?? w.previous });
    if (w.slotRefunded) await respendSlot(w).catch(() => {}); // v1.1.10 (#8): la tirada llegó: el espacio sí se gastó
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

  /* ---------- v1.1.6 (#18): ventana de tirada (ventaja / normal / desventaja) ---------- */
  const modesOf = (activity) => toList(activity?.attackModes).map((m) => String(m?.value ?? m ?? "")).filter(Boolean);
  /** Al empezar su turno, el modo guardado de cada arma vuelve al normal (tras un ataque con la mano torpe o arrojado, dnd5e
   *  recordaba ese modo y la primera tirada del turno abría la ventana: usuario, 04/12, dagas «siempre al iniciarse el turno»). */
  async function resetAttackModes(combat, changed) {
    try {
      if (game.user.isGM || !combat?.started || !combat.getFlag(MOD, "encounter")) return;
      if (!("turn" in (changed ?? {})) && !("round" in (changed ?? {}))) return;
      const actor = combat.combatant?.actor;
      if (!actor || actor.type !== "character" || !actor.isOwner || !inDungeon(canvas?.scene)) return;
      const owner = ownerUserOf(actor, game.users);
      if (owner && owner.id !== game.user.id) return;
      const fixed = [];
      for (const item of actor.items ?? []) {
        if (item.type !== "weapon") continue;
        const last = item.flags?.dnd5e?.last ?? {};
        const upd = {};
        for (const [actId, cfg] of Object.entries(last)) {
          const mode = cfg?.attackMode;
          if (!mode || !/offhand|thrown/i.test(String(mode))) continue;
          const act = item.system?.activities?.get?.(actId);
          const normal = V116.normalAttackMode(modesOf(act));
          if (!normal || normal === mode) continue;
          upd[`flags.dnd5e.last.${actId}.attackMode`] = normal;
          fixed.push(`${item.name}: ${mode} → ${normal}`);
        }
        if (Object.keys(upd).length) await item.update(upd, { [MOD]: { v116: "attack-mode-reset" } }).catch(() => {});
      }
      if (fixed.length) note("attack-mode-reset", { pc: actor.name, changes: fixed });
    } catch (err) { console.warn(`${MOD} | v1.1.6 modo de ataque`, err); }
  }
  /** Anota cada vez que se abre la ventana de configuración de una tirada de un PJ en la mazmorra, con el arma y el motivo. */
  function onRollDialog(app) {
    try {
      if (game.user.isGM || !inDungeon(canvas?.scene)) return;
      const cfg = app?.config ?? {};
      const activity = cfg.subject?.documentName === "Activity" || cfg.subject?.item ? cfg.subject : null;
      const item = activity?.item ?? null;
      const actor = activity?.actor ?? item?.actor ?? (cfg.subject?.documentName === "Actor" ? cfg.subject : null);
      if (!actor || actor.type !== "character" || !actor.isOwner) return;
      const modes = modesOf(activity);
      const stored = activity ? item?.flags?.dnd5e?.last?.[activity.id] ?? null : null;
      const opt = app?.options ?? {};
      const rolls = toList(cfg.rolls);
      const reasons = [];
      const midi = !!game.modules.get("midi-qol")?.active;
      if (!midi) reasons.push("Midi-QOL no está activo");
      if (modes.length > 1) reasons.push(`el arma tiene ${modes.length} modos (${modes.join(", ")})`);
      if (stored?.attackMode && /offhand|thrown/i.test(String(stored.attackMode))) reasons.push(`modo guardado: ${stored.attackMode}`);
      if (toList(opt.ammunitionOptions ?? cfg.ammunitionOptions).length > 1) reasons.push("elegir munición");
      if (toList(opt.masteryOptions ?? cfg.masteryOptions).length > 1) reasons.push("elegir maestría");
      const adv = rolls.map((r) => r?.options?.advantage ? "ventaja" : r?.options?.disadvantage ? "desventaja" : "normal");
      const combat = encounterCombats().find((c) => c.combatants.some((x) => x.actor?.id === actor.id));
      const myTurn = !!combat?.started && combat.combatant?.actor?.id === actor.id;
      note("roll-dialog", { pc: actor.name, dialog: app?.constructor?.name ?? "?", weapon: item?.name ?? null, activity: activity?.name ?? activity?.type ?? null,
        storedMode: stored?.attackMode ?? null, requestedMode: cfg.attackMode ?? null, modes, rollMode: adv, reasons: reasons.length ? reasons : ["sin motivo conocido"],
        myTurn, round: combat?.round ?? null, turnStartMs: myTurn ? Date.now() - (turnStartedAt.get(actor.id) ?? Date.now()) : null });
    } catch (err) { /* nada */ }
  }
  const turnStartedAt = new Map();

  function clientInit(net) {
    netRef = net ?? netRef;
    if (game.user.isGM) return;
    Hooks.on("updateCombat", (combat, changed) => {
      try { const a = combat?.combatant?.actor; if (a && ("turn" in (changed ?? {}) || "round" in (changed ?? {}))) turnStartedAt.set(a.id, Date.now()); } catch (err) { /* nada */ }
      resetAttackModes(combat, changed).catch?.(() => {});
    });
    // dnd5e 6: AttackRollConfigurationDialog y las demás heredan de D20RollConfigurationDialog (AppV2 llama al hook de cada clase).
    Hooks.on("renderD20RollConfigurationDialog", (app) => onRollDialog(app));
    Hooks.on("dnd5e.preRollSkillV2", (config) => onPreRollSkill(config));
    Hooks.on("dnd5e.rollSkillV2", (rolls, data) => onRollSkill(rolls, data));
    Hooks.on("dnd5e.rollAttackV2", (rolls, data) => { onAttackRolled(data?.subject).catch?.(() => {}); });
    // v1.1.6 (#15): con Midi, la tirada también se anota desde su flujo (por si dnd5e no avisa o lo hace con otra copia).
    Hooks.on("midi-qol.AttackRollComplete", (wf) => { try { if (wf?.activity) onAttackRolled(wf.activity).catch?.(() => {}); } catch (err) { /* nada */ } });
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

  return { clientInit, executorHooks, watchAttackRoll, revertNow, standUp: standUpMacro, recordStealthAttempt, resetStealth, advWhy, combatStateOf };
}
