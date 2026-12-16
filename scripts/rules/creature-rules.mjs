// v1.1.15, lote 1 – reglas puras de los rasgos de criatura que tocan las tiradas y el daño recibido. Sin Foundry: se prueban en Node.
// Un rasgo se reconoce por su identificador del compendio y, si no lo trae, por su texto ORIGINAL en inglés; nunca por el nombre traducido.

const lc = (v) => String(v ?? "").toLowerCase();
const strip = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&Reference\[([^\]\s]*)[^\]]*\](?:\{([^}]*)\})?/gi, (_, a, b) => b ?? a)
  .replace(/\[\[lookup @name[^\]]*\]+(?:\{[^}]*\})?/gi, "X").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

/** Texto original en inglés de un objeto (el de Babele si la ficha está traducida). */
export function originalText(item = {}) {
  const bp = item.flags?.babele?.originalPayload ?? {};
  const t = typeof bp.description === "string" ? bp.description : bp.description?.value ?? bp.system?.description?.value;
  return strip(t ?? item.system?.description?.value ?? "");
}

/**
 * Rasgos de una criatura. items: [{ identifier, text }] (texto original).
 * @returns {{ magicResistance, magicImmunity, evasion, sun: null|"attacks"|"all", brightLight, bloodied: null|"attacks"|"all", bloodFrenzy, blurred, aura: number, fortitude, absorb: string[], heads: boolean }}
 */
