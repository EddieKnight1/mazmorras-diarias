// Ejecutor del ciclo de partida (v0.6.0): atiende las peticiones de los jugadores y avanza la máquina de estados.
//
//   LOBBY ─INICIAR→ CREATING ─→ STARTING ─→ RUNNING ─→ REWARDING ─→ CLEANING ─→ (se borra la partida)
//
// - Todas las escrituras del estado pasan por la cola única de Store (las carreras las decide el orden de la cola).
// - Las operaciones largas (clonar, crear tokens, borrar) se hacen en advance(runId), una a la vez por partida, y
//   cada paso queda marcado en el estado para poder retomarlo tras una recarga.
// - Los plazos son marcas de tiempo; se comprueban en cada evento y con un temporizador de respaldo.
// v0.6.1: recompensas al completar (plan guardado en run.rewards antes de restaurar; entrega marcada en run.delivered)
//         y tablas de loot (se crean las que faltan al arrancar el ejecutor).
// v0.6.2: salidas antes de terminar. FLEE (dg.flee), expulsión (dg.kick), gracias por desconexión (presence) y buzón
//         (dg.mailbox). Las salidas de una mazmorra en marcha se encolan en run.exits y las procesa advance() (una a
//         la vez, retomables tras una recarga); las de la sala (LOBBY) se aplican en el acto.
// v0.7.0: peticiones de combate (dg.combat) → core.ext.combatRequest (scripts/combat/).

import { versionCheck } from "../rules/v116.mjs"; // v1.1.6 (#14)
import { resourceSnapshot } from "../rules/v119.mjs"; // v1.1.9 (#3)
import { PHASE, MEMBER, RUNNING_PHASES, todayUtc, membershipOf, playedToday, runningCount, purgeDaily, partyLevel, dailyKey, spendDaily, refundDaily, pcIsOut,
  autoDifficulty, nextOrder, renumber } from "./state.mjs";
import { DgError, CODES } from "./net.mjs";
import { validateAll, startCells, cloneTemplate, placePcToken, deleteInstance, instanceLeftovers, findOrphans, removePcFromCombats, sceneCombats, deleteCombats } from "./instance.mjs";
import { EXIT, canFlee, scanPresence, purgeMailbox, exitText, graceKind, graceLeftSec } from "./exits.mjs";
import { ensureFleeItem } from "./flee-item.mjs";
import { completionStatus, countsAsVisible, defeatedHostiles } from "./completion.mjs";
import { cleanSheet } from "./arrival.mjs"; // v1.1.7 (#12)
import { snapshotActor, planRestore, applyRestore } from "./restore.mjs";
import { SETTING_REWARDS, mergeConfig, planRewards, shareOf, creatureXp, regionStepOf, deliverToActor, coinsText, RIGHT_LABEL, splitEven, toCoins } from "./rewards.mjs";
import { ensureLootTables, drawLoot, fallbackLoot, drawLootOfType } from "./loot.mjs";
import { guaranteedDraw, priceGp, fmtGp, RARITY_ES, STEP_LABELS } from "../rules/v111.mjs"; // v1.1.1
import { xpByDifficulty } from "../rules/v1115.mjs"; // v1.1.15
import { treasureTypesOf, crTier, creatureLootPlan, mergeCreatureLoot, itemMatchesTreasure, normalizeLoot, SCENE_LOOT_DEFAULT, REGION_LOOT_DEFAULT, resolveLootVotes, allVoted, VOTES, VOTE_ES } from "./loot-plan.mjs"; // v1.1.0
import RESTORE_RULES from "../rules/restore-rules.js";
import { altModeCancelText } from "../rules/v114.mjs"; // v1.1.4 (#20)

const TICK_MS = 15000;

/** v0.6.0.2: dificultad de la sala (0–3) → desplazamiento sobre la de cada región. Moderada (1) = como el mapa. */
export const difficultyOffsetOf = (d) => (Number.isInteger(d) ? d - 1 : 0);
const DEBOUNCE_MS = 1500;

export class Executor {
  constructor(core, store, net) {
    this.core = core;
    this.store = store;
    this.net = net;
    this.busy = new Set();
    this.again = new Set();
    this.debounce = new Map();
    this.timer = null;
    this.active = false;
  }

  /* ---------- utilidades ---------- */

  get g() { return this.core.game(); }
  setting(key) { return this.g.settings.get(this.core.MOD, key); }
  event(e) { return this.core.addEvent({ ...e, type: `dg-${e.type}` }); }
  userName(id) { return this.g.users.get(id)?.name ?? id; }
  maxPlayers() { return Math.max(2, Math.round(Number(this.setting("dgMaxPlayers")) || 5)); }
  maxRunning() { const n = Math.round(Number(this.setting("dgMaxRunning"))); return Number.isFinite(n) && n >= 0 ? n : 3; }
  arrivalMs() { return Math.max(10, Number(this.setting("dgArrivalTimeoutSec")) || 120) * 1000; }
  /** v0.6.2: gracias por desconexión (ms). */
  graceMs() {
    const sec = (k) => { try { return Math.max(5, Number(this.setting(k)) || 120); } catch (err) { return 120; } };
    return { run: sec("dgGraceRunSec") * 1000, lobby: sec("dgGraceLobbySec") * 1000 };
  }
  /** v0.6.1: configuración de recompensas (archivo de reglas + ajuste dgRewards). */
  rewardsConfig() { let saved = {}; try { saved = this.setting(SETTING_REWARDS) ?? {}; } catch (err) { /* sin registrar */ } return mergeConfig(saved); }

  notice(userIds, text, level = "info") {
    const ids = [...new Set(userIds)].filter(Boolean);
    if (ids.length) this.net.push("dg.notice", { userIds: ids, level, text });
  }

  /** Requisitos de un usuario (códigos de error). `ignoreRunId`: su propia sala no lo bloquea. */
  problems(s, userId, { ignoreRunId = null, actorId = null } = {}) {
    const user = this.g.users.get(userId);
    if (!user) return ["no-user"];
    const out = [];
    const actor = actorId ? this.g.actors.get(actorId) : user.character;
    if (!actor) out.push("no-actor");
    else if (actor.type !== "character") out.push("bad-actor");
    if (playedToday(s, userId, todayUtc(), actor?.id ?? null)) out.push("played-today");
    if (membershipOf(s, userId, { ignoreRunId })) out.push("busy");
    return out;
  }

  /** Escena de la instancia en la que está el actor (para tokensOfActor de la visión). */
  instanceSceneOf(actorId) {
    for (const run of Object.values(this.store.get().runs)) {
      if (!run.sceneId || run.phase === PHASE.LOBBY) continue;
      if (run.members.some((m) => m.actorId === actorId && (m.status === MEMBER.ENTERING || m.status === MEMBER.ARRIVED))) return this.g.scenes.get(run.sceneId) ?? null;
    }
    return null;
  }

  /* ---------- arranque, temporizador y eventos ---------- */

