// Reglas puras de la v1.1.14 (sin Foundry): auditoría TOTAL de una criatura. Backlog 1.1.14, puntos 2, 3 y 5.
//
// Decisiones del usuario (16/12): todo lo que tiene una criatura se evalúa, funciona y se usa; lo que solo hace Midi-QOL no
// cuenta; una criatura con algo utilizable en combate que el módulo no sepa hacer no entra en combate.
//
// La auditoría anterior (v1112.auditActor) solo miraba las ACTIVIDADES y daba por bueno lo que no reconocía. Por eso se le
// escaparon la Regeneración del Oni y 253 rasgos. Aquí el sentido es el contrario: cada cosa de la ficha, y cada FRASE de su
// texto, tiene que casar con una regla que diga quién la ejecuta. Lo que no casa con nada es «falta». Nunca hay un «ok» por
// defecto.
//
// Veredictos:
//   used     el módulo lo ejecuta (`by`: clave de EXECUTORS)
//   none     no hace nada en un combate de la mazmorra (`why`: motivo; lista cerrada, la aprueba el usuario)
//   missing  hace algo en combate y el módulo no lo hace, o no se reconoce
//
// El texto se lee en inglés (el original de Babele o el compendio). Un texto traducido sin original no se puede evaluar: falta.

import { auditActor, linkedSpellOf } from "./v1112.mjs";
import RIDERS from "./rider-rules.js";

const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v[Symbol.iterator] === "function" && typeof v !== "string" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);
const lc = (v) => String(v ?? "").toLowerCase();

export const AUDIT_VERSION = 3;

/* ======================= Registro de ejecutores ======================= */

/**
 * Quién hace cada cosa. `file` y `fn` existen de verdad (lo comprueba tests/v1114.test.mjs): un veredicto «used» no puede
 * apuntar a algo que no está en el código. `midi: false` = con Midi-QOL activo NO se ejecuta (Midi resuelve la tirada del PJ
 * y el módulo no llega a ese punto): mientras no haya motor propio (backlog 1.1.14 #3), con Midi cuenta como falta.
 */
export const EXECUTORS = {
  attack: { what: "ataque", file: "scripts/main.mjs", fn: "doAttack" },
  multiattack: { what: "multiataque", file: "scripts/main.mjs", fn: "parseMultiattack" },
  cast: { what: "salvación, daño, curación o conjuro", file: "scripts/ai/actions.mjs", fn: "castOptions" },
  recharge: { what: "recarga y usos", file: "scripts/main.mjs", fn: "rollRecharges" },
  riders: { what: "efectos al impactar", file: "scripts/combat/index.mjs", fn: "npcRiders" },
  effects: { what: "estados y efectos de los datos", file: "scripts/combat/index.mjs", fn: "activityEffects" },
  size: { what: "tamaño máximo del objetivo", file: "scripts/rules/v114.mjs", fn: "riderConditionMet" },
  grapple: { what: "agarre y prueba para librarse", file: "scripts/combat/v112.mjs", fn: "offerEscape" },
  repeatSave: { what: "salvación repetida al final del turno", file: "scripts/rules/v112.mjs", fn: "repeatsSaveFromText" },
  phases: { what: "primer y segundo fallo", file: "scripts/rules/v1113.mjs", fn: "failurePhases" },
  death: { what: "rasgo al morir", file: "scripts/rules/v111.mjs", fn: "isDeathTrait" },
  drainHeal: { what: "drenar y curarse", file: "scripts/ai/actions.mjs", fn: "drainHeal" },
  attach: { what: "adherirse y drenar", file: "scripts/rules/v113.mjs", fn: "attachRuleOf" },
  packTactics: { what: "Tácticas de manada", file: "scripts/rules/v114.mjs", fn: "hasPackTactics" },
  incorporeal: { what: "atravesar criaturas y objetos", file: "scripts/rules/v112.mjs", fn: "movementTraits" },
  regeneration: { what: "Regeneración al empezar el turno", file: "scripts/main.mjs", fn: "regenerateAtTurnStart" },
  noProvoke: { what: "no provoca ataques de oportunidad (Vuelo rasante, Ágil)", file: "scripts/rules/v1114.mjs", fn: "noProvokeTrait" },
  invisibility: { what: "volverse invisible", file: "scripts/main.mjs", fn: "aiUtility" },
  parry: { what: "Parada (sube la CA)", file: "scripts/main.mjs", fn: "npcDefend", midi: false },
  legendaryResistance: { what: "Resistencia legendaria", file: "scripts/main.mjs", fn: "legendaryResistance", midi: false },
  defenses: { what: "resistencias, inmunidades y vulnerabilidades al daño (las aplica dnd5e en applyDamage)", file: "scripts/main.mjs", fn: "applySaveDamage" },
  conditionImmunity: { what: "inmunidad a estados", file: "scripts/rules/v111.mjs", fn: "conditionImmunities" },
  senses: { what: "sentidos", file: "scripts/main.mjs", fn: "viewerSenses" },
  speed: { what: "velocidad (la mayor)", file: "scripts/combat/pure.mjs", fn: "bestSpeed" },
  armor: { what: "CA de la armadura (la calcula dnd5e)", file: "scripts/main.mjs", fn: "npcDefend" }
};

const used = (by, why = null) => ({ status: "used", by, why: why ?? EXECUTORS[by].what });
const none = (why) => ({ status: "none", by: null, why });
const missing = (why) => ({ status: "missing", by: null, why });

/* ======================= Texto → frases ======================= */

