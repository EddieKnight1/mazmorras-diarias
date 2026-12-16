// Reglas puras de la v1.1.13 (sin Foundry): se prueban en Node (tests/v1113.test.mjs y tests/v1113-turns.test.mjs).
//
// Origen: log del 16/12 (`mazmorras-diarias-2026-12-16T10-02-25-922Z.json`), Darian contra 4 basiliscos: 27 turnos y ninguna
// Mirada petrificante. La auditoría de la 1.1.12 daba la habilidad por jugable (tenía CD), pero la IA nunca la elegía:
//  1. la recarga del compendio 2024 está en los usos del OBJETO y el módulo la buscaba en los de la ACTIVIDAD, así que no
//     reconocía ninguna (86 rasgos: todos los alientos);
//  2. sin recarga, una criatura de Int ≤ 3 descartaba el área y las demás exigían 2 PJ: contra un PJ solo, nunca;
//  3. todo ello sin anotar nada en el registro.
// Además nadie tiraba la recarga (en dnd5e viene desactivada) y la CD se leía en diez sitios con respaldos distintos.

import { resolveSaveDc } from "./v1112.mjs";
import { saveFromText } from "./v112.mjs";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : []);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/* ======================= 1: una sola CD ======================= */

/**
 * CD de la salvación de una actividad. ÚNICO punto de lectura del módulo (criaturas y PJ). Nunca depende de la traducción.
 * Orden: valor preparado por dnd5e → datos (cálculo o fórmula, como dnd5e) → texto ORIGINAL (nunca el traducido) → 8 + competencia + la
 * característica (la de lanzamiento en los conjuros; si no, la mejor del actor).
 * @param {object} activity  actividad de dnd5e (viva o con la misma forma)
 * @param {{ actor?: object, item?: object }} [o]  por defecto, los de la actividad
 * @returns {{ dc: number|null, from: string }}  null solo si la actividad no tiene salvación o no hay actor
 */
export function saveDcOf(activity, { actor = null, item = null } = {}) {
  if (!activity?.save) return { dc: null, from: "sin salvación" };
  const it = item ?? activity.item ?? activity.parent?.parent ?? null;
  const ac = actor ?? activity.actor ?? it?.actor ?? null;
  const live = Number(activity.save.dc?.value);
  if (live > 0) return { dc: live, from: "datos" };
  const sys = ac?.system ?? {};
  const isSpell = it?.type === "spell";
  const prof = num(sys.attributes?.prof, 2) || 2;
  const mods = Object.fromEntries(ABILITIES.map((k) => [k, Number.isFinite(Number(sys.abilities?.[k]?.mod)) ? Number(sys.abilities[k].mod) : Math.floor((num(sys.abilities?.[k]?.value, 10) - 10) / 2)]));
  const spellAbility = sys.attributes?.spellcasting || null;
  const r = resolveSaveDc(activity.save, { mods, prof, spellDc: num(sys.attributes?.spell?.dc) || null, spellAbility, isSpell });
  if (r.dc) return { dc: r.dc, from: `fórmula (${r.from})` };
  const bp = it?.flags?.babele?.originalPayload ?? {};
  const original = typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? "";
  const tx = saveFromText(original || (it?.flags?.babele ? "" : it?.system?.description?.value ?? ""));
  if (tx?.dc) return { dc: tx.dc, from: "texto original" };
  if (!ac) return { dc: null, from: "sin actor" };
  const m = isSpell && spellAbility ? mods[spellAbility] ?? 0 : Math.max(...Object.values(mods));
  return { dc: 8 + prof + m, from: "8 + comp. + característica" };
}

/* ======================= 2: recarga ======================= */

const rechargeEntry = (uses) => asArray(uses?.recovery).find((r) => r?.period === "recharge") ?? null;

/**
 * Recarga de una habilidad (compendio 2024: en los usos del objeto; también vale en los de la actividad).
 * @returns {{ on: "item"|"activity", min: number, spent: number }|null}  min = resultado mínimo del d6
 */
export function rechargeOf(itemUses, activityUses) {
  for (const [on, u] of [["activity", activityUses], ["item", itemUses]]) {
    const r = rechargeEntry(u);
    if (r) return { on, min: Math.min(6, Math.max(2, parseInt(r.formula, 10) || 6)), spent: num(u?.spent) };
  }
  return null;
}

/* ======================= 3: ¿se usa la habilidad este turno? ======================= */

/**
 * ¿Merece la pena gastar el turno en esta habilidad (salvación, área o daño automático)? Vale igual con un PJ que con varios.
 * Los conjuros con ESPACIO no pasan por aquí: conservan su regla (áreas contra 2 o más, valor frente al ataque).
 * @param {{ bonus?: boolean, limited?: boolean, asked?: boolean, value?: number, planValue?: number, statuses?: string[], sinceTurns?: number }} o
 *   limited: con recarga o usos contados; value: daño esperado ya multiplicado por los objetivos; sinceTurns: turnos desde
 *   la última vez que la usó (Infinity = nunca)
 */
