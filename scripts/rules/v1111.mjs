// Reglas puras de la v1.1.11 (sin Foundry): se prueban en Node (tests/v1111.test.mjs).
// Cada función dice su punto del backlog 1.1.11 (claude/backlog-1.1.11.md) y el origen de la regla.

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : [v]);

/* ======================= 3: registro ======================= */

/**
 * Clave de un evento para quitar duplicados al juntar fuentes (archivos, ajuste del mundo, memoria). Dos eventos con el
 * mismo instante y tipo y el mismo contenido son el mismo (el resumen del ajuste repite eventos de los archivos).
 * @param {object} e
 * @returns {string}
 */
export function logEventKey(e) {
  if (!e || typeof e !== "object") return "";
  const { _f, ...rest } = e;
  let body = "";
  try { body = JSON.stringify(rest); } catch (err) { body = String(rest.type); }
  return `${num(e.t)}|${e.type ?? ""}|${body.length}|${body.slice(0, 160)}`;
}

/**
 * Junta varias listas de eventos sin duplicados y en orden de tiempo (backlog 1.1.11 #3: la descarga del 13/12 solo traía
 * el ajuste del mundo; la del 12/12, solo los archivos). Los eventos sin `t` van al final en su orden.
 * @param {...object[]} lists
 * @returns {{ events: object[], counts: number[], duplicates: number }}
 */
export function mergeLogEvents(...lists) {
  const seen = new Set();
  const out = [];
  const counts = [];
  let duplicates = 0;
  for (const list of lists) {
    let n = 0;
    for (const e of asArray(list)) {
      if (!e || typeof e !== "object") continue;
      const k = logEventKey(e);
      if (seen.has(k)) { duplicates++; continue; }
      seen.add(k);
      out.push(e);
      n++;
    }
    counts.push(n);
  }
  out.sort((a, b) => num(a.t, Infinity) - num(b.t, Infinity));
  return { events: out, counts, duplicates };
}

/**
 * Huecos del registro: tramos de más de `maxGapMs` sin `diag-health` (el ejecutor lo anota cada 15 min) en los que el
 * ejecutor seguía en marcha (no hubo un arranque nuevo justo después). Un hueco seguido de `executor-start` es un cierre de
 * GM-Auto, no una pérdida: se marca `restart`.
 * @param {object[]} events   ordenados por `t`
 * @param {{ maxGapMs?: number }} [o]
 * @returns {{ from: string, to: string, minutes: number, restart: boolean }[]}
 */
export function logGaps(events = [], { maxGapMs = 20 * 60000 } = {}) {
  const out = [];
  let last = null;
  let startSince = false;
  for (const e of asArray(events)) {
    if (e?.type === "executor-start") startSince = true;
    if (e?.type !== "diag-health") continue;
    if (last && num(e.t) - num(last.t) > maxGapMs) {
      out.push({ from: last.iso ?? new Date(num(last.t)).toISOString(), to: e.iso ?? new Date(num(e.t)).toISOString(),
        minutes: Math.round((num(e.t) - num(last.t)) / 60000), restart: startSince });
    }
    last = e;
    startSince = false;
  }
  return out;
}

/**
 * Días (UTC, `AAAA-MM-DD`) que cubre un intervalo, para leer sus carpetas del registro.
 * @param {{ fromMs: number, toMs: number }} o
 * @returns {string[]}
 */
export function logDaysBetween({ fromMs, toMs }) {
  const out = [];
  const p = (n) => String(n).padStart(2, "0");
  const start = new Date(num(fromMs));
  let d = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const end = num(toMs);
  while (d <= end && out.length < 62) {
    const x = new Date(d);
    out.push(`${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}`);
    d += 86400000;
  }
  return out;
}

/**
 * Motivo legible de una subida fallida, con lo que se sepa (estado HTTP y mensaje del servidor). Log del 13/12 17:00:
 * «subida rechazada (tras 4 intentos)» sin más datos.
 * @param {{ result?: any, error?: any, http?: { status?: number, message?: string }|null, bytes?: number, path?: string, online?: boolean|null }} o
 */
