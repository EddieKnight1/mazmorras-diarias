// v1.1.17 (claude/backlog-1.1.17.md): reglas puras. Sin Foundry: entran datos, salen decisiones. Distancias en pies, duraciones en segundos.

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const plain = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&[a-z]+;|&#\d+;/gi, " ").replace(/\s+/g, " ").trim();
const names = (i) => `${i?.identifier ?? ""} ${i?.name ?? ""} ${i?.originalName ?? ""}`;

/* ======================= 6: reloj del mundo ======================= */

/**
 * Un combate de la mazmorra no mueve el reloj del mundo, que es común a todas: las rondas de una gastaban los conjuros de otra
 * (log del 16/12, 22:43:59: Bless). La duración la lleva el reloj de cada instancia (combat/v118.mjs). Modifica `options`.
 * @param {object} options  opciones de la actualización del combate (`worldTime.delta`; `advanceTime` en versiones anteriores)
 * @returns {boolean} true si avanzaba
 */
export function freezeWorldTime(options) {
  if (!options || typeof options !== "object") return false;
  let moved = false;
  if (options.worldTime && typeof options.worldTime === "object" && num(options.worldTime.delta)) { options.worldTime.delta = 0; moved = true; }
  if (num(options.advanceTime)) { options.advanceTime = 0; moved = true; }
  return moved;
}

/**
 * ¿Se impide que Foundry caduque un efecto de la mazmorra? Solo si el reloj del mundo acaba de moverse y, por el reloj de su
 * instancia, aún le queda tiempo.
 * @param {{ durationSeconds?: number|null, elapsed?: number|null, sinceWorldTimeMs?: number|null, orphan?: boolean }} o
 *   orphan: dependía de una concentración que ya no está viva
 */
export function keepFromWorldClock({ durationSeconds = null, elapsed = null, sinceWorldTimeMs = null, orphan = false } = {}) {
  if (orphan || !(num(durationSeconds) > 0) || elapsed === null || sinceWorldTimeMs === null) return false;
  return sinceWorldTimeMs <= 5000 && num(elapsed) < num(durationSeconds);
}

/* ======================= 4 y 11: de qué conjuro sale una región o un efecto ======================= */

/** Actor y objeto de un uuid («Actor.a.Item.b…»), o null. */
export function itemRef(uuid) {
  const m = /Actor\.([^.]+)\.Item\.([^.]+)/.exec(String(uuid ?? ""));
  return m ? { actorId: m[1], itemId: m[2] } : null;
}
/** Objeto del que sale una región de conjuro: el primer uuid de objeto de sus flags (dnd5e guarda ahí el origen). */
export function regionSource(flags) {
  const walk = (o, depth) => {
    if (!o || depth > 4) return null;
    for (const v of Object.values(o)) {
      const r = typeof v === "string" ? itemRef(v) : v && typeof v === "object" ? walk(v, depth + 1) : null;
      if (r) return r;
    }
    return null;
  };
  return walk(flags, 0);
}
/** Id de la región que ha creado un efecto («Scene.x.Region.y.RegionBehavior.z»), o null. */
export const regionOfEffect = (origin) => /\.Region\.([^.]+)\.RegionBehavior\./.exec(String(origin ?? ""))?.[1] ?? null;

/**
 * ¿Este efecto termina con la concentración que acaba? Por el vínculo que le puso el módulo o, si no lo tiene, porque lo aplicó
 * el módulo desde el mismo objeto.
 * @param {{ concentrating?: boolean, concOf?: string|null, applied?: boolean, origin?: string|null }} e
 * @param {{ uuid: string, actorUuid: string, itemUuid: string|null }} conc
 */
export function endsWithConcentration(e, conc) {
  if (e.concentrating) return false;
  if (e.concOf) return e.concOf === conc.uuid || e.concOf === conc.actorUuid;
  return !!e.applied && !!conc.itemUuid && (e.origin === conc.itemUuid || String(e.origin ?? "").startsWith(`${conc.itemUuid}.`));
}