/** Código y enriquecedores de Foundry → texto llano. Las referencias quedan como ITEM, ATK, DMG, N o <dato>. */
export function plainRules(html = "", { names = [] } = {}) {
  let s = String(html ?? "").replace(/<section[^>]*class="[^"]*secret[\s\S]*?<\/section>/gi, " ").replace(/<[^>]+>/g, " ");
  s = s.replace(/&nbsp;| /g, " ").replace(/&amp;/g, "&").replace(/&gt;|&lt;/g, " ").replace(/­/g, "").replace(/[’‘]/g, "'").replace(/[−–]/g, "-");
  s = s.replace(/&Reference\[([^\]]*)\](?:\{([^}]*)\})?/gi, (_, a, b) => b ?? a.replace(/\s*apply=\S+/i, ""));
  s = s.replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@UUID\[[^\]]*\]/g, "SPELL");
  s = s.replace(/\[\[lookup @name[^\]]*\]+(?:\{[^}]*\})?/gi, "X").replace(/\[\[\/item [^\]]*\]\](?:\{[^}]*\})?/gi, "ITEM");
  s = s.replace(/\[\[\/attack[^\]]*\]\](?:\{[^}]*\})?/gi, "ATK").replace(/\[\[\/(?:damage|healing)[^\]]*\]\](?:\{[^}]*\})?/gi, "DMG");
  s = s.replace(/\[\[lookup @([\w.]+)[^\]]*\]\](?:\{[^}]*\})?/gi, (_, k) => `<${k.replace(/\./g, "_")}>`).replace(/\[\[[^\]]*\]\](?:\{[^}]*\})?/g, "N").replace(/\b\d+(?: \(\d+d\d+[^)]*\))?/g, "N");
  for (const n of [...names].filter(Boolean).sort((a, b) => b.length - a.length)) s = s.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "X");
  return s.replace(/\s+/g, " ").replace(/\b(?:the )+X(?: X)*\b/gi, "X").replace(/(ITEM|ATK|DMG)(?=[a-z])/g, "$1 ").replace(/\s+([.,;:])/g, "$1").trim();
}

/** Frases del texto, sin las etiquetas («Failure:», «Hit:», «Constitution Saving Throw:») ni las tiradas sueltas. */
export function ruleSentences(plain = "") {
  return String(plain).split(/(?<=[.!?])\s+|(?<=:)\s+|(?<=\bft\.)\s+/).map((x) => x.trim())
    .map((x) => x.replace(/^(?:ATK\.?\s*)?(?:DMG(?: damage)?\s*(?:,\s*and|[.,])\s*)?/i, "").replace(/^N [a-z]+ damage, and /i, "").replace(/^and /i, "").trim())
    .filter((x) => x && !LABEL_RE.test(x));
}
const LABEL_RE = /^(?:[.,;:)]+|N|(?:first |second |third )?(?:failure|success)(?: or success)?\s*:|failure by N or more:|hit(?: or miss)?\s*:|(?:strength|dexterity|constitution|intelligence|wisdom|charisma) saving throw\s*:|(?:trigger|response)\s*:|(?:melee|ranged|melee or ranged) attack(?: roll)?\s*:|DMG(?: damage)?\.?|ATK\.?|at will\s*:|N\/day(?: each)?\s*:|half damage(?: only)?\.|<damage_onSave> damage(?: only)?\.|life drain\.|\+?N\b[^a-z]*(?:damage\.?)?)$/i;

/** ¿Está en inglés? Un texto español no lo entienden las reglas: se marca como falta, nunca como bueno. */
export function looksEnglish(text = "") {
  const t = ` ${lc(text)} `;
  const en = (t.match(/\b(the|its|target|creature|damage|attack|each|has|of|makes|one|with)\b/g) ?? []).length;
  const es = (t.match(/\b(el|la|los|las|del|que|una?|objetivo|criatura|daño|ataque|tiene|con|su)\b/g) ?? []).length;
  return es <= en;
}

/* ======================= Reglas por frase ======================= */

const COND = "blinded|charmed|deafened|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious";
const condsIn = (s) => [...new Set([...lc(s).matchAll(new RegExp(`\\b(${COND})\\b`, "g"))].map((m) => m[1]))];
const UNTIL = "(?:until the (?:start|end) of (?:X'?s?'?|its|the target's|your|the [a-z]+'s) next turn|for (?:N|<duration_value>) (?:minutes?|hours?|rounds?|<duration_units>)|until the grapple ends)";
const SIZE = "(?:if the target is an? (?:tiny|small|medium|large|huge|<\\w+>)(?: or smaller)? creature,? )?";

/**
 * Estado que impone la frase: lo pone el módulo SOLO si el objeto trae el efecto con ese estado en los datos. Si únicamente
 * está escrito, nadie lo aplica.
 */
function conditionVerdict(s, ctx) {
  const lacks = condsIn(s).filter((c) => !ctx.statuses.has(c) && !(c === "prone" && ctx.statuses.has("prone")));
  if (lacks.length) return missing(`estado solo en el texto (${lacks.join(", ")})`);
  return used(condsIn(s).includes("grappled") ? "grapple" : "effects");
}
/** Velocidad, CA o tiradas: vale si el objeto trae un efecto con esos cambios (Foundry y dnd5e los aplican). */
const changeVerdict = (re, why) => (s, ctx) => (ctx.changes.some((k) => re.test(k)) ? used("effects") : missing(why));

/** «DC 15, each creature in a 30-foot Cone»: a quién afecta. Solo vale si cada palabra es de las que entiende el motor. */
const TARGET_WORDS = new Set(["dc", "n", "x", "each", "one", "any", "up", "to", "creature", "creatures", "enemy", "in", "a", "an", "foot", "feet", "ft", "long", "wide", "high", "radius", "cone", "line",
  "emanation", "sphere", "cube", "cylinder", "originating", "from", "centered", "on", "point", "within", "of", "can", "see", "that", "the", "failure", "has", "by", "large", "medium", "or", "smaller"]);