export function uploadFailure({ result, error = null, http = null, bytes = null, path = null, online = null } = {}) {
  const parts = [];
  if (error) parts.push(String(error?.message ?? error).slice(0, 160));
  else if (result === false) parts.push("subida rechazada");
  else if (result?.status === "error") parts.push(String(result.message ?? "error del servidor").slice(0, 160));
  if (http?.status) parts.push(`HTTP ${http.status}${http.message ? `: ${String(http.message).slice(0, 120)}` : ""}`);
  if (online === false) parts.push("navegador sin conexión");
  return { why: parts.join(" · ") || "desconocido", status: http?.status ?? null, bytes, path };
}

/**
 * ¿Cabe un lote en un envío al cerrar la pestaña? (`fetch` con `keepalive` admite unos 64 KB en total).
 * @param {number} bytes
 */
export function fitsKeepalive(bytes, limit = 60000) {
  return num(bytes) > 0 && num(bytes) <= limit;
}

/* ======================= 5: Esquivar ======================= */

const NO_DODGE = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified"];
const SPEED_ZERO = ["grappled", "restrained"];

/**
 * ¿Da desventaja el estado Esquivando (`dodging`) al ataque? Regla 2024 (acción Esquivar, y *Patient Defense*): hasta el
 * inicio de tu siguiente turno, los ataques contra ti tienen desventaja si ves al atacante; se pierde si estás
 * incapacitado o tu velocidad es 0. Log del 13/12 17:32:45: el Familiar vampírico atacó a Aren (Esquivando) sin
 * desventaja.
 * @param {{ statuses?: Iterable<string>, speedFt?: number|null, seesAttacker?: boolean }} o
 * @returns {{ applies: boolean, why: string|null }}
 */
export function dodgeDisadvantage({ statuses = [], speedFt = null, seesAttacker = true } = {}) {
  const st = new Set([...asArray(statuses)].map(lc));
  if (!st.has("dodging")) return { applies: false, why: null };
  if (NO_DODGE.some((s) => st.has(s))) return { applies: false, why: "esquivando pero incapacitado" };
  if (SPEED_ZERO.some((s) => st.has(s)) || (speedFt !== null && num(speedFt) <= 0)) return { applies: false, why: "esquivando pero con velocidad 0" };
  if (!seesAttacker) return { applies: false, why: "esquivando pero no ve al atacante" };
  return { applies: true, why: "esquivando" };
}

/** Ventaja en salvaciones de Destreza por Esquivar (mismas condiciones salvo ver al atacante). */
export function dodgeDexSaveAdvantage({ statuses = [], speedFt = null } = {}) {
  return dodgeDisadvantage({ statuses, speedFt, seesAttacker: true }).applies;
}

/* ======================= 4: reacciones de los jugadores ======================= */

/**
 * Reacciones que gestiona el módulo (decisión del usuario 13/12: Cutting Words y Silvery Barbs siempre que se puedan usar;
 * y Shield, Hellish Rebuke, Absorb Elements y Uncanny Dodge). Se identifican por `system.identifier`; el nombre (también el
 * original en inglés de Babele) es el adaptador acotado para fichas importadas sin identificador.
 *   trigger: "hit" (tras la tirada de ataque que acierta, antes del daño: puede convertirlo en fallo), "damage-roll" (con el
 *            daño ya tirado y antes de aplicarlo), "damaged" (después de recibir el daño)
 *   who: "self" (solo el objetivo) | "any" (cualquier PJ a `rangeFt` que vea al atacante, también el objetivo)
 *   cost: "slot" (espacio de nivel ≥ `level`, o usos del objeto si los tiene) | "bardic" (uso de Bardic Inspiration) | "none"
 */
