// Reglas puras de la v1.1.4 (sin Foundry): se prueban en Node (tests/v114.test.mjs).
// Cada función dice su punto del backlog 1.1.4 (claude/backlog-1.1.4.md) y el origen de la regla (D&D 2024, regla de
// casa aprobada, datos de la ficha u observado en un log). Orden de reconocimiento (fundación §4): datos → identificador
// o tabla → texto acotado (último recurso, con el original de Babele si existe).

import ZONE_RULES from "./zone-rules.js";
import MANEUVER_RULES from "./maneuver-rules.js";
import RIDER_DAMAGE_RULES from "./rider-damage-rules.js";
import { onlySpendsUses } from "./v1118.mjs";

export { ZONE_RULES, MANEUVER_RULES, RIDER_DAMAGE_RULES };

const lc = (v) => String(v ?? "").toLowerCase();
const strip = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, " $1 ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const norm = (v) => lc(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const asArray = (v) => (Array.isArray(v) ? v : v instanceof Set ? [...v] : v && typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : []);
const ruleById = (rules, id) => { const k = norm(id); return k ? rules.find((r) => r.id === k || (r.aliases ?? []).includes(k)) ?? null : null; };

/* ======================= 2: efectos alternativos ======================= */

/**
 * ¿El nombre del efecto parece una opción de un grupo de alternativos ("Hexed - Strength", "Maleficio: Fuerza",
 * "Impacto: Puntuación de Fue -4")? La 1.1.1 exigía un espacio antes del separador y la traducción usa "Raíz: opción"
 * (log 3, 04/12: 6 Maleficio sin pregunta). Cualquier separador -, –, —, : con o sin espacio delante.
 */
export const looksAlternative = (name) => /\S\s*[-–—:]\s+\S/.test(String(name ?? ""));

/**
 * Opción elegida para una criatura (no pregunta a nadie): si las etiquetas llevan un número (el resultado del dado:
 * "Fue -1" … "Fue -4"), se tira un dado de tantas caras como opciones (`roll` = 1..n) y se queda la del número; si no,
 * una al azar con el mismo dado. Regla 2024 de la Sombra: la Fuerza baja 1d4 (backlog 1.1.4 #2, log 1 21:06:10).
 * @param {Array<{ id: string, label: string }>} options
 * @param {number} roll 1..options.length
 * @returns {{ id: string, label: string, value: number|null }|null}
 */
export function npcAlternativePick(options = [], roll = 1) {
  const opts = asArray(options);
  if (!opts.length) return null;
  const r = Math.min(opts.length, Math.max(1, Math.round(Number(roll) || 1)));
  const withNum = opts.map((o) => ({ ...o, value: (() => { const m = String(o.label ?? "").match(/(\d+)(?!.*\d)/); return m ? Number(m[1]) : null; })() }));
  if (withNum.every((o) => o.value !== null)) return withNum.find((o) => o.value === r) ?? withNum.sort((a, b) => Math.abs(a.value - r) - Math.abs(b.value - r))[0];
  return { ...withNum[r - 1] };
}

/* ======================= 3: curaciones a un hostil ======================= */

/**
 * Qué hacer con una curación de un PJ antes de usarla (regla 2024: beber una poción cura a quien la bebe).
 * { potion, drink, targets: [{ hostile, self }] } → { action: "ok"|"self"|"cancel", why }.
 */
export function healTargetDecision({ potion = false, activityName = "", targets = [] } = {}) {
  const ts = asArray(targets);
  const hostile = ts.filter((t) => t?.hostile);
  const drink = potion && /\b(drink|beber|bebe)\b/i.test(activityName || "drink");
  if (drink && ts.some((t) => !t?.self)) return { action: hostile.length ? "cancel" : "self", why: hostile.length ? "la poción cura a quien la bebe, no a un enemigo" : "la poción cura a quien la bebe" };
  if (hostile.length) return { action: "cancel", why: "vas a curar a un enemigo" };
  return { action: "ok", why: null };
}

/* ======================= 4: atacar fuera de combate ======================= */

/**
 * ¿Un uso de un PJ contra estos objetivos debe empezar el combate antes? (regla: al atacar empieza el combate; el
 * límite de 120 ft del avistamiento no lo impide. Log 1: Buitre B y Cultist A muertos sin combate).
 * targets: [{ hostile, inCombat, dead }] → { action: "ok"|"start"|"dead", ids }
 */
export function attackStartDecision({ kind = "", targets = [], enabled = true } = {}) {
  if (!["attack", "damage", "save"].includes(kind)) return { action: "ok" };
  const ts = asArray(targets);
  if (ts.length && ts.every((t) => t?.dead)) return { action: "dead" };
  if (!enabled) return { action: "ok" };
  const out = ts.filter((t) => t?.hostile && !t?.dead && !t?.inCombat);
  return out.length ? { action: "start", ids: out.map((t) => t.id) } : { action: "ok" };
}

