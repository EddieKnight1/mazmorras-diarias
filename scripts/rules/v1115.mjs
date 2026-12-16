// Reglas puras de la v1.1.15 (sin Foundry). Backlog 1.1.15, lote 0: motor propio, con Midi-QOL instalado o sin él.

const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : typeof v[Symbol.iterator] === "function" && typeof v !== "string" ? [...v] : typeof v === "object" ? Object.values(v) : [v]);

/* ======================= Tarjetas de dnd5e 5.3 y 6.x ======================= */

/**
 * Actividad, objeto y objetivos de una tarjeta, en una sola forma.
 *  - dnd5e 5.3: `flags.dnd5e = { activity, item, targets: [{ uuid, name, ac }], messageType, roll }`.
 *  - dnd5e 6.x: `system = { activity, item, targets: [{ actor, token, name, ac }], origin }` y el tipo en `msg.type`.
 * Hasta la 1.1.14 solo se leían los flags: sin Midi y con dnd5e 6, ningún daño de un PJ encontraba su objetivo.
 * @param {{ type?: string, system?: object, flags?: object }} msg
 * @returns {{ activity: object|null, item: object|null, targets: {uuid:string,name:string,ac:number|null}[], messageType: string|null, roll: object|null, origin: string|null }}
 */
export function cardData(msg) {
  const f = msg?.flags?.dnd5e ?? {};
  const s = msg?.system && typeof msg.system === "object" ? msg.system : {};
  const pick = (k) => (f[k]?.uuid || f[k]?.id ? f[k] : s[k]?.uuid || s[k]?.id ? s[k] : f[k] ?? null);
  const raw = asArray(f.targets).length ? asArray(f.targets) : asArray(s.targets);
  return {
    activity: pick("activity"), item: pick("item"),
    targets: raw.map((t) => ({ ...t, uuid: t.uuid ?? t.token ?? t.actor ?? null, name: t.name ?? null, ac: t.ac ?? null })).filter((t) => t.uuid),
    messageType: f.messageType ?? (msg?.type && msg.type !== "base" ? msg.type : null),
    roll: f.roll ?? null,
    origin: s.origin?.id ?? s.origin ?? f.originatingMessage ?? null // en dnd5e 6 el campo ya llega como documento
  };
}

/* ======================= Desvío de Midi-QOL ======================= */

// Solo preparan datos de la ficha: se dejan como los pone Midi (no tiran ni aplican nada).
const KEEP = new Set(["constructor", "prepareData", "prepareFinalData", "_preCreate", "metadata", "isMidiActivity"]);

/**
 * Capas que Midi-QOL añade a una clase de actividad de dnd5e. Midi 13–14 no envuelve los métodos: crea clases hijas y las
 * pone en CONFIG.DND5E.activityTypes. La de dnd5e sigue justo debajo de la última que declara `isMidiActivity`.
 * @param {Function} cls
 * @returns {{ layers: object[], native: object }|null}  prototipos de Midi y el de dnd5e; null si la clase no es de Midi
 */
export function midiLayers(cls) {
  const chain = [];
  for (let p = cls?.prototype; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) chain.push(p);
  const i = chain.findLastIndex((p) => Object.hasOwn(p, "isMidiActivity"));
  return i < 0 || !chain[i + 1] ? null : { layers: chain.slice(0, i + 1), native: chain[i + 1] };
}

/**
 * Hace que una actividad responda como la de dnd5e cuando `divert(activity)` es cierto, y como la de Midi en los demás casos.
 * Solo toca los métodos que existen en las dos. Se puede llamar varias veces.
 * @returns {number}  métodos desviados (0 = la clase no es de Midi o ya estaba hecha)
 */
