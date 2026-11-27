// Estado del ciclo de partida (v0.6.0).
// Fuente de verdad: el ajuste de mundo `dungeonState` (scope world). Solo lo escribe el ejecutor, a través de una
// cola única: leer → modificar una copia → escribir. Los clientes lo leen para la ventana y para el bloqueo de
// movimiento. Las funciones de este archivo que no usan `game` son puras (se prueban en Node).

export const SETTING = "dungeonState";
export const SCHEMA = 1;

export const PHASE = Object.freeze({
  LOBBY: "LOBBY",
  CREATING: "CREATING",
  STARTING: "STARTING",
  RUNNING: "RUNNING",
  REWARDING: "REWARDING",
  CLEANING: "CLEANING"
});

/** Fases que cuentan para el máximo de mazmorras simultáneas (escena clonada y PJ entrando o dentro). */
export const RUNNING_PHASES = new Set([PHASE.CREATING, PHASE.STARTING, PHASE.RUNNING, PHASE.REWARDING, PHASE.CLEANING]);

/** Estados de un miembro. v0.6.2: la desconexión no es un estado, es la marca `offlineSince` del miembro. */
export const MEMBER = Object.freeze({ LOBBY: "lobby", ENTERING: "entering", ARRIVED: "arrived", EXITED: "exited" });

/**
 * v1.0.0: partidas diarias configurables. Lo fija el módulo desde los ajustes (dgRunsPerDay, dgDailyBy, dgDayTimezone).
 * perDay: partidas por día (0 = sin límite). by: "user" (usuario de Foundry) o "actor" (personaje). tz: zona horaria del
 * cambio de día (IANA; "UTC" para el comportamiento de la 0.x).
 */
export const dailyCfg = { perDay: 1, by: "user", tz: "Europe/Madrid" };

/** Fecha "AAAA-MM-DD" del día de juego (en la zona horaria configurada; el nombre se mantiene por compatibilidad). */
export function todayUtc(now = Date.now()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: dailyCfg.tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
  } catch (err) {
    return new Date(now).toISOString().slice(0, 10);
  }
}

/** Clave del registro diario: el usuario o, si el límite va por personaje, el actor. */
export const dailyKey = (userId, actorId = null) => (dailyCfg.by === "actor" && actorId ? `a:${actorId}` : userId);

/** Entrada del registro: { day, n }. Acepta la de la 0.x (solo la fecha = 1 partida). */
const dailyEntry = (v) => (typeof v === "string" ? { day: v, n: 1 } : v && typeof v === "object" ? { day: String(v.day ?? ""), n: Number(v.n) || 0 } : null);

/** Partidas jugadas hoy con esa clave. */
export function playsToday(s, key, day = todayUtc()) {
  const e = dailyEntry(s.daily?.[key]);
  return e && e.day === day ? e.n : 0;
}

export function spendDaily(s, key, day = todayUtc()) {
  s.daily[key] = { day, n: playsToday(s, key, day) + 1 };
}

/** Devuelve una partida. true si había alguna que devolver. */
export function refundDaily(s, key, day = todayUtc()) {
  const n = playsToday(s, key, day);
  if (n <= 1) delete s.daily[key];
  else s.daily[key] = { day, n: n - 1 };
  return n > 0;
}

export function emptyState() {
  return { schema: SCHEMA, rev: 0, runs: {}, daily: {}, templates: [], day: null, mailbox: {} };
}

/** Normaliza lo leído del ajuste (vacío, de otra versión o corrupto). */
export function normalize(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    schema: SCHEMA,
    rev: Number(s.rev) || 0,
    runs: s.runs && typeof s.runs === "object" ? s.runs : {},
    daily: s.daily && typeof s.daily === "object" ? s.daily : {},
    templates: Array.isArray(s.templates) ? s.templates : [],
    day: typeof s.day === "string" ? s.day : null,
    // v0.6.2: buzón por usuario (salidas mientras estaba desconectado): { sceneId, text, at }.
    mailbox: s.mailbox && typeof s.mailbox === "object" ? s.mailbox : {}
  };
}

/** Partida y miembro en los que está el usuario (bloqueo). Los miembros que ya han salido no bloquean. */
export function membershipOf(s, userId, { ignoreRunId = null } = {}) {
  for (const run of Object.values(s.runs)) {
    if (run.id === ignoreRunId) continue;
    const m = run.members?.find((x) => x.userId === userId && x.status !== MEMBER.EXITED);
    if (m) return { run, member: m };
  }
  return null;
}