/* ======================= 9 y 18: rasgos que duran «este turno» ======================= */

const TURN_END = /until the end of (?:the current|this) turn|hasta el (?:final|fin) (?:del turno (?:actual|en curso)|de este turno|de tu turno actual)/i;
const SELF_ADV = /advantage on your next attack roll(?! against)|ventaja en (?:tu|la) (?:pr[oó]xima|siguiente) tirada de ataque(?! contra)/i;
const NOT_MOVED = /only if you haven.{0,2}t moved|solo si no te has movido/i;
const STEADY = /steady-aim|steady aim|punter[ií]a firme/i;
/**
 * Puntería firme (Steady Aim, 2024) y los rasgos con el mismo texto.
 * @param {{ identifier?: string, name?: string, originalName?: string, text?: string }} item
 * @returns {{ untilTurnEnd: boolean, selfAdvantage: boolean, notMoved: boolean }}
 */
export function turnFeature(item = {}) {
  const t = plain(item.text), steady = STEADY.test(names(item));
  return { untilTurnEnd: steady || TURN_END.test(t), selfAdvantage: steady || (TURN_END.test(t) && SELF_ADV.test(t)), notMoved: steady || NOT_MOVED.test(t) };
}

/* ======================= 10: Assassinate e iniciativa ======================= */

const ASSASSINATE = /\bassassinate\b|\basesinar\b|\basesinato\b/i;
export const isAssassinate = (item) => ASSASSINATE.test(names(item));

/** Ventaja de Assassinate (2024): primera ronda, contra quien aún no ha tenido turno. */
export const assassinAdvantage = ({ has = false, round = 0, targetActed = true } = {}) => !!has && num(round) === 1 && !targetActed;
/** Daño extra de Assassinate en el Ataque furtivo: el nivel de pícaro, solo en la primera ronda. */
export const assassinDamage = ({ has = false, round = 0, rogueLevel = 0 } = {}) => (has && num(round) === 1 ? Math.max(0, num(rogueLevel)) : 0);

/** ¿La fórmula de iniciativa de la ficha trae ventaja (y no también desventaja)? */
export function formulaAdvantage(formula) {
  const m = /\d*d20([a-z\d<>=]*)/i.exec(String(formula ?? ""))?.[1] ?? "";
  return /adv|kh/i.test(m) && !/dis|kl/i.test(m);
}

/**
 * Iniciativa de la mazmorra: ventaja si está Escondido o por un rasgo (decisión del 17/12); desventaja solo para un hostil
 * sorprendido (decisión del 17/12; nunca para un PJ). Las dos se anulan.
 * @param {{ hidden?: boolean, trait?: boolean, surprised?: boolean, opener?: boolean }} o  opener: atacó antes de tirarla (v1.1.18)
 * @returns {{ mode: "ventaja"|"desventaja"|"normal", why: string }}
 */
export function initiativeMode({ hidden = false, trait = false, surprised = false, opener = false } = {}) {
  const adv = hidden || trait || opener, why = [opener && "ataca primero", hidden && "escondido (Sigilo)", trait && "rasgo", surprised && "sorprendido"].filter(Boolean).join(", ");
  if (adv && surprised) return { mode: "normal", why: `${why}: se anulan` };
  return { mode: adv ? "ventaja" : surprised ? "desventaja" : "normal", why: why || "regla de la mazmorra" };
}
/** Cambia el d20 de la fórmula por el del modo. Conserva los demás modificadores del dado (mínimo 10, repetir unos…). */
export function initiativeFormula(formula, mode) {
  const s = String(formula || "1d20"), [n, keep] = mode === "ventaja" ? ["2", "kh"] : mode === "desventaja" ? ["2", "kl"] : ["1", ""];
  let done = false;
  const out = s.replace(/\d*d20((?:adv|dis|k[hl]\d*|d[hl]\d*|min\d+|max\d+|r[<>=]*\d+(?:=\d+)?)*)/i, (m, mods) => { done = true; return `${n}d20${mods.replace(/adv|dis|k[hl]\d*|d[hl]\d*/gi, "")}${keep}`; });
  return done ? out : `${n}d20${keep} + ${s}`;
}

