// Reglas puras de la v1.1.6 (sin Foundry): se prueban en Node (tests/v116.test.mjs).
// Cada función dice su punto del backlog 1.1.6 (claude/backlog-1.1.6.md) y el origen de la regla (D&D 2024, decisión del
// usuario o comportamiento observado en un log).

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/* ======================= 1: frontera de la mazmorra ======================= */

/**
 * ¿Es una escena de mazmorra diaria? Decisión del usuario (04/12, 15:26): el criterio es la marca de la instancia que pone
 * el módulo al clonar la plantilla (`flags.<mod>.instance` = id de la partida), no la carpeta ni la marca `watch`.
 * Si se pasa la lista de partidas conocidas, la marca debe ser de una de ellas (una instancia huérfana no cuenta).
 * @param {{ getFlag?: Function, flags?: object }|null} scene
 * @param {{ mod: string, runIds?: Iterable<string>|null }} o
 * @returns {boolean}
 */
export function isDungeonScene(scene, { mod, runIds = null } = {}) {
  if (!scene) return false;
  const run = typeof scene.getFlag === "function" ? scene.getFlag(mod, "instance") : scene.flags?.[mod]?.instance;
  if (!run) return false;
  if (!runIds) return true;
  for (const id of runIds) if (id === run) return true;
  return false;
}

/* ======================= 3: notas del cliente ======================= */

/**
 * Datos de una nota del cliente sin los campos que pisan el tipo (`op`, `kind`). Si los datos traían `kind` (el hueco de
 * la economía hasta la 1.1.5), pasa a `slot`. Log del 04/12 (14:08–14:59): `kind: "attack"` pisaba `economy` y el
 * ejecutor contestaba "Nota desconocida".
 * @param {object|null} data
 * @returns {object}
 */
export function noteData(data) {
  const out = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (k === "op") continue;
    if (k === "kind") { if (out.slot === undefined && v !== undefined) out.slot = v; continue; }
    out[k] = v;
  }
  return out;
}

/* ======================= 4 y 19: Esconderse y Acción astuta ======================= */

/** ¿Es la actividad de Esconderse (Hide de Acción astuta, Esconderse…)? Por el nombre de la actividad. */
export const isHideUse = ({ name = "", itemName = "" } = {}) => /\b(hide|esconder(?:se)?|ocultarse)\b/i.test(`${name ?? ""}`)
  || (/\b(hide|esconderse)\b/i.test(`${itemName ?? ""}`) && !/\b(dash|disengage|correr|retirar)/i.test(`${name ?? ""}`));

/**
 * Coste de esconderse en combate (regla 2024: Esconderse es una acción; *Acción astuta* del pícaro la permite como acción
 * adicional). Si en este turno ya se pagó la actividad de Esconderse (Acción astuta → Hide), la tirada de Sigilo que la
 * sigue no se cobra otra vez.
 * @param {{ eco: object, cunning: boolean, check: (eco: object, use: object) => { ok: boolean, why?: string, next?: object } }} s
 * @returns {{ ok: boolean, kind: "paid"|"bonus"|"action"|null, why?: string }}
 */
export function hideCost({ eco = {}, cunning = false, check } = {}) {
  if (eco?.hidePaid) return { ok: true, kind: "paid" };
  const order = cunning ? ["bonus", "action"] : ["action"];
  for (const k of order) {
    const r = check(eco, { activation: k, isWeaponAttack: false });
    if (r?.ok) return { ok: true, kind: k };
  }
  const r = check(eco, { activation: "action", isWeaponAttack: false });
  return { ok: false, kind: null, why: r?.why ?? "no te queda la acción" };
}

/* ======================= 6: munición ======================= */

/**
 * ¿Puede disparar? Regla 2024 (*Ammunition*): cada ataque gasta una pieza de munición; sin munición no hay ataque.
 * Log del 04/12, 14:10:02: un disparo con `Arrows` a 0. Cuenta la munición elegida y, si se acabó, cualquier otra del mismo
 * tipo (dnd5e cambia a la siguiente).
 * @param {{ needsAmmo: boolean, ammoType?: string|null, selectedId?: string|null, ammo?: Array<{ id: string, name?: string, qty: number, type?: string|null }> }} s
 * @returns {{ ok: boolean, why?: string, name?: string|null, qty?: number }}
 */