/* ======================= 6: daños sueltos que acompañan a un impacto ======================= */

const RIDER_TEXT_RE = /\bwhen you hit\b|\bonce per turn\b[^.]{0,80}\bhit\b|\bon a hit\b[^.]{0,40}\bextra\b|\bal impactar\b|\bcuando impactas\b|\buna vez por turno\b[^.]{0,80}\bimpact/i;

/**
 * ¿Es un daño suelto que solo vale si acompaña a un ataque acertado (Ataque furtivo, Marca del cazador, Hex, Castigo
 * divino, maniobras…)? Orden: tabla por identificador o nombre (también el original) → texto. Devuelve la regla de la
 * tabla ({ id, oncePerTurn, damageType, needsMark }) o { id: null, source: "texto" } o null.
 * @param {{ identifier?: string, name?: string, originalName?: string, text?: string, itemType?: string }} it
 */
export function riderDamageRule({ identifier = "", name = "", originalName = "", text = "", itemType = "" } = {}) {
  const byId = ruleById(RIDER_DAMAGE_RULES, identifier);
  if (byId) return { ...byId, source: "tabla" };
  for (const n of [originalName, name]) {
    const k = norm(n).replace(/^maneuvers?:\s*/, "");
    const r = k ? RIDER_DAMAGE_RULES.find((x) => (x.names ?? []).some((y) => k === y || k.startsWith(`${y} `) || k.startsWith(`${y}:`) || k.startsWith(`${y} (`))) : null;
    if (r) return { ...r, source: "nombre" };
  }
  if (itemType === "weapon") return null;
  if (RIDER_TEXT_RE.test(strip(text))) return { id: null, oncePerTurn: /\bonce per turn\b|\buna vez por turno\b/i.test(strip(text)), damageType: null, needsMark: false, source: "texto" };
  return null;
}

/**
 * Decisión sobre un daño acompañante. last = último ataque del PJ al objetivo en este turno { hit, crit, turnKey, damageType }
 * (o null); turnKey = turno actual; usedThisTurn = ya se aplicó una vez este turno; markActive = el objetivo tiene la
 * marca viva del PJ (Hex, Marca del cazador). → { action: "apply"|"ignore"|"wait", crit, type, why }.
 */
export function riderDamageDecision(rule, { last = null, turnKey = null, usedThisTurn = false, markActive = true, selfOrAlly = false } = {}) {
  if (selfOrAlly) return { action: "ignore", why: "objetivo propio o aliado" };
  if (!rule) return { action: "direct", why: "no es un daño acompañante" };
  if (rule.needsMark && !markActive) return { action: "ignore", why: "sin marca activa (el conjuro terminó)" };
  if (rule.oncePerTurn && usedThisTurn) return { action: "ignore", why: "ya usado este turno" };
  if (!last || (turnKey && last.turnKey && last.turnKey !== turnKey)) return { action: "wait", why: "sin ataque en este turno: se espera al ataque" };
  if (!last.hit) return { action: "ignore", why: "el ataque falló" };
  return { action: "apply", crit: !!last.crit, type: rule.damageType === "weapon" ? last.damageType ?? null : rule.damageType ?? null, why: `acompaña a un ataque ${last.crit ? "crítico " : ""}que impactó` };
}

/* ======================= 7: Tácticas de manada ======================= */

