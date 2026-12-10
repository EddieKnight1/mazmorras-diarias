// Reglas puras de la v1.1.8 (sin Foundry): se prueban en Node (tests/v118.test.mjs).
// Cada función dice su punto del backlog 1.1.8 (claude/backlog-1.1.8.md) y el origen de la regla (D&D 2024, decisión del
// usuario o comportamiento observado en un log).

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : v instanceof Set ? [...v] : typeof v === "string" ? [v] : typeof v[Symbol.iterator] === "function" ? [...v] : Object.values(v));

/* ======================= 12 y 13: marcas movibles (Hex, Marca del cazador) ======================= */

/** Identificadores de las marcas movibles (los mismos que `combat/v114.mjs` HEX_IDS). */
export const MARK_IDS = ["maleficio", "hex", "hunters-mark", "hunter-s-mark"];

/**
 * ¿Qué conjuro de marca es? Por identificador; el nombre (también el original de Babele) solo como respaldo.
 * @param {{ identifier?: string, name?: string, originalName?: string }} o
 * @returns {"hex"|"hunters-mark"|null}
 */
export function markSpellKind({ identifier = "", name = "", originalName = "" } = {}) {
  const id = lc(identifier);
  if (id === "hex" || id === "maleficio") return "hex";
  if (id === "hunters-mark" || id === "hunter-s-mark") return "hunters-mark";
  const n = `${lc(name)} ${lc(originalName)}`;
  if (/\b(hex|maleficio)\b/.test(n)) return "hex";
  if (/hunter'?s mark|marca del cazador/.test(n)) return "hunters-mark";
  return null;
}

/**
 * Duración máxima de la concentración según el nivel del espacio (D&D 2024, SRD 5.2; decisión del usuario 09/12 20:48:
 * reglas 2024 en vez de la regla de casa del 02/12).
 *  - *Hex*: nivel 1 → 1 h; 2 → 4 h; 3–4 → 8 h; 5+ → 24 h.
 *  - *Hunter's Mark*: nivel 1–2 → 1 h; 3–4 → 8 h; 5+ → 24 h.
 * Un lanzamiento gratuito (dote, *Enemigo predilecto*) es de nivel 1.
 * @param {{ kind: "hex"|"hunters-mark"|null, level: number }} o
 * @returns {number} segundos (0 si no es una marca)
 */
export function markDurationSeconds({ kind, level = 1 } = {}) {
  const lv = Math.max(1, Math.floor(num(level, 1)));
  const H = 3600;
  if (kind === "hex") return lv >= 5 ? 24 * H : lv >= 3 ? 8 * H : lv === 2 ? 4 * H : H;
  if (kind === "hunters-mark") return lv >= 5 ? 24 * H : lv >= 3 ? 8 * H : H;
  return 0;
}

/**
 * ¿Un uso de un conjuro de marca es un lanzamiento o «mover la marca»? (backlog 1.1.8 #12)
 * La 1.1.4 #29 solo contaba como lanzamiento el que gasta espacio: el *Hex* gratuito de *Shadowmoor Hexer* (gasta el uso
 * de la dote, no un espacio) se bloqueaba como «mover la marca» (log del 09/12, 12:07:46). La 1.1.2 #18 ya decía:
 * lanzamiento = gasta un espacio **o un uso del conjuro**.
 * @param {{ consumesSlot?: boolean, consumesUses?: boolean, activityConcentration?: boolean, activityName?: string }} o
 * @returns {"cast"|"move"}
 */
export function markUseKind({ consumesSlot = false, consumesUses = false, activityConcentration = false, activityName = "" } = {}) {
  if (consumesSlot || consumesUses) return "cast";
  // La actividad secundaria para pasar la marca no tiene concentración propia ni coste; la principal sí tiene concentración.
  if (/nuev[ao]|new creature|move|mover|transfer/i.test(String(activityName))) return "move";
  if (activityConcentration) return "cast";
  return "move";
}

/**
 * ¿Se puede mover la marca? D&D 2024 (*Hex*, *Hunter's Mark*): solo si el objetivo anterior cae a 0 PG antes de que el
 * conjuro termine, con una acción adicional (la acción adicional la comprueba la economía por turno del módulo).
 * @param {{ concentrationAlive: boolean, bearers: Array<{ name?: string, hp: number|null, alive?: boolean }> }} o
 *   `bearers`: criaturas que aún llevan la marca de esa concentración.
 * @returns {{ ok: boolean, why: string|null }}
 */
export function moveMarkDecision({ concentrationAlive = false, bearers = [] } = {}) {
  if (!concentrationAlive) return { ok: false, why: "sin concentración" };
  const living = list(bearers).filter((b) => b && b.alive !== false && (b.hp === null || b.hp === undefined || num(b.hp) > 0));
  if (living.length) return { ok: false, why: `objetivo con PG (${living.map((b) => b.name ?? "?").join(", ")})` };
  return { ok: true, why: null };
}

/* ======================= 7 y 13: tiempo de la instancia ======================= */

/**
 * Duración de un efecto en segundos (segundos, o rondas a 6 s y turnos a 1 s). null = sin duración (permanente o de otra
 * clase). Backlog 1.1.8 #7: sin Times-Up, Foundry no caduca nada; el módulo lleva un reloj propio de la instancia.
 * @param {{ seconds?: number|null, rounds?: number|null, turns?: number|null }} d
 * @returns {number|null}
 */
export function effectDurationSeconds(d = {}) {
  const s = num(d?.seconds, 0);
  if (s > 0) return s;
  const r = num(d?.rounds, 0);
  const t = num(d?.turns, 0);
  if (r > 0 || t > 0) return r * 6 + t;
  return null;
}

/**
 * ¿Caduca un efecto con el reloj de la instancia? (backlog 1.1.8 #7 y #13)
 *  - `transfer` (de objetos y rasgos), sin duración o gestionados por el módulo (marcas de ventaja, zonas): nunca;
 *  - los que dependen de una concentración viva (marca de *Hex* en el objetivo): mueren con ella, no por su duración
 *    (con un espacio de nivel 3, la concentración dura 8 h y la marca del objetivo trae 1 h);
 *  - el resto: si `elapsed` ≥ duración (`overrideSeconds` manda, p. ej. la de una marca según el espacio).
 * @param {{ durationSeconds: number|null, overrideSeconds?: number|null, elapsed: number, transfer?: boolean,
 *   moduleManaged?: boolean, dependsOnLiveConcentration?: boolean }} o
 * @returns {boolean}
 */
export function effectExpires({ durationSeconds = null, overrideSeconds = null, elapsed = 0, transfer = false, moduleManaged = false, dependsOnLiveConcentration = false } = {}) {
  if (transfer || moduleManaged || dependsOnLiveConcentration) return false;
  const d = num(overrideSeconds, 0) > 0 ? num(overrideSeconds) : durationSeconds;
  if (!(num(d, 0) > 0)) return false;
  return num(elapsed) >= num(d);
}

/** Segundos que avanza el reloj de la instancia por un hecho del juego. */
export const INSTANCE_TIME = { round: 6, shortRest: 3600 };

/* ======================= 11: huidas ======================= */

/**
 * Qué pasa con una criatura que huye al terminar su turno (decisión del usuario, 09/12 20:27): la huida solo es efectiva
 * si **ningún PJ** la ve al terminar su turno. Si alguien la ve, sigue en combate (`fleeing`): se la puede atacar y matar.
 * Con un ataque de oportunidad o una reacción pendientes contra ella, se espera.
 * @param {{ seenBy: string[], pendingReactions?: number, alive?: boolean }} o
 * @returns {{ action: "out"|"stay"|"wait"|"dead", why: string }}
 */
export function fleeEndOfTurn({ seenBy = [], pendingReactions = 0, alive = true } = {}) {
  if (!alive) return { action: "dead", why: "murió durante la huida" };
  if (num(pendingReactions) > 0) return { action: "wait", why: "ataque de oportunidad o reacción pendiente" };
  const who = list(seenBy).filter(Boolean);
  if (who.length) return { action: "stay", why: `la ven: ${who.join(", ")}` };
  return { action: "out", why: "nadie la ve al terminar su turno" };
}

/**
 * ¿Se crea un combate con estos hostiles? (backlog 1.1.8 #11, bucle del bugbear del 09/12: 8 combates sin hostiles en
 * 54 s). Un huido que se vuelve a ver entra como hostil (pierde la marca de huido). Solo huidos que nadie ve → no.
 * @param {Array<{ fled: boolean, seen: boolean }>} hostiles
 * @returns {{ create: boolean, unflee: number, why: string|null }}
 */
export function combatWithFled(hostiles = []) {
  const h = list(hostiles);
  if (!h.length) return { create: false, unflee: 0, why: "sin hostiles" };
  const active = h.filter((x) => !x.fled || x.seen);
  if (!active.length) return { create: false, unflee: 0, why: "solo huidos que nadie ve" };
  return { create: true, unflee: active.filter((x) => x.fled).length, why: null };
}

/* ======================= 14: Capa de desplazamiento ======================= */

/** ¿Es la Capa de desplazamiento? Por identificador (y el original de Babele). */
export function isDisplacementCloak({ identifier = "", originalName = "", name = "" } = {}) {
  return lc(identifier) === "cloak-of-displacement" || /cloak of displacement/i.test(originalName) || /capa de desplazamiento/i.test(name);
}

/**
 * Estado de la Capa de desplazamiento para un ataque contra su portador (D&D 2024, DMG; decisión del usuario 09/12 20:48:
 * texto 2024). Desventaja en los ataques contra el portador; si recibe daño, deja de funcionar hasta el principio de su
 * siguiente turno; se suprime mientras su velocidad es 0.
 * @param {{ equipped?: boolean, attuned?: boolean, off?: boolean, speed?: number }} o
 *   `off`: apagada por daño (vuelve al empezar el siguiente turno del portador; lo lleva `combat/v118.mjs`).
 * @returns {{ active: boolean, state: "activa"|"apagada"|"suprimida"|"sin-sintonía"|"no-equipada" }}
 */
export function displacementState({ equipped = false, attuned = false, off = false, speed = 30 } = {}) {
  if (!equipped) return { active: false, state: "no-equipada" };
  if (!attuned) return { active: false, state: "sin-sintonía" };
  if (num(speed, 0) <= 0) return { active: false, state: "suprimida" };
  if (off) return { active: false, state: "apagada" };
  return { active: true, state: "activa" };
}

/**
 * Modo final de una tirada de ataque con ventajas y desventajas (D&D 2024: no se acumulan; una de cada se anulan).
 * @param {{ adv?: boolean, dis?: boolean }} o
 * @returns {"ventaja"|"desventaja"|"normal"}
 */
export function rollModeOf({ adv = false, dis = false } = {}) {
  if (adv && dis) return "normal";
  if (adv) return "ventaja";
  if (dis) return "desventaja";
  return "normal";
}

/* ======================= 16: relanzamientos de curación ======================= */

/**
 * ¿Se relanza otra vez la misma curación? (backlog 1.1.8 #16, log del 09/12 10:25:15: la poción de Darian se tiró 3 veces
 * tras el cambio de objetivo). Una sola vez por actor y objeto en una ventana.
 * @param {{ last: number|null, now?: number, windowMs?: number }} o
 * @returns {boolean}
 */
export function relaunchAllowed({ last = null, now = Date.now(), windowMs = 4000 } = {}) {
  return !(last && now - last < windowMs);
}

/* ======================= 18: integridad ======================= */

/**
 * Cambios reales entre dos instantáneas planas (las rutas con el mismo valor no cuentan). Backlog 1.1.8 #18: dos alertas
 * de «monedas editadas» con todos los valores iguales (log del 08/12, 17:52:30).
 * @param {Record<string, unknown>} before
 * @param {Record<string, unknown>} after
 * @returns {string[]} rutas que cambian
 */
export function realChanges(before = {}, after = {}) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const same = (a, b) => (typeof a === "object" || typeof b === "object" ? JSON.stringify(a) === JSON.stringify(b) : String(a ?? "") === String(b ?? ""));
  return [...keys].filter((k) => !same(before?.[k], after?.[k]));
}

