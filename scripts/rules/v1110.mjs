// Reglas puras de la v1.1.10 (sin Foundry): se prueban en Node (tests/v1110.test.mjs).
// Cada función dice su punto del backlog 1.1.10 (claude/backlog-1.1.10.md) y el origen de la regla.

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : [v]);

/* ======================= 2: combate colgado ======================= */

/** Tiempo que puede estar parado el turno de un PNJ antes de que el vigilante lo pase (ms). */
export const STALL_MS = 20000;

/**
 * ¿Está parado el turno actual? (backlog 1.1.10 #2). Log del 11/12 11:12–11:43: el combate volvió al turno del Pirata E,
 * que la IA ya había jugado; nadie lo pasó en 31 minutos.
 * @param {{ isNpc?: boolean, aiDone?: boolean, aiBusy?: boolean, sinceMs?: number, sinceFixMs?: number|null, stallMs?: number }} o
 *   sinceMs: desde que se vio este turno; sinceFixMs: desde el último intento del vigilante en este turno (null = ninguno).
 * @returns {{ stalled: boolean, action: "pasar"|"jugar"|null, why: string|null }}
 */
export function stalledTurn({ isNpc = false, aiDone = false, aiBusy = false, sinceMs = 0, sinceFixMs = null, stallMs = STALL_MS } = {}) {
  if (!isNpc || aiBusy) return { stalled: false, action: null, why: null };
  if (num(sinceMs) < stallMs) return { stalled: false, action: null, why: null };
  if (sinceFixMs != null && num(sinceFixMs) < stallMs) return { stalled: false, action: null, why: null };
  return aiDone
    ? { stalled: true, action: "pasar", why: `turno de PNJ ya jugado y sin pasar durante ${Math.round(num(sinceMs) / 1000)} s` }
    : { stalled: true, action: "jugar", why: `turno de PNJ sin empezar durante ${Math.round(num(sinceMs) / 1000)} s` };
}

/**
 * ¿El combate ha ido hacia atrás? (ronda menor, o la misma ronda con un turno anterior). Para `combat-turn-change`.
 * @param {{ round: number, turn: number }|null} prev
 * @param {{ round: number, turn: number }} cur
 */
export function turnWentBack(prev, cur) {
  if (!prev || !cur) return false;
  if (num(cur.round) < num(prev.round)) return true;
  return num(cur.round) === num(prev.round) && num(cur.turn) < num(prev.turn);
}

/* ======================= 3: huida sin congelar el ejecutor ======================= */

/** Candidatos de huida: los más alejados de los PJ primero (así, si se acaba el tiempo, lo visto es lo mejor). */
export function fleeOrder(cells = []) {
  return [...cells].sort((a, b) => num(b.minPcFt) - num(a.minPcFt));
}

/**
 * ¿Se deja de buscar casilla de huida? Con alguna opción encontrada, a los `budgetMs`; sin ninguna, a los `hardMs`.
 * Log del 11/12: la búsqueda sin límite congeló el ejecutor 14–57 s.
 */
export function fleeBudgetSpent({ elapsedMs = 0, found = 0, budgetMs = 300, hardMs = 1500 } = {}) {
  return (num(found) > 0 && num(elapsedMs) >= budgetMs) || num(elapsedMs) >= hardMs;
}

/* ======================= 4: Derribado que no se quita ======================= */

/**
 * ¿Es el efecto estándar de un estado? (`toggleStatusEffect`: id de CONFIG.statusEffects, `flags.core.statusId` o el
 * nombre del estado con solo ese estado). Log del 12/12 23:09: «Derribado» tenía los cambios de desventaja de Midi/DAE y
 * se desnudaba en vez de borrarse.
 * @param {{ id?: string, statusDefId?: string|null, statusId?: string|null, status: string, name?: string, label?: string, statuses?: string[] }} o
 */
export function isStandardStatusEffect({ id = "", statusDefId = null, statusId = null, status, name = "", label = "", statuses = [] } = {}) {
  if (!status) return false;
  if (statusDefId && id === statusDefId) return true;
  if (statusId && statusId === status) return true;
  const st = asArray(statuses);
  if (st.length !== 1 || st[0] !== status) return false;
  const n = lc(name).trim();
  return !!n && (n === lc(label).trim() || n === lc(status));
}