export function ammoDecision({ needsAmmo = false, ammoType = null, selectedId = null, ammo = [] } = {}) {
  if (!needsAmmo) return { ok: true };
  const sameType = ammo.filter((a) => !ammoType || !a.type || lc(a.type) === lc(ammoType));
  const chosen = sameType.find((a) => a.id === selectedId) ?? null;
  if (chosen && num(chosen.qty) > 0) return { ok: true, name: chosen.name ?? null, qty: num(chosen.qty) };
  const other = sameType.find((a) => num(a.qty) > 0);
  if (other) return { ok: true, name: other.name ?? null, qty: num(other.qty) };
  if (!sameType.length) return { ok: true, why: "sin datos de munición" }; // arma sin munición en la ficha: no se bloquea por datos que no hay
  const name = chosen?.name ?? sameType[0]?.name ?? "munición";
  return { ok: false, name, qty: 0, why: `sin munición (${name}: 0)` };
}

/* ======================= 7: modo de la tirada ======================= */

/**
 * Modo de una tirada de ataque leído de la propia tirada (número de d20 y kh/kl), no de los indicadores de Midi. Log del
 * 04/12 (14:08:52): `pc-attack` decía normal y el furtivo pasó como si hubiera ventaja.
 * @param {{ formula?: string, d20?: number[]|null, advantageMode?: number|null }} r
 * @returns {"ventaja"|"desventaja"|"normal"|null}
 */
export function rollAdvMode({ formula = "", d20 = null, advantageMode = null } = {}) {
  const f = lc(formula);
  if (/2d20\s*(kh|adv)|\d+d20kh/.test(f)) return "ventaja";
  if (/2d20\s*(kl|dis)|\d+d20kl/.test(f)) return "desventaja";
  if (/(^|[^\d])1d20/.test(f) || /^d20/.test(f)) return "normal";
  if (Array.isArray(d20) && d20.length === 1) return "normal";
  if (advantageMode === null || advantageMode === undefined || advantageMode === "") return null;
  const m = Number(advantageMode);
  if (m === 1) return "ventaja";
  if (m === -1) return "desventaja";
  if (m === 0) return "normal";
  return null;
}

/* ======================= 11: criaturas muertas ======================= */

/**
 * Qué hacer al morir un PNJ (decisión del usuario, 04/12 17:31: ocultar el token, no el actor).
 * @param {{ actorLink: boolean, hasDead: boolean, hidden: boolean, deadHidden: boolean, isPC: boolean }} s
 * @returns {{ markDead: boolean, statusOnActor: boolean, hideToken: boolean, skip: string|null }}
 */
export function deadNpcPlan({ actorLink = false, hasDead = false, hidden = false, deadHidden = false, isPC = false } = {}) {
  if (isPC) return { markDead: false, statusOnActor: false, hideToken: false, skip: "PJ" };
  if (deadHidden) return { markDead: false, statusOnActor: false, hideToken: false, skip: "ya oculto" };
  return { markDead: true, statusOnActor: !actorLink && !hasDead, hideToken: !hidden, skip: null };
}

/* ======================= 12: final del combate ======================= */

/**
 * Final de un combate del módulo cuando no quedan hostiles que puedan seguir (log del 04/12, 16:36–16:41: el único hostil
 * huyó, volvió por un ataque y murió con la marca `fled`; el combate se quedó colgado).
 * @param {{ pcsAlive: number, alive: number, hidden: number, dead: number, fled: number }} c
 *   alive: hostiles vivos en el combate (sin huidos ni ocultos por el GM); dead: muertos (también los ocultos por muerte);
 *   fled: huidos vivos.
 * @returns {null|{ result: "victoria"|"huida", why: string }}
 */
export function noHostilesEnd({ pcsAlive = 0, alive = 0, hidden = 0, dead = 0, fled = 0 } = {}) {
  if (pcsAlive <= 0) return null; // lo decide la derrota
  if (alive > 0 || hidden > 0) return null;
  if (dead > 0) return { result: "victoria", why: fled ? `muertos ${dead}, huidos ${fled}` : `muertos ${dead}` };
  if (fled > 0) return { result: "huida", why: `todos los hostiles huyeron (${fled})` };
  return null;
}

/* ======================= 14: versión del cliente ======================= */

/** ¿Coincide la versión del módulo del cliente con la del ejecutor? Sin versión (cliente antiguo) = no coincide. */
export function versionCheck(client, server) {
  if (!client) return { ok: false, why: `Tu navegador tiene una versión antigua del módulo y el servidor la ${server}: recarga la página (Ctrl+F5).` };
  if (String(client) !== String(server)) return { ok: false, why: `Tu navegador tiene la versión ${client} del módulo y el servidor la ${server}: recarga la página (Ctrl+F5).` };
  return { ok: true };
}

