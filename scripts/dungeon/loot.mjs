// Tablas de loot (PoC 6, v0.6.1).
//
// Dos niveles (decisión del 17/10/2026):
//   - 7 tablas de categoría ("Loot · Común"…), una fila por objeto del compendio, peso 1 cada una.
//   - 20 tablas de nivel ("Loot nivel 01"…), fórmula 1d100000: "Nada" + una fila por categoría que apunta a su tabla.
// Se identifican por el flag `loot` del módulo ({ kind: "category", cat } o { kind: "level", level }), nunca por el
// nombre. Al arrancar se crean solo las que faltan; "Regenerar" borra y vuelve a crear las del módulo.
// La tirada la hace el módulo con los rangos de las filas (sin mensajes de chat): así las tablas editadas a mano por
// el GM se respetan tal como estén.

import { TOTAL_WEIGHT, classifyItem, weightsForLevel, classKey } from "./rewards.mjs";
import { itemMatchesTreasure } from "./loot-plan.mjs";

const pad = (n) => String(n).padStart(2, "0");
export const levelTableName = (lv) => `Loot nivel ${pad(lv)}`;
export const categoryTableName = (label) => `Loot · ${label}`;

/** Compendio de objetos: el configurado; si no existe, uno de objetos con un título conocido. */
export function findPack(g, cfg) {
  const p = g.packs.get(cfg.pack);
  if (p && p.documentName === "Item") return p;
  const titles = new Set((cfg.packTitles ?? []).map((t) => t.toLowerCase()));
  return [...g.packs].find((x) => x.documentName === "Item" && (titles.has(String(x.title ?? "").toLowerCase()) || titles.has(String(x.metadata?.label ?? "").toLowerCase()))) ?? null;
}

