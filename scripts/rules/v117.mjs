// Reglas puras de la v1.1.7 (sin Foundry): se prueban en Node (tests/v117.test.mjs).
// Cada función dice su punto del backlog 1.1.7 (claude/backlog-1.1.7.md) y el origen de la regla (D&D 2024, decisión del
// usuario o comportamiento observado en un log).

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : v instanceof Set ? [...v] : typeof v === "string" ? [v] : typeof v[Symbol.iterator] === "function" ? [...v] : Object.keys(v));

/* ======================= 31: markDefeated y Midi ======================= */

/**
 * ¿Es el error de Foundry "The _id [...] already exists"? Pasa cuando Midi pone *Muerto* justo antes que el módulo (los dos
 * usan el id fijo `dnd5edead0000000`). Logs del 06/12 (20:57:58) y del 07/12 (10:06:37, 10:09:00).
 * @param {unknown} err
 * @returns {boolean}
 */
export function isDuplicateIdError(err) {
  return /already exists within the parent collection/i.test(String(err?.message ?? err ?? ""));
}

/* ======================= 10: marcas (Hex, Hunter's Mark) ======================= */

/**
 * Partes de un `origin` de un efecto: actor, objeto y efecto (los que haya). Con dnd5e 6, la marca que el conjuro deja en
 * el objetivo tiene como origen el **efecto de concentración** del lanzador (`Actor.<id>.ActiveEffect.<id>`), no el
 * objeto; la 1.1.6 solo entendía `…Item.<id>` y descartaba siempre el daño de la marca (16 veces en el log del 05/12).
 * @param {string|null|undefined} origin
 * @returns {{ actorId: string|null, itemId: string|null, effectId: string|null, tokenId: string|null }}
 */
export function parseOrigin(origin) {
  const s = String(origin ?? "");
  const grab = (re) => s.match(re)?.[1] ?? null;
  return {
    actorId: grab(/(?:^|\.)Actor\.([^.]+)/),
    itemId: grab(/\.Item\.([^.]+)/),
    effectId: grab(/\.ActiveEffect\.([^.]+)/),
    tokenId: grab(/\.Token\.([^.]+)/)
  };
}

/**
 * ¿La marca que lleva el objetivo es de este lanzador y de este conjuro, con la concentración viva?
 * Vale si el efecto del objetivo (a) tiene como origen el objeto del conjuro del lanzador, (b) tiene como origen un efecto
 * de concentración vivo del lanzador cuyo objeto es el conjuro, o (c) está en las dependencias de esa concentración.
 * @param {{ targetEffects: Array<{ id?: string, uuid?: string, origin?: string }>, casterId: string, itemIds: string[],
 *   concentrations: Array<{ id: string, itemId: string|null, dependents?: string[] }> }} o
 *   `concentrations`: efectos de concentración vivos del lanzador, con el id del objeto de su origen y los uuid de sus
 *   dependientes (`flags.dnd5e.dependents`).
 * @returns {boolean}
 */
export function markOnTarget({ targetEffects = [], casterId, itemIds = [], concentrations = [] } = {}) {
  const items = new Set(list(itemIds).filter(Boolean));
  const liveConc = list(concentrations).filter((c) => c && (!items.size || items.has(c.itemId)));
  if (!liveConc.length) return false;
  const concIds = new Set(liveConc.map((c) => c.id));
  const deps = new Set(liveConc.flatMap((c) => list(c.dependents)));
  for (const e of list(targetEffects)) {
    if (!e) continue;
    if (e.uuid && deps.has(e.uuid)) return true;
    const o = parseOrigin(e.origin);
    if (o.actorId && casterId && o.actorId !== casterId) continue;
    if (o.effectId && concIds.has(o.effectId)) return true;
    if (o.itemId && items.has(o.itemId)) return true;
  }
  return false;
}

/* ======================= 11: curar a un enemigo ======================= */

/**
 * ¿Los objetivos de una curación del PJ son correctos tras el cambio de objetivo? Log del 04/12 (22:40:15): el módulo
 * dijo que cambiaba el objetivo a Aren, pero el relanzamiento salió con la serpiente y la curó.
 * @param {{ targetIds: string[], selfId: string }} o
 * @returns {boolean}
 */
export function retargetOk({ targetIds = [], selfId } = {}) {
  const ids = list(targetIds);
  return ids.length === 1 && ids[0] === selfId;
}

