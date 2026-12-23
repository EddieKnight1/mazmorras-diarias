// Reglas puras de la v1.1.12 (sin Foundry): se prueban en Node (tests/v1112.test.mjs y la auditoría del compendio).
// Cada función dice su punto del backlog 1.1.12 (claude/backlog-1.1.12.md) y el origen de la regla.
//
// Principio (decisión del usuario, 16/12): el módulo tiene que poder usar TODAS las habilidades de los monstruos que pone
// en una mazmorra. Las habilidades se leen de los DATOS de la ficha (actividades de dnd5e: tipo, activación, CD, efectos,
// conjuro enlazado); el texto solo sirve para lo que no está en los datos (requisitos como «agarrado por»), y siempre el
// original en inglés antes que la traducción. La CD vacía del log del 14/12 («CD ,») salía de leer el texto traducido.

import { acReactionBonus } from "../ai/tactics.mjs";
import { isDeathTrait } from "./v111.mjs";
import { isFollowUpActivity } from "./v114.mjs";
import { conditionsFromText } from "./v112.mjs";

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v === "object" && typeof v[Symbol.iterator] === "function" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);
const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

export const AUDIT_VERSION = 2; // v1.1.13: auras y daños posteriores, fuera

/* ======================= 11: CD de una salvación por los datos ======================= */

/**
 * CD de la salvación de una actividad, solo con los datos (backlog 1.1.12 #11). En Foundry dnd5e ya la calcula en
 * `save.dc.value`; esto sirve para los datos en bruto (auditoría, compendio) y como respaldo.
 * Orden: valor calculado → número en la fórmula → CD de conjuros (cálculo «spellcasting» o «@attributes.spell.dc») →
 * 8 + modificador de la característica del cálculo + competencia (fórmula «8 + @mod + @prof» o vacía). Respaldo completo: rules/v1113.mjs (saveDcOf).
 * @param {{ dc?: { value?: number, calculation?: string, formula?: string } }} save
 * @param {{ mods?: Record<string, number>, prof?: number, spellDc?: number|null, spellAbility?: string|null }} actor
 * @returns {{ dc: number|null, from: string }}
 */
export function resolveSaveDc(save = {}, { mods = {}, prof = 2, spellDc = null, spellAbility = null, isSpell = false } = {}) {
  const dc = save?.dc ?? {};
  if (num(dc.value) > 0) return { dc: num(dc.value), from: "valor" };
  const f = String(dc.formula ?? "").trim();
  // v1.1.13: como dnd5e 6.1.2 (save-data.mjs): con «cálculo» manda la característica y la fórmula se ignora (el Aliento de
  // fuego de los dragones rojos trae un «11» que no es su CD). «initial» = conjuros en un conjuro, fórmula en lo demás.
  let calc = lc(dc.calculation);
  if (calc === "initial") calc = isSpell ? "spellcasting" : "";
  const ownSpellDc = num(spellDc) > 0 ? num(spellDc) : ABILITIES.includes(spellAbility) ? 8 + num(mods[spellAbility]) + num(prof, 2) : null;
  if (calc === "spellcasting") return ownSpellDc ? { dc: ownSpellDc, from: "CD de conjuros" } : { dc: null, from: "sin CD de conjuros" };
  if (/^\d+$/.test(f) && !calc) return Number(f) > 0 ? { dc: Number(f), from: "número" } : { dc: null, from: "CD 0" };
  if (/@attributes\.spell\.dc/.test(f) && !calc) {
    if (!ownSpellDc) return { dc: null, from: "sin CD de conjuros" };
    const v = f.replace(/@attributes\.spell\.dc/g, String(ownSpellDc)).replace(/\s/g, "");
    return /^[\d+\-]+$/.test(v) ? { dc: v.split(/(?=[+-])/).reduce((a, x) => a + Number(x), 0), from: "CD de conjuros ± N" } : { dc: ownSpellDc, from: "CD de conjuros" };
  }
  if (ABILITIES.includes(calc)) return { dc: 8 + num(mods[calc]) + num(prof, 2), from: `8 + ${calc} + comp.` };
  // Fórmula con @mod / @prof sin cálculo: @mod es el de la primera característica de la salvación (getter `ability` de dnd5e).
  if (f && /^[\d\s+\-@a-z.]+$/i.test(f) && /@(mod|prof)/i.test(f)) {
    const mod = num(mods[asArray(save?.ability)[0]]);
    const expr = f.replace(/@mod/gi, String(mod)).replace(/@prof/gi, String(num(prof, 2)));
    if (/^[\d\s+\-]+$/.test(expr)) {
      const v = expr.replace(/\s/g, "").split(/(?=[+-])/).reduce((a, x) => a + Number(x), 0);
      if (Number.isFinite(v) && v > 0) return { dc: v, from: `fórmula ${f}` };
    }
  }
  return { dc: null, from: "sin datos" };
}

