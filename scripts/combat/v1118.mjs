// v1.1.18 (claude/backlog-1.1.18.md): lo que necesita Foundry de las reglas de rules/v1118.mjs.
//
//   ataque antes de la iniciativa (#1)   navegador: se guarda al cancelarlo; ejecutor: decide al empezar el combate; navegador: lo lanza
//   pausas de las criaturas (#8)         antes de su turno y entre sus ataques
//   Esquivar y Retirarse (#13)           macros; el estado lo pone y lo quita el ejecutor

import * as V from "../rules/v1118.mjs";
import { bonusDisengage, feetLeft } from "../rules/v1120.mjs";
import { moveLimit } from "../rules/v1121.mjs";
import * as P from "./pure.mjs";
import { setTargets } from "./engine.mjs";
import { inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const HELD_MS = 180000;

/* ---------------- espera que no se frena con la pestaña oculta ---------------- */
let worker = null, seq = 0;
const waiting = new Map();
function startWorker() {
  if (worker !== null) return;
  worker = false;
  try {
    if (typeof Worker !== "function" || typeof Blob !== "function" || !globalThis.URL?.createObjectURL) return;
    const w = new Worker(URL.createObjectURL(new Blob(["onmessage=(e)=>setTimeout(()=>postMessage(e.data.id),e.data.ms)"], { type: "text/javascript" })));
    w.onmessage = (e) => waiting.get(e.data)?.();
    w.onerror = () => { worker = false; };
    worker = w;
  } catch (err) { worker = false; }
}
/** Espera `ms`. Chrome frena los temporizadores de una pestaña oculta; los de un Worker, no. Termina con el primero que llegue. */
export function steadySleep(ms) {
  startWorker();
  return new Promise((resolve) => {
    const id = ++seq, end = () => { clearTimeout(timer); waiting.delete(id); resolve(); };
    const timer = setTimeout(end, ms);
    waiting.set(id, end);
    try { if (worker) worker.postMessage({ id, ms }); } catch (err) { /* queda el temporizador */ }
  });
}

/**
 * @param {object} ctx  MOD, S (ajuste con respaldo), addEvent, say, net, isExecutor, turnKey, combatOfToken, tokensOfActor, isEscondido, v111,
 *   stillMyTurn (combate, clave), extendAiDeadline (id, ms)
 */
export function initV1118(ctx) {
  const { MOD } = ctx;
  const push = (type, payload) => { try { ctx.net?.()?.push?.(type, payload); } catch (err) { /* sin red */ } };

  /* ---------------- 8: pausas ---------------- */
  /** Espera antes del turno de una criatura («turn») o entre sus ataques («attack»). false si el turno dejó de ser suyo. */
  async function creaturePause(combat, key, what) {
    const ms = what === "turn" ? V.pauseMs(ctx.S("npcTurnPauseSec", 5), 15) : V.pauseMs(ctx.S("npcAttackPauseSec", 2), 10);
    for (let left = ms; left > 0; left -= 500) {
      if (!ctx.stillMyTurn(combat, key)) return false;
      // La espera no gasta el plazo del turno: se deja el mismo margen que tendría sin ella.
      ctx.extendAiDeadline(combat.id, left + (Number(ctx.S("aiTurnTimeoutSec", 30)) || 30) * 1000);
      await steadySleep(Math.min(500, left));
    }
    return ctx.stillMyTurn(combat, key);
  }

  /* ---------------- 1: ejecutor ---------------- */
  const held = new Map(); // id del token del PJ → { sceneId, userId, uuid, type, name, targets, hidden, at }
  const unaware = new Map(); // id del token del PJ escondido → id del combate (null hasta que se crea)
  const reminders = new Map(); // id del token del PJ → { userId, name, targets }

  /** El jugador atacó fuera de combate. Llamar antes de crear el combate. */
  function hold(pcTok, { userId = null, uuid = null, type = null, name = "", targets = [] } = {}) {
    const hidden = ctx.isEscondido(pcTok);
    if (uuid && !held.has(pcTok.id)) held.set(pcTok.id, { sceneId: pcTok.parent?.id, userId, uuid, type, name, targets: targets.map((t) => t.uuid), hidden, at: Date.now() });
    if (hidden) unaware.set(pcTok.id, Date.now());
  }
  /** ¿Nadie sabe aún que este PJ escondido ha intentado atacar? Vale hasta que acaba su primer turno. */
  const isUnaware = (tok) => unaware.has(tok?.id) && ctx.isEscondido(tok);

  /** Al empezar el combate (o al sumarse a uno en marcha): se lanza el ataque o se avisa de que no se ha hecho. */
  async function resolveHeld(combat) {
    if (!ctx.isExecutor() || !combat?.started) return;
    for (const c of list(combat.combatants)) {
      const h = held.get(c.tokenId);
      if (!h) continue;
      held.delete(c.tokenId);
      if (Date.now() - h.at > HELD_MS) continue;
      const tok = c.token ?? combat.scene?.tokens?.get?.(c.tokenId), scene = tok?.parent ?? combat.scene;
      const d = V.heldAttack({ hidden: h.hidden, myTurn: combat.combatant?.tokenId === c.tokenId, type: h.type });
      await ctx.addEvent({ type: "held-attack", combat: combat.id, pc: c.name, item: h.name, launched: d.launch, advantage: d.advantage, hidden: h.hidden, turnOf: combat.combatant?.name ?? null });
      if (d.launch) {
        unaware.delete(c.tokenId);
        if (d.advantage) await ctx.v111()?.addMark(tok, tok, { mode: "advantage", on: "attack", by: "any", uses: 1, until: { event: "turnEnd", of: "self", first: "this" } }, "Ataque de apertura", "icons/svg/target.svg");
        push("dg.held-attack", { userIds: [h.userId], activityUuid: h.uuid, targetUuids: h.targets, tokenUuid: tok.uuid });
        continue;
      }
      reminders.set(c.tokenId, h);
      const stealth = d.keepsStealth ? " Sigues en sigilo." : "";
      push("dg.held-denied", { userIds: [h.userId], item: h.name, turnOf: combat.combatant?.name ?? "otro", stealth: d.keepsStealth });
      await ctx.say(scene, `<p><b>${esc(c.name)}</b>: el ataque con ${esc(h.name)} <b>no se ha hecho ni ha gastado nada</b>, porque empieza ${esc(combat.combatant?.name ?? "otro")}.${stealth} Repítelo en tu turno.</p>`);
    }
  }
  function onTurnChange(combat, prior) {
    if (!ctx.isExecutor() || !combat?.getFlag?.(MOD, "encounter")) return;
    const before = prior?.tokenId ?? combat.combatants.get(prior?.combatantId)?.tokenId, now = combat.combatant?.tokenId;
    if (before) unaware.delete(before);
    const r = reminders.get(now);
    if (r) { reminders.delete(now); push("dg.notice", { userIds: [r.userId], level: "info", text: `Es tu turno: ya puedes repetir el ataque con ${r.name}.` }); }
    if (now) endDodge(combat.combatant.token ?? combat.scene?.tokens?.get?.(now)).catch(() => {});
  }
  function forget(combat) { for (const c of list(combat?.combatants)) { unaware.delete(c.tokenId); reminders.delete(c.tokenId); held.delete(c.tokenId); } }

  /* ---------------- 13: Esquivar ---------------- */
  async function endDodge(tok) {
    const ids = list(tok?.actor?.effects).filter((e) => e.flags?.[MOD]?.dodge).map((e) => e.id);
    if (!ids.length) return;
    await tok.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v1118: "dodge" } });
    await ctx.addEvent({ type: "effect-expired", actor: tok.name, effect: "Esquivando", why: "inicio de su turno" });
  }
  async function handleDodge(user, data) {
    const actor = await fromUuid(data.actorUuid ?? "").catch(() => null);
    if (actor?.type !== "character" || !actor.testUserPermission?.(user, "OWNER")) return { ok: false, why: "petición no válida" };
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)), combat = tok ? ctx.combatOfToken(tok) : null;
    if (!combat?.started || combat.combatant?.tokenId !== tok.id) return { ok: false, why: "no es tu turno" };
    if (actor.statuses?.has?.("dodging")) return { ok: false, why: "ya estás esquivando" };
    await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Esquivando", img: "icons/svg/shield.svg", statuses: ["dodging"], origin: actor.uuid, flags: { [MOD]: { dodge: true } } }], { [MOD]: { v1118: "dodge" } });
    await ctx.addEvent({ type: "pc-dodge", pc: tok.name, combat: combat.id });
    await ctx.say(tok.parent, `<p><b>${esc(tok.name)}</b> esquiva hasta el inicio de su siguiente turno.</p>`);
    return { ok: true };
  }
  const leftOf = (actor, eco) => feetLeft({ speedFt: moveLimit({ speed: ctx.speedOf?.(actor) ?? 30, dash: eco.dash, bonusFt: eco.speedBonusFt, bonusDash: eco.bonusDash }), moveFt: eco.moveFt, dash: 0 }) // v1.1.21;
  function disengageText(actor, eco) {
    const left = leftOf(actor, eco);
    return left > 0 ? `${actor.name} se destraba: puedes moverte ${left} ft este turno sin provocar ataques de oportunidad.` : `${actor.name} se destraba, pero no te queda movimiento este turno.`;
  }
  /** Macros del jugador. kind: "dodge" | "disengage" (gastan la acción) | "disengage-bonus" (acción adicional, con un rasgo que lo permita; 1.1.20 #3). */
  async function defend(kind) {
    const bonus = kind === "disengage-bonus", label = kind === "dodge" ? "Esquivar" : "Destrabarse", actor = game.user.character;
    const tok = actor ? ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) : null, combat = tok ? ctx.combatOfToken(tok) : null;
    const cbt = combat?.combatants.find((c) => c.tokenId === tok.id);
    if (!combat?.started || combat.combatant?.id !== cbt?.id) { ui.notifications.warn(`${label}: solo en tu turno, dentro de un combate de la mazmorra.`); return null; }
    const eco = P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(combat), isTurn: true });
    const feat = bonus ? bonusDisengage(list(actor.items).filter((i) => i.type === "feat").map((i) => ({ identifier: i.system?.identifier, name: i.name, originalName: i.flags?.babele?.originalName, rules: i.system?.source?.rules }))) : null;
    if (bonus && !feat) { ui.notifications.warn(`${label}: necesitas un rasgo que lo permita como acción adicional (Acción astuta, Huida ágil…). Usa la macro de la acción.`); return null; }
    if (kind !== "dodge" && eco.disengaged) { ui.notifications.info(`${label}: ya te has destrabado este turno. No has gastado nada más.`); return null; }
    const chk = P.economyCheck(eco, { activation: bonus ? "bonus" : "action", isWeaponAttack: false }, { isTurn: true });
    if (!chk.ok && ctx.S("economyMode", "soft") !== "off") { ui.notifications.warn(`${label}: ${chk.why}.`); return null; }
    if (kind === "dodge") {
      const r = await ctx.net()?.request?.("dg.combat", { op: "dodge", actorUuid: actor.uuid }, 15000).catch((err) => ({ ok: false, why: err.message }));
      if (!r?.ok) { ui.notifications.warn(`${label}: ${r?.why ?? "sin respuesta"}. No se ha gastado la acción.`); return null; }
    }
    await cbt.setFlag(MOD, "economy", { ...(chk.next ?? eco), ...(kind !== "dodge" ? { disengaged: true } : {}) });
    const txt = kind === "dodge" ? `${actor.name} esquiva: desventaja para quien le ataque y ventaja en Destreza hasta tu siguiente turno.` : disengageText(actor, eco);
    ui.notifications.info(txt);
    if (kind !== "dodge") {
      const left = leftOf(actor, eco);
      ctx.net()?.request?.("dg.combat", { op: "pc-note", kind: "disengage", pc: actor.name, by: feat ?? "acción", leftFt: left }, 10000)?.catch?.(() => {});
      ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, flags: { [MOD]: { notice: true } }, content: `<p><i><b>${esc(actor.name)}</b> se destraba${feat ? ` (${esc(feat)})` : ""}: puede moverse ${left} ft sin provocar ataques de oportunidad.</i></p>` })?.catch?.(() => {});
    }
    return txt;
  }

  /* ---------------- 1: navegador del jugador ---------------- */
  const launching = new Set();
  async function launchHeld(msg) {
    if (launching.has(msg.activityUuid)) return;
    launching.add(msg.activityUuid);
    try {
      const activity = await fromUuid(msg.activityUuid), tok = await fromUuid(msg.tokenUuid);
      const targets = await Promise.all(list(msg.targetUuids).map((u) => fromUuid(u).catch(() => null)));
      if (!activity?.use || !tok) throw new Error("no se encuentra el ataque");
      // El aviso puede adelantarse al cambio de turno.
      const mine = () => { const c = ctx.combatOfToken(tok); return !!c?.started && c.combatant?.tokenId === tok.id; };
      for (let i = 0; i < 25 && !mine(); i++) await new Promise((r) => setTimeout(r, 200));
      if (!mine()) throw new Error("ya no es tu turno");
      setTargets(targets.filter(Boolean).map((t) => t.id));
      ui.notifications.info("Has ganado la iniciativa: tu ataque sale ahora, con ventaja.");
      await activity.use();
    } catch (err) {
      ui.notifications.warn(`Tu ataque no ha podido salir solo (${err.message}). Repítelo: no has gastado nada.`);
    } finally { setTimeout(() => launching.delete(msg.activityUuid), 4000); }
  }
  function showDenied(msg) {
    const html = `<p>Tu ataque con <b>${esc(msg.item)}</b> no se ha hecho y <b>no has gastado nada</b>: empieza ${esc(msg.turnOf)}.</p>${msg.stealth ? "<p>Sigues en sigilo.</p>" : ""}<p>Repítelo en tu turno.</p>`;
    foundry.applications.api.DialogV2.prompt({ window: { title: "Tu ataque espera a tu turno" }, content: html, ok: { label: "Entendido" }, rejectClose: false, modal: false })?.catch?.(() => {});
  }
  function clientInit(net) {
    net?.on?.("dg.held-attack", (msg) => launchHeld(msg));
    net?.on?.("dg.held-denied", (msg) => showDenied(msg));
  }
  function executorHooks() {
    Hooks.on("combatTurnChange", (combat, prior) => onTurnChange(combat, prior));
    Hooks.on("deleteCombat", (combat) => { if (ctx.isExecutor()) forget(combat); });
    // 5: los dados de la iniciativa.
    Hooks.on("createChatMessage", (msg) => {
      try {
        if (!ctx.isExecutor() || !(msg.flags?.core?.initiativeRoll ?? msg.getFlag?.("core", "initiativeRoll")) || !inDungeon(game.scenes.get(msg.speaker?.scene))) return;
        const r = list(msg.rolls)[0];
        ctx.addEvent({ type: "initiative-dice", name: msg.speaker?.alias ?? null, formula: r?.formula ?? null, dice: list(r?.dice?.[0]?.results).map((x) => x.result), total: r?.total ?? null })?.catch?.(() => {});
      } catch (err) { /* solo registro */ }
    });
  }
  return { creaturePause, hold, isUnaware, resolveHeld, handleDodge, defend, launchHeld, showDenied, clientInit, executorHooks };
}
