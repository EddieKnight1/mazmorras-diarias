// v1.1.20 (claude/backlog-1.1.20.md): lo que necesita Foundry de las reglas de rules/v1120.mjs.
//
//   cuenta atrás del turno (#4)              ejecutor: manda lo que queda al empezar el turno; navegador: la pinta y la quita solo
//   conjuros con usos propios (#6)           navegador del jugador: gastan el uso o un espacio; si no hay nada, no se lanzan
//   Puntería firme lejos del objetivo (#9)   navegador del jugador: avisa antes de gastarla
//   sin ataques de oportunidad (1.1.19 #23)  ejecutor: pone el efecto si la ficha del conjuro no lo trae
//   total de un truco de hoja (1.1.19 #14)   ejecutor: una línea con el arma y el truco
//   chat de las mazmorras                    marca las tiradas y borra las antiguas; lo que escribe la gente no se toca
//   caídas de GM-Auto (#11)                  hora del último latido, guardada en su navegador

import * as V from "../rules/v1120.mjs";
import * as V1117 from "../rules/v1117.mjs";
import * as V1119 from "../rules/v1119.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const itemOf = (a) => a?.item ?? a?.parent?.parent ?? null;

/** Última ventaja perdida contra cada objetivo (navegador del jugador): token → { text, at }. La lee el Ataque furtivo (combat/v114.mjs). */
export const lostEdges = new Map();
/** Texto que explica por qué el último ataque contra ese objetivo no tuvo ventaja, o "". */
export function lostEdgeText(tokenId, now = Date.now()) {
  const e = lostEdges.get(tokenId);
  return e && now - e.at < 180000 ? e.text : "";
}

/**
 * @param {object} ctx  MOD, S, addEvent, say, net, isPC, isAlive, isExecutor, turnKey, combatOfToken, tokensOfActor, tokenDistFt,
 *   describe(item) → { identifier, name, originalName, text }, clocksFor(userId) → avisos de turno de ese jugador, ownersOf(combat, tokenId)
 */