export function creatureTraits(items = []) {
  const out = { magicResistance: false, magicImmunity: false, evasion: false, sun: null, brightLight: false, bloodied: null, bloodFrenzy: false, blurred: false, aura: 0, fortitude: false, absorb: [], heads: false };
  for (const { identifier, text, size } of items) {
    const id = lc(identifier), t = String(text ?? "");
    if (id === "magic-resistance" || /has advantage on saving throws against spells and other magical effects/i.test(t)) out.magicResistance = true;
    if (id === "greater-magic-resistance" || /automatically succeeds on saving throws against spells/i.test(t)) out.magicImmunity = true;
    if (/dexterity saving throw to take only half damage, .* instead takes no damage/i.test(t)) out.evasion = true;
    if (/^while in sunlight, .*disadvantage/i.test(t)) out.sun = /d20 tests/i.test(t) ? "all" : "attacks";
    if (/^while in bright light, .*disadvantage on attack rolls/i.test(t)) out.brightLight = true;
    if (/^while bloodied, .*advantage on attack rolls/i.test(t)) out.bloodied = /saving throws/i.test(t) ? "all" : "attacks";
    if (/has advantage on attack rolls against any creature that doesn't have all its hit points/i.test(t)) out.bloodFrenzy = true;
    if (/^attack rolls against .* are made with disadvantage unless .* incapacitated condition/i.test(t)) out.blurred = true;
    if (/emanation originating from .*allies have advantage on attack rolls and saving throws/i.test(t)) out.aura = Number(size) || 10;
    if (id === "undead-fortitude" || /if damage reduces .* to 0 hit points, it makes a constitution saving throw/i.test(t)) out.fortitude = true;
    const ab = /^whenever .* is subjected to ([a-z]+) damage, it .*regains a number of hit points/i.exec(t);
    if (ab) out.absorb.push(lc(ab[1]));
    if (id === "multiple-heads") out.heads = true;
  }
  return out;
}

/** Ventaja y desventaja de un ataque por los rasgos de quien ataca y de quien lo recibe. a, d: datos de cada uno. */
export function traitAttackEdge({ attacker = {}, target = {} } = {}) {
  const out = { advantage: false, disadvantage: false, why: [] };
  const a = attacker.traits ?? {}, d = target.traits ?? {};
  const adv = (w) => { out.advantage = true; out.why.push(w); }, dis = (w) => { out.disadvantage = true; out.why.push(w); };
  if (a.sun && attacker.inSun) dis(`${attacker.name} a pleno sol`);
  if (a.brightLight && attacker.inBright) dis(`${attacker.name} en luz brillante`);
  if (a.bloodied && attacker.bloodied) adv(`${attacker.name} ensangrentado`);
  if (a.bloodFrenzy && target.hurt) adv(`${target.name} herido (frenesí de sangre)`);
  if (attacker.auraBy) adv(`aura de autoridad de ${attacker.auraBy}`);
  if (attacker.penalty?.attack || (attacker.penalty?.str && attacker.ability === "str")) dis(`${attacker.name}: ${attacker.penalty.name ?? "debilitado"}`);
  if (d.blurred && !target.incapacitated) dis(`${target.name} tiene la forma borrosa`);
  return out;
}

/** Ventaja y desventaja de una salvación. who: { traits, bloodied, inSun, auraBy, penalty }. magic: conjuro o efecto mágico. */
export function traitSaveEdge(who = {}, { ability = "", magic = false } = {}) {
  const t = who.traits ?? {}, why = [];
  let advantage = false, disadvantage = false;
  if (magic && t.magicResistance) { advantage = true; why.push("Resistencia mágica"); }
  if (t.bloodied === "all" && who.bloodied) { advantage = true; why.push("ensangrentado"); }
  if (who.auraBy) { advantage = true; why.push(`aura de autoridad de ${who.auraBy}`); }
  if (t.sun === "all" && who.inSun) { disadvantage = true; why.push("a pleno sol"); }
  if (who.penalty?.str && ability === "str") { disadvantage = true; why.push(who.penalty.name ?? "debilitado"); }
  return { advantage, disadvantage, why, auto: magic && !!t.magicImmunity };
}

/** Parte del daño que se recibe tras una salvación, contando Evasión (solo Destreza y «mitad si salva»). */
export function saveMultiplier({ success = false, onSave = "half", ability = "", evasion = false } = {}) {
  if (evasion && ability === "dex" && onSave === "half") return success ? 0 : 0.5;
  if (!success) return 1;
  return onSave === "full" ? 1 : onSave === "none" ? 0 : 0.5;
}

/* ---------- T3: ataques que cambian con la situación ---------- */

/** Condición de una frase («the target is Bloodied», «with Advantage if…») → clave, o null si no se entiende. */
export function conditionKey(text = "") {
  const t = lc(strip(text));
  if (/not bloodied/.test(t)) return "self-not-bloodied";
  if (/target is bloodied/.test(t)) return "target-bloodied";
  if (/\bis bloodied/.test(t)) return "self-bloodied";
  if (/target is grappled by/.test(t)) return "target-grappled";
  if (/target doesn't have all its hit point/.test(t)) return "target-hurt";
  if (/first round of each combat/.test(t)) return "first-round";
  if (/had advantage/.test(t)) return "advantage";
  return null;
}

/** «with Advantage if…»: condición que da ventaja a este ataque (en los datos de la actividad), o null. */
export function advantageCondition(activity = {}) {
  const c = strip(activity.activation?.condition);
  return /^with advantage\b/i.test(c) ? conditionKey(c) : null;
}

/**
 * Ataques del mismo objeto que solo se usan en una situación («or DMG if the target is Bloodied», «plus 1d4 if the attack roll had
 * Advantage»). activities: [{ id, type, name, activation }]. Devuelve Map id → condición; vacío si el objeto no tiene variantes.
 */
export function attackVariants(activities = [], text = "") {
  const atk = activities.filter((a) => a.type === "attack"), out = new Map();
  if (atk.length < 2) return out;
  const t = strip(text);
  for (const a of atk.slice(1)) {
    const own = strip(a.activation?.condition);
    const clause = /\bdamage if .*$/i.exec(t)?.[0] ?? "";
    const key = own && !/^with advantage/i.test(own) ? conditionKey(own) : conditionKey(clause);
    if (key) out.set(a.id ?? a._id, key);
  }
  return out;
}

/** ¿Se cumple? facts: { targetBloodied, selfBloodied, targetGrappled, targetHurt, round, advantage }. */
export function conditionMet(key, f = {}) {
  switch (key) {
    case "target-bloodied": return !!f.targetBloodied;
    case "self-bloodied": return !!f.selfBloodied;
    case "self-not-bloodied": return !f.selfBloodied;
    case "target-grappled": return !!f.targetGrappled;
    case "target-hurt": return !!f.targetHurt;
    case "first-round": return Number(f.round) === 1;
    case "advantage": return !!f.advantage;
    default: return false;
  }
}

/* ---------- T4: penalizadores y marcas al impactar ---------- */

/** Penalizador que deja el efecto de un rasgo: { attack, check, str, damageDie } o null. */
export function penaltyOfText(text = "") {
  const t = strip(text);
  const weak = /disadvantage on strength-based d20 tests and subtracts \d+ \(\[\[\/r ([^\]]+)\]\]\) from its damage rolls/i.exec(t);
  if (weak) return { str: true, damageDie: weak[1].trim() };
  if (/while deafened, the target also has disadvantage on ability checks and attack rolls/i.test(t)) return { attack: true, check: true };
  return null;
}

/** Marca que deja un impacto: { bearer: "target"|"self", mark } con la forma de las marcas de v111, o null. */
export function hitMarkOfText(text = "") {
  const t = strip(text);
  if (/the next attack roll made against the target before the start of .* next turn has advantage/i.test(t))
    return { bearer: "target", mark: { mode: "advantage", on: "attacked", by: "any", uses: 1, until: { event: "turnStart", of: "source" } } };
  if (/has disadvantage on the next attack roll it makes before the end of its next turn/i.test(t))
    return { bearer: "target", mark: { mode: "disadvantage", on: "attack", by: "any", uses: 1, until: { event: "turnEnd", of: "self", first: "next" } } };
  if (/has advantage on the next attack roll it makes before the end of this turn/i.test(t))
    return { bearer: "self", mark: { mode: "advantage", on: "attack", by: "any", uses: 1, until: { event: "turnEnd", of: "self", first: "this" } } };
  return null;
}

/** Grito de guerra: PG temporales y ventaja hasta su siguiente turno. */
export const isWarCry = (text = "") => /gains .* and has advantage on attack rolls until the start of .* next turn/i.test(strip(text));

/** «The target dies if it is reduced to 0 Hit Points by this attack» (Boca balbuceante, Momia). */
export const killsAtZero = (text = "") => /(?:the target|a creature) dies (?:and turns to dust )?if (?:it is )?reduced to 0 hit points by this attack/i.test(strip(text));

/* ---------- P1: daño recibido ---------- */

/** Fortaleza de no muerto: { save, dc } (no con daño radiante ni de un crítico). */
export function fortitudeCheck({ amount = 0, types = [], critical = false } = {}) {
  if (critical) return { save: false, why: "golpe crítico" };
  if (types.includes("radiant")) return { save: false, why: "daño radiante" };
  return { save: true, dc: 5 + Math.max(0, Math.floor(amount)) };
}

/** Cabezas de la Hidra. s: { heads, died, fire, turn, taken }. Daño recibido en el turno `turn`. */
export function headsAfterDamage(s = {}, { amount = 0, fire = false, turn = "" } = {}) {
  const n = { heads: s.heads ?? 5, died: s.died ?? 0, fire: !!s.fire || (fire && amount > 0), turn, taken: (s.turn === turn ? s.taken ?? 0 : 0) + Math.max(0, amount), lost: false };
  const before = n.taken - Math.max(0, amount);
  if (before < 25 && n.taken >= 25 && n.heads > 0) { n.heads -= 1; n.died += 1; n.lost = true; }
  return n;
}
/** Fin de su turno: dos cabezas por cada una perdida desde su último turno, salvo que haya recibido fuego. */
export function headsAtTurnEnd(s = {}) {
  const grow = s.heads > 0 && s.died > 0 && !s.fire ? 2 * s.died : 0;
  return { ...s, heads: (s.heads ?? 5) + grow, died: 0, fire: false, grew: grow, heal: grow ? 20 : 0 };
}
