// Reglas puras de la v1.1.2 (sin Foundry): se prueban en Node (tests/v112.test.mjs).
// Cada función dice su punto del backlog 1.1.2 y el origen de la regla (D&D 2024, regla de casa, datos de la ficha u
// observado en un log).

/* ======================= 1: constantes de muros ======================= */

/** Lee `CONST.EDGE_<name>` y, solo si no existe (Foundry < 14), `CONST.WALL_<name>`: así no salta el aviso de obsoleto. */
export function edgeConst(C, name) {
  if (!C) return null;
  const edge = Object.getOwnPropertyDescriptor(C, `EDGE_${name}`) ? C[`EDGE_${name}`] : undefined;
  if (edge) return edge;
  return C[`WALL_${name}`] ?? null;
}

import GRANT_RULES from "./grant-rules.js";
import TRAIT_RULES from "./trait-rules.js";
export { GRANT_RULES, TRAIT_RULES };

const lc = (v) => String(v ?? "").toLowerCase();
const strip = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Regla de una tabla por identificador (o alias). */
export function ruleById(table, identifier) {
  const id = lc(identifier);
  if (!id) return null;
  return table.find((r) => r.id === id || (r.aliases ?? []).includes(id)) ?? null;
}

/* ======================= 5 y 8: identificador de ejecución ======================= */

/**
 * Identificador de ejecución estable (regla de trabajo 5): uso (workflow o mensaje o tirada) + fase + objetivo + índice.
 * Dos hooks del mismo uso dan el mismo id; dos usos legítimos (los golpes de la Ráfaga) dan ids distintos.
 */
export function execId({ use, phase, target = null, index = null } = {}) {
  if (!use || !phase) return null;
  return [use, phase, target ?? "-", index ?? 0].join("|");
}

/**
 * Registro de ejecuciones ya procesadas (en el ejecutor). Dura lo que la operación (se vacía con `clear`, al terminar el
 * combate), no una ventana de tiempo. `cap` evita que crezca sin límite en una partida muy larga (se olvidan las más viejas).
 */
export class ExecRegistry {
  constructor(cap = 5000) { this.cap = cap; this.seen = new Map(); this.dups = 0; }
  /** true si es nuevo (y lo registra); false si ya se procesó. Sin id → siempre nuevo (se registra aparte como desconocido). */
  first(id) {
    if (!id) return true;
    if (this.seen.has(id)) { this.dups += 1; this.seen.set(id, (this.seen.get(id) || 1) + 1); return false; }
    this.seen.set(id, 1);
    if (this.seen.size > this.cap) this.seen.delete(this.seen.keys().next().value);
    return true;
  }
  clear() { this.seen.clear(); }
}

/* ======================= 4: concesiones de la economía ======================= */

/**
 * Regla de concesión de un objeto (orden de reconocimiento: identificador → tabla → texto acotado).
 * { kind, count, source, label } o null. `classLevels`: { monk: 10, … }.
 */
export function grantRuleFor({ identifier = "", activationType = "", text = "", classLevels = {} } = {}) {
  const r = ruleById(GRANT_RULES, identifier);
  if (r) {
    let count = r.count;
    // v1.1.4 (#23): classId "*" = nivel de personaje (suma de las clases; los trucos escalan con él).
    const lvl = r.classId === "*" ? Object.values(classLevels ?? {}).reduce((s, v) => s + (Number(v) || 0), 0) : Number(classLevels?.[r.classId]) || 0;
    for (const [lv, n] of r.byLevel ?? []) if (lvl >= lv) count = n;
    return { kind: r.kind, count, source: "tabla", label: r.label, id: r.id };
  }
  // Paso 4: texto acotado ("make two Unarmed Strikes as a Bonus Action"). Negativo: "make one Unarmed Strike".
  const t = strip(text);
  const m = t.match(/\bmake (two|three) (?:unarmed strikes|attacks)\b[^.]{0,40}\bbonus action\b|\bhaz(?:es)? (dos|tres) (?:golpes sin armas|ataques)\b[^.]{0,40}acci[oó]n adicional/i);
  if (m && activationType === "bonus") {
    const w = lc(m[1] ?? m[2]);
    return { kind: "pack", count: w === "three" || w === "tres" ? 3 : 2, source: "texto", label: null, id: null };
  }
  return null;
}

/**
 * Economía con concesiones (`grants`). `check` es P.economyCheck. `use.grantKey` identifica la actividad
 * (`itemId|activityId`) y `use.grantRule` la regla del objeto (o null).
 * - si hay un paquete activo de esa actividad con usos: no gasta nada de la economía y no consume (`noConsume`);
 * - si no, la economía normal; si el uso crea un paquete (primer uso), lo añade a `next.grants` con N−1 usos.
 */