/** Modificador de una puntuación de característica. */
export const abilityMod = (score) => Math.floor((num(score, 10) - 10) / 2);

/** Competencia por VD (tabla 2024). */
export function profByCr(cr) {
  const c = num(cr);
  if (c < 5) return 2;
  return Math.min(9, 2 + Math.ceil((c - 4) / 4));
}

/* ======================= 11: requisitos del objetivo en el texto ======================= */

const REQ_EN = { grappled: /\bgrappled by\b/i, charmed: /\bcharmed by\b/i, restrained: /\brestrained by\b/i, prone: /\b(?:that is|who is) prone\b|\bthat has the (?:&(?:amp;)?Reference\[)?prone\b/i, frightened: /\bfrightened of\b/i };
const REQ_ES = { grappled: /\b(?:agarrad[oa]|apresad[oa]|atrapad[oa])\b[^.]{0,30}\bpor\b/i, charmed: /\b(?:encantad[oa]|hechizad[oa])\b[^.]{0,30}\bpor\b/i, restrained: /\b(?:apresad[oa]|inmovilizad[oa]|neutralizad[oa])\b[^.]{0,30}\bpor\b/i };

/**
 * Estados que el OBJETIVO debe tener para que la habilidad se pueda usar (backlog 1.1.12 #11): «one creature Grappled by
 * the chuul» (Tentáculos paralizantes), «one creature Charmed by the succubus» (Beso drenador). Solo la primera frase (la
 * del objetivo), para no confundirlo con el efecto. Primero el original en inglés; si no hay, la traducción.
 * @param {string} originalHtml  descripción original (inglés, Babele)
 * @param {string} translatedHtml
 * @returns {string[]}
 */
export function targetRequirements(originalHtml = "", translatedHtml = "") {
  const first = (h) => plain(h).split(/(?<=\.)\s|Failure:|Fallo:|Success:|Éxito:/)[0] ?? "";
  const en = first(originalHtml);
  const out = new Set();
  if (en) { for (const [st, re] of Object.entries(REQ_EN)) if (re.test(en)) out.add(st); }
  // v1.1.13: sin original de Babele la ficha puede estar en español o en inglés (las que no tienen traducción).
  if (!out.size && !en) { const tr = first(translatedHtml); for (const REQ of [REQ_EN, REQ_ES]) for (const [st, re] of Object.entries(REQ)) if (re.test(tr)) out.add(st); }
  return [...out];
}

/** ¿Cumple el objetivo los requisitos? statuses: Set o array del actor objetivo. */
export function meetsRequirements(requires = [], statuses = []) {
  const s = new Set(asArray(statuses));
  return asArray(requires).every((st) => s.has(st));
}

/* ======================= 11: multiataque «usa A o B» ======================= */

/**
 * Pasos «usa X» de un multiataque con alternativas (backlog 1.1.12 #11): «uses «Charm» or «Draining Kiss»» → [["A","B"]].
 * El texto ya trae las referencias convertidas a «id» (parseMultiattack). Sin alternativas, grupos de uno.
 * @param {string} text
 * @returns {string[][]}
 */
export function multiattackUseGroups(text = "") {
  const out = [];
  const re = /(?:\buses?\b|\busa(?:r)?\b|\butiliza\b)\s+(?:its\s+|su\s+|sus\s+)?«([^»?]+)»((?:\s*(?:,|\bor\b|\bo\b|\bu\b)\s*(?:its\s+|su\s+)?«[^»?]+»)*)/giu;
  let m;
  while ((m = re.exec(String(text ?? "")))) {
    const ids = [m[1], ...[...String(m[2] ?? "").matchAll(/«([^»?]+)»/g)].map((x) => x[1])];
    out.push([...new Set(ids)]);
  }
  return out;
}

/** Nombre normalizado para comparar referencias [[/item X]] con el nombre original o el identificador. */
export function refMatches(ref, { name = "", originalName = "", identifier = "" } = {}) {
  const norm = (x) => String(x ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const slug = (x) => norm(x).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const r = String(ref ?? "").replace(/^\./, "").trim();
  if (!r) return false;
  return norm(name) === norm(r) || (originalName && norm(originalName) === norm(r)) || (identifier && (identifier === lc(r) || identifier === slug(r)));
}

/* ======================= 11: auditoría de habilidades ======================= */

const LEGENDARY = new Set(["legendary", "lair", "mythic"]);

/**
 * Conjuros sin efecto en un combate de la mazmorra (tabla por identificador de dnd5e; principio datos → identificador →
 * tabla). Los lanzadores del compendio los traen en «Spellcasting»: no cuentan para decidir si la criatura es jugable.
 * Los que sí hacen algo en combate (Bless, Darkness, Fly, Mirror Image, Misty Step…) quedan como no soportados y salen en
 * la auditoría para hacerlos en otra versión.
 */
export const NON_COMBAT_SPELLS = new Set(["detect-magic", "detect-evil-and-good", "detect-thoughts", "thaumaturgy", "mage-hand", "control-weather", "light",
  "plane-shift", "major-image", "minor-illusion", "disguise-self", "speak-with-animals", "speak-with-dead", "speak-with-plants", "identify", "prestidigitation",
  "locate-object", "locate-creature", "commune", "tongues", "comprehend-languages", "druidcraft", "water-breathing", "water-walk", "augury", "find-familiar",
  "unseen-servant", "create-food-and-water", "clairvoyance", "scrying", "pass-without-trace", "word-of-recall", "sending", "teleport", "teleportation-circle",
  "wish", "legend-lore", "project-image", "wind-walk", "creation", "elementalism", "dancing-lights", "longstrider", "true-seeing", "mind-blank",
  "resurrection", "raise-dead", "revivify", "gentle-repose", "lesser-restoration", "greater-restoration", "remove-curse", "mage-armor", "nondetection",
  "alter-self", "mending", "message", "gaseous-form", "etherealness", "animate-dead", "create-undead", "guidance", "spare-the-dying", "magic-mouth",
  "arcane-eye", "hallucinatory-terrain", "mirage-arcane", "seeming", "modify-memory", "geas", "zone-of-truth", "silent-image", "illusory-script",
  "shapechange", "polymorph-self", "contingency", "glyph-of-warding", "forbiddance", "hallow", "planar-binding", "gate", "demiplane"]);

/**
 * Bono a la CA de una reacción de defensa (Parada): efecto con «+N a la CA», texto con el número, o la fórmula de la
 * actividad cuando el texto dice «adds [[lookup @roll.formula]] to its AC» (compendio 2024: el número no está en el texto).
 */
export function reactionAcBonus({ activity = {}, changes = [], text = "", prof = 2 } = {}) {
  const r = acReactionBonus({ changes, text });
  if (r) return r;
  const t = plain(text).replace(/\[\[[^\]]*\]\](?:\{[^}]*\})?/g, " X ");
  if (!/\b(adds?|añade|suma)\b[^.]{0,80}\b(to its AC|a su CA)/i.test(t)) return null;
  const f = String(activity?.roll?.formula ?? "").trim();
  const n = /^\d+$/.test(f) ? Number(f) : /^@prof$/i.test(f) ? num(prof, 2) : Number(f.replace(/[^\d]/g, "")) || 0;
  const cond = String(activity?.activation?.condition ?? "");
  return n > 0 ? { bonus: n, meleeOnly: /\bmelee\b|cuerpo a cuerpo/i.test(`${t} ${cond}`) } : null;
}
const COMBAT_TYPES = new Set(["attack", "save", "damage", "heal"]);

