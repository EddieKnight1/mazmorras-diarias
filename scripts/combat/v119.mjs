// v1.1.9 (backlog claude/backlog-1.1.9.md): armas arrojadizas (#4), PJ de mazmorra en combates ajenos y combate que ve el
// jugador (#13), público de las tiradas de una instancia (#8) y visión del espectador (#17).
//
// Quién hace qué:
//  - cliente del jugador: aviso antes de lanzar un arma, detección del lanzamiento, bloqueo de combatientes ajenos, combate
//    que se muestra, público de sus mensajes, visión de espectador;
//  - ejecutor (GM-Auto): registro de las armas lanzadas (flag del actor `thrown`), oferta de recogerlas al empezar el turno
//    del PJ, devolución al terminar el combate o al salir, aviso de combates sin escena.
// Correlación: las armas lanzadas, por actor + objeto + combate + ronda; los mensajes, por la escena de la instancia.

import * as P from "./pure.mjs";
import * as V119 from "../rules/v119.mjs";
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#5)
import { inDungeon, dungeonSceneOfActor } from "../dungeon/scope.mjs";
import { normalize, SETTING, MEMBER } from "../dungeon/state.mjs";
import * as V1111 from "../rules/v1111.mjs"; // v1.1.11 (#1, #2)

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * @param {{ MOD: string, addEvent: Function, say: Function, isPC: Function, turnKey: Function, combatApi: Function,
 *   net: Function, executorId: Function, isExecutor: Function }} ctx
 */