export function divertMidiClass(cls, divert) {
  const found = midiLayers(cls);
  if (!found) return 0;
  const { layers, native } = found;
  let n = 0;
  for (const layer of layers) {
    for (const key of Object.getOwnPropertyNames(layer)) {
      const d = Object.getOwnPropertyDescriptor(layer, key);
      if (KEEP.has(key) || !(key in native) || !d.configurable || d.value?.dgDiverted || d.get?.dgDiverted) continue;
      if (typeof d.value === "function") {
        const midi = d.value;
        d.value = function (...args) { return divert(this) ? Reflect.get(native, key, this).apply(this, args) : midi.apply(this, args); };
        d.value.dgDiverted = true;
      } else if (d.get) {
        const midi = d.get;
        d.get = function () { return divert(this) ? Reflect.get(native, key, this) : midi.call(this); };
        d.get.dgDiverted = true;
      } else continue;
      Object.defineProperty(layer, key, d);
      n++;
    }
  }
  // Los botones de la tarjeta salen de `metadata.usage.actions` (estático): en la mazmorra, los de dnd5e.
  const top = layers[0];
  if (!Object.getOwnPropertyDescriptor(top, "metadata")?.get?.dgDiverted) {
    const get = function () {
      const own = this.constructor.metadata;
      return divert(this) ? { ...own, usage: native.constructor.metadata?.usage ?? own?.usage } : own;
    };
    get.dgDiverted = true;
    Object.defineProperty(top, "metadata", { configurable: true, get });
    n++;
  }
  return n;
}

/**
 * ¿Quién resuelve las tiradas de la mazmorra? El motor propio, salvo que Midi esté activo y no se haya podido desviar: ahí
 * Midi interceptaría las tiradas de los jugadores, así que se le deja resolver (nunca los dos: no hay daño doble) y la
 * auditoría cuenta como falta lo que depende del motor propio.
 */
export function engineOwner({ midiActive = false, diverted = false } = {}) {
  return !midiActive || diverted ? "propio" : "midi";
}

/* ======================= Ventaja y desventaja de los efectos ======================= */

const truthy = (v) => v === true || v === 1 || /^\s*(?:1|true)\s*$/i.test(String(v ?? ""));
const at = (o, path) => path.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);

/**
 * Ventaja o desventaja que traen los efectos con las claves de Midi (`flags.midi-qol.…`), que muchos objetos importados usan.
 * Con el motor propio Midi ya no las lee. Solo valores fijos (1 / true): una condición escrita («target.hp < 10») no se evalúa
 * y sale en `skipped`.
 * @param {{ attacker?: object, target?: object, actionType?: string, ability?: string }} o  flags["midi-qol"] de cada actor
 * @returns {{ advantage: boolean, disadvantage: boolean, why: string[], skipped: string[] }}
 */
export function midiFlagEdge({ attacker = null, target = null, actionType = "", ability = "" } = {}) {
  const out = { advantage: false, disadvantage: false, why: [], skipped: [] };
  const kinds = ["all", actionType, ability].filter(Boolean);
  const read = (flags, path, mode, why) => {
    const v = at(flags, path);
    if (v === undefined || v === null || typeof v === "object" || v === "" || v === false || v === 0 || /^\s*(?:0|false)\s*$/i.test(String(v))) return;
    if (!truthy(v)) { out.skipped.push(`${path}: ${String(v).slice(0, 60)}`); return; }
    if (!out[mode]) { out[mode] = true; out.why.push(why); }
  };
  for (const mode of ["advantage", "disadvantage"]) {
    const es = mode === "advantage" ? "ventaja" : "desventaja";
    read(attacker, `${mode}.all`, mode, `${es} por un efecto`);
    for (const k of kinds) {
      read(attacker, `${mode}.attack.${k}`, mode, `${es} por un efecto`);
      read(target, `grants.${mode}.attack.${k}`, mode, `${es} por un efecto del objetivo`);
    }
  }
  return out;
}

/** Lo mismo para una salvación. @returns {{ advantage: boolean, disadvantage: boolean }} */
export function midiSaveEdge(flags = null, ability = "") {
  const has = (mode) => [`${mode}.all`, `${mode}.save.all`, `${mode}.save.${ability}`, `${mode}.ability.save.all`, `${mode}.ability.save.${ability}`].some((p) => truthy(at(flags, p)));
  return { advantage: has("advantage"), disadvantage: has("disadvantage") };
}