/* ======================= 12: ficha limpia al entrar ======================= */

/**
 * Qué efectos del PJ se quitan al llegar a la mazmorra. Decisión del usuario (08/12 18:57): "Quítalo TODO. Ficha limpia".
 * Se quitan todos los estados y todos los efectos temporales; se quedan los efectos fijos que vienen de sus objetos y
 * rasgos (los que se transfieren desde un objeto del propio actor y no tienen duración) y los que son de la propia ficha
 * sin estados ni duración (p. ej. bonificaciones permanentes que el GM puso a mano).
 * @param {Array<{ id: string, name?: string, statuses?: string[], transfer?: boolean, fromOwnItem?: boolean,
 *   temporary?: boolean, disabled?: boolean }>} effects
 * @returns {{ remove: string[], keep: string[] }}
 */
export function arrivalCleanPlan(effects = []) {
  const remove = [], keep = [];
  for (const e of list(effects)) {
    if (!e?.id) continue;
    const statuses = list(e.statuses);
    const fixed = !!e.fromOwnItem && !e.temporary && !statuses.length;
    const plain = !e.fromOwnItem && !e.temporary && !statuses.length;
    (fixed || plain ? keep : remove).push(e.id);
  }
  return { remove, keep };
}

/* ======================= 20: combate colgado ======================= */

/**
 * Estados de un rasgo en cualquier forma (lista, Set, texto, objeto con claves). Log del 07/12 (09:45:59): `info.conditions`
 * llegó como algo que no era una lista y `applyConditions` cortó el turno de los dos súcubos ("conditions is not iterable").
 * @param {unknown} v
 * @returns {string[]}
 */
export function conditionList(v) {
  if (v == null) return [];
  if (typeof v === "string") return v.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(v) || v instanceof Set) return [...v].map(String).filter(Boolean);
  if (typeof v === "object") return Object.entries(v).filter(([, on]) => on !== false && on != null).map(([k]) => k);
  return [];
}

/**
 * ¿El turno de un PNJ hay que pasarlo a la fuerza? Log del 07/12 (09:49:05): el turno del Súcubo B terminó como `abortado`
 * sin pasar el turno y el combate se quedó parado 20 minutos.
 * @param {{ result?: string|null, passed?: boolean, elapsedMs?: number, maxMs?: number, stillCurrent?: boolean }} o
 * @returns {{ force: boolean, why: string|null }}
 */
export function turnWatchdog({ result = null, passed = false, elapsedMs = 0, maxMs = 60000, stillCurrent = true } = {}) {
  if (passed || !stillCurrent) return { force: false, why: null };
  const r = lc(result);
  if (r === "abortado" || r.startsWith("error") || r === "excepción") return { force: true, why: `turno terminado como ${result} sin pasar` };
  if (num(elapsedMs) > num(maxMs, 60000)) return { force: true, why: `más de ${Math.round(num(maxMs, 60000) / 1000)} s en el turno` };
  return { force: false, why: null };
}

/* ======================= 21: daño directo ======================= */

/**
 * Daño directo pedido por un cliente. Decisión del usuario (08/12 18:48): "No debe ocurrir. Se bloquea por seguridad y se
 * anota el posible hack en el log". Ninguna petición de un cliente aplica daño: el módulo calcula él mismo los daños que no
 * automatiza Midi (Booming Blade al moverse).
 * @param {{ formula?: string, label?: string, targets?: string[] }} data
 * @returns {{ allowed: false, category: "daño-directo", why: string }}
 */
export function directDamageVerdict(data = {}) {
  return { allowed: false, category: "daño-directo", why: `daño directo pedido desde un cliente (${String(data?.formula ?? "sin fórmula").slice(0, 40)}): bloqueado` };
}

/* ======================= 17: concentración (primero Midi) ======================= */

/**
 * ¿Quién pide la salvación de concentración de un PJ por un daño? Decisión del usuario (08/12 18:48): "Primero Midi, y si
 * no puede, el módulo". Feedback del 05/12: salían dos salvaciones (la de Midi y la ventana del módulo).
 * @param {{ midiActive: boolean, viaMidi: boolean, midiSaveSeen?: boolean, waitedMs?: number, graceMs?: number,
 *   alreadyAsked?: boolean }} o
 *   `viaMidi`: el daño lo aplicó un flujo de Midi; `midiSaveSeen`: ya llegó la tirada de Midi para ese daño.
 * @returns {{ who: "midi"|"módulo"|"nadie", why: string }}
 */
