// Reglas puras de la v1.1.9 (sin Foundry): se prueban en Node (tests/v119.test.mjs).
// Cada función dice su punto del backlog 1.1.9 (claude/backlog-1.1.9.md) y el origen de la regla.

const lc = (v) => String(v ?? "").toLowerCase();

/* ======================= 11: el GM que hace el trabajo de GM de todos los módulos ======================= */

/**
 * ¿Qué usuario debe ser el «GM activo» de Foundry (`game.users.activeGM`)? (backlog 1.1.9 #11)
 *
 * Log del 10/12 (12:21–12:22): con GM-Auto como cuenta ejecutora, los efectos de *Hex* en el druida y las actualizaciones
 * de los PNJ recién colocados los hicieron otras dos cuentas de GM conectadas. socketlib (y con él Midi-QOL y DAE) y
 * dnd5e mandan el trabajo de GM al `activeGM` de Foundry, que elige él entre los GM conectados. Decisión del usuario
 * (10/12 15:02): que se respete el GM del ajuste «Cuenta GM ejecutora»; si el ajuste es «Automático», manda Foundry.
 *
 * Todos los navegadores calculan lo mismo (ajuste del mundo + usuarios conectados), así que todos están de acuerdo en
 * quién es el GM activo.
 *
 * @param {{ enabled?: boolean, configuredId?: string|null, users?: Iterable<{id:string, active?:boolean, isGM?:boolean}>,
 *   original?: object|null }} o
 *   - enabled: ajuste «Tareas de GM de los otros módulos en la cuenta ejecutora»;
 *   - configuredId: id del ajuste `executorUser` ("" = automático);
 *   - users: game.users;
 *   - original: el que elegiría Foundry (getter sin tocar).
 * @returns {{ user: object|null, overridden: boolean, why: string }}
 *   user: el GM activo que se devuelve; overridden: true si no es el de Foundry por esta regla.
 */
export function pickActiveGM({ enabled = true, configuredId = "", users = [], original = null } = {}) {
  if (!enabled) return { user: original, overridden: false, why: "desactivado" };
  if (!configuredId) return { user: original, overridden: false, why: "automático" };
  let configured = null;
  for (const u of users ?? []) if (u?.id === configuredId) { configured = u; break; }
  if (!configured) return { user: original, overridden: false, why: "la cuenta ejecutora no existe" };
  if (!configured.isGM) return { user: original, overridden: false, why: "la cuenta ejecutora no es GM" };
  // Sin la cuenta ejecutora conectada manda Foundry: Midi y DAE siguen funcionando con otro GM (si no, socketlib daría
  // «no hay ningún GM conectado»). El trabajo del propio módulo sigue el ajuste «Relevo si la cuenta ejecutora no está».
  if (!configured.active) return { user: original, overridden: false, why: "la cuenta ejecutora no está conectada" };
  return { user: configured, overridden: original?.id !== configured.id, why: "cuenta ejecutora" };
}

/**
 * ¿Se registra que otro GM ha hecho un cambio en una mazmorra? (backlog 1.1.9 #11, aviso `gm-delegate`)
 * Solo en el ejecutor, solo cambios de un GM que no es el ejecutor, dentro de una instancia; uno por GM cada `throttleMs`.
 * @param {{ authorId?: string|null, authorIsGM?: boolean, executorId?: string|null, inDungeon?: boolean,
 *   lastAt?: number|null, now?: number, throttleMs?: number }} o
 * @returns {boolean}
 */
export function shouldLogGmDelegate({ authorId = null, authorIsGM = false, executorId = null, inDungeon = false, lastAt = null, now = Date.now(), throttleMs = 30000 } = {}) {
  if (!authorId || !authorIsGM || !executorId || authorId === executorId || !inDungeon) return false;
  return lastAt == null || now - lastAt >= throttleMs;
}

/**
 * Ajuste «Preferred GM» de Midi-QOL (desde Midi 12.4.40: a qué GM manda Midi las peticiones de tiradas y reacciones).
 * La clave exacta varía entre versiones: se busca en los ajustes de midi-qol una clave o una propiedad que contenga
 * «preferredgm». Devuelve el id configurado o null («none» o vacío = no configurado).
 * @param {Iterable<[string, any]>} entries  pares [clave, valor] de los ajustes de midi-qol (sin el prefijo del módulo)
 * @returns {{ key: string, value: string }|null}
 */