/* ======================= Daño automático tras el impacto ======================= */

/**
 * ¿Hace falta la ventana de daño? Solo si el jugador tiene que elegir algo: el tipo de daño de una parte.
 * @param {object} activity  actividad con `damage.parts[].types`
 */
export function damageNeedsDialog(activity) {
  return asArray(activity?.damage?.parts).some((p) => asArray(p?.types).length > 1);
}

/**
 * Datos de la tarjeta de daño: enlazada a la del uso y con los objetivos que ha decidido el ejecutor (no los que tenga
 * marcados el jugador en ese momento). `system` en dnd5e 6; `flags.dnd5e` en dnd5e 5.3.
 */
export function damageCard({ origin = null, targets = [], modern = true } = {}) {
  return modern ? { system: { origin, targets } } : { flags: { dnd5e: { originatingMessage: origin, targets } } };
}

/** ¿El área desaparece en cuanto se resuelve? (instantánea y sin concentración). */
export function instantArea(activity) {
  const d = activity?.duration ?? activity?.item?.system?.duration ?? {};
  const units = d.units || activity?.item?.system?.duration?.units || "inst";
  return units === "inst" && !d.concentration;
}

/** Cómo aplicar las curaciones de una tarjeta: a los objetivos marcados o, sin ninguno, a quien la usa. */
export function healTargets({ targets = [], self = null, affects = null } = {}) {
  if (affects === "self") return self ? [self] : [];
  return targets.length ? targets : self ? [self] : [];
}

/* ======================= Conjuros de varios rayos ======================= */

/**
 * Rayos que lanza un conjuro de ataque: una tirada por rayo, un solo coste. Rayo abrasador: 3 a nivel 2 y uno más por nivel.
 * @param {{ identifier?: string, level?: number }} o  level: nivel al que se lanza
 */
export function raysOf({ identifier = "", level = 0 } = {}) {
  return String(identifier).toLowerCase() === "scorching-ray" ? Math.max(2, Number(level) || 2) + 1 : 1;
}

/* ======================= Multiataque ======================= */

const NUMS = { un: 1, una: 1, uno: 1, one: 1, two: 2, dos: 2, three: 3, tres: 3, four: 4, cuatro: 4, five: 5, cinco: 5, six: 6, seis: 6, seven: 7, siete: 7, eight: 8, ocho: 8 };
const numOf = (w) => NUMS[String(w ?? "").toLowerCase()] ?? (Number(w) || 0);
const NUM = `(?:${Object.keys(NUMS).join("|")}|\\d+)`;
const REF = "«[^»]+»";
const REFS = `(?:either\\s+|its\\s+|su\\s+|sus\\s+)?${REF}(?:(?:\\s*,\\s*(?:or\\s+|o\\s+)?|\\s+(?:or|o|u)\\s+)(?:its\\s+|su\\s+)?${REF})*`;
// Un conjuro: la referencia a su actividad, un enlace «§id|Nombre§» o el nombre suelto («Guiding Bolt»).
const SPELL = `(?:${REF}|§[^§]+§|[A-Z][\\w']+(?: (?:of|[A-Z][\\w']+))*)(?:\\s*\\((?:level|nivel)\\s+\\d+[^)]*\\))?`;
const CAST = `(?:${REF}|Spellcasting|Lanzamiento de conjuros)\\s+(?:to cast|para lanzar)\\s+${SPELL}`;
const refsIn = (s) => [...String(s).matchAll(/«([^»]+)»/g)].map((m) => m[1]);

