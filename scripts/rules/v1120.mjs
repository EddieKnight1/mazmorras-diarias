// v1.1.20 (claude/backlog-1.1.20.md): reglas puras. Lo que necesita Foundry está en combat/v1120.mjs.

const lc = (v) => String(v ?? "").trim().toLowerCase();
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : [...(v.contents ?? v)]);
const plain = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/* ======================= 3: destrabarse ======================= */

/**
 * Rasgo que permite Destrabarse como acción adicional (Acción astuta, Huida ágil y Defensa paciente de 2024), o null.
 * @param {Array<{ identifier?: string, name?: string, originalName?: string, rules?: string }>} feats
 * @returns {string|null} nombre del rasgo
 */
export function bonusDisengage(feats = []) {
  for (const f of asArray(feats)) {
    const id = lc(f.identifier), names = [f.name, f.originalName].map(lc);
    if (id === "cunning-action" || id === "nimble-escape" || names.some((n) => /^(?:cunning action|acci[oó]n astuta|nimble escape|huida [aá]gil)$/.test(n))) return f.name;
    if (String(f.rules ?? "") === "2024" && (id === "patient-defense" || names.some((n) => /^(?:patient defense|defensa paciente)$/.test(n)))) return f.name;
  }
  return null;
}
/** Pies que le quedan este turno. */
export const feetLeft = ({ speedFt = 0, moveFt = 0, dash = 0 } = {}) => Math.max(0, num(speedFt) * (1 + num(dash)) - num(moveFt));

/* ======================= 4: cuenta atrás del turno ======================= */

export const URGENT_MS = 30000;
/** Qué enseña la cuenta atrás con `leftMs` por delante. warnMs = 0: nunca. */
export function clockView({ leftMs = 0, warnMs = 60000, urgentMs = URGENT_MS } = {}) {
  const left = Math.max(0, Math.ceil(num(leftMs) / 1000));
  if (!(num(warnMs) > 0) || num(leftMs) > num(warnMs) || left <= 0) return { visible: false, urgent: false, left };
  return { visible: true, urgent: num(leftMs) <= Math.min(num(urgentMs), num(warnMs)), left };
}
/** El ajuste antiguo («a los N s de turno») pasado al nuevo («cuando queden N s»). */
export function warnLeftFrom({ turnSec = 180, oldWarnSec = 120 } = {}) {
  if (!(num(oldWarnSec) > 0)) return 0;
  return Math.max(5, num(turnSec) - num(oldWarnSec));
}

/* ======================= 5: recarga ======================= */