/**
 * Veredicto de una actividad de un PNJ (backlog 1.1.12 #11): ¿la puede usar el módulo?
 *  - `ok`: el módulo la ejecuta;
 *  - `ignorable`: no hace nada en combate (cambiar de forma, telepatía, la prueba para escapar de un agarre…);
 *  - `unsupported`: hace algo en combate y el módulo no lo sabe hacer (motivo en `why`).
 * @param {object} o  { itemType, itemName, identifier, activity (datos), siblings, isFirst, text (original + traducción),
 *                      linkedSpell (datos del conjuro enlazado de una actividad «cast»), dc ({ dc, from }), itemEffects }
 * @returns {{ status: "ok"|"ignorable"|"unsupported", why: string, kind: string }}
 */
export function activityVerdict({ itemType = "feat", itemName = "", identifier = "", activity = {}, siblings = 1, isFirst = true, text = "", linkedSpell = null, dc = null, itemEffects = [], prof = 2, rider = false } = {}) {
  const type = activity?.type ?? "utility";
  const act = lc(activity?.activation?.type ?? "");
  const name = `${itemName} ${activity?.name ?? ""}`;
  const t = plain(text);
  const effects = asArray(activity?.effects);
  const statuses = effectStatuses(activity, itemEffects);
  const R = (status, why, kind = type) => ({ status, why, kind });
  if (identifier === "multiattack" || /^(multiattack|multiataque)\b/i.test(itemName)) return R("ok", "multiataque", "multiattack");
  if (isFollowUpActivity({ name: activity?.name ?? "", activationType: act, siblings, isFirst, type })) return R("ok", "seguimiento (lo programa la primera actividad)", "follow-up");
  if (LEGENDARY.has(act)) return R("unsupported", "acción legendaria o de guarida", "legendary");
  if (["turnstart", "turnend"].includes(act)) return COMBAT_TYPES.has(type) ? R("unsupported", "aura o efecto de inicio/fin de turno", "aura") : R("ignorable", "efecto de turno sin mecánica");
  if (["minute", "hour", "day", "crew"].includes(act)) return R("ignorable", "activación fuera de combate");
  if (act === "reaction") {
    const ac = reactionAcBonus({ activity, changes: effects.flatMap((r) => asArray(r?.effect?.changes ?? itemEffects.find((e) => e?._id === (r?._id ?? r?.id))?.changes)), text, prof });
    if (ac) return R("ok", `reacción de defensa (+${ac.bonus} a la CA)`, "defense");
    return R("unsupported", "reacción (solo se juegan las que suben la CA)", "reaction");
  }
  if (type === "attack") return R("ok", "ataque");
  if (type === "save") {
    if (act === "special" || act === "" || act === "none") {
      if (isDeathTrait({ activationType: act, name, description: text, itemType })) return R("ok", "al morir", "on-death");
    }
    // v1.1.13: con CD no basta: la IA no sabe disparar una salvación sin activación (aura «empieza su turno a 10 ft»: Hedor del
    // Hezrou). Vale si es la consecuencia de un ataque del mismo objeto (Garra del Necrófago). Antes se daba por jugable.
    if (["", "none", "special"].includes(act) && !rider) return R("unsupported", "aura o salvación que no es una acción", "aura");
    if (!asArray(activity?.damage?.parts).length && !effects.length && !conditionsFromText(text).length) return R("ignorable", "salvación sin daño ni estado");
    if (!dc?.dc) return R("unsupported", `salvación sin CD en los datos (${dc?.from ?? "sin datos"})`);
    return R("ok", `salvación (CD ${dc.dc}, ${dc.from})${statuses.length ? `, estados: ${statuses.join(", ")}` : ""}`);
  }
  if (type === "damage" && ["", "none"].includes(act) && !isFirst && !rider && !isDeathTrait({ activationType: act, name, description: text, itemType })) return R("unsupported", "daño posterior (al engullido, por turno)", "aura"); // v1.1.13
  if (type === "damage" || type === "heal") {
    if ((act === "special" || act === "") && isDeathTrait({ activationType: act, name, description: text, itemType })) return R("ok", "al morir", "on-death");
    return R("ok", type === "heal" ? "curación" : "daño automático");
  }
  if (type === "cast") {
    if (!linkedSpell) return R("unsupported", "lanza un conjuro que no está en la ficha", "cast");
    if (NON_COMBAT_SPELLS.has(lc(linkedSpell.system?.identifier))) return R("ignorable", `lanza ${linkedSpell.name}: sin efecto en combate`, "cast");
    const acts = asArray(linkedSpell.system?.activities);
    // v1.1.13: una salvación sin daño, efecto ni estado (Telekinesis) no se puede resolver: antes contaba como jugable.
    const resolves = (a) => a?.type !== "save" || asArray(a.damage?.parts).length || asArray(a.effects).length || conditionsFromText(linkedSpell.system?.description?.value ?? "").length;
    const combat = acts.find((a) => COMBAT_TYPES.has(a?.type) && resolves(a));
    if (!combat && acts.some((a) => a?.type === "save")) return R("unsupported", `lanza ${linkedSpell.name}: salvación sin efecto en los datos`, "cast");
    if (combat) return R("ok", `lanza ${linkedSpell.name} (${combat.type})`, "cast");
    const ut = utilityVerdict(linkedSpell.name, acts.flatMap((a) => effectStatuses(a, asArray(linkedSpell.effects))), acts.some((a) => asArray(a?.effects).length), plain(linkedSpell.system?.description?.value));
    return { ...ut, why: `lanza ${linkedSpell.name}: ${ut.why}`, kind: "cast" };
  }
  if (type === "summon") {
    if (/long rest|descanso largo/i.test(t)) return R("ignorable", "transformación tras un descanso largo");
    // Segunda actividad que no es una acción (el objetivo se levanta como zombi, la maldición del licántropo): no cambia
    // el combate de la mazmorra.
    // También la que el texto dispara (la maldición del licántropo, «Become Werewolf», va como acción en los datos).
    if (!isFirst) return R("ignorable", "invocación posterior (consecuencia de otra actividad, no es una acción)");
    return R("unsupported", "invocación", "summon");
  }
  // Las pruebas de los datos son las del OBJETIVO (escapar, restañar la herida, ver a través del disfraz).
  if (type === "check") return R("ignorable", "prueba que hace el objetivo (escapar, resistir)");
  if (type === "utility") return utilityVerdict(name, statuses, effects.length > 0, t);
  return R("unsupported", `actividad «${type}» sin soporte`);
}

