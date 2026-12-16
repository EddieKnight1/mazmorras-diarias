// Integración con Midi-QOL (v0.7.0).
//
// v1.1.15: dentro de la mazmorra resuelve el motor propio (engine.mjs) y Midi se desvía por actor. Lo que sigue solo se usa
// si una versión de Midi no se puede desviar (useMidi() = true): ahí resuelve Midi y el módulo no aplica nada dos veces.
//
// Con Midi-QOL activo (ajuste "midiMode" = auto):
//   - Ataques de la IA: MidiQOL.completeActivityUse con el objetivo fijado (targetUuids), sin diálogos y con la ventaja o
//     desventaja que decide el módulo. Midi comprueba el impacto, PIDE LAS REACCIONES AL JUGADOR (Escudo, Silvery
//     Barbs…), tira el daño (crítico incluido), lo aplica, aplica los efectos de la actividad y la concentración.
//     El módulo solo lee el resultado (impacto, crítico, PG antes y después) para sus reglas (salvaciones contra la
//     muerte, Invisible, chat, registro). Si Midi no arranca el uso, se usa el plan B (rollAttack/rollDamage).
//   - Ataques y conjuros de los jugadores: los resuelve Midi en el cliente del jugador (impacto, daño, salvaciones de
//     los NPC, efectos). El módulo deja de aplicar ese daño (si no, se aplicaría dos veces) y sigue con el fin del
//     combate, el Escondido, el Invisible y las maestrías (el cliente las envía al ejecutor al terminar el uso).
// Sin Midi-QOL (o con "midiMode" = off): todo como en la 0.6.2 (plan B).

import * as V113 from "../rules/v113.mjs"; // v1.1.3
import * as V119 from "../rules/v119.mjs"; // v1.1.9 (#16)
import { engineOwner } from "../rules/v1115.mjs"; // v1.1.15
import { engineState } from "./engine.mjs";

export const MIDI_ID = "midi-qol";

/** Estado de Midi-QOL en este cliente. */
export function midiStatus(MOD) {
  const m = game.modules.get(MIDI_ID);
  const active = !!m?.active && !!globalThis.MidiQOL;
  let mode = "auto";
  try { mode = game.settings.get(MOD, "midiMode") ?? "auto"; } catch (err) { /* sin registrar */ }
  const dae = game.modules.get("dae");
  const timesUp = game.modules.get("times-up");
  return {
    installed: !!m, active, version: m?.version ?? null, mode,
    // v1.1.15: el motor propio resuelve siempre. Midi solo si está activo y no se ha podido desviar (versión desconocida).
    use: engineOwner({ midiActive: active, diverted: engineState().diverted }) === "midi",
    diverted: engineState().diverted,
    api: active ? { completeActivityUse: typeof globalThis.MidiQOL?.completeActivityUse === "function", Workflow: !!globalThis.MidiQOL?.Workflow } : null,
    dae: dae ? { active: !!dae.active, version: dae.version } : null,
    timesUp: timesUp?.active ? timesUp.version : null,
    system: game.system?.version ?? null
  };
}

export const useMidi = (MOD) => midiStatus(MOD).use;

/** Configuración de Midi (objeto de ajustes del flujo de trabajo), o null. */
export function midiConfig() {
  try {
    const f = globalThis.MidiQOL?.configSettings;
    const c = typeof f === "function" ? f() : f;
    if (c && typeof c === "object") return c;
  } catch (err) { /* sigue */ }
  try { return game.settings.get(MIDI_ID, "ConfigSettings") ?? null; } catch (err) { return null; }
}

/** Plazo de las reacciones de Midi (ms). */
export function midiReactionMs() {
  const v = Number(midiConfig()?.reactionTimeout);
  return Number.isFinite(v) && v > 0 ? v * 1000 : 30000;
}

/** Tokens de un conjunto de Midi (TokenDocumentSet, Set de Token o de TokenDocument) → documentos. */
function docsOf(set) {
  if (!set) return [];
  const list = set.documents ? [...set.documents] : [...set];
  return list.map((t) => t?.document ?? t).filter(Boolean);
}

