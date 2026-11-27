// Salidas antes de terminar (PoC 6, v0.6.2): reglas puras (se prueban en Node).
//
// - FLEE (decisión 22): fuera de combate, en cualquier momento; en combate, solo en su turno. Siempre con al menos
//   1 PG y pudiendo moverse. Gasta la partida; derechos "huido o expulsado".
// - Gracias por desconexión (decisiones 25–26): marca `offlineSince` en el miembro; al vencer, salida.
//     · mazmorra (miembro "arrived", STARTING o RUNNING): expulsión, gasta (dgGraceRunSec);
//     · sala (LOBBY): el creador cancela la sala; otro miembro sale de ella. No gasta (dgGraceLobbySec).
//     · "entering" no tiene gracia: lo cubre el plazo de llegada.

import { PHASE, MEMBER } from "./state.mjs";

/** Motivos de salida (exit.reason). Los de v0.6.0 siguen igual: completed, defeat, no-arrival, aborted, closed. */
export const EXIT = Object.freeze({
  FLED: "fled",
  KICK_DISCONNECT: "kicked-disconnect",
  KICK_GM: "kicked-gm",
  LOBBY_DISCONNECT: "lobby-disconnect",
  LOBBY_KICKED: "lobby-kicked"
});

/** Estados que impiden moverse (además de 0 PG). Agarrado y Apresado dejan la velocidad a 0 (reglas 2024). */
export const NO_MOVE_STATUSES = ["dead", "unconscious", "paralyzed", "petrified", "stunned", "incapacitated", "grappled", "restrained"];

const STATUS_ES = {
  dead: "Muerto", unconscious: "Inconsciente", paralyzed: "Paralizado", petrified: "Petrificado", stunned: "Aturdido",
  incapacitated: "Incapacitado", grappled: "Agarrado", restrained: "Apresado"
};

/**
 * ¿Puede huir? Entrada pura:
 *   phase, memberStatus, hp (PG actuales), statuses (Set/array de ids), walkSpeed (ft, null = desconocida),
 *   inCombat (tiene combatiente en un combate de la instancia), combatStarted, isTurn (es el combatiente actual).
 * Devuelve { ok: true } o { ok: false, code, why }.
 */
export function canFlee({ phase, memberStatus, hp, statuses = [], walkSpeed = null, inCombat = false, combatStarted = false, isTurn = false }) {
  if (memberStatus !== MEMBER.ARRIVED) return { ok: false, code: "not-inside", why: `miembro ${memberStatus ?? "?"}` };
  if (phase !== PHASE.STARTING && phase !== PHASE.RUNNING) return { ok: false, code: "flee-phase", why: `fase ${phase}` };
  const st = new Set(statuses);
  if (!(Number(hp) >= 1)) return { ok: false, code: "flee-down", why: `${Number(hp) || 0} PG` };
  const blocking = NO_MOVE_STATUSES.filter((s) => st.has(s));
  if (blocking.length) return { ok: false, code: "flee-down", why: blocking.map((s) => STATUS_ES[s] ?? s).join(", ") };
  if (walkSpeed !== null && walkSpeed !== undefined && Number(walkSpeed) <= 0) return { ok: false, code: "flee-down", why: "velocidad 0" };
  if (inCombat && (!combatStarted || !isTurn)) return { ok: false, code: "flee-not-turn", why: combatStarted ? "no es su turno" : "esperando iniciativa" };
  return { ok: true };
}

/** Miembros que cuentan para la gracia de desconexión en una partida (fase + estado del miembro). */
export function graceKind(run, member) {
  if (member.status === MEMBER.EXITED) return null;
  if (run.phase === PHASE.LOBBY) return "lobby";
  if ((run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING) && member.status === MEMBER.ARRIVED) return "run";
  return null;
}