const PACK_RE = /\bpack tactics\b|\bt[aá]cticas de manada\b|at least one of (?:its|the [a-z ]+'s) allies is within 5 (?:feet|ft)/i;

/** ¿La criatura tiene Tácticas de manada? items: [{ name, identifier, text }]. */
export const hasPackTactics = (items = []) => asArray(items).some((i) => norm(i?.identifier) === "pack-tactics" || PACK_RE.test(`${i?.name ?? ""} ${strip(i?.text)}`));

/**
 * Ventaja por Tácticas de manada (regla 2024): algún aliado del atacante, no Incapacitado, a 5 ft del objetivo.
 * allies: [{ name, distToTargetFt, incapacitated }]. → { advantage, why }
 */
export function packTacticsEdge(allies = []) {
  const a = asArray(allies).find((x) => !x?.incapacitated && Number(x?.distToTargetFt) <= 5.01);
  return a ? { advantage: true, why: `Tácticas de manada (${a.name} a 5 ft)` } : { advantage: false, why: null };
}

/* ======================= 8 y 19: caducidad de efectos ======================= */

const NEXT_TURN_END_RE = /until the end of (?:its|the target's|their) next turn|hasta el final de su siguiente turno|hasta el final de su pr[oó]ximo turno/i;

/** ¿El texto del ataque impone un estado "hasta el final del siguiente turno del objetivo"? (Desgarrón del Buitre gigante). */
export const untilTargetNextTurnEnd = (text) => NEXT_TURN_END_RE.test(strip(text));

/**
 * Duración que debe llevar un efecto de marca creado por el módulo (backlog 1.1.4 #19: la duración de 1 ronda del núcleo
 * lo borraba al empezar el siguiente turno del lanzador). Las marcas las caduca el módulo: sin duración del núcleo.
 */
export const markCoreDuration = () => ({ rounds: null, turns: null, seconds: null });

/* ======================= 9 y 17: multiataque ======================= */

/**
 * ¿El ataque suelto que pide el LLM forma parte del multiataque? (backlog 1.1.4 #17: Druida y Caballero atacaron una vez
 * teniendo Multiataque). groups: [{ itemIds: Set|null }]. Un grupo sin lista (itemIds null) acepta cualquier ataque.
 */
export function multiattackCovers(groups = [], itemId = null) {
  if (!itemId) return false;
  return asArray(groups).some((g) => !g?.itemIds || asArray(g.itemIds).includes(itemId));
}

/**
 * En un multiataque de "cualquier combinación", el modo de cada ataque: adyacente → cuerpo a cuerpo (a distancia con un
 * enemigo a 5 ft hay desventaja); lejos → a distancia. options: [{ mode, avg }].
 */
export function pickModeForDistance(options = [], distFt = 5, reachFt = 5) {
  const opts = asArray(options);
  const near = Number(distFt) <= Number(reachFt) + 0.01;
  const want = near ? "melee" : "ranged";
  const pool = opts.filter((o) => o?.mode === want);
  return (pool.length ? pool : opts).slice().sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0))[0] ?? null;
}

/**
 * Orden de los pasos de un multiataque con un rasgo de área o de estado (Doppelgänger: dos Golpes y Semblante
 * inquietante): primero el que impone estados, después los ataques. El de área ya no cierra el turno (#9).
 * steps: [{ kind: "attack"|"cast"|"use", imposes?: boolean }]
 */
export function orderMultiattackSteps(steps = []) {
  const s = asArray(steps).map((x, i) => ({ ...x, _i: i }));
  const first = s.filter((x) => x.kind !== "attack" && x.imposes);
  const rest = s.filter((x) => !(x.kind !== "attack" && x.imposes));
  return [...first, ...rest].map(({ _i, ...x }) => x);
}

/* ======================= 14: efectos condicionados ======================= */

const ZERO_HP_RE = /if (?:this damage|the (?:attack|bite|damage)|this attack) reduces the target to 0 hit points|if the target is reduced to 0 hit points by this (?:attack|damage)|reduced to 0 hit points by this|si (?:este|el) (?:da[nñ]o|ataque|mordisco) (?:reduce|deja) al objetivo a 0|si el objetivo queda (?:reducido )?a 0 (?:puntos de golpe|pg)/i;
const SIZE_RE = /if the target is (?:a )?(tiny|small|medium|large|huge)(?: creature)? or smaller|si el objetivo es (diminut[oa]|peque[nñ][oa]|median[oa]|grande|enorme) o (?:de tama[nñ]o )?menor/i;
const SIZE_ORDER = ["tiny", "sm", "med", "lg", "huge", "grg"];
const SIZE_OF = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", diminuto: "tiny", diminuta: "tiny", pequeno: "sm", pequena: "sm", mediano: "med", mediana: "med", grande: "lg", enorme: "huge" };

/**
 * Condición de los efectos de un ataque de criatura según su texto (backlog 1.1.4 #14: Familiar vampírico y Araña de
 * fase paralizan **solo** si el daño deja al objetivo a 0 PG; log 2 y log 3). → { kind: "zeroHp" } | { kind: "maxSize",
 * size } | null.
 */
export function riderConditionOf(text) {
  const t = strip(text);
  if (ZERO_HP_RE.test(t)) return { kind: "zeroHp" };
  const m = t.match(SIZE_RE);
  if (m) return { kind: "maxSize", size: SIZE_OF[norm(m[1] ?? m[2])] ?? null };
  return null;
}

/** ¿Se cumple la condición? target = { hp, size }. Sin condición → true. */
export function riderConditionMet(cond, { hp = null, size = null } = {}) {
  if (!cond) return true;
  if (cond.kind === "zeroHp") return hp !== null && Number(hp) <= 0;
  if (cond.kind === "maxSize") {
    const i = SIZE_ORDER.indexOf(size), max = SIZE_ORDER.indexOf(cond.size);
    return i < 0 || max < 0 ? true : i <= max;
  }
  return true;
}

/* ======================= 15: actividades de seguimiento ======================= */