export function initV119(ctx) {
  const { MOD } = ctx;
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
  const request = (data, ms = 10000) => ctx.net?.()?.request?.("dg.combat", data, ms) ?? Promise.reject(new Error("sin red"));
  const note = (kind, data) => { request({ ...(data ?? {}), op: "pc-note", kind }).catch(() => {}); };
  const dgState = () => { try { return normalize(game.settings.get(MOD, SETTING)); } catch (err) { return null; } };
  const has = (props, k) => !!(props?.has?.(k) || (Array.isArray(props) && props.includes(k)));
  const itemOf = (activity) => activity?.item ?? activity?.parent?.parent ?? null;
  const tokenOfActor = (actor) => {
    const toks = actor?.getActiveTokens?.(true, true) ?? [];
    return toks.find((t) => t.parent?.id === canvas?.scene?.id) ?? toks[0] ?? null;
  };
  const boxOf = (t, size) => ({ x: t.x, y: t.y, w: (Number(t.width) || 1) * size, h: (Number(t.height) || 1) * size });

  /* ======================= 4: armas arrojadizas (cliente) ======================= */
  // v1.1.10 (#5, log del 11/12 11:29:03–14): tras «Lanzar», el uso se relanza; si entonces sale la ventana de cobertura y
  // ésta relanza otra vez, el aviso de arma arrojadiza ya está contestado (antes volvía a salir y la cobertura fallaba con
  // «el uso no se completó», en bucle). La decisión vale 30 s o hasta la tirada.
  const bypass = new Map(); // activity.uuid → ms de la decisión
  const BYPASS_MS = 30000;
  const rolledAt = new Map(); // activity.uuid → ms de la última tirada de ataque
  const qtyAtRoll = new Map(); // activity.uuid → cantidad antes de tirar

  async function relaunch(activity) {
    const item = itemOf(activity);
    const live = item?.actor?.items?.get?.(item?.id)?.system?.activities?.get?.(activity?.id) ?? activity;
    try { const r = await live.use(); return r !== false && r != null; } catch (err) { console.warn(`${MOD} | relanzar (arma arrojadiza)`, err); return false; }
  }

  /**
   * preUseActivity: antes de lanzar un arma arrojadiza, una ventana lo explica (decisión del usuario 11/12 10:44). Sin
   * unidades del arma, no se lanza (antes Yago lanzó dos veces las dagas con cantidad 0, log del 10/12 09:41:56).
   * @returns {false|undefined} false = se para el uso (se relanza si el jugador confirma)
   */
  function onPreUseThrown(activity) {
    try {
      if (game.user.isGM || activity?.type !== "attack") return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || item?.type !== "weapon" || !has(item.system?.properties, "thr")) return undefined;
      if (Date.now() - (bypass.get(activity.uuid) ?? 0) < BYPASS_MS) return undefined; // v1.1.10 (#5)
      const token = tokenOfActor(actor);
      const scene = token?.parent;
      if (!inDungeon(scene)) return undefined;
      const target = [...(game.user?.targets ?? [])].map((t) => t.document).find((t) => t?.parent?.id === scene.id && !ctx.isPC(t)) ?? null;
      const size = scene.grid?.size ?? 100, dist = scene.grid?.distance ?? 5;
      const distFt = target ? P.tokenGapFt(boxOf(token, size), boxOf(target, size), size, dist) : null;
      const reachFt = Number(item.system?.range?.reach) || (has(item.system?.properties, "rch") ? 10 : 5);
      const lastMode = item.flags?.dnd5e?.last?.[activity.id]?.attackMode ?? null;
      if (!V119.willThrow({ thrownProp: true, distFt, reachFt, autoMode: S("autoAttackMode", true) !== false, lastMode })) return undefined;
      const qty = Number(item.system?.quantity) || 0;
      if (qty <= 0) {
        ui.notifications.warn(`${item.name}: no te queda ninguna para lanzar (están en el suelo). No se gasta tu acción.`);
        note("thrown-empty", { pc: actor.name, item: item.name, qty });
        return false;
      }
      const inReach = distFt != null && distFt <= reachFt + 0.01;
      const far = distFt != null && !inReach ? `${target.name} está a ${Math.round(distFt)} ft, fuera de tu alcance cuerpo a cuerpo (${reachFt} ft). ` : "";
      foundry.applications.api.DialogV2.wait({ window: { title: "Lanzar un arma" }, rejectClose: false,
        content: `<p>${esc(far)}Vas a <b>lanzar ${esc(item.name)}</b>: es un <b>ataque a distancia</b>.</p>
          <p>El arma se queda en el suelo. Puedes recogerla en tu <b>siguiente turno</b> gastando tu <b>acción</b>; si no, la recuperas al <b>terminar el combate</b>.</p>
          <p>Si prefieres no lanzarla, cancela y acércate al objetivo para atacar cuerpo a cuerpo (no se gasta nada).</p>`,
        // v1.1.10 (pendiente de la 1.1.9 #4): con el objetivo al alcance, botón para atacar cuerpo a cuerpo sin lanzarla.
        buttons: [{ action: "throw", label: `Lanzar ${item.name}`, default: true }, ...(inReach ? [{ action: "melee", label: "Atacar cuerpo a cuerpo" }] : []), { action: "cancel", label: "Cancelar" }] })
        .then(async (choice) => {
          note("thrown-confirm", { pc: actor.name, item: item.name, decision: choice === "throw" ? "lanzar" : choice === "melee" ? "cuerpo a cuerpo" : "cancelar", distFt: distFt != null ? Math.round(distFt) : null, qty });
          if (choice === "melee") {
            try { item.updateSource({ [`flags.dnd5e.last.${activity.id}.attackMode`]: has(item.system?.properties, "two") ? "twoHanded" : "oneHanded" }); } catch (err) { /* solo local */ }
            bypass.set(activity.uuid, Date.now());
            const okM = await relaunch(activity);
            if (!okM) setTimeout(() => { if ((rolledAt.get(activity.uuid) ?? 0) < Date.now() - 25000) ui.notifications.warn(`${item.name}: no se llegó a atacar. No se gasta tu acción.`); }, 25000);
            return;
          }
          if (choice !== "throw") return;
          const at = Date.now();
          bypass.set(activity.uuid, at);
          const ok = await relaunch(activity);
          // v1.1.10 (#5): si el uso se paró (p. ej. en la ventana de cobertura), se espera a ver si la tirada llega.
          if (!ok) setTimeout(() => { if ((rolledAt.get(activity.uuid) ?? 0) < at) ui.notifications.warn(`${item.name}: no se llegó a lanzar. No se gasta tu acción.`); }, 25000);
        }).catch(() => {});
      return false;
    } catch (err) {
      console.warn(`${MOD} | arma arrojadiza`, err);
      return undefined;
    }
  }

  /** preRollAttack: cantidad antes de tirar (dnd5e la baja al lanzar). */
  function onPreRollThrown(config) {
    try {
      const a = config?.subject;
      const item = itemOf(a);
      if (game.user.isGM || item?.type !== "weapon" || !has(item.system?.properties, "thr")) return;
      qtyAtRoll.set(a.uuid, { qty: Number(item.system?.quantity) || 0, at: Date.now() });
    } catch (err) { /* nada */ }
  }

  /** rollAttack: si el modo fue de lanzar, el ejecutor lo apunta (para recogerla o devolverla). */
  function onRolledThrown(rolls, data) {
    try {
      const a = data?.subject;
      if (a?.uuid) { rolledAt.set(a.uuid, Date.now()); bypass.delete(a.uuid); } // v1.1.10 (#5)
      const item = itemOf(a);
      const actor = a?.actor ?? item?.actor;
      if (game.user.isGM || !actor?.isOwner || actor.type !== "character" || item?.type !== "weapon") return;
      const mode = (Array.isArray(rolls) ? rolls[0] : rolls)?.options?.attackMode ?? null;
      if (!/^thrown/.test(String(mode ?? ""))) return;
      if (!inDungeon(tokenOfActor(actor)?.parent)) return;
      const q = qtyAtRoll.get(a.uuid);
      qtyAtRoll.delete(a.uuid);
      request({ op: "v119-thrown", actorUuid: actor.uuid, itemId: item.id, qtyBefore: q && Date.now() - q.at < 60000 ? q.qty : null }).catch(() => {});
    } catch (err) { /* nada */ }
  }

  /* ======================= 4: armas arrojadizas (ejecutor) ======================= */
  const thrownOf = (actor) => list(actor?.getFlag?.(MOD, "thrown"));
  const setThrown = (actor, entries) => (entries.length ? actor.setFlag(MOD, "thrown", entries) : actor.unsetFlag(MOD, "thrown"));
  const combatOfActor = (actor) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.actor?.id === actor.id)) ?? null;

  async function execThrown(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    if (!actor?.testUserPermission?.(user, "OWNER")) return { ok: false };
    const item = actor.items.get(data.itemId);
    if (!item) return { ok: false };
    // dnd5e baja la cantidad al tirar; puede llegar un poco después que la petición.
    let now = Number(item.system?.quantity) || 0;
    const before = Number(data.qtyBefore);
    if (Number.isFinite(before) && now >= before) { await new Promise((r) => setTimeout(r, 1200)); now = Number(actor.items.get(item.id)?.system?.quantity) || 0; }
    const n = Number.isFinite(before) ? Math.max(0, before - now) : 1;
    if (!n) { await ctx.addEvent({ type: "pc-thrown", pc: actor.name, item: item.name, n: 0, note: "la cantidad no bajó: no hay nada que recoger" }); return { ok: true }; }
    const combat = combatOfActor(actor);
    const entry = { id: foundry.utils.randomID(), itemId: item.id, name: item.name, n, combatId: combat?.id ?? null, round: combat?.round ?? 0, pickable: true, at: Date.now() };
    await setThrown(actor, [...thrownOf(actor), entry]);
    await ctx.addEvent({ type: "pc-thrown", pc: actor.name, item: item.name, n, combat: entry.combatId, round: entry.round, qtyNow: now });
    const scene = tokenOfActor(actor)?.parent ?? null;
    await ctx.say(scene, `<p><i>${esc(actor.name)} lanza ${esc(item.name)}: se queda en el suelo. Puede recogerla en su próximo turno (gasta la acción) y, si no, la recupera al terminar el combate.</i></p>`);
    return { ok: true };
  }

  /**
   * Devuelve las armas lanzadas (las de un combate, o todas).
   * v1.1.10 (#5, log del 11/12 11:22 y 11:24): al terminar un combate llegan `combatEnd` y `deleteCombat` casi a la vez y
   * las dos devolvían lo mismo (las jabalinas de Darian pasaron de 3 a 5). Ahora las devoluciones de un actor van en fila y
   * cada entrada se marca como devuelta antes de tocar la cantidad.
   */
  const returnQueue = new Map(); // actorId → Promise
  const returnedIds = new Set(); // id de entrada ya devuelta
  function returnThrown(actor, opts = {}) {
    if (!actor) return Promise.resolve([]);
    const job = (returnQueue.get(actor.id) ?? Promise.resolve()).then(() => returnThrownNow(actor, opts)).catch(() => []);
    returnQueue.set(actor.id, job);
    return job;
  }
  async function returnThrownNow(actor, { combatId = null, why = "fin del combate" } = {}) {
    const all = thrownOf(actor);
    const back = V1110.thrownToReturn(all, { combatId, returned: returnedIds });
    if (!back.length) return [];
    const done = [];
    for (const e of back) returnedIds.add(e.id);
    for (const e of back) {
      const it = actor.items.get(e.itemId);
      if (!it) continue;
      await it.update({ "system.quantity": (Number(it.system?.quantity) || 0) + (Number(e.n) || 1) }, { [MOD]: { v119: "thrown-return" } });
      done.push(`${e.name} ×${e.n}`);
    }
    await setThrown(actor, all.filter((e) => !back.includes(e)));
    await ctx.addEvent({ type: "pc-thrown-recovered", pc: actor.name, items: done, why });
    return done;
  }

  /** Al empezar el turno de un PJ (ejecutor): si tiene armas lanzadas en una ronda anterior, se le ofrece recogerlas. */
  async function pcTurnStart(combat, cbt) {
    const actor = cbt?.actor;
    if (!actor || actor.type !== "character") return;
    const all = thrownOf(actor);
    const { pick } = V119.thrownPickup(all, { combatId: combat.id, round: combat.round });
    if (!pick.length) return;
    const names = pick.map((e) => `${e.name}${e.n > 1 ? ` ×${e.n}` : ""}`).join(", ");
    const owner = game.users.find((u) => !u.isGM && u.active && actor.testUserPermission(u, "OWNER")) ?? null;
    const ans = owner ? await ctx.combatApi()?.prompts?.ask?.({ userId: owner.id, kind: "thrown", title: "Recoger armas", timeoutMs: 30000,
      html: `<p>Tienes en el suelo: <b>${esc(names)}</b>.</p><p>¿Las recoges ahora? <b>Gasta tu acción</b> de este turno. Si no, las recuperas al terminar el combate.</p>`,
      buttons: [{ id: "pick", label: "Recoger (gasta la acción)" }, { id: "no", label: "No" }] }) ?? { answered: false } : { answered: false };
    const yes = !!ans.answered && ans.button === "pick";
    if (yes) {
      for (const e of pick) {
        const it = actor.items.get(e.itemId);
        if (it) await it.update({ "system.quantity": (Number(it.system?.quantity) || 0) + (Number(e.n) || 1) }, { [MOD]: { v119: "thrown-pickup" } });
      }
      const eco = P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(combat), isTurn: true });
      await cbt.setFlag(MOD, "economy", { ...eco, actions: Math.max(1, Number(eco.actions) || 0) }).catch(() => {});
      await setThrown(actor, all.filter((e) => !pick.includes(e)));
    } else {
      await setThrown(actor, all.map((e) => (pick.includes(e) ? { ...e, pickable: false } : e)));
    }
    await ctx.addEvent({ type: yes ? "pc-thrown-pickup" : "pc-thrown-left", pc: actor.name, items: names, answered: !!ans.answered });
    if (yes) await ctx.say(cbt.token?.parent ?? null, `<p><i>${esc(actor.name)} recoge ${esc(names)} (gasta su acción).</i></p>`);
  }

  /* ======================= 13: combates ajenos ======================= */
  const executorUserId = () => { try { return ctx.executorId?.() ?? null; } catch (err) { return null; } };

  /** preCreateCombatant (en quien crea el combatiente): un PJ de una mazmorra no entra en un combate ajeno. */
  function onPreCreateCombatant(cbt, data, options, userId) {
    try {
      if (userId !== game.user.id) return undefined;
      const actor = cbt.actor ?? game.actors.get(data?.actorId) ?? null;
      if (!actor || actor.type !== "character") return undefined;
      const pcScene = dungeonSceneOfActor(actor, game.scenes);
      const combat = cbt.parent;
      const combatSceneId = combat?._source?.scene ?? combat?.scene?.id ?? null;
      const v = V119.foreignCombatantVerdict({ pcSceneId: pcScene?.id ?? null, combatSceneId, userIsGM: game.user.isGM, userIsExecutor: game.user.id === executorUserId() });
      if (v.block) {
        const msg = `${actor.name} está en una mazmorra diaria: no entra en ese combate (no es el de su mazmorra).`;
        if (ctx.isExecutor?.()) ctx.addEvent({ type: "foreign-combatant-blocked", pc: actor.name, combat: combat?.id ?? null, combatScene: combatSceneId, why: v.why });
        else { ui.notifications.warn(msg); note("foreign-combatant", { pc: actor.name, combat: combat?.id ?? null, combatScene: combatSceneId, why: v.why }); }
        return false;
      }
      if (v.warn) ui.notifications.warn(`${actor.name} está ahora en una mazmorra diaria (${pcScene?.name ?? "?"}). Lo añades a tu combate porque eres GM.`);
    } catch (err) { console.warn(`${MOD} | combatiente ajeno`, err); }
    return undefined;
  }

  /** Cliente: al empezar el turno de MI PJ en el combate de mi mazmorra, la barra de combate muestra ese combate. */
  function showOwnCombat(combat, changes) {
    try {
      if (game.user.isGM || !("turn" in (changes ?? {}) || "round" in (changes ?? {}))) return;
      if (!combat?.getFlag?.(MOD, "encounter")) return;
      const a = combat.combatant?.actor;
      if (!a || a.type !== "character" || !a.isOwner) return;
      const viewed = game.combat ?? null;
      if (viewed?.id === combat.id) return;
      note("combat-viewed", { pc: a.name, viewed: viewed?.id ?? null, viewedScene: viewed?.scene?.name ?? (viewed ? "sin escena" : null), instance: combat.id });
      if (typeof ui.combat?.initialize === "function") ui.combat.initialize({ combat, render: true });
      else if (ui.combat && "viewed" in ui.combat) { try { ui.combat.viewed = combat; } catch (err) { /* solo lectura */ } ui.combat.render?.(); }
      ui.notifications.info(`Es tu turno (${a.name}). Termínalo con el botón del combate de tu mazmorra.`);
    } catch (err) { /* nada */ }
  }

  /** Ejecutor: un combate sin escena (o activo fuera) se ve también dentro de las mazmorras. Aviso una vez por combate. */
  const foreignNoted = new Set();
  function noteForeignCombat(combat) {
    try {
      if (!ctx.isExecutor?.() || !combat || combat.getFlag(MOD, "encounter") || foreignNoted.has(combat.id)) return;
      const sceneId = combat._source?.scene ?? combat.scene?.id ?? null;
      const dungeonPcs = combat.combatants.filter((c) => c.actor?.type === "character" && dungeonSceneOfActor(c.actor, game.scenes)).map((c) => c.name);
      if (sceneId && !dungeonPcs.length) return;
      foreignNoted.add(combat.id);
      ctx.addEvent({ type: "foreign-combat", combat: combat.id, scene: sceneId ? game.scenes.get(sceneId)?.name ?? sceneId : null, combatants: combat.combatants.map((c) => c.name).slice(0, 10), dungeonPcs,
        why: !sceneId ? "combate sin escena: se muestra en todas las escenas, también en las mazmorras" : "tiene PJ que están en una mazmorra" });
      const gms = game.users.filter((u) => u.isGM && u.active && u.id !== game.user.id).map((u) => u.id);
      const text = !sceneId ? `Hay un combate sin escena (${combat.combatants.map((c) => c.name).slice(0, 3).join(", ")}): los jugadores de las mazmorras lo ven en su barra de combate. Vincúlalo a su escena o termínalo.`
        : `El combate de ${game.scenes.get(sceneId)?.name ?? "otra escena"} tiene PJ que están en una mazmorra diaria (${dungeonPcs.join(", ")}).`;
      for (const id of gms) ctx.notice?.(id, text);
    } catch (err) { /* nada */ }
  }

  /* ======================= 8: público de las tiradas ======================= */

  /** Partida de una escena de instancia y su público (miembros que no han salido, espectadores, GM). */
  function audienceOfScene(sceneId) {
    const scene = sceneId ? game.scenes.get(sceneId) : null;
    const runId = scene?.getFlag?.(MOD, "instance");
    if (!runId) return null;
    const run = dgState()?.runs?.[runId];
    if (!run) return null;
    return { members: list(run.members).filter((m) => m.status !== MEMBER.EXITED).map((m) => m.userId), spectators: list(run.spectators), gms: game.users.filter((u) => u.isGM).map((u) => u.id) };
  }

  function sceneOfMessage(msg, data) {
    const f = data?.flags?.[MOD]?.scene ?? msg.flags?.[MOD]?.scene;
    if (f) return f;
    const sp = data?.speaker ?? msg.speaker ?? {};
    if (sp.scene && game.scenes.get(sp.scene)?.getFlag?.(MOD, "instance")) return sp.scene;
    const actor = sp.actor ? game.actors.get(sp.actor) : null;
    return actor ? dungeonSceneOfActor(actor, game.scenes)?.id ?? null : null;
  }

  /** preCreateChatMessage (en quien crea el mensaje): los mensajes de una instancia, solo para su público. */
  function onPreCreateMessage(msg, data, options, userId) {
    try {
      if (userId !== game.user.id) return;
      const sceneId = sceneOfMessage(msg, data);
      const aud = sceneId ? audienceOfScene(sceneId) : null;
      const ids = V119.instanceAudience({ enabled: S("dgRollAudience", true) !== false, inInstance: !!aud, ...(aud ?? {}),
        whisper: list(data?.whisper ?? msg.whisper), blind: !!(data?.blind ?? msg.blind) });
      if (ids) msg.updateSource({ whisper: ids });
    } catch (err) { /* nada */ }
  }

  /* ======================= 17: visión del espectador ======================= */
  const spectatingRun = () => {
    if (game.user.isGM) return null;
    const s = dgState();
    return s ? Object.values(s.runs).find((r) => r.sceneId && list(r.spectators).includes(game.user.id)) ?? null : null;
  };

  // v1.1.10 (#1): en Foundry 14 el token tiene `_isVisionSource` y `_isFogExplorationSource`; el espectador necesita los dos
  // (ver y descubrir la niebla). Sin permisos sobre los PJ: el parche solo actúa en su navegador.
  const spectatorPcToken = (doc) => {
    const run = spectatingRun();
    if (!run || doc?.parent?.id !== run.sceneId || !canvas?.visibility?.tokenVision) return false;
    if (!doc.sight?.enabled) return false;
    return doc.getFlag?.(MOD, "runPc") === run.id || list(run.members).some((m) => m.tokenId === doc.id && m.status !== MEMBER.EXITED);
  };
  const visionPatch = { vision: "no disponible", fog: "no disponible" };
  function installSpectatorVision() {
    const proto = foundry.canvas?.placeables?.Token?.prototype ?? globalThis.Token?.prototype;
    if (!proto || typeof proto._isVisionSource !== "function") return "no disponible";
    const wrap = (name, extra = () => true) => {
      if (typeof proto[name] !== "function") return "no disponible";
      const orig = proto[name];
      proto[name] = function (...args) {
        const r = orig.apply(this, args);
        if (r) return r;
        try { return spectatorPcToken(this.document) && extra(this) ? true : r; } catch (err) { return r; }
      };
      return "ok";
    };
    visionPatch.vision = wrap("_isVisionSource", (t) => !!t.hasSight);
    visionPatch.fog = wrap("_isFogExplorationSource");
    Hooks.on("canvasReady", () => { if (spectatingRun()) refreshSpectatorVision("canvasReady"); });
    return visionPatch.vision;
  }

  /**
   * v1.1.10 (#1): vuelve a preparar la visión del espectador (al cargar la escena y cada vez que cambia lo que mira en el
   * estado: `dg.view` puede llegar antes que el ajuste del mundo). Deja una traza `spectate-view` una vez por escena.
   * @param {string} why
   */
  let lastSpectated = null;
  const traced = new Set();
  function refreshSpectatorVision(why) {
    try {
      if (game.user.isGM || !globalThis.canvas?.ready) return;
      const run = spectatingRun();
      const now = run ? `${run.id}|${run.sceneId}` : null;
      const changed = now !== lastSpectated;
      lastSpectated = now;
      if (!changed && why !== "canvasReady") return;
      if (!run && !changed) return;
      for (const t of canvas.tokens?.placeables ?? []) t.initializeVisionSource?.();
      canvas.perception?.update?.({ initializeVision: true, refreshVision: true, refreshLighting: true });
      if (!run || canvas.scene?.id !== run.sceneId) return;
      setTimeout(() => {
        const key = `${run.id}|${canvas.scene?.id}`;
        if (traced.has(key)) return;
        traced.add(key);
        const sources = canvas.effects?.visionSources?.size ?? null;
        const pcs = (canvas.tokens?.placeables ?? []).filter((t) => spectatorPcToken(t.document)).map((t) => t.name);
        const shown = (canvas.tokens?.placeables ?? []).filter((t) => t.visible); // v1.1.18 (#15)
        const data = { pcsVisible: shown.filter((t) => t.actor?.type === "character").length, othersVisible: shown.filter((t) => t.actor && t.actor.type !== "character").length, step: "spectate-view", scene: canvas.scene?.name ?? null, why, vision: visionPatch.vision, fog: visionPatch.fog,
          tokenVision: !!canvas.visibility?.tokenVision, pcs, sources };
        ctx.net?.()?.request?.("dg.trace", data).catch(() => {});
        if (sources === 0 && pcs.length) ctx.net?.()?.request?.("dg.trace", { ...data, step: "spectate-vision-empty" }).catch(() => {});
      }, 1500);
    } catch (err) { /* solo visión */ }
  }

  /* ======================= v1.1.11 (#2): indicador discreto para los que juegan ======================= */
  function refreshSpectatorBadge() {
    try {
      if (game.user.isGM || !globalThis.document?.body) return;
      const s = dgState();
      const names = Object.fromEntries(game.users.map((u) => [u.id, u.name]));
      const b = V1111.spectatorBadge({ runs: Object.values(s?.runs ?? {}), userId: game.user.id, memberExited: MEMBER.EXITED, names });
      let el = document.getElementById("dg-spectator-badge");
      if (!b.show) { el?.remove(); return; }
      if (!el) {
        el = document.createElement("div");
        el.id = "dg-spectator-badge";
        el.className = "dg-spectator-badge";
        document.body.appendChild(el);
      }
      el.innerHTML = `<i class="fas fa-eye"></i> ${b.text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])}`;
      el.title = b.title;
    } catch (err) { /* solo indicador */ }
  }

  /* v1.1.11 (#1): en el navegador del espectador, traza de las primeras tiradas que le llegan (si las ve y si hay Dice So Nice). */
  const rollSeen = new Map(); // runId → n
  function onSpectatorMessage(msg) {
    try {
      const run = spectatingRun();
      if (!run || !msg?.rolls?.length) return;
      const n = rollSeen.get(run.id) ?? 0;
      if (n >= 3) return;
      rollSeen.set(run.id, n + 1);
      ctx.net?.()?.request?.("dg.trace", { step: "spectate-roll-seen", run: run.id, visible: !!msg.visible, whisperHasMe: list(msg.whisper).includes(game.user.id), whispered: list(msg.whisper).length,
        blind: !!msg.blind, author: msg.author?.name ?? msg.user?.name ?? null, dsn: !!game.modules.get("dice-so-nice")?.active }).catch(() => {});
    } catch (err) { /* nada */ }
  }

  /* ======================= montaje ======================= */
  function clientInit() {
    Hooks.on("updateSetting", (setting) => { if (setting?.key === `${MOD}.${SETTING}`) refreshSpectatorBadge(); }); // v1.1.11 (#2)
    Hooks.on("createChatMessage", (msg) => onSpectatorMessage(msg)); // v1.1.11 (#1)
    setTimeout(() => refreshSpectatorBadge(), 3000);
    Hooks.on("dnd5e.preRollAttack", (config) => onPreRollThrown(config));
    Hooks.on("dnd5e.rollAttack", (rolls, data) => onRolledThrown(rolls, data));
    Hooks.on("preCreateCombatant", (cbt, data, options, userId) => onPreCreateCombatant(cbt, data, options, userId));
    Hooks.on("updateCombat", (combat, changes) => showOwnCombat(combat, changes));
    Hooks.on("preCreateChatMessage", (msg, data, options, userId) => onPreCreateMessage(msg, data, options, userId));
    const vision = installSpectatorVision();
    if (vision !== "ok" && !globalThis.__MAZMORRA_TEST__) console.warn(`${MOD} | visión del espectador: ${vision}`);
  }

  function executorHooks() {
    Hooks.on(`${MOD}.combatEnd`, async ({ combat }) => {
      if (!ctx.isExecutor?.() || !combat) return;
      for (const c of combat.combatants) if (c.actor?.type === "character") await returnThrown(c.actor, { combatId: combat.id }).catch(() => {});
    });
    Hooks.on("deleteCombat", async (combat) => {
      if (!ctx.isExecutor?.() || !combat?.getFlag?.(MOD, "encounter")) return;
      for (const c of combat.combatants) if (c.actor?.type === "character") await returnThrown(c.actor, { combatId: combat.id, why: "combate borrado" }).catch(() => {});
    });
    for (const h of ["createCombat", "updateCombat", "createCombatant"]) Hooks.on(h, (doc) => noteForeignCombat(doc?.documentName === "Combatant" ? doc.parent : doc));
    setTimeout(() => { for (const c of game.combats) noteForeignCombat(c); }, 5000);
  }

  async function handle(user, data) {
    if (data.op === "v119-thrown") return execThrown(user, data);
    return { ok: false };
  }

  return { clientInit, executorHooks, handle, onPreUseThrown, pcTurnStart, returnThrown, spectatingRun, refreshSpectatorVision, visionPatch };
}