/* ======================= 19: a quién va el Ataque furtivo ======================= */

/**
 * Objetivo de un daño que acompaña a un ataque acertado: el marcado si le vale; si no, el último al que le vale.
 * @param {Array<{ id: string, at: number, ok: boolean }>} hits  ataques de este turno; `ok`: cumple los requisitos
 * @param {string[]} marked
 * @returns {string|null}
 */
export function riderTarget(hits = [], marked = []) {
  const ok = hits.filter((h) => h.ok).sort((a, b) => b.at - a.at);
  return (ok.find((h) => marked.includes(h.id)) ?? ok[0])?.id ?? null;
}

/* ======================= 7: empujes de los conjuros ======================= */

/** Pies que empuja un conjuro al fallar la salvación, según su texto (Ola atronadora: 10). 0 si no empuja. */
export function pushFeet(text) {
  const t = plain(text);
  const m = /\bpushed (?:up to )?(\d+) (?:feet|ft)/i.exec(t) ?? /\bempujad[oa]s? (?:hasta )?(?:a )?(\d+) (?:pies|ft)/i.exec(t);
  if (m) return num(m[1]);
  const k = /\bempujad[oa]s? (?:hasta )?(?:a )?(\d+(?:[.,]\d+)?) ?m(?:etros)?\b/i.exec(t);
  return k ? Math.round(num(k[1].replace(",", ".")) / 1.5) * 5 : 0;
}

/* ======================= 15: ataques a distancia ======================= */

/**
 * Desventaja de un ataque a distancia de un PJ (2024): un enemigo a 5 ft que le ve y no está incapacitado, o el alcance largo.
 * @param {{ ranged: boolean, near?: string[], distFt?: number|null, rangeFt?: number|null, longFt?: number|null, spell?: boolean, crossbow?: boolean, firearm?: boolean, feats?: string }} o
 *   near: nombres de esos enemigos; feats: identificadores y nombres de las dotes
 * @returns {string[]} motivos
 */
export function rangedDisadvantage({ ranged = false, near = [], distFt = null, rangeFt = null, longFt = null, spell = false, crossbow = false, firearm = false, feats = "" } = {}) {
  if (!ranged) return [];
  const has = (re) => re.test(feats), out = [];
  const sharp = !spell && has(/sharpshooter|tirador (?:de primera|experto)|francotirador/i);
  const free = sharp || (spell && has(/spell[- ]sniper|francotirador (?:arcano|de conjuros)/i)) || (crossbow && has(/crossbow[- ]expert|experto en ballestas/i)) || (firearm && has(/\bgunner\b|pistolero/i));
  if (near.length && !free) out.push(`a distancia con ${near.join(", ")} a 5 ft`);
  if (!spell && !sharp && num(rangeFt) > 0 && num(longFt) > num(rangeFt) && distFt !== null && num(distFt) > num(rangeFt) + 0.01) out.push(`alcance largo (${Math.round(num(distFt))} ft, normal ${num(rangeFt)})`);
  return out;
}

/* ======================= 13: Preservar vida ======================= */

const PRESERVE = /preserve-life|preserve life|preservar (?:la )?vida/i;
export const isPreserveLife = (item) => PRESERVE.test(names(item));

/**
 * Ficha de una criatura para repartir Preservar vida (2024): solo ensangrentadas, y hasta la mitad de su máximo.
 * @param {{ hp: number, max: number, dead?: boolean }} c
 * @returns {{ hp: number, max: number, missing: number, cap: number }}  missing: lo que le falta para su máximo; cap: lo que puede recibir
 */