export function findMidiPreferredGM(entries = []) {
  const norm = (v) => { const s = String(v ?? "").trim(); return !s || lc(s) === "none" ? null : s; };
  for (const [key, value] of entries ?? []) {
    if (/preferred\s*gm/i.test(String(key).replace(/[^a-z]/gi, ""))) return norm(value) ? { key, value: norm(value) } : null;
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (/preferredgm/i.test(String(k).replace(/[^a-z]/gi, ""))) return norm(v) ? { key: `${key}.${k}`, value: norm(v) } : null;
      }
    }
  }
  return null;
}

/* ======================= 1: uso devuelto por el sistema ======================= */

/**
 * ¿Es una devolución de usos por la propia actividad (lanzamiento abortado), y no una recuperación a mano? (backlog 1.1.9 #1)
 * Log del 10/12 09:45:16–17: Shield of Faith sin objetivo, usos 0 → 1 y 1 → 0 a los 20 ms (`viaActivity`); la 1.1.7 lo
 * revertía como «usos recuperados a mano» y Darian perdió el uso, la acción adicional y el conjuro.
 * @param {{ before: number, after: number, viaActivity: boolean, sinceSpendMs: number|null, windowMs?: number }} o
 *   sinceSpendMs: ms desde que ESTE objeto gastó usos por una actividad (null = no gastó)
 * @returns {boolean}
 */
export function isActivityRefund({ before = 0, after = 0, viaActivity = false, sinceSpendMs = null, windowMs = 3000 } = {}) {
  const b = Number(before), a = Number(after);
  if (!Number.isFinite(b) || !Number.isFinite(a) || a >= b) return false;
  return !!viaActivity && sinceSpendMs != null && sinceSpendMs >= 0 && sinceSpendMs <= windowMs;
}

/**
 * ¿Hay que pedir un objetivo antes de usar la actividad? (backlog 1.1.9 #1: Midi aborta un conjuro de «una criatura» sin
 * objetivo marcado, tras gastar el uso). Solo actividades que afectan a criaturas concretas, con alcance (no «personal»)
 * y sin plantilla de área.
 * @param {{ affectsType?: string, count?: number|string|null, rangeUnits?: string, template?: string, targets?: number, activityType?: string }} o
 * @returns {boolean}
 */
export function needsTarget({ affectsType = "", count = null, rangeUnits = "", template = "", targets = 0, activityType = "" } = {}) {
  if (targets > 0 || template) return false;
  if (["self", "spec", "any", ""].includes(String(rangeUnits))) return false;
  if (!["creature", "ally", "enemy", "willing"].includes(String(affectsType))) return false;
  if (!["save", "heal", "utility"].includes(String(activityType))) return false; // los ataques sin objetivo los resuelve el jugador
  return (Number(count) || 1) >= 1;
}

/* ======================= 13: PJ de una mazmorra en combates ajenos ======================= */

/**
 * ¿Se deja meter a un PJ que está dentro de una mazmorra en este combate? (backlog 1.1.9 #13, decisión del usuario 11/12
 * 10:44). Log del 10–11/12: el combate «Harpía de las Cumbres» que un GM dejó abierto fuera de las mazmorras se mostraba
 * en la barra de los jugadores; Laker y Xandor tiraron iniciativa EN ÉL desde dentro de su mazmorra.
 * Regla: el módulo (la cuenta ejecutora) y los jugadores no pueden meter a un PJ de una mazmorra en un combate que no es
 * el de su instancia. Un GM humano sí (en este Foundry también se juegan partidas normales): solo se le avisa.
 * @param {{ pcSceneId: string|null, combatSceneId: string|null, userIsGM?: boolean, userIsExecutor?: boolean }} o
 *   pcSceneId: instancia donde está el PJ (null = no está en una mazmorra)
 * @returns {{ block: boolean, warn: boolean, why: string }}
 */