/* ======================= 1, 5 y 6: IA ======================= */

/**
 * ¿La IA puede usar este ataque desde donde está? (backlog 1.1.8 #1 y #5)
 *  - a distancia contra un objetivo que no ve: no (se acerca primero; log del 04/12, Esqueleto D);
 *  - con el objetivo ya a su alcance real (10 ft de la Gelatina negra 2×2): ataca sin buscar camino (log del 05/12).
 * @param {{ ranged: boolean, sees: boolean, distFt: number|null, reachFt: number, longFt?: number|null }} o
 * @returns {{ ok: boolean, why: string|null }}
 */
export function attackFromHere({ ranged = false, sees = true, distFt = null, reachFt = 5, longFt = null } = {}) {
  if (distFt === null || distFt === undefined) return { ok: false, why: "sin distancia" };
  if (ranged) {
    if (!sees) return { ok: false, why: "no ve al objetivo: se acerca" };
    const max = num(longFt, 0) || num(reachFt, 0);
    return num(distFt) <= max + 0.01 ? { ok: true, why: null } : { ok: false, why: "fuera de alcance" };
  }
  return num(distFt) <= num(reachFt, 5) + 0.01 ? { ok: true, why: null } : { ok: false, why: "fuera de alcance" };
}

/**
 * Coste extra de una casilla para el cálculo de camino de la IA (backlog 1.1.8 #6): las zonas dañinas cuestan más, para
 * que la IA las evite si hay otro camino razonable (no las prohíbe: si es el único camino, pasa).
 * @param {{ inDamagingZone: boolean, baseFt?: number, penaltyFt?: number }} o
 * @returns {number} coste en pies de entrar en la casilla
 */