export function worthUsing({ bonus = false, limited = false, asked = false, value = 0, planValue = 0, statuses = [], sinceTurns = Infinity } = {}) {
  if (bonus) return { use: true, why: "acción adicional" };
  if (asked) return { use: true, why: "la pide el plan" };
  if (limited) return { use: true, why: "recarga o usos contados" };
  if (asArray(statuses).length && sinceTurns > 2) return { use: true, why: "impone un estado" };
  if (num(value) > 0 && num(value) >= num(planValue)) return { use: true, why: "más daño que su ataque" };
  return { use: false, why: asArray(statuses).length ? "la usó hace poco" : "su ataque hace más daño" };
}

/**
 * Regla de un área: enemigos mínimos y si puede pillar aliados.
 * Conjuro con espacio: 2 enemigos salvo que lo pida el plan o no tenga otra cosa (decisión de la 1.1.0). Lo demás: 1.
 * Un área que solo impone estados nunca se dirige contra un aliado (backlog 1.1.4 #15: «ningún aliado»).
 * @returns {{ skip: string|null, minEnemies: number, avoidAllies: boolean }}
 */
export function areaRule({ tier = "astuto", isSpell = false, usesSlot = false, hasOther = true, asked = false, hasDamage = true } = {}) {
  if (tier === "instinto" && isSpell) return { skip: "criatura sin mente: no lanza conjuros de área", minEnemies: 0, avoidAllies: false };
  return { skip: null, minEnemies: usesSlot && hasOther && !asked ? 2 : 1, avoidAllies: !hasDamage };
}

/* ======================= 3b: dos fallos ======================= */

const PHASE2 = new Set(["petrified", "paralyzed", "unconscious", "stunned"]);

/**
 * Fases de una salvación «Primer fallo / Segundo fallo» que el compendio guarda en UNA actividad con los dos efectos (Aliento
 * petrificante de la Gorgona, Aliento paralizante del Dragón de plata). Sin separarlas, un solo fallo petrificaba.
 * @param {string[][]} statusesByEffect  estados de cada efecto de la actividad, en su orden
 * @param {string} text  descripción (original y traducida)
 * @returns {{ first: number[], second: number[] }|null}  índices de los efectos; null si no tiene dos fases
 */
export function failurePhases(statusesByEffect = [], text = "") {
  if (!/second failure|segundo fallo/i.test(String(text ?? ""))) return null;
  const first = [], second = [];
  asArray(statusesByEffect).forEach((st, i) => (asArray(st).some((x) => PHASE2.has(x)) ? second : first).push(i));
  return first.length && second.length ? { first, second } : null;
}

/* ======================= 4: descripción para el LLM ======================= */

const path = (o, p) => String(p).split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);

/**
 * Resuelve los enriquecedores `[[lookup @save.dc.value activity=…]]` de las descripciones de 2024 con los datos (antes se
 * borraban y el LLM recibía «CD , cada en un(a) pies»). Los que no se conocen se quitan.
 * @param {string} html
 * @param {{ activities?: object, name?: string, dcOf?: (a: object) => number|null }} o  activities: colección o array
 */
export function resolveLookups(html, { activities = [], name = "", dcOf = (a) => a?.save?.dc?.value ?? null } = {}) {
  const acts = asArray(typeof activities?.values === "function" && !Array.isArray(activities) ? activities.values() : activities);
  return String(html ?? "").replace(/\[\[lookup\s+@([\w.]+)([^\]]*)\]\](?:\{([^}]*)\})?/gi, (_, p, opts, label) => {
    if (p === "name") return name || label || "";
    const id = opts.match(/activity=([\w-]+)/)?.[1];
    const a = id ? acts.find((x) => (x?.id ?? x?._id) === id) : acts[0];
    const v = p === "save.dc.value" ? dcOf(a) : path(a, p);
    return v === null || v === undefined || typeof v === "object" ? label ?? "" : String(v);
  });
}

/**
 * Rotaciones de una respuesta del LLM con las criaturas fundidas en un solo objeto (`{"id":A,"rotacion":[…],"id":B,…}`):
 * JSON.parse solo conserva la última (16/12: 3 de los 4 basiliscos se quedaron sin plan). null si no hay más que las leídas.
 * @param {string} raw  texto de la respuesta
 * @param {number} parsed  criaturas que ya se han leído
 */
export function recoverMergedPlans(raw, parsed = 0) {
  const out = [];
  for (const m of String(raw ?? "").matchAll(/"id"\s*:\s*"([^"]+)"\s*,\s*"rotacion"\s*:\s*(\[[^\[\]]*\])/g)) {
    try { out.push({ id: m[1], rotacion: JSON.parse(m[2]) }); } catch (err) { /* ese trozo no se puede leer */ }
  }
  return new Set(out.map((x) => x.id)).size > parsed ? out : null;
}