/* ======================= 15: devolución de la acción ======================= */

/**
 * ¿Hubo tirada de ataque de este uso? Con Midi, la tirada llega ANTES de `postUseActivity` (log del 04/12, 16:55:02): el
 * vigilante que empezaba allí no la veía y devolvía la acción. Se cuenta cualquier tirada de la actividad desde el inicio
 * del uso (`preUseActivity`).
 * @param {{ startedAt: number, rolls: number[] }} s  rolls: horas (ms) de las tiradas de ataque de esa actividad
 * @returns {boolean}
 */
export const rolledSinceUse = ({ startedAt = 0, rolls = [] } = {}) => rolls.some((t) => num(t) >= num(startedAt) - 50);

/* ======================= 16: escena en pantalla del ejecutor ======================= */

/**
 * Qué escena debe abrir el ejecutor en su cliente para que Midi pueda resolver los ataques de la IA (log del 04/12, 16:53:
 * 14 ataques en plan B porque no tenía ninguna escena en pantalla).
 * @param {{ viewing: string|null, viewingExists: boolean, running: string[], active: string|null }} s
 * @returns {string|null} id de la escena que abrir, o null si no hace falta
 */
export function executorViewPick({ viewing = null, viewingExists = false, running = [], active = null } = {}) {
  if (viewing && viewingExists) return null;
  return running[0] ?? active ?? null;
}

/* ======================= 17: integridad ======================= */

/** Estados que dnd5e pone y quita solo (curación, carga): quitarlos no es cosa del jugador. */
export const AUTO_STATUSES = new Set(["bloodied", "encumbered", "heavilyencumbered", "exceedingcarryingcapacity"]);

/**
 * ¿Es un cambio automático que la integridad no debe atribuir al jugador? Log del 04/12 (14:54–14:58, 16:56, 18:38–18:47):
 * espacios de Laker al lanzar con Midi, Escudo de fe creado por Midi, usos del Ataque furtivo devueltos por el módulo,
 * Ensangrentado y carga quitados por dnd5e.
 * @param {{ doc: string, op: string, statuses?: string[], paths?: string[], moduleOption?: boolean, recentCastMs?: number|null, ownOrigin?: boolean, viaActivity?: boolean, turnRecovery?: boolean }} c
 * @returns {string|null} el motivo si es automático
 */
export function integrityAutoOrigin({ doc = "", op = "", statuses = [], paths = [], moduleOption = false, recentCastMs = null, ownOrigin = false, viaActivity = false, turnRecovery = false } = {}) {
  if (moduleOption) return "lo hizo el módulo";
  if (doc === "item" && op === "update" && turnRecovery) return "recuperación por turno de dnd5e";
  if (doc === "effect" && statuses.length && statuses.every((s) => AUTO_STATUSES.has(lc(s)))) return "estado que gestiona dnd5e";
  if (doc === "effect" && op === "create" && (ownOrigin || viaActivity)) return "efecto de un objeto propio";
  if (doc === "actor" && paths.length && paths.every((p) => /^system\.spells\.(spell\d|pact)\.value$/.test(p)) && recentCastMs !== null && Math.abs(num(recentCastMs)) <= 5000) return "espacio gastado al lanzar";
  return null;
}

/* ======================= 18: ventana de tirada ======================= */

/**
 * Modo normal de un arma para el primer ataque del turno (el último modo guardado, p. ej. "offhand" tras Mella, hacía que
 * se abriera la ventana de tirada al empezar el turno: usuario, 04/12 18:15).
 * @param {string[]} modes  modos del arma (dnd5e: oneHanded, twoHanded, offhand, thrown, thrown-offhand…)
 * @returns {string|null}
 */
export function normalAttackMode(modes = []) {
  const m = (modes ?? []).map(String);
  for (const k of ["oneHanded", "twoHanded", "versatile", "ranged"]) if (m.includes(k)) return k;
  return m.find((x) => !/offhand|thrown/i.test(x)) ?? null;
}

/* ======================= 20: lanzamientos ======================= */

/** Nivel real del lanzamiento: el del espacio gastado si es mayor que el del conjuro (log de Laker, 14:54:16). */
export const castLevel = ({ base = 0, slot = null } = {}) => Math.max(num(base), num(slot, 0));
