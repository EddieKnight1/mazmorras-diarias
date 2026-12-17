// v1.1.0: reglas genéricas por CARACTERÍSTICA, no por objeto (principio del usuario, 30/11). Funciones puras (Node).

import { validateUse } from "../ai/tactics.mjs";

/** Maestría de cada arma base de las reglas 2024 (PHB). Ids de dnd5e (system.type.baseItem). */
export const BASE_WEAPON_MASTERY = {
  club: "slow", dagger: "nick", greatclub: "push", handaxe: "vex", javelin: "slow", lighthammer: "nick", mace: "sap",
  quarterstaff: "topple", sickle: "nick", spear: "sap", dart: "vex", lightcrossbow: "slow", shortbow: "vex", sling: "slow",
  battleaxe: "topple", flail: "sap", glaive: "graze", greataxe: "cleave", greatsword: "graze", halberd: "cleave", lance: "topple",
  longsword: "sap", maul: "topple", morningstar: "sap", pike: "push", rapier: "vex", scimitar: "nick", shortsword: "vex",
  trident: "topple", warpick: "sap", warhammer: "push", whip: "slow", blowgun: "vex", handcrossbow: "vex", heavycrossbow: "push",
  longbow: "slow", musket: "slow", pistol: "vex"
};

/** Maestría del arma base (o null). */
export const baseWeaponMastery = (base) => BASE_WEAPON_MASTERY[String(base ?? "").toLowerCase()] ?? null;

const MOVE_KEY = /^system\.attributes\.movement\.(?:speeds\.)?(walk|fly|swim|climb|burrow|all|multiplier|bonus|max)$/;
const MODE_TXT = { 0: "personalizado", 1: "×", 2: "+", 3: "baja a", 4: "sube a", 5: "=" };

/**
 * Efectos activos que cambian la velocidad de una acción de movimiento. effects: ActiveEffect (o { name, changes }).
 * Devuelve [{ name, text }] (p. ej. { name: "Envenenado", text: "velocidad = 0" }).
 */
export function movementEffects(effects = [], action = "walk") {
  const out = [];
  for (const e of effects ?? []) {
    const ch = [...(e?.changes?.length ? e.changes : e?.system?.changes ?? [])].filter((c) => {
      const m = MOVE_KEY.exec(String(c?.key ?? ""));
      return m && (m[1] === action || ["all", "multiplier", "bonus", "max"].includes(m[1])); // v1.1.17: claves de toda la velocidad
    });
    if (!ch.length) continue;
    const text = ch.map((c) => {
      const mode = Number(c.mode);
      const v = String(c.value ?? "");
      if (mode === 1) return `velocidad × ${v}`;
      if (mode === 2) return `velocidad ${v.startsWith("-") ? "" : "+"}${v} ft`;
      if (mode === 3) return `velocidad como mucho ${v} ft`;
      if (mode === 5) return `velocidad = ${v} ft`;
      return `velocidad (${MODE_TXT[mode] ?? mode} ${v})`;
    }).join(", ");
    out.push({ name: String(e?.name ?? e?.label ?? "efecto"), text });
  }
  return out;
}

/** ¿Gasta esta actividad un espacio de conjuro en este uso? (dnd5e 4+: activity.consumption.spellSlot; usage.consume). */
export function consumesSpellSlot(activity, usage = {}) {
  const item = activity?.item ?? activity?.parent?.parent ?? null;
  const level = Number(item?.system?.level ?? 0);
  if (item?.type !== "spell" || !(level > 0)) return false;
  if (activity?.consumption?.spellSlot === false) return false;
  if (usage?.consume?.spellSlot === false || usage?.consume === false) return false;
  return true;
}

/**
 * ¿Se mantiene la concentración actual en vez de empezar otra? Sí si el actor ya se concentra en ESE objeto, la actividad
 * pide concentración (o es de un conjuro) y este uso no gasta un espacio (es una actividad secundaria: daño de Hex, mover
 * la marca…). Volver a lanzar el conjuro con un espacio sí empieza una concentración nueva.
 */
export function keepConcentrationDecision({ alreadyOnItem = false, activityConcentration = false, consumesSlot = false, isSpell = false } = {}) {
  if (!alreadyOnItem) return { keep: false, why: "no se concentra en este objeto" };
  if (consumesSlot) return { keep: false, why: "lanzamiento con espacio: concentración nueva" };
  if (!activityConcentration && !isSpell) return { keep: false, why: "la actividad no pide concentración" };
  return { keep: true, why: "actividad secundaria del conjuro en el que ya se concentra" };
}