const FOLLOWUP_RE = /\b((?:second|2nd) (?:save|failure|saving throw)|repeat(?:ed)? save|follow[- ]?up|segunda (?:salvaci[oó]n|tirada)|repetir (?:la )?salvaci[oó]n)\b/i;

/**
 * ¿Una actividad es el seguimiento de otra (la "segunda salvación" de la Mirada petrificante del Basilisco), que no se
 * ofrece a la IA como acción? Por los datos (activación none/special, sin consumo, el objeto tiene otra actividad
 * principal) y el nombre de la actividad (log 2: "Mirada petrificante / Second Save").
 * @param {{ name?: string, activationType?: string, siblings?: number, isFirst?: boolean }} a
 */
export function isFollowUpActivity({ name = "", activationType = "", siblings = 1, isFirst = true, type = "" } = {}) {
  if (siblings < 2 || isFirst) return false;
  // v1.1.13: por los datos, sin depender del nombre (que se puede traducir): una salvación posterior al final del turno.
  if (type === "save" && lc(activationType) === "turnend") return true;
  if (FOLLOWUP_RE.test(name)) return true;
  return ["none", "special", ""].includes(lc(activationType)) && /\b(second|segund)/i.test(name);
}

/* ======================= 16: frustración ======================= */

/**
 * ¿Se puede descartar a este objetivo por frustración? Nunca si está a su alcance ahora (pathFt 0) o si el turno anterior
 * falló por la acción y no por la distancia (backlog 1.1.4 #16: los basiliscos dejaban a Darian estando a 0 ft y se
 * alejaban comiéndose ataques de oportunidad).
 */
export const frustrationDroppable = ({ pathFt = null, frustrated = false } = {}) => !!frustrated && !(pathFt !== null && Number(pathFt) <= 0);

/** ¿Cuenta un resultado del turno como "no pudo atacarle" para la frustración? Solo los que dicen que no llegó. */
export const frustrationCounts = (result) => /se-acerca-sin-alcance|sin-camino|sin-objetivo/.test(String(result ?? "")) && !/impacta|falla|critico|lanza|area|sin-resolver/.test(String(result ?? ""));

/* ======================= 18: concentración ======================= */

/** CD de la salvación de concentración (regla 2024): 10 o la mitad del daño, la mayor; máximo 30. */
export function concentrationDc(damage) {
  const d = Math.max(0, Math.floor(Number(damage) || 0));
  return Math.min(30, Math.max(10, Math.floor(d / 2)));
}

/* ======================= 20: ventana del modo alternativo ======================= */

/** Texto del aviso al cancelar la sala (decisión del usuario 04/12: sin respuesta = se cancela; solo se explica). */
export function altModeCancelText(why) {
  if (/plazo|tiempo|timeout/i.test(String(why))) return "No respondiste a tiempo a la ventana del modo alternativo: la sala se ha cancelado. Puedes crearla de nuevo.";
  return "Has elegido no entrar en modo alternativo: la sala se ha cancelado. Puedes crearla de nuevo.";
}

/* ======================= 21: forma del plan del LLM ======================= */

/**
 * ¿La rotación de una criatura del texto crudo repite claves en un mismo objeto ("turno": 1, … "turno": 2 en el mismo
 * {}), que JSON.parse aplasta en un solo paso? (log 2 18:37:51, Buitre gigante: solo quedó el paso 3).
 * @param {string} raw texto del LLM
 * @returns {boolean}
 */
export function llmRepeatedKeys(raw) {
  const t = String(raw ?? "");
  // objetos sin anidar: {...} sin llaves dentro
  for (const m of t.matchAll(/\{[^{}]*\}/g)) {
    const keys = [...m[0].matchAll(/"([^"\\]+)"\s*:/g)].map((x) => x[1]);
    if (new Set(keys).size !== keys.length) return true;
  }
  return false;
}

/** ¿Faltan pasos? steps = número de pasos válidos; wanted = turnos pedidos. */
export const llmMissingSteps = (steps, wanted) => Math.max(0, (Number(wanted) || 0) - (Number(steps) || 0));

/* ======================= 22: armas con cargador ======================= */

/**
 * ¿Es un arma con cargador (tambor)? Datos: propiedad Munición (`amm`) y usos propios con máximo > 1 que gasta la
 * actividad de ataque; o texto "almacena N disparos" / "magazine" / "cylinder". Regla de casa de la ficha (pistola
 * *Duelo*, JSON 04/12): disparar gasta del tambor, recargar (una acción) saca balas del inventario.
 * @returns {null | { size: number, ammoType: string|null, reloadActivation: string }}
 */