/** Utilidad: invisibilidad, esconderse y retirarse se juegan; cambiar de forma y lo descriptivo no cuentan en combate. */
function utilityVerdict(name, statuses, hasEffects, text) {
  const n = lc(name);
  if (statuses.includes("invisible") || /\binvisib/.test(n)) return { status: "ok", why: "invisibilidad", kind: "utility" };
  if (statuses.includes("hiding") || /\b(nimble escape|huida [aá]gil)\b/.test(n)) return { status: "ok", why: "esconderse o retirarse (acción adicional)", kind: "utility" };
  if (/\b(hide|esconderse|ocultarse|disengage|retirada|retirarse|destrabarse|dash|correr)\b/.test(n)) return { status: "ok", why: "esconderse o retirarse", kind: "utility" };
  if (/\b(shape-?shift|change shape|cambiar de forma|metamorfosis|telepath|telepat|read thoughts|leer pensamientos)\b/.test(n) || /\bshape-?shifts? into\b/i.test(text)) return { status: "ignorable", why: "sin efecto en combate", kind: "utility" };
  if (hasEffects) return { status: "unsupported", why: `efecto de utilidad${statuses.length ? ` (${statuses.join(", ")})` : ""}`, kind: "utility" };
  return { status: "ignorable", why: "sin mecánica en los datos", kind: "utility" };
}