/* ----------------------- Daño extra contra un tipo de criatura (punto 32) ----------------------- */

const TYPE_WORDS = [
  ["aberration", /\b(aberrations?|aberraci(?:ón|ones))\b/i],
  ["beast", /\b(beasts?|bestias?)\b/i],
  ["celestial", /\b(celestials?|celestiales?)\b/i],
  ["construct", /\b(constructs?|constructos?)\b/i],
  ["dragon", /\b(dragons?|drag(?:ón|ones))\b/i],
  ["elemental", /\b(elementals?|elementales?)\b/i],
  ["fey", /\b(fey|fe[eé]ricos?|feéricas?|hadas?)\b/i],
  ["fiend", /\b(fiends?|infernales?|demonios?|diablos?)\b/i],
  ["giant", /\b(giants?|gigantes?)\b/i],
  ["humanoid", /\b(humanoids?|humanoides?)\b/i],
  ["monstrosity", /\b(monstrosit(?:y|ies)|monstruosidad(?:es)?)\b/i],
  ["ooze", /\b(oozes?|cienos?)\b/i],
  ["plant", /\b(plants?|plantas?)\b/i],
  ["undead", /\b(undead|muertos? vivientes?|no[- ]muertos?)\b/i]
];
const DICE_RE = /\b(\d+d\d+)\b/gi;
const EXTRA_RE = /\b(extra|additional|adicional(?:es)?|más daño|de m[aá]s)\b/i;
const CONTEXT_RE = /\b(hit|hits|against|contra|impact(?:a|as|e)s?|golpe(?:a|as)|if the target is|si el objetivo es)\b/i;

const plain = (html) => String(html ?? "").replace(/\[\[[^\]]*\]\]/g, (m) => m.replace(/[[\]/]/g, " ")).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

/**
 * Regla de daño extra condicionado al tipo de criatura, leída de la descripción del objeto ("When you hit a dragon with
 * this weapon, the dragon takes an extra 3d6…", "Cuando impactas a un dragón… 3d6 de daño adicional"). null si no hay.
 * Devuelve { types: ["dragon"], dice: ["3d6"] }.
 */
export function typeConditionalRule(description) {
  const t = plain(description);
  if (!EXTRA_RE.test(t) || !CONTEXT_RE.test(t)) return null;
  // Frases con dado + "extra/adicional" + un tipo de criatura.
  const out = { types: new Set(), dice: new Set() };
  for (const sentence of t.split(/(?<=[.;])\s+/)) {
    if (!EXTRA_RE.test(sentence)) continue;
    const dice = [...sentence.matchAll(DICE_RE)].map((m) => m[1].toLowerCase());
    const types = TYPE_WORDS.filter(([, re]) => re.test(sentence)).map(([k]) => k);
    if (!dice.length || !types.length) continue;
    dice.forEach((d) => out.dice.add(d));
    types.forEach((k) => out.types.add(k));
  }
  if (!out.types.size || !out.dice.size) return null;
  return { types: [...out.types], dice: [...out.dice] };
}

/**
 * Partes de daño que hay que quitar porque el objetivo no es del tipo de la regla. parts: [{ formula, index }].
 * Solo se quita una parte si su fórmula es exactamente uno de los dados de la regla (sin modificador): la parte base del
 * arma nunca se toca. Devuelve los índices a quitar.
 */
export function partsToDrop(parts = [], rule = null, targetType = null) {
  if (!rule || !parts.length || parts.length < 2) return [];
  const tt = String(targetType ?? "").toLowerCase();
  if (tt && rule.types.includes(tt)) return [];
  // v1.1.1: sin el sabor de las fórmulas de DDB ("1d8[radiant]").
  const norm = (f) => String(f ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "").toLowerCase();
  const drop = [];
  parts.forEach((p, i) => {
    if (i === 0) return; // la primera parte es el daño base
    if (rule.dice.includes(norm(p.formula))) drop.push(p.index ?? i);
  });
  return drop;
}

/** ¿Es un uso de Retirarse (Disengage)? Por el nombre de la actividad o del objeto (dnd5e no lo marca en los datos). */
export function isDisengageUse({ name = "", itemName = "", identifier = "" } = {}) {
  return /\b(disengage|retirar(?:se)?|destrabarse)\b/i.test(`${name ?? ""} ${itemName ?? ""} ${String(identifier ?? "").replace(/-/g, " ")}`);
}

/** v1.1.0 (punto 13): validación de una acción de un PJ (ver tactics.validateUse). */
export const validateUseProxy = (o) => validateUse(o);