export function zoneStepCost({ inDamagingZone = false, baseFt = 5, penaltyFt = 20 } = {}) {
  return num(baseFt, 5) + (inDamagingZone ? num(penaltyFt, 20) : 0);
}

/**
 * Cola de peticiones por servidor del LLM (backlog 1.1.8 #3): ¿puede salir otra petición? ¿está caído?
 * @param {{ inFlight: number, max?: number, warmupFails?: number, downUntil?: number|null, now?: number }} o
 * @returns {{ send: boolean, down: boolean }}
 */
export function llmSlot({ inFlight = 0, max = 1, warmupFails = 0, downUntil = null, now = Date.now() } = {}) {
  const down = (downUntil && now < downUntil) || num(warmupFails) >= 2;
  return { send: !down && num(inFlight) < Math.max(1, num(max, 1)), down: !!down };
}

/* ======================= 2: INICIO a la vista ======================= */

/**
 * Aviso de *Validar plantillas* (backlog 1.1.8 #2): INICIO a la vista de una región de encuentro sin muros entre medias.
 * @param {Array<{ region: string, blocked: boolean }>} rays  un rayo por par (casilla de INICIO, región)
 * @param {{ globalLight?: boolean }} [o]
 * @returns {string[]} avisos
 */
export function startInSightWarnings(rays = [], { globalLight = false } = {}) {
  const seen = new Set(list(rays).filter((r) => r && !r.blocked).map((r) => r.region));
  return [...seen].map((r) => `aviso: INICIO a la vista de ${r}${globalLight ? " (con luz global)" : ""}`);
}