/** Estados de los efectos de una actividad (referencias a los efectos del objeto). */
export function effectStatuses(activity = {}, itemEffects = []) {
  const out = new Set();
  for (const r of asArray(activity?.effects)) {
    const e = r?.effect ?? asArray(itemEffects).find((x) => x?._id === (r?._id ?? r?.id));
    for (const s of asArray(e?.statuses)) out.add(s);
  }
  return [...out];
}

/** Conjuro enlazado de una actividad «cast» dentro del actor (flag cachedFor o el UUID de origen). */
export function linkedSpellOf(items = [], itemId = "", activity = {}) {
  const key = `Item.${itemId}.Activity.${activity?._id ?? activity?.id ?? ""}`;
  const uuid = activity?.spell?.uuid ?? null;
  const spells = asArray(items).filter((i) => i?.type === "spell");
  return spells.find((s) => String(s?.flags?.dnd5e?.cachedFor ?? "").endsWith(key))
    ?? (uuid ? spells.find((s) => s?._stats?.compendiumSource === uuid || s?.flags?.core?.sourceId === uuid) : null) ?? null;
}

/**
 * Auditoría de un actor PNJ (datos en bruto: actor.toObject() en Foundry o el YAML del compendio). Backlog 1.1.12 #11.
 * Devuelve { name, cr, playable, abilities: [{ item, activity, type, activation, status, why, kind, requires }],
 *            unsupported: [texto], counts: { ok, ignorable, unsupported, passive } }.
 * `spellDc`: la CD de conjuros calculada (Foundry); sin ella se calcula con la característica de lanzamiento.
 */