export function initV1120(ctx) {
  const { MOD } = ctx;
  const note = (kind, data) => { try { ctx.net?.()?.request?.("dg.combat", { ...data, op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const targetsNow = () => [...(game.user?.targets ?? [])].map((t) => t.document ?? t);
  function mine(activity) {
    if (game.user.isGM || !activity) return null;
    const item = itemOf(activity), actor = activity.actor ?? item?.actor;
    if (!item || actor?.type !== "character" || !actor.isOwner || !dungeonSceneOfActor(actor, game.scenes)) return null;
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;
    return tok ? { actor, item, tok } : null;
  }

  /* ---------------- 4: cuenta atrás ---------------- */

  /** Ejecutor: datos del aviso para el navegador. Tiempo que queda, no la hora: los relojes pueden no coincidir. */
  const clockMsg = (combat, p, warnMs, now = Date.now()) => ({ combatId: combat.id, key: p.key, name: p.name, leftMs: Math.max(0, p.deadline - now), warnMs });
  function sendClock(combat, p, warnMs) {
    const ids = ctx.ownersOf(combat, p.tokenId).map((u) => u.id);
    if (!ids.length || !(warnMs > 0) || !Number.isFinite(p.deadline)) return false;
    ctx.net?.()?.push?.("dg.turn-clock", { userIds: ids, clock: clockMsg(combat, p, warnMs) });
    return true;
  }

  let clock = null, timer = null, box = null;
  function stopClock() { clock = null; clearInterval(timer); timer = null; try { box?.remove?.(); } catch (err) { /* nada */ } box = null; }
  function paint(v) {
    if (!v.visible) { try { box?.remove?.(); } catch (err) { /* nada */ } box = null; return; }
    if (!box) {
      box = document.createElement("div");
      box.id = "dg-turn-clock";
      document.body.appendChild(box);
    }
    box.className = `dg-turn-clock${v.urgent ? " dg-urgent" : ""}`;
    box.innerHTML = `<b>${v.left} s</b> <span>${v.urgent ? "¡Tu turno acaba!" : "para acabar tu turno"}</span>`;
  }
  /** Un paso de la cuenta. Devuelve lo que se ve, o null si se ha quitado. */
  function tickClock(now = Date.now()) {
    if (!clock) return null;
    const c = game.combats?.get?.(clock.combatId), same = !!c?.started && ctx.turnKey(c) === clock.key;
    if (same) clock.seen = true;
    // El aviso puede adelantarse al cambio de turno; después de verlo, cualquier cambio lo quita.
    if (!same && (clock.seen || !c || now - clock.at > 10000)) { stopClock(); return null; }
    const left = clock.end - now;
    if (left <= 0) { stopClock(); return null; }
    const v = same ? V.clockView({ leftMs: left, warnMs: clock.warnMs }) : { visible: false };
    paint(v);
    if (v.visible && !clock.noted) { clock.noted = true; note("turn-clock", { pc: clock.name, leftSec: v.left, hidden: document.visibilityState === "hidden" }); }
    return v;
  }
  function startClock(c, now = Date.now()) {
    stopClock();
    if (!c?.combatId || !(Number(c.leftMs) > 0)) return;
    clock = { ...c, end: now + Number(c.leftMs), at: now, seen: false, noted: false };
    if (!globalThis.__MAZMORRA_TEST__) timer = setInterval(() => { try { tickClock(); } catch (err) { stopClock(); } }, 500);
    tickClock(now);
  }

  /* ---------------- 6: conjuros con usos propios ---------------- */

  const paying = new Map(); // uuid de la actividad → { pay, key, idx, at }
  /** Índices de los gastos propios de la actividad y sus usos, o null si el conjuro no tiene usos propios. */
  function ownUses(activity, m) {
    if (m.item.type !== "spell" || !(Number(m.item.system?.level) > 0)) return null;
    const idx = [];
    let uses = null, cost = 1;
    list(activity?.consumption?.targets).forEach((t, i) => {
      const u = t?.type === "itemUses" && !t.target ? m.item.system?.uses : t?.type === "activityUses" ? activity.uses : null;
      if (!(Number(u?.max) > 0)) return;
      idx.push(i);
      uses = u;
      cost = Number(t.value) || 1;
    });
    return idx.length ? { idx, uses, cost } : null;
  }
  function slotsOf(actor) {
    return Object.entries(actor.system?.spells ?? {}).filter(([k]) => /^spell\d$|^pact$/.test(k))
      .map(([key, s]) => ({ key, level: Number(s?.level) || Number(key.slice(5)) || 0, value: Number(s?.value) || 0 }));
  }
  /** ¿Deja la ficha pagarlo con un espacio? (la misma condición que la regla de la 1.1.12 #2, en combat/v1111.mjs) */
  const canSlot = (activity, item) => !!activity.consumption?.spellSlot && ["spell", "prepared", "always", "pact"].includes(item.system?.method ?? item.system?.preparation?.mode ?? "spell");
  const paymentOf = (activity, m, own) => V.spellPayment({ usesMax: own.uses.max, usesSpent: own.uses.spent, cost: own.cost, level: m.item.system.level, canSlot: canSlot(activity, m.item), slots: slotsOf(m.actor) });
  const resourcesOf = (usage, activity) => { const r = usage?.consume?.resources; return r === true ? list(activity.consumption?.targets).map((_, i) => i) : Array.isArray(r) ? r : []; };

  /** Antes de la ventana de uso: sin usos ni espacios no se lanza (antes, desmarcando el gasto salía gratis: Gumersindo, 21/12). */
  function onPreUseSpell(activity, usage) {
    const m = mine(activity);
    paying.delete(activity?.uuid);
    const own = m ? ownUses(activity, m) : null;
    if (!own) return undefined;
    const p = paymentOf(activity, m, own);
    if (!p.pay) {
      ui.notifications.warn(`${m.item.name}: ${p.why}. No se ha lanzado y no gastas la acción.`);
      note("use-no-charges", { pc: m.actor.name, item: m.item.name, why: p.why });
      return false;
    }
    paying.set(activity.uuid, { own, at: Date.now() });
    // Sin usos se paga con un espacio: dnd5e no debe intentar gastar el uso, porque pararía el lanzamiento.
    if (p.pay === "slot" && usage && typeof usage === "object" && usage.consume !== false) usage.consume = { ...(typeof usage.consume === "object" && usage.consume ? usage.consume : {}), resources: resourcesOf(usage, activity).filter((i) => !own.idx.includes(i)) };
    return undefined;
  }
  /** Después de la ventana: se cobra aunque se haya desmarcado. Un ritual fuera de combate no gasta nada. */
  function onPreConsumeSpell(activity, usage) {
    const w = paying.get(activity?.uuid), m = w ? mine(activity) : null;
    if (!m || !usage || typeof usage !== "object") return;
    const consume = typeof usage.consume === "object" && usage.consume ? usage.consume : {};
    const res = resourcesOf(usage, activity), paidUse = usage.consume !== false && w.own.idx.some((i) => res.includes(i)), slot = usage.consume !== false && !!consume.spellSlot;
    if (paidUse && slot) {
      // Las dos casillas vienen marcadas: solo se cobra una. A más nivel, el espacio; si no, el uso gratuito.
      const chosen = slotsOf(m.actor).find((s) => s.key === usage.spell?.slot), up = !!chosen && chosen.level > Number(m.item.system.level);
      usage.consume = up ? { ...consume, resources: res.filter((i) => !w.own.idx.includes(i)) } : { ...consume, spellSlot: false };
      note("cast-cost", { pc: m.actor.name, item: m.item.name, paid: up ? `espacio (${chosen.key})` : "uso propio", why: "conjuro con usos propios: uno de los dos" });
    }
    if (paidUse || slot) { paying.delete(activity.uuid); return; }
    if (!ctx.combatOfToken(m.tok)?.started && m.item.system?.properties?.has?.("ritual")) { paying.delete(activity.uuid); return; }
    const p = paymentOf(activity, m, w.own);
    if (p.pay === "uses") usage.consume = { ...consume, resources: [...new Set([...res, ...w.own.idx])] };
    else if (p.pay === "slot") paying.set(activity.uuid, { ...w, key: p.key });
    ui.notifications.info(`${m.item.name}: gasta ${p.pay === "uses" ? "su uso" : "un espacio de conjuro"}.`);
    note("cast-cost", { pc: m.actor.name, item: m.item.name, paid: p.pay === "uses" ? "uso propio" : `espacio (${p.key})`, why: "conjuro con usos propios" });
  }
  /** El espacio va con los demás gastos del uso: si el lanzamiento se anula, se devuelve con ellos. */
  function onConsumptionSpell(activity, usage, message, updates) {
    const w = paying.get(activity?.uuid);
    paying.delete(activity?.uuid);
    if (!w?.key || !updates) return;
    const m = mine(activity), left = Number(m?.actor.system?.spells?.[w.key]?.value) || 0;
    if (!m || left < 1) return;
    updates.actor = { ...(updates.actor ?? {}), [`system.spells.${w.key}.value`]: left - 1 };
  }

  /* ---------------- 9: Puntería firme demasiado lejos ---------------- */

  const sure = new Set();
  function onPreUseAim(activity) {
    const m = mine(activity);
    if (!m || m.item.type !== "feat" || !V1117.turnFeature(ctx.describe(m.item)).selfAdvantage) return undefined;
    if (sure.delete(activity.uuid)) return undefined;
    const ts = targetsNow().filter((t) => t.parent?.id === m.tok.parent.id && !ctx.isPC(t));
    if (ts.length !== 1) return undefined;
    const ranges = list(m.actor.items).filter((i) => i.type === "weapon" && i.system?.equipped).map((i) => ({ name: i.name, ft: Number(i.system?.range?.value) || Number(i.system?.range?.reach) || 5 })).sort((a, b) => b.ft - a.ft);
    const best = ranges[0], d = ctx.tokenDistFt(m.tok.parent, m.tok, ts[0]);
    if (!best || !(d > best.ft + 0.01)) return undefined;
    note("range-warning", { pc: m.actor.name, item: m.item.name, target: ts[0].name, distFt: Math.round(d), rangeFt: best.ft });
    foundry.applications.api.DialogV2.wait({ window: { title: m.item.name }, rejectClose: false,
      content: `<p>Estás a <b>${Math.round(d)} ft</b> de ${esc(ts[0].name)}. ${esc(best.name)} llega a ${best.ft} ft sin desventaja: más lejos, la ventaja de ${esc(m.item.name)} se anula.</p><p>¿Usarla igualmente? Si cancelas, no gastas nada y puedes acercarte antes.</p>`,
      buttons: [{ action: "use", label: "Usarla" }, { action: "cancel", label: "Cancelar", default: true }] })
      .then(async (r) => { if (r !== "use") return; sure.add(activity.uuid); await activity.use(); }).catch((err) => console.warn(`${MOD} | aviso de alcance`, err)).finally(() => sure.delete(activity.uuid));
    return false;
  }

  /* ---------------- 1.1.19 #23: sin ataques de oportunidad ---------------- */

  const NO_OA = "Sin ataques de oportunidad";
  /** Tras impactar con algo que lo dice en su texto (Toque electrizante): el efecto, si la ficha no lo ha puesto ya. */
  async function noOpportunityAfterHit(target, item, pcName) {
    if (!target?.actor || !item || ctx.isPC(target)) return null;
    const b = V1119.reactionBlock({ sourceText: ctx.describe(item).text });
    if (!b.noOpportunity) return null;
    if (list(target.actor.effects).some((e) => !e.disabled && (e.flags?.[MOD]?.noOa || V1119.reactionBlock({ name: e.name }).noOpportunity || String(e.origin ?? "").includes(`Item.${item.id}`)))) return "ya lo tiene";
    const c = ctx.combatOfToken(target);
    if (!c?.started) return null;
    await target.actor.createEmbeddedDocuments("ActiveEffect", [{ name: b.noReactions ? "Sin reacciones (sin ataques de oportunidad)" : NO_OA, img: item.img ?? "icons/svg/lightning.svg", origin: item.uuid, duration: { value: null, expiry: null },
      flags: { [MOD]: { noOa: { combat: c.id } } } }], { [MOD]: { v1120: "sin ataques de oportunidad" } });
    await ctx.addEvent({ type: "no-opportunity", target: target.name, by: pcName ?? null, item: item.name, reactions: b.noReactions });
    return "puesto";
  }
  async function clearNoOa(tok, why) {
    const es = list(tok?.actor?.effects).filter((e) => e.flags?.[MOD]?.noOa);
    if (!es.length) return;
    await tok.actor.deleteEmbeddedDocuments("ActiveEffect", es.map((e) => e.id), { [MOD]: { v1120: why } }).catch(() => {});
    await ctx.addEvent({ type: "effect-expired", actor: tok.name, effect: es[0].name, why });
  }

  /* ---------------- 1.1.19 #14: total de un truco de hoja ---------------- */

  const blades = new Map(); // actor|token → { label, value, at }
  function noteBlade(actorId, tokenId, label, value) { if (value > 0) blades.set(`${actorId}|${tokenId}`, { label, value, at: Date.now() }); }
  /** El daño del arma llega después del del truco: una línea con la suma. */
  async function weaponTotal(actor, target, value) {
    const k = `${actor?.id}|${target?.id}`, b = blades.get(k);
    blades.delete(k);
    if (!b || Date.now() - b.at > 40000 || !(value > 0)) return null;
    const text = `arma ${value} + ${b.label} ${b.value} = ${value + b.value}`;
    await ctx.say(target.parent, `<p><i>${esc(actor.name)} contra ${esc(target.name)}: ${esc(text)}.</i></p>`);
    return text;
  }

  /* ---------------- chat de las mazmorras ---------------- */

  /** Marca las tiradas y tarjetas hechas dentro de una mazmorra. Un mensaje escrito por una persona no se marca. */
  function markMessage(msg) {
    if (!msg?.updateSource || msg.flags?.[MOD]?.notice) return;
    const sc = game.scenes?.get?.(msg.speaker?.scene);
    if (!sc || !inDungeon(sc)) return;
    const card = list(msg.rolls).length > 0 || !!msg.flags?.dnd5e || !!msg.flags?.["midi-qol"] || (msg.type && msg.type !== "base");
    if (card) msg.updateSource({ [`flags.${MOD}.dungeon`]: true });
  }
  let cleaning = false;
  /** Ejecutor, sin nadie jugando: borra los mensajes de las mazmorras con más de N días (0 = nunca). */
  async function cleanChat(now = Date.now()) {
    if (cleaning || !ctx.isExecutor() || ctx.busy?.()) return 0;
    const days = Number(ctx.S("chatRetentionDays", 7)) || 0;
    const ids = V.oldDungeonMessages(list(game.messages).map((m) => ({ id: m.id, timestamp: m.timestamp, notice: !!m.flags?.[MOD]?.notice, dungeon: !!m.flags?.[MOD]?.dungeon })), { now, days });
    if (!ids.length) return 0;
    cleaning = true;
    let done = 0;
    try {
      for (let i = 0; i < ids.length && !ctx.busy?.(); i += 100) { await ChatMessage.implementation.deleteDocuments(ids.slice(i, i + 100)); done += Math.min(100, ids.length - i); }
    } catch (err) { await ctx.addEvent({ type: "error", where: "chat-clean", msg: err.message }); } finally { cleaning = false; }
    if (done) await ctx.addEvent({ type: "chat-cleaned", deleted: done, days, left: game.messages?.size ?? null });
    return done;
  }

  /* ---------------- 11: latido de GM-Auto ---------------- */

  const ALIVE = `${MOD}.alive`;
  function beat(clean = false) { try { globalThis.localStorage?.setItem(ALIVE, JSON.stringify({ t: Date.now(), clean })); } catch (err) { /* sin almacenamiento */ } }
  function gapSinceLast(now = Date.now()) { try { return V.executorGap(JSON.parse(globalThis.localStorage?.getItem(ALIVE) ?? "null"), now); } catch (err) { return null; } }

  /* ---------------- enganches ---------------- */

  const safe = (fn) => (...a) => { try { return fn(...a); } catch (err) { console.warn(`${MOD} | v1.1.20`, err); return undefined; } };
  function clientInitFirst(net) {
    Hooks.on("preCreateChatMessage", safe(markMessage));
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preUseActivity", safe((activity, usage) => (onPreUseSpell(activity, usage) === false || onPreUseAim(activity) === false ? false : undefined)));
    net?.on?.("dg.turn-clock", (msg) => startClock(msg.clock));
    for (const h of ["updateCombat", "deleteCombat"]) Hooks.on(h, safe(() => { tickClock(); }));
    // Al recargar la página a mitad de turno.
    setTimeout(() => net?.request?.("dg.combat", { op: "turn-clock" }, 10000)?.then?.((r) => { if (r?.clock) startClock(r.clock); })?.catch?.(() => {}), 3000);
  }
  function clientInitLast() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preActivityConsumption", safe((activity, usage) => { onPreConsumeSpell(activity, usage); }));
    Hooks.on("dnd5e.activityConsumption", safe((activity, usage, message, updates) => { onConsumptionSpell(activity, usage, message, updates); }));
  }
  function executorHooks() {
    Hooks.on("combatTurnChange", (combat) => {
      if (!ctx.isExecutor() || !combat?.getFlag?.(MOD, "encounter")) return;
      clearNoOa(combat.combatant?.token, "inicio de su turno").catch(() => {});
    });
  }
  return { sendClock, clockMsg, startClock, tickClock, stopClock, onPreUseSpell, onPreConsumeSpell, onConsumptionSpell, onPreUseAim, noOpportunityAfterHit, clearNoOa, noteBlade, weaponTotal, markMessage, cleanChat, beat, gapSinceLast,
    clientInitFirst, clientInitLast, executorHooks };
}