export const REACTIONS = [
  { id: "cutting-words", identifiers: ["cutting-words"], names: ["cutting words", "palabras cortantes", "palabras hirientes", "palabras mordaces"], type: "feat", trigger: "hit", who: "any", rangeFt: 60, cost: "bardic" },
  { id: "silvery-barbs", identifiers: ["silvery-barbs"], names: ["silvery barbs", "púas plateadas", "pullas plateadas", "lengua de plata"], type: "spell", level: 1, trigger: "hit", who: "any", rangeFt: 60, cost: "slot" },
  { id: "shield", identifiers: ["shield"], names: ["shield", "escudo"], type: "spell", level: 1, trigger: "hit", who: "self", cost: "slot" },
  { id: "uncanny-dodge", identifiers: ["uncanny-dodge"], names: ["uncanny dodge", "esquiva asombrosa", "esquiva prodigiosa", "esquiva sobrenatural"], type: "feat", trigger: "damage-roll", who: "self", cost: "none" },
  { id: "absorb-elements", identifiers: ["absorb-elements"], names: ["absorb elements", "absorber elementos"], type: "spell", level: 1, trigger: "damage-roll", elemental: true, who: "self", cost: "slot" },
  { id: "hellish-rebuke", identifiers: ["hellish-rebuke"], names: ["hellish rebuke", "reprensión infernal", "represión infernal", "reprimenda infernal"], type: "spell", level: 1, trigger: "damaged", who: "self", rangeFt: 60, cost: "slot" }
];

export const ELEMENTAL = ["acid", "cold", "fire", "lightning", "thunder"];

/**
 * Reacción del módulo a la que corresponde un objeto (o null).
 * @param {{ type?: string, identifier?: string, name?: string, originalName?: string }} item
 */
export function reactionOf({ type = "", identifier = "", name = "", originalName = "" } = {}) {
  const id = lc(identifier);
  for (const r of REACTIONS) {
    if (type && r.type !== type && !(r.type === "feat" && type === "feat")) continue;
    if (id && r.identifiers.includes(id)) return r;
  }
  const names = [lc(name).trim(), lc(originalName).trim()].filter(Boolean);
  for (const r of REACTIONS) {
    if (type && r.type !== type) continue;
    if (names.some((n) => r.names.includes(n))) return r;
  }
  return null;
}

/**
 * Espacio de conjuro que se gasta para un conjuro de nivel `level`: el más bajo disponible (o el de pacto).
 * @param {Record<string, { value?: number, max?: number, level?: number }>} spells   `actor.system.spells`
 * @param {number} level
 * @returns {{ key: string, level: number }|null}
 */
export function slotFor(spells = {}, level = 1) {
  const opts = [];
  for (let n = Math.max(1, num(level)); n <= 9; n++) {
    const s = spells?.[`spell${n}`];
    if (s && num(s.value) > 0) opts.push({ key: `spell${n}`, level: n });
  }
  const p = spells?.pact;
  if (p && num(p.value) > 0 && num(p.level) >= num(level)) opts.push({ key: "pact", level: num(p.level) });
  opts.sort((a, b) => a.level - b.level || (a.key === "pact" ? 1 : -1));
  return opts[0] ?? null;
}

/**
 * ¿Se puede ofrecer esta reacción a este PJ ahora? (todo lo que no es el recurso concreto).
 * @param {{ rule: object, isTarget: boolean, reactionFree: boolean, incapacitated: boolean, distFt?: number|null,
 *           seesAttacker?: boolean, trigger: "hit"|"damage-roll"|"damaged", damageTypes?: string[], damage?: number, resourceOk: boolean }} o
 * @returns {{ offer: boolean, why: string|null }}
 */
export function reactionAvailable({ rule, isTarget = false, reactionFree = true, incapacitated = false, distFt = null, seesAttacker = true, trigger, damageTypes = [], damage = 0, resourceOk = true } = {}) {
  if (!rule) return { offer: false, why: "sin regla" };
  if (!reactionFree) return { offer: false, why: "reacción ya gastada" };
  if (incapacitated) return { offer: false, why: "incapacitado" };
  if (rule.who === "self" && !isTarget) return { offer: false, why: "solo para el objetivo" };
  if (rule.who === "any" && !isTarget && distFt !== null && num(distFt) > num(rule.rangeFt, 60)) return { offer: false, why: `a más de ${rule.rangeFt} ft` };
  if ((rule.who === "any" || rule.id === "hellish-rebuke" || rule.id === "uncanny-dodge") && !seesAttacker) return { offer: false, why: "no ve al atacante" };
  if (rule.id === "hellish-rebuke" && distFt !== null && num(distFt) > num(rule.rangeFt, 60)) return { offer: false, why: "atacante a más de 60 ft" };
  if (rule.trigger !== trigger) return { offer: false, why: "no es el momento" };
  if (trigger !== "hit" && num(damage) <= 0) return { offer: false, why: "sin daño" };
  if (rule.elemental && !asArray(damageTypes).some((t) => ELEMENTAL.includes(lc(t)))) return { offer: false, why: "el daño no es de ácido, frío, fuego, rayo ni trueno" };
  if (!resourceOk) return { offer: false, why: rule.cost === "bardic" ? "sin usos de Bardic Inspiration" : rule.cost === "slot" ? "sin espacios de conjuro" : "sin recurso" };
  return { offer: true, why: null };
}