export function auditActor(actor = {}, { spellDc = null } = {}) {
  const sys = actor.system ?? {};
  const cr = num(sys.details?.cr);
  const prof = num(sys.attributes?.prof) || profByCr(cr);
  const mods = Object.fromEntries(ABILITIES.map((k) => [k, Number.isFinite(Number(sys.abilities?.[k]?.mod)) ? Number(sys.abilities[k].mod) : abilityMod(sys.abilities?.[k]?.value)]));
  const spellAbility = sys.attributes?.spellcasting || null;
  const items = asArray(actor.items);
  const abilities = [];
  let passive = 0;
  for (const item of items) {
    if (!["feat", "weapon", "spell", "consumable", "equipment"].includes(item?.type)) continue;
    // Los conjuros que dan las actividades «cast» se juzgan desde esa actividad (no son acciones sueltas).
    if (item.type === "spell" && item.flags?.dnd5e?.cachedFor) continue;
    if (item.system?.identifier === "generic-actions") continue; // v1.1.21 (#9): lo añade «addActions» de Cauldron; no es de la criatura
    const acts = asArray(item.system?.activities);
    const original = item.flags?.babele?.originalPayload?.description ?? item.flags?.babele?.originalPayload?.system?.description?.value ?? "";
    const text = `${original} ${item.system?.description?.value ?? ""}`;
    if (!acts.length) { if (item.type === "feat") passive += 1; continue; }
    acts.forEach((a, i) => {
      const linked = a?.type === "cast" ? linkedSpellOf(items, item._id ?? item.id, a) : null;
      const dc = a?.type === "save" ? resolveSaveDc(a.save, { mods, prof, spellDc, spellAbility, isSpell: item.type === "spell" }) : null;
      const v = activityVerdict({ itemType: item.type, itemName: item.name, identifier: item.system?.identifier ?? "", activity: a, siblings: acts.length, isFirst: i === 0, text, linkedSpell: linked, dc, itemEffects: asArray(item.effects), prof, rider: acts.some((x) => x?.type === "attack") });
      abilities.push({ item: item.name, activity: a?.name || a?.type, type: a?.type, activation: a?.activation?.type ?? "", ...v,
        requires: ["save", "damage"].includes(a?.type) || a?.type === "cast" ? targetRequirements(original || (actor.flags?.babele ? "" : item.system?.description?.value), item.system?.description?.value) : [] });
    });
  }
  const unsupported = abilities.filter((x) => x.status === "unsupported").map((x) => `${x.item}${x.activity && x.activity !== x.type ? ` / ${x.activity}` : ""}: ${x.why}`);
  const counts = { ok: 0, ignorable: 0, unsupported: 0, passive };
  for (const x of abilities) counts[x.status] += 1;
  return { name: actor.name, cr, playable: unsupported.length === 0, abilities, unsupported, counts, version: AUDIT_VERSION };
}

/**
 * Resumen de la auditoría de muchos actores: cobertura, criaturas jugables y motivos más frecuentes.
 * @param {object[]} audits  salida de auditActor
 */
export function auditSummary(audits = []) {
  const reasons = new Map();
  let acts = 0, ok = 0, ign = 0, uns = 0;
  for (const a of asArray(audits)) {
    for (const x of a.abilities ?? []) {
      acts += 1;
      if (x.status === "ok") ok += 1; else if (x.status === "ignorable") ign += 1; else { uns += 1; const k = x.why.replace(/\(.*\)/, "").trim(); reasons.set(k, (reasons.get(k) ?? 0) + 1); }
    }
  }
  const creatures = asArray(audits).length;
  const playable = asArray(audits).filter((a) => a.playable).length;
  return { creatures, playable, playablePct: creatures ? Math.round((playable / creatures) * 1000) / 10 : 0, activities: acts, ok, ignorable: ign, unsupported: uns,
    reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([why, n]) => ({ why, n })) };
}

/* ======================= 12: loot por precio ======================= */

export const LOOT_CATS = ["trinket", "common", "uncommon", "rare", "veryRare", "legendary", "artifact"];
/** Topes de precio por defecto (po) por categoría (decisión del usuario 16/12: lo común, como mucho 25 po). */
export const PRICE_CAPS_DEFAULT = { trinket: 10, common: 25, uncommon: 500, rare: 5000, veryRare: 50000 };

