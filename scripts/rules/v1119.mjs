// Reglas puras de la v1.1.19 (sin Foundry). Backlog: claude/backlog-1.1.19.md. Pruebas: tests/v1119.test.mjs.

const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v[Symbol.iterator] === "function" && typeof v !== "string" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : d);
const lc = (v) => String(v ?? "").toLowerCase().trim();
const plain = (t) => String(t ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

/* ======================= 2: ataques del turno ======================= */

/**
 * @typedef {{ id: string, hit: boolean, crit: boolean, at: number, turnKey: string|null, used?: Set<string> }} TurnHit
 *   used: daños extra que ya se le han sumado (id de la regla)
 */

/** Añade un ataque a la lista de los de ese PJ contra ese objetivo. Los de otros turnos se olvidan. */
export function rememberHit(entries, hit) {
  return [...asArray(entries).filter((e) => e.turnKey === hit.turnKey), { used: new Set(), ...hit }].slice(-20);
}

const WHY = {
  none: "sin ataque acertado este turno",
  missed: "ningún ataque acertado este turno contra ese objetivo",
  used: "ya aplicado a tus impactos de este turno"
};
/**
 * A qué ataque del turno se suma un daño extra. Antes solo contaba el último: acertar y después fallar lo perdía (log del 17/12,
 * 23:43:32). Va a un impacto que aún no lo lleve, primero a un crítico y después al más antiguo.
 * @param {TurnHit[]} entries
 * @param {{ ruleId: string, turnKey?: string|null, ok?: (e: TurnHit) => boolean }} o  ok: requisitos propios (Ataque furtivo)
 * @returns {{ entry: TurnHit|null, code: "ok"|"none"|"missed"|"used"|"unfit", why: string|null, best: TurnHit|null }}
 *   best: con "unfit", el último impacto que no cumple los requisitos
 */
export function pickHit(entries, { ruleId, turnKey = null, ok = () => true } = {}) {
  const now = asArray(entries).filter((e) => !turnKey || !e.turnKey || e.turnKey === turnKey);
  const no = (code, best = null) => ({ entry: null, code, why: WHY[code] ?? null, best });
  if (!now.length) return no("none");
  const hits = now.filter((e) => e.hit);
  if (!hits.length) return no("missed");
  const free = hits.filter((e) => !e.used?.has(ruleId));
  if (!free.length) return no("used");
  const fit = free.filter(ok).sort((a, b) => Number(b.crit) - Number(a.crit) || a.at - b.at);
  return fit.length ? { entry: fit[0], code: "ok", why: null, best: fit[0] } : no("unfit", free.at(-1));
}

/* ======================= 2 (H): Marca del cazador y Maleficio en cada impacto ======================= */

/** Fórmula con los dados doblados (crítico): «1d6 + 2» → «2d6 + 2». */
export const doubleDice = (formula) => String(formula ?? "").replace(/(\d*)d(\d+)/gi, (m, n, f) => `${2 * (Number(n) || 1)}d${f}`);

/** Fórmula de una parte de daño o de curación de dnd5e (`{ number, denomination, bonus, custom }`). */
export function partFormula(part) {
  if (!part) return "";
  if (part.custom?.enabled) return String(part.custom.formula ?? "").trim();
  const dice = num(part.number) > 0 && num(part.denomination) > 0 ? `${num(part.number)}d${num(part.denomination)}` : "";
  const bonus = String(part.bonus ?? "").trim();
  return [dice, bonus && bonus !== "0" ? bonus : ""].filter(Boolean).join(" + ");
}
/** Daño de la marca por impacto según su ficha; si no lo dice, el de 2024 (1d6). */
export function markDamage(activities, type) {
  const a = asArray(activities).find((x) => x?.type === "damage" && asArray(x.damage?.parts).length);
  const f = partFormula(asArray(a?.damage?.parts)[0]);
  return { formula: /d\d/.test(f) ? f : "1d6", type };
}

/* ======================= 4 y 5: lanzar la marca ======================= */

export const isHuntersMark = ({ identifier = "", name = "", originalName = "" } = {}) => /^hunter-?s-mark$/.test(lc(identifier)) || [name, originalName].some((n) => /^(?:hunter['’]?s mark|marca del cazador)$/i.test(String(n ?? "").trim()));
export const isFavoredEnemy = ({ identifier = "", name = "", originalName = "" } = {}) => lc(identifier) === "favored-enemy" || [name, originalName].some((n) => /^(?:favored enemy|enemigo predilecto)$/i.test(String(n ?? "").trim()));

/**
 * ¿Hay que cobrar el espacio que el jugador desmarcó? Solo en combate o con un conjuro que no es ritual: fuera de combate, un
 * ritual se lanza sin espacio.
 */
export function slotOwed({ wanted = false, consumes = false, level = 0, ritual = false, inCombat = false, paidOtherwise = false } = {}) {
  return !!wanted && !consumes && num(level) > 0 && !paidOtherwise && (inCombat || !ritual);
}

const MORE_TARGETS = /\b(?:one|an) (?:additional|extra) (?:creature|target|humanoid|beast)\b|\b(?:un[ao]?) (?:criatura|objetivo|humanoide|bestia) (?:adicional|más|extra)\b/i;
/**
 * Máximo de objetivos de una actividad sin tirada (Marca del cazador: 1). Con espacios mayores, los que su texto permita añadir.
 * @returns {{ ok: boolean, max: number|null }}
 */
export function targetCap({ count = null, targets = 0, text = "", level = 0, mark = false } = {}) {
  const n = num(count) || (mark ? 1 : 0);
  if (!n) return { ok: true, max: null };
  const max = !mark && MORE_TARGETS.test(plain(text)) ? n + Math.max(0, 9 - Math.max(1, num(level))) : n;
  return { ok: num(targets) <= max, max };
}

/* ======================= 8: conjuros que solo valen contra humanoides ======================= */

const PERSON = { ids: ["hold-person", "charm-person", "dominate-person"], names: /^(?:hold|charm|dominate) person$|^(?:inmovilizar|paralizar|hechizar|encantar|dominar) (?:a una )?persona$/i };
/** Nombres de los objetivos que el conjuro no puede afectar (Guardián escudo, log del 17/12). targets: [{ name, type }] */
export function notHumanoids({ identifier = "", name = "", originalName = "" } = {}, targets = []) {
  if (!PERSON.ids.includes(lc(identifier)) && ![name, originalName].some((n) => PERSON.names.test(String(n ?? "").trim()))) return [];
  return asArray(targets).filter((t) => t.type && lc(t.type) !== "humanoid").map((t) => t.name);
}

/* ======================= 8: Látigo de espinas ======================= */

/** Pies que el texto permite acercar al objetivo impactado (Látigo de espinas: 10). 0 si no acerca. */
export function pullFeet(text) {
  const t = plain(text);
  const m = /\bpull\b[^.]{0,60}?\b(\d+) (?:feet|ft)\b[^.]{0,20}\bcloser\b/i.exec(t) ?? /\b(?:atraer|atraes|acercar|acercas|tirar|arrastrar|arrastras)\b[^.]{0,60}?\b(\d+) (?:pies|ft)\b/i.exec(t);
  return m ? num(m[1]) : 0;
}
/** «Si la criatura es Grande o más pequeña» (2024). */
export const pullable = (size) => ["tiny", "sm", "med", "lg"].includes(lc(size));

/* ======================= Fichas de Nacht (18/12) ======================= */

/** ¿Sustituye a uno de los ataques de la acción de Atacar? (Arma de aliento 2024). El texto de 2014 pide la acción entera. */
export const replacesAttack = ({ identifier = "", text = "" } = {}) => lc(identifier) === "breath-weapon" && /\breplace one of your attacks\b|\b(?:sustituir|reemplazar|cambiar) uno de (?:tus|los) ataques\b/i.test(plain(text));

/** Enjambre reunido (Swarmkeeper): el daño no lleva salvación; solo la lleva mover al objetivo. */
export const isGatheredSwarm = ({ identifier = "", name = "", originalName = "" } = {}) => lc(identifier) === "gathered-swarm" || [name, originalName].some((n) => /^(?:gathered swarm|enjambre reunido)$/i.test(String(n ?? "").trim()));

/* ======================= 1: pociones de reacción ======================= */

/**
 * Actividad de curación con la que una poción se bebe como reacción, o null. Decisión del usuario (18/12): si la ficha dice
 * reacción, se bebe como reacción. Las hace el módulo de elaborar pociones («De reflejo»). Se mira el dato, nunca el nombre.
 */
export function reactionPotion({ type = "", subtype = "", activities = [] } = {}) {
  if (type !== "consumable" || lc(subtype) !== "potion") return null;
  return asArray(activities).find((a) => a?.type === "heal" && lc(a.activation?.type) === "reaction") ?? null;
}
/**
 * Lo que cambia en la ficha al beber una (como dnd5e: al gastar el último uso se resta una, y sin ninguna se borra).
 * @returns {{ ok: boolean, remove?: boolean, update?: object }}
 */
export function drinkPotion({ usesMax = 0, spent = 0, quantity = 1, autoDestroy = true } = {}) {
  const max = num(usesMax), q = num(quantity);
  if (q < 1 || (max > 0 && num(spent) >= max)) return { ok: false };
  if (max > 0 && (num(spent) + 1 < max || !autoDestroy)) return { ok: true, update: { "system.uses.spent": num(spent) + 1 } };
  return q > 1 ? { ok: true, update: { "system.quantity": q - 1, ...(max > 0 ? { "system.uses.spent": 0 } : {}) } } : { ok: true, remove: true };
}

/* ======================= 21: registro guardado en el ajuste durante una caída ======================= */

/**
 * Al volver a escribir archivos: qué eventos del ajuste del mundo hay que pasar a archivos y cuáles se quedan. Desde el último
 * `log-fallback` (cuando se pasó al ajuste) todo se movió allí y no está en ningún archivo; lo anterior es el resumen de avisos,
 * que sí está. Sin `log-fallback`, nada que mover.
 * @param {object[]} events  eventos del ajuste `events`, en orden
 * @returns {{ keep: object[], move: object[] }}
 */
export function fallbackSplit(events) {
  const ev = asArray(events);
  let i = -1;
  for (let k = ev.length - 1; k >= 0; k--) if (ev[k]?.type === "log-fallback") { i = k; break; }
  if (i < 0) return { keep: ev, move: [] };
  return { keep: ev.slice(0, i), move: ev.slice(i) };
}
/** Trozos de como mucho `size` eventos. */
export const chunks = (arr, size = 500) => Array.from({ length: Math.ceil(asArray(arr).length / size) }, (_, i) => asArray(arr).slice(i * size, (i + 1) * size));

/* ======================= 19: Púas plateadas y el crítico ======================= */

/**
 * ¿Sigue siendo crítico tras cambiar el d20? Un crítico por la tirada lo decide el d20 final; uno automático (paralizado,
 * inconsciente) se mantiene si sigue impactando.
 * @param {{ hit: boolean, natural: number|null, critRange?: number, autoCrit?: boolean }} o
 */
export function critAfterReroll({ hit = false, natural = null, critRange = 20, autoCrit = false } = {}) {
  if (!hit) return false;
  if (autoCrit) return true;
  return natural != null && num(natural) >= (num(critRange) || 20);
}

/* ======================= 13: salvaciones repetidas sin estado ======================= */

/** ¿El texto del origen dice que se repite la salvación al final (o al inicio) de cada turno del afectado? */
export function repeatSaveTiming(text) {
  const t = plain(text);
  if (/\b(?:repeats?|repite|repetir)\b[^.]{0,40}\b(?:save|saving throw|salvaci[oó]n)\b[^.]{0,60}\b(?:end|final)\b[^.]{0,20}\b(?:each|every|cada)\b/i.test(t)) return "end";
  if (/\bat the end of each of (?:its|their|his|her|your) turns\b[^.]{0,80}\b(?:repeat|save)/i.test(t)) return "end";
  if (/\b(?:repeats?|repite)\b[^.]{0,40}\b(?:save|saving throw|salvaci[oó]n)\b[^.]{0,60}\b(?:start|inicio|comienzo)\b[^.]{0,20}\b(?:each|every|cada)\b/i.test(t)) return "start";
  return null;
}

/* ======================= 22: estados cortos tras el combate y el descanso ======================= */

/**
 * ¿Termina ya un efecto «hasta el final de su siguiente turno» (o una segunda salvación pendiente)?
 * info: { combatId, createdRound, createdTurn, bearerId, endedAt? } (endedAt = ms en que terminó su combate)
 * ev: { kind: "turnEnd"|"combatEnd"|"shortRest"|"clock", combatId, endedTokenId, round, turn, now }
 * Fuera de su combate: termina al acabar el combate (12 s del reloj = 2 turnos) o en el primer final de turno del portador
 * en otro combate; un descanso corto (1 h) lo termina siempre.
 */
export function shortEffectEnds(info = {}, ev = {}) {
  if (ev.kind === "shortRest" || ev.kind === "combatEnd") return true;
  if (ev.kind !== "turnEnd" || !ev.endedTokenId || ev.endedTokenId !== info.bearerId) return false;
  if (info.combatId && ev.combatId && info.combatId !== ev.combatId) return true; // otro combate: el primer final de turno
  const r = num(ev.round), t = num(ev.turn), cr = num(info.createdRound), ct = num(info.createdTurn);
  return r > cr || (r === cr && t > ct);
}
/** Duración en segundos que se considera «corta» (termina con un descanso corto de 1 h). */
export const endsWithShortRest = (seconds) => seconds == null || num(seconds) < 3600;

/* ======================= 23: sin ataques de oportunidad ======================= */

/**
 * Lo que impide un efecto en la criatura que lo lleva. Por los datos del efecto (nombre, estados, flags de Midi) o el texto
 * del conjuro que lo puso. Shocking Grasp 2024: sin ataques de oportunidad; 2014: sin reacciones.
 * @returns {{ noOpportunity: boolean, noReactions: boolean }}
 */
export function reactionBlock({ name = "", statuses = [], changes = [], sourceText = "" } = {}) {
  const n = lc(name), t = plain(sourceText), keys = asArray(changes).map((c) => lc(c?.key ?? ""));
  const noReactions = asArray(statuses).some((s) => lc(s) === "reactionused")
    || keys.some((k) => /reactioncombatround|noreaction/.test(k))
    || /\b(?:can['’]?t|cannot) take reactions?\b|\bno puede (?:usar|realizar|hacer|llevar a cabo) reacciones\b/i.test(t);
  const noOpportunity = noReactions || /no opportunity attacks|sin ataques de oportunidad/.test(n)
    || /\b(?:can['’]?t|cannot) make opportunity attacks\b|\bno puede (?:hacer|realizar) ataques de oportunidad\b/i.test(t);
  return { noOpportunity, noReactions };
}

/* ======================= 15: rasgos de «una vez por turno» ======================= */

/**
 * ¿El rasgo vale una vez en CADA turno (también el de otro) o solo en los turnos propios? Savage Attacker y Sneak Attack
 * 2024: «once per turn» → cualquier turno. «once on each of your turns» → solo los propios.
 */
export function perTurnScope(text) {
  const t = plain(text);
  if (/\bonce (?:on each of|during each of|per each of) your turns\b|\buna vez en cada uno de tus turnos\b|\buna vez durante cada uno de tus turnos\b/i.test(t)) return "own";
  if (/\bonce per turn\b|\buna vez por turno\b/i.test(t)) return "any";
  return null;
}

/* ======================= 20: usar algo sin pagarlo ======================= */

/**
 * ¿Puede pagar el uso? usesMax/usesSpent: los del objeto o la actividad que se gastan; cost: cuántos gasta.
 * @returns {{ ok: boolean, why?: string }}
 */
export function canPay({ usesMax = 0, usesSpent = 0, cost = 1, quantity = null } = {}) {
  if (quantity != null && num(quantity) < 1) return { ok: false, why: "no te queda ninguno" };
  if (num(usesMax) > 0 && num(usesMax) - num(usesSpent) < Math.max(1, num(cost))) return { ok: false, why: "no quedan cargas" };
  return { ok: true };
}

/* ======================= Anillo del carnero ======================= */

/** Pies que empuja un objeto al impactar (Ring of the Ram: 5 por carga; el usuario: 5). 0 si no empuja. */
export function itemPushFeet({ identifier = "", name = "", originalName = "" } = {}) {
  const ram = lc(identifier) === "ring-of-the-ram" || [name, originalName].some((n) => /^(?:ring of the ram|anillo del carnero)$/i.test(String(n ?? "").trim()));
  return ram ? 5 : 0;
}

/* ======================= 9: Shield Master ======================= */

export const hasFeat = (items, id) => asArray(items).some((i) => i?.type === "feat" && lc(i.system?.identifier) === id);

/**
 * ¿Se ofrece Interpose Shield? Salvación de Destreza superada con «mitad de daño», escudo equipado, reacción libre y sin
 * estar incapacitado.
 */
export function interposeShield({ feat = false, ability = "", success = false, onSave = "", shield = false, reactionFree = false, incapacitated = false, damage = 0 } = {}) {
  return !!(feat && lc(ability) === "dex" && success && lc(onSave) === "half" && shield && reactionFree && !incapacitated && num(damage) > 0);
}
/**
 * ¿Se ofrece Shield Bash? Impacto cuerpo a cuerpo con un arma a 5 ft dentro de la acción de Atacar, en su turno, con escudo,
 * una vez por turno.
 */
export function shieldBash({ feat = false, hit = false, melee = false, weapon = false, distanceFt = 99, attackAction = true, ownTurn = false, shield = false, usedThisTurn = false } = {}) {
  return !!(feat && hit && melee && weapon && num(distanceFt) <= 5 && attackAction && ownTurn && shield && !usedThisTurn);
}
/** CD del golpe de escudo: 8 + Fuerza + competencia. */
export const shieldBashDc = ({ str = 0, prof = 2 } = {}) => 8 + num(str) + num(prof);

/* ======================= 10: Heavy Armor Master ======================= */

/**
 * Reducción que le toca a un golpe (regla 2024): solo ataques que impactan, con armadura pesada; una vez por golpe.
 * parts: [{ type, value }]. Devuelve la reducción total y cómo queda cada parte.
 */
export function heavyArmorReduction({ feat = false, heavy = false, attack = false, prof = 2, parts = [] } = {}) {
  const out = asArray(parts).map((p) => ({ ...p, value: num(p.value) }));
  if (!feat || !heavy || !attack) return { reduced: 0, parts: out };
  let left = num(prof), reduced = 0;
  for (const p of out) {
    if (!["bludgeoning", "piercing", "slashing"].includes(lc(p.type)) || left <= 0) continue;
    const r = Math.min(left, p.value);
    p.value -= r; left -= r; reduced += r;
  }
  return { reduced, parts: out };
}

/* ======================= 14: tipo de daño elegido ======================= */

/**
 * Qué tipo usar en un golpe con un arma de varios tipos. last: el último elegido; types: los que permite el arma.
 * @returns {{ type: string, wait: number|null, remember: boolean }}  wait: segundos de la cuenta atrás (null = sin límite)
 */
export function damageTypeChoice({ types = [], last = null, reaction = false } = {}) {
  const list = asArray(types).filter(Boolean);
  if (list.length < 2) return { type: list[0] ?? null, wait: 0, remember: false };
  if (last && list.includes(last)) return { type: last, wait: 5, remember: true };
  return { type: list[0], wait: reaction ? 10 : null, remember: false };
}

/* ======================= 25: empujones ======================= */

/** Texto del chat cuando un efecto que empuja no mueve a nadie. */
export const pushSkippedText = (name, why) => `${name}: ${why === "save" ? "salva: no se mueve" : why === "size" ? "demasiado grande: no se mueve" : "no se mueve"}.`;
