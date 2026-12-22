// v1.1.15 (backlog 1.1.15, lote 0): motor propio. Dentro de una mazmorra las tiradas las resuelve SIEMPRE el módulo, con
// Midi-QOL instalado o sin él. Decisión del usuario (16/12): «No confíes en Midi-QOL para nada».
//
// Cómo se aparta a Midi sin desactivarlo: Midi sustituye las clases de actividad de dnd5e por clases hijas. Aquí se desvían
// sus métodos (../rules/v1115.mjs: divertMidiClass): si el actor está en una instancia responde dnd5e; fuera, Midi como
// siempre. Comprobado con el código de Midi-QOL 14.7.1 y dnd5e 6.1.2. No nace ningún flujo de Midi, así que no puede haber
// daño doble. Si una versión futura cambia de técnica, `diverted` es false y el módulo vuelve a dejar la tirada a Midi
// (engineOwner) y avisa al GM.
//
// Reparto:
//   navegador del jugador  tira el ataque (dnd5e) → espera `dg.pc-attack` → tira el daño si el ejecutor dice que impacta.
//                          Tras usar una actividad con área, salvación, curación o efectos, manda `pc-use` con los objetivos.
//   ejecutor               decide impacto, reacciones, salvaciones, daño, curación y efectos, y los aplica.

import * as V1115 from "../rules/v1115.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const state = { diverted: false, methods: 0, types: [], checked: false };

const actorOf = (activity) => activity?.actor ?? activity?.item?.actor ?? null;
const inInstance = (activity) => {
  try { const a = actorOf(activity); return !!a && !!dungeonSceneOfActor(a, globalThis.game?.scenes); } catch (err) { return false; }
};

/** Quién resuelve en la mazmorra (lo dice combat/midi.mjs). */
export const setOwner = (fn) => { state.owns = fn; };

/** Desvía las clases de Midi en este navegador (en «ready»: Midi las pone en «init»). */
export function installEngine() {
  const types = Object.entries(globalThis.CONFIG?.DND5E?.activityTypes ?? {});
  for (const [type, conf] of types) {
    const n = V1115.divertMidiClass(conf?.documentClass, inInstance);
    if (n) { state.methods += n; state.types.push(type); }
  }
  // Las tres que resuelven un combate tienen que estar desviadas; si no, Midi seguiría al mando de alguna tirada.
  const need = ["attack", "damage", "save", "heal"].filter((t) => globalThis.CONFIG?.DND5E?.activityTypes?.[t]);
  state.diverted = need.length > 0 && need.every((t) => state.types.includes(t));
  state.checked = true;
  return engineState();
}

export const engineState = () => { const { owns, ...s } = state; return { ...s }; };
/** Para pruebas: vuelve al estado inicial. */
export const resetEngine = () => Object.assign(state, { diverted: false, methods: 0, types: [], checked: false });

/**
 * Concentración: ni dnd5e (tarjeta) ni Midi (tirada) la piden por un actor que está en la mazmorra; la pide el módulo
 * (combat/v114.mjs, askConcentration; las criaturas, npcHpLoss). De paso deja en las opciones los PG de antes, que llegan a todos los navegadores.
 * Se registra en «init»: antes que el `preUpdateActor` de Midi, que en un modo tira en cuanto lo ve.
 */
export function silenceConcentration(MOD) {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    try {
      const hp = changes?.system?.attributes?.hp;
      if (!options || !hp || !("value" in hp || "temp" in hp) || !state.owns?.() || !dungeonSceneOfActor(actor, game.scenes)) return;
      const cur = actor.system?.attributes?.hp ?? {};
      options[MOD] = { ...(options[MOD] ?? {}), hpBefore: { value: Number(cur.value) || 0, temp: Number(cur.temp) || 0 } };
      options.noConcentrationCheck = true;
      options.dnd5e = { ...(options.dnd5e ?? {}), concentrationCheck: false };
    } catch (err) { console.warn(`${MOD} | concentración`, err); }
  });
}

