// Integración con Midi-QOL (v0.7.0).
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
    installed: !!m, active, version: m?.version ?? null, mode, use: active && mode !== "off",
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

/**
 * Ataque de la IA con Midi. Devuelve null si Midi no llegó a arrancar el uso (el llamador usa el plan B) o
 * { hit, crit, fumble, total, raw, applied, appliedBy, before, after, saves, workflowId, timeout }.
 * ctx: { MOD, addEvent, extendAiDeadline(ms), hpOf, applyFallback(damages) }
 */
export async function npcAttackMidi(ctx, { token, targetToken, activity, advantage, disadvantage }) {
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
  const h1 = Hooks.on("midi-qol.preItemRoll", onStart);
  const h2 = Hooks.on("midi-qol.preTargeting", onStart);
  const t0 = Date.now();
  let wf, timeout = false, error = null;
  try {
    const usage = {
      midiOptions: {
        targetUuids: [targetToken.uuid], ignoreUserTargets: true, fastForward: true,
        ...(advantage ? { advantage: true } : {}), ...(disadvantage ? { disadvantage: true } : {}),
        workflowOptions: { autoRollAttack: true, autoFastAttack: true, autoRollDamage: "onHit", fastForwardDamage: true, targetConfirmation: "none" }
      }
    };
    let timer;
    wf = await Promise.race([
      MidiQOL.completeActivityUse(activity, usage, { configure: false }, { create: true }),
      new Promise((res) => { timer = setTimeout(() => { timeout = true; res(undefined); }, maxMs); })
    ]);
    clearTimeout(timer);
  } catch (err) {
    error = err.message;
  } finally {
    Hooks.off("midi-qol.preItemRoll", h1);
    Hooks.off("midi-qol.preTargeting", h2);
  }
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
      tabHidden: globalThis.document?.visibilityState === "hidden", ms: Date.now() - t0 });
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
    saves: docsOf(wf?.saves).length + docsOf(wf?.failedSaves).length, workflowId: wf?.id ?? null, timeout, error, abortedWorkflow,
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
export function registerMidiClientHooks({ MOD, send, masteryOf, isWeaponAttack }) {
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
      if (!mastery) return;
      const targets = docsOf(wf.targets).map((d) => ({ uuid: d.uuid, hit: docsOf(wf.hitTargets).some((h) => h.id === d.id) }));
      if (!targets.length) return;
      send({ op: "mastery", attackerUuid: (wf.token?.document ?? wf.token)?.uuid ?? null, actorUuid: actor.uuid, itemUuid: item?.uuid ?? null,
        activityUuid: activity?.uuid ?? null, mastery, crit: !!wf.isCritical, targets, via: "midi" }).catch(() => {});
    } catch (err) {
      console.warn(`${MOD} | midi RollComplete`, err);
    }
  });
}