/**
 * ¿Sigue impactando un ataque? (sin cambiar el crítico natural: un 20 impacta siempre).
 * @param {{ total: number, ac: number, natural?: number|null }} o
 */
export function stillHits({ total, ac, natural = null }) {
  if (num(natural) === 20) return true;
  if (num(natural) === 1 && natural !== null) return false;
  return num(total) >= num(ac);
}

/**
 * Silvery Barbs: la criatura repite el d20 y se queda con el menor. Devuelve el nuevo total y el d20 que cuenta.
 * @param {{ total: number, d20: number, reroll: number }} o
 */
export function silveryBarbs({ total, d20, reroll }) {
  const used = Math.min(num(d20), num(reroll));
  return { d20: used, total: num(total) - num(d20) + used, changed: used !== num(d20) };
}

/**
 * Daño tras las reacciones de daño, por partes [{ type, value }].
 * @param {{ type: string|null, value: number }[]} parts
 * @param {{ halveAll?: boolean, resistTypes?: string[], subtract?: number }} o
 *   halveAll: Uncanny Dodge (mitad de todo); resistTypes: Absorb Elements; subtract: Cutting Words sobre el daño
 * @returns {{ parts: { type: string|null, value: number }[], before: number, after: number }}
 */
export function reactionDamage(parts = [], { halveAll = false, resistTypes = [], subtract = 0 } = {}) {
  const res = asArray(resistTypes).map(lc);
  const before = asArray(parts).reduce((s, p) => s + Math.max(0, num(p.value)), 0);
  let out = asArray(parts).map((p) => {
    let v = Math.max(0, num(p.value));
    if (res.includes(lc(p.type))) v = Math.floor(v / 2);
    if (halveAll) v = Math.floor(v / 2);
    return { type: p.type ?? null, value: v };
  });
  let left = Math.max(0, num(subtract));
  out = out.map((p) => { const take = Math.min(left, p.value); left -= take; return { ...p, value: p.value - take }; });
  return { parts: out, before, after: out.reduce((s, p) => s + p.value, 0) };
}

/** Daño de Hellish Rebuke según el espacio (2d10 a nivel 1, +1d10 por nivel). */
export function hellishRebukeFormula(slotLevel = 1) {
  return `${Math.max(1, num(slotLevel, 1)) + 1}d10`;
}

/* ======================= 6: daño sin tipo ======================= */

/** Tipo de daño de las armas base de dnd5e (identificador de `system.type.baseItem`). */
export const BASE_WEAPON_DAMAGE = {
  club: "bludgeoning", dagger: "piercing", greatclub: "bludgeoning", handaxe: "slashing", javelin: "piercing", lighthammer: "bludgeoning",
  mace: "bludgeoning", quarterstaff: "bludgeoning", sickle: "slashing", spear: "piercing", lightcrossbow: "piercing", dart: "piercing",
  shortbow: "piercing", sling: "bludgeoning", battleaxe: "slashing", flail: "bludgeoning", glaive: "slashing", greataxe: "slashing",
  greatsword: "slashing", halberd: "slashing", lance: "piercing", longsword: "slashing", maul: "bludgeoning", morningstar: "piercing",
  pike: "piercing", rapier: "piercing", scimitar: "slashing", shortsword: "piercing", trident: "piercing", warpick: "piercing",
  warhammer: "bludgeoning", whip: "slashing", blowgun: "piercing", handcrossbow: "piercing", heavycrossbow: "piercing", longbow: "piercing",
  musket: "piercing", pistol: "piercing"
};

