// Reglas puras de la v1.1.16 (sin Foundry). Backlog: claude/backlog-1.1.16.md. Pruebas: tests/v1116.test.mjs.

const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v[Symbol.iterator] === "function" && typeof v !== "string" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);

/* ======================= 2: ventana de uso de dnd5e ======================= */

// En los demás tipos (invocar, transformar, encantar, orden, lanzar desde un objeto) la ventana sirve para elegir.
const PLAIN_TYPES = new Set(["attack", "damage", "save", "heal", "utility", "check"]);

/**
 * ¿Hay algo que elegir en la ventana de uso de dnd5e? dnd5e 6 la abre siempre que el uso gasta algo, aunque solo haya un botón
 * (log del 16/12: Sneak Attack, 18:21:23 → 18:21:35). `usage` es la configuración que dnd5e ya ha preparado: `scaling` vale
 * false cuando no se puede subir de nivel.
 * @param {{ type?: string, usage?: object, concentrating?: boolean, scaling?: boolean }} o  concentrating: el actor ya se concentra en algo;
 *   scaling: hay más de un nivel o cantidad entre los que elegir (v1.1.17)
 * @returns {boolean}
 */
export function usageHasChoice({ type = "", usage = {}, concentrating = false, scaling = true } = {}) {
  if (!PLAIN_TYPES.has(type)) return true;
  if (usage?.scaling !== false && scaling) return true; // nivel del espacio, o cuánto se gasta
  return !!usage?.concentration?.begin && concentrating; // cambiar una concentración por otra
}

/* ======================= 1 y 7: ataques de los PJ ======================= */

/**
 * ¿Falta marcar un objetivo? Antes se tiraba, se gastaba el ataque y después llegaba el aviso (log del 16/12, 18:45:40).
 * @param {{ type?: string, targets?: number, template?: string }} o  template: los objetivos salen del área
 */
export function attackNeedsTarget({ type = "", targets = 0, template = "" } = {}) {
  return type === "attack" && !template && !(Number(targets) > 0);
}

/* ======================= 9: hechizado ======================= */

const DAMAGE_ENDS = [
  /\buntil\b[^.]*\b(?:you|it|the \w+)\b[^.]*\ballies\b[^.]*\b(?:damages?|deals?|harms?)\b/i, // Charm Person, Charm Monster
  /\bif (?:you|it|the \w+) or (?:one of |any of )?(?:your|its) allies (?:damages?|deals? (?:any )?damage)\b[^.]*\bends?\b/i, // Animal Friendship
  /\bif (?:it|the \w+) takes (?:any )?damage\b[^.]*\bends?\b/i, // Modify Memory
  /\bends?\b[^.]*\bif (?:it|the \w+) takes (?:any )?damage\b/i, // Hypnotic Pattern
  /\bhasta que\b[^.]*\baliad[oa]s\b[^.]*\bda[nñ][a-záéíóú]*/i,
  /\bsi\b[^.]*\b(?:aliad[oa]s\b[^.]*\bda[nñ]|recib\w+ (?:alg[uú]n |cualquier )?da[nñ]o|sufr\w+ (?:alg[uú]n |cualquier )?da[nñ]o)[^.]*\b(?:termina|acaba|finaliza)/i,
  /\b(?:termina|acaba|finaliza)\w*\b[^.]*\bsi\b[^.]*\b(?:recib|sufr)\w+ (?:alg[uú]n |cualquier )?da[nñ]o/i
];
/** ¿El hechizo termina cuando dañan al hechizado? No vale «repite la salvación cada vez que recibe daño» (Dominar persona). */
export function charmEndsOnDamage(text = "") {
  const clean = String(text ?? "").replace(/<[^>]+>/g, " ").replace(/&(?:amp;)?Reference\[[^\]]*\]/g, " ").replace(/\s+/g, " ");
  return clean.split(/(?<=\.)\s+/).some((s) => !/\b(?:repeats?|repite)\b/i.test(s) && DAMAGE_ENDS.some((re) => re.test(s)));
}

/**
 * Regla 2024 (*Charmed*): no puedes atacar a quien te hechizó ni elegirle como objetivo de efectos que hagan daño.
 * @param {{ type?: string, hasDamage?: boolean, charmers?: string[], targets?: string[] }} o  UUID de los tokens
 * @returns {string|null}  UUID del que le hechizó y está marcado, o null si puede
 */
export function charmBlocks({ type = "", hasDamage = false, charmers = [], targets = [] } = {}) {
  if (type !== "attack" && !hasDamage) return null;
  return asArray(targets).find((t) => asArray(charmers).includes(t)) ?? null;
}

/* ======================= 8: salas sin criaturas ======================= */

/** Mejor suma de PX sin pasar del presupuesto, pudiendo repetir criaturas (hasta `max`). Fracción del presupuesto, 0–1. */
export function fillRatio(xps = [], budget = 0, max = 14) {
  const unit = 5, B = Math.floor(budget / unit);
  const items = [...new Set(asArray(xps).map((x) => Math.round(Number(x) / unit)).filter((x) => x > 0 && x <= B))];
  if (!items.length || B <= 0) return 0;
  const n = new Uint16Array(B + 1).fill(65535); n[0] = 0;
  let best = 0;
  for (let x = 1; x <= B; x++) { for (const w of items) if (w <= x && n[x - w] + 1 < n[x]) n[x] = n[x - w] + 1; if (n[x] <= max) best = x; }
  return (best * unit) / budget;
}

/**
 * Criaturas de otros estilos de mapa para una región cuyo estilo no da para un encuentro (decisión del usuario, 16/12 19:54).
 * Solo completas y de la MISMA ventana de PX. Vacía si el estilo se basta.
 * @param {{ own: {key:string,xp:number}[], others: {key:string,xp:number}[], lo: number, hi: number, weakest: number, minFill?: number }} o
 *   own / others: ya filtradas (completas y bajo el tope de VD); weakest: presupuesto del grupo más pequeño
 */
export function otherStyleFill({ own = [], others = [], lo = 0, hi = Infinity, weakest = 0, minFill = 0.8 } = {}) {
  const inWin = (arr) => arr.filter((c) => c.xp >= lo && c.xp <= hi);
  const mine = inWin(own);
  const enough = (arr) => fillRatio(arr.map((c) => c.xp), weakest) >= minFill;
  if (enough(mine)) return [];
  const have = new Set(mine.map((c) => c.key));
  return inWin(others).filter((c) => !have.has(c.key));
}

/** Por qué una región se queda sin criaturas al empezar. Antes decía siempre «incompletas» (log del 16/12, 18:20:14). */
export function emptyRegionWhy({ inside = 0, incomplete = 0, crCap = null, cands = 0, chosen = 0 } = {}) {
  if (chosen > 0) return null;
  if (!inside) return "región sin reserva";
  if (cands > 0) return "nada cabe en el presupuesto: vacía";
  if (incomplete >= inside) return "solo hay criaturas incompletas: vacía";
  return `todas pasan del tope de VD de Aprendiz (${crCap === 0.25 ? "1/4" : crCap === 0.5 ? "1/2" : crCap})${incomplete ? " o están incompletas" : ""}: vacía`;
}

/* ======================= 4: ventanas ajenas en el ejecutor ======================= */

/** ¿Es una ventana que espera una respuesta? (diálogos, reacciones y confirmaciones; no hojas, barras ni el HUD). */
export function looksLikePrompt({ className = "", title = "" } = {}) {
  return /dialog|prompt|reaction|confirm/i.test(String(className)) || /reacci[oó]n|reaction|\?\s*$/i.test(String(title));
}