export function concentrationAsker({ midiActive = false, viaMidi = false, midiSaveSeen = false, waitedMs = 0, graceMs = 3000, alreadyAsked = false } = {}) {
  if (alreadyAsked) return { who: "nadie", why: "ya se pidió una salvación por este daño" };
  if (midiSaveSeen) return { who: "midi", why: "Midi ya tiró la salvación" };
  if (midiActive && viaMidi && num(waitedMs) < num(graceMs, 3000)) return { who: "midi", why: "el daño es de Midi: la salvación es suya" };
  return { who: "módulo", why: midiActive && viaMidi ? "Midi no tiró la salvación a tiempo" : "daño sin Midi (plan B o del módulo)" };
}

/* ======================= 23: War Caster y trucos de hoja ======================= */

/**
 * Orden de los conjuros de *War Caster* en la ventana del ataque de oportunidad: trucos de hoja primero, después el resto,
 * sin límite (la 1.1.6 cortaba en 3).
 * @param {Array<{ blade?: boolean, level?: number, name?: string }>} spells
 * @returns {Array}
 */
export function warCasterOrder(spells = []) {
  return [...list(spells)].sort((a, b) => (b.blade ? 1 : 0) - (a.blade ? 1 : 0) || num(a.level) - num(b.level) || String(a.name).localeCompare(String(b.name)));
}

/* ======================= 24: reacciones en el plan B ======================= */

/**
 * Reacciones del PJ que se ofrecen tras un impacto de la IA en el plan B (sin Midi): conjuros y rasgos con activación
 * "reacción" que se disparan **al recibir daño** de una criatura (Hellish Rebuke y similares). Decisión del usuario (08/12
 * 18:48): en el plan B el módulo toma el control de las reacciones. Las que cambian el impacto o el daño (Shield, Absorb
 * Elements) necesitan la pregunta antes del daño y no entran aquí.
 * @param {Array<{ id: string, name: string, type: string, activation?: string, identifier?: string, text?: string,
 *   level?: number, slotFree?: boolean, usesLeft?: number|null }>} items
 * @param {{ reactionFree: boolean, damaged: boolean, conscious?: boolean }} ctx
 * @returns {Array<{ id: string, name: string }>}
 */
export function planBReactions(items = [], { reactionFree = true, damaged = false, conscious = true } = {}) {
  if (!reactionFree || !damaged || !conscious) return [];
  const ON_DAMAGE = /hellish-rebuke|reprensi[oó]n infernal|represalia infernal/i;
  const TEXT = /in response to (?:being damaged|taking damage)|when (?:you take damage|you are damaged)|que te acaba de da[nñ]ar|cuando recibes da[nñ]o|en respuesta a recibir da[nñ]o/i;
  const BEFORE = /absorb-elements|absorber elementos|^shield$|^escudo$|silvery-barbs|cutting-words/i;
  return list(items).filter((i) => {
    if (lc(i.activation) !== "reaction") return false;
    if (BEFORE.test(`${i.identifier ?? ""}`) || BEFORE.test(String(i.name ?? ""))) return false;
    if (!(ON_DAMAGE.test(`${i.identifier ?? ""} ${i.name ?? ""}`) || TEXT.test(String(i.text ?? "")))) return false;
    if (i.type === "spell" && num(i.level) > 0 && i.slotFree === false) return false;
    if (i.usesLeft != null && num(i.usesLeft) <= 0) return false;
    return true;
  }).map((i) => ({ id: i.id, name: i.name }));
}

/* ======================= 22: zonas (Espíritus guardianes, Spike Growth) ======================= */

/**
 * Datos de *Spirit Guardians* (2024): emanación de 15 ft, salvación de Sabiduría, 3d8 (+1d8 por nivel de espacio sobre 3),
 * radiante o necrótico según el alineamiento del lanzador (malvado = necrótico), mitad si supera; velocidad a la mitad
 * dentro; una vez por turno por criatura; al entrar (o al alcanzarla la emanación) y al terminar el turno dentro.
 * @param {{ slotLevel?: number, alignment?: string, dc?: number }} o
 * @returns {{ radiusFt: number, dice: string, type: "radiant"|"necrotic", dc: number, save: "wis", half: true }}
 */
