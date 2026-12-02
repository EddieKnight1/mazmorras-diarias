// Reglas puras de la v1.1.3 (sin Foundry): se prueban en Node (tests/v113.test.mjs).
// Cada función dice su punto del backlog 1.1.3 (claude/backlog-1.1.3.md) y el origen de la regla (D&D 2024, regla de
// casa, datos de la ficha u observado en un log).

const lc = (v) => String(v ?? "").toLowerCase();
const strip = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const asArray = (v) => (Array.isArray(v) ? v : v instanceof Set ? [...v] : v && typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : []);

/* ======================= 2: PG "antes" de una curación ======================= */

/**
 * PG del objetivo antes de una curación (log J/K: `pc-heal` "15 → 15"). seen = los que vio el jugador al tirar (number |
 * undefined); now = los que ve el ejecutor al llegar la petición (puede ser ya el "después"). Una curación nunca baja
 * los PG, así que el menor de los dos es el "antes". Sin ninguno válido → null.
 * @param {number|undefined|null} seen
 * @param {number|undefined|null} now
 * @returns {number|null}
 */
export function healHpBefore(seen, now) {
  const vals = [seen, now].map(Number).filter((v, i) => [seen, now][i] !== null && [seen, now][i] !== undefined && Number.isFinite(v));
  return vals.length ? Math.min(...vals) : null;
}

/* ======================= 4: críticos anulados (Armadura adamantina) ======================= */

// Texto de la regla (último recurso, fundación §4): 2024 "any Critical Hit against you becomes a normal hit".
const NO_CRIT_RE = /critical hits? against (?:you|the wearer|its wearer)[^.]{0,40}becomes? (?:a )?normal hits?|cr[ií]tic[oa]s? (?:contra ti|contra el portador)[^.]{0,60}(?:se convierte|se convierten|pasa a ser|pasan a ser) (?:en )?(?:un |unos )?(?:impactos?|golpes?) normal(?:es)?/i;
const ARMOR_TYPES = ["light", "medium", "heavy", "natural", "shield"];

/**
 * ¿Los críticos contra este actor se convierten en impactos normales? Orden de reconocimiento (fundación §4):
 *  1. datos: flag de Midi/DAE `flags.midi-qol.grants.noCritical.*` (o `fail.critical` recibida) en el actor;
 *  2. propiedad o identificador: armadura **equipada** con la propiedad `ada` (Adamantina) de dnd5e, o con un
 *     `system.identifier` de armadura adamantina (`adamantine-armor…`, objetos mágicos 2024);
 *  3. texto: la regla en la descripción (o el original de Babele) de un objeto equipado.
 * @param {{ flags?: object, items?: Array<{ name: string, type: string, equipped?: boolean, armorType?: string,
 *   properties?: Iterable<string>, identifier?: string, text?: string }> }} a
 * @returns {null | { source: "datos"|"propiedad"|"identificador"|"texto", item: string|null }}
 */
export function critImmunity({ flags = {}, items = [] } = {}) {
  const midi = flags?.["midi-qol"]?.grants?.noCritical ?? null;
  if (midi && typeof midi === "object" && Object.values(midi).some((v) => v === true || v === 1 || v === "1" || lc(v) === "true")) return { source: "datos", item: null };
  for (const it of items) {
    if (!it?.equipped) continue;
    const props = asArray(it.properties).map(lc);
    const at = lc(it.armorType);
    const isArmor = !at || (ARMOR_TYPES.includes(at) && at !== "shield");
    if (it.type === "equipment" && props.includes("ada") && isArmor) return { source: "propiedad", item: it.name ?? null };
    if (it.type === "equipment" && isArmor && /^adamantine-armor/.test(lc(it.identifier))) return { source: "identificador", item: it.name ?? null };
  }
  for (const it of items) {
    if (!it?.equipped) continue;
    if (NO_CRIT_RE.test(strip(it.text))) return { source: "texto", item: it.name ?? null };
  }
  return null;
}

/**
 * Aplica la inmunidad a un resultado de ataque. Un 20 natural sigue impactando; solo deja de ser crítico (y el crítico
 * automático contra Paralizado/Inconsciente tampoco). Devuelve { crit, autoCrit, cancelled }.
 */
export function applyCritImmunity({ crit = false, autoCrit = false } = {}, immune = null) {
  if (!immune || (!crit && !autoCrit)) return { crit: !!crit, autoCrit: !!autoCrit, cancelled: null };
  return { crit: false, autoCrit: false, cancelled: immune.item ?? (immune.source === "datos" ? "efecto sin crítico" : "sin críticos") };
}