export function economyWithGrants(eco, use, opts, check) {
  const grants = [...(eco?.grants ?? [])];
  const g = use?.grantKey ? grants.find((x) => x.key === use.grantKey && x.left > 0) : null;
  if (g) {
    const next = { ...eco, grants: grants.map((x) => (x === g ? { ...x, left: x.left - 1 } : x)) };
    const n = g.total - g.left + 1;
    return { ok: true, kind: "grant", next, noConsume: true, grant: { ...g, used: n }, note: `${g.label ?? "concesión"} ${n}/${g.total}: sin coste` };
  }
  const r = check(eco, use, opts);
  if (r.ok && use?.grantRule?.kind === "pack" && use.grantRule.count > 1 && use.grantKey) {
    const ng = { key: use.grantKey, kind: "pack", label: use.grantRule.label ?? use.label ?? null, total: use.grantRule.count, left: use.grantRule.count - 1 };
    r.next = { ...r.next, grants: [...grants.filter((x) => x.key !== use.grantKey), ng] };
    r.grant = { ...ng, used: 1, created: true };
    r.note = [r.note, `${ng.label ?? "concesión"} 1/${ng.total}`].filter(Boolean).join("; ");
  }
  return r;
}

/* ======================= 5: usos por turno y Atacante salvaje ======================= */

const RECOVERY_PERIODS = new Set(["lr", "sr", "day", "dawn", "dusk", "initiative", "turn", "turnStart", "turnEnd", "round", "recharge", "charges"]);
const RECOVERY_TYPES = new Set(["recoverAll", "loseAll", "formula"]);

/**
 * ¿El objeto se recupera una vez por turno? Por los datos (recuperación con `period: "turn"` bien formada, o mal formada
 * con `type: "turn"`), por el identificador (tabla: Atacante salvaje) o por texto acotado ("once per turn").
 * { perTurn, malformed, why } o null.
 */
export function perTurnUses({ uses = null, identifier = "", text = "" } = {}) {
  if (!uses || !(Number(uses.max) > 0)) return null;
  const rec = Array.isArray(uses.recovery) ? uses.recovery : [];
  const bad = rec.filter((r) => (r?.type && !RECOVERY_TYPES.has(r.type)) || (r?.period && !RECOVERY_PERIODS.has(r.period)));
  const turnTyped = rec.some((r) => r?.type === "turn" || r?.type === "round");
  const turnOk = rec.some((r) => ["turn", "turnStart", "turnEnd"].includes(r?.period) && RECOVERY_TYPES.has(r?.type ?? "recoverAll"));
  if (turnOk) return { perTurn: true, malformed: false, why: "datos: recuperación por turno" };
  if (turnTyped) return { perTurn: true, malformed: true, why: `datos mal importados: recuperación ${JSON.stringify(bad[0] ?? rec[0])}` };
  if (ruleById(TRAIT_RULES, identifier)?.family === "savage") return { perTurn: true, malformed: true, why: "identificador: savage-attacker (una vez por turno)" };
  // Texto acotado: solo si la ficha no trae ninguna recuperación (si trae una de descanso, manda la ficha: hay rasgos
  // "una vez por turno" que además tienen usos por descanso largo, y no se deben recargar cada turno).
  const t = strip(text);
  if (!rec.length && /\bonce per turn\b|\bonce on each of your turns\b|\buna vez por turno\b|\buna vez en cada uno de tus turnos\b/i.test(t)) {
    return { perTurn: true, malformed: true, why: "texto: una vez por turno (sin recuperación en la ficha)" };
  }
  return null;
}

/** ¿Es Atacante salvaje? Identificador o tabla; texto acotado como último recurso. Negativo: "reroll a damage die". */
export function isSavageAttacker({ identifier = "", text = "" } = {}) {
  if (ruleById(TRAIT_RULES, identifier)?.family === "savage") return { source: "identificador" };
  const t = strip(text);
  if (/roll the weapon'?s damage dice twice and use either|tiras? los dados de da[nñ]o del arma dos veces/i.test(t)) return { source: "texto" };
  return null;
}

/**
 * Atacante salvaje: dobla solo los DADOS del arma (el primer término de dados de la primera parte) y se queda el mayor
 * total de esos dados: "1d8 + 3" → "{1d8,1d8}kh + 3". Regla 2024: "usa cualquiera de las dos"; siempre la mayor es una
 * simplificación aprobada (regla de casa, 01/12). null si la parte no tiene dados.
 */
export function savageFormula(formula) {
  const f = String(formula ?? "");
  const m = f.match(/(\d*)d(\d+)(?![\d}])/i);
  if (!m || /\{[^}]*d\d+[^}]*\}kh/i.test(f)) return null;
  const term = `${m[1] || 1}d${m[2]}`;
  return `${f.slice(0, m.index)}{${term},${term}}kh${f.slice(m.index + m[0].length)}`;
}