/* ======================= 1: espectador ======================= */

/** Usuario cuya niebla se copia al espectador: el creador si sigue dentro; si no, el primer miembro dentro. */
export function fogSourceUser(run, MEMBER = { EXITED: "exited" }) {
  const inside = asArray(run?.members).filter((m) => m && m.status !== MEMBER.EXITED);
  if (!inside.length) return null;
  return (inside.find((m) => m.userId === run.creatorId) ?? inside[0]).userId ?? null;
}

/* ======================= 8: usos sin tirada ======================= */

const MOVE_KEYS = ["moveFt", "dash"];
const ECO_KEYS = ["turnKey", "actions", "attackAction", "attacks", "bonus", "reaction", "extraActions", "extraAttacks", "lightExtraUsed", "moveFt", "dash", "overrides"];

/**
 * Devolver un uso sin tirada conservando el movimiento hecho después (backlog 1.1.10 #8, log del 12/12 23:14: Laker se
 * movió y no se devolvió nada). Solo si lo único que cambió desde el cobro es el movimiento.
 * @returns {{ ok: boolean, value: object|null }}
 */
export function refundKeepingMove({ previous = null, committed = null, current = null } = {}) {
  if (!committed || !current) return { ok: false, value: null };
  for (const k of ECO_KEYS) {
    if (MOVE_KEYS.includes(k)) continue;
    if (JSON.stringify(current[k] ?? null) !== JSON.stringify(committed[k] ?? null)) return { ok: false, value: null };
  }
  const base = previous ? { ...previous } : { turnKey: current.turnKey ?? null };
  for (const k of MOVE_KEYS) if (current[k] != null) base[k] = current[k];
  return { ok: true, value: base };
}

/**
 * ¿Se devuelve el espacio de conjuro de un ataque sin tirada? Solo el del lanzamiento de ese uso (≤ `windowMs` desde el
 * uso), sin pasar del máximo.
 * @returns {{ ok: boolean, value: number|null }}
 */
export function slotRefundPlan({ slot = null, castAt = null, useAt = null, value = NaN, max = NaN, windowMs = 20000 } = {}) {
  if (!slot || castAt == null) return { ok: false, value: null };
  if (useAt != null && Math.abs(num(castAt) - num(useAt)) > windowMs) return { ok: false, value: null };
  if (!Number.isFinite(value) || !Number.isFinite(max) || value >= max) return { ok: false, value: null };
  return { ok: true, value: value + 1 };
}

/* ======================= 5: armas arrojadizas ======================= */

/** Entradas que hay que devolver (de un combate, o todas), sin las ya devueltas. */
export function thrownToReturn(entries = [], { combatId = null, returned = new Set() } = {}) {
  const done = returned instanceof Set ? returned : new Set(asArray(returned));
  return asArray(entries).filter((e) => e && (!combatId || e.combatId === combatId) && !done.has(e.id));
}

/* ======================= 6 y 16: rasgos de monje ======================= */

/**
 * Tipo de rasgo por identificador (o nombre, como respaldo acotado): "uncanny-metabolism" | "focus" | "flurry" |
 * "open-hand" | null.
 */
export function featureKind({ identifier = "", name = "" } = {}) {
  const id = lc(identifier);
  const n = lc(name).trim();
  if (id === "uncanny-metabolism" || /uncanny metabolism|metabolismo (extraordinario|asombroso|sobrenatural|inquietante)/.test(n)) return "uncanny-metabolism";
  if (["focus", "focus-points", "focus-point", "monks-focus", "ki", "ki-points"].includes(id) || /^(focus points?|ki( points?)?|puntos? de (concentraci[oó]n|enfoque|ki))$/.test(n)) return "focus";
  if (id === "flurry-of-blows" || /flurry of blows|r[aá]faga de golpes/.test(n)) return "flurry";
  if (id === "open-hand-technique" || /open hand technique|t[eé]cnica de la mano abierta/.test(n)) return "open-hand";
  return null;
}

/**
 * ¿Un objeto recupera los usos de este? (backlog 1.1.10 #6, log del 11/12 11:09:25: Uncanny Metabolism devolvió los
 * Focus Point y el módulo lo revirtió como «recuperados a mano»).
 * @param {{ itemId: string, identifier?: string, name?: string, recent: { itemId: string, itemName?: string, identifier?: string,
 *   targets?: Array<{type: string, target: string}> }|null, sinceMs?: number|null, windowMs?: number }} o
 * @returns {{ ok: boolean, by: string|null }}
 */