/**
 * Tipos de daño de un ataque con arma, rellenando las partes sin tipo (log del 13/12: la *Daga umbría* del Familiar vampírico
 * hacía «1d4 + 3» sin tipo y *Deflect Attacks* no se ofrecía). Orden: el arma base; si no hay, los nombres comunes del
 * objeto («daga», «dagger»…); si el ataque es de arma y sigue sin tipo, «contundente, perforante o cortante» (`physical`).
 * @param {{ types: string[], untypedParts?: number, baseItem?: string|null, name?: string, weaponAttack?: boolean }} o
 * @returns {{ types: string[], filled: string|null }}
 */
export function fillUntypedDamage({ types = [], untypedParts = 0, baseItem = null, name = "", weaponAttack = false } = {}) {
  const t = [...new Set(asArray(types).filter(Boolean).map(lc))];
  if (!num(untypedParts) && t.length) return { types: t, filled: null };
  let fill = BASE_WEAPON_DAMAGE[lc(baseItem)] ?? null;
  if (!fill) {
    const n = lc(name);
    if (/dag|dagger|daga|espad[ií]n|stoque|estoque|rapier|lanza|spear|flecha|arrow|virote|bolt|mordisco|bite|cuerno|horn|aguij|sting/.test(n)) fill = "piercing";
    else if (/espada|sword|hacha|axe|garra|claw|cimitarra|scimitar|tajo|slash/.test(n)) fill = "slashing";
    else if (/maza|mace|martillo|hammer|garrote|club|pu[ñn]o|fist|golpe|slam|bast[oó]n|staff|cola|tail/.test(n)) fill = "bludgeoning";
  }
  if (!fill && weaponAttack) fill = "physical";
  if (!fill) return { types: t, filled: null };
  const add = fill === "physical" ? ["bludgeoning", "piercing", "slashing"] : [fill];
  return { types: [...new Set([...t, ...add])], filled: fill };
}

/**
 * Avisos de la ficha de un PNJ (una vez por actor y sesión): ataques con partes de daño sin tipo.
 * @param {{ name: string, type?: string, baseItem?: string|null, attacks: { name: string, untypedParts: number }[] }[]} items
 * @returns {string[]}
 */
export function npcSheetWarnings(items = []) {
  const out = [];
  for (const it of asArray(items)) {
    for (const a of asArray(it.attacks)) {
      if (num(a.untypedParts) > 0) out.push(`${it.name}${a.name && a.name !== it.name ? ` (${a.name})` : ""}: daño sin tipo (${a.untypedParts} parte${a.untypedParts > 1 ? "s" : ""})`);
    }
  }
  return out;
}

/* ======================= 7: Empujar y Agarrar ======================= */

/**
 * ¿Es Empujar o Agarrar del golpe sin armas? (regla 2024: sustituyen **un ataque** de la acción de Atacar, no la acción
 * entera). Log del 13/12 17:30:50 y 17:32:04: Aren gastó la acción entera con «Shove» (`slot: action`, `attacks: 0`).
 * @param {{ itemIdentifier?: string, itemName?: string, activityName?: string, activityIdentifier?: string }} o
 * @returns {"shove"|"grapple"|null}
 */
export function unarmedOption({ itemIdentifier = "", itemName = "", activityName = "", activityIdentifier = "" } = {}) {
  const unarmed = lc(itemIdentifier) === "unarmed-strike" || /unarmed strike|golpe sin armas|ataque sin armas/.test(lc(itemName));
  if (!unarmed) return null;
  const a = `${lc(activityName)} ${lc(activityIdentifier)}`;
  if (/shove|empuj/.test(a)) return "shove";
  if (/grapple|agarr|presa/.test(a)) return "grapple";
  return null;
}

/**
 * Texto para el jugador con el resultado de la salvación del objetivo de un Empujar o Agarrar (la tira Midi en GM-Auto y
 * el jugador no la veía).
 * @param {{ option: "shove"|"grapple", target: string, ability?: string|null, total?: number|null, dc?: number|null, saved: boolean|null }} o
 */
