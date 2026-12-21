// v1.1.1: reglas puras (Node) de la 1.1.1. Todas por la CARACTERÍSTICA del objeto, efecto o rasgo (datos de dnd5e, DAE,
// Midi o la descripción), nunca por el nombre del objeto (principio del usuario, 30/11).

const plain = (html) => String(html ?? "")
  .replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, (m, label) => label ?? m.replace(/[[\]/]/g, " "))
  .replace(/&Reference\[([^\]]*)\]/gi, "$1")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
export const plainText = plain;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const asArray = (v) => (v instanceof Set ? [...v] : Array.isArray(v) ? v : v == null ? [] : [v]);

/* =========================================================================================================
 * Punto 19: estados no apilables (deduplicar al crear, quitar entero al levantarse o soltarse)
 * ========================================================================================================= */

/**
 * Estados que no se deduplican. v1.1.19 (#3): tampoco la concentración. dnd5e crea la nueva ANTES de borrar la antigua
 * (`Activity#use`: beginConcentrating, endConcentration): si se impedía crearla, el PJ se quedaba sin ninguna.
 */
export const STACKABLE_STATUSES = new Set(["exhaustion", "concentrating"]);

/**
 * ¿Se crea un efecto nuevo? newStatuses: estados que aporta; hasChanges: si trae cambios propios (bonos, flags…);
 * existing: estados que el actor ya tiene. Devuelve { create, strip: [estados a quitar del efecto nuevo], why }.
 */
export function dedupDecision({ newStatuses = [], hasChanges = false, existing = [] } = {}) {
  const st = asArray(newStatuses).filter((s) => s && !STACKABLE_STATUSES.has(s));
  if (!st.length) return { create: true, strip: [], why: null };
  const have = new Set(asArray(existing));
  const dup = st.filter((s) => have.has(s));
  if (!dup.length) return { create: true, strip: [], why: null };
  if (!hasChanges && dup.length === st.length) return { create: false, strip: dup, why: `ya tiene ${dup.join(", ")}` };
  return { create: true, strip: dup, why: `estado repetido quitado del efecto: ${dup.join(", ")}` };
}

/**
 * Plan para quitar un estado entero: effects = [{ id, statuses, changes, standard? }]. Los efectos que solo aportan el
 * estado se borran; a los que traen más cosas (cambios u otros estados) se les quita solo ese estado.
 * v1.1.10 (#4, log del 12/12 23:09–23:17): el efecto estándar del estado («Derribado» de `toggleStatusEffect`, con los
 * cambios de desventaja que le pone Midi/DAE) se borra siempre (`standard: true`); antes se desnudaba y la desventaja
 * seguía (6 de 7 ataques de Ruvana con desventaja tras levantarse).
 */
export function statusRemovalPlan(effects = [], status) {
  const out = [];
  for (const e of effects) {
    const st = asArray(e.statuses);
    if (!st.includes(status)) continue;
    const rest = st.filter((s) => s !== status);
    const changes = asArray(e.changes).length;
    if (e.standard && !rest.length) out.push({ id: e.id, action: "delete" });
    else if (!changes && !rest.length) out.push({ id: e.id, action: "delete" });
    else out.push({ id: e.id, action: "strip", statuses: rest });
  }
  return out;
}

/* =========================================================================================================
 * Punto 30.1 / 17: inmunidades a estados (traits.ci, también valores personalizados como "Sleep") y rasgos de texto
 * ========================================================================================================= */

const CONDITION_ALIASES = {
  sleep: ["sleep", "sleeping", "asleep", "dormido", "dormida", "durmiendo", "sueno", "sueño", "dormir"],
  charmed: ["charmed", "hechizado", "hechizada", "encantado"],
  frightened: ["frightened", "asustado", "asustada", "aterrado"],
  poisoned: ["poisoned", "envenenado", "envenenada"],
  paralyzed: ["paralyzed", "paralizado", "paralizada"],
  stunned: ["stunned", "aturdido", "aturdida"],
  prone: ["prone", "derribado", "derribada"],
  grappled: ["grappled", "agarrado", "agarrada"],
  restrained: ["restrained", "apresado", "apresada", "neutralizado"],
  blinded: ["blinded", "cegado", "cegada"],
  deafened: ["deafened", "ensordecido", "ensordecida"],
  petrified: ["petrified", "petrificado", "petrificada"],
  incapacitated: ["incapacitated", "incapacitado", "incapacitada"],
  unconscious: ["unconscious", "inconsciente"],
  exhaustion: ["exhaustion", "agotamiento", "cansancio"],
  invisible: ["invisible"]
};
const ALIAS_INDEX = new Map(Object.entries(CONDITION_ALIASES).flatMap(([k, arr]) => arr.map((a) => [norm(a), k])));
export const canonicalCondition = (s) => ALIAS_INDEX.get(norm(s)) ?? norm(s);