/** «Spellcasting to cast §phbsplShatter000|Shatter§ (level 3 version)» → { feature, activity, spell, level }. */
function castOf(text) {
  const [who, what] = text.split(/\s+(?:to cast|para lanzar)\s+/);
  const level = Number(/\((?:level|nivel)\s+(\d+)/.exec(what)?.[1]) || null;
  const ref = refsIn(what)[0] ?? null;
  const link = /§([^|§]*)\|?([^§]*)§/.exec(what);
  const [item, activity] = ref ? ref.split("#") : [refsIn(who)[0] ?? null, null];
  return { feature: item, activity: activity ?? null, spellId: link?.[1] || null, spell: link?.[2] || (ref ? null : what.replace(/\s*\(.*$/, "").trim()), level };
}

/** Pasos de una alternativa, en el orden del texto. `rest` = lo que no se ha entendido. */
function stepsOf(text) {
  let rest = text;
  const found = [];
  const take = (re, make) => {
    rest = rest.replace(new RegExp(re, "giu"), (...a) => {
      const at = a.findIndex((x) => typeof x === "number");
      const s = make(a.slice(0, at));
      if (!s) return a[0];
      found.push({ at: a[at], ...s });
      return " ".repeat(a[0].length);
    });
  };
  const B = "(?<![\\p{L}\\d])", TIMES = "(?:\\s+(twice|dos veces|three times|tres veces))?", IF = "(?:\\s+(?:if available|si est[aá] disponible))?";
  const attacks = (ids, n, any = false) => ({ kind: "attack", ids, count: n, any: any || ids?.length > 1 });
  // «tantos ataques de X como cabezas»
  take(`${B}as many\\s+(${REF})\\s+attacks? as it has heads|${B}tantos ataques (?:de|con)\\s+(${REF})\\s+como cabezas(?: tenga)?`, ([, a, b]) => ({ ...attacks(refsIn(a ?? b), 0), perHead: true }));
  // «tres ataques, usando A o B en cualquier combinación» (y «three other attacks, using…»)
  take(`${B}(${NUM})\\s+(?:other\\s+|otros\\s+)?(?:attacks?|ataques?),?\\s+(?:using|usando|utilizando)\\s+(${REFS}(?:\\s*(?:,\\s*)?(?:and|y)\\s+${REF})?)(?:\\s+(?:in any combination|en cualquier combinaci[oó]n))?`, ([, n, r]) => attacks(refsIn(r), numOf(n), true));
  // «dos ataques de A»
  take(`${B}(${NUM})\\s+(?:attacks?|ataques?)\\s+(?:with|de|con)\\s+(${REFS})`, ([, n, r]) => attacks(refsIn(r), numOf(n)));
  // «two A attacks», «one A or B attack», y la errata «three A» sin «attacks»
  take(`${B}(${NUM})\\s+(${REFS})(?:\\s+attacks?)?`, ([, n, r]) => attacks(refsIn(r), numOf(n)));
  // «uses Spellcasting to cast X»
  take(`${B}(?:can use|uses?|puede usar|usa|utiliza)\\s+(${CAST})`, ([, c]) => ({ kind: "cast", cast: castOf(c) }));
  // «uses A», «uses A, B, or C», «uses A twice»
  take(`${B}(?:can use|uses?|puede usar|usa|utiliza)\\s+(${REFS})${TIMES}${IF}`, ([, r, t]) => ({ kind: "use", ids: refsIn(r), times: /twice|dos/i.test(t ?? "") ? 2 : t ? 3 : 1 }));
  if (!found.some((s) => s.kind === "attack")) take(`${B}(${NUM})\\s+(?:attacks|ataques)`, ([, n]) => attacks(null, numOf(n), true));
  return { steps: found.sort((a, b) => a.at - b.at).map(({ at, ...s }) => s).filter((s) => s.kind !== "attack" || s.count > 0 || s.perHead), rest };
}

const FILLER = new Set(["the", "it", "x", "makes", "make", "and", "or", "can", "a", "an"]);
const leftovers = (s) => String(s).split(/[^\p{L}{}]+/u).filter((w) => w && !FILLER.has(w.toLowerCase()));

/**
 * Lee el texto de un multiataque con las referencias ya puestas como «id» (o «objeto#actividad») y los enlaces a conjuros
 * como §id|Nombre§. Inglés (el original) y, de respaldo, español.
 *  - `options`: alternativas («A, o bien B»). NUNCA se suman. `when`: rasgo que hay que haber usado en ese turno.
 *  - `replace`: «puede sustituir un ataque por…». `max`: cuántos; `instead`: cuál (nombre o id), o null = cualquiera.
 *  - `rest`: palabras sin explicar (la auditoría exige que no quede ninguna).
 * @param {string} text
 */
export function readMultiattack(text = "") {
  const t = String(text).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const cut = t.search(/(?:(?:\bit|\bthe \S+|\bel \S+|\bla \S+)\s+)?(?:can replace|puede (?:sustituir|reemplazar|cambiar))/i);
  const main = cut < 0 ? t : t.slice(0, cut), tail = cut < 0 ? "" : t.slice(cut);
  const rest = [];
  const options = main.split(/,?\s+(?:or|o(?: bien)?)\s+(?=(?:it\s+|bien\s+)?(?:makes?|uses?|realiza|hace|usa|utiliza)\b)/i).map((part) => {
    const w = /\s+if it used\s+(«[^»]+»|\w+)\s+this turn|\s+si ha usado\s+(«[^»]+»|\w+)\s+(?:este turno|en este turno)/i.exec(part);
    // En una alternativa el nombre puede ir suelto («three Slam attacks»): es uno de los ataques ya citados.
    const named = part.replace(w?.[0] ?? "\0", "").replace(new RegExp(`\\b(${NUM})\\s+([A-Z][\\w']+)\\s+attacks`, "g"), "$1 «?$2» attacks");
    const r = stepsOf(named);
    rest.push(...leftovers(r.rest));
    return { steps: r.steps, when: w ? (w[1] ?? w[2]).replace(/[«»]/g, "") : null };
  }).filter((o) => o.steps.length);
  const replace = [];
  for (const m of tail.matchAll(new RegExp(`(?:can replace|puede (?:sustituir|reemplazar|cambiar))\\s+(?:(${NUM}|any)\\s+(?:of (?:those|the) )?(?:attacks?|de (?:los|sus) ataques|ataques?)|(?:the|el ataque (?:de|con))\\s+(${REF}|[\\w' ]+?)(?:\\s+attack)?)\\s+(?:with|por|con)\\s+([^]*?)(?=\\.(?:\\s|$)|$)`, "giu"))) {
    let body = m[3];
    const picks = [];
    body = body.replace(new RegExp(CAST, "gu"), (s) => { picks.push({ kind: "cast", cast: castOf(s) }); return " "; });
    body = body.replace(/«([^»]+)»/g, (_, id) => { picks.push({ kind: "item", id }); return " "; });
    rest.push(...leftovers(body.replace(/\((?:A|B|C)\)|\buse of\b|\bun uso de\b|\battacks?\b|\bif available\b|\bone\b|\bun\b|\bataque\b|\bde\b|\bo\b/gi, " ")));
    replace.push({ max: /any/i.test(m[1] ?? "") ? Infinity : numOf(m[1]) || 1, instead: m[2] ? m[2].replace(/[«»]/g, "").trim() : null, picks });
  }
  if (tail && !replace.length) rest.push(...leftovers(tail));
  return { options, replace, rest };
}

/**
 * Textos del compendio con una errata que impide leerlos, con el del SRD 5.2.1. Por identificador de objeto y solo si el
 * texto sigue roto (si dnd5e lo corrige, manda el suyo). El Dragón de oro anciano llega como «makes {count} [[/item]] attacks».
 */
const BROKEN = [{ broken: /\{count\}\s*\[\[\/item\]\]/i, needs: ["rend", "weakening-breath", "spellcasting"],
  text: "The {monster} makes three [[/item Rend]] attacks. It can replace one attack with a use of (A) [[/item Spellcasting]] to cast Guiding Bolt (level 4 version) or (B) [[/item Weakening Breath]]." }];
/** Corrige el texto roto de un multiataque. `identifiers`: los de los objetos de la criatura. */
export function fixMultiattackText(html = "", identifiers = []) {
  const ids = new Set(asArray(identifiers));
  return BROKEN.find((b) => b.broken.test(html) && b.needs.every((k) => ids.has(k)))?.text ?? html;
}

/**
 * Referencias de Foundry → «id» / §id|Nombre§. resolve(ref) devuelve el objeto de la criatura o null.
 * @param {string} html
 * @param {(ref: string) => ({ id: string }|null)} resolve
 */
export function markReferences(html = "", resolve = () => null) {
  return String(html).replace(/\[\[\/item\s+([^\]]+)\]\](?:\{[^}]*\})?/gi, (_, raw) => {
    const [, base, act] = /^\.?(.+?)(?:\.Activity\.(\w+))?$/.exec(raw.trim()) ?? [null, raw.trim(), null];
    const it = resolve(base);
    return it ? ` «${it.id}${act ? `#${act}` : ""}» ` : ` «?${base}» `;
  }).replace(/@UUID\[(?:[^\]]*\.)?([^\].]+)\]\{([^}]*)\}/g, " §$1|$2§ ").replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, "$1");
}