/** Marca los objetivos de este jugador (Foundry 13–14: capa de tokens; antes: usuario). */
export function setTargets(ids) {
  const want = list(ids).filter(Boolean);
  try {
    if (typeof globalThis.canvas?.tokens?.setTargets === "function") { canvas.tokens.setTargets(want, { mode: "replace" }); return true; }
    if (typeof game.user.updateTokenTargets === "function") { game.user.updateTokenTargets(want); return true; }
  } catch (err) { console.warn("mazmorras-diarias | marcar objetivos", err); }
  return false;
}

/** Tokens vivos dentro de las plantillas que acaba de poner el uso (regiones en Foundry 14). */
export function tokensInTemplates(scene, templates = []) {
  const out = new Map();
  const size = scene?.grid?.size ?? 100;
  for (const raw of list(templates)) {
    const t = raw?.document ?? raw;
    if (typeof t?.testPoint !== "function") continue;
    for (const tok of scene.tokens) {
      if (tok.hidden || !tok.actor) continue;
      const o = tok._source ?? tok;
      const w = Math.max(1, Math.round(tok.width || 1)), h = Math.max(1, Math.round(tok.height || 1));
      let inside = false;
      for (let i = 0; i < w && !inside; i++) for (let j = 0; j < h && !inside; j++) inside = !!t.testPoint({ x: o.x + (i + 0.5) * size, y: o.y + (j + 0.5) * size, elevation: Number(tok.elevation) || 0 });
      if (inside) out.set(tok.id, tok);
    }
  }
  return [...out.values()];
}

/**
 * Parte del navegador del jugador.
 * @param {{ MOD: string, own: () => boolean, isWaiting?: (actorId: string) => Promise<any>|null, onResolved?: (activityUuid: string, hit: boolean) => void }} ctx
 *   own: ¿resuelve el motor propio?; isWaiting: decisión pendiente del jugador antes del daño (Atacante salvaje)
 */