export function magazineOf({ properties = [], usesMax = 0, attackConsumesUses = false, ammoType = null, text = "" } = {}) {
  const props = asArray(properties).map(lc);
  const t = strip(text);
  const m = t.match(/\b(?:almacena|holds|stores)\s+(\d+)\s+(?:disparos|shots|rounds|balas)\b|\b(?:tambor|cargador|magazine|cylinder)\b[^.]{0,30}?(\d+)/i);
  const size = Number(usesMax) || Number(m?.[1] ?? m?.[2]) || 0;
  if (!props.includes("amm") || size < 2) return null;
  if (!attackConsumesUses && !m) return null;
  const re = /recargarla? por completo requiere una acci[oó]n adicional|reload(?:ing)? (?:it )?(?:fully )?(?:takes|requires) a bonus action/i.test(t) ? "bonus" : "action";
  return { size, ammoType: ammoType || null, reloadActivation: re };
}

/** Plan de recarga: { load, spentAfter, ammoAfter } (lo que falta, limitado por las balas del inventario). */
export function reloadPlan({ size = 0, spent = 0, ammo = 0 } = {}) {
  const missing = Math.max(0, Math.min(Number(spent) || 0, Number(size) || 0));
  const load = Math.max(0, Math.min(missing, Number(ammo) || 0));
  return { load, spentAfter: (Number(spent) || 0) - load, ammoAfter: (Number(ammo) || 0) - load };
}

/* ======================= 23: Eldritch Blast y Thirsting Blade ======================= */

/** Rayos de un truco de varios rayos por nivel de personaje (2024: Eldritch Blast 1/2/3/4 a 1/5/11/17). */
export function beamsAt(level) {
  const l = Number(level) || 0;
  return l >= 17 ? 4 : l >= 11 ? 3 : l >= 5 ? 2 : 1;
}

/**
 * Ataques por acción de Atacar con un arma (backlog 1.1.4 #23 y #30). `extra` = ataques del rasgo Ataque extra (2 si lo
 * tiene); si el Ataque extra solo viene de *Thirsting Blade* (sin nivel de clase marcial), vale solo con el arma del pacto.
 */
export function attacksWithWeapon({ base = 1, thirstingOnly = false, isPactWeapon = false } = {}) {
  if (thirstingOnly && !isPactWeapon) return 1;
  return Math.max(1, Number(base) || 1);
}

/* ======================= 24: War Caster ======================= */

/**
 * ¿Un conjuro vale como ataque de oportunidad con *War Caster* (2024, Reactive Spell)? Tiempo de lanzamiento de una
 * acción y un solo objetivo criatura (sin área). spell = { activation, targetCount, hasArea, targetType, level, slotFree }.
 */
export function warCasterSpellOk({ activation = "", targetCount = 1, hasArea = false, targetType = "creature", level = 0, slotFree = true } = {}) {
  if (lc(activation) !== "action") return false;
  if (hasArea) return false;
  if ((Number(targetCount) || 1) !== 1) return false;
  if (targetType && !["creature", "enemy", "any", ""].includes(lc(targetType))) return false;
  return Number(level) === 0 || !!slotFree;
}

/* ======================= 25: trucos de hoja ======================= */

const BLADE_RE = /make a melee attack with (?:it|a weapon|the weapon)|haces un ataque cuerpo a cuerpo con (?:ella|un arma|el arma)/i;

/**
 * Regla de un truco que incluye un ataque con arma (*Booming Blade*, *Green-Flame Blade*). Por identificador o texto.
 * → { id, onHitDice, moveDice, splash } (dados a este nivel de personaje) o null.
 */
export function bladeCantripOf({ identifier = "", text = "", level = 1 } = {}) {
  const id = norm(identifier);
  const tier = Number(level) >= 17 ? 3 : Number(level) >= 11 ? 2 : Number(level) >= 5 ? 1 : 0;
  if (id === "booming-blade") return { id, onHitDice: tier, moveDice: tier + 1, splash: false, damageType: "thunder" };
  if (id === "green-flame-blade") return { id, onHitDice: tier, moveDice: 0, splash: true, splashDice: tier, damageType: "fire" };
  if (BLADE_RE.test(strip(text))) return { id: null, onHitDice: tier, moveDice: 0, splash: false, damageType: null };
  return null;
}

/* ======================= 26: alcance de un ataque de oportunidad ======================= */

/**
 * ¿Hay ataque de oportunidad? Solo si el que reacciona podría atacar al que sale: distancia en 3D (desnivel) dentro del
 * alcance y sin muro entre las dos casillas (misma regla que el ataque normal; backlog 1.1.4 #26, Peñaverde).
 */
export function oaReachOk({ flatFt = 5, dzFt = 0, reachFt = 5, wallBlocked = false } = {}) {
  if (wallBlocked) return false;
  const d = Math.max(Number(flatFt) || 0, Math.abs(Number(dzFt) || 0));
  return d <= (Number(reachFt) || 5) + 0.01;
}

/* ======================= 27: maniobras ======================= */