/* ======================= v1.0.2: ataques de la IA sin diálogos ======================= */
// Registro de 27–29/11: con un arma arrojadiza (Daga, Lanza…) Midi abre SIEMPRE el diálogo de tirada para elegir el
// modo (cuerpo a cuerpo o lanzar) si quien llama no lo indica, aunque se pida fastForward; también con munición que
// confirmar. El ejecutor se quedaba esperando a que alguien lo pulsara (55 s y "sin resolver"; 32 de 32 ataques de los
// Piratas). Ahora: (1) el modo va en workflowOptions.attackMode (Midi ≥ 14.0.12); (2) en dnd5e.preRollAttack, si es un
// ataque de la IA en curso, se fija config.attackMode y dialog.configure = false; (3) si aun así se abre un diálogo de
// tirada de ese ataque, se pulsa el botón que toca; (4) al agotarse el plazo se cierra el diálogo que quede abierto.
const aiRolls = new Map(); // activity.uuid → { npc, target, mode, adv, addEvent, dialogs:Set, clicked, at }
const lateWatch = new Map(); // activity.uuid → { npc, target, at } (ataques dados por perdidos)

/** Ataque de la IA en curso con esta actividad (o null). */
export function aiRollOf(activity) {
  const id = activity?.uuid;
  return id ? aiRolls.get(id) ?? null : null;
}

/** Marca el principio de un ataque de la IA (en el ejecutor). adv: "ventaja" | "desventaja" | "normal". */
export function beginAiRoll(activity, info = {}) {
  if (!activity?.uuid) return null;
  const e = { ...info, dialogs: new Set(), clicked: 0, at: Date.now() };
  aiRolls.set(activity.uuid, e);
  lateWatch.delete(activity.uuid);
  return e;
}

/** Fin del ataque de la IA. closeDialogs: cierra los diálogos de tirada que sigan abiertos (plazo agotado). */
export async function endAiRoll(activity, { closeDialogs = false, lost = false } = {}) {
  const id = activity?.uuid;
  const e = id ? aiRolls.get(id) : null;
  if (!e) return 0;
  aiRolls.delete(id);
  if (lost) lateWatch.set(id, { npc: e.npc, target: e.target, at: Date.now(), addEvent: e.addEvent });
  let closed = 0;
  if (closeDialogs) {
    const apps = new Set(e.dialogs);
    for (const app of globalThis.foundry?.applications?.instances?.values?.() ?? []) if (app?.config?.subject?.uuid === id) apps.add(app);
    for (const app of apps) {
      try { if (app.rendered !== false) { await app.close(); closed++; } } catch (err) { /* ya cerrado */ }
    }
  }
  return closed;
}

/** Botón que hay que pulsar en un diálogo de tirada: el de la ventaja que decidió la IA o, si no, el propuesto. */
export function rollDialogButton(buttons = [], adv = "normal") {
  const by = (a) => buttons.find((b) => b.action === a) ?? null;
  if (adv === "ventaja" && by("advantage")) return by("advantage");
  if (adv === "desventaja" && by("disadvantage")) return by("disadvantage");
  return buttons.find((b) => b.default) ?? by("normal") ?? buttons[0] ?? null;
}

/** Hooks del ejecutor para los diálogos de los ataques de la IA (se registran una vez). */
let guardOn = false;
export function registerAiRollGuard(MOD) {
  if (guardOn) return;
  guardOn = true;
  Hooks.on("renderRollConfigurationDialog", (app, element) => {
    try {
      const e = aiRollOf(app?.config?.subject);
      if (!e || e.dialogs.has(app)) return;
      e.dialogs.add(app);
      const el = typeof element?.querySelectorAll === "function" ? element : (element?.[0] ?? app.element);
      const btns = [...(el?.querySelectorAll?.("button[type=submit][data-action]") ?? [])]
        .map((b) => ({ el: b, action: b.dataset.action, default: b.hasAttribute("autofocus") }));
      const pick = rollDialogButton(btns, e.adv);
      e.addEvent?.({ type: "ai-roll-dialog", npc: e.npc, target: e.target, dialog: app.constructor?.name ?? null, mode: e.mode ?? null,
        buttons: btns.map((b) => `${b.action}${b.default ? "*" : ""}`), clicked: pick?.action ?? null });
      if (pick?.el) { e.clicked += 1; setTimeout(() => { try { pick.el.click(); } catch (err) { /* nada */ } }, 50); }
    } catch (err) { console.warn(`${MOD} | diálogo de tirada de la IA`, err); }
  });
  // Un ataque dado por perdido que Midi termina después (alguien pulsó un diálogo viejo): se anota.
  Hooks.on("midi-qol.RollComplete", (wf) => {
    try {
      const id = wf?.activity?.uuid;
      const w = id ? lateWatch.get(id) : null;
      if (!w) return;
      lateWatch.delete(id);
      if (Date.now() - w.at > 30 * 60000) return;
      w.addEvent?.({ type: "ai-late-workflow", npc: w.npc, target: w.target, afterSec: Math.round((Date.now() - w.at) / 1000),
        hit: !!(wf.hitTargets?.size ?? wf.hitTargets?.length), damage: Number(wf.damageTotal) || 0 });
    } catch (err) { /* nada */ }
  });
}