export function crossItemRecovery({ itemId, identifier = "", name = "", recent = null, sinceMs = null, windowMs = 1500 } = {}) {
  if (!recent || recent.itemId === itemId || sinceMs == null || num(sinceMs) > windowMs) return { ok: false, by: null };
  const by = recent.itemName ?? recent.identifier ?? "otro objeto";
  if (asArray(recent.targets).some((t) => t?.type === "itemUses" && t.target && t.target === itemId)) return { ok: true, by };
  const rk = featureKind({ identifier: recent.identifier, name: recent.itemName });
  if (rk === "uncanny-metabolism" && featureKind({ identifier, name }) === "focus") return { ok: true, by };
  return { ok: false, by: null };
}

/**
 * ¿Se ofrece Uncanny Metabolism al tirar la iniciativa? (regla 2024: al tirar la iniciativa, recupera todos los puntos de
 * concentración y PG = dado de Artes marciales + nivel de monje; una vez por descanso largo).
 */
export function uncannyOffer({ featureLeft = null, focusSpent = 0, hpMissing = 0 } = {}) {
  if (featureLeft !== null && num(featureLeft) <= 0) return { offer: false, why: "ya usado (descanso largo)" };
  if (num(focusSpent) <= 0 && (featureLeft === null || num(hpMissing) <= 0)) return { offer: false, why: "sin puntos de concentración gastados ni PG que recuperar" };
  return { offer: true, why: null };
}

/**
 * Open Hand Technique (2024): cuando golpeas a una criatura con un ataque de Flurry of Blows, puedes imponerle uno de los
 * efectos. Log del 11/12 11:27–11:28: Aren lo usó fuera de su turno y sobre una aliada.
 */
export function openHandAllowed({ inCombat = false, myTurn = false, flurryThisTurn = false, flurryTargets = [], targets = [] } = {}) {
  if (!inCombat) return { ok: false, why: "solo en combate, al golpear con Flurry of Blows" };
  if (!myTurn) return { ok: false, why: "solo en tu turno, al golpear con Flurry of Blows" };
  if (!flurryThisTurn) return { ok: false, why: "primero tienes que golpear con Flurry of Blows en este turno" };
  const ft = new Set(asArray(flurryTargets));
  if (asArray(targets).length && !asArray(targets).some((t) => ft.has(t))) return { ok: false, why: "el objetivo tiene que ser una criatura que hayas golpeado con Flurry of Blows" };
  return { ok: true, why: null };
}

/* ======================= 14: objetos y cantidades a mano ======================= */

/**
 * ¿Se deshace un cambio de objeto hecho a mano dentro de la mazmorra? (decisión del usuario 12/12 07:16: se revierten).
 * Log del 11/12 11:19:59: Darian puso sus jabalinas de 0 a 3 en pleno combate.
 * @returns {{ revert: boolean, action: "quantity"|"delete"|null, why: string|null }}
 */
export function manualItemVerdict({ doc = "", op = "", qtyBefore = null, qtyAfter = null, viaActivity = false, moduleOption = false } = {}) {
  if (doc !== "item" || viaActivity || moduleOption) return { revert: false, action: null, why: null };
  if (op === "update" && qtyBefore != null && qtyAfter != null && num(qtyAfter) > num(qtyBefore)) return { revert: true, action: "quantity", why: "cantidad subida a mano" };
  if (op === "created") return { revert: true, action: "delete", why: "objeto añadido a mano" };
  return { revert: false, action: null, why: null };
}

/* ======================= 15: pociones ======================= */

/**
 * Activación para la economía: una poción es una acción adicional (2024). v1.1.19 (#1, decisión del usuario 18/12): si la ficha dice
 * reacción (efecto «De reflejo» del módulo de elaborar pociones), gasta la reacción.
 */
export function economyActivation({ activation = "", itemType = "", consumableType = "" } = {}) {
  if (itemType === "consumable" && lc(consumableType) === "potion" && ["action", "bonus", ""].includes(lc(activation))) return "bonus";
  return activation;
}

/* ======================= 11: registro ======================= */