/** Objetos del compendio por categoría. */
export async function classifyPack(pack, cfg) {
  const idx = await pack.getIndex({ fields: ["type", "system.rarity", "system.price", "img"] });
  const buckets = Object.fromEntries(cfg.categories.map((c) => [c.id, []]));
  let excluded = 0;
  for (const e of idx) {
    const cat = classifyItem(e, cfg);
    if (!cat) { excluded += 1; continue; }
    buckets[cat].push({ id: e._id, name: e.name, img: e.img ?? null, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}` });
  }
  for (const list of Object.values(buckets)) list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return { buckets, excluded, total: idx.size ?? idx.length ?? 0 };
}

/* ---------- documentos ---------- */

const lootFlag = (mod, t) => t.getFlag?.(mod, "loot") ?? t.flags?.[mod]?.loot ?? null;
export const moduleTables = (g, mod) => g.tables.filter((t) => !!lootFlag(mod, t));
export const levelTable = (g, mod, lv) => g.tables.find((t) => lootFlag(mod, t)?.kind === "level" && Number(lootFlag(mod, t)?.level) === Number(lv)) ?? null;
export const categoryTable = (g, mod, cat) => g.tables.find((t) => lootFlag(mod, t)?.kind === "category" && lootFlag(mod, t)?.cat === cat) ?? null;

async function ensureFolder(g, name, parent = null) {
  const F = g.folders;
  let f = F.find((x) => x.type === "RollTable" && x.name === name && (x.folder?.id ?? null) === (parent?.id ?? null));
  f ??= await globalThis.Folder.implementation.create({ name, type: "RollTable", folder: parent?.id ?? null });
  return f;
}

const DOC = () => globalThis.CONST?.TABLE_RESULT_TYPES?.DOCUMENT ?? "document";
const TEXT = () => globalThis.CONST?.TABLE_RESULT_TYPES?.TEXT ?? "text";

/** Fila que apunta a un documento (objeto o tabla), con los campos de v13+ (name, documentUuid). */
function docResult(uuid, name, img, range, weight) {
  return { type: DOC(), name, description: "", ...(img ? { img } : {}), documentUuid: uuid, weight, range, drawn: false };
}

/**
 * UUID del documento al que apunta una fila (formatos v13+ y anterior).
 * v1.1.2 (punto 2): las filas de texto ("Nada") no apuntan a nada; el formato antiguo se lee solo de los datos guardados
 * (`_source`, tablas de antes de la v13), nunca de los getters obsoletos de `TableResult` (se quitan en la v15).
 */
export function resultUuid(r) {
  if (!r) return null;
  if (r.documentUuid) return r.documentUuid;
  if (r.type === TEXT()) return null;
  const src = r._source ?? (typeof r.toObject === "function" ? null : r);
  const coll = src?.documentCollection, id = src?.documentId;
  if (!coll || !id) return null;
  return coll.includes(".") ? `Compendium.${coll}.Item.${id}` : `${coll}.${id}`;
}

/** Filas de una tabla de nivel (Nada + categorías con peso), con rangos acumulados sobre 1–100.000. */
export function levelResults(level, cfg, catTables, empty) {
  const w = weightsForLevel(level, cfg, empty);
  const rows = [];
  let lo = 1;
  if (w.nothing > 0) { rows.push({ type: TEXT(), name: "Nada", description: "", weight: w.nothing, range: [lo, lo + w.nothing - 1], drawn: false }); lo += w.nothing; }
  for (const c of cfg.categories) {
    const wt = w.weights[c.id];
    if (!wt) continue;
    const t = catTables[c.id];
    rows.push(docResult(t.uuid, c.label, t.img, [lo, lo + wt - 1], wt));
    lo += wt;
  }
  return { rows, weights: w, max: lo - 1 };
}

/**
 * Crea las tablas que faltan (o todas, con regenerate: borra antes las del módulo).
 * Devuelve un informe { pack, created, existing, deleted, counts, empty, warnings }.
 */
export async function ensureLootTables(core, cfg, { regenerate = false } = {}) {
  const g = core.game(), MOD = core.MOD;
  const report = { pack: null, created: [], existing: 0, deleted: 0, counts: {}, empty: [], warnings: [] };
  const pack = findPack(g, cfg);
  if (!pack) {
    report.warnings.push(`no encuentro el compendio de objetos "${cfg.pack}": no se generan tablas ni se entrega objeto`);
    return report;
  }
  report.pack = `${pack.collection} (${pack.title})`;
  // v1.1.12 (#12): tablas de categoría hechas con otra clasificación (antes de los topes de precio, o con otros topes):
  // se regeneran todas las del módulo.
  const key = classKey(cfg);
  const stale = cfg.categories.map((c) => categoryTable(g, MOD, c.id)).filter(Boolean).filter((t) => lootFlag(MOD, t)?.classKey !== key);
  if (!regenerate && stale.length) { regenerate = true; report.reason = `clasificación por precio cambiada (${stale.length} tablas de categoría con la anterior)`; }
  report.classKey = key;
  if (regenerate) {
    const old = moduleTables(g, MOD).map((t) => t.id);
    if (old.length) await globalThis.RollTable.implementation.deleteDocuments(old);
    report.deleted = old.length;
  }
  const missingCats = cfg.categories.filter((c) => !categoryTable(g, MOD, c.id));
  const missingLevels = Array.from({ length: 20 }, (_, i) => i + 1).filter((lv) => !levelTable(g, MOD, lv));
  report.existing = 27 - missingCats.length - missingLevels.length;
  if (!missingCats.length && !missingLevels.length) {
    report.brokenLinks = brokenLinks(g, MOD);
    if (report.brokenLinks.length) report.warnings.push(`tablas de nivel que apuntan a tablas de categoría borradas: ${report.brokenLinks.join(", ")}. Pulsa "Regenerar tablas"`);
    return report;
  }
  const { buckets, excluded } = await classifyPack(pack, cfg);
  report.excluded = excluded;
  report.counts = Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length]));
  const empty = new Set(cfg.categories.filter((c) => !buckets[c.id].length).map((c) => c.id));
  report.empty = [...empty];
  if (empty.size) report.warnings.push(`categorías sin objetos (su peso pasa a Nada): ${cfg.categories.filter((c) => empty.has(c.id)).map((c) => c.label).join(", ")}`);
  const root = await ensureFolder(g, cfg.folder);
  const catFolder = await ensureFolder(g, cfg.categoryFolder, root);
  const RT = globalThis.RollTable.implementation;
  for (const c of missingCats) {
    const items = buckets[c.id];
    if (!items.length) continue;
    const t = await RT.create({
      name: categoryTableName(c.label), folder: catFolder.id, formula: `1d${items.length}`, replacement: true, displayRoll: false,
      description: `Objetos de ${pack.title} de categoría ${c.label}. Generada por la mazmorra diaria (v1.1.12, por rareza y precio).`,
      flags: { [MOD]: { loot: { kind: "category", cat: c.id, classKey: key } } },
      results: items.map((it, i) => docResult(it.uuid, it.name, it.img, [i + 1, i + 1], 1))
    });
    report.created.push(t.name);
  }
  const catTables = Object.fromEntries(cfg.categories.map((c) => [c.id, categoryTable(g, MOD, c.id)]).filter(([, t]) => t));
  for (const c of cfg.categories) if (!catTables[c.id]) empty.add(c.id);
  for (const lv of missingLevels) {
    const { rows, weights } = levelResults(lv, cfg, catTables, empty);
    if (weights.overflow) report.warnings.push(`nivel ${lv}: las probabilidades suman más de 100 %`);
    const t = await RT.create({
      name: levelTableName(lv), folder: root.id, formula: `1d${TOTAL_WEIGHT}`, replacement: true, displayRoll: false,
      description: `Loot del nivel ${lv}: una tirada por mazmorra. Pesos sobre 100.000 (0,001 %). Generada por la mazmorra diaria (v0.6.1).`,
      flags: { [MOD]: { loot: { kind: "level", level: lv, weights: { nada: weights.nothing, ...weights.weights } } } },
      results: rows
    });
    report.created.push(t.name);
  }
  return report;
}

function brokenLinks(g, MOD) {
  const ids = new Set(moduleTables(g, MOD).map((t) => t.uuid));
  const out = [];
  for (let lv = 1; lv <= 20; lv++) {
    const t = levelTable(g, MOD, lv);
    if (!t) continue;
    for (const r of t.results) {
      const u = resultUuid(r);
      if (u?.startsWith("RollTable.") && !ids.has(u)) { out.push(t.name); break; }
    }
  }
  return out;
}

/* ---------- tirada ---------- */

/** Fila elegida con un número de 1 al máximo de los rangos. rnd ∈ [0, 1). */
export function pickResult(results, rnd = Math.random()) {
  const rows = [...results].filter((r) => Array.isArray(r.range) && r.range.length === 2);
  if (!rows.length) return { result: null, n: null, max: 0 };
  const max = Math.max(...rows.map((r) => r.range[1]));
  const n = Math.min(max, Math.floor(rnd * max) + 1);
  return { result: rows.find((r) => n >= r.range[0] && n <= r.range[1]) ?? null, n, max };
}

/**
 * Tirada de loot para un nivel: tabla del nivel → (si sale una categoría) su tabla → objeto.
 * Devuelve { level, table, n, category, uuid, name } o { none: motivo }.
 */
export async function drawLoot(core, cfg, level, { rnd = Math.random, fromUuid = globalThis.fromUuid } = {}) {
  const g = core.game(), MOD = core.MOD;
  const lv = Math.min(20, Math.max(1, Math.round(Number(level) || 1)));
  const table = levelTable(g, MOD, lv);
  if (!table) return { level: lv, none: "sin tablas" };
  const first = pickResult(table.results, rnd());
  const r1 = first.result;
  const base = { level: lv, table: table.name, n: first.n };
  if (!r1) return { ...base, none: "tabla vacía" };
  const u1 = resultUuid(r1);
  if (!u1) return { ...base, none: r1.name ?? r1.text ?? "Nada" };
  const doc = await fromUuid(u1).catch(() => null);
  if (!doc) return { ...base, none: `la fila "${r1.name ?? r1.text}" apunta a un documento que no existe` };
  if (doc.documentName === "RollTable" || doc.results) {
    const cat = lootFlag(MOD, doc)?.cat ?? null;
    const second = pickResult(doc.results, rnd());
    const r2 = second.result;
    const u2 = r2 ? resultUuid(r2) : null;
    if (!u2) return { ...base, category: cat, none: r2 ? (r2.name ?? r2.text ?? "Nada") : "tabla de categoría vacía" };
    return { ...base, category: cat, categoryTable: doc.name, n2: second.n, uuid: u2, name: r2.name ?? r2.text ?? u2 };
  }
  return { ...base, category: null, uuid: u1, name: r1.name ?? r1.text ?? doc.name };
}

/** Simulación: N tiradas de la tabla de un nivel (solo la categoría). */
export function simulateLevel(core, cfg, level, n = 10000, rnd = Math.random) {
  const g = core.game(), MOD = core.MOD;
  const table = levelTable(g, MOD, level);
  if (!table) throw new Error(`No existe la tabla de loot del nivel ${level}. Crea las tablas primero.`);
  const counts = new Map();
  for (let i = 0; i < n; i++) {
    const r = pickResult(table.results, rnd()).result;
    const k = r ? (r.name ?? r.text ?? "?") : "(sin fila)";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const weightOf = (name) => {
    const r = [...table.results].find((x) => (x.name ?? x.text) === name);
    return r ? r.range[1] - r.range[0] + 1 : 0;
  };
  return [...counts.entries()].map(([k, c]) => ({ resultado: k, tiradas: c, "%": +((c / n) * 100).toFixed(3), "% tabla": +((weightOf(k) / TOTAL_WEIGHT) * 100).toFixed(3) }))
    .sort((a, b) => b.tiradas - a.tiradas);
}

/**
 * v1.1.1 (punto 8c): objeto de respaldo cuando la tabla del nivel sigue dando "Nada": la categoría con más peso de la
 * tabla del nivel y, dentro de ella, una fila con objeto. Devuelve { uuid, name, category } o { none }.
 */
export async function fallbackLoot(core, level, { rnd = Math.random, fromUuid = globalThis.fromUuid } = {}) {
  const g = core.game(), MOD = core.MOD;
  const lv = Math.min(20, Math.max(1, Math.round(Number(level) || 1)));
  const table = levelTable(g, MOD, lv);
  if (!table) return { none: "sin tablas" };
  const rows = [...table.results].filter((r) => Array.isArray(r.range)).sort((a, b) => (b.range[1] - b.range[0]) - (a.range[1] - a.range[0]));
  for (const r of rows) {
    const u = resultUuid(r);
    if (!u) continue;
    const doc = await fromUuid(u).catch(() => null);
    if (!doc) continue;
    if (doc.documentName === "RollTable" || doc.results) {
      const opts = [...doc.results].filter((x) => resultUuid(x));
      if (!opts.length) continue;
      const pick = opts[Math.floor(rnd() * opts.length)];
      return { uuid: resultUuid(pick), name: pick.name ?? pick.text ?? null, category: lootFlag(MOD, doc)?.cat ?? null, categoryTable: doc.name, fallback: true };
    }
    return { uuid: u, name: r.name ?? r.text ?? doc.name, category: null, fallback: true };
  }
  return { none: "ninguna categoría con objetos" };
}


/**
 * v1.1.12 (#12): objeto de un tipo de tesoro (armamento, instrumentos…) DENTRO de la categoría que salió en la tabla del
 * nivel. Antes se repetía la tirada hasta 6 veces hasta encontrar un objeto del tipo, y eso favorecía las armaduras caras.
 * Una tirada en la tabla del nivel; si el objeto no es del tipo, se elige al azar uno que sí lo sea en esa misma tabla de
 * categoría; si no hay ninguno, «Nada».
 * Devuelve { …drawLoot, uuid, name, matched: "directo"|"misma categoría" } o { none, … }.
 */
export async function drawLootOfType(core, cfg, level, type, { rnd = Math.random, fromUuid = globalThis.fromUuid } = {}) {
  const r = await drawLoot(core, cfg, level, { rnd, fromUuid });
  if (!r?.uuid) return r;
  const doc = await fromUuid(r.uuid).catch(() => null);
  if (doc && itemMatchesTreasure(doc, type)) return { ...r, matched: "directo" };
  const g = core.game(), MOD = core.MOD;
  const table = r.category ? categoryTable(g, MOD, r.category) : null;
  if (!table) return { ...r, uuid: null, none: `«${r.name}» no es ${type} y no hay tabla de categoría` };
  const rows = [...table.results].map((x) => ({ uuid: resultUuid(x), name: x.name ?? x.text })).filter((x) => x.uuid);
  const order = rows.map((x) => ({ x, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.x);
  for (const row of order.slice(0, 60)) {
    const d = await fromUuid(row.uuid).catch(() => null);
    if (d && itemMatchesTreasure(d, type)) return { ...r, uuid: row.uuid, name: row.name ?? d.name, matched: "misma categoría", first: r.name };
  }
  return { ...r, uuid: null, none: `sin objetos de tipo ${type} en «${table.name}»`, first: r.name };
}