/**
 * Ataque de la IA con Midi. Devuelve null si Midi no llegó a arrancar el uso (el llamador usa el plan B) o
 * { hit, crit, fumble, total, raw, applied, appliedBy, before, after, saves, workflowId, timeout }.
 * ctx: { MOD, addEvent, extendAiDeadline(ms), hpOf, applyFallback(damages) }
 */
const movedAt = new Map();
let movedHook = false;
/** v1.1.9 (#16): hora del último movimiento de cada token en este navegador. */
export function trackTokenMoves() {
  if (movedHook) return;
  movedHook = true;
  Hooks.on("updateToken", (doc, ch) => { if (ch && ("x" in ch || "y" in ch)) movedAt.set(doc.id, Date.now()); });
}

/** v1.1.9 (#16): espera (hasta 3 s) a que el token termine de animar su movimiento en este navegador. */
async function waitTokenSettled(tokenDoc, maxMs = 3000) {
  const t0 = Date.now();
  const obj = tokenDoc?.object ?? null;
  try {
    const p = obj?.movementAnimationPromise ?? null;
    if (p && typeof p.then === "function") {
      await Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, maxMs))]);
      return { waitedMs: Date.now() - t0, how: "animación" };
    }
    if (obj) {
      const animating = () => !!(obj.animationContexts?.size || obj._animation || obj.movementAnimationName && CanvasAnimation?.getAnimation?.(obj.movementAnimationName));
      while (animating() && Date.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 100));
    }
    const at = movedAt.get(tokenDoc?.id);
    const extra = V119.attackSettleMs({ sinceMoveMs: at ? Date.now() - at : null });
    if (extra > 0) await new Promise((r) => setTimeout(r, extra));
  } catch (err) { /* sin canvas */ }
  return { waitedMs: Date.now() - t0, how: obj ? "sondeo" : "sin canvas" };
}