/** Partida en la que figura el usuario (aunque haya salido), para la ventana. */
export function lastRunOf(s, userId) {
  return Object.values(s.runs).find((r) => r.members?.some((m) => m.userId === userId && m.status !== MEMBER.EXITED)) ?? null;
}

/** ¿Ha agotado hoy sus partidas? (con el límite por personaje, cuenta el actor si se da). */
export const playedToday = (s, userId, today = todayUtc(), actorId = null) =>
  dailyCfg.perDay > 0 && playsToday(s, dailyKey(userId, actorId), today) >= dailyCfg.perDay;

export const runningCount = (s) => Object.values(s.runs).filter((r) => RUNNING_PHASES.has(r.phase)).length;

/** Borra del registro diario las entradas anteriores a hoy. Devuelve cuántas borró. */
export function purgeDaily(s, today = todayUtc()) {
  let n = 0;
  for (const [u, d] of Object.entries(s.daily)) if ((dailyEntry(d)?.day ?? "") !== today) { delete s.daily[u]; n += 1; }
  s.day = today;
  return n;
}

/** Nivel del grupo: media de los niveles, redondeada hacia abajo (mínimo 1). */
export function partyLevel(levels) {
  const ls = levels.map((l) => Math.max(1, Number(l) || 0));
  if (!ls.length) return 1;
  return Math.max(1, Math.floor(ls.reduce((a, b) => a + b, 0) / ls.length));
}

/**
 * Tabla "nivel → dificultad" del modo Automático. Formato: "1-2:1, 3-20:2" (tramos inclusivos; dificultad 0–3).
 * Si el nivel no cae en ningún tramo, Difícil (2).
 */
export function parseAutoDifficulty(text) {
  const out = [];
  for (const part of String(text ?? "").split(/[,;]/)) {
    const m = part.trim().match(/^(\d+)\s*(?:-\s*(\d+))?\s*:\s*([0-3])$/);
    if (!m) continue;
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    out.push({ from: Math.min(a, b), to: Math.max(a, b), diff: Number(m[3]) });
  }
  return out;
}

export function autoDifficulty(level, text) {
  const row = parseAutoDifficulty(text).find((r) => level >= r.from && level <= r.to);
  return row ? row.diff : 2;
}

/** Siguiente número de orden de entrada. */
export const nextOrder = (run) => Math.max(0, ...(run.members ?? []).map((m) => m.order ?? 0)) + 1;

/** Renumera el orden de entrada (1..n) respetando el orden actual. */
export function renumber(run) {
  run.members.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).forEach((m, i) => { m.order = i + 1; });
}

/**
 * Almacén con cola única de escrituras. `mutate(fn)` recibe una copia del estado; si cambia, se escribe.
 * `fn` puede devolver un valor (resultado de la petición) y lanzar un DgError para rechazarla sin escribir.
 */
export class Store {
  constructor(core) {
    this.core = core;
    this.queue = Promise.resolve();
  }

  get() {
    try {
      return normalize(this.core.game().settings.get(this.core.MOD, SETTING));
    } catch (err) {
      return emptyState();
    }
  }

  run(runId) {
    return this.get().runs[runId] ?? null;
  }

  mutate(fn) {
    const job = this.queue.then(async () => {
      const before = this.get();
      const draft = structuredClone(before);
      const result = await fn(draft);
      if (JSON.stringify(draft) !== JSON.stringify(before)) {
        draft.rev = before.rev + 1;
        await this.core.game().settings.set(this.core.MOD, SETTING, draft);
      }
      return result;
    });
    // La cola sigue aunque una petición falle.
    this.queue = job.catch(() => {});
    return job;
  }
}

/**
 * v1.0.0: ¿está el PJ fuera de combate para la derrota del grupo? mode "zero": a 0 PG o muerto (como en la 0.x).
 * mode "deathSaves": muerto (estado Muerto o 3 fallos) o estabilizado a 0 PG (3 éxitos o flag stable del módulo);
 * mientras tira salvaciones contra la muerte, aún no.
 */
export function pcIsOut(actor, mode = "zero", MOD = null) {
  if (!actor) return true;
  const hp = Number(actor.system?.attributes?.hp?.value);
  const dead = !!actor.statuses?.has?.("dead");
  if (dead) return true;
  if (!(hp <= 0)) return false;
  if (mode !== "deathSaves") return true;
  const death = actor.system?.attributes?.death ?? {};
  if ((Number(death.failure) || 0) >= 3) return true;
  if ((Number(death.success) || 0) >= 3) return true;
  return !!(MOD && actor.getFlag?.(MOD, "stable"));
}