/** «Recharge 5–6», «Recarga 6» en el nombre o el texto de un rasgo → resultado mínimo del d6, o null. */
export function rechargeFromText(...texts) {
  for (const t of texts) {
    const m = plain(t).match(/\b(?:recharges?|recarga)\s*(?:on (?:a|an)\s*)?\(?([2-6])(?:\s*[-–—]\s*6)?\b(?!\s*(?:ft|feet|pies|d\d))/i);
    if (m) return Number(m[1]);
  }
  return null;
}

/* ======================= 6: conjuros con usos propios ======================= */

/**
 * Con qué se paga un conjuro que tiene usos propios (dotes, linajes, invocaciones). Sin usos, con un espacio si se puede.
 * @param {{ usesMax: number, usesSpent: number, cost?: number, level: number, canSlot: boolean, slots: Array<{ key: string, level: number, value: number }> }} o
 *   canSlot: la ficha permite pagarlo con un espacio
 * @returns {{ pay: "uses"|"slot"|null, key?: string, why?: string }}
 */
export function spellPayment({ usesMax = 0, usesSpent = 0, cost = 1, level = 1, canSlot = false, slots = [] } = {}) {
  const free = num(usesMax) - num(usesSpent) >= Math.max(1, num(cost));
  const slot = canSlot ? asArray(slots).filter((s) => num(s.value) > 0 && num(s.level) >= Math.max(1, num(level))).sort((a, b) => a.level - b.level)[0] ?? null : null;
  if (free) return { pay: "uses" };
  if (slot) return { pay: "slot", key: slot.key };
  return { pay: null, why: canSlot ? "no te quedan usos ni espacios de conjuro" : "no te quedan usos" };
}

/* ======================= 8: copias del módulo ======================= */

/**
 * ¿Es este actor del mundo la copia que usa el módulo de una criatura del compendio? Un PNJ de la campaña hecho a partir de la
 * misma ficha (Tavian Rusk, 22/12) no lo es.
 * @param {{ source: string|null, compendiumSource: string|null, inFolder: boolean, name: string }} a
 * @param {{ uuid: string, names: string[] }} entry  names: nombre traducido y original del compendio
 */
export function isModuleCopy(a, entry) {
  if (!entry?.uuid) return false;
  if (a.inFolder) return a.source === entry.uuid || a.compendiumSource === entry.uuid;
  return a.source === entry.uuid && asArray(entry.names).map(lc).filter(Boolean).includes(lc(a.name));
}

/* ======================= 9: ventaja que se pierde ======================= */

/**
 * Motivos que anulan una ventaja que el PJ tendría. Vacío si no pierde nada.
 * @param {{ advantage: boolean, disadvantage: boolean, ranged: string[], rangeFt?: number|null, distFt?: number|null }} o
 *   ranged: motivos de rangedDisadvantage (rules/v1117.mjs)
 * @returns {{ lost: boolean, why: string[], text: string }}
 */
export function lostAdvantage({ advantage = false, disadvantage = false, ranged = [], rangeFt = null, distFt = null, blind = null } = {}) {
  const why = [...asArray(ranged), ...(blind ? [blind] : [])];
  if (!advantage || !disadvantage || !why.length) return { lost: false, why: [], text: "" };
  const far = asArray(ranged).some((w) => /alcance largo/.test(w)) && num(rangeFt) > 0;
  const tip = far && why.length === 1 ? ` A ${num(rangeFt)} ft o menos dispararías con ventaja.` : "";
  return { lost: true, why, text: `${why.map((w) => w[0].toUpperCase() + w.slice(1)).join("; ")}: anula tu ventaja.${tip}` };
}

/* ======================= 10: cerrar una pregunta ======================= */

/** Botón que equivale a cerrar la ventana con la X (Nada, No, Cancelar), o null si hay que contestar (una salvación). */
export function closeAnswer(buttons = []) {
  const b = asArray(buttons);
  return (b.find((x) => /^(?:no|nada|none|cancel|cancelar|pasar|skip)$/i.test(String(x.id ?? ""))) ?? b.find((x) => /^(?:no|nada|cancelar|pasar|no,? .*)$/i.test(plain(x.label))))?.id ?? null;
}

/* ======================= 11: registro ======================= */

/** Rechaza si la promesa no termina en `ms`. */
export function withTimeout(promise, ms, what = "sin respuesta") {
  let timer;
  return Promise.race([Promise.resolve(promise).finally(() => clearTimeout(timer)), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} (${Math.round(ms / 1000)} s)`)), ms); })]);
}
/** Cuánto ha estado caído el ejecutor. alive: { t, clean } guardado en el navegador. null si no hay dato o fue inmediato. */
export function executorGap(alive, now, minMs = 60000) {
  const t = num(alive?.t);
  if (!t || now - t < minMs) return null;
  return { sec: Math.round((now - t) / 1000), clean: !!alive.clean };
}

/* ======================= Chat de las mazmorras ======================= */

/**
 * Mensajes de chat de las mazmorras que ya se pueden borrar: los del módulo y las tiradas marcadas. Lo que escribe la gente, nunca.
 * @param {Array<{ id: string, timestamp: number, notice: boolean, dungeon: boolean }>} msgs
 */
export function oldDungeonMessages(msgs, { now, days = 7 } = {}) {
  if (!(num(days) > 0)) return [];
  const limit = now - num(days) * 86400000;
  return asArray(msgs).filter((m) => (m.notice || m.dungeon) && num(m.timestamp) > 0 && num(m.timestamp) < limit).map((m) => m.id);
}

/* ======================= 12: dificultad de la sala ======================= */

/**
 * Dificultad que sale al sumar la del mapa y la de la sala.
 * @param {{ regions: number[], offset: number, labels: string[], stepOf: (code: number) => number }} o  regions: dificultad 0–3 de cada región
 * @returns {{ min: string, max: string, warn: boolean, text: string }|null}
 */
export function roomDifficulty({ regions = [], offset = 0, labels = [], stepOf = (c) => c + 1 } = {}) {
  const steps = asArray(regions).map((d) => stepOf(num(d) + num(offset)));
  if (!steps.length) return null;
  const lo = Math.min(...steps), hi = Math.max(...steps);
  const text = lo === hi ? labels[lo] : `de ${labels[lo]} a ${labels[hi]}`;
  return { min: labels[lo], max: labels[hi], warn: hi >= 5, text };
}

/* ======================= Restos de la 1.1.19 ======================= */

/** Evasión de un PJ (pícaro y monje de nivel 7): por los datos de sus rasgos. */
export const hasEvasion = (feats = []) => asArray(feats).some((f) => /^(?:evasion|evasión)$/.test(lc(f.identifier)) || [f.name, f.originalName].some((n) => /^(?:evasion|evasión)$/.test(lc(n))));

/** Quién borra un efecto, por las opciones del borrado. */
export function effectRemover(options = {}, { mod = "", byExecutor = false } = {}) {
  const o = options ?? {}, m = o[mod];
  if (m && typeof m === "object") return `módulo (${Object.entries(m).filter(([k]) => k !== "why").map(([k, v]) => `${k}: ${typeof v === "object" ? "sí" : v}`).join(", ") || "sin detalle"})`;
  if (Object.keys(o).some((k) => /midi/i.test(k))) return "Midi-QOL";
  if (Object.keys(o).some((k) => /^dae$/i.test(k))) return "DAE";
  if (Object.keys(o).some((k) => /expir/i.test(k))) return "Foundry: caducado";
  return byExecutor ? "dnd5e o Foundry, en GM-Auto" : "un jugador o un GM, a mano o con dnd5e";
}