export function spiritGuardiansSpec({ slotLevel = 3, alignment = "", dc = 13 } = {}) {
  const lv = Math.max(3, Math.floor(num(slotLevel, 3)));
  const evil = /evil|malvad|maligno|\bce\b|\ble\b|\bne\b/i.test(String(alignment ?? ""));
  return { radiusFt: 15, dice: `${3 + (lv - 3)}d8`, type: evil ? "necrotic" : "radiant", dc: num(dc, 13), save: "wis", half: true };
}

/**
 * ¿Hay que pedir la salvación de la zona a esta criatura ahora? Una vez por turno por criatura. Disparadores 2024: entrar en
 * la emanación (también cuando la emanación entra en su espacio porque se mueve el lanzador) y terminar el turno dentro.
 * Al lanzarla, quien ya está dentro **no** salva (solo recibe la velocidad a la mitad).
 * @param {{ event: "cast"|"enter"|"turn-end", inside: boolean, wasInside?: boolean, turnKey: string, hitKeys?: Set<string>|string[] }} o
 * @returns {{ save: boolean, why: string }}
 */
export function zoneTrigger({ event, inside = false, wasInside = false, turnKey = "", hitKeys = [] } = {}) {
  if (event === "cast") return { save: false, why: "al lanzarla no se salva (2024)" };
  if (!inside) return { save: false, why: "fuera de la zona" };
  if (new Set(list(hitKeys)).has(turnKey)) return { save: false, why: "ya la sufrió este turno" };
  if (event === "enter") return wasInside ? { save: false, why: "ya estaba dentro" } : { save: true, why: "entra en la zona" };
  if (event === "turn-end") return { save: true, why: "termina el turno dentro" };
  return { save: false, why: "evento desconocido" };
}

/**
 * Daño de *Spike Growth* (2024: 2d4 de perforante por cada 5 ft que se mueve dentro de la zona) para un recorrido.
 * @param {{ cellsInside: number, gridFt?: number }} o
 * @returns {{ times: number, formula: string|null }}
 */
export function spikeGrowthDamage({ cellsInside = 0, gridFt = 5 } = {}) {
  const ft = Math.max(0, Math.floor(num(cellsInside))) * num(gridFt, 5);
  const times = Math.floor(ft / 5);
  return { times, formula: times ? `${times * 2}d4` : null };
}

/* ======================= 30, 33 y 34: registro ======================= */

/** Niveles del registro, de más a menos grave. */
export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug"];
/** Categorías del registro. Integridad y errores se guardan siempre. */
export const LOG_CATEGORIES = ["partida", "combate", "ia", "pj", "efectos", "integridad", "diagnostico", "errores"];
export const LOG_ALWAYS = new Set(["integridad", "errores"]);

const DEBUG_TYPES = new Set(["eval", "token-update", "combat-skip", "dg-request", "ai-path-debug", "status-dedup", "dg-trace", "scope-skip"]);
const WARN_RE = /^(integrity|midi-skip|dg-alt-mode|zone-unsupported|ai-stuck|log-trimmed|dg-rewards-mismatch|client-version-mismatch|ai-turn-watchdog|art-missing|pc-economy-denied|pc-rest-denied|llm-backend-down|ai-llm-fallback|midi-late-workflow|executor-stall|foreign-comba|midi-attack-retry|room-cancelled|combat-stall-fixed|combat-turn-change|dg-sheet-warnings|log-retry|dg-spectate-vision-empty|ai-flee-aborted|pc-feature-denied|executor-dialog|encounter-empty)/; // v1.1.9: foreign-comba…room-cancelled; v1.1.10: el resto

/**
 * Nivel y categoría de un tipo de evento. Petición del usuario (08/12 18:48): sección de registro con un desplegable de
 * nivel que elige las opciones exactas.
 * @param {string} type
 * @param {object} [e] evento (para `llm-*` fallidos y `ai-llm-plan ok: false`)
 * @returns {{ level: string, category: string }}
 */