/** Inmunidades de un actor a estados: ci = system.traits.ci ({ value: Set|[], custom: "Sleep; ..." }) + rasgos de texto. */
export function conditionImmunities(ci = {}, featureTexts = []) {
  const out = new Set();
  for (const v of asArray(ci?.value)) out.add(canonicalCondition(v));
  for (const c of String(ci?.custom ?? "").split(/[;,]/)) if (c.trim()) out.add(canonicalCondition(c));
  for (const t of featureTexts) for (const r of traitRulesFromText(t)) if (r.kind === "immune") out.add(r.condition);
  return out;
}

/** ¿El efecto duerme? Por estado (sleeping) o porque su nombre o el del conjuro hablan de dormir. */
export function effectSleeps({ statuses = [], name = "", sourceName = "" } = {}) {
  const st = asArray(statuses);
  if (st.includes("sleeping") || st.includes("sleep")) return true;
  const txt = norm(`${name} ${sourceName}`);
  return /\b(sleep|sleeping|asleep|dormido|dormida|durmiendo|dormir)\b/.test(txt) && (st.includes("unconscious") || st.includes("incapacitated") || !st.length);
}

/**
 * ¿Bloquea una inmunidad este efecto? immunities: Set de conditionImmunities. Devuelve { blocked, condition } o null.
 * Los efectos de dormir los bloquea la inmunidad "sleep" (Ascendencia feérica, Trance élfico…).
 */
export function immunityBlocks(immunities, { statuses = [], name = "", sourceName = "" } = {}) {
  const imm = immunities instanceof Set ? immunities : new Set(asArray(immunities).map(canonicalCondition));
  if (!imm.size) return null;
  if (imm.has("sleep") && effectSleeps({ statuses, name, sourceName })) return { blocked: true, condition: "sleep" };
  for (const s of asArray(statuses)) {
    const c = canonicalCondition(s);
    if (c !== "incapacitated" && imm.has(c)) return { blocked: true, condition: c };
    if (c === "incapacitated" && imm.has("incapacitated")) return { blocked: true, condition: c };
  }
  return null;
}