/** Regla de una maniobra por identificador o nombre (sin el prefijo "Maneuvers:"). */
export function maneuverRuleOf({ identifier = "", name = "", originalName = "" } = {}) {
  const r = ruleById(MANEUVER_RULES, String(identifier).replace(/^maneuvers?-/, ""));
  if (r) return r;
  for (const n of [originalName, name]) {
    const k = norm(n).replace(/^maneuvers?:\s*/, "").replace(/\s*\(.*\)$/, "");
    const m = MANEUVER_RULES.find((x) => x.id === k.replace(/\s+/g, "-") || (x.names ?? []).includes(k));
    if (m) return m;
  }
  return null;
}

/** CD de las maniobras (2024): 8 + competencia + Fuerza o Destreza (la mayor). */
export const maneuverDc = ({ prof = 2, str = 0, dex = 0 } = {}) => 8 + (Number(prof) || 0) + Math.max(Number(str) || 0, Number(dex) || 0);

/**
 * Daño de un ataque de la IA con *Demoralizing Shout*: se resta N si el ataque es cuerpo a cuerpo, impacta y el objetivo
 * no es quien gritó. → { damage, spend } (spend: la marca se gasta).
 */
export function demoralizedDamage({ damage = 0, reduce = 0, melee = true, targetIsSource = false } = {}) {
  if (!melee || targetIsSource || !(reduce > 0)) return { damage: Number(damage) || 0, spend: false };
  return { damage: Math.max(0, (Number(damage) || 0) - Number(reduce)), spend: true };
}

/* ======================= 28: integridad (antitrampas) ======================= */

/**
 * Clasifica un cambio hecho por un **jugador** en su PJ dentro de la mazmorra (decisión del usuario 04/12: el módulo no
 * bloquea ni revierte; registra y anuncia). change = { doc: "actor"|"item"|"effect", op: "update"|"create"|"delete",
 * paths: [...], hostileOrigin, ownConcentration, statuses, inRest, inCombat, itemCreatedByModule, nameHint }.
 * → { suspicious, category, why } (suspicious false = legítimo).
 */