  async start() {
    if (this.active) return;
    this.active = true;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick("temporizador"), TICK_MS);
    try {
      await this.recover();
    } catch (err) {
      this.event({ type: "error", where: "recover", msg: err.message });
    }
    // v0.6.1: tablas de loot que falten (sin bloquear el arranque).
    this.ensureLoot("arranque").catch((err) => this.event({ type: "error", where: "ensureLoot", msg: err.message }));
  }

  stop() {
    this.active = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** v0.6.1: crea las tablas de loot que falten (o todas con regenerate). Avisa a los GM si hay problemas. */
  async ensureLoot(why, { regenerate = false } = {}) {
    const t0 = Date.now();
    const report = await ensureLootTables(this.core, this.rewardsConfig(), { regenerate });
    await this.event({ type: "loot-tables", why, regenerate, ms: Date.now() - t0, ...report });
    if (report.warnings.length) {
      this.notice(this.g.users.filter((u) => u.isGM).map((u) => u.id), `Tablas de loot: ${report.warnings.join(" · ")}`, "warn");
    }
    return report;
  }

  /** Arranque o recarga de GM-Servidor: purga, plantillas, huérfanas y retomar cada partida. */
  async recover() {
    const today = todayUtc();
    const templates = validateAll(this.core, this.maxPlayers());
    let purged = 0;
    await this.store.mutate((s) => { purged = purgeDaily(s, today); s.templates = templates; });
    const s = this.store.get();
    const orphans = await this.cleanOrphans();
    const runs = Object.values(s.runs);
    await this.event({ type: "recover", runs: runs.map((r) => `${r.id} ${r.phase}`), purged, orphans,
      templates: templates.map((t) => `${t.name}${t.valid ? "" : ` ✗ (${t.problems.join("; ")})`}${t.warnings?.length ? ` ⚠ ${t.warnings.join("; ")}` : ""}`) });
    // v0.6.2: gracias de desconexión: se mantienen las marcas guardadas; quien está desconectado sin marca empieza ahora.
    await this.presence("recuperación");
    for (const run of Object.values(this.store.get().runs)) {
      if (run.phase === PHASE.CREATING) await this.rollbackCreating(run.id, "recarga de GM-Servidor durante el clonado");
      else if (run.phase !== PHASE.LOBBY) this.advance(run.id, "recuperación");
    }
  }

  async cleanOrphans() {
    const out = [];
    for (const sc of findOrphans(this.core, this.store.get())) {
      try {
        await deleteInstance(this.core, sc.id);
        out.push(sc.name);
      } catch (err) {
        this.event({ type: "error", where: "orphan", scene: sc.name, msg: err.message });
      }
    }
    if (out.length) this.event({ type: "orphans-deleted", scenes: out });
    return out;
  }

  async refreshTemplates() {
    const templates = validateAll(this.core, this.maxPlayers());
    await this.store.mutate((s) => { s.templates = templates; });
    return templates;
  }

  tick(why) {
    if (!this.active) return;
    const s = this.store.get();
    if (s.day !== todayUtc()) this.store.mutate((d) => { const n = purgeDaily(d); const b = purgeMailbox(d); if (n || b) this.event({ type: "daily-purged", n, mailbox: b }); });
    this.presence(why).catch((err) => this.event({ type: "error", where: "presence", msg: err.message }));
    for (const run of Object.values(s.runs)) if (run.phase !== PHASE.LOBBY) this.advance(run.id, why);
  }

  /** Un cambio en una instancia (token, actor, combate): revisar su partida, agrupando eventos seguidos. */
  touchScene(sceneId, why) {
    if (!this.active || !sceneId) return;
    const run = Object.values(this.store.get().runs).find((r) => r.sceneId === sceneId);
    if (!run) return;
    clearTimeout(this.debounce.get(run.id));
    this.debounce.set(run.id, setTimeout(() => { this.debounce.delete(run.id); this.advance(run.id, why); }, DEBOUNCE_MS));
  }

  touchActor(actorId, why) {
    const scene = this.instanceSceneOf(actorId);
    if (scene) this.touchScene(scene.id, why);
  }

  /** XP de un combate terminado en una instancia. v0.6.1: solo como contraste; la XP que se entrega se recalcula al completar. */
  async addXp(sceneId, xp) {
    if (!xp) return;
    await this.store.mutate((s) => {
      const run = Object.values(s.runs).find((r) => r.sceneId === sceneId);
      if (run) run.xp = (Number(run.xp) || 0) + xp;
    });
  }

  /**
   * Conexión o desconexión de un usuario. v0.6.2: marca o quita la gracia (presence). Al volver dentro de la gracia se
   * le lleva a su instancia (el cliente también lo hace al cargar). Mientras la mazmorra arranca, igual que antes.
   */
  onUserConnected(user, connected) {
    if (!this.active) return;
    this.presence(connected ? `conexión de ${user.name}` : `desconexión de ${user.name}`)
      .catch((err) => this.event({ type: "error", where: "presence", msg: err.message }));
    if (!connected) return;
    for (const run of Object.values(this.store.get().runs)) {
      if (!run.sceneId || (run.phase !== PHASE.STARTING && run.phase !== PHASE.RUNNING)) continue;
      const m = run.members.find((x) => x.userId === user.id);
      if (m?.status === MEMBER.ENTERING || m?.status === MEMBER.ARRIVED) {
        // El cliente puede tardar en cargar el módulo: se repite el aviso a los 5 s (el cliente lo ignora si ya está).
        this.net.push("dg.view", { userIds: [user.id], sceneId: run.sceneId });
        setTimeout(() => { if (this.g.users.get(user.id)?.active) this.net.push("dg.view", { userIds: [user.id], sceneId: run.sceneId }); }, 5000);
      }
    }
  }

  /* ---------- v0.6.2: presencia y gracias por desconexión ---------- */

  /**
   * Revisa quién está desconectado en salas y mazmorras. Marca `offlineSince`, la quita al volver y, al vencer la
   * gracia: en LOBBY el creador cancela la sala y otro miembro sale de ella (sin gastar); en la mazmorra (miembro que
   * llegó, STARTING o RUNNING) se encola su expulsión, que gasta.
   */
  async presence(why) {
    if (!this.active) return null;
    const graceMs = this.graceMs();
    const active = (u) => !!this.g.users.get(u)?.active;
    let res = null;
    const lobby = [];
    const queued = [];
    await this.store.mutate((s) => {
      res = scanPresence(s, { active, graceMs });
      for (const e of res.expired) {
        const run = s.runs[e.runId];
        if (!run) continue;
        if (e.kind === "lobby") {
          if (e.creator) {
            lobby.push({ ...e, cancelled: true, others: run.members.filter((m) => m.userId !== e.userId).map((m) => m.userId) });
            delete s.runs[e.runId];
            s.mailbox[e.userId] = { sceneId: null, text: "Te desconectaste y tu sala se ha cancelado. No has gastado la partida de hoy.", at: Date.now() };
          } else {
            run.members = run.members.filter((m) => m.userId !== e.userId);
            renumber(run);
            lobby.push({ ...e, cancelled: false, creatorId: run.creatorId });
            s.mailbox[e.userId] = { sceneId: null, text: exitText(EXIT.LOBBY_DISCONNECT), at: Date.now() };
          }
        } else if (this.queueExit(run, { userId: e.userId, reason: EXIT.KICK_DISCONNECT, spend: true })) queued.push(e);
      }
    });
    const sec = (ms) => Math.round(ms / 1000);
    for (const e of res.marked) this.event({ type: "offline", run: e.runId, user: this.userName(e.userId), kind: e.kind, graceSec: sec(e.kind === "lobby" ? graceMs.lobby : graceMs.run), why });
    for (const e of res.cleared) this.event({ type: "online", run: e.runId, user: this.userName(e.userId), kind: e.kind, offlineSec: sec(e.offlineMs), why });
    for (const e of lobby) {
      this.event({ type: e.cancelled ? "room-cancelled" : "room-left", run: e.runId, user: this.userName(e.userId), why: "desconexión", offlineSec: sec(e.offlineMs) });
      if (e.cancelled) this.notice(e.others, "El creador se ha desconectado y la sala se ha cancelado. No has gastado la partida de hoy.", "warn");
      else this.notice([e.creatorId], `${this.userName(e.userId)} se ha desconectado y ha salido de tu sala.`, "warn");
    }
    for (const e of queued) {
      this.event({ type: "grace-expired", run: e.runId, user: this.userName(e.userId), offlineSec: sec(e.offlineMs) });
      this.advance(e.runId, "gracia vencida");
    }
    return res;
  }

  /** v0.6.2: tabla de presencia (dg.presence). */
  presenceTable() {
    const graceMs = this.graceMs();
    const rows = [];
    for (const run of Object.values(this.store.get().runs)) {
      for (const m of run.members) {
        const kind = graceKind(run, m);
        rows.push({ partida: run.id, fase: run.phase, jugador: this.userName(m.userId), estado: m.status, conectado: !!this.g.users.get(m.userId)?.active,
          gracia: kind ?? "—", quedan: graceLeftSec(m, kind, graceMs) ?? "", salida: m.exit?.reason ?? "", encolada: !!run.exits?.some((x) => x.userId === m.userId) });
      }
    }
    return rows;
  }

  /** Encola una salida individual en un borrador de la partida. Devuelve false si ya estaba encolada o ya salió. */
  queueExit(run, entry) {
    const m = run.members.find((x) => x.userId === entry.userId);
    if (!m || m.status === MEMBER.EXITED) return false;
    run.exits ??= [];
    if (run.exits.some((x) => x.userId === entry.userId)) return false;
    run.exits.push({ ...entry, at: Date.now() });
    return true;
  }

  /** Procesa las salidas encoladas de una partida (dentro de advance: una a la vez). */
  async processExits(runId) {
    for (let guard = 0; guard < 20; guard++) {
      const r = this.store.run(runId);
      const e = r?.exits?.[0];
      if (!e) return;
      const m = r.members.find((x) => x.userId === e.userId);
      if (m && m.status !== MEMBER.EXITED) await this.exitMember(runId, e.userId, e.reason, { spend: e.spend, refund: e.refund, by: e.by });
      await this.store.mutate((s) => { const x = s.runs[runId]; if (x?.exits) x.exits = x.exits.filter((y) => y.userId !== e.userId); });
    }
  }

  /** ¿Puede huir este miembro? (decisión 22) Junta los datos de Foundry y llama a canFlee. */
  fleeCheck(run, m) {
    const actor = this.g.actors.get(m.actorId);
    const scene = run.sceneId ? this.g.scenes.get(run.sceneId) : null;
    const combats = scene ? sceneCombats(this.core, scene.id).filter((c) => c.combatants.some((x) => x.tokenId === m.tokenId)) : [];
    const c = combats[0] ?? null;
    const statuses = [...(actor?.statuses ?? [])];
    const walk = actor?.system?.attributes?.movement?.walk;
    const input = {
      phase: run.phase, memberStatus: m.status, hp: Number(actor?.system?.attributes?.hp?.value) || 0, statuses,
      walkSpeed: walk === undefined || walk === null || walk === "" ? null : Number(walk),
      inCombat: !!c, combatStarted: !!c?.started, isTurn: !!c && c.combatant?.tokenId === m.tokenId
    };
    return { ...canFlee(input), input, actor: actor?.name ?? m.actorId, combat: c ? `${c.id} ronda ${c.round} turno de ${c.combatant?.name ?? "?"}` : null };
  }

  /* ---------- peticiones ---------- */

  async handle(type, userId, data, via, v = undefined) {
    this.event({ type: "request", req: type, user: this.userName(userId), via, data });
    // v1.1.6 (#14): no se entra en una sala ni en una mazmorra con un navegador que tiene otra versión del módulo.
    if (v !== undefined && ["dg.create", "dg.join", "dg.start"].includes(type)) {
      const mine = this.core.CODE_VERSION ?? this.core.VERSION ?? null;
      const vc = versionCheck(v, mine);
      if (!vc.ok && mine) {
        this.event({ type: "client-version-mismatch", user: this.userName(userId), client: v ?? null, executor: mine, req: type });
        throw new DgError("client-version", vc.why);
      }
    }
    switch (type) {
      case "dg.check": return this.reqCheck(userId);
      case "dg.create": return this.reqCreate(userId, data);
      case "dg.join": return this.reqJoin(userId, data);
      case "dg.leave": return this.reqLeave(userId, data);
      case "dg.cancel": return this.reqCancel(userId, data);
      case "dg.start": return this.reqStart(userId, data);
      case "dg.arrived": return this.reqArrived(userId, { ...(data ?? {}), clientVersion: v ?? null });
      case "dg.trace": {
        // v0.6.1.1: traza del cliente (ya queda en dg-request, nivel debug). v1.1.10 (#1): las del espectador, también como
        // evento propio (`dg-spectate-view`, `dg-spectate-vision-empty`) para verlas con el nivel *info*.
        const step = String(data?.step ?? "");
        // v1.1.11 (#4, #7, #14): también las de reacciones fuera de su momento, Empujar/Agarrar y la confirmación de objetivos.
        if (/^(spectate-|pc-reaction-denied$|pc-shove$|pc-target-confirm$|initiative-duplicate$|engine$)/.test(step)) this.event({ ...Object.fromEntries(Object.entries(data ?? {}).filter(([k]) => k !== "step").slice(0, 12)), type: step, user: this.userName(userId) });
        return { ok: true };
      }
      case "dg.flee": return this.reqFlee(userId, data);
      case "dg.kick": return this.reqKick(userId, data);
      case "dg.mailbox": return this.reqMailbox(userId);
      case "dg.loot": return this.reqLootVote(userId, data); // v1.1.0
      case "dg.spectate": return this.reqSpectate(userId, data); // v1.1.9 (#17)
      case "dg.unspectate": return this.reqUnspectate(userId); // v1.1.9 (#17)
      // v0.7.0: combate (daño directo, maestrías, economía de acciones): lo atiende scripts/combat/.
      case "dg.combat": {
        const fn = this.core.ext?.combatRequest;
        if (!fn) throw new DgError("combat-off");
        return fn(userId, data ?? {});
      }
      default: throw new DgError("bad-request");
    }
  }

  /**
   * v1.1.9 (#17, decisión del usuario 11/12 10:44): cualquier usuario que no esté en una sala o mazmorra puede mirar una
   * mazmorra en juego, sin permiso del creador. No cuenta para nada (grupo, dificultad, XP, botín, partida del día). El
   * cliente del espectador va a la escena y ve con la visión de los PJ de esa partida (combat/v119.mjs).
   * Estado: run.spectators = [userId]. Un usuario solo mira una partida a la vez.
   */
  async reqSpectate(userId, { runId } = {}) {
    // v1.1.10 (#1, decisión del usuario 12/12 07:16): un GM (también la cuenta ejecutora) no se apunta como espectador ni
    // se avisa a los jugadores: su navegador abre la escena (ya lo ve todo).
    if (this.g.users.get(userId)?.isGM) {
      const run = this.store.get().runs[runId];
      if (!run || !run.sceneId || !(run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING)) throw new DgError("not-running");
      this.event({ type: "spectate-gm", run: runId, user: this.userName(userId), executor: userId === this.g.user.id });
      return { runId, sceneId: run.sceneId, gm: true };
    }
    let run0 = null;
    await this.store.mutate((s) => {
      if (membershipOf(s, userId)) throw new DgError("spectate-member");
      const run = s.runs[runId];
      if (!run || !run.sceneId || !(run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING)) throw new DgError("not-running");
      for (const r of Object.values(s.runs)) if (Array.isArray(r.spectators)) r.spectators = r.spectators.filter((id) => id !== userId);
      run.spectators = [...new Set([...(run.spectators ?? []), userId])];
      run0 = run;
    });
    this.event({ type: "spectate", run: runId, user: this.userName(userId), spectators: (run0.spectators ?? []).map((id) => this.userName(id)) });
    this.notice(run0.members.map((m) => m.userId), `${this.userName(userId)} está mirando la partida (espectador).`, "info");
    this.net.push("dg.view", { userIds: [userId], sceneId: run0.sceneId });
    // v1.1.10 (#1, decisión 1): la niebla explorada del grupo (la del creador de la sala) también para el espectador.
    this.core.spectatorFog?.copy(run0, userId, "empieza a mirar").catch?.(() => {});
    return { runId, sceneId: run0.sceneId };
  }

  async reqUnspectate(userId) {
    let was = null;
    await this.store.mutate((s) => {
      for (const r of Object.values(s.runs)) {
        if (!Array.isArray(r.spectators) || !r.spectators.includes(userId)) continue;
        r.spectators = r.spectators.filter((id) => id !== userId);
        was = r;
      }
    });
    if (was) this.event({ type: "spectate-end", run: was.id, user: this.userName(userId), why: "deja de mirar" });
    return { runId: was?.id ?? null };
  }

  async reqCheck(userId) {
    const s = this.store.get();
    return { problems: this.problems(s, userId), today: todayUtc() };
  }

  async reqCreate(userId, { difficulty, template, mode } = {}) {
    const diff = difficulty === "auto" ? "auto" : Number(difficulty);
    // v1.1.1 (punto 25): selector de 6 opciones (−1 Aprendiz … 4 Extremo); 0–3 siguen siendo Baja–Muy difícil.
    if (diff !== "auto" && !(Number.isInteger(diff) && diff >= -1 && diff <= 4)) throw new DgError("bad-request");
    if (mode !== "solo" && mode !== "group") throw new DgError("bad-request");
    const runId = foundry.utils.randomID();
    await this.store.mutate((s) => {
      const p = this.problems(s, userId);
      if (p.length) throw new DgError(p[0]);
      const valid = s.templates.filter((t) => t.valid);
      if (!valid.length) throw new DgError("no-templates");
      if (template !== "random" && !valid.some((t) => t.id === template)) throw new DgError("bad-template");
      const actor = this.g.users.get(userId).character;
      s.runs[runId] = {
        id: runId, phase: PHASE.LOBBY, creatorId: userId, mode, maxPlayers: mode === "solo" ? 1 : this.maxPlayers(),
        difficulty: diff, difficultyResolved: null, template, templateId: null, sceneId: null, dayUtc: null, partyLevel: null,
        members: [{ userId, actorId: actor.id, order: 1, status: MEMBER.LOBBY, joinedAt: Date.now(), tokenId: null, snapshot: null, exit: null }],
        xp: 0, loot: [], delivered: {}, steps: {}, result: null,
        at: { created: Date.now(), started: null, arrivalDeadline: null, running: null, finished: null }
      };
    });
    this.event({ type: "room-created", run: runId, creator: this.userName(userId), mode, difficulty: diff, template });
    // v1.0.1: los LLM locales cargan el modelo mientras el grupo se prepara (la carga en frío retrasaba el primer plan).
    try { this.core.llmWarmup?.("sala"); } catch (err) { /* opcional */ }
    return { runId };
  }

  async reqJoin(userId, { runId } = {}) {
    let creator = null;
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run || run.phase !== PHASE.LOBBY) throw new DgError("room-started");
      if (run.mode !== "group") throw new DgError("room-private");
      const p = this.problems(s, userId);
      if (p.length) throw new DgError(p[0]);
      if (run.members.length >= run.maxPlayers) throw new DgError("room-full");
      run.members.push({ userId, actorId: this.g.users.get(userId).character.id, order: nextOrder(run), status: MEMBER.LOBBY,
        joinedAt: Date.now(), tokenId: null, snapshot: null, exit: null });
      creator = run.creatorId;
    });
    this.event({ type: "room-joined", run: runId, user: this.userName(userId) });
    this.notice([creator], `${this.userName(userId)} se ha unido a tu sala.`);
    return { runId };
  }

  async reqLeave(userId, { runId } = {}) {
    let closed = null;
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run || run.phase !== PHASE.LOBBY) throw new DgError("room-started");
      if (!run.members.some((m) => m.userId === userId)) throw new DgError("not-member");
      if (run.creatorId === userId) {
        closed = run.members.filter((m) => m.userId !== userId).map((m) => m.userId);
        delete s.runs[runId];
      } else {
        run.members = run.members.filter((m) => m.userId !== userId);
        renumber(run);
      }
    });
    this.event({ type: closed ? "room-cancelled" : "room-left", run: runId, user: this.userName(userId) });
    if (closed) this.notice(closed, "El creador ha cerrado la sala. No has gastado la partida de hoy.", "warn");
    return { runId };
  }

  async reqCancel(userId, { runId } = {}) {
    let others = [];
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run || run.phase !== PHASE.LOBBY) throw new DgError("room-started");
      if (run.creatorId !== userId) throw new DgError("not-creator");
      others = run.members.filter((m) => m.userId !== userId).map((m) => m.userId);
      delete s.runs[runId];
    });
    this.event({ type: "room-cancelled", run: runId, user: this.userName(userId) });
    this.notice(others, "El creador ha cancelado la sala. No has gastado la partida de hoy.", "warn");
    return { runId };
  }

  /**
   * v1.1.2 (punto 20, decisión del usuario 02/12): si la mazmorra se va a jugar en modo alternativo (sin Midi, o la
   * pestaña de GM-Auto oculta), se avisa a todos los jugadores de la sala de sus límites duros y se pregunta si quieren
   * entrar. Quien no entra (o no contesta en 45 s) sale de la sala SIN gastar la partida. Si el creador no entra, la sala
   * sigue en LOBBY. La escena que mira GM-Auto no cuenta (logs H e I).
   */
  async confirmAltMode(userId, runId, reasons) {
    const run = this.store.run(runId);
    if (!run || run.phase !== PHASE.LOBBY) return;
    this.event({ type: "alt-mode", run: runId, reasons, members: run.members.map((m) => this.userName(m.userId)) });
    const limits = this.core.altModeLimits?.() ?? [];
    // v1.1.4 (#20, decisión del usuario 04/12: sin respuesta = no se entra): texto más claro y aviso del motivo.
    const html = `<p>La mazmorra se jugará en <b>modo alternativo</b>: ${reasons.join("; ")}.</p><p>Qué cambia: los ataques y conjuros de los enemigos los resuelve el módulo sin Midi-QOL (plan B). Límites duros:</p><ul>${limits.map((l) => `<li>${l}</li>`).join("")}</ul><p>¿Quieres entrar igualmente? <b>Tienes 45 s.</b> Si eliges <i>No entrar</i> o <b>no respondes a tiempo, no entras</b> (si eres quien creó la sala, no empieza). No gastas la partida de hoy y puedes crearla de nuevo.</p>`;
    const hiddenMs = Number(this.core.executorHiddenMs?.()) || 0;
    if (hiddenMs > 10 * 60 * 1000) {
      this.event({ type: "executor-hidden-long", run: runId, minutes: Math.round(hiddenMs / 60000), note: "la pestaña de GM-Auto lleva más de 10 min oculta: cada sala pregunta por el modo alternativo" });
      const gms0 = this.g.users.filter((u) => u.isGM && u.active).map((u) => u.id);
      if (gms0.length) this.notice(gms0, `La pestaña de GM-Auto lleva ${Math.round(hiddenMs / 60000)} min oculta: los jugadores ven la pregunta del modo alternativo en cada sala. Déjala visible (o usa los flags de Chrome del README).`, "warn");
    }
    const gms = this.g.users.filter((u) => u.isGM && u.active && u.id !== this.g.user.id).map((u) => u.id);
    if (gms.length) this.notice(gms, `Sala de ${this.userName(run.creatorId)}: modo alternativo (${reasons.join("; ")}). Se pregunta a los jugadores si entran.`, "warn");
    const answers = await Promise.all(run.members.map(async (m) => {
      const a = await this.core.askUser({ userId: m.userId, kind: "alt-mode", title: "Modo alternativo", html, timeoutMs: 45000,
        buttons: [{ id: "enter", label: "Entrar" }, { id: "leave", label: "No entrar" }] });
      const answer = a.answered ? a.button : a.timedOut ? "plazo" : a.why ?? "sin respuesta";
      this.event({ type: "alt-mode-answer", run: runId, user: this.userName(m.userId), answer, ms: a.ms ?? null });
      return { userId: m.userId, enter: a.answered && a.button === "enter", timedOut: !a.answered };
    }));
    const timedOut = new Set(answers.filter((x) => x.timedOut).map((x) => x.userId));
    const out = answers.filter((x) => !x.enter).map((x) => x.userId);
    if (out.includes(run.creatorId)) {
      const why = timedOut.has(run.creatorId) ? "sin respuesta" : "el creador no entra";
      this.notice([run.creatorId], altModeCancelText(why === "sin respuesta" ? "plazo" : "no"), "warn");
      const others = run.members.map((m) => m.userId).filter((id) => id !== run.creatorId);
      if (others.length) this.notice(others, `${this.userName(run.creatorId)} no entra en modo alternativo${why === "sin respuesta" ? " (no respondió a tiempo)" : ""}: la sala se ha cancelado. Nadie ha gastado la partida.`, "warn");
      // v1.1.9 (#9, decisión del usuario 10/12 14:48): la sala se cancela de verdad (antes seguía en espera con el mismo id).
      let cancelled = false;
      await this.store.mutate((s) => { const r = s.runs[runId]; if (r && r.phase === PHASE.LOBBY) { delete s.runs[runId]; cancelled = true; } });
      this.event({ type: "alt-mode-cancel", run: runId, why, cancelled, message: why === "sin respuesta" ? altModeCancelText("plazo") : altModeCancelText("no") });
      if (cancelled) this.event({ type: "room-cancelled", run: runId, user: this.userName(run.creatorId), why: "modo alternativo rechazado" });
      return;
    }
    if (out.length) {
      await this.store.mutate((s) => {
        const r = s.runs[runId];
        if (!r || r.phase !== PHASE.LOBBY) return;
        r.members = r.members.filter((m) => !out.includes(m.userId));
        renumber(r);
      });
      for (const id of out) this.notice([id], `${timedOut.has(id) ? "No respondiste a tiempo a la ventana del modo alternativo: no has entrado." : "No has entrado en la mazmorra (modo alternativo)."} No has gastado la partida de hoy; puedes crear la sala de nuevo.`, "info");
      this.event({ type: "alt-mode-out", run: runId, users: out.map((id) => `${this.userName(id)}${timedOut.has(id) ? " (sin respuesta)" : ""}`) });
    }
    if (!this.store.run(runId)?.members?.length) return;
    try { await this.reqStart(userId, { runId }, { altConfirmed: true }); } catch (err) {
      this.event({ type: "alt-mode-start-error", run: runId, msg: err.message });
      this.notice([userId], `No se pudo iniciar la mazmorra: ${err.message}`, "warn");
    }
  }

  async reqStart(userId, { runId } = {}, { altConfirmed = false } = {}) {
    // v1.1.2 (punto 20): confirmación del modo alternativo antes de crear nada ni gastar.
    if (!altConfirmed) {
      const run0 = this.store.run(runId);
      if (!run0 || run0.phase !== PHASE.LOBBY) throw new DgError("room-started");
      if (run0.creatorId !== userId) throw new DgError("not-creator");
      const reasons = this.core.altModeReasons?.() ?? [];
      if (reasons.length) {
        this.confirmAltMode(userId, runId, reasons).catch((err) => this.event({ type: "alt-mode-error", run: runId, msg: err.message }));
        return { runId, altMode: reasons };
      }
    }
    const templates = await this.refreshTemplates();
    const removed = [];
    let summary = null;
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run || run.phase !== PHASE.LOBBY) throw new DgError("room-started");
      if (run.creatorId !== userId) throw new DgError("not-creator");
      const max = this.maxRunning();
      if (max > 0 && runningCount(s) >= max) throw new DgError("max-running", undefined, { max });
      const valid = templates.filter((t) => t.valid);
      if (!valid.length) throw new DgError("no-templates");
      let templateId = run.template;
      if (templateId === "random") templateId = valid[Math.floor(Math.random() * valid.length)].id;
      else if (!valid.some((t) => t.id === templateId)) throw new DgError("bad-template");
      // Requisitos de cada jugador (punto 4); quien no cumpla sale de la sala sin gastar.
      for (const m of [...run.members]) {
        const user = this.g.users.get(m.userId);
        const p = this.problems(s, m.userId, { ignoreRunId: run.id, actorId: user?.character?.id ?? null });
        // v0.6.0.1: escena desde la que entra (para devolverle al salir, si el ajuste lo pide).
        if (!p.length) { m.actorId = user.character.id; m.originSceneId = user.viewedScene ?? null; continue; }
        if (m.userId === run.creatorId) throw new DgError(p[0]);
        run.members = run.members.filter((x) => x.userId !== m.userId);
        removed.push({ userId: m.userId, code: p[0] });
      }
      renumber(run);
      run.phase = PHASE.CREATING;
      run.templateId = templateId;
      run.sceneId = foundry.utils.randomID(); // guardado antes de crear la escena: así se puede deshacer
      run.dayUtc = todayUtc();
      run.at.started = Date.now();
      run.steps = {};
      summary = { members: run.members.map((m) => this.userName(m.userId)), template: templates.find((t) => t.id === templateId)?.name };
    });
    for (const r of removed) this.notice([r.userId], `No has podido entrar en la mazmorra: ${new DgError(r.code).message} No has gastado la partida.`, "warn");
    this.event({ type: "start", run: runId, version: this.core.VERSION ?? null, ...summary, removed: removed.map((r) => `${this.userName(r.userId)} (${r.code})`) });
    this.advance(runId, "INICIAR");
    return { runId };
  }

  async reqArrived(userId, { runId, sceneId, clientVersion = null } = {}) {
    let late = false;
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      const m = run?.members.find((x) => x.userId === userId);
      if (!run || run.sceneId !== sceneId || !m) throw new DgError("not-member");
      if (run.phase !== PHASE.STARTING || m.status !== MEMBER.ENTERING) { late = m.status !== MEMBER.ARRIVED; return; }
      m.status = MEMBER.ARRIVED;
      m.arrivedAt = Date.now();
      // La partida se gasta al llegar a INICIO (toda salida posterior gasta). v1.0.0: una vez por miembro (dailySpent).
      if (!m.dailySpent) { spendDaily(s, dailyKey(userId, m.actorId), run.dayUtc); m.dailySpent = true; }
    });
    if (!late) {
      // v1.0.2: PG con los que entra el PJ.
      const am = this.store.run(runId)?.members?.find((x) => x.userId === userId);
      const hp = am && this.core.pcHpSnapshot ? this.core.pcHpSnapshot([this.g.actors.get(am.actorId)])[0] ?? null : null;
      // v1.1.7 (#19): con la versión del módulo en el navegador del jugador.
      this.event({ type: "arrived", run: runId, user: this.userName(userId), hp, clientVersion, executorVersion: this.core.CODE_VERSION ?? this.core.VERSION ?? null });
      // v1.1.10 (#19): datos mal importados de la ficha (aviso a los GM; no bloquea).
      if (am) this.core.sheetCheck?.(this.g.actors.get(am.actorId), { run: runId })?.catch?.(() => {});
      // v1.1.0 (punto 23, log del 30/11: Pulga entró con velocidad 0 por un efecto de su ficha): aviso al llegar.
      try {
        const warn = am ? this.core.arrivalWarning?.(this.g.actors.get(am.actorId)) : null;
        if (warn) {
          this.notice([userId], warn, "warn");
          this.event({ type: "arrival-warning", run: runId, user: this.userName(userId), text: warn });
        }
      } catch (err) { /* sin aviso */ }
      this.advance(runId, "llegada");
    }
    return { late };
  }

  /* ---------- v0.6.2: salidas ---------- */

  /** FLEE (decisiones 22–23): el jugador sale por su cuenta. Gasta la partida; derechos "huido o expulsado". */
  async reqFlee(userId, { runId, source = null } = {}) {
    const s = this.store.get();
    const run = (runId && s.runs[runId]) || membershipOf(s, userId)?.run;
    const m = run?.members.find((x) => x.userId === userId && x.status !== MEMBER.EXITED);
    if (!run || !m) throw new DgError("not-inside");
    const chk = this.fleeCheck(run, m);
    if (!chk.ok) {
      this.event({ type: "flee-denied", run: run.id, user: this.userName(userId), actor: chk.actor, code: chk.code, why: chk.why, combat: chk.combat, source });
      // v1.1.10 (#2, log del 11/12: 9 huidas denegadas en 31 min con el combate parado en el turno del Pirata E): si el turno
      // actual es de un PNJ parado, se desatasca ya; en cualquier caso, el aviso dice cómo desatascarlo.
      let extra = "";
      if (chk.code === "flee-not-turn") {
        const fixed = this.core.checkStalls?.("huida denegada") ?? [];
        extra = fixed.length ? ` El combate estaba parado: se ha pasado el turno de ${fixed.map((f) => f.npc).join(", ")}.`
          : " Si el combate no avanza, usa la macro «Mazmorra: combate atascado».";
      }
      throw new DgError(chk.code, `${CODES[chk.code]} (${chk.why})${extra}`);
    }
    let queued = false;
    await this.store.mutate((d) => {
      const r = d.runs[run.id];
      if (!r || (r.phase !== PHASE.STARTING && r.phase !== PHASE.RUNNING)) throw new DgError("flee-phase");
      queued = this.queueExit(r, { userId, reason: EXIT.FLED, spend: true });
    });
    this.event({ type: "flee", run: run.id, user: this.userName(userId), actor: chk.actor, hp: chk.input.hp, combat: chk.combat, source, queued });
    this.advance(run.id, "huida");
    return { queued };
  }

  /**
   * Expulsión (decisiones 24–25). GM: en cualquier fase menos CREATING/REWARDING/CLEANING; dentro gasta salvo
   * refund. Creador: solo en LOBBY y sin gasto. En LOBBY o sin haber llegado, nunca gasta.
   */
  async reqKick(senderId, { runId, userId, refund = false } = {}) {
    const sender = this.g.users.get(senderId);
    const isGM = !!sender?.isGM;
    const s = this.store.get();
    const run = (runId && s.runs[runId]) || membershipOf(s, userId)?.run;
    const m = run?.members.find((x) => x.userId === userId && x.status !== MEMBER.EXITED);
    if (!run || !m) throw new DgError("not-member", "Ese jugador no está en esa sala o mazmorra.");
    if (!isGM) {
      if (run.creatorId !== senderId) throw new DgError("not-creator");
      if (run.phase !== PHASE.LOBBY) throw new DgError("not-allowed", "Solo un GM puede expulsar dentro de la mazmorra.");
    }
    if (userId === senderId && !isGM) throw new DgError("kick-self");
    const by = sender?.name ?? "?";
    if (run.phase === PHASE.LOBBY) {
      let others = [];
      let cancelled = false;
      await this.store.mutate((d) => {
        const r = d.runs[run.id];
        if (!r || r.phase !== PHASE.LOBBY) throw new DgError("room-started");
        if (r.creatorId === userId) { cancelled = true; others = r.members.filter((x) => x.userId !== userId).map((x) => x.userId); delete d.runs[run.id]; }
        else { r.members = r.members.filter((x) => x.userId !== userId); renumber(r); }
      });
      this.event({ type: "kick", run: run.id, user: this.userName(userId), by, phase: PHASE.LOBBY, spend: false, cancelled });
      this.notice([userId], isGM ? `${by} te ha sacado de la sala. No has gastado la partida de hoy.` : exitText(EXIT.LOBBY_KICKED), "warn");
      if (cancelled) this.notice(others, "Un GM ha cancelado la sala. No has gastado la partida de hoy.", "warn");
      return { phase: PHASE.LOBBY, cancelled };
    }
    if (run.phase !== PHASE.STARTING && run.phase !== PHASE.RUNNING) throw new DgError("not-allowed", `Ahora no se puede expulsar (fase ${run.phase}).`);
    const spend = m.status === MEMBER.ARRIVED && !refund;
    let queued = false;
    await this.store.mutate((d) => {
      const r = d.runs[run.id];
      if (!r) throw new DgError("room-started");
      queued = this.queueExit(r, { userId, reason: EXIT.KICK_GM, spend, refund: !!refund, by });
    });
    this.event({ type: "kick", run: run.id, user: this.userName(userId), by, phase: run.phase, status: m.status, spend, refund: !!refund, queued });
    this.advance(run.id, "expulsión");
    return { phase: run.phase, spend, queued };
  }

  /** Buzón (decisión 28): lo pide el cliente al cargar; se entrega una vez y se borra. */
  async reqMailbox(userId) {
    let entry = null;
    await this.store.mutate((s) => { entry = s.mailbox?.[userId] ?? null; if (entry) delete s.mailbox[userId]; });
    if (entry) this.event({ type: "mailbox-delivered", user: this.userName(userId), scene: this.g.scenes.get(entry.sceneId)?.name ?? null, text: entry.text });
    return entry;
  }

  /* ---------- máquina de estados ---------- */

  /** Avanza la partida todo lo posible. Una ejecución a la vez por partida; si llega otro aviso, se repite. */
  async advance(runId, why) {
    if (!this.active) return;
    if (this.busy.has(runId)) { this.again.add(runId); return; }
    this.busy.add(runId);
    try {
      do {
        this.again.delete(runId);
        for (let guard = 0; guard < 8; guard++) {
          const run = this.store.run(runId);
          if (!run || run.phase === PHASE.LOBBY) break;
          const before = run.phase;
          await this[`phase${before}`](run, why);
          if (this.store.run(runId)?.phase === before) break;
        }
      } while (this.again.has(runId));
    } catch (err) {
      this.core.state.counters.errors += 1;
      await this.event({ type: "error", where: `advance ${runId}`, phase: this.store.run(runId)?.phase, msg: err.message, stack: err.stack?.split("\n").slice(0, 3).join(" | ") });
      const run = this.store.run(runId);
      if (run?.phase === PHASE.CREATING) await this.rollbackCreating(runId, err.message);
    } finally {
      this.busy.delete(runId);
    }
  }

  async setPhase(runId, phase, patch = {}) {
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run) return;
      const from = run.phase;
      run.phase = phase;
      Object.assign(run, patch);
      this.event({ type: "phase", run: runId, from, to: phase, ...patch });
    });
  }

  async mutateMember(runId, userId, fn) {
    return this.store.mutate((s) => {
      const m = s.runs[runId]?.members.find((x) => x.userId === userId);
      return m ? fn(m, s.runs[runId], s) : null;
    });
  }

  /** CREATING: clonar la plantilla y crear un token por jugador en INICIO. */
  async phaseCREATING(run) {
    const template = this.g.scenes.get(run.templateId);
    if (!template) return this.rollbackCreating(run.id, "la plantilla ya no existe");
    const t0 = Date.now();
    const creator = this.userName(run.creatorId);
    const name = `Mazmorra · ${creator} · ${new Date().toISOString().slice(11, 16)} UTC`;
    let scene = this.g.scenes.get(run.sceneId);
    if (!scene) {
      const res = await cloneTemplate(this.core, template, { sceneId: run.sceneId, runId: run.id, name });
      scene = res.scene;
      await this.store.mutate((s) => { if (s.runs[run.id]) s.runs[run.id].steps.cloned = true; });
      this.event({ type: "cloned", run: run.id, template: template.name, scene: scene.name, uuidRefs: res.uuidRefs, ms: Date.now() - t0 });
    }
    const cells = startCells(this.core, scene);
    const placed = [];
    for (const m of [...run.members].sort((a, b) => a.order - b.order)) {
      if (m.status !== MEMBER.LOBBY) continue;
      const s = this.store.get();
      const p = this.problems(s, m.userId, { ignoreRunId: run.id, actorId: m.actorId }); // punto 5: al crear su token
      const actor = this.g.actors.get(m.actorId);
      const cell = cells.shift();
      if (p.length || !actor || !cell) {
        const code = p[0] ?? (!actor ? "no-actor" : "sin sitio en INICIO");
        await this.store.mutate((d) => { const r = d.runs[run.id]; if (r) { r.members = r.members.filter((x) => x.userId !== m.userId); renumber(r); } });
        this.notice([m.userId], `No has podido entrar en la mazmorra (${new DgError(code).message}). No has gastado la partida.`, "warn");
        this.event({ type: "member-removed", run: run.id, user: this.userName(m.userId), why: code });
        continue;
      }
      // v0.6.0.3: nadie entra Escondido (el estado venía de fuera de la mazmorra).
      if (actor.statuses?.has?.("hiding")) {
        await actor.toggleStatusEffect("hiding", { active: false });
        this.event({ type: "hiding-cleared", run: run.id, actor: actor.name });
      }
      // v1.1.7 (#12, decisión del usuario 08/12): ficha limpia. Fuera todos los estados y efectos temporales y el
      // agotamiento, antes del snapshot (lo quitado no vuelve al salir). Los efectos de sus objetos no se tocan.
      try {
        const clean = await cleanSheet(this.core, actor);
        if (clean.removed.length || clean.exhaustion) {
          this.event({ type: "arrival-cleaned", run: run.id, actor: actor.name, removed: clean.removed, exhaustion: clean.exhaustion });
          this.notice([m.userId], `Entras con la ficha limpia: se han quitado ${[...clean.removed, clean.exhaustion ? `agotamiento ${clean.exhaustion}` : null].filter(Boolean).join(", ")}.`, "info");
        }
      } catch (err) {
        this.event({ type: "error", where: "arrival-clean", actor: actor.name, msg: err.message });
      }
      // v0.6.2: acción FLEE en la ficha (una sola, por flag; decisión 27). Antes del snapshot: no es un efecto.
      try {
        const fl = await ensureFleeItem(this.core, actor);
        if (fl.action !== "ok") this.event({ type: "flee-action", run: run.id, actor: actor.name, ...fl });
      } catch (err) {
        this.event({ type: "error", where: "ensureFleeItem", actor: actor.name, msg: err.message });
      }
      const snapshot = snapshotActor(actor);
      // v1.1.9 (#3): recursos al entrar (usos, espacios, dados de golpe, PG temporales) para poder comprobar un descanso.
      try {
        this.event({ type: "snapshot", run: run.id, actor: actor.name, ...resourceSnapshot({
          items: [...(actor.items ?? [])].map((i) => ({ name: i.name, type: i.type, uses: i.system?.uses })),
          spells: actor.system?.spells ?? {}, hdSpent: [...(actor.items ?? [])].filter((i) => i.type === "class").reduce((a, i) => a + (Number(i.system?.hd?.spent) || 0), 0),
          hpTemp: actor.system?.attributes?.hp?.temp ?? 0 }) });
      } catch (err) { /* solo registro */ }
      const tok = await placePcToken(this.core, scene, actor, cell, { runId: run.id, userId: m.userId });
      await this.mutateMember(run.id, m.userId, (x) => { x.status = MEMBER.ENTERING; x.tokenId = tok.id; x.snapshot = snapshot; });
      placed.push(m.userId);
    }
    if (!placed.length) {
      await this.setPhase(run.id, PHASE.CLEANING, { result: "empty" });
      return;
    }
    const deadline = Date.now() + this.arrivalMs();
    await this.setPhase(run.id, PHASE.STARTING, { at: { ...this.store.run(run.id).at, arrivalDeadline: deadline } });
    this.net.push("dg.view", { userIds: placed, sceneId: scene.id });
    this.notice(placed, `Entrando en la mazmorra… (${Math.round(this.arrivalMs() / 1000)} s para cargar el mapa). No podrás moverte hasta que lleguen todos.`);
    this.event({ type: "tokens-placed", run: run.id, users: placed.map((u) => this.userName(u)), deadline: new Date(deadline).toISOString(), ms: Date.now() - t0 });
  }

  /** CREATING interrumpido: borrar la escena a medio clonar y volver a LOBBY. */
  async rollbackCreating(runId, why) {
    const run = this.store.run(runId);
    if (!run) return;
    try {
      if (run.sceneId) await deleteInstance(this.core, run.sceneId);
    } catch (err) {
      this.event({ type: "error", where: "rollbackCreating", msg: err.message });
    }
    await this.store.mutate((s) => {
      const r = s.runs[runId];
      if (!r) return;
      Object.assign(r, { phase: PHASE.LOBBY, sceneId: null, templateId: null, dayUtc: null, steps: {} });
      r.at.started = null;
      r.members.forEach((m) => Object.assign(m, { status: MEMBER.LOBBY, tokenId: null, snapshot: null, exit: null }));
    });
    this.event({ type: "rollback", run: runId, why });
    this.notice([run.creatorId], `No se pudo crear la mazmorra (${why}). La sala sigue abierta: puedes volver a pulsar INICIAR.`, "warn");
  }

  /** STARTING: esperar a que todos carguen la escena o venza el plazo. */
  async phaseSTARTING(run) {
    const scene = this.g.scenes.get(run.sceneId);
    if (!scene) return this.setPhase(run.id, PHASE.CLEANING, { result: "aborted" });
    // v0.6.2: salidas encoladas (huida o expulsión).
    if (run.exits?.length) { await this.processExits(run.id); run = this.store.run(run.id); if (!run) return; }
    const entering = run.members.filter((m) => m.status === MEMBER.ENTERING);
    if (entering.length && Date.now() < (run.at.arrivalDeadline ?? 0)) {
      // v0.6.1.1: mientras alguien no llega, se le vuelve a pedir que cargue la instancia (como mucho cada 10 s).
      const last = this.viewPushed?.get(run.id) ?? 0;
      if (Date.now() - last >= 10000) {
        (this.viewPushed ??= new Map()).set(run.id, Date.now());
        const ids = entering.map((m) => m.userId);
        if (last) this.event({ type: "view-resent", run: run.id, users: ids.map((u) => this.userName(u)) });
        this.net.push("dg.view", { userIds: ids, sceneId: run.sceneId });
      }
      return;
    }
    const spend = !!this.setting("dgSpendOnNoArrival");
    for (const m of entering) {
      await this.exitMember(run.id, m.userId, "no-arrival", { spend });
      this.notice([m.userId], `No cargaste el mapa a tiempo y has salido de la mazmorra.${spend ? "" : " No has gastado la partida de hoy."}`, "warn");
    }
    const fresh = this.store.run(run.id);
    const arrived = fresh.members.filter((m) => m.status === MEMBER.ARRIVED);
    if (!arrived.length) return this.setPhase(run.id, PHASE.CLEANING, { result: this.abandonedOrEmpty(fresh) });
    const level = partyLevel(arrived.map((m) => this.g.actors.get(m.actorId)?.system?.details?.level));
    const diff = fresh.difficulty === "auto" ? autoDifficulty(level, this.setting("dgAutoDifficulty")) : fresh.difficulty;
    await this.setPhase(run.id, PHASE.RUNNING, { partyLevel: level, difficultyResolved: diff, at: { ...fresh.at, running: Date.now() } });
  }

  /** RUNNING: iniciar los encuentros (una vez) y comprobar el fin. */
  async phaseRUNNING(run) {
    const scene = this.g.scenes.get(run.sceneId);
    if (!scene) return this.setPhase(run.id, PHASE.CLEANING, { result: "aborted" });
    // v0.6.2: salidas encoladas (huida, expulsión o gracia vencida). Si no queda nadie dentro, se cierra sin recompensas.
    if (run.exits?.length) { await this.processExits(run.id); run = this.store.run(run.id); if (!run) return; }
    const inside = run.members.filter((m) => m.status === MEMBER.ARRIVED);
    if (!inside.length) return this.setPhase(run.id, PHASE.CLEANING, { result: this.abandonedOrEmpty(run), at: { ...run.at, finished: Date.now() } });
    if (!run.steps.encounters) {
      const userIds = inside.map((m) => m.userId);
      if (!scene.getFlag(this.core.MOD, "encounters")?.startedAt) {
        // v0.6.0.2: la sala desplaza la dificultad de cada región: Moderada (1) = como el mapa.
        const difficultyOffset = difficultyOffsetOf(run.difficultyResolved);
        const summary = await this.core.startInstanceEncounters(scene, {
          level: run.partyLevel, size: Math.max(1, inside.length), difficultyOffset, reason: `instancia ${run.id}`
        });
        this.event({ type: "encounters", run: run.id, level: run.partyLevel, size: inside.length, difficulty: run.difficultyResolved, difficultyOffset,
          populate: summary?.populate?.map((r) => `${r.region} [${r.tipo}]: ${r.criaturas} criaturas${r.aviso ? ` (${r.aviso})` : ""}`) ?? null,
          regions: summary?.regions?.map((r) => `${r.region} [${r.dificultad}]: ${r.xp}/${r.presupuesto} XP ${r.composicion}`) ?? summary });
      }
      await this.store.mutate((s) => { if (s.runs[run.id]) s.runs[run.id].steps.encounters = true; });
      // v0.6.0.1: sin ninguna criatura elegida la mazmorra terminaría al instante. Se cierra sin gastar la partida.
      const chosen = scene.tokens.filter((t) => t.getFlag(this.core.MOD, "selected") && countsAsVisible(this.core, t)).length;
      if (!chosen) {
        await this.store.mutate((s) => {
          const r = s.runs[run.id];
          if (!r) return;
          for (const m of r.members) if (m.dailySpent && m.status === MEMBER.ARRIVED) { refundDaily(s, dailyKey(m.userId, m.actorId), r.dayUtc); m.dailySpent = false; }
        });
        this.event({ type: "empty-map", run: run.id, template: this.g.scenes.get(run.templateId)?.name ?? run.templateId });
        this.notice(userIds, "No se pudo poblar la mazmorra (ninguna criatura para este mapa y nivel) y se ha cerrado. No has gastado la partida de hoy. Avisa a un GM.", "warn");
        return this.setPhase(run.id, PHASE.CLEANING, { result: "empty-map" });
      }
      await scene.setFlag(this.core.MOD, "watch", true);
      const label = this.core.selectorOf?.(run.difficultyResolved)?.label ?? this.core.DIFF_LABELS[run.difficultyResolved] ?? run.difficultyResolved;
      const off = difficultyOffsetOf(run.difficultyResolved);
      this.notice(userIds, `¡La mazmorra ha comenzado! Nivel del grupo ${run.partyLevel}, dificultad ${label} (${off === 0 ? "como el mapa" : `${off > 0 ? "+" : ""}${off} sobre el mapa`}). Ya puedes moverte.`);
      return; // se vuelve a comprobar el fin con el siguiente evento
    }
    const st = completionStatus(this.core, scene);
    // v0.6.0.4 (adelantado de la v0.6.2): muerte de todo el grupo = ningún PJ en pie (muertos o a 0 PG) con hostiles
    // vivos. Mazmorra perdida: 0 XP, 0 loot, todos salen (gasta la partida), se restauran y se borra la instancia.
    if (!st.done && st.alive.length) {
      const down = inside.map((m) => ({ m, a: this.g.actors.get(m.actorId) }))
        .map(({ m, a }) => ({ m, name: a?.name ?? m.actorId, dead: !!a?.statuses?.has?.("dead"), hp: Number(a?.system?.attributes?.hp?.value) || 0 }));
      let mode = "zero";
      try { mode = this.g.settings.get(this.core.MOD, "defeatMode") === "deathSaves" ? "deathSaves" : "zero"; } catch (err) { /* sin registrar */ }
      if (inside.every((m) => pcIsOut(this.g.actors.get(m.actorId), mode, this.core.MOD))) {
        this.event({ type: "defeat", run: run.id, xpLost: run.xp, pcs: down.map((d) => `${d.name} ${d.dead ? "muerto" : `${d.hp} PG`}`), hostiles: st.alive });
        this.notice(inside.map((m) => m.userId), "Todo el grupo ha caído. La mazmorra se ha perdido: sin XP ni botín. Tu personaje se ha restaurado y has gastado la partida de hoy.", "warn");
        for (const m of inside) await this.exitMember(run.id, m.userId, "defeat", { spend: true });
        return this.setPhase(run.id, PHASE.CLEANING, { result: "defeat", at: { ...this.store.run(run.id).at, finished: Date.now() } });
      }
    }
    if (!st.done) return;
    this.event({ type: "complete", run: run.id, xpCombats: run.xp, regions: st.regions });
    await this.setPhase(run.id, PHASE.REWARDING, { result: "completed" });
  }

  /** v0.6.2: resultado al quedarse sin nadie dentro: "abandoned" si salieron por huida o expulsión. */
  abandonedOrEmpty(run) {
    const indiv = new Set(Object.values(EXIT));
    return run.members.some((m) => m.arrivedAt && indiv.has(m.exit?.reason)) ? "abandoned" : "empty";
  }

  /**
   * v0.6.1: plan de recompensas. Se calcula una sola vez, antes de restaurar a nadie (el estado Muerto aún se ve), y
   * se guarda con la tirada del objeto en run.rewards: tras una recarga no se vuelve a tirar.
   */
  async computeRewards(run, { roll = true } = {}) {
    const cfg = this.rewardsConfig();
    const scene = run.sceneId ? this.g.scenes.get(run.sceneId) : null;
    const defeated = scene ? defeatedHostiles(this.core, scene) : [];
    const creatures = defeated.map((t) => ({ name: t.name, xp: creatureXp(this.core, t), ...regionStepOf(this.core, scene, t) }));
    // v1.1.15: factor de XP por dificultad de la región y nivel medio del grupo (ventana de recompensas).
    const byDiff = xpByDifficulty(creatures, cfg.xpFactors, run.partyLevel);
    const xpBase = scene ? byDiff.base : Number(run.xp) || 0;
    const xpTotal = scene ? byDiff.total : xpBase;
    const dead = new Set(run.members.filter((m) => m.status === MEMBER.ARRIVED && this.g.actors.get(m.actorId)?.statuses?.has?.("dead")).map((m) => m.userId));
    const plan = planRewards({ members: run.members, creatorId: run.creatorId, level: Number(run.partyLevel) || 1, dead, xpTotal, cfg });
    plan.xp.creatures = creatures;
    plan.xp.base = xpBase;
    plan.xp.regions = byDiff.regions.map((g) => ({ ...g, label: g.step === null ? null : STEP_LABELS[g.step] }));
    plan.xp.combats = Number(run.xp) || 0;
    plan.xp.source = scene ? "criaturas derrotadas" : "combates (sin escena)";
    // v1.1.7 (#9): red de seguridad. Si las criaturas derrotadas suman menos que los combates (sin contar huidos, que
    // tampoco suman en combat-end), algo no se ha contado: queda en el registro para el GM.
    if (scene && xpBase < (Number(run.xp) || 0)) {
      this.event({ type: "dg-rewards-mismatch", run: run.id, xpCreatures: xpBase, xpCombats: Number(run.xp) || 0, creatures: creatures.map((c) => `${c.name} ${c.xp}`) });
    }
    await this.addLoot(plan, run, scene, defeated, cfg, { roll });
    plan.at = Date.now();
    return plan;
  }

  /**
   * v1.1.0 – Bloque D (puntos 16–18): monedas y objetos de la escena (plantilla), de los encuentros resueltos y de las
   * criaturas derrotadas. Las monedas se reparten a partes iguales entre los PJ con derecho; los objetos van al único PJ
   * con derecho o, si hay varios, a votación (punto 19). Sin flags en la plantilla: como en la 1.0.2 (bolsa por nivel y
   * una tirada en la tabla del nivel del grupo).
   */
  async addLoot(plan, run, scene, defeated, cfg, { roll = true } = {}) {
    const MOD = this.core.MOD;
    const rollGp = async (f) => { try { return Math.max(0, Math.floor((await new globalThis.Roll(f).evaluate()).total)); } catch (err) { return 0; } };
    const coinParts = [];
    const items = [];
    const drawLog = []; // v1.1.1 (punto 12): cada tirada de tabla, con la fila o el motivo
    const creatureLog = [];
    const sceneLoot = normalizeLoot(scene?.getFlag?.(MOD, "loot"), SCENE_LOOT_DEFAULT);
    if (sceneLoot.coins.mode === "purse") coinParts.push({ source: "escena (bolsa por nivel)", gp: plan.coins.purseGp });
    else if (sceneLoot.coins.mode === "formula" && roll) coinParts.push({ source: `escena (${sceneLoot.coins.formula})`, gp: await rollGp(sceneLoot.coins.formula) });
    const fixed = (lt, source) => { for (const it of lt.items) for (let q = 0; q < it.qty; q++) items.push({ uuid: it.uuid, name: it.name ?? null, source }); };
    const draws = async (n, source, type = null) => {
      for (let i = 0; i < n; i++) {
        // v1.1.12 (#12): una sola tirada; con tipo de tesoro, el objeto se busca dentro de la categoría que salió.
        const r = type
          ? await drawLootOfType(this.core, cfg, plan.level, type).catch((err) => ({ none: `error: ${err.message}` }))
          : await drawLoot(this.core, cfg, plan.level).catch((err) => ({ none: `error: ${err.message}` }));
        drawLog.push({ source, type, category: r?.category ?? null, result: r?.uuid ? r.name : null, none: r?.uuid ? null : r?.none ?? "Nada", ...(r?.matched ? { matched: r.matched, first: r.first ?? null } : {}) });
        if (r?.uuid) items.push({ uuid: r.uuid, name: r.name, source, category: r.category ?? null, categoryTable: r.categoryTable ?? null });
      }
    };
    fixed(sceneLoot, "escena");
    if (roll) await draws(sceneLoot.rolls, "escena");
    // v1.1.1 (punto 8c, decisión del usuario 01/12): una mazmorra completada da al menos un objeto de final de mazmorra
    // (la tirada de escena). Si salió "Nada", se vuelve a tirar (hasta 10); si sigue sin salir, un objeto de la categoría
    // más común de la tabla del nivel. No se aplica a las tiradas por criatura ni a las de las regiones.
    plan.lootGuaranteed = null;
    if (roll && sceneLoot.rolls > 0 && !items.some((x) => x.source === "escena")) {
      const gd = await guaranteedDraw(() => drawLoot(this.core, cfg, plan.level).catch((err) => ({ none: `error: ${err.message}` })), { tries: 10 });
      let got = gd.got;
      if (!got) { const fb = await fallbackLoot(this.core, plan.level).catch((err) => ({ none: `error: ${err.message}` })); if (fb?.uuid) got = fb; }
      if (got) items.push({ uuid: got.uuid, name: got.name, source: "escena (garantizado)", category: got.category ?? null, categoryTable: got.categoryTable ?? null });
      plan.lootGuaranteed = { tries: gd.tries, discarded: gd.discarded, fallback: !gd.got && !!got, item: got?.name ?? null };
      this.event({ type: "loot-guaranteed", run: run.id, ...plan.lootGuaranteed });
    }
    // Encuentros resueltos (regiones Encuentro-… y Jefe-…).
    if (scene) {
      const st = completionStatus(this.core, scene);
      for (const r of this.core.encounterRegions(scene)) {
        if (!st.regions.find((x) => x.region === r.region.name)?.resuelto) continue;
        const rl = normalizeLoot(r.region.getFlag?.(MOD, "loot") ?? r.region.flags?.[MOD]?.loot, REGION_LOOT_DEFAULT);
        if (rl.coins.mode === "formula" && roll) coinParts.push({ source: `${r.region.name} (${rl.coins.formula})`, gp: await rollGp(rl.coins.formula) });
        fixed(rl, r.region.name);
        if (roll) await draws(rl.rolls, r.region.name);
      }
    }
    // Criaturas derrotadas (tipo de tesoro de su ficha 2024 y VD).
    const lootCfg = mergeCreatureLoot(cfg.creatureLoot);
    if (roll && defeated.length) {
      const list = defeated.map((t) => ({ name: t.name, cr: Number(t.actor?.system?.details?.cr) || 0, types: treasureTypesOf(t.actor) }));
      for (const c of list) creatureLog.push({ name: c.name, cr: c.cr, tier: crTier(c.cr), types: c.types.length ? c.types : ["sin tesoro"] });
      const gps = new Map();
      for (const c of list) if (c.types.includes("individual") || c.types.includes("any")) gps.set(c, await rollGp(lootCfg.tiers[crTier(c.cr)].coins));
      const cl = creatureLootPlan(list, lootCfg, { roll: (f, c) => gps.get(c) ?? 0 });
      if (cl.coinsGp) coinParts.push({ source: `criaturas (${cl.coinRolls.map((x) => `${x.name} ${x.gp}`).join(", ")})`, gp: cl.coinsGp });
      for (const ir of cl.itemRolls) await draws(1, `${ir.name} (${ir.type})`, ir.type);
    }
    // Nombre de los objetos fijos (la plantilla guarda el UUID). v1.1.1 (punto 26): valor en po y rareza de cada objeto.
    for (const it of items) {
      const d = await globalThis.fromUuid?.(it.uuid).catch(() => null);
      if (!it.name) it.name = d?.name ?? it.uuid;
      it.gp = priceGp(d?.system?.price);
      it.rarity = d?.system?.rarity || null;
    }
    // Monedas: siempre a partes iguales (decisión del usuario).
    const gp = coinParts.reduce((a, x) => a + x.gp, 0);
    const shares = splitEven(Math.round(gp * 100), plan.coins.to);
    plan.coins = { ...plan.coins, purseGp: gp, totalCp: Math.round(gp * 100), parts: coinParts,
      shares: Object.fromEntries(Object.entries(shares).map(([u, cp]) => [u, { cp, coins: toCoins(cp, cfg.denominations) }])) };
    // Objetos.
    const eligible = plan.entered ? Object.keys(plan.rights).filter((u) => cfg.rights[plan.rights[u]]?.item) : [];
    const order = (run.members ?? []).filter((m) => eligible.includes(m.userId)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((m) => m.userId);
    plan.itemEligible = order;
    plan.items = items.map((x, i) => ({ ...x, idx: i, to: order.length === 1 ? order[0] : null }));
    plan.vote = { needed: roll && order.length > 1 && plan.items.length > 0, done: false,
      why: !plan.items.length ? "0 objetos" : order.length <= 1 ? (order.length ? "un solo PJ con derecho" : "nadie con derecho") : null };
    plan.lootLog = { draws: drawLog, creatures: creatureLog, guaranteed: plan.lootGuaranteed ?? null }; // v1.1.1 (punto 12)
    // Compatibilidad (1.0.2): el primer objeto como "objeto" del plan.
    plan.item = plan.items[0] ? { ...plan.items[0], to: plan.items[0].to } : { none: !plan.entered ? "nadie entró" : !order.length ? "nadie con derecho" : roll ? "ninguno" : "se sortea al completar" };
  }

  /**
   * v1.1.0 (punto 19): reparto Necesidad / Codicia / Paso (fuera de SOLO). Abre la votación (300 s), espera a que voten
   * todos o al plazo, y la resuelve. Devuelve true mientras hay que esperar.
   */
  async lootVoteStep(runId) {
    const r = this.store.run(runId);
    const plan = r?.rewards;
    if (!plan?.vote?.needed || plan.vote.done) return false;
    const voters = plan.itemEligible.filter((u) => r.members.find((m) => m.userId === u)?.status === MEMBER.ARRIVED && this.g.users.get(u)?.active);
    const items = plan.items.map((x) => ({ idx: x.idx, name: x.name, source: x.source, gp: x.gp ?? null, value: fmtGp(x.gp ?? null), rarity: x.rarity ? (RARITY_ES[x.rarity] ?? x.rarity) : null, rarityKey: x.rarity ?? null })); // v1.1.1 (punto 26)
    if (!r.lootVote) {
      let sec = 300;
      try { sec = Math.max(30, Number(this.setting("dgRollWindowSec")) || 300); } catch (err) { /* sin ajuste */ }
      const deadline = Date.now() + sec * 1000;
      await this.store.mutate((s) => { if (s.runs[runId]) s.runs[runId].lootVote = { deadline, votes: {}, startedAt: Date.now() }; });
      this.net.push("dg.loot-open", { userIds: voters, runId, items, deadline });
      this.event({ type: "loot-vote-start", run: runId, items: items.map((x) => `${x.name} (${x.value})`), voters: voters.map((u) => this.userName(u)), sec });
      await this.chat(r, `<h3>Reparto del botín</h3><p>${items.length} objeto(s): ${items.map((x) => `<b>${x.name ?? "?"}</b>`).join(", ")}. Tenéis ${Math.round(sec / 60 * 10) / 10} min para votar Necesidad, Codicia o Paso.</p>`);
      setTimeout(() => this.advance(runId, "plazo del reparto"), sec * 1000 + 500);
      return true;
    }
    if (Date.now() < r.lootVote.deadline && !allVoted(items, r.lootVote.votes, voters)) return true;
    const res = resolveLootVotes(items, r.lootVote.votes, plan.itemEligible);
    await this.store.mutate((s) => {
      const run = s.runs[runId];
      if (!run?.rewards) return;
      for (const x of res) { const it = run.rewards.items.find((i) => i.idx === x.idx); if (it) { it.to = x.to; it.vote = { how: x.how, rolls: x.rolls }; } }
      run.rewards.vote.done = true;
      run.rewards.item = run.rewards.items[0] ? { ...run.rewards.items[0] } : run.rewards.item;
    });
    this.net.push("dg.loot-close", { userIds: plan.itemEligible, runId });
    const fresh = this.store.run(runId);
    this.event({ type: "loot-vote-result", run: runId, late: Date.now() >= r.lootVote.deadline,
      results: fresh.rewards.items.map((x) => ({ item: x.name, gp: x.gp ?? null, to: x.to ? this.userName(x.to) : null, how: x.vote?.how ?? null, rolls: (x.vote?.rolls ?? []).map((y) => `${this.userName(y.userId)} ${VOTE_ES[y.vote] ?? y.vote} ${y.roll}`) })) });
    const HOW = { need: "Necesidad", greed: "Codicia", sorteo: "sorteo (todos pasaron)", solo: "único con derecho", nadie: "nadie" };
    await this.chat(fresh, `<h3>Reparto del botín</h3><ul>${fresh.rewards.items.map((x) => `<li><b>${x.name ?? "?"}</b>${x.gp !== null && x.gp !== undefined ? ` (${fmtGp(x.gp)})` : ""} → ${x.to ? this.actorNameOf(fresh, x.to) : "nadie"} (${HOW[x.vote?.how] ?? "—"}${(x.vote?.rolls ?? []).length ? `: ${(x.vote.rolls).map((y) => `${this.actorNameOf(fresh, y.userId)} ${y.roll}`).join(", ")}` : ""})</li>`).join("")}</ul>`);
    return false;
  }

  actorNameOf(run, userId) {
    const m = run.members.find((x) => x.userId === userId);
    return this.g.actors.get(m?.actorId)?.name ?? this.userName(userId);
  }

  /** Mensaje de chat susurrado a los que entraron y a los GM. */
  async chat(run, content) {
    const whisper = [...new Set([...run.members.filter((m) => !!m.arrivedAt).map((m) => m.userId), ...this.g.users.filter((u) => u.isGM).map((u) => u.id)])];
    try { await globalThis.ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content, whisper }); } catch (err) { /* sin chat */ }
  }

  /** v1.1.0 (punto 19): voto de un jugador. votes: { idx: "need" | "greed" | "pass" }. */
  async reqLootVote(userId, { runId, votes } = {}) {
    const r = this.store.run(runId);
    const plan = r?.rewards;
    if (!r || r.phase !== PHASE.REWARDING || !plan?.vote?.needed || plan.vote.done || !r.lootVote) throw new DgError("not-allowed", "El reparto ya ha terminado.");
    if (!plan.itemEligible.includes(userId)) throw new DgError("not-allowed", "No tienes derecho a objetos en este reparto.");
    if (Date.now() > r.lootVote.deadline + 2000) throw new DgError("not-allowed", "Se acabó el plazo del reparto.");
    const clean = {};
    for (const it of plan.items) { const v = votes?.[it.idx]; if (VOTES.includes(v)) clean[it.idx] = v; }
    await this.store.mutate((s) => { const lv = s.runs[runId]?.lootVote; if (lv) lv.votes[userId] = { ...(lv.votes[userId] ?? {}), ...clean }; });
    this.event({ type: "loot-vote", run: runId, user: this.userName(userId), votes: Object.fromEntries(Object.entries(clean).map(([k, v]) => [plan.items[k]?.name ?? k, VOTE_ES[v]])) });
    this.advance(runId, "voto del reparto");
    return { ok: true };
  }

  /** Texto de lo que recibe un miembro. */
  shareText(plan, userId) {
    const sh = shareOf(plan, userId);
    const parts = [];
    if (sh.xp) parts.push(`${sh.xp} XP`);
    if (sh.cp) parts.push(coinsText(sh.coins));
    for (const it of sh.items ?? []) parts.push(it.name ?? "objeto");
    return { sh, text: parts.length ? parts.join(", ") : "nada" };
  }

  /**
   * REWARDING (v0.6.1): plan (una vez) → por cada PJ dentro: salida (token, escena de retorno, restauración, gasto) y
   * entrega de su parte, marcada en run.delivered → resumen en el chat y avisos → limpieza.
   */
  async phaseREWARDING(run) {
    if (!run.rewards) {
      const plan = await this.computeRewards(run);
      await this.store.mutate((s) => { if (s.runs[run.id] && !s.runs[run.id].rewards) s.runs[run.id].rewards = plan; });
      const p = this.store.run(run.id).rewards;
      this.event({ type: "rewards-plan", run: run.id, level: p.level, entered: p.entered,
        rights: Object.fromEntries(Object.entries(p.rights).map(([u, r]) => [this.userName(u), r])),
        xp: { total: p.xp.total, base: p.xp.base ?? p.xp.total, factors: (p.xp.regions ?? []).map((g) => `${g.region ?? "sin región"} [${g.label ?? "—"}]: ${g.base} × ${g.factor} = ${g.total}`), perPc: p.xp.perPc, to: p.xp.to.map((u) => this.userName(u)), source: p.xp.source, combats: p.xp.combats, creatures: p.xp.creatures.map((c) => `${c.name} ${c.xp}`) },
        coins: { purseGp: p.coins.purseGp, totalCp: p.coins.totalCp, shares: Object.fromEntries(Object.entries(p.coins.shares).map(([u, x]) => [this.userName(u), `${x.cp} pc = ${coinsText(x.coins)}`])) },
        item: { ...p.item, to: p.item.to ? this.userName(p.item.to) : null },
        // v1.1.1 (punto 12): detalle del loot
        coinParts: (p.coins.parts ?? []).map((x) => `${x.source}: ${x.gp} po`), items: (p.items ?? []).map((x) => `${x.name} (${x.source}${x.gp !== null && x.gp !== undefined ? `, ${fmtGp(x.gp)}` : ""})${x.to ? ` → ${this.userName(x.to)}` : ""}`),
        loot: p.lootLog ?? null, vote: p.vote ?? null });
      // Resumen del botín en el chat para todos (también sin objetos, con el motivo).
      const why = [];
      for (const c of p.lootLog?.creatures ?? []) if (c.types.includes("sin tesoro")) why.push(`${c.name}: sin tesoro`);
      const fled = (this.g.scenes.get(run.sceneId)?.tokens ?? []).filter?.((t) => t.getFlag?.(this.core.MOD, "fled")).map((t) => `${t.name}: huyó`) ?? [];
      const itemsTxt = (p.items ?? []).length ? (p.items ?? []).map((x) => `<b>${x.name}</b>${x.gp !== null && x.gp !== undefined ? ` (${fmtGp(x.gp)})` : ""}`).join(", ") : `ninguno${[...why, ...fled].length ? ` (${[...why, ...fled].slice(0, 6).join("; ")})` : ""}`;
      await this.chat(this.store.run(run.id), `<h3>Botín</h3><p>${fmtGp(p.coins.purseGp)} a repartir. Objetos: ${itemsTxt}.</p>`);
    }
    // v1.1.0 (punto 19): reparto de los objetos antes de sacar a nadie (los PJ siguen dentro mientras votan).
    if (await this.lootVoteStep(run.id)) return;
    const plan = this.store.run(run.id).rewards;
    const inside = this.store.run(run.id).members.filter((m) => m.status === MEMBER.ARRIVED);
    for (const m of inside) await this.exitMember(run.id, m.userId, "completed", { spend: true });
    // Entrega: a todos los que entraron (los que no tienen derecho reciben 0 y no se toca su ficha). Si una entrega
    // falla, se reintenta con el temporizador (hasta 3 intentos) antes de pasar a la limpieza.
    let retry = false;
    for (const m of this.store.run(run.id).members.filter((x) => !!x.arrivedAt)) {
      const prev = this.store.run(run.id).delivered?.[m.userId];
      if (prev?.done) continue;
      const attempt = (Number(prev?.attempts) || 0) + 1;
      const actor = this.g.actors.get(m.actorId);
      const { sh, text } = this.shareText(plan, m.userId);
      let res = null, error = null;
      try {
        if (actor && (sh.xp || sh.cp || sh.items?.length)) res = await deliverToActor(actor, run.id, { xp: sh.xp, coins: sh.coins, items: sh.items }, { mod: this.core.MOD });
      } catch (err) {
        error = err.message;
      }
      const giveUp = !!error && attempt >= 3;
      await this.store.mutate((s) => {
        const r = s.runs[run.id];
        if (!r) return;
        r.delivered ??= {};
        r.delivered[m.userId] = { done: !error || giveUp, attempts: attempt, xp: sh.xp, cp: sh.cp, item: sh.items?.map((x) => x.name).join(", ") || null, error, at: Date.now() };
      });
      this.event({ type: "reward-delivered", run: run.id, user: this.userName(m.userId), actor: actor?.name ?? m.actorId, right: sh.right,
        xp: sh.xp, coins: sh.cp ? coinsText(sh.coins) : null, item: sh.items?.map((x) => x.name).join(", ") || null, applied: res, error, attempt,
        xpNow: actor?.system?.details?.xp?.value ?? null, currencyNow: actor?.system?.currency ? { ...actor.system.currency } : null });
      if (error && !giveUp) { retry = true; continue; }
      if (error) this.notice([m.userId], `No se pudo entregar parte de tus recompensas (${error}). Avisa a un GM.`, "error");
      // v0.6.2: quien huyó o fue expulsado ya recibió su aviso al salir; solo se le avisa si los derechos le dan algo.
      else if (sh.right === "out") { if (text !== "nada") this.notice([m.userId], `Tu grupo ha completado la mazmorra. Recibes ${text}.`); }
      else this.notice([m.userId], `¡Mazmorra completada! ${sh.right === "dead" ? "Tu personaje murió: " : ""}Recibes ${text}. Tu personaje se ha restaurado.`);
    }
    if (retry) return; // el temporizador vuelve a intentarlo
    const fresh = this.store.run(run.id);
    if (!fresh.steps?.announced) {
      await this.announceRewards(fresh);
      await this.store.mutate((s) => { if (s.runs[run.id]) s.runs[run.id].steps.announced = true; });
    }
    await this.setPhase(run.id, PHASE.CLEANING, { at: { ...this.store.run(run.id).at, finished: Date.now() } });
  }

  /** Resumen en el chat, susurrado a los que entraron y a los GM. */
  async announceRewards(run) {
    const plan = run.rewards;
    const entered = run.members.filter((m) => !!m.arrivedAt).sort((a, b) => a.order - b.order);
    const rows = entered.map((m) => {
      const { sh, text } = this.shareText(plan, m.userId);
      const name = this.g.actors.get(m.actorId)?.name ?? this.userName(m.userId);
      return `<li><b>${name}</b> (${RIGHT_LABEL[sh.right] ?? sh.right}): ${text}</li>`;
    }).join("");
    const items = (plan.items ?? []).length ? plan.items.map((x) => `${x.name ?? "?"} (${x.source ?? "—"})`).join(", ") : `ninguno (${plan.item?.none ?? "—"})`;
    const content = `<h3>¡Mazmorra completada!</h3><p>Nivel del grupo ${plan.level}. XP: <b>${plan.xp.total}</b> (${plan.xp.creatures.length} criaturas derrotadas). `
      + `Monedas: <b>${plan.coins.purseGp} po</b>, a partes iguales. Objetos: <b>${items}</b>.</p><ul>${rows}</ul>`;
    const whisper = [...new Set([...entered.map((m) => m.userId), ...this.g.users.filter((u) => u.isGM).map((u) => u.id)])];
    try {
      await globalThis.ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content, whisper, flags: { [this.core.MOD]: { rewards: run.id } } });
    } catch (err) {
      this.event({ type: "error", where: "announceRewards", msg: err.message });
    }
  }

  /** CLEANING: sacar a quien quede, borrar combates y escena, comprobar y olvidar la partida. */
  async phaseCLEANING(run) {
    // v0.6.2.1: primero se termina el combate (y la IA en curso); después salen los PJ que queden.
    if (run.sceneId && sceneCombats(this.core, run.sceneId).length) {
      const res = await deleteCombats(this.core, run.sceneId).catch((err) => { this.event({ type: "error", where: "deleteCombats", msg: err.message }); return []; });
      if (res.length) this.event({ type: "combats-ended", run: run.id, reason: run.result ?? "cierre", combats: res });
    }
    for (const m of run.members.filter((x) => x.status === MEMBER.ENTERING || x.status === MEMBER.ARRIVED)) {
      await this.exitMember(run.id, m.userId, run.result === "aborted" ? "aborted" : "closed", { spend: false });
    }
    if (run.sceneId) await deleteInstance(this.core, run.sceneId);
    const left = run.sceneId ? instanceLeftovers(this.core, run.sceneId) : { scene: false, combats: 0 };
    if (left.scene || left.combats) {
      this.event({ type: "cleaning-retry", run: run.id, left });
      return; // el temporizador lo vuelve a intentar
    }
    const fresh = this.store.run(run.id);
    await this.store.mutate((s) => { delete s.runs[run.id]; });
    this.event({ type: "closed", run: run.id, result: fresh?.result ?? null, xp: fresh?.rewards?.xp?.total ?? fresh?.xp ?? 0,
      members: fresh?.members.map((m) => `${this.userName(m.userId)}: ${m.exit?.reason ?? m.status}${m.exit?.spent ? " (gasta)" : ""}`) });
    if (!["completed", "empty-map", "defeat"].includes(fresh?.result)) {
      // v0.6.2: quien salió antes (huida, expulsión) ya recibió su aviso.
      const indiv = new Set(Object.values(EXIT));
      const ids = fresh?.members.filter((m) => m.exit?.reason !== "no-arrival" && !indiv.has(m.exit?.reason)).map((m) => m.userId) ?? [];
      this.notice(ids, fresh?.result === "aborted" ? "Un GM ha cerrado la mazmorra. No has gastado la partida de hoy." : "La mazmorra se ha cerrado.", "warn");
    }
  }

  /**
   * Salida de un PJ: borrar su token, restaurar el actor y gastar (o no) la partida. Cada paso se marca: tras una
   * recarga solo se repite lo pendiente.
   */
  async exitMember(runId, userId, reason, { spend, refund = false, by = null }) {
    await this.mutateMember(runId, userId, (m) => {
      m.exit ??= { reason, at: Date.now(), tokenDeleted: false, restored: false, spent: null };
    });
    const run = this.store.run(runId);
    const m = run?.members.find((x) => x.userId === userId);
    if (!m) return;
    const scene = run.sceneId ? this.g.scenes.get(run.sceneId) : null;
    // v0.6.0.1: llevar al jugador a la escena de retorno antes de borrar su token y la instancia.
    if (!m.exit.returned) {
      const target = this.returnSceneFor(m, run);
      if (target) this.net.push("dg.view", { userIds: [userId], sceneId: target.id });
      await this.mutateMember(runId, userId, (x) => { x.exit.returned = target?.id ?? "none"; });
    }
    if (!m.exit.tokenDeleted) {
      // v0.6.2: salida individual (huida, expulsión): fuera de los combates antes de borrar el token (si es su turno, se
      // pasa primero) y el combate sigue para el resto.
      // v0.6.2.1: cierre para todos (abortar, derrota, completar, cierre): el combate se termina antes de sacar a nadie.
      // Antes se pasaba el turno PJ a PJ: arrancaba la IA del siguiente NPC y el borrado del combate la pillaba a medias
      // (F4, 17/10: "Cannot read properties of undefined (reading '_id')").
      if (!m.exit.combatRemoved && scene) {
        const indiv = Object.values(EXIT).includes(reason);
        // v1.0.1: el token se marca como "saliendo" antes de sacarlo del combate: las evaluaciones de visión lo ignoran
        // y no lo vuelven a añadir mientras se borra (antes quedaba un combatiente nulo, "Contendiente desconocido").
        const leavingTok = scene.tokens.get(m.tokenId);
        if (leavingTok) {
          try { await leavingTok.update({ [`flags.${this.core.MOD}.leaving`]: true }, { [this.core.MOD]: { setup: true } }); } catch (err) { /* sigue */ }
        }
        let res = [];
        try {
          res = indiv ? await removePcFromCombats(this.core, scene.id, m.tokenId) : await deleteCombats(this.core, scene.id);
        } catch (err) { this.event({ type: "error", where: indiv ? "removePcFromCombats" : "deleteCombats", msg: err.message }); }
        if (res.length) this.event({ type: indiv ? "combat-left" : "combats-ended", run: runId, user: this.userName(userId), reason, combats: res });
        await this.mutateMember(runId, userId, (x) => { x.exit.combatRemoved = true; });
      }
      const tok = scene?.tokens.get(m.tokenId);
      if (tok) await tok.delete();
      await this.mutateMember(runId, userId, (x) => { x.exit.tokenDeleted = true; });
    }
    if (!m.exit.restored) {
      const actor = this.g.actors.get(m.actorId);
      let report = null;
      // v1.1.9 (#4): las armas lanzadas que siguen en el suelo vuelven antes de restaurar.
      if (actor) { try { await this.core.beforeRestore?.(actor); } catch (err) { this.event({ type: "error", where: "beforeRestore", msg: err.message }); } }
      if (actor && m.snapshot) report = await applyRestore(actor, planRestore(actor, m.snapshot, RESTORE_RULES, { mod: this.core.MOD }), { mod: this.core.MOD });
      await this.mutateMember(runId, userId, (x) => { x.exit.restored = true; });
      this.event({ type: "restored", run: runId, user: this.userName(userId), actor: actor?.name ?? m.actorId, report: report ?? "sin snapshot" });
    }
    if (m.exit.spent === null) {
      await this.mutateMember(runId, userId, (x, r, s) => {
        // v0.6.2: refund (expulsión de GM con devolución) no gasta y devuelve la partida si ya se había gastado.
        const key = dailyKey(userId, x.actorId);
        if (refund) { if (x.dailySpent) { refundDaily(s, key, r.dayUtc); x.dailySpent = false; } x.exit.spent = false; return; }
        if (spend && !x.dailySpent) { spendDaily(s, key, r.dayUtc); x.dailySpent = true; }
        x.exit.spent = !!x.dailySpent;
      });
    }
    await this.mutateMember(runId, userId, (x) => { x.status = MEMBER.EXITED; delete x.offlineSince; });
    // v0.6.2: avisos de las salidas individuales y buzón para quien no está conectado (decisión 28).
    const done = this.store.run(runId)?.members.find((x) => x.userId === userId);
    const indiv = Object.values(EXIT).includes(reason);
    const online = !!this.g.users.get(userId)?.active;
    const text = exitText(reason, { spent: !!done?.exit?.spent, by });
    let mailbox = false;
    if (indiv && online) this.notice([userId], text, "warn");
    if (!online && !done?.exit?.mailed) {
      const ret = done?.exit?.returned;
      await this.store.mutate((s) => {
        s.mailbox[userId] = { sceneId: ret && ret !== "none" ? ret : null, text, at: Date.now() };
        const x = s.runs[runId]?.members.find((y) => y.userId === userId);
        if (x?.exit) x.exit.mailed = true;
      });
      mailbox = true;
    }
    if (indiv && scene) {
      const name = this.g.actors.get(m.actorId)?.name ?? this.userName(userId);
      const what = reason === EXIT.FLED ? "huye de la mazmorra" : reason === EXIT.KICK_DISCONNECT ? "sale de la mazmorra (se desconectó)" : "ha sido expulsado de la mazmorra";
      const others = (this.store.run(runId)?.members ?? []).filter((x) => x.userId !== userId && (x.status === MEMBER.ARRIVED || x.status === MEMBER.ENTERING)).map((x) => x.userId);
      this.notice(others, `${name} ${what}. La mazmorra sigue.`, "info");
      try { await this.core.say?.(scene, `<p><b>${name}</b> ${what}.</p>`); } catch (err) { /* el chat no es imprescindible */ }
    }
    // v1.1.1 (punto 25.5): el grupo pierde un miembro con la mazmorra en marcha → se recalculan las regiones sin tocar.
    if (indiv && scene) {
      const r2 = this.store.run(runId);
      const left = (r2?.members ?? []).filter((x) => x.status === MEMBER.ARRIVED).length;
      if (r2?.phase === PHASE.RUNNING && left >= 1 && this.core.recalcUntouchedRegions) {
        try { await this.core.recalcUntouchedRegions(scene, { level: r2.partyLevel, size: left, difficultyOffset: difficultyOffsetOf(r2.difficultyResolved), reason: `instancia ${runId}: ${left} PJ` }); }
        catch (err) { this.event({ type: "error", where: "recalcUntouchedRegions", msg: err.message }); }
      }
    }
    // v0.6.0.6: el registro anota la escena de retorno (prueba A7).
    const ret = this.store.run(runId)?.members.find((x) => x.userId === userId)?.exit?.returned ?? null;
    this.event({ type: "exit", run: runId, user: this.userName(userId), reason, spend: !!spend, spent: !!done?.exit?.spent, refund: !!refund, by, online, mailbox,
      returnedTo: ret === "none" ? "no mover" : this.g.scenes.get(ret)?.name ?? ret });
  }

  /**
   * Escena de retorno (v0.6.0.1). Ajuste dgReturnScene: "" = la escena desde la que entró (si no se sabe o ya no
   * existe, la escena activa); "none" = no mover; un id = esa escena. Nunca una instancia.
   */
  returnSceneFor(m, run) {
    const mode = this.setting("dgReturnScene") ?? "";
    if (mode === "none") return null;
    const ok = (sc) => sc && !sc.getFlag(this.core.MOD, "instance") && sc.id !== run.sceneId ? sc : null;
    if (mode) return ok(this.g.scenes.get(mode)) ?? ok(this.g.scenes.active);
    return ok(this.g.scenes.get(m.originSceneId)) ?? ok(this.g.scenes.active);
  }

  /* ---------- herramientas de GM (pruebas) ---------- */

  async abort(runId) {
    const run = this.store.run(runId);
    if (!run) throw new Error(`Partida ${runId} no encontrada.`);
    if (run.phase === PHASE.LOBBY) {
      await this.store.mutate((s) => { delete s.runs[runId]; });
      this.notice(run.members.map((m) => m.userId), "Un GM ha cerrado la sala.", "warn");
      return "sala borrada";
    }
    if (run.phase === PHASE.CREATING) { await this.rollbackCreating(runId, "abortada por un GM"); return "vuelve a LOBBY"; }
    // v0.6.0.6 (decisión 17/10): abortar es una acción de GM: devuelve la partida del día a quien ya la había gastado.
    const refunded = [];
    await this.store.mutate((s) => {
      const r = s.runs[runId];
      if (!r) return;
      for (const m of r.members) {
        if (m.status !== MEMBER.EXITED && m.dailySpent) { refundDaily(s, dailyKey(m.userId, m.actorId), r.dayUtc); m.dailySpent = false; refunded.push(m.userId); }
      }
    });
    this.event({ type: "abort-refund", run: runId, users: refunded.map((u) => this.userName(u)) });
    await this.setPhase(runId, PHASE.CLEANING, { result: "aborted" });
    this.advance(runId, "abortar");
    return "cerrando";
  }

  async forceComplete(runId) {
    const run = this.store.run(runId);
    if (run?.phase !== PHASE.RUNNING) throw new Error("Solo una partida en RUNNING.");
    await this.setPhase(runId, PHASE.REWARDING, { result: "completed" });
    this.advance(runId, "completar (GM)");
    return "completando";
  }
}

export { RUNNING_PHASES };