/** Espera antes de reintentar una subida (1.º, 2.º y 3.er fallo); null = pasar al modo antiguo. */
export function logRetryDelayMs(attempt) {
  return [5000, 15000, 60000][num(attempt) - 1] ?? null;
}

/** ¿Se prueba a volver a los archivos? Solo si el modo antiguo vino de un fallo y han pasado `everyMs`. */
export function logTryFilesAgain({ by = null, sinceMs = 0, wantFiles = true, everyMs = 600000 } = {}) {
  return by === "fallo" && !!wantFiles && num(sinceMs) >= everyMs;
}

/* ======================= 12: otro GM ======================= */

/** Claves cambiadas de una actualización (sin `_id` ni `_stats`), como mucho `max`. */
export function changedKeys(changes, { max = 12 } = {}) {
  const out = [];
  const walk = (o, pre) => {
    for (const [k, v] of Object.entries(o ?? {})) {
      if (k === "_id" || k === "_stats") continue;
      const key = pre ? `${pre}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length) walk(v, key);
      else out.push(key);
    }
  };
  if (changes && typeof changes === "object") walk(changes, "");
  return out.slice(0, max);
}

/* ======================= 19: revisión de la ficha ======================= */

/**
 * Avisos de datos mal importados (backlog 1.1.10 #19; ficha de Ruvana del 12/12). No bloquea nada: es para el GM.
 * @param {{ itemIds?: Set<string>|string[], items: Array<{ id: string, name: string, type: string, attunement?: any,
 *   uses?: { max?: any, recovery?: Array<{period: string, type: string, formula?: string}> },
 *   activities?: Array<{ type: string, activation?: string, targets?: Array<{type: string, target: string}>, effects?: number, damageTypes?: string[][] }>,
 *   effects?: Array<{ name: string, transfer?: boolean, disabled?: boolean, seconds?: number|null, rounds?: number|null, changes?: number }> }>}} s
 * @returns {string[]}
 */
export function sheetWarnings({ itemIds = null, items = [] } = {}) {
  const ids = itemIds instanceof Set ? itemIds : new Set(asArray(itemIds ?? asArray(items).map((i) => i.id)));
  const out = [];
  const ACT = ["action", "bonus", "reaction"];
  for (const it of asArray(items)) {
    if (!it) continue;
    const name = it.name ?? "?";
    const max = it.uses?.max;
    const hasUses = max !== null && max !== undefined && String(max).trim() !== "" && String(max).trim() !== "0";
    if (String(it.attunement) === "NaN") out.push(`${name}: el campo de sintonía es inválido ("NaN")`);
    const rec = asArray(it.uses?.recovery);
    if (rec.some((r) => lc(r?.type) === "turn")) out.push(`${name}: recuperación mal importada (tipo "turn")`);
    if (rec.filter((r) => lc(r?.period) === "sr").length > 1) out.push(`${name}: varias recuperaciones de descanso corto (recupera de más)`);
    for (const e of asArray(it.effects)) {
      if (e?.transfer && !e.disabled && num(e.changes) > 0 && (num(e.seconds) > 0 || num(e.rounds) > 0)) {
        out.push(`${name}: el efecto «${e.name}» tiene duración pero está siempre activo (se transfiere a la ficha)`);
      }
    }
    if (it.type !== "feat") continue;
    const acts = asArray(it.activities);
    const consumesOwn = acts.some((a) => asArray(a?.targets).some((t) => (t?.type === "itemUses" && (!t.target || t.target === it.id)) || t?.type === "activityUses"));
    if (hasUses && acts.some((a) => ACT.includes(lc(a?.activation))) && !consumesOwn) out.push(`${name}: tiene usos pero su activación no los gasta`);
    for (const a of acts) {
      for (const t of asArray(a?.targets)) {
        if (t?.type !== "itemUses") continue;
        if (t.target && !ids.has(t.target)) out.push(`${name}: el consumo apunta a un objeto que no existe`);
        else if (!t.target && !hasUses) out.push(`${name}: consume usos propios pero no tiene usos (¿debería gastar los de otro rasgo?)`);
      }
      if (a?.type === "damage" && asArray(a.damageTypes).some((types) => !asArray(types).length)) out.push(`${name}: daño sin tipo`);
    }
  }
  return [...new Set(out)].slice(0, 12);
}