/* ======================= 6: modo de ataque en preUseActivity ======================= */

/**
 * Qué hacer con el modo de ataque al usar el arma (log K: dagas sin daño tras `updateSource`). El modo va siempre en la
 * configuración del uso; el objeto solo se toca para las arrojadizas a distancia, porque Midi comprueba el alcance con el
 * último modo guardado. { mode, touchItem }.
 */
export function preUseModePlan({ mode = null, current = null, thrown = false } = {}) {
  if (!mode) return { mode: null, touchItem: false };
  return { mode, touchItem: !!thrown && mode !== current };
}

/* ======================= 9 y 11: tipo de tirada de un mensaje (dnd5e 5.3.3 y 6.x) ======================= */

const CHECKISH = ["check", "skill", "tool", "ability"];

/**
 * Tipo de tirada de un mensaje de chat de dnd5e, en las dos formas conocidas:
 *  - dnd5e 5.3.3 (PoC 5): `flags.dnd5e.roll = { type: "skill", skillId: "ste" }` / `{ type: "attack" }`…;
 *  - dnd5e 6.x: mensaje de tipo `"check"` (o `"save"`…) con `system: { ability, skill, tool }`.
 * Devuelve { type: "check"|"save"|"attack"|"damage"|"death"|…|null, skill, ability, tool, format: "flags"|"system"|null }.
 * Las pruebas de habilidad, herramienta y característica salen como "check".
 * @param {{ type?: string, system?: object, flags?: object }} msg
 */
export function rollKindOf(msg) {
  const out = { type: null, skill: null, ability: null, tool: null, format: null };
  if (!msg) return out;
  const f = msg.flags?.dnd5e?.roll ?? null;
  const sys = msg.system && typeof msg.system === "object" ? msg.system : {};
  if (f?.type) {
    out.format = "flags";
    out.type = CHECKISH.includes(f.type) ? "check" : f.type;
    out.skill = f.skillId ?? f.skill ?? null;
    out.ability = f.abilityId ?? f.ability ?? null;
    out.tool = f.toolId ?? f.tool ?? null;
  } else if (msg.type && msg.type !== "base") {
    out.format = "system";
    out.type = CHECKISH.includes(msg.type) ? "check" : msg.type;
  }
  if (out.format !== "flags" || !out.skill) out.skill = out.skill ?? sys.skill ?? null;
  out.ability = out.ability ?? sys.ability ?? null;
  out.tool = out.tool ?? sys.tool ?? null;
  if (!out.type && (sys.skill || sys.ability || sys.tool) && Array.isArray(msg.rolls) && msg.rolls.length) { out.type = "check"; out.format = "system"; }
  return out;
}

/** ¿Es una tirada de Sigilo? */
export const isStealthCheck = (msg) => { const k = rollKindOf(msg); return k.type === "check" && lc(k.skill) === "ste"; };

/* ======================= 7a: criaturas que se adhieren (Estirge) ======================= */

const ATTACH_RE = /\battach(?:es)? (?:itself )?to (?:the |its )?target|\bse adhiere\b/i;
const NO_REPEAT_RE = /while attached[^.]*can'?t make ([A-Za-z' -]+?) attacks|mientras est[eé] adherid[oa][^.]*no puede realizar ataques de ([^,.]+)/i;

/**
 * Regla de "adherirse" de una criatura (2024: Estirge; log K 17:36). Por la característica: el objeto de ataque tiene una
 * actividad de daño que se activa al **inicio del turno** de la criatura (datos: `activation.type: "turnStart"`) y el
 * texto (o el original de Babele) dice que se adhiere al objetivo. Sin las dos cosas → null.
 * @param {{ name: string, activities: Array<{ id: string, type: string, activation?: string, name?: string }>, text?: string }} item
 * @returns {null | { attackId: string|null, drainId: string, blocksAttack: boolean }}
 */