export function unarmedResultText({ option, target, ability = null, total = null, dc = null, saved = null }) {
  const what = option === "grapple" ? "Agarrar" : "Empujar";
  const ab = { str: "Fuerza", dex: "Destreza" }[lc(ability)] ?? "Fuerza o Destreza";
  const roll = total !== null && total !== undefined ? `${total}${dc ? ` contra CD ${dc}` : ""}` : "sin tirada";
  if (saved === null) return `${what}: no consta la salvación de ${target}.`;
  return saved ? `${what}: ${target} supera la salvación de ${ab} (${roll}): no le afecta.` : `${what}: ${target} falla la salvación de ${ab} (${roll}).`;
}

/* ======================= 9 y 15: avisos de fichas ======================= */

/**
 * Activación efectiva de una actividad: la suya si tiene `override` o si el objeto no da una (rasgos); si no, la del objeto
 * (los conjuros: dnd5e copia la del conjuro a la actividad sin `override`).
 */
export function effectiveActivation({ activityActivation = "", override = false, itemActivation = "", itemType = "" } = {}) {
  if (itemType === "spell" && !override && itemActivation) return lc(itemActivation);
  return lc(activityActivation || itemActivation);
}

/**
 * Avisos de la 1.1.11 sobre la ficha de un PJ (se suman a los de la 1.1.10):
 *  - conjuro de nivel ≥ 1 con usos propios que se lanza sin gastar ni el uso ni un espacio (log del 12 y 13/12: *Shield of
 *    Faith* de Darian lanzado con el uso ya gastado);
 *  - reacciones conocidas (Shield, Silvery Barbs, Hellish Rebuke, Absorb Elements, Cutting Words) cuya activación no es
 *    reacción; *Healing Word* que no es acción adicional (2024).
 * @param {{ items: { id: string, name: string, type: string, level?: number, identifier?: string, originalName?: string,
 *   itemActivation?: string, uses?: { max?: any }, activities: { activation?: string, override?: boolean, spellSlot?: boolean,
 *   targets?: { type: string, target?: string }[] }[] }[] }} o
 * @returns {string[]}
 */
export function sheetWarnings1111({ items = [] } = {}) {
  const out = [];
  for (const it of asArray(items)) {
    if (!it) continue;
    const name = it.name ?? "?";
    const hasUses = it.uses?.max !== null && it.uses?.max !== undefined && String(it.uses.max).trim() !== "" && String(it.uses.max).trim() !== "0";
    const acts = asArray(it.activities);
    if (it.type === "spell" && num(it.level) >= 1 && hasUses) {
      const free = acts.filter((a) => !a?.spellSlot && !asArray(a?.targets).some((t) => t?.type === "itemUses" && (!t.target || t.target === it.id)));
      if (free.length && free.length === acts.length) out.push(`${name}: se puede lanzar sin gastar su uso ni un espacio de conjuro`);
    }
    const rule = reactionOf({ type: it.type, identifier: it.identifier ?? "", name, originalName: it.originalName ?? "" });
    if (rule && rule.id !== "uncanny-dodge") {
      const eff = acts.map((a) => effectiveActivation({ activityActivation: a?.activation, override: !!a?.override, itemActivation: it.itemActivation, itemType: it.type }));
      if (eff.length && eff.some((x) => x && x !== "reaction")) out.push(`${name}: debería ser una reacción (dice «${eff.find((x) => x !== "reaction")}»)`);
    }
    const isHW = lc(it.identifier) === "healing-word" || /^(healing word|palabra curativa|palabra de curaci[oó]n)$/.test(lc(it.name).trim()) || lc(it.originalName) === "healing word";
    if (isHW) {
      const eff = acts.map((a) => effectiveActivation({ activityActivation: a?.activation, override: !!a?.override, itemActivation: it.itemActivation, itemType: it.type }));
      if (eff.some((x) => x && x !== "bonus")) out.push(`${name}: en 2024 es una acción adicional (dice «${eff.find((x) => x !== "bonus")}»)`);
    }
  }
  return [...new Set(out)].slice(0, 10);
}

