// Ciclo de partida (PoC 6, v0.6.0): ajustes, hooks, API y lado cliente.
// main.mjs llama a initDungeon(core) en el hook "init".
// v0.6.1: recompensas (ajuste dgRewards y ventana "Mazmorra: recompensas") y tablas de loot.
// v0.6.2: salidas: acción FLEE (hook dnd5e.preUseActivity), gracias por desconexión (ajustes dgGraceRunSec y
//         dgGraceLobbySec), expulsión (dg.kick) y buzón al cargar (dg.mailbox).
// v0.7.0: core.ext.net (peticiones de combate dg.combat desde scripts/combat/).

import { migrationDone } from "../migrate.mjs";
import { SETTING, PHASE, MEMBER, emptyState, Store, membershipOf, todayUtc, dailyCfg, dailyKey, playedToday, playsToday } from "./state.mjs";
import { Net, DgError } from "./net.mjs";
import { Executor } from "./executor.mjs";
import { DungeonSelectApp } from "./ui/select-app.mjs";
import { RewardsConfigApp } from "./ui/rewards-config.mjs";
import { completionStatus, aliveHostiles } from "./completion.mjs";
import { installMacros, show, ask } from "./testkit.mjs";
import { templateScenes } from "./instance.mjs";
import { SETTING_REWARDS, mergeConfig, weightTable, shareOf, coinsText, TOTAL_WEIGHT } from "./rewards.mjs";
import { ensureLootTables, simulateLevel, drawLoot } from "./loot.mjs";
import { fleeFlow, onPreUseActivity } from "./flee-item.mjs";
import { initLootVoteClient, openSceneLoot } from "./ui/loot-ui.mjs"; // v1.1.0