export function preserveRow({ hp = 0, max = 0, dead = false } = {}) {
  const h = Math.max(0, num(hp)), m = Math.max(0, num(max)), half = Math.floor(m / 2);
  return { hp: h, max: m, missing: Math.max(0, m - h), cap: dead ? 0 : Math.max(0, half - h) };
}
/**
 * Un cambio en el reparto: botones −, + y Máx. No pasa de la reserva ni del tope de cada uno.
 * @param {{ pool: number, rows: Array<{ id: string, cap: number }>, given: Record<string, number>, id: string, op: "minus"|"plus"|"max" }} o
 * @returns {Record<string, number>} el reparto nuevo
 */
export function preserveStep({ pool, rows, given, id, op }) {
  const cur = num(given[id]), cap = num(rows.find((r) => r.id === id)?.cap);
  const left = Math.max(0, num(pool) - Object.values(given).reduce((s, n) => s + num(n), 0));
  const next = op === "minus" ? Math.max(0, cur - 1) : op === "plus" ? cur + Math.min(1, left) : cur + left;
  return { ...given, [id]: Math.min(cap, next) };
}
/** Lo que acepta el ejecutor: enteros, dentro del tope de cada uno y de la reserva. */
export function preserveApply({ pool, rows, given }) {
  let left = Math.max(0, num(pool));
  const out = [];
  for (const r of rows) {
    const n = Math.min(left, num(r.cap), Math.max(0, Math.floor(num(given?.[r.id]))));
    if (n > 0) { out.push({ id: r.id, heal: n }); left -= n; }
  }
  return out;
}

/* ======================= 1: ventana de uso ======================= */

/**
 * ¿Hay que elegir nivel o cantidad en la ventana de uso? (decisión del 17/12: solo con más de un nivel disponible)
 * @param {{ spell?: boolean, consumesSlot?: boolean, level?: number, slots?: Array<{ key: string, level: number, value: number }>, scalingAllowed?: boolean|null, slot?: string|null }} o
 *   slots: espacios del actor; scalingAllowed: la actividad deja gastar más (cargas), null si no se sabe; slot: el que gastaría
 */
export function hasScalingChoice({ spell = false, consumesSlot = false, level = 1, slots = [], scalingAllowed = null, slot = null } = {}) {
  if (scalingAllowed) return true;
  if (!spell) return scalingAllowed === null;
  if (!consumesSlot) return false;
  const free = slots.filter((s) => num(s.value) > 0 && num(s.level) >= num(level, 1));
  // Con uno solo no se pregunta, salvo que dnd5e vaya a gastar otro (el de su nivel, ya vacío).
  return free.length > 1 || (free.length === 1 && !!slot && free[0].key !== slot);
}

/* ======================= 5: turno de un jugador desconectado ======================= */

/**
 * @param {{ now: number, deadline: number, offlineAt: number|null, offlineMs: number }} o
 * @returns {{ pass: boolean, why: "plazo"|"desconectado"|null, nextAt: number }}  nextAt: cuándo volver a mirar
 */
export function pcTurnVerdict({ now, deadline, offlineAt = null, offlineMs = 0 }) {
  const off = offlineAt !== null && offlineMs > 0 ? offlineAt + offlineMs : Infinity;
  if (now >= off) return { pass: true, why: "desconectado", nextAt: now };
  if (now >= deadline) return { pass: true, why: "plazo", nextAt: now };
  return { pass: false, why: null, nextAt: Math.min(off, deadline) };
}

/* ======================= 21: no apartarse para disparar ======================= */

/**
 * Plan de ataques de un hostil pegado a un PJ: lo que iba a tirar a distancia pasa a cuerpo a cuerpo (decisión del 13/10).
 * @param {Array<{ mode: string, meleeSwap?: object }>} plan
 * @param {{ adjacent: boolean, provokes: boolean }} o  provokes: alejarse daría un ataque de oportunidad
 * @returns {{ plan: Array<object>, swapped: boolean }}
 */
export function meleeWhenAdjacent(plan, { adjacent = false, provokes = true } = {}) {
  if (!adjacent || !provokes || !plan.some((a) => a.mode === "ranged" && a.meleeSwap)) return { plan, swapped: false };
  return { plan: plan.map((a) => (a.mode === "ranged" && a.meleeSwap ? a.meleeSwap : a)), swapped: true };
}