/** Topes normalizados (números > 0 y crecientes; lo que falte, por defecto). */
export function normalizePriceCaps(caps = {}) {
  const out = {};
  let prev = 0;
  for (const k of ["trinket", "common", "uncommon", "rare", "veryRare"]) {
    let v = Number(caps?.[k]);
    if (!Number.isFinite(v) || v <= 0) v = PRICE_CAPS_DEFAULT[k];
    v = Math.max(v, prev);
    out[k] = v;
    prev = v;
  }
  return out;
}

/** Categoría por el precio (po) con los topes. */
export function priceCategory(gp, caps = PRICE_CAPS_DEFAULT) {
  const c = normalizePriceCaps(caps);
  const g = num(gp);
  for (const k of ["trinket", "common", "uncommon", "rare", "veryRare"]) if (g <= c[k]) return k;
  return "legendary";
}

const RARITY_CAT = { common: "common", uncommon: "uncommon", rare: "rare", veryrare: "veryRare", "very rare": "veryRare", legendary: "legendary", artifact: "artifact" };

/**
 * Categoría de loot de un objeto (backlog 1.1.12 #12): la MAYOR entre la de su rareza y la de su precio. Sin rareza y sin
 * precio: fuera (null). Una Armadura de placas (1500 po, sin rareza) pasa de Común a Rara; una Poción de curación (50 po,
 * común) a Poco común.
 * @param {{ rarity?: string, gp?: number }} o
 * @param {object} caps
 * @returns {string|null}
 */
export function lootCategory({ rarity = "", gp = 0 } = {}, caps = PRICE_CAPS_DEFAULT) {
  const r = RARITY_CAT[lc(rarity).replace(/\s+/g, " ").trim()] ?? RARITY_CAT[lc(rarity).replace(/\s/g, "")] ?? null;
  const g = num(gp);
  if (!r && !(g > 0)) return null;
  const byPrice = g > 0 ? priceCategory(g, caps) : "trinket";
  if (!r) return byPrice;
  return LOOT_CATS.indexOf(byPrice) > LOOT_CATS.indexOf(r) ? byPrice : r;
}

/**
 * Probabilidad (%) de cada categoría en una tirada de la tabla del nivel, y con el objeto garantizado (sin «Nada»).
 * Solo lectura en la ventana de recompensas (las probabilidades se editan en su tabla por tramos).
 * @param {Record<string, number>} pct  % por categoría en ese nivel (la interpolación de loot.mjs)
 * @returns {{ rows: [{ cat, pct, guaranteedPct }], nothing: number }}
 */
export function categoryOdds(pct = {}) {
  const total = LOOT_CATS.reduce((s, k) => s + Math.max(0, num(pct[k])), 0);
  const rows = LOOT_CATS.map((k) => ({ cat: k, pct: Math.round(Math.max(0, num(pct[k])) * 1000) / 1000, guaranteedPct: total ? Math.round((Math.max(0, num(pct[k])) / total) * 100000) / 1000 : 0 }));
  return { rows, nothing: Math.max(0, Math.round((100 - total) * 1000) / 1000) };
}

/* ======================= 13 y 14: composición de las regiones ======================= */

/**
 * ¿Cumple una composición el mínimo de criaturas y de tipos? (backlog 1.1.12 #13, decisión del usuario 16/12: ninguna región
 * de una sola criatura; varios tipos en la misma región). minN y minKinds según el tamaño del grupo.
 */
export function mixRequirement({ partySize = 1, minCreatures = 2, minKinds = 2, minCreaturesBig = 3 } = {}) {
  const n = Math.max(1, num(partySize, 1));
  return { minN: Math.max(1, n >= 4 ? Math.max(num(minCreatures, 2), num(minCreaturesBig, 3)) : num(minCreatures, 2)), minKinds: Math.max(1, num(minKinds, 2)) };
}

export function mixOk(chosen = [], { minN = 2, minKinds = 2 } = {}) {
  const kinds = new Set(asArray(chosen).map((c) => c.kind ?? c.kindName ?? c.name));
  return asArray(chosen).length >= minN && kinds.size >= minKinds;
}

/** CA de referencia para un nivel (la que los PNJ del VD equivalente aciertan con normalidad): 13 + nivel/4. */
export const refAcForLevel = (level) => 13 + Math.floor(Math.max(1, num(level, 1)) / 4);

