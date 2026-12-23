// Reglas puras de la v1.1.21 (sin Foundry). Backlog 1.1.21.

const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v[Symbol.iterator] === "function" && typeof v !== "string" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : d);
const lc = (v) => String(v ?? "").trim().toLowerCase();

/* ======================= 1: Paso brumoso ======================= */

/** Tiempo (ms) en que un lanzamiento cubre todos los movimientos que hace: la animación puede mover el token en varios pasos. */
export const TELEPORT_WINDOW_MS = 6000;

export const isMistyStep = ({ identifier = "", name = "", originalName = "" } = {}) => /^misty-step/.test(lc(identifier)) || [name, originalName].some((n) => /\b(?:misty step|paso brumoso)\b/i.test(String(n ?? "")));

const STEP_RIDERS = [
  ["refreshing", /^(?:refreshing step|paso (?:refrescante|reconfortante|renovador))\b/i],
  ["taunting", /^(?:taunting step|paso (?:provocador|burl[oó]n))\b/i],
  ["disappearing", /^(?:disappearing step|paso (?:evanescente|de desaparici[oó]n))\b/i],
  ["dreadful", /^(?:dreadful step|paso (?:aterrador|pavoroso|espantoso))\b/i]
];
/** Efecto que se añade AL LANZAR Paso brumoso (Pasos feéricos del Archihada), o null. No es un teletransporte por sí solo. */
export function stepRider({ activityName = "" } = {}) {
  const n = String(activityName ?? "").trim();
  return STEP_RIDERS.find(([, re]) => re.test(n))?.[0] ?? null;
}
/** ¿Se puede usar ahora? Solo en el turno en que se ha lanzado Paso brumoso, y uno por lanzamiento. */
export function stepRiderCheck({ inTurn = false, cast = false, used = false } = {}) {
  if (!inTurn) return { ok: true, why: null };
  if (!cast) return { ok: false, code: "no-cast", why: "se elige al lanzar Paso brumoso, y este turno no lo has lanzado: por sí solo no te teletransporta" };
  if (used) return { ok: false, code: "used", why: "ya has elegido el efecto de este Paso brumoso" };
  return { ok: true, why: null };
}

/**
 * Qué es un movimiento cuando hay un teletransporte lanzado.
 * @param {{ grant?: { ft: number, movedAt?: number|null }|null, fromOriginFt?: number|null, stepFt?: number|null, free?: boolean, api?: boolean, now?: number }} o
 *   fromOriginFt: del sitio en que se lanzó al destino; stepFt: lo que mide este movimiento; free: acción de teletransporte de
 *   Foundry; api: lo mueve un programa (una animación), no el jugador arrastrando.
 * @returns {{ kind: "teleport"|"walk"|"too-far", why: string|null }}
 */
export function teleportMove({ grant = null, fromOriginFt = null, stepFt = null, free = false, now = Date.now() } = {}) {
  const ft = num(grant?.ft);
  const live = ft > 0 && (!grant.movedAt || now - grant.movedAt <= TELEPORT_WINDOW_MS);
  if (!live) return { kind: free ? "teleport" : "walk", why: null };
  const d = fromOriginFt ?? stepFt;
  if (d === null || d <= ft + 0.01) return { kind: "teleport", why: null };
  if (grant.movedAt) return { kind: free ? "teleport" : "walk", why: null };
  return { kind: "too-far", why: `el teletransporte llega a ${ft} ft y ese movimiento es de ${Math.round(d)} ft` };
}

/* ======================= 2 y 3: el crítico en la ventana de reacción ======================= */

/** Qué hace cada reacción con un crítico. auto: el objetivo está paralizado o inconsciente a 5 ft. */
export function critNote(ruleId, { crit = false, auto = false } = {}) {
  if (!crit) return "";
  if (ruleId === "silvery-barbs") return auto ? "Sigue siendo crítico si impacta: el objetivo está paralizado o inconsciente." : "Si no sale otro 20, deja de ser crítico.";
  if (ruleId === "cutting-words") return "No quita el crítico: un 20 natural lo es aunque baje el total. El dado se resta del daño.";
  if (ruleId === "shield") return "No para un crítico: un 20 natural impacta siempre.";
  return "";
}
/** Línea de chat tras la reacción, o "" si el ataque no era crítico. */
export function critOutcome({ wasCrit = false, hit = true, crit = false, natural = null, auto = false } = {}) {
  if (!wasCrit || !hit) return "";
  if (!crit) return `ya no es crítico (d20: ${natural ?? "?"})`;
  return auto ? "sigue siendo crítico: el objetivo está paralizado o inconsciente" : "sigue siendo crítico: 20 natural";
}

/* ======================= 5 y 10: marcas y objetos de otros módulos ======================= */