/** Rasgos de la descripción (punto 30.2): inmunidades y ventajas en salvaciones contra un estado. */
export function traitRulesFromText(html) {
  const t = plain(html).toLowerCase();
  const out = [];
  if (/magic can'?t put (you|it|them) to sleep|la magia no puede (dormirte|dormirlo|dormirla|hacerte dormir)/.test(t)) out.push({ kind: "immune", condition: "sleep", magicOnly: true });
  const reEn = /advantage on saving throws (?:you make )?(?:against|to avoid or end) (?:being |the )?(charmed|frightened|poisoned|paralyzed|stunned|prone|grappled|restrained|blinded|deafened|petrified)/g;
  const reEs = /ventaja en (?:las )?(?:tiradas de )?salvaci[oó]n(?:es)? (?:contra|para evitar|para no) (?:ser |quedar |estar )?(hechizad[oa]|asustad[oa]|envenenad[oa]|paralizad[oa]|aturdid[oa]|derribad[oa]|agarrad[oa]|apresad[oa]|cegad[oa]|ensordecid[oa]|petrificad[oa])/g;
  let m;
  while ((m = reEn.exec(t))) out.push({ kind: "saveAdv", condition: canonicalCondition(m[1]) });
  while ((m = reEs.exec(t))) out.push({ kind: "saveAdv", condition: canonicalCondition(m[1]) });
  return out;
}

/** ¿Ventaja en esta salvación por un rasgo? rules: de traitRulesFromText; conditions: estados que aplica el efecto. */
export function saveAdvantageFor(rules = [], conditions = []) {
  const want = new Set(asArray(conditions).map(canonicalCondition));
  const hit = rules.find((r) => r.kind === "saveAdv" && want.has(r.condition));
  return hit ? { advantage: true, condition: hit.condition } : null;
}

/* =========================================================================================================
 * Punto 1: marcas de ventaja / desventaja y motor de caducidad (sin Times Up)
 * ========================================================================================================= */

/**
 * Marca: { mode: "advantage"|"disadvantage", on: "attacked"|"attack"|"save", by: "any"|"source"|"allies",
 *          uses: n|null, until: { event: "turnStart"|"turnEnd"|"rounds"|"concentration", of: "source"|"self", rounds } }
 */
const EDGE_PATTERNS = [
  // Saeta guiada: "the next attack roll made against it before the end of your next turn has Advantage"
  { re: /the next attack roll (?:made )?against (?:it|the target|that target)[^.]*?has advantage/, mark: { mode: "advantage", on: "attacked", by: "any", uses: 1, until: { event: "turnEnd", of: "source" } } },
  { re: /la siguiente tirada de ataque (?:que se haga |realizada )?contra (?:[eé]l|ella|el objetivo|esa criatura)[^.]*?tiene ventaja/, mark: { mode: "advantage", on: "attacked", by: "any", uses: 1, until: { event: "turnEnd", of: "source" } } },
  // Fuego feérico: "attack rolls against it have Advantage" (mientras dure)
  { re: /attack rolls against (?:it|the target|that creature|any affected creature)[^.]*?have advantage/, mark: { mode: "advantage", on: "attacked", by: "any", uses: null, until: { event: "concentration" } } },
  { re: /las tiradas de ataque contra (?:[eé]l|ella|esa criatura|cualquier criatura afectada)[^.]*?tienen ventaja/, mark: { mode: "advantage", on: "attacked", by: "any", uses: null, until: { event: "concentration" } } },
  // Esquivar / Blur: "attack rolls against you have Disadvantage"
  { re: /attack rolls against you have disadvantage/, mark: { mode: "disadvantage", on: "attacked", by: "any", uses: null, until: { event: "turnStart", of: "self" } } },
  { re: /las tiradas de ataque contra ti tienen desventaja/, mark: { mode: "disadvantage", on: "attacked", by: "any", uses: null, until: { event: "turnStart", of: "self" } } },
  // Debilitar: "has Disadvantage on its next attack roll"
  { re: /(?:has|have) disadvantage on (?:its|their|the) next attack roll/, mark: { mode: "disadvantage", on: "attack", by: "any", uses: 1, until: { event: "turnStart", of: "source" } } },
  { re: /tiene desventaja en (?:su|la) (?:siguiente|pr[oó]xima) tirada de ataque/, mark: { mode: "disadvantage", on: "attack", by: "any", uses: 1, until: { event: "turnStart", of: "source" } } },
  // Hostigar: "Advantage on your next attack roll against that creature"
  { re: /advantage on your next attack roll against (?:that|the) creature/, mark: { mode: "advantage", on: "attacked", by: "source", uses: 1, until: { event: "turnEnd", of: "source", rounds: 1 } } },
  { re: /ventaja en tu (?:siguiente|pr[oó]xima) tirada de ataque contra (?:esa|la) criatura/, mark: { mode: "advantage", on: "attacked", by: "source", uses: 1, until: { event: "turnEnd", of: "source", rounds: 1 } } }
];

/** Marca leída de la descripción del objeto o conjuro de origen. null si no hay. */
export function edgeFromText(html) {
  const t = plain(html).toLowerCase();
  for (const p of EDGE_PATTERNS) if (p.re.test(t)) return structuredClone(p.mark);
  return null;
}

const MIDI_GRANTS = /^flags\.midi-qol\.grants\.(advantage|disadvantage)\.attack\./;
const MIDI_SELF = /^flags\.midi-qol\.(advantage|disadvantage)\.attack\./;
/** ¿El efecto ya trae la ventaja o desventaja en sus datos (flags de Midi)? */
export function effectHasEdgeData(changes = []) {
  return asArray(changes).some((c) => MIDI_GRANTS.test(c?.key ?? "") || MIDI_SELF.test(c?.key ?? ""));
}

/** Cambios de Midi equivalentes a una marca (para que Midi la aplique cuando resuelve el ataque). */
export function midiChangesFor(mark) {
  if (!mark) return [];
  const mode = mark.mode === "disadvantage" ? "disadvantage" : "advantage";
  if (mark.on === "attacked" && mark.by !== "source") return [{ key: `flags.midi-qol.grants.${mode}.attack.all`, mode: 0, value: "1", priority: 20 }];
  if (mark.on === "attack") return [{ key: `flags.midi-qol.${mode}.attack.all`, mode: 0, value: "1", priority: 20 }];
  return [];
}

/**
 * Marcas que afectan a un ataque. marks: [{ id, mark, bearerId, sourceId, name }]. attackerId / targetId: ids de token.
 * Devuelve { advantage, disadvantage, why: [], consume: [ids que se gastan] }.
 */
export function edgeForAttack(marks = [], { attackerId, targetId, alliesOfSource = null } = {}) {
  const out = { advantage: false, disadvantage: false, why: [], consume: [] };
  for (const m of marks) {
    const k = m.mark;
    if (!k) continue;
    let applies = false;
    if (k.on === "attacked" && m.bearerId === targetId) {
      applies = k.by === "any" || (k.by === "source" && m.sourceId === attackerId) || (k.by === "allies" && (alliesOfSource?.has?.(attackerId) ?? true));
    } else if (k.on === "attack" && m.bearerId === attackerId) applies = true;
    if (!applies) continue;
    if (k.mode === "advantage") out.advantage = true; else out.disadvantage = true;
    out.why.push(m.name ?? (k.mode === "advantage" ? "ventaja (marca)" : "desventaja (marca)"));
    if (Number(k.uses) > 0) out.consume.push(m.id);
  }
  return out;
}

/**
 * Caducidad. info: { specialDuration: [...] (DAE), mark (opcional), durationRounds, expiry ("turnStart"|"turnEnd"),
 * startRound, bearerId, sourceId, concentrationOf }. ev: { type, actorId/tokenId, round, attackerId, targetId, hit }.
 * Tipos de ev: turnStart, turnEnd (del token tokenId), attacked (targetId), attack (attackerId), damaged (targetId),
 * save (tokenId), concentrationEnded (sourceId). Devuelve el motivo (texto) si caduca, o null.
 */
export function expiryReason(info = {}, ev = {}) {
  const sd = asArray(info.specialDuration);
  const k = info.mark ?? null;
  const self = info.bearerId, src = info.sourceId;
  const round = Number(ev.round) || 0, start = Number(info.startRound) || 0;
  switch (ev.type) {
    case "attacked":
      if (ev.targetId !== self) return null;
      if (sd.includes("isAttacked")) return "le han atacado (isAttacked)";
      if (sd.includes("isHit") && ev.hit) return "le han impactado (isHit)";
      return null;
    case "attack":
      if (ev.attackerId !== self) return null;
      if (sd.includes("1Attack")) return "ha atacado (1Attack)";
      if (sd.includes("1Hit") && ev.hit) return "ha impactado (1Hit)";
      // v1.1.15: «1Hit:mwak», «1Attack:rsak»… (antes los caducaba Midi).
      if (ev.actionType && sd.includes(`1Attack:${ev.actionType}`)) return `ha atacado (1Attack:${ev.actionType})`;
      if (ev.hit && ev.actionType && sd.includes(`1Hit:${ev.actionType}`)) return `ha impactado (1Hit:${ev.actionType})`;
      return null;
    case "damaged":
      return ev.targetId === self && sd.includes("isDamaged") ? "ha recibido daño (isDamaged)" : null;
    case "save":
      return ev.tokenId === self && sd.includes("isSave") ? "ha hecho una salvación (isSave)" : null;
    case "concentrationEnded":
      if (k?.until?.event === "concentration" && ev.sourceId === src) return "terminó la concentración";
      return null;
    case "turnStart":
    case "turnEnd": {
      const who = ev.tokenId;
      const isStart = ev.type === "turnStart";
      // DAE: turnStart / turnEnd (del portador) y turnStartSource / turnEndSource (del origen).
      if (who === self && sd.includes(isStart ? "turnStart" : "turnEnd") && round > start) return `${isStart ? "inicio" : "fin"} de su turno`;
      // turnEndSource: al terminar el turno del origen (también el turno en que se creó); turnStartSource: en su siguiente turno.
      if (who === src && sd.includes(isStart ? "turnStartSource" : "turnEndSource") && (isStart ? round > start : round >= start)) return `${isStart ? "inicio" : "fin"} del turno del origen`;
      // Marca del módulo.
      const u = k?.until;
      if (u && (u.event === "turnStart" || u.event === "turnEnd") && (u.event === ev.type)) {
        const ofId = u.of === "self" ? self : src;
        // v1.1.15: «hasta el final de su próximo turno» / «de este turno»: el primer fin de turno, aunque sea en la misma ronda.
        if (u.first && who === ofId && (u.first === "this" || u.madeIn !== who || round > start)) return "fin del turno de su portador";
        if (!u.first && who === ofId && round > start) return `${isStart ? "inicio" : "fin"} del turno de ${u.of === "self" ? "su portador" : "quien la puso"}`;
      }
      // Duración en rondas con expiry (dnd5e).
      const dr = Number(info.durationRounds) || 0;
      const exp = info.expiry ?? (k?.until?.rounds ? (k.until.event === "turnStart" ? "turnStart" : "turnEnd") : null);
      const rounds = dr || Number(k?.until?.rounds) || 0;
      const anchor = info.expiryOf === "source" ? src : info.expiryOf === "self" ? self : (src ?? self);
      if (rounds && exp === ev.type && who === anchor && round >= start + rounds) return `${rounds} ronda(s) cumplidas`;
      return null;
    }
    default:
      return null;
  }
}

/* =========================================================================================================
 * Punto 7: cobertura (SRD 5.2.1; rejilla: esquina del atacante → esquinas del objetivo)
 * ========================================================================================================= */

/**
 * corners: por cada esquina del atacante, { wall: líneas cortadas por muros, creature: líneas cortadas solo por
 * criaturas, total: líneas trazadas (4) }. Se usa la esquina más favorable al atacante. Devuelve
 * { level: "none"|"half"|"threeQuarters"|"total", ac: 0|2|5|null }.
 */
export function coverFromCorners(corners = []) {
  const RANK = { none: 0, half: 1, threeQuarters: 2, total: 3 };
  let best = null;
  for (const c of corners) {
    const total = Number(c.total) || 4;
    const wall = Number(c.wall) || 0, creature = Number(c.creature) || 0;
    let level = "none";
    if (wall >= total) level = "total";
    else if (wall >= 3) level = "threeQuarters";
    else if (wall >= 1 || creature >= 1) level = "half";
    if (!best || RANK[level] < RANK[best]) best = level;
    if (best === "none") break;
  }
  best ??= "none";
  return { level: best, ac: best === "half" ? 2 : best === "threeQuarters" ? 5 : best === "total" ? null : 0 };
}
export const COVER_ES = { none: "sin cobertura", half: "cobertura media", threeQuarters: "cobertura de tres cuartos", total: "cobertura total" };

/* =========================================================================================================
 * Punto 28: validar el rol de movimiento que propone el LLM
 * ========================================================================================================= */

/** role: el que pide el LLM; best: { mode, rangeFt }; guard; speedFt; targetInReach (ya tiene un objetivo a su alcance). */
export function validateLlmRole({ llmRole = null, best = null, guard = false, speedFt = 30, targetInReach = false } = {}) {
  const fromSheet = !(Number(speedFt) > 0) || guard ? "quieto" : best && best.mode === "ranged" && (Number(best.rangeFt) || 0) > 10 ? "distancia" : "cuerpo";
  const asked = { acercarse: "cuerpo", flanquear: "cuerpo" }[llmRole] ?? llmRole;
  if (!["cuerpo", "distancia", "quieto", "huir"].includes(asked)) return { role: fromSheet, corrected: false };
  if (asked === "quieto" && !(fromSheet === "quieto" || targetInReach)) return { role: fromSheet, corrected: true, asked: llmRole, why: "quieto solo para guardianes o con un objetivo a su alcance" };
  if (asked === "distancia" && fromSheet !== "distancia") return { role: fromSheet, corrected: true, asked: llmRole, why: "su mejor opción no es a distancia" };
  return { role: llmRole === "flanquear" ? "cuerpo" : asked, corrected: false };
}

/* =========================================================================================================
 * Punto 20: rasgos "al morir" (Estallido mortal, Death Throes…)
 * ========================================================================================================= */

export function isDeathTrait({ activationType = "", name = "", description = "", itemType = "feat" } = {}) {
  if (itemType === "weapon" || itemType === "spell") return false;
  if (activationType && !["", "special", "none"].includes(activationType)) return false;
  const t = norm(`${name} ${plain(description)}`);
  return /\b(when (it|the [a-z ]+) dies|dies,? it explodes|explodes|death burst|death throes|al morir|cuando muere|estallido mortal|estertores|explota)\b/.test(t);
}

/* =========================================================================================================
 * Punto 15 / 29: efectos alternativos (Hex) y mover la marca
 * ========================================================================================================= */

/**
 * Grupos de efectos alternativos: mismos nombres con la misma raíz y distinto sufijo ("Hexed - Strength",
 * "Hexed - Dexterity"…). names: [{ id, name }]. Devuelve [{ root, options: [{ id, name, label }] }] con 2+ opciones.
 */
export function alternativeEffectGroups(effects = []) {
  const groups = new Map();
  for (const e of effects) {
    const m = String(e.name ?? "").match(/^(.+?)\s*[-–—:]\s*(.+)$/);
    if (!m) continue;
    const root = m[1].trim();
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push({ id: e.id, name: e.name, label: m[2].trim() });
  }
  return [...groups.entries()].filter(([, opts]) => opts.length >= 2).map(([root, options]) => ({ root, options }));
}

const ABILITY_ES = { strength: "Fuerza", dexterity: "Destreza", constitution: "Constitución", intelligence: "Inteligencia", wisdom: "Sabiduría", charisma: "Carisma" };
export const optionLabelEs = (label) => ABILITY_ES[norm(label)] ?? label;

/* =========================================================================================================
 * Punto 27: multiataque "y usa X", corrosión y acciones de utilidad
 * ========================================================================================================= */

/** Pasos "uses «id»" / "usa «id»" de un texto de multiataque ya con «id». Devuelve ids en orden de aparición. */
export function multiattackUses(text) {
  const out = [];
  const re = /(?:\buses?\b|\busa(?:r)?\b|\butiliza\b)\s+(?:its\s+|su\s+|sus\s+)?«([^»?]+)»/giu;
  let m;
  while ((m = re.exec(String(text ?? "")))) out.push(m[1]);
  return out;
}

/** ¿La descripción corroe objetos? Devuelve { target: "armor"|"weapon"|"any", nonmagical: true } o null. */
export function corrosionFromText(html) {
  const t = plain(html).toLowerCase();
  if (!/\b(corrodes?|corroded|rusts?|corroe|oxida|herrumbre)\b/.test(t)) return null;
  const armor = /\barmou?r|shield|armadura|escudo\b/.test(t);
  const weapon = /\bweapon|arma\b/.test(t);
  return { target: armor && !weapon ? "armor" : weapon && !armor ? "weapon" : "any", nonmagical: !/\bmagic(al)? (armor|weapon)s? (are|is) also\b/.test(t) };
}

/** Acciones de utilidad de la IA: Invisibilidad, Esconderse, Retirada, cambiar de forma. */
export function utilityKind({ name = "", identifier = "", description = "", statuses = [] } = {}) {
  const t = norm(`${name} ${identifier}`);
  const d = norm(plain(description));
  if (asArray(statuses).includes("invisible") || /\binvisib/.test(t)) return "invisibility";
  if (/\b(hide|esconderse|ocultarse)\b/.test(t)) return "hide";
  if (/\b(disengage|retirada|retirarse|destrabarse)\b/.test(t)) return "disengage";
  if (/\b(shape-?shift|change shape|cambiar de forma|metamorfosis)\b/.test(t) || /\bshape-?shifts? into\b/.test(d)) return "shapeshift";
  return null;
}

/** Regla simple (aceptada por el usuario 01/12): Int ≥ 6 y (sin objetivo a su alcance o PG ≤ 50 %). */
export function shouldUseUtility({ int = 10, hpPct = 100, targetInReach = true, kind = null, alreadyInvisible = false } = {}) {
  if (!kind || (Number(int) || 0) < 6) return false;
  if (kind === "invisibility" && alreadyInvisible) return false;
  if (kind === "shapeshift") return false; // sin efecto de combate fiable: se registra pero no se usa
  return !targetInReach || (Number(hpPct) || 0) <= 50;
}

/* =========================================================================================================
 * Punto 3 / 30.3: daño por tipo de criatura (añadir la parte), desglose y estado del objetivo
 * ========================================================================================================= */

/** Parte de daño que hay que AÑADIR (no existe en los datos) si el objetivo es del tipo de la regla. */
export function typePartToAdd(rule, parts = [], targetType = null, damageType = null) {
  if (!rule || !targetType) return null;
  if (!rule.types.includes(String(targetType).toLowerCase())) return null;
  const normF = (f) => String(f ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "").toLowerCase();
  const have = parts.some((p) => rule.dice.includes(normF(p.formula)));
  if (have) return null;
  return { formula: rule.dice[0], type: damageType ?? rule.damageType ?? null };
}

/** Tipo de daño de la frase de la regla ("extra 1d8 radiant damage" / "1d8 de daño radiante"). */
export function damageTypeFromText(html) {
  const t = plain(html).toLowerCase();
  const map = { acid: "acid", ácido: "acid", bludgeoning: "bludgeoning", contundente: "bludgeoning", cold: "cold", frío: "cold", fire: "fire", fuego: "fire",
    force: "force", fuerza: "force", lightning: "lightning", relámpago: "lightning", necrotic: "necrotic", necrótico: "necrotic", piercing: "piercing", perforante: "piercing",
    poison: "poison", veneno: "poison", psychic: "psychic", psíquico: "psychic", radiant: "radiant", radiante: "radiant", slashing: "slashing", cortante: "slashing",
    thunder: "thunder", trueno: "thunder" };
  const m = t.match(/\d+d\d+\s+(?:de\s+da[ñn]o\s+)?([a-záéíóú]+)(?:\s+damage|\s+adicional)?/);
  return m ? map[m[1]] ?? null : null;
}

/** Estado del hostil para el chat (sin dar sus PG). */
export function hpState(value, max) {
  const v = Number(value) || 0, m = Number(max) || 0;
  if (v <= 0) return "derrotado";
  if (m && v >= m) return "ileso";
  if (m && v <= m / 2) return "ensangrentado";
  return "herido";
}

/** Línea del desglose: parts = [{ source, formula, total, type }]. */
export function breakdownLine({ attacker, target, parts = [], state = null, damageEs = {} } = {}) {
  const items = parts.map((p) => `${p.source}${p.formula ? ` ${p.formula}` : ""}${p.type ? ` ${damageEs[p.type] ?? p.type}` : ""} = ${p.total}`);
  const total = parts.reduce((s, p) => s + (Number(p.total) || 0), 0);
  return `${attacker} → ${target}: ${items.join(" · ")}${parts.length > 1 ? ` · total ${total}` : ""}${state ? ` (${state})` : ""}`;
}

/* =========================================================================================================
 * Punto 6: AO de varios PJ en el mismo movimiento
 * ========================================================================================================= */

/** exits: [{ pcId, i }] (índice de la casilla del camino donde sale de su alcance). Agrupa por índice, en orden. */
export function oaExitGroups(exits = []) {
  const by = new Map();
  for (const e of exits) if (Number.isInteger(e.i) && e.i >= 0) { if (!by.has(e.i)) by.set(e.i, []); by.get(e.i).push(e.pcId); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([i, pcIds]) => ({ i, pcIds }));
}

/* =========================================================================================================
 * Punto 8c / 26: botín garantizado y valor de los objetos
 * ========================================================================================================= */

/** Tira hasta sacar un objeto (máx. tries). draw() → { uuid?, none?, category? }. Devuelve { got, tries, discarded }. */
export async function guaranteedDraw(draw, { tries = 10 } = {}) {
  const discarded = [];
  for (let i = 1; i <= tries; i++) {
    const r = await draw();
    if (r?.uuid) return { got: r, tries: i, discarded };
    discarded.push(r?.none ?? "Nada");
  }
  return { got: null, tries, discarded };
}

const DENOM_GP = { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 };
/** Precio de un objeto en po ({ value, denomination }). null si no tiene. */
export function priceGp(price) {
  const v = Number(price?.value);
  if (!Number.isFinite(v) || v <= 0) return null;
  return Math.round(v * (DENOM_GP[price?.denomination ?? "gp"] ?? 1) * 100) / 100;
}
/** "0,5 po", "1.200 po". */
export function fmtGp(gp) {
  if (gp === null || gp === undefined) return "sin valor";
  const [i, d] = String(Math.round(gp * 100) / 100).split(".");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${int}${d ? `,${d}` : ""} po`;
}
export const RARITY_ES = { common: "común", uncommon: "poco común", rare: "raro", veryRare: "muy raro", veryrare: "muy raro", legendary: "legendario", artifact: "artefacto" };

/* =========================================================================================================
 * Punto 25: escala de dificultad de 8 escalones (E0–E7) y selector de 6 opciones
 * ========================================================================================================= */

export const STEP_LABELS = ["Muy baja", "Baja", "Moderada", "Difícil", "Muy difícil", "Extrema", "Extrema II", "Extrema III"];
/** Selector de la sala: valor guardado (compatible con 0–3 de antes) → etiqueta y desplazamiento. */
export const SELECTOR = [
  { value: -1, label: "Aprendiz", offset: -2 },
  { value: 0, label: "Baja", offset: -1 },
  { value: 1, label: "Moderada", offset: 0 },
  { value: 2, label: "Difícil", offset: 1 },
  { value: 3, label: "Muy difícil", offset: 2 },
  { value: 4, label: "Extremo", offset: 3 }
];
export const selectorOf = (v) => SELECTOR.find((s) => s.value === Number(v)) ?? null;
export const validSelector = (v) => Number.isInteger(Number(v)) && !!selectorOf(v);
/** Código de región (0–3, o desplazado: −2…6) → escalón E0–E7. */
export const stepOfCode = (code) => Math.min(7, Math.max(0, Math.round(Number(code) || 0) + 1));
/** Presupuesto por PJ del escalón. row: [baja, moderada, alta] de la tabla 2024. */
export function stepBudget(row, step, veryHardFactor = 1.5) {
  const [low, mod, high] = row;
  const f = [low * 0.5, low, mod, high, high * (Number(veryHardFactor) || 1.5), high * 2, high * 2.5, high * 3][Math.min(7, Math.max(0, step))];
  return Math.round(f);
}
/** Tope de CR por criatura en Aprendiz: nivel − 1 (−2 en SOLO), mínimo 1/4. */
export function apprenticeCrCap(level, size) {
  return Math.max(0.25, (Number(level) || 1) - (Number(size) <= 1 ? 2 : 1));
}
/** Factores de presupuesto por tamaño del grupo ("1,1,1,1,1"): factor del tamaño n (1 si no hay). */
export function partyFactor(text, size) {
  const arr = String(text ?? "").split(/[,;\s]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  return arr[Math.min(arr.length, Math.max(1, Number(size) || 1)) - 1] ?? 1;
}

/* =========================================================================================================
 * Punto 30.4: la IA y las inmunidades / vulnerabilidades al elegir
 * ========================================================================================================= */

/** Multiplicador esperado de un tipo de daño contra un objetivo. traits: { di, dr, dv } (Sets o arrays de tipos). */
export function damageMultiplier(types = [], traits = {}) {
  const ty = asArray(types);
  if (!ty.length) return 1;
  const has = (k, t) => asArray(traits?.[k]?.value ?? traits?.[k]).includes(t);
  // Varios tipos: el mejor caso para el atacante (la IA elige el ataque, no reparte el daño).
  return Math.max(...ty.map((t) => (has("di", t) ? 0 : has("dv", t) ? 2 : has("dr", t) ? 0.5 : 1)));
}

/** Sentidos del actor (5.x: senses.ranges). */
export function sensesOf(actorSystem) {
  const s = actorSystem?.attributes?.senses ?? {};
  const r = s.ranges ?? s;
  const n = (k) => Number(r?.[k]) || 0;
  return { darkvision: n("darkvision"), blindsight: n("blindsight"), truesight: n("truesight"), tremorsense: n("tremorsense") };
}

/** Sensibilidad a vibraciones: localiza si los dos tocan el suelo y está dentro del alcance. */
export function tremorsenseLocates({ rangeFt = 0, distFt = Infinity, viewerFlying = false, targetFlying = false } = {}) {
  return rangeFt > 0 && distFt <= rangeFt && !viewerFlying && !targetFlying;
}

/** Línea de rasgos defensivos de un PJ al entrar (30.6). */
export function defensesSummary({ di = [], dr = [], dv = [], ci = [], ciCustom = "", senses = {} } = {}, damageEs = {}) {
  const tr = (a) => asArray(a).map((x) => damageEs[x] ?? x).join(", ");
  const parts = [];
  if (asArray(di).length) parts.push(`inmune a ${tr(di)}`);
  if (asArray(dr).length) parts.push(`resistente a ${tr(dr)}`);
  if (asArray(dv).length) parts.push(`vulnerable a ${tr(dv)}`);
  const cis = [...asArray(ci), ...String(ciCustom ?? "").split(/[;,]/).map((x) => x.trim()).filter(Boolean)];
  if (cis.length) parts.push(`inmune a los estados: ${cis.join(", ")}`);
  const sen = Object.entries(senses).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${{ darkvision: "visión en la oscuridad", blindsight: "vista ciega", truesight: "visión verdadera", tremorsense: "sensibilidad a vibraciones" }[k] ?? k} ${v} ft`);
  if (sen.length) parts.push(sen.join(", "));
  return parts.join("; ");
}