/** ¿Es este conjuro de la ficha el que pide el multiataque? o: { sourceItemId, sourceActivityId, identifier, name, uuid }. */
export function castMatches(cast, o = {}) {
  const slug = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!cast) return false;
  if (cast.activity) return cast.activity === o.sourceActivityId;
  if (cast.feature && !cast.feature.startsWith("?") && o.sourceItemId && cast.feature !== o.sourceItemId) return false;
  if (cast.spellId && String(o.uuid ?? "").endsWith(cast.spellId)) return true;
  return !!cast.spell && [slug(o.identifier), slug(o.name)].includes(slug(cast.spell));
}

/* ======================= Factor de XP por dificultad de región y nivel del grupo ======================= */

/** Tramos de nivel del grupo (media de la mazmorra). */
export const XP_BANDS = [[1, 3], [4, 6], [7, 9], [10, 12], [13, 15], [16, 18], [19, 20]];
export const XP_STEPS = 8; // escalones de dificultad de región (STEP_LABELS, v111.mjs)
const XP_FACTOR_MAX = 100;

/** Tramo (0–6) de un nivel. */
export function xpBandOf(level) {
  const n = Math.min(20, Math.max(1, Math.floor(Number(level) || 1)));
  return XP_BANDS.findIndex(([a, b]) => n >= a && n <= b);
}