export function classifyEvent(type, e = {}) {
  const t = String(type ?? "");
  let category = "partida";
  if (/^(error|ai-error|fatal)/.test(t)) category = "errores";
  else if (/^integrity/.test(t)) category = "integridad";
  else if (t === "diag-health") category = "partida"; // v1.1.8 (#9): la salud del ejecutor se ve con *info*
  else if (/^(diag-|eval$|token-update$|dg-request$|dg-trace$|scope-)/.test(t)) category = "diagnostico";
  else if (/^(ai-|llm-|npc-)/.test(t)) category = "ia";
  else if (/^pc-|^stealth|^concentration/.test(t)) category = "pj";
  else if (/^(effect-|zone-|edge-|status-)/.test(t)) category = "efectos";
  else if (/^(combat-|initiative|encounter|sighting|crit-|start-by)/.test(t)) category = "combate";
  let level = "info";
  if (t === "fatal") level = "fatal";
  else if (/^(error|ai-error)$/.test(t)) level = "error";
  else if (DEBUG_TYPES.has(t)) level = "debug";
  else if (WARN_RE.test(t) || (/^(llm-|ai-llm-plan)/.test(t) && e && e.ok === false)) level = "warn";
  return { level, category };
}

/**
 * v1.1.8 (backlog 1.1.8 #9): categorías que tienen algún tipo de evento de cada nivel, según `classifyEvent`. Es la tabla
 * que marca las casillas: con la 1.1.7 todas salían marcadas con cualquier nivel (el usuario lo vio el 08/12). La tabla
 * y `shouldLog` salen de la misma clasificación; `tests/v118.test.mjs` comprueba que no discrepan.
 */
export const LOG_CATEGORY_MIN_LEVEL = {
  errores: "error", integridad: "warn", partida: "warn", ia: "warn", pj: "warn", efectos: "warn", combate: "info", diagnostico: "debug"
};

/**
 * Configuración del registro a partir del nivel elegido.
 * v1.1.8 (#9): con un nivel fijo se marcan las categorías que tienen eventos de ese nivel o más graves (integridad y
 * errores, siempre). Con "custom": las casillas guardadas; si no hay, las del nivel mínimo (`current.minLevel`).
 * @param {string} level  "debug" | "info" | "warn" | "error" | "fatal" | "custom"
 * @param {{ categories?: Record<string, boolean>, minLevel?: string }} [current]
 * @returns {{ level: string, categories: Record<string, boolean> }}
 */
export function logPreset(level, current = {}) {
  const lv = LOG_LEVELS.includes(level) ? level : level === "custom" ? "custom" : "info";
  const rank = (l) => LOG_LEVELS.indexOf(l);
  const base = lv === "custom" ? (LOG_LEVELS.includes(current?.minLevel) ? current.minLevel : "info") : lv;
  const categories = {};
  for (const c of LOG_CATEGORIES) {
    const byLevel = rank(LOG_CATEGORY_MIN_LEVEL[c] ?? "info") <= rank(base);
    categories[c] = lv === "custom" ? (current?.categories?.[c] ?? byLevel) : byLevel;
  }
  for (const c of LOG_ALWAYS) categories[c] = true;
  return { level: lv, categories };
}

/**
 * ¿Se guarda este evento con esta configuración? Integridad, errores y fatal siempre.
 * @param {{ type: string }} e
 * @param {{ level?: string, categories?: Record<string, boolean>, minLevel?: string }} cfg
 *   `minLevel`: con "custom", el nivel mínimo que se guarda (por defecto info).
 * @returns {boolean}
 */
export function shouldLog(e, cfg = {}) {
  const { level, category } = classifyEvent(e?.type, e);
  if (level === "fatal" || level === "error" || LOG_ALWAYS.has(category)) return true;
  const chosen = cfg.level === "custom" ? (cfg.minLevel ?? "info") : (cfg.level ?? "info");
  const rank = (l) => LOG_LEVELS.indexOf(l);
  if (rank(level) > rank(LOG_LEVELS.includes(chosen) ? chosen : "info")) return false;
  const cats = cfg.categories ?? {};
  return cats[category] !== false;
}

/**
 * Nombre del archivo de un lote del registro: `<carpeta>/<AAAA-MM-DD>/<HHMMSS>-<seq>.json` (hora UTC).
 * @param {{ base: string, at: number, seq: number }} o
 * @returns {{ dir: string, dayDir: string, file: string, name: string }}
 */