export function foreignCombatantVerdict({ pcSceneId = null, combatSceneId = null, userIsGM = false, userIsExecutor = false } = {}) {
  if (!pcSceneId) return { block: false, warn: false, why: "el PJ no está en una mazmorra" };
  if (combatSceneId && combatSceneId === pcSceneId) return { block: false, warn: false, why: "combate de su mazmorra" };
  const what = combatSceneId ? "un combate de otra escena" : "un combate sin escena";
  if (userIsGM && !userIsExecutor) return { block: false, warn: true, why: `un GM mete en ${what} a un PJ que está en una mazmorra` };
  return { block: true, warn: false, why: `el PJ está en una mazmorra: no entra en ${what}` };
}

/* ======================= 8: público de las tiradas de una mazmorra ======================= */

/**
 * ¿A quién se enseña un mensaje (tiradas, tarjetas, avisos) de una instancia? (backlog 1.1.9 #8). Con tres jugadores en
 * tres mazmorras, cada uno veía los dados y las tarjetas de los demás. Público: los miembros de la partida que no han
 * salido, sus espectadores (#17) y los GM. Un mensaje que el jugador ya hizo privado (susurro, a ciegas) no se toca.
 * @param {{ enabled?: boolean, inInstance?: boolean, members?: string[], spectators?: string[], gms?: string[],
 *   whisper?: string[], blind?: boolean }} o
 * @returns {string[]|null}  ids de los destinatarios, o null si no se cambia
 */
export function instanceAudience({ enabled = true, inInstance = false, members = [], spectators = [], gms = [], whisper = [], blind = false } = {}) {
  if (!enabled || !inInstance || blind || (whisper ?? []).length) return null;
  const ids = [...new Set([...(members ?? []), ...(spectators ?? []), ...(gms ?? [])].filter(Boolean))];
  return ids.length ? ids : null;
}

/* ======================= 4: armas arrojadizas ======================= */

/**
 * ¿El ataque va a lanzar el arma? (backlog 1.1.9 #4). Con el modo automático, se lanza si el objetivo está fuera del
 * alcance cuerpo a cuerpo (pure.attackModeDecision); sin él, si el último modo usado es de lanzar.
 * @param {{ thrownProp: boolean, distFt: number|null, reachFt?: number, autoMode?: boolean, lastMode?: string|null }} o
 * @returns {boolean}
 */
export function willThrow({ thrownProp = false, distFt = null, reachFt = 5, autoMode = true, lastMode = null } = {}) {
  if (!thrownProp) return false;
  const lastThrown = /^thrown/.test(String(lastMode ?? ""));
  if (autoMode && distFt != null) return distFt > (Number(reachFt) || 5) + 0.01;
  return lastThrown;
}

/**
 * ¿Qué armas lanzadas se pueden recoger al empezar este turno del PJ? Las lanzadas en este combate en una ronda anterior
 * que siguen «recogibles» (decisión del usuario 11/12 10:44: se pierden salvo que se recojan en el turno siguiente, con
 * la acción; al terminar el combate se recuperan todas).
 * @param {Array<{ combatId: string, round: number, pickable: boolean }>} entries
 * @param {{ combatId: string, round: number }} now
 * @returns {{ pick: object[], lost: object[] }}  pick: se ofrecen ahora; lost: dejan de ser recogibles (pasó su turno)
 */
export function thrownPickup(entries = [], { combatId = null, round = 0 } = {}) {
  const mine = (entries ?? []).filter((e) => e && e.combatId === combatId && e.pickable);
  const pick = mine.filter((e) => Number(e.round) < Number(round));
  return { pick, lost: [] };
}

/* ======================= 16: Guight (Drenaje de vida y multiataque) ======================= */

/**
 * Regla de los rasgos de drenaje (backlog 1.1.9 #16, ficha del Guight del 11/12): *Life Drain* trae la parte de daño sin
 * tipo (`types: []`) y el texto dice «el máximo de PG del objetivo disminuye en una cantidad igual al daño recibido».
 * Por identificador (`life-drain`) o por el texto original en inglés (Babele).
 * @param {{ identifier?: string, text?: string }} o
 * @returns {{ defaultType: string|null, reducesMax: boolean }|null}
 */