/**
 * Ajuste del presupuesto por la CA del grupo (backlog 1.1.12 #14, interruptor «Ajustar a la CA del grupo»). Por cada punto
 * de CA media por encima de la referencia, +pctPerPoint %, con tope maxPct. Por debajo, sin cambio (nunca baja).
 * @returns {{ factor: number, partyAc: number, refAc: number, diff: number, preferNonAttack: boolean }}
 */
export function acBudgetFactor({ acs = [], level = 1, pctPerPoint = 5, maxPct = 40 } = {}) {
  const list = asArray(acs).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const partyAc = list.length ? Math.round((list.reduce((s, x) => s + x, 0) / list.length) * 10) / 10 : 0;
  const refAc = refAcForLevel(level);
  const diff = Math.max(0, partyAc - refAc);
  const pct = Math.min(Math.max(0, num(maxPct, 40)), diff * Math.max(0, num(pctPerPoint, 5)));
  return { factor: Math.round((1 + pct / 100) * 1000) / 1000, partyAc, refAc, diff: Math.round(diff * 10) / 10, preferNonAttack: diff >= 3 };
}

/* ======================= 2: conjuro sin coste ======================= */

/**
 * ¿Se bloquea un conjuro de nivel ≥ 1? (backlog 1.1.12 #2; sustituye a freeCastBlocked de la 1.1.11). Darian, 14/12:
 * *Shield of Faith* con su uso gastado se lanzó igual porque la actividad «declaraba» un consumo. Ahora: con los usos
 * propios agotados se bloquea salvo que se vaya a gastar un espacio que el PJ TIENE; sin usos propios, se bloquea si la
 * actividad no gasta espacio y el conjuro no es a voluntad ni ritual.
 */
export function freeCastBlocked2({ level = 0, usesMax = 0, usesLeft = 0, consumesSlot = false, slotAvailable = false, atWill = false } = {}) {
  if (num(level) < 1 || atWill) return { blocked: false, why: null };
  if (num(usesMax) > 0) {
    if (num(usesLeft) > 0) return { blocked: false, why: null };
    if (consumesSlot && slotAvailable) return { blocked: false, why: null };
    return { blocked: true, why: "ya has gastado sus usos y no tienes espacio de conjuro" };
  }
  if (consumesSlot && !slotAvailable) return { blocked: true, why: "no te quedan espacios de conjuro de ese nivel" };
  return { blocked: false, why: null };
}

/* ======================= 8: iniciativa ======================= */

/** ¿Se hace la tirada automática de iniciativa de un PJ? Nunca si ya tiene una (backlog 1.1.12 #8). */
export function shouldAutoRollInitiative(initiative) {
  return initiative === null || initiative === undefined || !Number.isFinite(Number(initiative));
}

/* ======================= 7: visibilidad de los PJ ======================= */

/**
 * ¿Se revierte un cambio de visibilidad de un PJ dentro de la mazmorra? (backlog 1.1.12 #7, decisión del usuario 16/12:
 * puede ser una trampa). El módulo nunca toca `alpha` ni `hidden` de un PJ.
 * @param {{ field: "alpha"|"hidden"|"invisible", value: any, byModule?: boolean, hasOrigin?: boolean, recentCast?: boolean }} c
 * @returns {{ revert: boolean, why: string }}
 */
export function visibilityVerdict({ field, value, byModule = false, hasOrigin = false, recentCast = false } = {}) {
  if (byModule) return { revert: false, why: "lo hizo el módulo" };
  if (field === "alpha") return num(value, 1) < 1 ? { revert: true, why: "opacidad del token cambiada (el módulo no la usa)" } : { revert: false, why: "opacidad normal" };
  if (field === "hidden") return value ? { revert: true, why: "token oculto por quien no es el módulo" } : { revert: false, why: "visible" };
  if (field === "invisible") {
    if (!value) return { revert: false, why: "deja de ser invisible" };
    if (hasOrigin || recentCast) return { revert: false, why: hasOrigin ? "efecto con origen (conjuro, objeto o criatura)" : "lanzamiento o uso reciente" };
    return { revert: true, why: "Invisible sin conjuro, objeto ni efecto que lo explique" };
  }
  return { revert: false, why: "sin regla" };
}

/* ======================= 9: registro sin sesión ======================= */

/** ¿El rechazo de una subida es por la sesión perdida? («User [] does not have permission», HTTP 403). */
export function lostSession({ status = 0, message = "" } = {}) {
  return num(status) === 403 && /user\s*\[\s*\]/i.test(String(message ?? ""));
}