export async function npcAttackMidi(ctx, { token, targetToken, activity, advantage, disadvantage, attackMode = null }) {
  const MidiQOL = globalThis.MidiQOL;
  if (!MidiQOL?.completeActivityUse) return null;
  const tActor = targetToken.actor;
  const hpNow = () => ({ value: Number(tActor?.system?.attributes?.hp?.value) || 0, temp: Number(tActor?.system?.attributes?.hp?.temp) || 0 });
  const before = hpNow();
  // El jugador puede tardar en contestar la reacción: el vigilante del turno de la IA se alarga.
  const maxMs = midiReactionMs() + 25000;
  ctx.extendAiDeadline?.(maxMs + 5000);
  let started = false;
  const onStart = (data) => {
    const a = data?.activity ?? data?.workflow?.activity;
    if (a?.uuid === activity.uuid || a?.id === activity.id) started = true;
  };
  // v1.1.9 (#16): los ataques lanzados < ~600 ms después de mover el token fallaban sin tirada (Guight, log del 11/12) cuando
  // la pestaña del ejecutor mostraba esa escena: se espera a que termine la animación del movimiento.
  const settle = await waitTokenSettled(token);
  if (settle.waitedMs > 0) await ctx.addEvent({ type: "midi-attack-settle", npc: token.name, waitedMs: settle.waitedMs, how: settle.how });
  const h1 = Hooks.on("midi-qol.preItemRoll", onStart);
  const h2 = Hooks.on("midi-qol.preTargeting", onStart);
  const t0 = Date.now();
  let wf, timeout = false, error = null;
  try {
    const usage = {
      midiOptions: {
        targetUuids: [targetToken.uuid], ignoreUserTargets: true, fastForward: true,
        ...(advantage ? { advantage: true } : {}), ...(disadvantage ? { disadvantage: true } : {}),
        workflowOptions: { autoRollAttack: true, autoFastAttack: true, autoRollDamage: "onHit", fastForwardDamage: true, targetConfirmation: "none",
          ...(attackMode ? { attackMode } : {}) }
      },
      ...(attackMode ? { attackMode } : {})
    };
    beginAiRoll(activity, { npc: token.name, target: targetToken.name, mode: attackMode, adv: advantage ? "ventaja" : disadvantage ? "desventaja" : "normal", addEvent: ctx.addEvent });
    const once = async () => {
      let timer;
      const r = await Promise.race([
        MidiQOL.completeActivityUse(activity, usage, { configure: false }, { create: true }),
        new Promise((res) => { timer = setTimeout(() => { timeout = true; res(undefined); }, maxMs); })
      ]);
      clearTimeout(timer);
      return r;
    };
    wf = await once();
    // v1.1.9 (#16): uso terminado en seguida, sin workflow ni error (no llegó a tirar): un reintento tras 700 ms.
    if (!wf && !timeout && started && Date.now() - t0 < 4000 + settle.waitedMs) {
      await ctx.addEvent({ type: "midi-attack-retry", npc: token.name, target: targetToken.name, activity: activity.name, ms: Date.now() - t0 });
      await new Promise((r) => setTimeout(r, 700));
      wf = await once();
    }
  } catch (err) {
    error = err.message;
  } finally {
    Hooks.off("midi-qol.preItemRoll", h1);
    Hooks.off("midi-qol.preTargeting", h2);
  }
  // v1.0.2: si se agotó el plazo, se cierra el diálogo que quede abierto (antes se acumulaban en la pestaña del ejecutor
  // y, pulsados tarde, reanudaban el ataque fuera de turno).
  const aiEntry = aiRollOf(activity);
  const dialogsClicked = aiEntry?.clicked ?? 0;
  const dialogsClosed = await endAiRoll(activity, { closeDialogs: timeout && !wf, lost: timeout && !wf });
  if (!wf && !started && Date.now() - t0 < 5000) {
    await ctx.addEvent({ type: "midi-fallback", npc: token.name, activity: activity.name, why: error ?? "Midi no arrancó el uso", ms: Date.now() - t0 });
    return null;
  }
  // v1.0.1: si se agotó el plazo, se intenta abortar el uso que se quedó colgado (si se reanudara después aplicaría su
  // daño fuera del turno, y el plan B lo duplicaría). Solo cuenta como abortado si se encuentra el workflow.
  let abortedWorkflow = false;
  if (timeout && !wf) abortedWorkflow = await abortHungWorkflow(MidiQOL, activity).catch(() => false);
  if (!wf || wf.aborted) {
    await ctx.addEvent({ type: "midi-attack-incomplete", npc: token.name, target: targetToken.name, timeout, error, aborted: !!wf?.aborted, abortedWorkflow,
      tabHidden: globalThis.document?.visibilityState === "hidden", attackMode, dialogsClicked, dialogsClosed, ms: Date.now() - t0 });
  }
  const hitDocs = docsOf(wf?.hitTargets);
  const hit = hitDocs.some((d) => d.id === targetToken.id);
  const crit = !!wf?.isCritical;
  const fumble = !!wf?.isFumble;
  const total = wf?.attackTotal ?? wf?.attackRoll?.total ?? null;
  const raw = Number(wf?.damageTotal) || 0;
  // Midi aplica el daño a través del GM activo; se espera un poco a que llegue el cambio de PG.
  let after = hpNow();
  for (let i = 0; hit && raw > 0 && i < 15 && after.value === before.value && after.temp === before.temp; i++) {
    await new Promise((r) => setTimeout(r, 200));
    after = hpNow();
  }
  let applied = after.value !== before.value || after.temp !== before.temp;
  let appliedBy = applied ? "midi" : null;
  const entry = (wf?.damageList ?? []).find((d) => d?.tokenUuid === targetToken.uuid || d?.targetUuid === targetToken.uuid || d?.actorUuid === tActor?.uuid);
  const midiSaysZero = entry && Number(entry.hpDamage ?? entry.totalDamage ?? 0) === 0 && Number(entry.tempDamage ?? 0) === 0;
  if (hit && raw > 0 && !applied && !midiSaysZero && ctx.applyFallback) {
    const damages = (wf?.damageRolls ?? []).map((r) => ({ value: Math.max(0, Number(r.total) || 0), type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
    if (damages.length) {
      await ctx.applyFallback(damages);
      after = hpNow();
      applied = true;
      appliedBy = "módulo (Midi no lo aplicó)";
    }
  }
  return {
    hit, crit, fumble, total, raw, applied, appliedBy, before: before.value, after: after.value,
    // v1.1.2 (punto 19): el d20 (los dos con ventaja o desventaja) y la fórmula del workflow, como en el plan B.
    d20: (() => { try { const r = wf?.attackRoll?.d20?.results; return r ? r.map((x) => x.result) : null; } catch (err) { return null; } })(),
    formula: wf?.attackRoll?.formula ?? null,
    saves: docsOf(wf?.saves).length + docsOf(wf?.failedSaves).length, workflowId: wf?.id ?? null, timeout, error, abortedWorkflow, attackMode, dialogsClicked,
    // v1.1.3 (backlog 1.1.3 #7a, log K: raw 8 y el PJ perdió 9): lo que Midi dice haber aplicado y cada parte de daño.
    midiApplied: V113.midiAppliedDamage(entry),
    damageParts: (() => { try { return (wf?.damageRolls ?? []).map((r) => `${r.formula} = ${r.total}${r.options?.type ? ` ${r.options.type}` : ""}`); } catch (err) { return null; } })(),
    advMode: wf?.attackRoll?.hasAdvantage ? "ventaja" : wf?.attackRoll?.hasDisadvantage ? "desventaja" : "normal"
  };
}

/** v1.0.1: busca el workflow de Midi de esta actividad y lo aborta. true si lo encontró. Sin probar en Foundry. */
async function abortHungWorkflow(MidiQOL, activity) {
  const W = MidiQOL?.Workflow;
  if (!W) return false;
  const ids = [activity?.uuid, activity?.item?.uuid].filter(Boolean);
  let wf = null;
  for (const id of ids) { try { wf = W.getWorkflow?.(id) ?? null; } catch (err) { wf = null; } if (wf) break; }
  if (!wf && W.workflows && typeof W.workflows.values === "function") {
    for (const w of W.workflows.values()) if (w?.activity?.uuid === activity?.uuid) { wf = w; break; }
  }
  if (!wf) return false;
  try {
    wf.aborted = true;
    if (typeof wf.abort === "function") await wf.abort();
    if (typeof W.removeWorkflow === "function") W.removeWorkflow(wf.id ?? wf.uuid);
  } catch (err) { /* marcado como abortado igualmente */ }
  return true;
}

/**
 * Cliente: al terminar un uso de Midi de un PJ con un arma con maestría, se avisa al ejecutor (dg.combat "mastery").
 * send(data) → Promise. mastery(item, actor, workflow) → id de maestría o null.
 */
export function registerMidiClientHooks({ MOD, send, masteryOf, isWeaponAttack, masteryInfo = null }) {
  const skipped = new Set();
  Hooks.on("midi-qol.RollComplete", (wf) => {
    try {
      if (!useMidi(MOD) || !wf || wf.readOnly) return;
      const actor = wf.actor;
      // RollComplete solo se dispara en el cliente que ejecuta el uso (el del jugador): no hay avisos repetidos.
      if (!actor || actor.type !== "character" || !actor.hasPlayerOwner) return;
      const activity = wf.activity;
      const item = wf.item ?? activity?.item;
      if (!isWeaponAttack(activity, item)) return;
      const mastery = masteryOf(item, actor, wf);
      if (!mastery) {
        // v1.1.0 (punto 30): por qué no hay maestría, una vez por PJ y arma (para el registro del ejecutor).
        const why = masteryInfo?.(item, actor, wf)?.why;
        const k = `${actor.id}|${item?.id}`;
        if (why && !skipped.has(k)) { skipped.add(k); send({ op: "mastery-skip", actorUuid: actor.uuid, item: item?.name ?? null, why }).catch(() => {}); }
        return;
      }
      const targets = docsOf(wf.targets).map((d) => ({ uuid: d.uuid, hit: docsOf(wf.hitTargets).some((h) => h.id === d.id) }));
      if (!targets.length) return;
      send({ op: "mastery", attackerUuid: (wf.token?.document ?? wf.token)?.uuid ?? null, actorUuid: actor.uuid, itemUuid: item?.uuid ?? null,
        activityUuid: activity?.uuid ?? null, mastery, crit: !!wf.isCritical, targets, via: "midi", execId: wf.id ? `${wf.id}|mastery` : null }).catch(() => {}); // v1.1.2 (punto 8)
    } catch (err) {
      console.warn(`${MOD} | midi RollComplete`, err);
    }
  });
}