/* ======================= 6: alcance de una actividad ======================= */

const toFt = (v, units) => {
  const n = Number(v) || 0;
  if (units === "m") return Math.round(n / 0.3);
  if (units === "mi") return n * 5280;
  return n;
};

/**
 * Alcance que vale para validar un uso (geometría común de la 1.1.2: validación previa, AO, IA y redirigir).
 * Primero el alcance propio de la actividad (`range.override`) y después el del objeto; un ataque cuerpo a cuerpo de
 * conjuro con alcance en distancia (Látigo de espinas, 30 ft) usa esa distancia. El alcance cuerpo a cuerpo del arma
 * (5 ft o 10 ft con *reach*) solo si no hay distancia (`units` vacío, `self` o `touch`).
 * { ft, longFt, source }
 */
export function useReachFt({ activityRange = null, itemRange = null, melee = false, reachProp = false, isWeapon = false } = {}) {
  const pick = activityRange?.override ? activityRange : itemRange ?? {};
  const units = pick?.units ?? "";
  const val = toFt(pick?.value, units), long = toFt(pick?.long, units);
  if (units === "touch") return { ft: 5, longFt: null, source: activityRange?.override ? "actividad (toque)" : "objeto (toque)" };
  const weaponMelee = melee && isWeapon && !activityRange?.override; // el `value` de un arma es su alcance arrojadiza
  if (["ft", "m", "mi"].includes(units) && val > 0 && !weaponMelee) {
    return { ft: val, longFt: long > val ? long : null, source: activityRange?.override ? "actividad" : "objeto" };
  }
  if (melee) {
    const reach = Number(itemRange?.reach) || (reachProp ? 10 : 5);
    return { ft: reach, longFt: null, source: Number(itemRange?.reach) ? "alcance del arma" : reachProp ? "propiedad alcance" : "cuerpo a cuerpo" };
  }
  return { ft: val || null, longFt: long || null, source: "objeto" };
}

/* ======================= 7: casilla final ocupada ======================= */

const SIZE_RANK = { tiny: 0, sm: 1, med: 2, lg: 3, huge: 4, grg: 5 };

/**
 * ¿Puede un PJ TERMINAR su movimiento en estas casillas? Reglas 2024: se atraviesa a un aliado, pero no se termina en su
 * espacio. No ocupan: los muertos, los NPC a 0 PG (cadáveres) y las criaturas Diminutas. { ok, by, why }.
 * occupants: [{ id, name, cells:[{c,r}], dead, npcDown, size }]
 */
export function endCellCheck(endCells = [], occupants = [], { selfId = null } = {}) {
  const want = new Set(endCells.map((x) => `${x.c},${x.r}`));
  for (const o of occupants) {
    if (o.id === selfId || o.dead || o.npcDown || o.size === "tiny") continue;
    if ((o.cells ?? []).some((x) => want.has(`${x.c},${x.r}`))) return { ok: false, by: o.name ?? o.id, why: "ocupada" };
  }
  return { ok: true };
}
export const sizeRank = (s) => SIZE_RANK[s] ?? 2;

/* ======================= 13: PG tras el daño ======================= */

/** Al cerrar el desglose: si los PG no han cambiado todavía y hubo daño, se espera (hasta `maxTries`); después null. */
export function hpAfterDecision({ hpBefore, hpNow, total, tries = 0, maxTries = 3 }) {
  if (!(total > 0) || hpNow !== hpBefore) return { flush: true, hpAfter: hpNow };
  if (tries < maxTries) return { flush: false };
  return { flush: true, hpAfter: null, note: "los PG no cambiaron en el plazo (daño anulado, resistido o aplicado más tarde)" };
}

/* ======================= 15: efectos duplicados ======================= */

/**
 * Clave del USO que crea un efecto: origen + nombre + momento del juego (tiempo del mundo, ronda y turno del combate).
 * Dos usos reales del mismo objeto en momentos distintos tienen claves distintas. null si falta el origen.
 */
export function effectUseKey({ origin = null, name = "", startTime = null, round = null, turn = null, workflowId = null } = {}) {
  if (!origin) return null;
  if (workflowId) return `${origin}|wf:${workflowId}`;
  return `${origin}|${lc(name)}|t:${startTime ?? "?"}|r:${round ?? "-"}|u:${turn ?? "-"}`;
}

/* ======================= 17: motivo del cambio por inmunidad ======================= */

/**
 * Motivo para cambiar el plan de la IA por otro ataque. plan: [{ types:[…], avg, mult }]. Sin tipo de daño, la regla de
 * inmunidades no se aplica (el motivo es "no hace daño"); la inmunidad al daño (`di`) no se confunde con la de estados.
 * { swap, why } — swap=false si el plan sí hace daño.
 */