export function initEngineClient(ctx) {
  const waiters = new Map(); // activity.uuid → [resolve]
  const rolls = new Map(); // activity.uuid → { done, seen, wait }: tiradas terminadas aquí, resultados recibidos y quien espera
  const rollsOf = (uuid) => { if (!rolls.has(uuid)) rolls.set(uuid, { done: 0, seen: 0, wait: [] }); return rolls.get(uuid); };
  const modern = (msg) => !!msg && msg.type !== "base" && !!msg.system && "targets" in msg.system;

  /**
   * El ejecutor contesta en cuanto ve la tarjeta, que se crea ANTES de que dnd5e termine la tirada en este navegador
   * (`dnd5e.rollAttack` llega después de guardar la última elección del arma). Se espera a ese hook: de él cuelgan la ventana
   * de Atacante salvaje, el tipo de daño del furtivo, los trucos de hoja… Como mucho 4 s.
   */
  async function rollFinished(uuid) {
    const r = rollsOf(uuid), mine = ++r.seen;
    if (r.done < mine) await new Promise((res) => { r.wait.push(res); setTimeout(res, 4000); });
    if (r.done < mine) r.done = mine;
  }
  const S = (k, d) => { try { return game.settings.get(ctx.MOD, k) ?? d; } catch (err) { return d; } };

  /** Resultado del ataque según el ejecutor (cuenta Parada y las demás reacciones). Plazo: 12 s. */
  function attackResult(activityUuid, ms = 12000) {
    return new Promise((resolve) => {
      const l = waiters.get(activityUuid) ?? [];
      waiters.set(activityUuid, l);
      const timer = setTimeout(() => done(null), ms);
      const done = (r) => { clearTimeout(timer); const k = l.indexOf(done); if (k >= 0) l.splice(k, 1); resolve(r); };
      l.push(done);
    });
  }

  /** Aviso del ejecutor: ha resuelto un ataque de este jugador. Si impacta, se tira el daño aquí. */
  async function onAttackResult(msg) {
    const { activityUuid, messageId, hits = [], crit = false, attackMode = null, ability = null, ammunition = null } = msg;
    let damage = null;
    const job = { late: null };
    await rollFinished(activityUuid);
    ctx.onResolved?.(activityUuid, hits.length > 0, msg);
    if (hits.length && S("autoPcDamage", true)) {
      try {
        const card = game.messages?.get?.(messageId);
        const originId = V1115.cardData(card).origin;
        const use = originId ? game.messages?.get?.(originId) : null;
        // `scaled`: con el nivel del espacio gastado (el daño de un conjuro lanzado a más nivel).
        const activity = use?.getAssociatedActivity?.({ scaled: true }) ?? await fromUuid(activityUuid);
        if (activity && list(activity.damage?.parts).length + (activity.damage?.includeBase ? 1 : 0)) {
          const roll = (configure) => activity.rollDamage({ isCritical: crit, ...(attackMode ? { attackMode } : {}), ...(ability ? { ability } : {}), ...(ammunition ? { ammunition: activity.actor?.items?.get?.(ammunition) } : {}) },
            { configure }, { data: V1115.damageCard({ origin: originId, targets: hits, modern: modern(card) }) });
          // v1.1.20 (1.1.19 #14): si nadie contesta la ventana en una reacción, el daño sale con el tipo por defecto (attackWith).
          job.late = () => { job.forced ??= (async () => { closeDamageDialogs(); const r = await roll(false); ctx.onLateDamage?.(activity, r); return r; })(); return job.forced; };
          jobs.set(activityUuid, job);
          await ctx.isWaiting?.(actorOf(activity)?.id);
          if (!job.forced) damage = await roll(V1115.damageNeedsDialog(activity));
          if (job.forced) damage = await job.forced;
        }
      } catch (err) { console.error(`${ctx.MOD} | daño tras el impacto`, err); globalThis.ui?.notifications?.warn?.(`No se pudo tirar el daño solo (${err.message}). Púlsalo en la tarjeta.`); } finally { if (jobs.get(activityUuid) === job) jobs.delete(activityUuid); }
    }
    for (const done of [...(waiters.get(activityUuid) ?? [])]) done({ hit: hits.length > 0, total: msg.total ?? null, damage: list(damage).reduce((s, r) => s + (Number(r.total) || 0), 0) });
    return damage;
  }

  const jobs = new Map(); // v1.1.20: daño en marcha de cada actividad
  function closeDamageDialogs() {
    for (const app of [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])]) if (/DamageRollConfigurationDialog/.test(app?.constructor?.name ?? "")) try { app.close({ force: true }); } catch (err) { /* nada */ }
  }

  /**
   * Ataque que lanza el módulo en nombre del jugador (oportunidad, reacción): usa la actividad, tira el ataque una vez y
   * espera a que el ejecutor lo resuelva. Sin `subsequentActions: false`, dnd5e tiraría el ataque dos veces.
   */
  async function attackWith(activity) {
    await activity.use({ subsequentActions: false }, { configure: false }, {});
    const wait = attackResult(activity.uuid);
    const rolls = await activity.rollAttack({}, { configure: false }, {});
    if (!rolls?.[0]) return { hit: false, total: null };
    let r = await wait;
    if (!r && jobs.get(activity.uuid)?.late) { // impactó y el daño sigue sin tirarse
      const dmg = await jobs.get(activity.uuid).late().catch(() => null);
      r = { hit: true, damage: list(dmg).reduce((s, x) => s + (Number(x.total) || 0), 0) };
    }
    return { hit: r ? r.hit : null, total: rolls[0].total ?? null, ...(r ? { damage: r.damage ?? 0 } : {}) };
  }

  /** Tras un uso: área → objetivos; salvación con daño → se tira el daño; y aviso al ejecutor de lo que no lleva tirada. */
  async function onPostUse(activity, usage, results) {
    if (!ctx.own()) return;
    const actor = actorOf(activity);
    const scene = globalThis.canvas?.scene;
    if (!actor?.isOwner || actor.type !== "character" || !inDungeon(scene)) return;
    let targets = [...(game.user.targets ?? [])].map((t) => t.document ?? t);
    if (list(results?.templates).length) {
      targets = tokensInTemplates(scene, results.templates);
      setTargets(targets.map((t) => t.id));
    }
    const type = activity.type;
    // Un área instantánea se borra al resolverse (antes lo hacía Midi). La borra el ejecutor: el jugador puede no tener permiso.
    const areas = list(results?.templates).map((t) => (t?.document ?? t)?.uuid).filter(Boolean);
    if (areas.length && V1115.instantArea(activity)) setTimeout(() => ctx.send({ op: "pc-area-end", areas }), 6000);
    if (!["save", "utility", "heal", "damage"].includes(type)) return;
    const parts = list(activity.damage?.parts).length;
    if (type === "save" && parts && targets.length && S("autoPcDamage", true)) {
      const card = results?.message;
      const act = card?.getAssociatedActivity?.({ scaled: true }) ?? activity;
      const descr = targets.map((t) => ({ actor: t.actor?.uuid ?? null, token: t.uuid, name: t.name, ac: Number(t.actor?.system?.attributes?.ac?.value) || null }));
      await act.rollDamage({}, { configure: V1115.damageNeedsDialog(act) }, { data: V1115.damageCard({ origin: card?.id ?? null, targets: modern(card) ? descr : descr.map((d) => ({ uuid: d.token, name: d.name, ac: d.ac })), modern: modern(card) }) });
      return; // el ejecutor tira las salvaciones al llegar el daño
    }
    if (type === "save" ? !parts : list(activity.effects).length) {
      await ctx.send({ op: "pc-use", activityUuid: activity.uuid, messageId: results?.message?.id ?? null, concentration: list(results?.effects)[0]?.uuid ?? null, targets: targets.map((t) => t.uuid) });
    }
  }

  function clientInit(net) {
    net?.on?.("dg.pc-attack", (msg) => onAttackResult(msg));
    Hooks.on("dnd5e.rollAttack", (r, data) => {
      const uuid = data?.subject?.uuid;
      if (!uuid || actorOf(data.subject)?.type !== "character") return;
      // En el siguiente ciclo: cuando ya han corrido los demás hooks de esta tirada.
      setTimeout(() => { const k = rollsOf(uuid); k.done += 1; for (const res of k.wait.splice(0)) res(); }, 0);
    });
    Hooks.on("dnd5e.postUseActivity", (activity, usage, results) => { onPostUse(activity, usage, results).catch((err) => console.error(`${ctx.MOD} | uso de una actividad`, err)); });
    // Daño y curación sin ataque: sin ventana (dnd5e la abre siempre), salvo que haya que elegir el tipo.
    Hooks.on("dnd5e.preRollDamage", (config, dialog) => {
      try {
        const act = config?.subject;
        if (!ctx.own() || !dialog || !["heal", "damage"].includes(act?.type) || actorOf(act)?.type !== "character" || !inInstance(act)) return;
        if (!V1115.damageNeedsDialog(act)) dialog.configure = false;
      } catch (err) { /* nada */ }
    });
    // Una tarjeta que ya aplicó el módulo no se aplica otra vez desde su bandeja.
    Hooks.on("dnd5e.preApplyDamage", (actor, amount, updates, options) => {
      if (!options?.origin?.flags?.[ctx.MOD]?.applied) return true;
      globalThis.ui?.notifications?.info?.("La mazmorra ya ha aplicado esta tarjeta.");
      return false;
    });
  }
  return { clientInit, attackWith, attackResult, onAttackResult, onPostUse };
}