export function drainRule({ identifier = "", text = "" } = {}) {
  const id = lc(identifier);
  const t = lc(String(text).replace(/<[^>]+>/g, " "));
  const reducesMax = /hit point maximum (?:decreases|is reduced)|m[aá]ximo de puntos de golpe[^.]{0,40}(?:disminuye|se reduce)/.test(t);
  if (id === "life-drain" || id === "drenaje-de-vida") return { defaultType: "necrotic", reducesMax: true };
  if (reducesMax) return { defaultType: /necr/.test(t) ? "necrotic" : null, reducesMax: true };
  return null;
}

/**
 * Rasgos que el multiataque deja usar EN LUGAR de un ataque («It can replace one attack with a use of «id»», Guight;
 * «puede sustituir uno de los ataques por…»). Devuelve los ids en orden. El texto ya tiene las referencias como «id».
 * @param {string} text
 * @returns {string[]}
 */
export function multiattackReplacements(text = "") {
  const out = [];
  const re = /(?:can replace|puede (?:sustituir|reemplazar|cambiar))[^.]*?«([^»?]+)»/giu;
  let m;
  while ((m = re.exec(String(text)))) out.push(m[1]);
  return out;
}

/**
 * Espera antes de que la IA ataque con Midi justo después de moverse (backlog 1.1.9 #16). Log del 11/12 09:08–09:14,
 * con el lienzo del ejecutor en la escena: los ataques lanzados a menos de ~600 ms del movimiento terminaban sin tirada
 * (12 `midi-attack-incomplete`); a partir de ~670 ms, todos tiraron.
 * @param {{ sinceMoveMs: number|null, minMs?: number }} o
 * @returns {number} ms que hay que esperar (0 = nada)
 */
export function attackSettleMs({ sinceMoveMs = null, minMs = 800 } = {}) {
  if (sinceMoveMs == null || sinceMoveMs < 0) return 0;
  return Math.max(0, minMs - sinceMoveMs);
}

/* ======================= 3: foto de los recursos al entrar ======================= */

/**
 * Recursos del PJ al entrar (backlog 1.1.9 #3): usos gastados con su periodo, espacios, dados de golpe y PG temporales.
 * Sirve para comprobar un descanso hecho fuera (queja de Darian del 10/12) y para comparar al salir.
 * @param {{ items?: Array<{ name: string, type: string, uses?: { spent?: number, max?: number|string, recovery?: Array<{period?: string}> } }>,
 *   spells?: Record<string, { value?: number, max?: number }>, hdSpent?: number, hpTemp?: number }} a
 * @returns {{ uses: string[], slots: string[], hdSpent: number, hpTemp: number }}
 */
export function resourceSnapshot({ items = [], spells = {}, hdSpent = 0, hpTemp = 0 } = {}) {
  const uses = [];
  for (const it of items ?? []) {
    const u = it?.uses;
    const max = Number(u?.max) || 0;
    if (!max) continue;
    const periods = (u?.recovery ?? []).map((r) => r?.period).filter(Boolean).join("/") || "—";
    uses.push(`${it.name}: ${Number(u?.spent) || 0}/${max} gastados (${periods})`);
  }
  const slots = Object.entries(spells ?? {}).filter(([, v]) => Number(v?.max) > 0).map(([k, v]) => `${k}: ${Number(v?.value) || 0}/${Number(v?.max)}`);
  return { uses: uses.slice(0, 40), slots, hdSpent: Number(hdSpent) || 0, hpTemp: Number(hpTemp) || 0 };
}

/* ======================= 14: congelaciones del ejecutor ======================= */

/**
 * Retraso del bucle de eventos (backlog 1.1.9 #14). Un temporizador de `periodMs` que llega `lateMs` tarde indica que el
 * navegador estuvo bloqueado. Se registra si pasa de `stallMs`.
 * @param {{ lateMs: number, stallMs?: number }} o
 * @returns {boolean}
 */
export const isStall = ({ lateMs = 0, stallMs = 5000 } = {}) => Number(lateMs) >= stallMs;