export function attachRuleOf(item) {
  if (!item) return null;
  const acts = asArray(item.activities);
  const drain = acts.find((a) => a?.type === "damage" && lc(a.activation) === "turnstart");
  const text = strip(item.text);
  if (!drain || !ATTACH_RE.test(text)) return null;
  const attack = acts.find((a) => a?.type === "attack") ?? null;
  return { attackId: attack?.id ?? null, drainId: drain.id, blocksAttack: NO_REPEAT_RE.test(text) || /can'?t make|no puede realizar/i.test(text) };
}

/**
 * Qué hace una criatura adherida al empezar su turno. state = { targetAlive, targetId, sameScene, distFt } (distancia
 * borde a borde). Se suelta si el objetivo cae, cambia de escena o ya no está a 5 ft (lo han separado). Devuelve
 * { action: "drain"|"detach", why }.
 */
export function attachedTurn({ targetAlive = true, sameScene = true, distFt = 5 } = {}) {
  if (!sameScene) return { action: "detach", why: "el objetivo ya no está en la escena" };
  if (!targetAlive) return { action: "detach", why: "el objetivo ha caído" };
  if (!(Number(distFt) <= 5 + 1e-6)) return { action: "detach", why: "ya no está junto al objetivo" };
  return { action: "drain", why: "adherida: drena al inicio de su turno" };
}

/* ======================= 7a: daño aplicado por Midi ======================= */

/**
 * Daño que Midi dice haber aplicado a un objetivo (entrada de `workflow.damageList`). Para comparar con `raw` (total de
 * las tiradas). null si no hay entrada.
 */
export function midiAppliedDamage(entry) {
  if (!entry || typeof entry !== "object") return null;
  const hp = Number(entry.hpDamage ?? entry.totalDamage ?? entry.appliedDamage);
  const temp = Number(entry.tempDamage ?? 0);
  if (!Number.isFinite(hp) && !Number.isFinite(temp)) return null;
  return (Number.isFinite(hp) ? hp : 0) + (Number.isFinite(temp) ? temp : 0);
}

/* ======================= 7c: Midi sin escena en pantalla ======================= */

/**
 * ¿Puede el ejecutor lanzar un ataque con Midi? Sin ninguna escena en pantalla (log K 17:29:19: `viewing: "ninguna"` →
 * Midi falla con "Cannot read properties of null (reading 'id')") se va al plan B directamente. Con OTRA escena en
 * pantalla Midi sí terminó en el log K (Mastín A, 17:21:00, `viewing: "Sala Principal"`), así que no se cuenta.
 * Devuelve { ok, why }.
 */
export function midiCanvasCheck({ hasCanvas = true, viewingSceneId = null, ready = true } = {}) {
  if (!hasCanvas) return { ok: true, why: null }; // sin objeto canvas (Node, servidor sin interfaz): no se sabe; como antes
  if (!viewingSceneId || !ready) return { ok: false, why: "el ejecutor no tiene ninguna escena en pantalla" };
  return { ok: true, why: null };
}

/* ======================= 7b: estado duplicado ======================= */

/**
 * Efecto estándar de un estado (el de `CONFIG.statusEffects` que crea dnd5e o Midi con `toggleStatusEffect`) que llega
 * cuando el actor YA tiene ese estado (log K 17:22:56: *Prone* de la actividad del Mastín + "Derribado" de dnd5e). La
 * regla 19 de la 1.1.1 lo creaba igualmente, sin el estado y con sus cambios (porque los trae): quedaba un "Derribado"
 * sin estado cuyos cambios seguían aplicándose después de levantarse. Si es el efecto estándar y todos sus estados ya
 * están, no se crea. isStatusEffect: id estático de dnd5e (`dnd5e<estado>…`) o nombre igual al del estado.
 * @returns {boolean} true = no crear
 */
export function skipDuplicateStatusEffect({ newStatuses = [], existing = [], isStatusEffect = false } = {}) {
  const st = asArray(newStatuses).filter(Boolean);
  if (!isStatusEffect || !st.length) return false;
  const have = new Set(asArray(existing));
  return st.every((x) => have.has(x));
}

/** ¿Es el efecto estándar de un estado? id estático de dnd5e o nombre del estado (en cualquier idioma configurado). */
export function isStandardStatusEffect({ id = "", name = "", statuses = [], statusNames = {} } = {}) {
  const st = asArray(statuses);
  if (st.length !== 1) return false;
  if (/^dnd5e[a-z]+0*$/i.test(String(id)) && String(id).toLowerCase().startsWith(`dnd5e${st[0].toLowerCase()}`)) return true;
  const n = lc(name).trim();
  return !!n && (n === lc(statusNames[st[0]]) || n === lc(st[0]));
}

/* ======================= 10: caducidad de las marcas ======================= */

/**
 * Rondas de duración que cuentan para caducar un efecto convertido en marca. Si la marca dice cuándo acaba (inicio o fin
 * del turno de alguien), manda la marca: la duración en rondas que trae el efecto (DDB: *Guiding Bolt* 1 ronda) lo
 * borraba al empezar el siguiente turno del lanzador, antes de que pudiera aprovechar la ventaja (log J 14:45:30).
 */
export function markDurationRounds(mark, rounds) {
  const ev = mark?.until?.event;
  if (ev === "turnStart" || ev === "turnEnd" || ev === "concentration") return 0;
  return Number(rounds) || 0;
}