function saveTargetVerdict(s, ctx = {}) {
  // «<target.affects.special>»: lo que dice la actividad («Medium or smaller», «any enemy that starts its turn…»).
  const rest = lc(/<target_affects_special>/.test(s) ? `${s} ${(ctx.specials ?? []).join(" ")}` : s).replace(/<[^>]+>/g, " ").split(/[^a-z']+/).filter((w) => w && !TARGET_WORDS.has(w));
  if (!rest.length) return used("cast");
  if (rest.every((w) => ["grappled", "charmed", "prone", "condition"].includes(w))) return used("cast", `requisito del objetivo (${rest.filter((w) => w !== "condition").join(", ")})`);
  return missing(/undead|demons|celestials/.test(rest.join(" ")) ? "excepción del objetivo (no afecta a ciertos tipos)" : `condición del objetivo (${rest.slice(0, 4).join(" ")})`);
}

/**
 * Reglas, en orden. Cada una: [expresión sobre la frase ENTERA, veredicto o función(frase, ctx, match)].
 * Las expresiones van ancladas (^…$): una frase con algo de más no casa y sale como falta.
 */
const RULES = [
  /* ---- mecánica básica de ataques y salvaciones ---- */
  [/^(?:ATK)?\.? ?(?:\((?:<activation_condition>|with[^)]*)\))?,? ?(?:or )?(?:reach|range) [^a-z]*(?:<\w+>|N|\/| |or|range|reach|ft|to)*\.?$/i, (s) => (/activation_condition/.test(s) ? missing("condición del ataque (ventaja o daño según el objetivo)") : used("attack"))],
  [/^\(?<activation_condition>\)?,? .*$/i, () => missing("condición del ataque (ventaja o daño según el objetivo)")],
  [/^(?:ATK )\(<activation_condition>\).*$/i, () => missing("condición del ataque (ventaja o daño según el objetivo)")],
  [/^(?:\+N|\+?N), (?:reach|range) [N/ ]+ft\.$/i, used("attack")],
  [/^N [a-z]+ damage\.$/i, used("attack")],
  [/^(?:DC (?:N|<save_dc\.(?:value|formula)>)(?:\.|,) ?)?(?:(?:each|one|any|up to [a-z]+|<target_affects[\w.]*>) ?)?(?:(?:<target_affects[\w.]*>|creature|enemy) ?)*(?:X can see )?(?:in an? <target_template_size>[- ](?:foot|<target_template_units>)[^.]*?(?:cone|line|emanation|sphere|cube|cylinder|<target_template_type>)[^.]*|within (?:<\w+>|N) (?:feet|<\w+>)(?: X can see)?)?\.?(?: failure:)?$/i, used("cast")],
  [/^(?:DC (?:N|<save_dc_\w+>).*|that X can see\.)$/i, saveTargetVerdict],
  [/^emanation originating from X\.$/i, used("cast")],
  [/^if the target is (?:a|an) (?:creature|humanoid|non-undead creature|<target_affects_type> <target_affects_special>), (?:it is subjected to the following effect|it must make the following saving throw)\.$/i, used("riders")],
  [/^the target is subjected to the following effect\.$/i, used("riders")],
  [/^X can't take this action again until the start of its next turn\.$/i, missing("límite de la acción legendaria (una vez por ronda)")],

  /* ---- multiataque ---- */
  [/^X makes (?:one|two|three|four|five|six|N) ITEM attacks?(?:,? and (?:one|two|three|four) ITEM attacks?)?\.?$/i, used("multiattack")],
  [/^X makes (?:one|two|three|four) ITEM attacks?, (?:one|two|three|four) ITEM attacks?, and (?:one|two|three|four) ITEM attacks?\.$/i, used("multiattack")],
  [/^X makes (?:two|three|four) ITEM or ITEM attacks\.$/i, used("multiattack")],
  [/^X makes one ITEM or ITEM attack(?:, and it uses ITEM)?\.$/i, used("multiattack")],
  [/^X makes (?:one|two|three|four) attacks?, using ITEM(?:, ITEM)*,? (?:or|and) ITEM(?: in any combination)?\.$/i, used("multiattack")],
  [/^X makes .* attacks?.*, or it makes .* attacks.*$/i, missing("multiataque con dos alternativas (hoy se suman)")],
  [/^X makes (?:one|two|three|four|six|N) ITEM attacks? and uses ITEM(?: or ITEM)?\.$/i, used("multiattack")],
  [/^(?:it|and it) can replace (?:one|two|any) attacks? with (?:a use of ITEM|an? ITEM(?: attack)?)\.$/i, used("multiattack")],
  [/^it can replace .*(?:to cast|if available).*$/i, missing("multiataque: sustituir un ataque por un conjuro concreto")],

  /* ---- estados y efectos ---- */
  [new RegExp(`^${SIZE}(?:it|the target) (?:has|also has) the (?:${COND})(?:(?:,)? and (?:the )?(?:${COND}))? conditions?(?: \\(escape DC <skills_ath_passive>\\)\\)?)?(?: ${UNTIL})?\\.$`, "i"), conditionVerdict],
  [new RegExp(`^${SIZE}(?:it|the target) has the grappled condition \\(escape DC <skills_ath_passive>\\), and it has the restrained condition until the grapple ends\\.$`, "i"), conditionVerdict],
  [new RegExp(`^${SIZE}(?:it|the target) has the grappled condition \\(escape DC <skills_ath_passive>\\) from (?:one of|both|all)[^.]*\\.$`, "i"), missing("cupo de agarres (una criatura por pinza o tentáculo)")],
  [new RegExp(`^while grappled, the target has the (?:${COND}) condition\\.$`, "i"), conditionVerdict],
  [new RegExp(`^while (?:it has the )?(?:poisoned|charmed)(?: condition)?, the target (?:also )?has the (?:${COND}) condition\\.$`, "i"), conditionVerdict],
  [new RegExp(`^the target has the (?:${COND}) condition,? and (?:it )?repeats the save at the end of each of its turns, ending the effect on itself on a success\\.$`, "i"), (s, ctx) => { const v = conditionVerdict(s, ctx); return v.status === "used" ? used("repeatSave") : v; }],
  [/^(?:it repeats the save at the end of each of its turns|at the end of each of its turns, the target repeats the save), ending the effect on itself on a success\.$/i, used("repeatSave")],
  [/^after (?:N|<duration_value>) (?:minutes?|<duration_units>), it succeeds automatically\.$/i, none("dura más que un combate de la mazmorra")],
  [/^the target has the restrained condition and repeats the save at the end of its next turn if it is still restrained, ending the effect on itself on a success\.$/i, used("phases")],
  [/^the target has the petrified condition instead of the restrained condition\.$/i, used("phases")],
  [/^the target has the incapacitated condition until the end of its next turn, (?:when|at which point) it repeats the save\.$/i, used("phases")],
  [/^the target is immune to (?:the )?.* for (?:the next )?N hours?\.$/i, missing("inmune tras superar la salvación")],
  [/^(?:until this poison ends|while poisoned), the target can't regain hit points\.$/i, missing("no puede recuperar PG")],
  [/^(?:if the target is a creature, )?its speed (?:decreases by N feet|is halved) until the end of its next turn\.$/i, changeVerdict(/movement/, "reducción de velocidad")],
  [/^the target's speed (?:decreases by N feet|is halved|is N) until the (?:start|end) of (?:its|X|X's|the target's) next turn\.+$/i, changeVerdict(/movement/, "reducción de velocidad")],
  [/^the target can't take reactions?(?:; its speed is halved; and it can take either an action or a bonus action on its turn, not both| until the start of X's next turn)\.$/i, missing("limita la reacción o las acciones del objetivo")],
  [/\bpush(?:es|ed)\b/i, missing("empuja al objetivo")],
  [/\bpulls?(?:ed)?\b/i, missing("atrae al objetivo")],
  [/\bmoved N\+ feet straight\b/i, missing("carga: derribo o daño extra solo si se ha movido 20 ft")],
  [/^(?:DMG)?,? ?(?:or|plus) DMG(?: damage)? if .*$/i, missing("daño distinto según la situación (ventaja, ensangrentado…)")],
  [/\bstarts burning\b/i, missing("prende fuego al objetivo")],

  /* ---- vida máxima, fuerza, caída a 0 ---- */
  [/hit point maximum|strength score decreases/i, (s, ctx) => (RIDERS.some((r) => r.match.some((re) => re.test(s.replace(/\bN\b/g, "1d4")))) && !/regains? hit points/i.test(s) ? used("riders") : missing("reducción del máximo de PG (o curarse con ella)"))],
  [/^the target dies if this reduces that score to N\.$/i, used("riders")],
  [/^if the target is reduced to N hit points by this attack, the target becomes stable but has the poisoned condition for N hour\.$|^if this damage reduces the target to N hit points, the target becomes stable, and it has the poisoned condition for N hour\.$/i, used("size", "condición «a 0 PG»")],
  [/^that has N hit points\.$|^the target dies, and X regains DMG\.$/i, used("drainHeal")],
  [/^X explodes <activation_condition>\.$/i, used("death")],
  [/^(?:if the target is a creature, )?(?:and )?X attaches to (?:it|the target)\.$|^while attached, X can't make ITEM attacks, and the target takes DMG damage at the start of each of X's turns\.$|^while attached, X can't make proboscis attacks, and the target takes DMG damage at the start of each of X's turns\.$/i, (s, ctx) => (ctx.attach ? used("attach") : missing("adherirse al objetivo"))],
  [/^the target or a creature within N feet of it can detach X as an action,?[^.]*\.$|^X can detach itself by spending N feet of its movement\.$/i, (s, ctx) => (ctx.attach ? missing("despegarse de la criatura adherida (acción de un PJ)") : missing("adherirse al objetivo"))],

  /* ---- rasgos con ejecutor ---- */
  [/^X has advantage on an attack roll against a creature if at least one of X's allies is within N feet of the creature and the ally doesn't have the incapacitated condition\.$/i, used("packTactics")],
  [/^(?:X|the avatar) can move through other creatures and objects as if they were difficult ?terrain\.$/i, used("incorporeal")],
  [/^it takes (?:DMG|N force) damage if it ends its turn inside an object\.$/i, missing("daño por acabar el turno dentro de un objeto")],
  [/^if X fails a saving throw, it can choose to succeed instead\.$/i, used("legendaryResistance")],
  [/^X is <activation_condition>\.$|^X adds (?:<roll_formula>|N) to its AC against that attack, possibly causing it to miss\.$/i, (s, ctx) => (ctx.defense ? used("parry") : missing("reacción"))],
  [/^X casts invisibility on itself, requiring no spell components and using [a-z]+ as the spellcasting ability\.$/i, used("invisibility")],

  /* ---- conjuros (cada conjuro se juzga por su actividad) ---- */
  [/^X casts one of the following spells, .*:$|^X casts (?:the )?[\w' ]+(?: spell)?(?: \(level N version\))?, (?:requiring|using) [^.]*\.$/i, none("cabecera: cada conjuro se juzga por separado")],
  [/^(?:at will:|N\/day(?: each)?:)?$/i, none("cabecera")],

  /* ---- sin efecto en un combate de la mazmorra ---- */
  [/^X can breathe (?:air and water|only underwater)\.$|^it can hold its breath for .*\.$|^X can hold its breath for N (?:hours?|minutes)\.$|^X can breathe air and water, but it must be submerged .*\.$/i, none("respiración: no hay combate bajo el agua")],
  [/^(?:if|whenever) X (?:dies|is destroyed) outside .*\.$|^if destroyed, X (?:gains|reforms) .*\.$|^if it dies, X returns to life in .*\.$|^if X dies, it returns to life in .*\.$|^only a wish spell can prevent this trait .*\.$/i, none("vuelve a la vida otro día")],
  [/^X can't shape-shift\.$/i, none("ningún PJ lo cambia de forma")],
  [/^X deals double damage to objects and structures\.$/i, none("no se atacan objetos")],
  [/^X sheds bright light in a N-foot radius and dim light for an additional N feet\.$/i, missing("ilumina a su alrededor")],
  [/^X knows if it hears a lie\.$|^no magic can observe X remotely .*\.$|^wisdom \(insight\) checks made to ascertain its .*\.$|^X's thoughts can't be read .*\.$|^X can communicate with beasts and plants .*\.$|^while X is on the same plane of existence as its master, .*telepathically.*\.$|^while X and its vampire master are .*\.$|^if a creature X can see communicates telepathically .*\.$/i, none("comunicación, mentiras o detección a distancia")],
  [/^X can (?:mimic|see N feet into the ethereal plane) .*\.$|^X can mimic .*\.$|^a (?:creature that hears the sounds|hearer) can (?:tell|discern) .*\.$/i, none("imitar sonidos o ver el plano etéreo")],
  [/^X (?:can pinpoint the location of|senses magic within) .*\.$|^this trait otherwise works like the detect magic spell .*\.$/i, none("detecta tesoros, metales o magia")],
  [/^X counts as one size larger for the purpose of determining its carrying capacity\.$|^X can't wear or carry anything\.$/i, none("carga")],
  [/^the spear magically returns to X's hand immediately after a ranged attack\.$|^the sword magically returns .*\.$/i, none("el arma nunca se agota")],
  [/^X can move through a space as narrow as N inch without expending extra movement to do so\.$/i, missing("pasar por huecos estrechos")],
  [/^X can climb difficult surfaces, including along ceilings, without needing to make an ability check\.$/i, none("trepar por paredes: el mapa es plano")],
  [/^X can move across and climb icy surfaces .*\.$|^additionally, difficult terrain composed of ice or snow .*\.$/i, none("no hay terreno de hielo")],
  [/^X ignores movement restrictions caused by webs, .*\.$/i, missing("ignora las telarañas")],
  [/^X's long jump is up to .*\.$|^with a N-foot running start, X can long jump .*\.$|^X's jump distance is determined .*\.$/i, none("saltos largos: el mapa es plano")],
  [/^a humanoid (?:slain|reduced) .* rises .*\.$|^if a humanoid is slain by this attack, a X rises .*\.$|^X can have no more than .*\.$/i, none("ocurre horas después")],
  [/^foundry note .*$|^when the target roll's their d4 .*$|^you can enable the AE in the effects tab .*$/i, none("nota de Foundry")],
  [/^any equipment it is wearing or carrying isn't transformed\.$|^(?:its game statistics, other than its size, are|other than its size, its game statistics are) the same in each form\.$/i, none("cambiar de aspecto no altera sus datos")],
  [/^X shape-shifts? into a (?:small or medium|medium or small) humanoid(?: or a large giant)?, or it returns to its true form\.$/i, none("cambiar de aspecto no altera sus datos")],
  [/^when X finishes a long rest, .*\.$/i, none("tras un descanso largo")],
  [/^(?:if the target is a flammable object .*)$/i, none("no se atacan objetos")],
  [/^if X sees its reflection in .*, X must make this save\.$/i, none("no hay espejos en la mazmorra")],
  [/^while underwater, .*$|^being underwater doesn't .*$/i, none("no hay combate bajo el agua")],
  [/^(?:if X dies in the nine hells, it revives|X can't enter a residence without|X takes N acid damage if it ends its turn in running water|X has a N chance of knowing the wish|if X knows it, X can cast it only|if X casts the spell for the creature|once X has cast it three times).*$/i, none("no ocurre en la mazmorra")],
  [/^X has proficiency in one skill .*\.$/i, none("pruebas fuera de combate")],
  [/^(?:if the cursed target drops to N hit points, it instead becomes|the target is cursed\.).*$/i, missing("maldición")],

  /* ---- reconocidas y sin hacer (motivo claro para el backlog) ---- */
  [/^X has advantage on saving throws against spells and other magical effects\.$/i, missing("Resistencia mágica")],
  [/^X automatically succeeds on saving throws against spells .*\.$/i, missing("Resistencia mágica superior")],
  [/^X regains (?:<healing_formula>|N) hit points at the start of each of its turns if it has at least N hit point\.$/i, (s, ctx) => (ctx.regeneration ? used("regeneration") : missing("Regeneración sin cantidad en los datos"))],
  [/^X doesn't provoke an opportunity attack when it (?:flies|moves) out of an enemy's reach\.$/i, (s, ctx) => (ctx.noProvoke ? used("noProvoke") : missing("no provoca ataques de oportunidad"))],
  [/^while in (?:sunlight|bright light), .*$/i, missing("sensibilidad a la luz")],
  [/^while bloodied, X has advantage .*\.$/i, missing("ventaja ensangrentado")],
  [/^X has advantage on attack rolls against any creature that doesn't have all its hit points\.$/i, missing("Frenesí de sangre")],
  [/^if damage reduces X to N hit points, it makes a constitution saving throw .*$|^on a successful save, X drops to N hit point instead\.$/i, missing("Fortaleza de no muerto")],
  [/^whenever X is subjected to [a-z]+ damage, it .*regains a number of hit points .*\.$/i, missing("absorbe un tipo de daño")],
  [/^X takes the (?:dash|disengage|dash, the disengage,)[^.]*\.$|\bhide action\b/i, missing("Esconderse, Correr o Destrabarse como acción adicional")],
  [/^the swarm can occupy another creature's space .*\.$/i, missing("el enjambre entra en la casilla de otra criatura")],
  [/^the swarm can't regain hit points or gain temporary hit points\.$/i, missing("el enjambre no se cura")],
  [/^X needn't spend extra movement to move a creature it is grappling\.$/i, missing("arrastrar al agarrado")],
  [/^X (?:jumps|teleports) up to .*$/i, missing("salto o teletransporte táctico")],
  [/\bswallow(?:ed|s|ing)?\b/i, missing("tragar al objetivo")],
  [/\b(?:at the (?:start|end) of each of (?:its|X's) turns|starts its turn)\b/i, missing("efecto al inicio o al final del turno")]
];

/** «Fireball (level N version), Invisibility N/Day Each:»: solo nombres de conjuros (en un rasgo que los lanza). */
function isSpellList(s) {
  const parts = s.replace(/\([^)]*\)/g, "").replace(/N\/day(?: each)?\s*:?/gi, "").replace(/[.:]\s*$/, "").split(",").map((x) => x.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((x) => /^(?:or )?[A-Z][\w']*(?: (?:of|from|and|without|with|the|[A-Z][\w']*))*$/.test(x));
}

/** Veredicto de una frase ya normalizada. ctx: { statuses: Set, changes: [claves], defense, attach, casts }. */
export function sentenceVerdict(sentence, ctx = {}) {
  const c = { statuses: new Set(asArray(ctx.statuses)), changes: ctx.changes ?? [], defense: !!ctx.defense, attach: !!ctx.attach, specials: asArray(ctx.specials), regeneration: !!ctx.regeneration, noProvoke: !!ctx.noProvoke };
  if (ctx.casts && isSpellList(sentence)) return none("lista de conjuros: cada uno se juzga por separado");
  for (const [re, v] of RULES) {
    if (!re.test(sentence)) continue;
    return typeof v === "function" ? v(sentence, c) : v;
  }
  return missing("texto sin regla");
}

/* ======================= Conjuros ======================= */

/** Conjuros que el módulo resuelve enteros: solo daño con salvación o ataque, curación, o un estado de los datos. */
const SPELLS_USED = new Set(["fireball", "lightning-bolt", "cone-of-cold", "shatter", "scorching-ray", "flame-strike", "chain-lightning", "ice-storm",
  "harm", "cure-wounds", "healing-word", "sleep", "hold-person", "hold-monster", "charm-person", "charm-monster", "ray-of-sickness", "finger-of-death", "magic-missile", "invisibility"]);
/** Conjuros sin nada que hacer en el combate, con el motivo (lista cerrada, pendiente de la aprobación del usuario). */
const SPELLS_NONE = {
  "tarda más de una acción en lanzarse": ["scrying", "control-weather", "identify", "geas", "augury", "dream", "commune", "animate-dead", "raise-dead", "clairvoyance", "find-familiar",
    "wind-walk", "creation", "heroes-feast", "legend-lore", "resurrection", "create-undead", "hallow", "forbiddance", "glyph-of-warding"],
  "detecta o comunica": ["detect-magic", "detect-evil-and-good", "detect-thoughts", "speak-with-animals", "speak-with-dead", "tongues", "sending", "locate-object", "zone-of-truth",
    "animal-messenger", "animal-friendship", "comprehend-languages"],
  "trucos y utilidades sin regla de combate": ["thaumaturgy", "prestidigitation", "druidcraft", "elementalism", "mage-hand", "minor-illusion", "unseen-servant", "create-food-and-water",
    "water-breathing", "modify-memory", "remove-curse"],
  "engaño sin regla de combate": ["disguise-self", "major-image", "project-image"],
  "ya está contado en la ficha (lo lanza antes del combate)": ["mage-armor", "mind-blank"],
  "sacaría a la criatura del combate": ["plane-shift", "teleport", "word-of-recall"],
  "solo a petición de otro": ["wish"]
};
const SPELL_NONE_WHY = new Map(Object.entries(SPELLS_NONE).flatMap(([why, ids]) => ids.map((id) => [id, why])));

/** Veredicto de un conjuro por su identificador. Uno que no esté en ninguna lista es «falta». */
export function spellVerdict(identifier = "", name = "") {
  const id = lc(identifier);
  if (SPELLS_USED.has(id)) return id === "invisibility" ? used("invisibility") : used("cast");
  if (SPELL_NONE_WHY.has(id)) return none(SPELL_NONE_WHY.get(id));
  return missing(`conjuro ${name || id || "?"} sin implementar entero`);
}

/* ======================= Auditoría de la criatura ======================= */

const OBJECTS_NONE = /^(?:holy-symbol|arcane-focus|druidic-focus|component-pouch|thieves-tools|wand|quarterstaff|crystal|orb|rod|staff|spellbook|rope.*)$/;

/**
 * Texto inglés de un objeto: el original de Babele, el de la ficha si está en inglés, o el de la tabla del compendio
 * (`fallback(item)`, para fichas traducidas sin original). null = no hay texto que las reglas entiendan.
 */
export function englishText(item = {}, fallback = null) {
  const bp = item.flags?.babele?.originalPayload ?? {};
  const orig = bp.description?.value ?? bp.description ?? bp.system?.description?.value ?? null;
  if (orig) return String(orig);
  const d = item.system?.description;
  const own = String((d && typeof d === "object" ? d.value : d) ?? "");
  if (looksEnglish(own)) return own;
  return fallback?.(item) ?? null;
}

const num = (v) => Number(v) || 0;
const list = (v) => asArray(v?.value ?? v).filter(Boolean);

/** Datos del actor que no son objetos: defensas, inmunidades, sentidos, velocidades, recursos. */
function actorElements(sys = {}, { hasLegendaryItems = false, hasResistanceItem = false } = {}) {
  const out = [];
  const add = (part, value, v) => out.push({ item: "(ficha)", part, text: value, ...v });
  const tr = sys.traits ?? {};
  for (const [k, label] of [["dr", "Resistencias"], ["di", "Inmunidades al daño"], ["dv", "Vulnerabilidades"]]) {
    if (list(tr[k]).length) add(label, list(tr[k]).join(", "), used("defenses"));
    if (String(tr[k]?.custom ?? "").trim()) add(label, tr[k].custom, missing("defensa escrita a mano: dnd5e no la aplica"));
  }
  if (Object.keys(tr.dm?.amount ?? {}).length) add("Modificadores de daño", Object.keys(tr.dm.amount).join(", "), used("defenses"));
  if (list(tr.ci).length) add("Inmunidades a estados", list(tr.ci).join(", "), used("conditionImmunity"));
  const s = sys.attributes?.senses ?? {}, r = s.ranges ?? s;
  for (const k of ["darkvision", "blindsight", "tremorsense", "truesight"]) if (num(r[k])) add("Sentidos", `${k} ${num(r[k])}`, used("senses"));
  const mv = sys.attributes?.movement ?? {};
  for (const k of ["walk", "fly", "climb", "swim"]) if (num(mv[k])) add("Velocidad", `${k} ${num(mv[k])}`, used("speed"));
  if (num(mv.burrow)) add("Velocidad", `burrow ${num(mv.burrow)}`, missing("excavar"));
  if (num(sys.resources?.legact?.max) && !hasLegendaryItems) add("Acciones legendarias", String(sys.resources.legact.max), missing("acciones legendarias sin datos"));
  if (num(sys.resources?.legres?.max) && !hasResistanceItem) add("Resistencia legendaria", String(sys.resources.legres.max), used("legendaryResistance"));
  return out;
}

/**
 * Auditoría total. `midi`: ¿está activo Midi-QOL? (lo que el módulo solo hace sin él cuenta como falta).
 * Devuelve lo mismo que auditActor (compatibilidad) y además:
 *   elements: [{ item, part, text, status: used|none|missing, by, why }]   todo lo que tiene, sin excepción
 *   missing:  [«objeto: motivo»]                                          sin repetir
 *   playable: true solo si no falta nada
 */
export function auditCreature(actor = {}, { spellDc = null, midi = false, fallback = null } = {}) {
  // Las reglas de texto leen siempre el inglés (una ficha traducida da el mismo resultado que la original).
  const texts = new Map();
  const items = asArray(actor.items).map((i) => {
    if (i.type === "spell") return i;
    const en = englishText(i, fallback);
    const out = en === null ? i : { ...i, flags: { ...i.flags, babele: undefined }, system: { ...i.system, description: { value: en } } };
    texts.set(out, en);
    return out;
  });
  const base = auditActor({ ...actor, items }, { spellDc });
  const names = creatureNames(actor);
  const elements = [];
  for (const item of items) {
    if (item.type === "spell" && item.flags?.dnd5e?.cachedFor) continue; // se juzga desde la actividad que lo lanza
    const acts = asArray(item.system?.activities);
    const id = lc(item.system?.identifier);
    const add = (part, text, v) => elements.push({ item: item.name, part, text, ...v });
    if (item.type === "spell") { add("conjuro", item.name, spellVerdict(id, item.name)); continue; }
    if (["loot", "container", "backpack", "tool", "consumable"].includes(item.type) && !acts.length) { add("objeto", item.name, none("objeto sin uso en combate")); continue; }
    if (OBJECTS_NONE.test(id) && item.type !== "weapon") { add("objeto", item.name, none("foco o herramienta")); continue; }
    if (item.type === "equipment" && !acts.length) {
      const armor = ["light", "medium", "heavy", "shield", "natural"].includes(item.system?.type?.value);
      add("objeto", item.name, armor ? used("armor") : none("objeto sin actividad"));
      continue;
    }
    const effects = asArray(item.effects);
    const statuses = new Set(effects.flatMap((e) => asArray(e?.statuses)));
    const changes = effects.flatMap((e) => asArray(e?.changes ?? e?.system?.changes).map((c) => String(c?.key ?? "")));
    const judged = base.abilities.filter((x) => x.item === item.name);
    const defense = judged.some((x) => x.kind === "defense");
    const attach = acts.some((a) => a.type === "damage" && lc(a.activation?.type) === "turnstart") && acts.some((a) => a.type === "attack");
    // 1) Actividades: quién las lanza.
    for (const [i, a] of acts.entries()) {
      const act = lc(a?.activation?.type);
      const part = a?.name || a?.type || "actividad";
      const j = judged[i] ?? null;
      if (a?.type === "cast") {
        const sp = linkedSpellOf(items, item._id ?? item.id, a);
        if (!sp) { add(part, "conjuro enlazado", missing("lanza un conjuro que no está en la ficha")); continue; }
        const v = spellVerdict(sp.system?.identifier, sp.name);
        if (v.status === "used" && ["reaction", "legendary", "lair", "mythic"].includes(act)) add(sp.name, act, missing(act === "reaction" ? "conjuro como reacción" : "conjuro como acción legendaria"));
        else add(sp.name, "conjuro", v);
        continue;
      }
      if (["legendary", "lair", "mythic"].includes(act)) {
        // legendaryAfterTurn solo juega ataques, salvaciones y daños con activación legendaria, sin moverse.
        add(part, "acción legendaria", ["attack", "save", "damage"].includes(a.type) ? used("cast", "acción legendaria") : missing("acción legendaria que mueve, ataca o lanza a través de otra"));
        continue;
      }
      if (a?.type === "attack") { add(part, "ataque", act === "action" || act === "bonus" ? (act === "bonus" ? missing("ataque como acción adicional") : used("attack")) : missing(`ataque con activación «${act || "ninguna"}»`)); continue; }
      if (a?.type === "check") { add(part, "prueba", none("prueba que hace el objetivo: la juzga el texto")); continue; }
      if (!j) { add(part, a?.type ?? "", missing("actividad sin evaluar")); continue; }
      if (a?.type === "heal" && ["special", "", "none", "turnstart", "turnend"].includes(act) && !["on-death"].includes(j.kind) && id !== "consume-life") { add(part, "curación", regenerationOf(item) ? used("regeneration") : missing("curación que nadie lanza")); continue; }
      if (a?.type === "damage" && ["special", "", "none", "turnstart", "turnend"].includes(act) && j.kind !== "on-death") { add(part, "daño", attach && act === "turnstart" ? used("attach") : missing("daño que nadie aplica (extra, aura o debilidad)")); continue; }
      if (j.status === "unsupported") { add(part, a?.type ?? "", missing(j.why)); continue; }
      if (j.kind === "defense") { add(part, "reacción", used("parry")); continue; }
      if (j.kind === "multiattack") { add(part, "multiataque", used("multiattack")); continue; }
      if (a?.type === "utility" || a?.type === "transform" || j.status === "ignorable") { add(part, a?.type ?? "", none("la juzga el texto")); continue; }
      add(part, a?.type ?? "", used(j.kind === "on-death" ? "death" : "cast", j.why));
    }
    // 2) Texto: cada frase.
    const raw = texts.get(item) ?? null;
    if (raw === null) { add("texto", item.name, missing("texto traducido sin el original en inglés")); continue; }
    const sentences = ruleSentences(plainRules(raw, { names }));
    if (!sentences.length && !acts.length) add("texto", "(vacío)", missing("rasgo sin texto ni actividad"));
    for (const s of sentences) add("texto", s, sentenceVerdict(s, { statuses, changes, defense, attach, casts: acts.some((a) => a?.type === "cast"),
      specials: acts.map((a) => plainRules(a?.target?.affects?.special ?? "", { names })).filter(Boolean), regeneration: !!regenerationOf(item), noProvoke: NO_PROVOKE[id] !== undefined }));
  }
  elements.push(...actorElements(actor.system, {
    hasLegendaryItems: items.some((i) => asArray(i.system?.activities).some((a) => lc(a?.activation?.type) === "legendary")),
    hasResistanceItem: items.some((i) => lc(i.system?.identifier) === "legendary-resistance") }));
  if (!elements.length) elements.push({ item: "(ficha)", part: "ficha", text: "", ...missing("ficha vacía") });
  // Lo que Midi-QOL no deja ejecutar.
  for (const e of elements) if (midi && e.status === "used" && EXECUTORS[e.by].midi === false) Object.assign(e, missing(`${EXECUTORS[e.by].what}: no salta con Midi-QOL activo`));
  const lacks = [...new Set(elements.filter((e) => e.status === "missing").map((e) => `${e.item}: ${e.why}`))];
  const count = (st) => elements.filter((e) => e.status === st).length;
  return { ...base, version: AUDIT_VERSION, midi: !!midi, elements, missing: lacks, unsupported: lacks, playable: lacks.length === 0,
    totals: { used: count("used"), none: count("none"), missing: count("missing") } };
}

/** Formas en que el texto nombra a la criatura: nombre, última palabra y genéricos («the dragon», «the golem»). */
function creatureNames(actor = {}) {
  const n = String(actor.flags?.babele?.originalName ?? actor.originalName ?? actor.name ?? "").replace(/\s*\([^)]*\)/g, "");
  const words = n.split(/[\s-]+/).filter((w) => w.length > 2);
  const multi = words.length > 1 ? [words.at(-1), words.slice(-2).join(" ")] : [];
  return [...new Set([n, ...multi, ...GENERIC])];
}
const GENERIC = ["{monster}", "monster"];

/** Resumen de muchas auditorías: jugables y qué falta, con cuántas criaturas desbloquearía cada cosa. */
export function creatureSummary(audits = []) {
  const reasons = new Map();
  const out = { creatures: audits.length, playable: 0, elements: 0, used: 0, none: 0, missing: 0 };
  for (const a of audits) {
    if (a.playable) out.playable += 1;
    for (const e of a.elements ?? []) { out.elements += 1; out[e.status] += 1; }
    const whys = new Set((a.elements ?? []).filter((e) => e.status === "missing").map((e) => e.why));
    for (const w of whys) { const r = reasons.get(w) ?? { why: w, creatures: 0, only: 0 }; r.creatures += 1; if (whys.size === 1) r.only += 1; reasons.set(w, r); }
  }
  out.playablePct = out.creatures ? Math.round((out.playable / out.creatures) * 1000) / 10 : 0;
  // Compatibilidad con la macro y la ventana de dificultad (auditSummary).
  return { ...out, activities: out.elements, ok: out.used, ignorable: out.none, unsupported: out.missing, reasons: [...reasons.values()].sort((a, b) => b.creatures - a.creatures).map((r) => ({ ...r, n: r.creatures })) };
}

/* ======================= Punto 1: Regeneración ======================= */

/**
 * Regeneración de un objeto (Oni, Trol, Miembro de trol, Guardián escudo): curación sobre sí mismo que se activa sola al
 * empezar el turno. Por los datos: identificador «regeneration», o actividad de curación «special»/«turnStart» cuya
 * condición habla del inicio del turno. Una curación normal (acción) → null.
 * @returns {null | { formula: string, activityId: string }}
 */
export function regenerationOf(item = {}) {
  const isRegen = lc(item.system?.identifier) === "regeneration";
  for (const a of asArray(item.system?.activities)) {
    if (a?.type !== "heal" || !["special", "turnstart"].includes(lc(a.activation?.type))) continue;
    if (!isRegen && lc(a.activation?.type) !== "turnstart" && !/starts? (?:its|each of its) turns?|start of (?:each of )?its turns?/i.test(a.activation?.condition ?? "")) continue;
    const h = a.healing ?? {};
    const dice = num(h.number) && num(h.denomination) ? `${num(h.number)}d${num(h.denomination)}` : "";
    const formula = h.custom?.enabled && h.custom.formula ? String(h.custom.formula) : [dice, String(h.bonus ?? "").trim()].filter(Boolean).join(" + ");
    if (formula) return { formula, activityId: a._id ?? a.id ?? null };
  }
  return null;
}

/** Cuánto recupera: nunca con 0 PG, nunca por encima del máximo. → { heal, why } */
export function regenerationAmount({ hp = 0, max = 0, total = 0 } = {}) {
  if (!(num(hp) > 0)) return { heal: 0, why: "a 0 PG no se regenera" };
  if (num(hp) >= num(max)) return { heal: 0, why: "PG al máximo" };
  return { heal: Math.max(0, Math.min(Math.floor(num(total)), num(max) - num(hp))), why: null };
}

/* ======================= Punto 2: Vuelo rasante y Ágil ======================= */

const NO_PROVOKE = { flyby: "fly", agile: null };
/**
 * Rasgo que evita los ataques de oportunidad al alejarse. *Flyby* solo si se mueve volando; *Agile*, siempre.
 * @param {{ identifier?: string, name?: string }[]} items
 * @param {string} action  acción de movimiento («fly», «walk»…)
 * @returns {string|null}  nombre del rasgo
 */
export function noProvokeTrait(items = [], action = "walk") {
  for (const i of asArray(items)) {
    const need = NO_PROVOKE[lc(i?.identifier)];
    if (need === undefined || (need && need !== action)) continue;
    return i.name ?? i.identifier;
  }
  return null;
}

/* ======================= Ventana de criaturas (punto 5) ======================= */

/**
 * Criaturas completas para una región. Nunca devuelve una incompleta. Si en la ventana de PX no queda ninguna, se amplía a
 * las completas más cercanas que quepan en el presupuesto del grupo más fuerte; si tampoco hay para el grupo más débil, se
 * añaden las más baratas. Sin ninguna: lista vacía y la región no se puebla.
 * @param {{ complete: {xp:number}[], lo:number, hi:number, weakest:number, strongest:number }} o  complete: ya filtradas
 */
export function completeWindow({ complete = [], lo = 0, hi = Infinity, weakest = 0, strongest = Infinity } = {}) {
  const inWin = complete.filter((c) => c.xp >= lo && c.xp <= hi);
  const extra = [];
  const near = (arr, ref) => [...arr].sort((a, b) => Math.abs(a.xp - ref) - Math.abs(b.xp - ref));
  if (inWin.length < 3) extra.push(...near(complete.filter((c) => !inWin.includes(c) && c.xp <= strongest), hi).slice(0, 4 - inWin.length));
  const all = [...inWin, ...extra];
  if (all.length && !all.some((c) => c.xp <= weakest)) { const cheap = near(complete.filter((c) => !all.includes(c) && c.xp <= weakest), weakest)[0]; if (cheap) { all.push(cheap); extra.push(cheap); } }
  return { window: all, widened: extra.length, empty: !all.length };
}