export function logChunkPath({ base, at, seq = 0 }) {
  const d = new Date(at);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  const day = `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  // v1.1.8 (#10): `.json`. Foundry 14 no deja subir `.jsonl` («disallowed extension», log del 08/12 18:33–18:36).
  const name = `${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}-${p(seq, 4)}.json`;
  const dayDir = `${base}/${day}`;
  return { dir: base, dayDir, file: `${dayDir}/${name}`, name };
}

/**
 * Eventos a JSON Lines.
 * @param {object[]} events
 * @returns {string}
 */
export function toJsonl(events = []) {
  return list(events).map((e) => JSON.stringify(e)).join("\n") + (list(events).length ? "\n" : "");
}

/**
 * Lee JSON Lines (ignora líneas rotas).
 * @param {string} text
 * @returns {object[]}
 */
export function fromJsonl(text = "") {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch (err) { /* línea rota: se ignora */ }
  }
  return out;
}

/**
 * v1.1.8 (#10): eventos a un array JSON válido con un evento por línea (`[\n{…},\n{…}\n]`): se puede leer con
 * `JSON.parse` y seguir buscando línea a línea.
 * @param {object[]} events
 * @returns {string}
 */
export function toJsonArray(events = []) {
  const rows = list(events).map((e) => JSON.stringify(e));
  return rows.length ? `[\n${rows.join(",\n")}\n]\n` : "[]\n";
}

/**
 * Lee un lote del registro: array JSON (1.1.8) o JSON Lines (1.1.7). Las líneas rotas se ignoran.
 * @param {string} text
 * @returns {object[]}
 */
export function fromJsonArray(text = "") {
  const t = String(text ?? "").trim();
  if (!t) return [];
  if (t.startsWith("[")) {
    try { const a = JSON.parse(t); if (Array.isArray(a)) return a.filter((e) => e && typeof e === "object"); } catch (err) { /* línea a línea */ }
    const out = [];
    for (const line of t.split(/\r?\n/)) {
      const l = line.trim().replace(/^\[/, "").replace(/,$/, "").replace(/\]$/, "").trim();
      if (!l) continue;
      try { out.push(JSON.parse(l)); } catch (err) { /* rota */ }
    }
    return out;
  }
  return fromJsonl(t);
}

/**
 * v1.1.8 (#10): ¿Foundry deja subir un archivo con esta extensión? `allowed` = `CONST.UPLOADABLE_FILE_EXTENSIONS` (objeto
 * extensión → MIME o lista). Sin la lista (Node, versión antigua) se da por buena.
 * @param {string} name
 * @param {Record<string,string>|string[]|null} allowed
 * @returns {boolean}
 */
export function uploadExtensionAllowed(name, allowed) {
  const ext = String(name ?? "").toLowerCase().split(".").pop();
  if (!allowed) return true;
  const keys = Array.isArray(allowed) ? allowed : Object.keys(allowed);
  return keys.map((k) => String(k).toLowerCase().replace(/^\./, "")).includes(ext);
}

/* ======================= 35: descansos ======================= */

/**
 * ¿Se permite este descanso en la mazmorra? Decisión del usuario (08/12 18:48): dentro, como mucho 2 descansos cortos y
 * ningún descanso largo; fuera, sin límite. Ningún descanso en combate.
 * @param {{ inInstance: boolean, long: boolean, inCombat: boolean, shortDone: number, maxShort?: number }} o
 * @returns {{ ok: boolean, why: string|null }}
 */
export function restAllowed({ inInstance = false, long = false, inCombat = false, shortDone = 0, maxShort = 2 } = {}) {
  if (!inInstance) return { ok: true, why: null };
  if (long) return { ok: false, why: "No puedes hacer un descanso largo en la mazmorra." };
  if (inCombat) return { ok: false, why: "No puedes descansar en combate." };
  if (num(shortDone) >= num(maxShort, 2)) return { ok: false, why: `Ya has hecho los ${num(maxShort, 2)} descansos cortos de esta mazmorra.` };
  return { ok: true, why: null };
}

/* ======================= 14: usos recuperados a mano ======================= */

/**
 * ¿Hay que revertir este cambio de recursos? Decisión del usuario (08/12 18:57): los usos, cargas o espacios recuperados a
 * mano dentro de la instancia se revierten, se avisa y se registran. Se permite lo que hace un descanso permitido, una
 * recuperación por turno de dnd5e o el propio módulo.
 * @param {{ kind: "uses"|"slots", before: number, after: number, inRest?: boolean, viaModule?: boolean, viaActivity?: boolean,
 *   turnRecovery?: boolean, recovery?: string[] }} o
 *   Para `uses`, `before`/`after` son usos **gastados** (bajar = recuperar). Para `slots`, valores disponibles (subir = recuperar).
 * @returns {{ revert: boolean, why: string|null }}
 */
export function manualRecovery({ kind = "uses", before = 0, after = 0, inRest = false, viaModule = false, viaActivity = false, turnRecovery = false, recovery = [] } = {}) {
  const recovered = kind === "uses" ? num(after) < num(before) : num(after) > num(before);
  if (!recovered) return { revert: false, why: null };
  if (viaModule) return { revert: false, why: "lo hizo el módulo" };
  if (turnRecovery || list(recovery).some((r) => /turn/.test(lc(r)))) return { revert: false, why: "recuperación por turno" };
  if (inRest) return { revert: false, why: "descanso" };
  if (viaActivity && kind === "slots") return { revert: false, why: "lo hizo una actividad (p. ej. mover la marca)" };
  return { revert: true, why: kind === "uses" ? "usos recuperados a mano" : "espacios recuperados a mano" };
}

/* ======================= 13: integridad de espacios ======================= */

/**
 * ¿Un gasto de espacio sin `pc-cast` previo es de un lanzamiento que llega después? Log del 05/12: 10 de 11 alertas eran
 * de lanzamientos cuya nota llegó 1 s después del cambio. Se espera `graceMs` antes de anotar.
 * @param {{ spentAt: number, castAt?: number|null, graceMs?: number, direction: "down"|"up" }} o
 * @returns {"auto"|"wait"|"alert"}
 */
export function slotChangeVerdict({ spentAt, castAt = null, graceMs = 5000, direction = "down", now = Date.now() } = {}) {
  if (direction === "up") return "alert";
  if (castAt != null && Math.abs(num(castAt) - num(spentAt)) <= graceMs) return "auto";
  if (num(now) - num(spentAt) < graceMs) return "wait";
  return "alert";
}

/* ======================= 6: iniciativa ======================= */

/**
 * Modo de la iniciativa. Decisión del usuario (08/12 18:57): automática para PJ y criaturas; ventaja **solo** si está
 * escondido por Sigilo al empezar el combate; si no, normal; **nunca** desventaja (ni por sorpresa ni por estados).
 * @param {{ hidden: boolean }} o
 * @returns {{ mode: "ventaja"|"normal", why: string, formula: string }}
 *   `formula`: el d20 de la tirada ("2d20kh" o "1d20").
 */
export function initiativeMode({ hidden = false } = {}) {
  return hidden ? { mode: "ventaja", why: "escondido (Sigilo)", formula: "2d20kh" } : { mode: "normal", why: "regla de la mazmorra", formula: "1d20" };
}

/**
 * Fórmula de iniciativa con el d20 sustituido. Quita cualquier ventaja o desventaja que traiga la fórmula de dnd5e.
 * @param {string} formula p. ej. "1d20 + 3 + 2" o "2d20kl + 3"
 * @param {{ hidden: boolean }} o
 * @returns {string}
 */
export function initiativeFormula(formula, { hidden = false } = {}) {
  const d20 = initiativeMode({ hidden }).formula;
  const s = String(formula || "1d20");
  return /\d*d20(?:k[hl]\d*|d[hl]?\d*|min\d+|max\d+)?/i.test(s) ? s.replace(/\d*d20(?:k[hl]\d*|d[hl]?\d*)?/i, d20) : `${d20} + ${s}`;
}

/* ======================= 15: munición ======================= */

/**
 * Munición que el módulo pone en el uso: la guardada si le quedan; si no, la primera del tipo del arma con cantidad. Una
 * munición sin subtipo solo vale para armas sin tipo de munición. Log del 04/12 (19:38:05): con la guardada a 0 y otra
 * pila llena, la 1.1.6 dejaba la vacía y el disparo salía sin flechas.
 * @param {{ ammoType?: string|null, selectedId?: string|null, ammo: Array<{ id: string, name?: string, qty: number, type?: string|null }> }} o
 * @returns {{ ok: boolean, id: string|null, name: string|null, qty: number, why: string|null, switched: boolean }}
 */
export function pickAmmo({ ammoType = null, selectedId = null, ammo = [] } = {}) {
  const ok = (a, switched) => ({ ok: true, id: a.id, name: a.name ?? null, qty: num(a.qty), why: null, switched });
  const fits = (a) => (ammoType ? lc(a.type) === lc(ammoType) : true);
  const typed = list(ammo).filter(fits);
  if (!list(ammo).length) return { ok: true, id: null, name: null, qty: 0, why: "sin datos de munición", switched: false };
  const sel = typed.find((a) => a.id === selectedId);
  if (sel && num(sel.qty) > 0) return ok(sel, false);
  const other = typed.find((a) => num(a.qty) > 0);
  if (other) return ok(other, !!selectedId && other.id !== selectedId);
  const name = sel?.name ?? typed[0]?.name ?? "munición";
  if (!typed.length) return { ok: true, id: null, name: null, qty: 0, why: "sin munición del tipo del arma en la ficha", switched: false };
  return { ok: false, id: null, name, qty: 0, why: `sin munición (${name}: 0)`, switched: false };
}

/* ======================= 7: etiqueta de lanzamiento ======================= */

/**
 * Hueco que gasta un uso, para el registro: espacio de conjuro solo si es un conjuro de nivel ≥ 1 lanzado con espacio
 * (no trucos, ni objetos, ni rasgos). Log del 05/12: *Web* de una varita salía con `slot: spell2`.
 * @param {{ itemType?: string, level?: number, consumesSlot?: boolean, slotKey?: string|null, fromItem?: string|null }} o
 * @returns {{ slot: string|null, charges: string|null, label: string|null }}
 */
export function castSlotLabel({ itemType = "spell", level = 0, consumesSlot = false, slotKey = null, fromItem = null } = {}) {
  if (itemType !== "spell" || num(level) < 1 || !consumesSlot) return { slot: null, charges: fromItem ?? null, label: null };
  return { slot: slotKey ?? `spell${num(level)}`, charges: null, label: "lanzamiento (gasta espacio)" };
}

/* ======================= 3: variantes duplicadas ======================= */

/**
 * Quita las variantes repetidas (mismo nombre y mismos cambios). Logs del 04/12 (drenaje de Fuerza, 1d5) y 05/12
 * (Gelatina negra, `["-1 A la CA", "-1 A la CA"]`).
 * @param {Array<{ name?: string, changes?: unknown }>} variants
 * @returns {Array}
 */
export function dedupeVariants(variants = []) {
  const seen = new Set();
  const out = [];
  for (const v of list(variants)) {
    const key = `${lc(v?.name)}|${JSON.stringify(v?.changes ?? null)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/* ======================= 28: causa de la cobertura ======================= */

/**
 * Texto de la causa de la cobertura para el aviso y el registro.
 * @param {{ level: string, blockers?: Array<{ kind: "token"|"wall", name?: string }> }} o
 * @returns {string|null}
 */
export function coverCause({ level = "none", blockers = [] } = {}) {
  if (level === "none" || !list(blockers).length) return null;
  const toks = list(blockers).filter((b) => b.kind === "token").map((b) => b.name).filter(Boolean);
  const walls = list(blockers).some((b) => b.kind === "wall");
  const parts = [];
  if (toks.length) parts.push(`criatura: ${[...new Set(toks)].join(", ")}`);
  if (walls) parts.push("muro");
  return parts.join(" y ") || null;
}

/* ======================= 5: flujos de Midi tardíos ======================= */

/**
 * ¿Es un flujo de Midi que empezó con un combate de la mazmorra que ya se ha cerrado? Log del 05/12 (22:41:48): *Deflect
 * Attacks* se resolvió después de la derrota y de restaurar al PJ.
 * @param {{ startedAt?: number|null, endedAt?: number|null, inCombatNow?: boolean, maxAgeMs?: number, now?: number }} o
 *   `startedAt`: cuándo empezó el flujo; `endedAt`: cuándo se cerró el último combate de la escena.
 * @returns {boolean}
 */
export function lateWorkflow({ startedAt = null, endedAt = null, inCombatNow = false, maxAgeMs = 120000, now = Date.now() } = {}) {
  if (inCombatNow || endedAt == null || startedAt == null) return false;
  if (num(now) - num(endedAt) > maxAgeMs) return false;
  return num(startedAt) <= num(endedAt);
}