/**
 * ¿Se bloquea el lanzamiento? Conjuro de nivel ≥ 1 con usos propios agotados que la actividad no gasta y sin espacio
 * (el sistema no lo impide porque la actividad no consume nada).
 */
export function freeCastBlocked({ level = 0, usesMax = 0, usesLeft = 0, consumesItemUses = false, consumesSlot = false } = {}) {
  if (num(level) < 1 || consumesSlot || consumesItemUses) return { blocked: false, why: null };
  if (num(usesMax) > 0 && num(usesLeft) <= 0) return { blocked: true, why: "ya has gastado sus usos" };
  return { blocked: false, why: null };
}

/* ======================= 2: aviso discreto del espectador ======================= */

/**
 * Qué indicador ve un jugador que está jugando (decisión del usuario 13/12: para los que juegan, sin interrumpir).
 * @param {{ runs: object[], userId: string, memberExited?: string, names?: Record<string,string> }} o
 *   runs: partidas del estado ({ members: [{ userId, status }], spectators: [userId] })
 * @returns {{ show: boolean, text: string|null, title: string|null, count: number }}
 */
export function spectatorBadge({ runs = [], userId, memberExited = "exited", names = {} } = {}) {
  for (const r of asArray(runs)) {
    const me = asArray(r?.members).find((m) => m?.userId === userId && m.status !== memberExited);
    if (!me) continue;
    const spec = asArray(r.spectators).filter((id) => id && id !== userId);
    if (!spec.length) return { show: false, text: null, title: null, count: 0 };
    const list = spec.map((id) => names[id] ?? id);
    return { show: true, count: spec.length, text: spec.length === 1 ? `Mirando: ${list[0]}` : `Mirando: ${spec.length}`, title: `Están mirando tu partida: ${list.join(", ")}` };
  }
  return { show: false, text: null, title: null, count: 0 };
}

/* ======================= 8: backends del LLM ======================= */

/**
 * Orden de los backends para un plan: primero los sanos; detrás los que están calentando (petición de calentamiento en
 * curso más de `busyMs`) o cuyo último calentamiento falló hace menos de `recentMs`; al final los caídos. Log del 13/12:
 * cada combate esperó 45 s en la cola del GTX 1660 (calentándose o fallando) antes de pasar al RTX 3080, que respondía en
 * 2–6 s.
 * @param {{ name: string, paused?: boolean, warmingSinceMs?: number|null, lastWarmFailMs?: number|null }[]} list
 * @returns {{ order: string[], deferred: { name: string, why: string }[] }}
 */
export function llmBackendOrder(list = [], { busyMs = 3000, recentMs = 10 * 60000 } = {}) {
  const ok = [], doubt = [], down = [];
  const deferred = [];
  for (const b of asArray(list)) {
    if (b.paused) { down.push(b.name); deferred.push({ name: b.name, why: "caído" }); continue; }
    if (b.warmingSinceMs !== null && b.warmingSinceMs !== undefined && num(b.warmingSinceMs) >= busyMs) { doubt.push(b.name); deferred.push({ name: b.name, why: `calentando desde hace ${Math.round(num(b.warmingSinceMs) / 1000)} s` }); continue; }
    if (b.lastWarmFailMs !== null && b.lastWarmFailMs !== undefined && num(b.lastWarmFailMs) < recentMs) { doubt.push(b.name); deferred.push({ name: b.name, why: "su último calentamiento falló" }); continue; }
    ok.push(b.name);
  }
  return { order: [...ok, ...doubt, ...down], deferred: ok.length ? deferred : [] };
}

/* ======================= 10: cambios inofensivos de otro GM ======================= */

/** Claves que cambian otros módulos en el navegador de cualquier GM sin efecto en la partida (log del 13/12). */
export const HARMLESS_GM_KEYS = [/^flags\.dnd5e\.lastMovedToken$/, /^flags\.bg3-hud-dnd5e\./, /^flags\.core\.sheetLock$/];

/** ¿Solo cambian claves inofensivas? (sin claves conocidas no se descarta) */
export function harmlessGmChange(keys = []) {
  const k = asArray(keys);
  return k.length > 0 && k.every((x) => HARMLESS_GM_KEYS.some((re) => re.test(String(x))));
}