/** Tabla de factores [escalón][tramo]. Lo que falta o no es un número ≥ 0 vale 1 (como siempre); 0 = sin XP. */
export function normalizeXpFactors(saved) {
  return Array.from({ length: XP_STEPS }, (_, s) => XP_BANDS.map((_b, b) => {
    const raw = saved?.[s]?.[b];
    const v = raw === "" || raw === null || raw === undefined ? NaN : Number(raw);
    return Number.isFinite(v) && v >= 0 ? Math.min(XP_FACTOR_MAX, v) : 1;
  }));
}

/**
 * XP con el factor de la dificultad de cada región. creatures: [{ name, xp, step, region }]; step null (criatura fuera de una
 * región) = sin factor. Se redondea una vez por región, para no perder XP criatura a criatura.
 * @returns {{ base: number, total: number, regions: { region, step, factor, base, total }[] }}
 */
export function xpByDifficulty(creatures = [], factors, level = 1) {
  const f = normalizeXpFactors(factors), band = xpBandOf(level), groups = new Map();
  for (const c of creatures) {
    const step = Number.isInteger(c.step) && c.step >= 0 && c.step < XP_STEPS ? c.step : null;
    const k = `${c.region ?? ""}|${step}`;
    if (!groups.has(k)) groups.set(k, { region: c.region ?? null, step, factor: step === null ? 1 : f[step][band], base: 0, total: 0 });
    groups.get(k).base += Number(c.xp) || 0;
  }
  const regions = [...groups.values()];
  for (const g of regions) g.total = Math.round(g.base * g.factor);
  return { base: regions.reduce((s, g) => s + g.base, 0), total: regions.reduce((s, g) => s + g.total, 0), regions };
}