export function integrityClassify(ch = {}) {
  const paths = asArray(ch.paths);
  const has = (re) => paths.some((p) => re.test(p));
  if (ch.doc === "actor" && ch.op === "update") {
    if (has(/^system\.attributes\.hp\.(value|temp|max|tempmax)$/)) {
      if (ch.inRest && !ch.inCombat) return { suspicious: false, category: "pg", why: "descanso corto" };
      if (ch.viaActivity) return { suspicious: false, category: "pg", why: "actividad del PJ" };
      return { suspicious: true, category: "pg", why: "PG cambiados a mano" };
    }
    if (has(/^system\.attributes\.hd\./) || has(/^system\.classes|\.hd\.spent$/)) {
      return ch.inRest && !ch.inCombat ? { suspicious: false, category: "descanso", why: "dados de golpe en un descanso corto" } : { suspicious: true, category: "descanso", why: "dados de golpe fuera de un descanso corto" };
    }
    if (has(/^system\.details\.(xp|level)/) || has(/^system\.currency/)) return { suspicious: true, category: "recompensas", why: "XP, nivel o monedas editados" };
    if (has(/^system\.abilities\.[a-z]+\.value$/) || has(/^system\.attributes\.ac\./)) return { suspicious: true, category: "ficha", why: "características o CA editadas" };
    if (has(/^system\.spells\./)) return ch.inRest && !ch.inCombat ? { suspicious: false, category: "recursos", why: "descanso corto" } : { suspicious: true, category: "recursos", why: "espacios de conjuro editados a mano" };
    return { suspicious: false, category: "otro", why: null };
  }
  if (ch.doc === "item") {
    if (ch.op === "create") return ch.itemCreatedByModule ? { suspicious: false, category: "objetos", why: "entregado por el módulo" } : { suspicious: true, category: "objetos", why: /\(cop/i.test(ch.nameHint ?? "") ? "objeto duplicado" : "objeto creado en la mazmorra" };
    if (ch.op === "delete") return { suspicious: !ch.consumed, category: "objetos", why: ch.consumed ? "consumible gastado" : "objeto borrado" };
    if (has(/^system\.(equipped|attuned|prepared)$/) || has(/^system\.quantity$/) && ch.quantityDown || has(/^flags\./) || has(/^sort$/)) return { suspicious: false, category: "objetos", why: null };
    if (has(/^system\.uses\.spent$/) && ch.usesUp && onlySpendsUses(paths)) return { suspicious: false, category: "objetos", why: "uso gastado" };
    if (has(/^system\.uses\.spent$/) && ch.inRest && !ch.inCombat) return { suspicious: false, category: "recursos", why: "descanso corto" };
    if (has(/^system\.(damage|attack|properties|activities|uses|magicalBonus|range|bonus)/)) return { suspicious: true, category: "objetos", why: "datos de juego del objeto editados" };
    return { suspicious: false, category: "objetos", why: null };
  }
  if (ch.doc === "effect") {
    const st = asArray(ch.statuses);
    if (ch.op === "delete") {
      if (st.includes("concentrating") && ch.ownConcentration !== false) return { suspicious: false, category: "efectos", why: "termina su concentración" };
      if (st.length === 1 && st[0] === "prone") return { suspicious: false, category: "efectos", why: "se levanta" };
      if (ch.reported) return { suspicious: false, category: "efectos", why: "reportado como error del módulo" };
      if (ch.hostileOrigin || st.length) return { suspicious: true, category: "efectos", why: `se quita ${st.length ? st.join(", ") : "un efecto"} impuesto por otro` };
      return { suspicious: false, category: "efectos", why: null };
    }
    if (ch.op === "create") return ch.fromActivity ? { suspicious: false, category: "efectos", why: null } : { suspicious: true, category: "efectos", why: "efecto creado a mano" };
  }
  return { suspicious: false, category: "otro", why: null };
}

/** ¿Se anuncia ya? (uno por PJ y categoría cada 30 s). last: Map clave → ms. */
export function integrityShouldAnnounce(last, key, now = Date.now(), windowMs = 30000) {
  const t = last.get(key);
  if (t && now - t < windowMs) return false;
  last.set(key, now);
  return true;
}

/** Texto del anuncio en el chat (decisión del usuario 04/12: sin acusar ni detallar). */
export const integrityAnnounceText = (pcName) => `Se ha guardado la actividad de ${pcName} para un análisis posterior.`;

/* ======================= 29: marcas sin concentración ======================= */

/**
 * ¿Un uso de "mover la marca" (o el daño de la marca) es válido? Solo con una concentración viva del PJ en ese conjuro,
 * buscada por identificador (puede haber dos objetos del mismo conjuro: el *Hex* gratuito de *Shadowmoor Hexer* y el de
 * pacto, ficha de Xandor 04/12). concentrations: [{ identifier, originItemId }]; spell: { identifier, itemId }.
 */
export function markConcentrationAlive({ concentrations = [], identifier = "", itemId = null } = {}) {
  const id = norm(identifier);
  return asArray(concentrations).some((c) => (id && norm(c?.identifier) === id) || (itemId && c?.originItemId === itemId));
}

/* ======================= 30: Curse Magic (Shadowmoor Hexer) ======================= */

/** ¿El PJ tiene *Curse Magic*? items: [{ identifier, name, text }]. */
export const hasCurseMagic = (items = []) => asArray(items).some((i) => /shadowmoor-hexer/.test(norm(i?.identifier)) || /\bcurse magic\b/i.test(`${i?.name ?? ""} ${strip(i?.text)}`));

/** Daño de *Curse Magic*: competencia del PJ, una vez por turno del atacante. → number (0 si no toca). */
export const curseMagicDamage = ({ prof = 2, cursed = false, hit = false, usedThisTurn = false } = {}) => (cursed && hit && !usedThisTurn ? Number(prof) || 0 : 0);

/* ======================= 1: zonas de conjuro ======================= */

/**
 * Regla de una zona de conjuro (tabla por identificador; texto acotado como último recurso).
 * → { id, triggers: ["startTurn","enter"], save: { ability, onFail: [statuses] }, difficult, escape } o null.
 */
export function zoneRuleOf({ identifier = "", name = "", text = "" } = {}) {
  const r = ruleById(ZONE_RULES, identifier) ?? ZONE_RULES.find((x) => (x.names ?? []).includes(norm(name).replace(/\s*\(.*\)$/, ""))) ?? null;
  if (r) return r;
  const t = strip(text);
  if (/starts its turn (?:in|within) the|empieza su turno (?:en|dentro)/i.test(t) && /\brestrained\b|\bapresad/i.test(t)) {
    return { id: null, triggers: ["startTurn", "enter"], save: { ability: /dexterity|destreza/i.test(t) ? "dex" : /strength|fuerza/i.test(t) ? "str" : "con", onFail: ["restrained"] }, difficult: /difficult terrain|terreno dif[ií]cil/i.test(t), escape: { action: true, check: "str" }, source: "texto" };
  }
  return null;
}

/** ¿Hay salvación de zona? trigger = "startTurn"|"enter"; alreadyThisTurn = ya salvó contra esa zona este turno. */
export const zoneSaveDue = (rule, trigger, { alreadyThisTurn = false, hasStatus = false } = {}) => !!rule && (rule.triggers ?? []).includes(trigger) && !alreadyThisTurn && !hasStatus;

/** Coste de moverse por casillas de zona (terreno difícil = doble). cells: número de casillas en zona difícil. */
export const zoneExtraCostFt = (cellsInDifficult, cellFt = 5) => Math.max(0, Number(cellsInDifficult) || 0) * (Number(cellFt) || 5);

/* ======================= 10: desglose de la velocidad ======================= */

/**
 * Desglose de la velocidad (backlog 1.1.4 #10). parts: { base, exhaustion (nivel), encumbranceFt, armorFt, effects:
 * [{ name, delta }], statusesZero: [..], now }. Si lo conocido no explica la diferencia, lo dice.
 */
export function speedBreakdown({ base = 30, now = 30, exhaustion = 0, encumbranceFt = 0, armorFt = 0, effects = [], statusesZero = [] } = {}) {
  const lines = [];
  if (statusesZero.length) lines.push(`${statusesZero.join(", ")}: velocidad 0`);
  if (exhaustion > 0) lines.push(`Agotamiento ${exhaustion}: −${5 * exhaustion} ft`);
  if (encumbranceFt) lines.push(`sobrecarga: −${encumbranceFt} ft`);
  if (armorFt) lines.push(`armadura pesada sin Fuerza: −${armorFt} ft`);
  for (const e of asArray(effects)) if (e?.delta) lines.push(`${e.name}: ${e.delta > 0 ? "+" : ""}${e.delta} ft`);
  const known = (statusesZero.length ? base : 0) + 5 * exhaustion + encumbranceFt + armorFt - asArray(effects).reduce((s, e) => s + (Number(e?.delta) || 0), 0);
  const diff = (Number(base) || 0) - (Number(now) || 0);
  if (diff > 0 && known < diff) lines.push(`−${diff - known} ft sin causa conocida: revisa la ficha`);
  return { lines, unexplainedFt: Math.max(0, diff - known) };
}

/* ======================= 11: efectos duplicados ======================= */

/**
 * ¿El efecto nuevo es un duplicado de uno que ya tiene (mismo nombre y origen, creado hace menos de `windowMs`)? Las
 * maestrías (Debilitar) no se apilan: el segundo renueva el primero (backlog 1.1.4 #11).
 */
export function effectDuplicate({ name = "", origin = null, existing = [], now = Date.now(), windowMs = 2000, mastery = false } = {}) {
  const same = asArray(existing).find((e) => e?.name === name && (e?.origin ?? null) === (origin ?? null));
  if (!same) return { duplicate: false };
  if (mastery) return { duplicate: true, refresh: same.id ?? null, why: "maestría no apilable: se renueva" };
  return { duplicate: now - (Number(same.createdAt) || 0) < windowMs, refresh: null, why: "mismo efecto y origen en menos de 2 s" };
}

/* ======================= 8 y 19: diagnóstico de duración ======================= */

/**
 * Resumen de la duración de un efecto para el registro (Foundry 14: value/units/expiry; antes: rounds/turns/seconds).
 * Solo lectura de datos planos: sirve con un objeto de prueba.
 */
export function durationSummary(effect = {}) {
  const d = effect?.duration ?? {};
  const out = {};
  for (const k of ["value", "units", "expiry", "rounds", "turns", "seconds", "startRound", "startTurn", "combat"]) {
    const v = d[k] ?? effect?._source?.duration?.[k];
    // v1.1.18 (#2): JSON escribe Infinity como null, y en el registro parecía que no había valor.
    if (v !== undefined && v !== null && v !== "") out[k] = v === Infinity ? "sin límite" : typeof v === "object" ? (v.id ?? String(v)) : v;
  }
  return out;
}

/**
 * Cambios de duración para un efecto que caduca el módulo (marcas y estados "hasta el final de su siguiente turno"):
 * sin caducidad del núcleo (en Foundry 14 la caducidad `turnStart` del núcleo borraba la marca de Saeta guiada y el
 * Envenenado del Desgarrón al empezar el turno siguiente: backlog 1.1.4 #8 y #19).
 */
export const noCoreExpiry = () => ({ "duration.expiry": null, "duration.value": null, "flags.dae.specialDuration": [] }); // Foundry 14: indefinido = value y expiry null

/**
 * ¿Caduca ya un efecto "hasta el final del siguiente turno del portador"? info = { createdRound, createdTurn } (turno del
 * combate en que se creó); ev = { endedTokenId, bearerId, round, turn } (turno que acaba). Caduca al acabar el primer
 * turno del portador que empezó después de crearse.
 */
export function nextTurnEndExpired(info = {}, ev = {}) {
  if (!ev.endedTokenId || ev.endedTokenId !== info.bearerId) return false;
  const r = Number(ev.round) || 0, t = Number(ev.turn) || 0;
  const cr = Number(info.createdRound) || 0, ct = Number(info.createdTurn) || 0;
  return r > cr || (r === cr && t > ct);
}