export function immuneSwapReason(plan = []) {
  const value = plan.reduce((s, a) => s + (Number(a.avg) || 0) * (a.mult ?? 1), 0);
  if (value > 0) return { swap: false };
  const typed = plan.filter((a) => (a.types ?? []).length && (Number(a.avg) || 0) > 0);
  if (typed.length && typed.every((a) => (a.mult ?? 1) === 0)) return { swap: true, why: "el objetivo es inmune a ese daño" };
  if (plan.some((a) => a.family === "drain-heal")) return { swap: true, why: "rasgo de drenar sin objetivo a 0 PG" };
  return { swap: true, why: "el plan no hace daño a este objetivo (sin tipo de daño)" };
}

/* ======================= 18: marca movible ligada al lanzamiento ======================= */

/**
 * ¿El conjuro tiene marca movible (Hex, Marca del cazador)? Por los datos: un conjuro de concentración con una actividad
 * que gasta espacio (lanzar) y otra que no (mover la marca). activities: [{ consumesSlot }].
 */
export function isMovableMark({ itemType, concentration = false, activities = [] } = {}) {
  if (itemType !== "spell" || !concentration || activities.length < 2) return false;
  return activities.some((a) => a.consumesSlot) && activities.some((a) => !a.consumesSlot);
}

/** ¿Hay que preguntar la característica? Solo cuando el uso gasta un espacio (decisión del usuario, 02/12). */
export function markChoiceDecision({ consumesSlot = false, remembered = null } = {}) {
  if (consumesSlot) return { ask: true, why: "lanzamiento (gasta espacio)" };
  if (remembered) return { ask: false, use: remembered, why: "mover la marca: la del lanzamiento" };
  return { ask: true, why: "sin elección guardada para este lanzamiento" };
}

/* ======================= 20: modo alternativo ======================= */

/** Motivos del modo alternativo al iniciar la sala. La escena que mira el ejecutor no cuenta (logs H e I). */
export function altModeReasons({ midiInstalled = true, midiActive = false, midiMode = "auto", tabHidden = false, hiddenTabSetting = "planB" } = {}) {
  const why = [];
  if (!midiActive) why.push(midiInstalled ? "Midi-QOL no está activo" : "Midi-QOL no está instalado");
  else if (midiMode === "off") why.push("ajuste del módulo: no usar Midi-QOL");
  else if (tabHidden && hiddenTabSetting === "planB") why.push("la pestaña de GM-Auto está oculta (plan B)");
  return why;
}

/** Límites del modo alternativo que se enseñan a los jugadores. */
export const ALT_MODE_LIMITS = [
  "sin reacciones de Midi al recibir un ataque (Escudo, Reprensión infernal…); Desviar ataques sí, porque es del módulo",
  "sin efectos automáticos de Midi en los ataques de los hostiles",
  "los ataques de los hostiles los tira el módulo (plan B)"
];

/* ======================= 23: registro del LLM ======================= */