/**
 * Presencia: compara las marcas `offlineSince` con quién está conectado. Muta `s` (borrador del estado) y devuelve
 * { marked: [{runId,userId,kind}], cleared: [...], expired: [{runId,userId,kind,creator,offlineMs}] }.
 * - active(userId) → boolean (usuario conectado).
 * - graceMs = { lobby, run }.
 * Un miembro sin marca y desconectado recibe la marca `now` (tras una recarga del ejecutor, la gracia cuenta desde ahí).
 */
export function scanPresence(s, { active, now = Date.now(), graceMs }) {
  const out = { marked: [], cleared: [], expired: [] };
  for (const run of Object.values(s.runs ?? {})) {
    for (const m of run.members ?? []) {
      const kind = graceKind(run, m);
      if (!kind) { if (m.offlineSince) delete m.offlineSince; continue; }
      const on = !!active(m.userId);
      if (on) {
        if (m.offlineSince) { out.cleared.push({ runId: run.id, userId: m.userId, kind, offlineMs: now - m.offlineSince }); delete m.offlineSince; }
        continue;
      }
      if (!m.offlineSince) { m.offlineSince = now; out.marked.push({ runId: run.id, userId: m.userId, kind }); }
      const limit = kind === "lobby" ? graceMs.lobby : graceMs.run;
      if (now - m.offlineSince >= limit) {
        out.expired.push({ runId: run.id, userId: m.userId, kind, creator: run.creatorId === m.userId, offlineMs: now - m.offlineSince });
      }
    }
  }
  return out;
}

/** Segundos que le quedan de gracia a un miembro (para la ventana y dg.presence). null si no está desconectado. */
export function graceLeftSec(member, kind, graceMs, now = Date.now()) {
  if (!member.offlineSince || !kind) return null;
  const limit = kind === "lobby" ? graceMs.lobby : graceMs.run;
  return Math.max(0, Math.ceil((member.offlineSince + limit - now) / 1000));
}

/** Buzón: purga entradas con más de `maxAgeMs` (por defecto 2 días). */
export function purgeMailbox(s, now = Date.now(), maxAgeMs = 2 * 86400000) {
  let n = 0;
  for (const [u, e] of Object.entries(s.mailbox ?? {})) if (!e?.at || now - e.at > maxAgeMs) { delete s.mailbox[u]; n += 1; }
  return n;
}

/** Textos para el jugador según el motivo de salida. */
export function exitText(reason, { spent, by } = {}) {
  const sp = spent ? " Has gastado la partida de hoy." : " No has gastado la partida de hoy.";
  switch (reason) {
    case EXIT.FLED: return `Has huido de la mazmorra. Tu personaje se ha restaurado y no recibes recompensas.${sp}`;
    case EXIT.KICK_DISCONNECT: return `Te desconectaste de la mazmorra más tiempo del permitido y has salido de ella. Tu personaje se ha restaurado y no recibes recompensas.${sp}`;
    case EXIT.KICK_GM: return `${by ?? "Un GM"} te ha expulsado de la mazmorra. Tu personaje se ha restaurado y no recibes recompensas.${sp}`;
    case EXIT.LOBBY_DISCONNECT: return "Te desconectaste y has salido de la sala. No has gastado la partida de hoy.";
    case EXIT.LOBBY_KICKED: return "El creador te ha sacado de la sala. No has gastado la partida de hoy.";
    // Buzón (decisión 28): salidas de grupo mientras el jugador estaba desconectado.
    case "completed": return "Tu mazmorra se completó mientras estabas desconectado. Tus recompensas están en tu ficha y en el chat.";
    case "defeat": return "Todo el grupo cayó mientras estabas desconectado. La mazmorra se perdió; tu personaje se ha restaurado y has gastado la partida de hoy.";
    case "aborted": return "Un GM cerró tu mazmorra mientras estabas desconectado. No has gastado la partida de hoy.";
    case "no-arrival": return `No cargaste el mapa a tiempo y saliste de la mazmorra.${sp}`;
    case "closed": return `Tu mazmorra se cerró mientras estabas desconectado.${sp}`;
    default: return `Has salido de la mazmorra.${sp}`;
  }
}