export function initDungeon(baseCore) {
  let clientSync = null; // v0.6.1.1: se define en "ready"
  let lootClient = null; // v1.1.0: ventana del reparto
  const core = { ...baseCore, game: () => game };
  const MOD = core.MOD;
  // v0.6.1: main.mjs no cambia en esta versión; la versión real es la de module.json.
  // v1.1.6 (#14): la versión del CÓDIGO cargado (main.mjs) viaja en cada petición; la del manifiesto puede ser más nueva
  // que el código que tiene en caché un navegador sin recargar.
  core.CODE_VERSION ??= core.VERSION;
  core.VERSION = game.modules.get(MOD)?.version ?? core.VERSION;
  const store = new Store(core);
  const net = new Net(core);
  const executor = new Executor(core, store, net);
  DungeonSelectApp.ctx = { core, store, net };
  core.ext.instanceSceneOf = (actorId) => executor.instanceSceneOf(actorId);
  // v0.7.0: el combate (scripts/combat/) usa la misma red para sus peticiones al ejecutor y el estado de las partidas.
  core.ext.net = net;
  core.ext.store = store;
  const rewardsCfg = () => mergeConfig(game.settings.get(MOD, SETTING_REWARDS) ?? {});
  RewardsConfigApp.ctx = {
    core,
    regenerate: () => (executor.active ? executor.ensureLoot("botón Regenerar", { regenerate: true }) : ensureLootTables(core, rewardsCfg(), { regenerate: true }))
  };

  /* ---------- ajustes ---------- */
  const reg = (key, data) => game.settings.register(MOD, key, { scope: "world", config: true, ...data });
  game.settings.register(MOD, SETTING, {
    scope: "world", config: false, type: Object, default: emptyState(),
    // v0.6.1.1: además de repintar la ventana, el cliente comprueba si debe entrar en su instancia (no depende solo de dg.view).
    onChange: () => { DungeonSelectApp.refresh(); clientSync?.("estado"); }
  });
  reg("dgTemplateFolder", {
    name: "Mazmorra diaria: carpeta de plantillas", hint: "Ruta de la carpeta de escenas, separada por /. Cada plantilla necesita una región INICIO.",
    type: String, default: "Encuentros/Plantillas diarias", onChange: () => executor.active && executor.refreshTemplates()
  });
  reg("dgInstanceFolder", { name: "Mazmorra diaria: carpeta de instancias", type: String, default: "Instancias de mazmorra" });
  // v1.0.0: partidas diarias configurables
  const applyDaily = () => {
    try {
      dailyCfg.perDay = Math.max(0, Number(game.settings.get(MOD, "dgRunsPerDay")) || 0);
      dailyCfg.by = game.settings.get(MOD, "dgDailyBy") === "actor" ? "actor" : "user";
      const tz = String(game.settings.get(MOD, "dgDayTimezone") || "").trim() || "UTC";
      try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); dailyCfg.tz = tz; } catch (err) { dailyCfg.tz = "UTC"; console.warn(`${MOD} | zona horaria no válida: ${tz} (se usa UTC)`); }
    } catch (err) { /* aún sin registrar */ }
    DungeonSelectApp.refresh?.();
  };
  reg("dgRunsPerDay", {
    name: "Mazmorra diaria: partidas por día", hint: "Cuántas mazmorras puede hacer cada jugador (o personaje) al día. 0 = sin límite.",
    type: Number, default: 1, range: { min: 0, max: 20, step: 1 }, onChange: applyDaily
  });
  reg("dgDailyBy", {
    name: "Mazmorra diaria: el límite cuenta por", hint: "Jugador: el usuario de Foundry (cambiar de personaje no da más partidas). Personaje: cada personaje tiene sus partidas.",
    type: String, default: "user", choices: { user: "Jugador (usuario)", actor: "Personaje" }, onChange: applyDaily
  });
  reg("dgDayTimezone", {
    name: "Mazmorra diaria: zona horaria del cambio de día", hint: "El día empieza a medianoche en esta zona horaria (nombre IANA, p. ej. Europe/Madrid). UTC = como en la 0.x.",
    type: String, default: "Europe/Madrid", onChange: applyDaily
  });
  applyDaily();
  reg("dgMaxRunning", {
    name: "Mazmorras simultáneas en ejecución", hint: "Escena clonada y PJ entrando o dentro (las salas abiertas no cuentan). 0 = sin límite.",
    type: Number, default: 3, range: { min: 0, max: 20, step: 1 }
  });
  reg("dgMaxPlayers", {
    name: "Máximo de jugadores por sala", hint: "Mínimo 2. INICIO de cada plantilla debe tener sitio para todos.",
    type: Number, default: 5, range: { min: 2, max: 10, step: 1 }, onChange: () => executor.active && executor.refreshTemplates()
  });
  reg("dgArrivalTimeoutSec", {
    name: "Plazo de llegada a INICIO (s)", hint: "Tiempo para que cada jugador cargue el mapa. Quien no llega sale de la mazmorra.",
    type: Number, default: 120, range: { min: 15, max: 600, step: 5 }
  });
  // v0.6.0.1: escena a la que vuelve cada jugador al salir (al terminar, al no llegar a tiempo o si algo falla).
  const sceneChoices = Object.fromEntries((game.data.scenes ?? [])
    .filter((s) => !s.flags?.[MOD]?.instance)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }))
    .map((s) => [s._id, s.name]));
  reg("dgReturnScene", {
    name: "Escena de retorno al salir de la mazmorra",
    hint: "Adónde se lleva a cada jugador al salir (fin, plazo de llegada, cierre o error). Si la escena no existe, la escena activa. Las escenas nuevas aparecen en la lista tras recargar.",
    type: String, default: "",
    choices: { "": "La escena desde la que entró", none: "No mover (Foundry decide al borrar la instancia)", ...sceneChoices }
  });
  reg("dgSpendOnNoArrival", { name: "Gastar la partida a quien no llega a INICIO", type: Boolean, default: false });
  // v1.1.0 (punto 19): reparto Necesidad / Codicia / Paso.
  reg("dgRollWindowSec", { name: "Plazo del reparto de objetos (s)", hint: "Fuera de SOLO, los PJ con derecho votan Necesidad, Codicia o Paso por cada objeto. Al vencer (o cuando votan todos) se resuelve; sin voto cuenta como Paso.", type: Number, default: 300, range: { min: 30, max: 900, step: 30 } });
  // v0.6.2: gracias por desconexión.
  reg("dgGraceRunSec", {
    name: "Gracia por desconexión con la mazmorra en marcha (s)",
    hint: "Tiempo que se espera a un jugador desconectado dentro de la mazmorra antes de sacarlo. Al vencer, sale y gasta la partida (sin recompensas).",
    type: Number, default: 120, range: { min: 15, max: 1800, step: 15 }
  });
  reg("dgGraceLobbySec", {
    name: "Gracia por desconexión en la sala (s)",
    hint: "Tiempo que se espera en una sala abierta (LOBBY). Al vencer: si es el creador, la sala se cancela; si es otro miembro, sale de la sala. No gasta.",
    type: Number, default: 120, range: { min: 15, max: 1800, step: 15 }
  });
  reg("dgAutoDifficulty", {
    name: "Dificultad automática por nivel del grupo", hint: "Tramos nivel:dificultad de la sala (0 Baja = un nivel menos que el mapa, 1 Moderada = como el mapa, 2 Difícil = uno más, 3 Muy difícil = dos más). Ej.: 1-2:1, 3-20:2",
    type: String, default: "1-2:1, 3-20:2"
  });
  // v0.6.1: recompensas (derechos, dinero, loot). Solo lo editado en la ventana; el resto, de rules/loot-rules.js.
  game.settings.register(MOD, SETTING_REWARDS, { scope: "world", config: false, type: Object, default: {} });
  game.settings.registerMenu(MOD, "dgRewardsMenu", {
    name: "Mazmorra diaria: recompensas y loot", label: "Configurar", icon: "fas fa-coins", restricted: true, type: RewardsConfigApp,
    hint: "Derechos por tipo de PJ, factor de XP por dificultad y nivel, fórmula de dinero, límite de bagatela, compendio, probabilidades de rareza por tramo y botón \"Regenerar tablas\"."
  });

  /* ---------- hooks (todas las cuentas) ---------- */
  Hooks.once("ready", () => {
    net.listen();
    net.serve((type, userId, data, via, v) => executor.handle(type, userId, data, via, v));

    // Cliente: avisos del ejecutor.
    // v0.6.1.1: la escena puede tardar en llegar al cliente; se espera hasta 10 s. Cada paso deja una traza en el
    // registro del ejecutor (dg-request "dg.trace") para diagnosticar por qué un jugador no entra.
    net.on("dg.view", async (msg) => {
      let sc = game.scenes.get(msg.sceneId);
      for (let i = 0; !sc && i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); sc = game.scenes.get(msg.sceneId); }
      const inst = !!sc?.getFlag(MOD, "instance");
      if (inst) trace("view-received", { scene: sc?.name ?? msg.sceneId, found: !!sc, viewing: canvas?.scene?.name ?? null });
      if (!sc) return trace("view-scene-missing", { sceneId: msg.sceneId });
      if (inst) DungeonSelectApp.closeIfOpen(); // v0.6.0.5: al entrar, fuera la ventana
      if (canvas?.scene?.id === sc.id) reportArrival(sc, "dg.view");
      else viewInstance(sc, "dg.view");
    });
    clientSync = (why) => {
      try {
        const s = store.get();
        for (const run of Object.values(s.runs)) {
          if (!run.sceneId) continue;
          const me = run.members.find((m) => m.userId === game.user.id);
          const entering = run.phase === PHASE.STARTING && me?.status === MEMBER.ENTERING;
          // v0.6.2: al volver a conectarse dentro de la gracia, de vuelta a la instancia (solo al cargar).
          const back = why === "arranque" && me?.status === MEMBER.ARRIVED && (run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING);
          if (!entering && !back) continue;
          const sc = game.scenes.get(run.sceneId);
          if (!sc) continue;
          DungeonSelectApp.closeIfOpen();
          if (canvas?.scene?.id === sc.id) reportArrival(sc, why);
          else viewInstance(sc, why);
        }
        // v1.1.9 (#17): espectador. Al cargar, de vuelta a la partida que mira; si la partida termina (o deja de mirar) y
        // sigue en una instancia que no es suya, a la escena activa.
        if (!game.user.isGM) {
          core.refreshSpectator?.(why); // v1.1.10 (#1): la visión del espectador sigue al estado, no solo a canvasReady
          const spec = Object.values(s.runs).find((r) => r.sceneId && (r.spectators ?? []).includes(game.user.id));
          const here = canvas?.scene ?? null;
          if (spec) {
            const sc = game.scenes.get(spec.sceneId);
            if (sc && here?.id !== sc.id && why === "arranque") viewInstance(sc, "espectador");
          } else if (!here || here.getFlag(MOD, "instance")) {
            const runId = here?.getFlag(MOD, "instance") ?? null;
            const mine = runId && s.runs[runId]?.members?.some((m) => m.userId === game.user.id && m.status !== MEMBER.EXITED);
            const back = game.scenes.active;
            if (!mine && back && back.id !== here?.id && !back.getFlag(MOD, "instance")) Promise.resolve(back.view()).catch(() => {});
          }
        }
      } catch (err) {
        console.error(`${MOD} | clientSync`, err);
      }
    };
    setTimeout(() => clientSync("arranque"), 1000);
    net.on("dg.notice", (msg) => ui.notifications?.[msg.level === "warn" ? "warn" : msg.level === "error" ? "error" : "info"](msg.text, { permanent: msg.level !== "info" }));
    net.on("dg.open-ui", () => DungeonSelectApp.open());
    // v1.1.10 (#1): el ejecutor ha copiado la niebla del creador de la sala al espectador.
    // v1.1.11 (#2b): el ejecutor pide al creador de la sala que guarde su exploración (para copiarla al espectador).
    net.on("dg.fog-save", (msg) => { try { if (canvas?.scene?.id === msg.sceneId) Promise.resolve(canvas.fog?.save?.() ?? canvas.fog?.commit?.()).catch(() => {}); } catch (err) { /* sin lienzo */ } });
    net.on("dg.fog-reload", (msg) => { try { if (canvas?.scene?.id === msg.sceneId) Promise.resolve(canvas.fog?.load?.()).catch(() => {}); } catch (err) { /* sin lienzo */ } });
    // v1.1.0 (punto 19): ventana del reparto del botín.
    lootClient = initLootVoteClient(net, MOD);

    // v0.6.2: buzón (salidas mientras estaba desconectado): escena de retorno y aviso. Se pide una vez al cargar.
    if (!core.isExecutor()) {
      setTimeout(() => net.request("dg.mailbox").then((entry) => {
        if (!entry) return;
        ui.notifications?.warn(entry.text, { permanent: true });
        const sc = entry.sceneId ? game.scenes.get(entry.sceneId) : null;
        if (sc && canvas?.scene?.id !== sc.id) sc.view();
      }).catch(() => {}), 2000);
    }

    // v1.0.0: tras la migración desde mazmorra-poc-vision (como mucho 20 s), para no pisar el estado copiado.
    if (core.isExecutor()) Promise.race([migrationDone, new Promise((r) => setTimeout(r, 20000))]).then(() => { if (core.isExecutor() && !executor.active) executor.start(); });

    const api = game.modules.get(MOD).api ?? (game.modules.get(MOD).api = {});
    api.dungeon = dungeonApi;
    if (game.user.isGM) globalThis.dg = dungeonApi;
    core.log(`ciclo de partida listo (v${core.VERSION}). Ventana: game.modules.get('${MOD}').api.dungeon.open()${game.user.isGM ? "  ·  consola: dg" : ""}`);
  });

  // El ejecutor cambia (se conecta, se desconecta o cambia el ajuste).
  Hooks.on(`${MOD}.executor`, (now) => { if (now) executor.start(); else executor.stop(); });
  Hooks.on(`${MOD}.combatEnd`, ({ scene, xp }) => { if (executor.active && scene?.getFlag(MOD, "instance")) executor.addXp(scene.id, xp).then(() => executor.touchScene(scene.id, "fin de combate")); });

  // Fin de la mazmorra y plantillas: eventos en instancias (solo el ejecutor).
  const inInstance = (doc) => doc?.getFlag?.(MOD, "instance") ? doc.id : null;
  Hooks.on("deleteCombat", (c) => executor.touchScene(c._source?.scene ?? c.scene?.id, "deleteCombat"));
  Hooks.on("updateActor", (actor, changes) => {
    if (!executor.active) return;
    if (actor.isToken) executor.touchScene(inInstance(actor.token?.parent), "updateActor");
    else executor.touchActor(actor.id, "updateActor");
  });
  const effectChanged = (eff) => {
    const a = eff.parent;
    if (!executor.active || a?.documentName !== "Actor") return;
    if (a.isToken) executor.touchScene(inInstance(a.token?.parent), "estado");
    else executor.touchActor(a.id, "estado");
  };
  Hooks.on("createActiveEffect", effectChanged);
  Hooks.on("deleteActiveEffect", effectChanged);
  for (const h of ["createToken", "deleteToken"]) Hooks.on(h, (doc) => executor.touchScene(inInstance(doc.parent), h));
  Hooks.on("updateToken", (doc, changes) => {
    if ("hidden" in changes || "disposition" in changes || "flags" in changes) executor.touchScene(inInstance(doc.parent), "updateToken");
  });
  Hooks.on("userConnected", (user, connected) => executor.onUserConnected(user, connected));
  let tplTimer = null;
  const templatesChanged = (scene) => {
    if (!executor.active || scene.getFlag(MOD, "instance")) return;
    clearTimeout(tplTimer);
    tplTimer = setTimeout(() => executor.refreshTemplates(), 2000);
  };
  for (const h of ["createScene", "updateScene", "deleteScene"]) Hooks.on(h, templatesChanged);
  for (const h of ["createRegion", "updateRegion", "deleteRegion", "createToken", "deleteToken"]) {
    Hooks.on(h, (doc) => { const sc = doc.parent; if (sc && templateScenes(core).some((t) => t.id === sc.id)) templatesChanged(sc); });
  }

  // Cliente: llegada a INICIO (mapa cargado) y bloqueo de movimiento mientras la mazmorra arranca.
  // v0.6.1.1: trazas del cliente en el registro del ejecutor (sin esperar respuesta).
  const trace = (step, data = {}) => {
    if (game.user.isGM && core.isExecutor()) return;
    net.request("dg.trace", { step, ...data }).catch(() => {});
  };
  // v0.6.2: FLEE en el cliente (acción de la ficha, botón de la ventana y macro).
  const fleeCtx = {
    core, store, net,
    confirm: (title, content) => foundry.applications.api.DialogV2.confirm({ window: { title }, content, rejectClose: false }).then((r) => !!r).catch(() => false),
    notify: (level, text) => ui.notifications?.[level === "warn" ? "warn" : level === "error" ? "error" : "info"](text)
  };
  DungeonSelectApp.flee = () => fleeFlow(fleeCtx, "ventana");
  Hooks.on("dnd5e.preUseActivity", (activity) => onPreUseActivity(fleeCtx, activity));
  const viewing = new Map(); // sceneId → marca de tiempo del último scene.view() pedido
  const viewInstance = (sc, why) => {
    const last = viewing.get(sc.id) ?? 0;
    if (Date.now() - last < 10000) return;
    viewing.set(sc.id, Date.now());
    trace("view", { scene: sc.name, why });
    Promise.resolve(sc.view()).catch((err) => trace("view-error", { scene: sc.name, msg: err.message }));
  };
  const reported = new Map(); // runId → marca de tiempo del último aviso de llegada
  const reportArrival = (scene, why = "canvasReady") => {
    const runId = scene?.getFlag(MOD, "instance");
    if (!runId) return;
    const run = store.get().runs[runId];
    const m = run?.members.find((x) => x.userId === game.user.id);
    if (!m || m.status !== MEMBER.ENTERING) {
      if (m && m.status !== MEMBER.ARRIVED) trace("arrival-skip", { why, phase: run?.phase ?? null, status: m?.status ?? null });
      return;
    }
    const last = reported.get(runId) ?? 0;
    if (Date.now() - last < 5000) return;
    reported.set(runId, Date.now());
    net.request("dg.arrived", { runId, sceneId: scene.id }).catch((err) => {
      reported.delete(runId);
      ui.notifications?.warn(`No se pudo avisar de tu llegada: ${err.message}`);
    });
  };
  Hooks.on("canvasReady", (cv) => reportArrival(cv?.scene));
  Hooks.on("preUpdateToken", (doc, changes) => {
    if (game.user.isGM || !("x" in changes || "y" in changes || "elevation" in changes)) return;
    const runId = doc.getFlag(MOD, "runPc") ?? doc.parent?.getFlag(MOD, "instance");
    if (!runId) return;
    const run = store.get().runs[runId];
    if (run && (run.phase === PHASE.CREATING || run.phase === PHASE.STARTING || (run.phase === PHASE.RUNNING && !run.steps?.encounters))) {
      ui.notifications?.warn("Espera: la mazmorra empieza cuando hayan llegado todos.");
      return false;
    }
  });

  /* ---------- API ---------- */
  const requireExec = () => { if (!executor.active) throw new Error("Ejecuta esto en la consola de la cuenta ejecutora (GM-Servidor)."); };
  const findRun = (idOrNull) => {
    const runs = Object.values(store.get().runs);
    if (idOrNull) return runs.find((r) => r.id === idOrNull) ?? null;
    return runs.length === 1 ? runs[0] : null;
  };
  /**
   * v0.6.0.7: partida sobre la que actúa una herramienta de GM. Con id, esa. Sin id: la única candidata, o una ventana
   * para elegir si hay varias (antes, con dos partidas, las macros fallaban sin avisar).
   * which: "any" (salas y mazmorras) | "instance" (solo con escena: CREATING en adelante) | "starting".
   */
  const runLabel = (r) => `${game.users.get(r.creatorId)?.name ?? "?"} · ${r.mode === "solo" ? "SOLO" : "con amigos"} · ${r.phase} · ${r.id}`;
  const resolveRun = async (runId, which = "any", purpose = "la partida") => {
    if (runId) {
      const r = findRun(runId);
      if (!r) throw new Error(`Partida ${runId} no encontrada (dg.list()).`);
      return r;
    }
    const all = Object.values(store.get().runs);
    const cands = all.filter((r) => which === "any" ? true : which === "starting" ? r.phase === PHASE.STARTING : !!r.sceneId && r.phase !== PHASE.LOBBY);
    if (!cands.length) throw new Error(which === "any" ? "No hay ninguna partida." : which === "starting" ? "No hay ninguna partida esperando la llegada (STARTING)." : "No hay ninguna mazmorra en marcha.");
    if (cands.length === 1) return cands[0];
    const { DialogV2 } = foundry.applications.api;
    const pick = await DialogV2.wait({
      window: { title: `Elegir ${purpose}` },
      content: `<p>Hay ${cands.length} partidas. ¿Sobre cuál actúo?</p>`,
      buttons: cands.map((r, i) => ({ action: r.id, label: runLabel(r), default: i === 0 })),
      rejectClose: false
    });
    const r = cands.find((x) => x.id === pick);
    if (!r) throw new Error("Cancelado.");
    return r;
  };
  /** v0.6.1: PJ de una instancia por nombre del actor (o el único PJ de la partida elegida). */
  const pcActor = (name) => {
    const a = game.actors.getName(name) ?? game.actors.find((x) => x.type === "character" && (x.name === name || x.id === name));
    if (!a) throw new Error(`No encuentro el actor "${name}".`);
    return a;
  };
  const dungeonApi = {
    /**
     * Abre la ventana de selección. Desde Monk's Active Tiles:
     * - macro ejecutada como el jugador: dungeon.open()
     * - macro ejecutada como GM: dungeon.open(<id del usuario que pisó la baldosa>) → se abre en su pantalla.
     */
    open(userId) {
      const target = userId && userId !== game.user.id ? userId : null;
      if (target && game.user.isGM) {
        net.push("dg.open-ui", { userIds: [target] });
        return `ventana enviada a ${game.users.get(target)?.name ?? target}`;
      }
      return DungeonSelectApp.open();
    },
    state: () => store.get(),
    list() {
      const s = store.get();
      const rows = Object.values(s.runs).map((r) => ({
        id: r.id, fase: r.phase, creador: game.users.get(r.creatorId)?.name, modo: r.mode,
        dificultad: r.difficultyResolved ?? r.difficulty, mapa: game.scenes.get(r.templateId)?.name ?? r.template, escena: game.scenes.get(r.sceneId)?.name ?? r.sceneId,
        dia: r.dayUtc, nivel: r.partyLevel, xp: r.xp,
        miembros: r.members.map((m) => `${m.order}.${game.users.get(m.userId)?.name}:${m.status}${m.exit ? `(${m.exit.reason})` : ""}${m.offlineSince ? `[desconectado ${Math.round((Date.now() - m.offlineSince) / 1000)} s]` : ""}`).join(" "),
        plazo: r.at?.arrivalDeadline && r.phase === PHASE.STARTING ? `${Math.max(0, Math.round((r.at.arrivalDeadline - Date.now()) / 1000))} s` : ""
      }));
      console.table(rows);
      const who = (k) => k.startsWith("a:") ? `${game.actors.get(k.slice(2))?.name ?? k} (personaje)` : game.users.get(k)?.name ?? k;
      console.log(`${MOD} | registro diario (${todayUtc()}, ${dailyCfg.tz}, ${dailyCfg.perDay || "sin límite"} por ${dailyCfg.by === "actor" ? "personaje" : "jugador"}):`,
        Object.fromEntries(Object.entries(s.daily).map(([k, d]) => [who(k), d])));
      return rows;
    },
    async templates() {
      requireExec();
      const t = await executor.refreshTemplates();
      console.table(t.map((x) => ({ plantilla: x.name, valida: x.valid, regiones: (x.regions ?? []).join(" · "), problemas: x.problems.join("; "), avisos: (x.warnings ?? []).join("; ") })));
      return t;
    },
    async status(runId) {
      const run = await resolveRun(runId, "instance", "la mazmorra");
      const scene = run && game.scenes.get(run.sceneId);
      if (!scene) return "sin instancia";
      const st = completionStatus(core, scene);
      console.table(st.regions);
      return st;
    },
    async abort(runId) { requireExec(); const r = await resolveRun(runId, "any", "la partida a abortar"); return `${runLabel(r)}: ${await executor.abort(r.id)}`; },
    async complete(runId) { requireExec(); const r = await resolveRun(runId, "instance", "la mazmorra a completar"); return executor.forceComplete(r.id); },
    async orphans() { requireExec(); return executor.cleanOrphans(); },
    async resetDaily(userOrName) {
      requireExec();
      if (!userOrName) { await store.mutate((s) => { s.daily = {}; }); return "registro diario vacío"; }
      // v1.0.0: usuario (sus entradas de jugador y las de sus personajes) o personaje por nombre.
      const u = game.users.get(userOrName) ?? game.users.getName(userOrName);
      const a = u ? null : game.actors.get(userOrName) ?? game.actors.getName(userOrName);
      if (!u && !a) throw new Error("No hay ningún usuario ni personaje con ese nombre.");
      const keys = u ? [u.id, ...game.actors.filter((x) => x.type === "character" && x.testUserPermission?.(u, "OWNER")).map((x) => `a:${x.id}`)] : [`a:${a.id}`];
      await store.mutate((s) => { for (const k of keys) delete s.daily[k]; });
      return `partidas de hoy liberadas para ${u?.name ?? a.name}`;
    },
    /** Pruebas: cambia el plazo de llegada de una partida en STARTING (segundos desde ahora). */
    async arrivalIn(seconds, runId) {
      requireExec();
      const r = await resolveRun(runId, "starting", "la partida");
      await store.mutate((s) => { s.runs[r.id].at.arrivalDeadline = Date.now() + Number(seconds) * 1000; });
      executor.advance(r.id, "arrivalIn");
      return `plazo en ${seconds} s`;
    },
    /** Pruebas de recuperación: simula una recarga del ejecutor (suelta y retoma). */
    async recover() { requireExec(); executor.stop(); await executor.start(); return "retomado"; },
    whoAmI: () => {
      const s = store.get();
      const actorId = game.user.character?.id ?? null;
      const n = playsToday(s, dailyKey(game.user.id, actorId));
      return { user: game.user.name, membership: membershipOf(s, game.user.id)?.run.phase ?? null, playedToday: playedToday(s, game.user.id, todayUtc(), actorId),
        played: n, perDay: dailyCfg.perDay || null };
    },
    /** Pruebas (v0.6.0.2): plantilla "PoC Plantilla" con regiones del formato nuevo. */
    /** Macros de jugador y de GM (carpetas "Mazmorras diarias" y "· pruebas"). */
    async installMacros() { if (!game.user.isGM) throw new Error("Solo un GM."); return installMacros(); },
    /** Muestra un resultado en una ventana (para las macros). */
    show,
    /** v0.6.1: pide un valor en una ventana (para las macros). */
    ask,
    /** Pruebas (v0.6.0.3): daño a un PJ como si viniera de un hostil (fallos de salvación a 0 PG, daño masivo). */
    async damagePc(actorName, amount, crit = false) {
      requireExec();
      const actor = game.actors.getName(actorName);
      if (!actor) throw new Error(`No encuentro el actor "${actorName}".`);
      const before = Number(actor.system?.attributes?.hp?.value) || 0;
      await actor.applyDamage([{ value: Number(amount) || 0, type: "bludgeoning", properties: new Set() }]);
      const after = Number(actor.system?.attributes?.hp?.value) || 0;
      await core.onPcDamaged(actor, before, after, Number(amount) || 0, !!crit);
      const d = actor.system?.attributes?.death ?? {};
      return `${actor.name}: ${before} → ${after} PG · éxitos ${d.success ?? 0}, fallos ${d.failure ?? 0}${actor.statuses?.has?.("dead") ? " · MUERTO" : ""}${actor.getFlag(core.MOD, "stable") ? " · estable" : ""}`;
    },
    /** Pruebas (v0.6.0.4): deja a 0 PG a todos los PJ de la instancia (muerte de todo el grupo). */
    async downParty(runId) {
      requireExec();
      const run = await resolveRun(runId, "instance", "la mazmorra");
      const scene = game.scenes.get(run.sceneId);
      if (!scene) throw new Error("La escena de esa mazmorra no existe.");
      const pcs = scene.tokens.filter((t) => core.isPC(t) && t.actor);
      for (const t of pcs) await t.actor.update({ "system.attributes.hp.value": 0 });
      return `${pcs.length} PJ a 0 PG`;
    },
    /** Pruebas: deja a 0 PG a todos los hostiles vivos de la instancia (o de la partida indicada). */
    async killHostiles(runId) {
      requireExec();
      const run = await resolveRun(runId, "instance", "la mazmorra");
      const scene = game.scenes.get(run.sceneId);
      if (!scene) throw new Error("La escena de esa mazmorra no existe.");
      const list = aliveHostiles(core, scene);
      for (const t of list) await t.actor.update({ "system.attributes.hp.value": 0 });
      return `${list.length} hostil(es) a 0 PG`;
    },

    /* ---------- v0.6.2: salidas ---------- */

    /** Huir (como la acción FLEE): pide confirmación y la huida al ejecutor. Para la macro de jugador. */
    flee: () => fleeFlow(fleeCtx, "macro"),
    /**
     * Expulsar a un jugador (nombre o id de usuario). GM: en cualquier fase (dentro gasta, salvo { refund: true }).
     * Funciona desde cualquier cuenta GM (la petición va al ejecutor).
     */
    async kick(userOrName, { refund = false } = {}) {
      if (!game.user.isGM) throw new Error("Solo un GM (el creador de una sala usa el botón Expulsar de la ventana).");
      const u = game.users.get(userOrName) ?? game.users.getName(userOrName);
      if (!u) throw new Error(`Usuario "${userOrName}" no encontrado.`);
      const r = await net.request("dg.kick", { userId: u.id, refund: !!refund });
      return `${u.name}: ${r.phase === PHASE.LOBBY ? (r.cancelled ? "sala cancelada" : "fuera de la sala") : `expulsión en curso (${r.spend ? "gasta" : "no gasta"})`}`;
    },
    /** Presencia y gracias de todos los miembros. */
    presence() { requireExec(); const rows = executor.presenceTable(); console.table(rows); return rows; },
    /** Pruebas: la gracia de los miembros desconectados vence en N segundos. */
    async graceIn(seconds = 10) {
      requireExec();
      const g = executor.graceMs();
      let n = 0;
      await store.mutate((s) => {
        for (const run of Object.values(s.runs)) for (const m of run.members) {
          if (!m.offlineSince) continue;
          const limit = run.phase === PHASE.LOBBY ? g.lobby : g.run;
          m.offlineSince = Date.now() + Number(seconds) * 1000 - limit;
          n += 1;
        }
      });
      setTimeout(() => executor.presence("graceIn"), Number(seconds) * 1000 + 500);
      return n ? `${n} miembro(s): la gracia vence en ${seconds} s` : "nadie desconectado";
    },

    /* ---------- v0.6.1: recompensas y loot ---------- */

    /** v1.1.0: loot de la plantilla y de sus regiones (GM). */
    openSceneLoot: (scene) => openSceneLoot(core, scene ?? globalThis.canvas?.scene),
    /** v1.1.0: loot por criatura (tramos de VD): ver o cambiar. Ej.: dg.creatureLoot({ tiers: { "0-4": { coins: "2d6", itemPct: 5 } } }) */
    async creatureLoot(patch = null) {
      const { mergeCreatureLoot } = await import("./loot-plan.mjs");
      const saved = game.settings.get(MOD, SETTING_REWARDS) ?? {};
      if (patch) {
        if (!game.user.isGM) throw new Error("Solo un GM.");
        const next = mergeCreatureLoot({ ...(saved.creatureLoot ?? {}), ...patch, tiers: { ...(saved.creatureLoot?.tiers ?? {}), ...(patch.tiers ?? {}) } });
        await game.settings.set(MOD, SETTING_REWARDS, { ...saved, creatureLoot: next });
        return next;
      }
      return mergeCreatureLoot(saved.creatureLoot ?? {});
    },
    /** v1.1.0: vuelve a abrir la ventana del reparto (jugador). */
    lootVote: () => lootClient?.reopen() ?? false,
    /** Ventana de ajustes de recompensas. */
    openRewards() { if (!game.user.isGM) throw new Error("Solo un GM."); return new RewardsConfigApp().render({ force: true }); },
    /** Configuración efectiva (reglas + ajuste). */
    rewardsConfig: () => rewardsCfg(),
    /** Pruebas: un PJ con el estado Muerto (0 PG + Muerto). */
    async killPc(name) {
      requireExec();
      const a = pcActor(name);
      await a.update({ "system.attributes.hp.value": 0 });
      if (!a.statuses?.has?.("dead")) await a.toggleStatusEffect("dead", { active: true, overlay: true });
      return `${a.name}: 0 PG y Muerto`;
    },
    /** Pruebas: un PJ a 0 PG (inconsciente, sin morir). */
    async downPc(name) {
      requireExec();
      const a = pcActor(name);
      await a.update({ "system.attributes.hp.value": 0 });
      return `${a.name}: 0 PG (inconsciente)`;
    },
    /** Vista previa de las recompensas de una mazmorra en marcha (sin entregar ni tirar el objeto). */
    async rewardsPreview(runId) {
      requireExec();
      const run = await resolveRun(runId, "instance", "la mazmorra");
      const plan = await executor.computeRewards(run, { roll: false });
      const rows = run.members.filter((m) => !!m.arrivedAt).sort((a, b) => a.order - b.order).map((m) => {
        const sh = shareOf(plan, m.userId);
        return { orden: m.order, jugador: game.users.get(m.userId)?.name, pj: game.actors.get(m.actorId)?.name, derecho: sh.right,
          xp: sh.xp, monedas: sh.cp ? `${sh.cp} pc = ${coinsText(sh.coins)}` : "—", objeto: (plan.itemEligible ?? []).includes(m.userId) ? (plan.itemEligible.length > 1 ? "vota en el reparto" : "todos los objetos") : "—" };
      });
      rows.push({ orden: "Σ", jugador: `nivel ${plan.level}, ${plan.entered} entrados`, pj: `${plan.xp.creatures.length} derrotadas`, derecho: "",
        xp: `${plan.xp.total} (combates: ${plan.xp.combats})`, monedas: `bolsa ${plan.coins.purseGp} po`, objeto: plan.item?.none ?? "" });
      console.table(rows);
      return rows;
    },
    /** Crea las tablas de loot que falten. */
    async lootTables() { requireExec(); return executor.ensureLoot("consola"); },
    /** Borra y vuelve a crear las 27 tablas del módulo (sin confirmación: es para la consola). */
    async regenerateLoot() { requireExec(); return executor.ensureLoot("consola", { regenerate: true }); },
    /** Probabilidades (%) de cada categoría por nivel, según los ajustes (no según las tablas). */
    lootWeights() {
      const cfg = rewardsCfg();
      const rows = weightTable(cfg).map((r) => ({ nivel: r.nivel, nada: +(r.nada / (TOTAL_WEIGHT / 100)).toFixed(3),
        ...Object.fromEntries(cfg.categories.map((c) => [c.label, +(r[c.id] / (TOTAL_WEIGHT / 100)).toFixed(3)])) }));
      console.table(rows);
      return rows;
    },
    /** N tiradas de la tabla de un nivel: frecuencia de cada categoría frente a su peso en la tabla. */
    simulateLoot(level = 1, n = 10000) { return simulateLevel(core, rewardsCfg(), Number(level) || 1, Math.max(1, Number(n) || 10000)); },
    /** Una tirada completa (nivel → categoría → objeto), sin entregar nada. */
    async drawLoot(level = 1) { return drawLoot(core, rewardsCfg(), Number(level) || 1); },
    DgError
  };
}