const MARKS = { hex: ["hex", "maleficio"], "hunters-mark": ["hunters-mark", "hunter-s-mark"] };
const MARK_NAMES = { hex: /^(?:hex|maleficio)\b/i, "hunters-mark": /^(?:hunter['’]?s mark|marca del cazador)\b/i };
/** Conjuro de marca al que pertenece un objeto ("hex" | "hunters-mark"), o null. Todas sus copias en la ficha son el mismo. */
export function markFamily({ identifier = "", name = "", originalName = "" } = {}) {
  const id = lc(identifier);
  for (const [k, ids] of Object.entries(MARKS)) if (ids.includes(id)) return k;
  for (const [k, re] of Object.entries(MARK_NAMES)) if ([originalName, name].some((n) => re.test(String(n ?? "").trim()))) return k;
  return null;
}

/** Módulo que puso su versión del objeto en la ficha (`flags.cat.automation.source`), o null. Nunca por el nombre. */
export function automationSource(flags) {
  const s = flags?.cat?.automation?.source;
  return s ? String(s) : null;
}

/** Los que el módulo resuelve con su propia regla aunque el objeto sea el de Cauldron. */
export const OWN_RULE_IDS = new Set(["hex", "maleficio", "hunters-mark", "hunter-s-mark", "sneak-attack"]);

/**
 * Objetos sustituidos que pierden función en la mazmorra: los resuelve una macro, que aquí no corre, y no traen nada que el módulo
 * pueda leer (daño, curación, salvación, ataque ni efectos).
 * @param {{ name: string, identifier?: string, flags?: object, activities?: { type: string, damageParts?: number, effects?: number }[], effects?: number }[]} items
 */
export function lostAutomations(items) {
  return asArray(items).filter((i) => {
    if (!automationSource(i.flags) || !(i.flags?.cat?.macros || i.flags?.cat?.embeddedMacros) || OWN_RULE_IDS.has(lc(i.identifier))) return false;
    const acts = asArray(i.activities);
    if (!acts.length) return !num(i.effects);
    return acts.every((a) => ["utility", "enchant", "check"].includes(a.type) && !num(a.effects)) && !num(i.effects);
  }).map((i) => ({ name: i.name, source: automationSource(i.flags) }));
}

/** Dados de Ataque furtivo: la escala de la clase; si no está, los del nivel de pícaro (1d6 cada dos niveles). */
export function sneakDice({ scale = null, rogueLevel = 0 } = {}) {
  const f = typeof scale === "string" ? scale : scale?.formula ?? (num(scale?.number) > 0 && num(scale?.faces ?? scale?.denomination) > 0 ? `${num(scale.number)}d${num(scale.faces ?? scale.denomination)}` : "");
  if (/^\d+d\d+$/.test(String(f))) return String(f);
  return num(rogueLevel) > 0 ? `${Math.ceil(num(rogueLevel) / 2)}d6` : null;
}

/* ======================= 6: el turno tras una muerte ======================= */

/**
 * ¿Ha vuelto el combate a un turno ya terminado? Pasa si el turno se pasa mientras aún se está ocultando al muerto.
 * @param {{ expected: string|null, current: string|null, endedKey: string, currentDead?: boolean }} o  claves de turno
 */
export function turnSlipped({ expected = null, current = null, endedKey = "", currentDead = false } = {}) {
  return !!expected && !!current && current !== expected && (current === endedKey || currentDead);
}

/** ¿Se vuelve a jugar un turno abortado? Solo si no llegó a mover ni a atacar, y una vez. */
export const replayTurn = ({ result = "", acted = false, replays = 0 } = {}) => lc(result) === "abortado" && !acted && num(replays) < 1;

/* ======================= 7: Golpe de céfiro (Zephyr Strike) ======================= */

export const isZephyr = ({ identifier = "", name = "", originalName = "" } = {}) => /^zephyr-strike/.test(lc(identifier)) || [name, originalName].some((n) => /^(?:zephyr strike|golpe (?:de(?:l)? )?c[eé]firo|impacto (?:de(?:l)? )?c[eé]firo)\b/i.test(String(n ?? "").trim()));
export const ZEPHYR = { die: "1d8", type: "force", speedFt: 30 };

/** ¿Es un ataque con arma (o golpe sin armas)? Los de conjuro no valen. */
export const weaponAttack = ({ itemType = "", activityType = "", classification = "", unarmed = false } = {}) => activityType === "attack" && lc(classification) !== "spell" && (itemType === "weapon" || !!unarmed);

/** ¿Se ofrece el golpe antes de este ataque? */
export function zephyrOffer({ active = false, spent = false, ownTurn = false, weapon = false, reaction = false } = {}) {
  return !!active && !spent && !!ownTurn && !!weapon && !reaction;
}

/**
 * Límite de movimiento del turno. Correr dobla la velocidad que se tiene al correr: los pies ganados después no se doblan.
 * @param {{ speed: number, dash?: number, bonusFt?: number, bonusDash?: number }} o  bonusDash: carreras hechas ya con los pies ganados
 */
export const moveLimit = ({ speed = 0, dash = 0, bonusFt = 0, bonusDash = 0 } = {}) => num(speed) * (1 + num(dash)) + num(bonusFt) * (1 + num(bonusDash));

/**
 * Coste de un conjuro: al menos su tiempo de lanzamiento. La actividad elegida puede decir «especial» (la del daño) aunque usarla
 * sea lanzarlo.
 * @param {{ itemType: string, level: number, activityActivation: string, itemActivation: string, casts: boolean }} o
 */
export function castActivation({ itemType = "", level = 0, activityActivation = "", itemActivation = "", casts = false } = {}) {
  const a = lc(activityActivation), i = lc(itemActivation);
  if (itemType !== "spell" || !casts || !(num(level) > 0) || ["action", "bonus", "reaction"].includes(a)) return activityActivation;
  return ["action", "bonus", "reaction"].includes(i) ? i : activityActivation;
}

/* ======================= 8: un ataque, un objetivo ======================= */

/** Objetivos que admite un ataque: los que digan sus datos; si no dicen nada, uno. Un área no tiene límite. */
export function attackTargetCap({ template = "", count = null, affects = "" } = {}) {
  if (template) return Infinity;
  if (lc(affects) === "space") return Infinity;
  return Math.max(1, Math.floor(num(count, 1)) || 1);
}