// v1.1.3 (backlog 1.1.3 #1): el esquema (Bearer/Basic/Token) y su valor son UN solo valor; antes se ocultaba la palabra
// "Bearer" y quedaba el token. Además: "Bearer <x>" suelto y cadenas con forma de JWT.
const SECRET_RE = [
  /(authorization|x-api-key|api[-_]?key|bearer|token|password|secret)("?\s*[:=]\s*"?)(?:(?:bearer|basic|token)\s+)?([^"\s,}]+)/gi,
  /\b(sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,})\b/g,
  /([?&](?:key|api_key|token|access_token)=)[^&\s"]+/gi,
  /\b(bearer)\s+(?!\[oculto\])[A-Za-z0-9._~+\/=-]{4,}/gi,
  /\b[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g
];

/** Texto para el registro del LLM: sin credenciales y con un tope de tamaño (32 KB por defecto). { text, truncated, bytes } */
export function llmLogText(value, cap = 32768) {
  let s = typeof value === "string" ? value : JSON.stringify(value ?? null);
  s = s.replace(SECRET_RE[0], (m, k, sep) => `${k}${sep}[oculto]`).replace(SECRET_RE[1], "[oculto]").replace(SECRET_RE[2], (m, k) => `${k}[oculto]`)
    .replace(SECRET_RE[3], (m, k) => `${k} [oculto]`).replace(SECRET_RE[4], "[oculto]");
  const bytes = s.length;
  if (bytes <= cap) return { text: s, truncated: false, bytes };
  return { text: `${s.slice(0, cap)}…[recortado: ${bytes - cap} caracteres más]`, truncated: true, bytes };
}

/** URL de un backend sin credenciales (solo origen y ruta). */
export function safeUrl(url) {
  try { const u = new URL(String(url)); return `${u.origin}${u.pathname}`; } catch (err) { return null; }
}

/* ======================= 21: motor de rasgos de las criaturas ======================= */

/** Familias del motor de rasgos (fundación §4, contrato detect/canUse/value/run). */
export const TRAIT_FAMILIES = ["attack", "save-damage", "save-condition", "drain-heal", "heal", "on-death", "reactive", "utility", "damage", "unsupported"];

const CONDITION_WORDS = [
  ["charmed", /\b(charmed|hechizad[oa])\b/i], ["frightened", /\b(frightened|asustad[oa])\b/i], ["poisoned", /\b(poisoned|envenenad[oa])\b/i],
  ["paralyzed", /\b(paralyzed|paralizad[oa])\b/i], ["stunned", /\b(stunned|aturdid[oa])\b/i], ["restrained", /\b(restrained|apresad[oa])\b/i],
  ["blinded", /\b(blinded|cegad[oa])\b/i], ["prone", /\b(prone|derribad[oa])\b/i], ["grappled", /\b(grappled|agarrad[oa])\b/i],
  ["incapacitated", /\b(incapacitated|incapacitad[oa])\b/i]
];

/** Estados que nombra un texto con una salvación ("must succeed on a DC 15 Wisdom saving throw or have the Charmed condition"). */
export function conditionsFromText(text) {
  const t = strip(text);
  if (!/saving throw|tirada de salvaci[oó]n|salvaci[oó]n de/i.test(t)) return [];
  return CONDITION_WORDS.filter(([, re]) => re.test(t)).map(([k]) => k);
}

/** CD y característica de una salvación en el texto ("DC 15 Wisdom saving throw", "salvación de Sabiduría CD 15"). */
export function saveFromText(text) {
  const t = strip(text);
  const AB = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha",
    fuerza: "str", destreza: "dex", "constitución": "con", constitucion: "con", inteligencia: "int", "sabiduría": "wis", sabiduria: "wis", carisma: "cha" };
  let m = t.match(/\bDC (\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i);
  if (m) return { dc: Number(m[1]), ability: AB[lc(m[2])] };
  m = t.match(/salvaci[oó]n de (Fuerza|Destreza|Constituci[oó]n|Inteligencia|Sabidur[ií]a|Carisma)[^.]{0,20}?\bCD (\d+)/i);
  if (m) return { dc: Number(m[2]), ability: AB[lc(m[1])] ?? AB[lc(m[1]).normalize("NFD").replace(/[̀-ͯ]/g, "")] };
  m = t.match(/\bCD (\d+)[^.]{0,30}?(Fuerza|Destreza|Constituci[oó]n|Inteligencia|Sabidur[ií]a|Carisma)/i);
  if (m) return { dc: Number(m[1]), ability: AB[lc(m[2])] ?? AB[lc(m[2]).normalize("NFD").replace(/[̀-ͯ]/g, "")] };
  return null;
}

const ZERO_HP_RE = /\b(?:creature|target|humanoid)[^.]{0,80}\b0 hit points\b|\b(?:with|has|that has) 0 hit points\b|\b0 puntos de golpe\b|\bcon 0 PG\b/i;

/**
 * detect: familia de una actividad de un rasgo de criatura, con el orden de reconocimiento (fundación §4).
 * a: { itemType, identifier, activityType, activationType, hasDamage, effectStatuses:[], hasEffects, isDeath, text,
 *      siblingTypes:[] (tipos de las otras actividades del objeto) }
 * → { family, source, params, why }
 */
export function classifyTrait(a = {}) {
  const rule = ruleById(TRAIT_RULES, a.identifier);
  if (rule && TRAIT_FAMILIES.includes(rule.family)) return { family: rule.family, source: "tabla", params: rule.params ?? {}, why: `identificador ${rule.id}` };
  const t = strip(a.text);
  if (a.isDeath) return { family: "on-death", source: "datos", params: {}, why: "rasgo al morir" };
  // Drenar y curarse: el objeto cura y su texto exige una criatura a 0 PG (Consumir vida). Negativo: una curación normal.
  const drainItem = (a.activityType === "heal" || (a.siblingTypes ?? []).includes("heal")) && ZERO_HP_RE.test(t);
  if (drainItem && ["heal", "save", "utility"].includes(a.activityType)) {
    const sv = saveFromText(t);
    return { family: "drain-heal", source: "texto", params: { ability: sv?.ability ?? "con", dc: sv?.dc ?? null, reachFt: 5 }, why: "cura solo si una criatura a 0 PG muere" };
  }
  // Activación especial, sin activación o reacción en un rasgo (no conjuro): no es una acción de la IA.
  if (a.itemType !== "spell" && ["special", "", "none", "reaction"].includes(a.activationType ?? "")) {
    return { family: "reactive", source: "datos", params: {}, why: `activación ${a.activationType || "ninguna"}` };
  }
  if (a.activityType === "attack") return { family: "attack", source: "datos", params: {}, why: "actividad de ataque" };
  if (a.activityType === "heal") return { family: "heal", source: "datos", params: {}, why: "actividad de curación" };
  if (a.activityType === "damage") return { family: "damage", source: "datos", params: {}, why: "daño automático" };
  if (a.activityType === "save") {
    if (a.hasDamage) return { family: "save-damage", source: "datos", params: {}, why: "salvación con daño" };
    if ((a.effectStatuses ?? []).length) return { family: "save-condition", source: "datos", params: { conditions: a.effectStatuses }, why: "salvación con estado (efecto)" };
    if (a.hasEffects) return { family: "save-condition", source: "datos", params: { conditions: [] }, why: "salvación con efecto" };
    const cs = conditionsFromText(t);
    if (cs.length) return { family: "save-condition", source: "texto", params: { conditions: cs }, why: "salvación con estado (texto)" };
    return { family: "unsupported", source: "datos", params: {}, why: "salvación sin daño ni efecto" };
  }
  if (a.activityType === "utility") {
    const cs = conditionsFromText(t);
    const sv = saveFromText(t);
    if (cs.length && sv) return { family: "save-condition", source: "texto", params: { conditions: cs, ...sv }, why: "utilidad con salvación y estado (texto)" };
    return { family: "utility", source: "datos", params: {}, why: "utilidad" };
  }
  return { family: "unsupported", source: "datos", params: {}, why: `tipo ${a.activityType ?? "?"}` };
}

/**
 * canUse: legalidad (regla) separada de la preferencia táctica (value). ctx según la familia:
 *  drain-heal: { targets:[{ id, hp, dead, distFt, seen }], reachFt, moveFt, selfPct, healSelfPct }
 * → { ok, legal, why, target? }
 */
export function traitCanUse(family, ctx = {}) {
  if (family === "reactive") return { ok: false, legal: false, why: "rasgo reactivo o pasivo: no es una acción" };
  if (family === "unsupported") return { ok: false, legal: false, why: "rasgo sin mecánica en el módulo" };
  if (family === "on-death") return { ok: false, legal: false, why: "rasgo al morir: lo lanza el ejecutor" };
  if (family === "drain-heal") {
    const reach = (Number(ctx.reachFt) || 5) + (Number(ctx.moveFt) || 0);
    const cand = (ctx.targets ?? []).filter((x) => !x.dead && (Number(x.hp) || 0) <= 0 && x.seen !== false && (Number(x.distFt) || 0) <= reach + 0.01)
      .sort((p, q) => (p.distFt || 0) - (q.distFt || 0));
    if (!cand.length) return { ok: false, legal: false, why: "no hay ninguna criatura a 0 PG a su alcance" };
    if ((Number(ctx.selfPct) ?? 1) >= (Number(ctx.healSelfPct) || 0.5)) return { ok: false, legal: true, why: "no necesita curarse (preferencia táctica)", target: cand[0].id };
    return { ok: true, legal: true, why: `criatura a 0 PG a ${cand[0].distFt} ft y PG propios al ${Math.round((ctx.selfPct ?? 0) * 100)} %`, target: cand[0].id };
  }
  return { ok: true, legal: true, why: "sin condición especial" };
}

/* ======================= 22: rasgos de movimiento ======================= */

/** Rasgos de movimiento de una criatura (identificador → tabla → texto acotado). Negativo: Amorfo (huecos estrechos). */
export function movementTraits(items = []) {
  const out = { incorporeal: false, source: null, item: null };
  for (const it of items) {
    const r = ruleById(TRAIT_RULES, it.identifier);
    if (r?.family === "movement" && r.params?.incorporeal) return { incorporeal: true, source: "tabla", item: it.name };
  }
  for (const it of items) {
    const t = strip(it.text);
    if (/move through other creatures and objects as if they were difficult terrain|moverse a trav[eé]s de otras criaturas y objetos como si fueran terreno dif[ií]cil/i.test(t)) {
      return { incorporeal: true, source: "texto", item: it.name };
    }
  }
  return out;
}

/* ======================= 24: zonas de una región ======================= */

/**
 * Agrupa las casillas válidas de una región en zonas conectadas (8 vecinos). `blocked(a, b)` dice si un muro de
 * movimiento separa dos casillas vecinas. cells: [{ c, r }] → [[cells…], …] ordenadas de mayor a menor.
 */
export function regionZones(cells = [], blocked = () => false) {
  const key = (x) => `${x.c},${x.r}`;
  const all = new Map(cells.map((x) => [key(x), x]));
  const seen = new Set();
  const zones = [];
  for (const start of cells) {
    if (seen.has(key(start))) continue;
    const zone = [];
    const stack = [start];
    seen.add(key(start));
    while (stack.length) {
      const cur = stack.pop();
      zone.push(cur);
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
        if (!dc && !dr) continue;
        const n = all.get(`${cur.c + dc},${cur.r + dr}`);
        if (!n || seen.has(key(n)) || blocked(cur, n)) continue;
        seen.add(key(n));
        stack.push(n);
      }
    }
    zones.push(zone);
  }
  return zones.sort((a, b) => b.length - a.length);
}

/**
 * Reparte criaturas entre zonas: proporcional al tamaño, al menos 1 por zona mientras haya criaturas; las que no caben
 * (tamaño en casillas, `n×n`) van a zonas donde caben. Con 1–2 criaturas, todas a la zona mayor (SOLO / presupuesto
 * pequeño: que no queden dispersas). rand() para el azar (pruebas: determinista).
 * creatures: [{ id, n }] → { [id]: zoneIndex }
 */
export function distributeAcrossZones(zones = [], creatures = [], { rand = Math.random, fits = (zone, n) => zone.length >= n * n } = {}) {
  const out = {};
  if (!zones.length) return out;
  if (creatures.length <= 2 || zones.length === 1) { for (const c of creatures) out[c.id] = 0; return out; }
  const total = zones.reduce((s, z) => s + z.length, 0);
  const quota = zones.map((z) => Math.max(1, Math.round((z.length / total) * creatures.length)));
  const load = zones.map(() => 0);
  // Las grandes primero (son las que tienen menos sitios), luego las demás.
  const order = [...creatures].sort((a, b) => (b.n || 1) - (a.n || 1) || (rand() - 0.5));
  for (const c of order) {
    const ok = zones.map((z, i) => i).filter((i) => fits(zones[i], c.n || 1));
    if (!ok.length) { out[c.id] = 0; load[0]++; continue; }
    const empty = ok.filter((i) => load[i] === 0);
    const under = ok.filter((i) => load[i] < quota[i]);
    const pool = empty.length ? empty : under.length ? under : ok;
    const i = pool.sort((x, y) => (load[x] / quota[x]) - (load[y] / quota[y]) || zones[y].length - zones[x].length)[0];
    out[c.id] = i;
    load[i]++;
  }
  return out;
}

/* ======================= 25: librarse de estados ======================= */

/** CD de escape en un texto ("escape DC 13", "CD de escape 13", "(escape DC 13)"). */
export function escapeDcFromText(text) {
  const m = strip(text).match(/\bescape DC (\d+)|\bCD (?:de|para) escapar(?:se)? (\d+)|\bCD de escape (\d+)/i);
  return m ? Number(m[1] ?? m[2] ?? m[3]) : null;
}

/** ¿El texto dice que se repite la salvación al final de cada turno? */
export function repeatsSaveFromText(text) {
  // v1.1.13: también con el orden cambiado («At the end of each of its turns, the target repeats the save»).
  return /\bat the end of each of (?:its|their|his|her) turns,[^.]{0,60}\brepeats? the sav|al final de cada uno de sus turnos,[^.]{0,60}\brepite la (?:tirada de )?salvaci[oó]n/i.test(strip(text))
    || /repeats? the sav(?:e|ing throw) at the end of each of (?:its|their|his|her) turns|repite la (?:tirada de )?salvaci[oó]n al final de cada uno de sus turnos/i.test(strip(text));
}

/** Estados de los que se escapa con la acción (reglas 2024). */
export const ESCAPE_STATUSES = ["grappled", "restrained"];

/**
 * Opciones al empezar el turno de un PJ. statuses: [{ status, dc, dcSource, from, effectId }], mods: { ath, acr }.
 * Agarrado: Atletismo o Acrobacias contra la CD de escape (regla 2024). Apresado: la prueba del rasgo (por defecto también
 * Atletismo/Acrobacias). Sin CD: 8 + Fue + BC del agarrador (si se conoce) y se avisa.
 */
export function escapeOptions(statuses = [], mods = {}) {
  return statuses.filter((s) => ESCAPE_STATUSES.includes(s.status)).map((s) => ({
    ...s, checks: [{ skill: "ath", label: `Atletismo (${fmt(mods.ath)})` }, { skill: "acr", label: `Acrobacias (${fmt(mods.acr)})` }]
  }));
}
const fmt = (n) => (Number(n) >= 0 ? `+${Number(n) || 0}` : String(n));

/* ======================= 26: Desviar ataques ======================= */

const PHYS = ["bludgeoning", "piercing", "slashing"];

/** ¿Es Desviar ataques? Identificador o tabla; texto acotado. Negativo: Reprensión infernal (no reduce nada). */
export function isDeflect({ identifier = "", text = "" } = {}) {
  const r = ruleById(TRAIT_RULES, identifier);
  if (r?.family === "deflect") return { source: "tabla", redirectFt: r.params?.redirectFt ?? 5 };
  const t = strip(text);
  if (/attack roll hits you and its damage includes bludgeoning, piercing, or slashing damage[^.]*reduce the attack'?s total damage/i.test(t)
    || /reduce(?:s)? the (?:attack'?s )?(?:total )?damage[^.]{0,60}by 1d10 \+ your dexterity modifier \+ your monk level/i.test(t)) {
    return { source: "texto", redirectFt: 5 };
  }
  return null;
}

/**
 * ¿Se ofrece Desviar ataques? Todas deben cumplirse (backlog 26): tirada de ataque que impacta; el daño incluye
 * contundente, perforante o cortante (datos de la actividad); reacción libre; no incapacitado; no inmune a todos los tipos.
 * → { offer, why }
 */
export function deflectOffer({ isAttackRoll = false, hit = false, damageTypes = [], reactionFree = true, incapacitated = false, immune = [] } = {}) {
  if (!isAttackRoll) return { offer: false, why: "no es una tirada de ataque" };
  if (!hit) return { offer: false, why: "el ataque no impacta" };
  if (!damageTypes.some((t) => PHYS.includes(t))) return { offer: false, why: "el daño no incluye contundente, perforante ni cortante" };
  if (!reactionFree) return { offer: false, why: "reacción ya gastada" };
  if (incapacitated) return { offer: false, why: "incapacitado" };
  if (damageTypes.length && damageTypes.every((t) => immune.includes(t))) return { offer: false, why: "inmune a todo el daño del ataque" };
  return { offer: true, why: "impacto con daño físico y reacción libre" };
}

/**
 * Aplica la reducción al daño total del ataque (todas sus partes) ANTES de las resistencias. Se resta primero de las
 * partes de tipos que el monje NO resiste (lo más favorable; las reglas no fijan el orden). Nunca cura: el exceso se pierde.
 * parts: [{ type, value }] → { parts, before, after, reduced }
 */
export function applyDeflect(parts = [], reduction = 0, { resist = [] } = {}) {
  const before = parts.reduce((s, p) => s + Math.max(0, Number(p.value) || 0), 0);
  let left = Math.max(0, Number(reduction) || 0);
  const order = parts.map((p, i) => i).sort((a, b) => Number(resist.includes(parts[a].type)) - Number(resist.includes(parts[b].type)));
  const out = parts.map((p) => ({ ...p, value: Math.max(0, Number(p.value) || 0) }));
  for (const i of order) {
    const take = Math.min(left, out[i].value);
    out[i].value -= take;
    left -= take;
  }
  const after = out.reduce((s, p) => s + p.value, 0);
  return { parts: out, before, after, reduced: before - after };
}

/** Tipo del daño redirigido: el del ataque (si tiene varios físicos, el de la parte mayor). */
export function redirectType(parts = []) {
  const phys = parts.filter((p) => PHYS.includes(p.type)).sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  return phys[0]?.type ?? parts[0]?.type ?? "bludgeoning";
}

/**
 * Redirigir: solo si el daño quedó en 0, quedan puntos de concentración y hay criaturas a `maxFt` (5 ft, regla de casa)
 * que vea, sin contar al monje. Preselección: el objetivo marcado solo si está en la lista.
 * candidates: [{ id, name, distFt, seen, self }] → { offer, why, list, preselect }
 */
export function redirectOptions({ damageAfter, focusLeft = 0, candidates = [], selectedId = null, maxFt = 5 } = {}) {
  if (damageAfter > 0) return { offer: false, why: "el daño no quedó en 0", list: [] };
  if (!(focusLeft > 0)) return { offer: false, why: "sin puntos de concentración", list: [] };
  const list = candidates.filter((c) => !c.self && c.seen !== false && (Number(c.distFt) || 0) <= maxFt + 0.01);
  if (!list.length) return { offer: false, why: `sin criaturas a ${maxFt} ft`, list: [] };
  return { offer: true, why: "daño en 0, con puntos y criaturas cerca", list, preselect: list.some((c) => c.id === selectedId) ? selectedId : null };
}

/* ======================= 9: camino del PJ y casilla donde sale del alcance ======================= */

/** Primera casilla del camino que queda fuera del alcance (en pies) del hostil, tras haber estado dentro. */
export function leaveReachCell(path = [], distFtOf = () => 0, reachFt = 5) {
  let inside = false;
  for (let i = 0; i < path.length; i++) {
    const d = distFtOf(path[i]);
    if (d <= reachFt + 0.01) inside = true;
    else if (inside) return { index: i, from: path[i - 1], to: path[i] };
  }
  return null;
}
