// Recompensas al completar una mazmorra (PoC 6, v0.6.1).
//
// Funciones puras (se prueban en Node): configuración efectiva, pesos de loot por nivel, clasificación de objetos,
// derechos, XP, bolsa, reparto y conversión de monedas, destinatario del objeto y el plan completo.
// Entrega al actor (necesita Foundry): idempotente, para que una recarga de GM-Servidor no repita nada.
//   - XP y monedas van en UN solo actor.update junto con el flag `lastReward` = { run, xp, coins }.
//   - El objeto se crea con el flag `fromRun` = id de la partida; si ya existe uno, no se vuelve a crear.

import { normalizeXpFactors } from "../rules/v1115.mjs";
import { stepOfCode } from "../rules/v111.mjs";
import RULES from "../rules/loot-rules.js";
import { lootCategory, normalizePriceCaps } from "../rules/v1112.mjs";

export const SETTING_REWARDS = "dgRewards";
export const TOTAL_WEIGHT = 100000; // 100 % = 100.000 (precisión 0,001 %)
export const COIN_CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
export const COIN_LABEL = { pp: "pp", gp: "po", ep: "pe", sp: "pa", cp: "pc" };
export const RIGHT_LABEL = { alive: "vivo", dead: "muerto", out: "huido o expulsado" };

/* ---------- configuración ---------- */

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Configuración efectiva: valores por defecto del archivo de reglas + lo guardado en el ajuste `dgRewards`. */
export function mergeConfig(saved = {}, rules = RULES) {
  const s = saved && typeof saved === "object" ? saved : {};
  const cfg = clone(rules);
  for (const k of ["alive", "dead", "out"]) {
    for (const r of ["xp", "coins", "item"]) {
      const v = s.rights?.[k]?.[r];
      if (typeof v === "boolean") cfg.rights[k][r] = v;
    }
  }
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);
  cfg.coins.base = Math.max(0, num(s.coins?.base, cfg.coins.base));
  cfg.coins.extra = Math.max(0, num(s.coins?.extra, cfg.coins.extra));
  cfg.trinketMaxGp = Math.max(0, num(s.trinketMaxGp, cfg.trinketMaxGp));
  // v1.1.12 (#12): topes de precio por categoría.
  cfg.priceCaps = normalizePriceCaps({ ...(cfg.priceCaps ?? {}), ...(s.priceCaps && typeof s.priceCaps === "object" ? s.priceCaps : {}) });
  if (typeof s.pack === "string" && s.pack.trim()) cfg.pack = s.pack.trim();
  if (Array.isArray(s.anchors)) {
    cfg.anchors = cfg.anchors.map((a, i) => {
      const src = s.anchors.find((x) => Number(x?.level) === a.level) ?? s.anchors[i];
      const pct = { ...a.pct };
      for (const c of cfg.categories) pct[c.id] = Math.max(0, num(src?.pct?.[c.id], pct[c.id]));
      return { ...a, pct };
    });
  }
  cfg.xpFactors = normalizeXpFactors(s.xpFactors); // v1.1.15: XP por dificultad de región y nivel del grupo (1 = como siempre)
  // v1.1.0 (punto 16): loot por criatura (tramos de VD); se fusiona con los valores por defecto en loot-plan.mjs.
  cfg.creatureLoot = s.creatureLoot && typeof s.creatureLoot === "object" ? clone(s.creatureLoot) : null;
  return cfg;
}

/* ---------- pesos de loot por nivel ---------- */

/** Porcentaje de cada categoría en un nivel (interpolación lineal entre anclas; por debajo de la primera, la primera). */
export function pctForLevel(level, anchors) {
  const as = [...anchors].sort((a, b) => a.level - b.level);
  const n = Math.min(20, Math.max(1, Math.round(Number(level) || 1)));
  if (n <= as[0].level) return { ...as[0].pct };
  for (let i = 1; i < as.length; i++) {
    const a = as[i - 1], b = as[i];
    if (n <= b.level) {
      const t = (n - a.level) / (b.level - a.level);
      const out = {};
      for (const k of Object.keys(b.pct)) out[k] = (a.pct[k] ?? 0) + t * ((b.pct[k] ?? 0) - (a.pct[k] ?? 0));
      return out;
    }
  }
  return { ...as.at(-1).pct };
}

/**
 * Pesos enteros (sobre 100.000) de un nivel. Cada probabilidad se redondea hacia abajo a 0,001 %; "Nada" se queda con
 * el resto. `empty`: categorías sin objetos → su peso pasa a Nada. Devuelve { nothing, weights: {cat: peso}, moved }.
 */
export function weightsForLevel(level, cfg, empty = new Set()) {
  const pct = pctForLevel(level, cfg.anchors);
  const weights = {};
  let sum = 0, moved = 0;
  for (const c of cfg.categories) {
    const w = Math.max(0, Math.floor((pct[c.id] ?? 0) * 1000 + 1e-6));
    if (empty.has(c.id)) { moved += w; weights[c.id] = 0; continue; }
    weights[c.id] = w;
    sum += w;
  }
  const nothing = TOTAL_WEIGHT - sum;
  return { nothing, weights, moved, overflow: nothing < 0 };
}

/** Tabla de los 20 niveles (para la vista previa y el registro). */
export function weightTable(cfg, empty = new Set()) {
  const rows = [];
  for (let lv = 1; lv <= 20; lv++) {
    const w = weightsForLevel(lv, cfg, empty);
    rows.push({ nivel: lv, nada: w.nothing, ...w.weights, ...(w.overflow ? { error: "las probabilidades suman más de 100 %" } : {}) });
  }
  return rows;
}

/* ---------- clasificación de objetos ---------- */

/** Precio en po de una entrada del índice (system.price = { value, denomination }). */
export function priceGp(price) {
  const v = Number(price?.value) || 0;
  const d = String(price?.denomination ?? "gp");
  return (v * (COIN_CP[d] ?? 100)) / 100;
}

/**
 * Categoría de un objeto del compendio, o null si se excluye (tipo no válido, rareza desconocida, o sin rareza y valor 0).
 * v1.1.12 (#12): la MAYOR entre la de su rareza y la de su precio (topes `priceCaps`). Antes, todo objeto sin rareza de
 * 25 po o más era «Común»: Handy Haversack (4000 po), Armadura de placas (1500), venenos de 2000 po…
 */
export function classifyItem(entry, cfg) {
  if (!cfg.itemTypes.includes(entry?.type)) return null;
  const rarity = String(entry.system?.rarity ?? "").trim();
  const known = cfg.categories.some((c) => c.rarity && c.rarity === rarity);
  if (rarity && rarity !== "mundane" && !known) return null; // rareza desconocida: fuera
  const gp = priceGp(entry.system?.price);
  return lootCategory({ rarity: known ? rarity : "", gp }, cfg.priceCaps ?? normalizePriceCaps({}));
}

/** v1.1.12 (#12): clave de la clasificación (las tablas de categoría la guardan; si cambia, se regeneran). */
export const classKey = (cfg) => `v2:${JSON.stringify(normalizePriceCaps(cfg?.priceCaps ?? {}))}`;

/* ---------- reparto ---------- */

export const purseGp = (level, entered, base, extra) => (entered > 0 ? Math.max(1, level) * (base + extra * (entered - 1)) * entered : 0);

/** Reparte `total` a partes iguales (hacia abajo); el resto, de 1 en 1 por el orden de `ids`. */
export function splitEven(total, ids, { remainder = true } = {}) {
  const out = {};
  if (!ids.length || total <= 0) { ids.forEach((id) => { out[id] = 0; }); return out; }
  const share = Math.floor(total / ids.length);
  const rest = total - share * ids.length;
  ids.forEach((id, i) => { out[id] = share + (remainder && i < rest ? 1 : 0); });
  return out;
}

/** pc → monedas de mayor a menor, con las denominaciones permitidas. */
export function toCoins(cp, denoms = RULES.denominations) {
  const out = {};
  let left = Math.max(0, Math.floor(cp));
  for (const d of [...denoms].sort((a, b) => COIN_CP[b] - COIN_CP[a])) {
    out[d] = Math.floor(left / COIN_CP[d]);
    left -= out[d] * COIN_CP[d];
  }
  return out;
}

export const coinsText = (coins) => {
  const parts = Object.entries(coins ?? {}).filter(([, n]) => n > 0).sort((a, b) => COIN_CP[b[0]] - COIN_CP[a[0]]).map(([d, n]) => `${n} ${COIN_LABEL[d] ?? d}`);
  return parts.length ? parts.join(", ") : "0 po";
};

/** Derecho de un miembro que entró: out si ya salió, dead si tiene el estado Muerto, alive si no. */
export function rightOf(member, isDead) {
  if (member.status !== "arrived") return "out";
  return isDead ? "dead" : "alive";
}

/**
 * Plan de recompensas (sin la tirada del objeto).
 * members: [{ userId, order, status, arrivedAt }] de la partida. dead: Set de userIds con el estado Muerto.
 * Devuelve { level, entered, rights, xp, coins, itemTo } (itemTo = destinatario del objeto o null).
 */
export function planRewards({ members, creatorId, level, dead = new Set(), xpTotal = 0, cfg }) {
  const entered = members.filter((m) => !!m.arrivedAt).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rights = Object.fromEntries(entered.map((m) => [m.userId, rightOf(m, dead.has(m.userId))]));
  const has = (r) => entered.filter((m) => cfg.rights[rights[m.userId]]?.[r]).map((m) => m.userId);
  const xpIds = has("xp"), coinIds = has("coins"), itemIds = has("item");
  const xpEach = xpIds.length ? Math.floor(Math.max(0, xpTotal) / xpIds.length) : 0;
  const bag = purseGp(level, entered.length, cfg.coins.base, cfg.coins.extra);
  const cpShares = splitEven(Math.round(bag * 100), coinIds);
  const itemTo = itemIds.includes(creatorId) ? creatorId : itemIds[0] ?? null;
  return {
    level, entered: entered.length,
    rights,
    xp: { total: Math.max(0, xpTotal), perPc: xpEach, to: xpIds },
    coins: { purseGp: bag, totalCp: Math.round(bag * 100), to: coinIds,
      shares: Object.fromEntries(Object.entries(cpShares).map(([u, cp]) => [u, { cp, coins: toCoins(cp, cfg.denominations) }])) },
    itemTo
  };
}

/** Lo que recibe un miembro según el plan. */
export function shareOf(plan, userId) {
  return {
    right: plan.rights?.[userId] ?? null,
    xp: plan.xp?.to?.includes(userId) ? plan.xp.perPc : 0,
    coins: plan.coins?.shares?.[userId]?.coins ?? null,
    cp: plan.coins?.shares?.[userId]?.cp ?? 0,
    item: plan.item?.to === userId && plan.item?.uuid ? plan.item : null,
    // v1.1.0: varios objetos (escena, encuentros, criaturas), cada uno con su destinatario.
    items: Array.isArray(plan.items) ? plan.items.filter((x) => x.to === userId && x.uuid)
      : (plan.item?.to === userId && plan.item?.uuid ? [{ ...plan.item, idx: 0 }] : [])
  };
}

/* ---------- XP de las criaturas ---------- */

/** XP de una criatura: la de su ficha (dnd5e la calcula por CR) o, si falta, la de su CR. */
export function creatureXp(core, token) {
  const a = token?.actor;
  const v = Number(a?.system?.details?.xp?.value);
  if (Number.isFinite(v) && v > 0) return v;
  return Number(core.crToXp?.(a?.system?.details?.cr ?? 0)) || 0;
}

/**
 * v1.1.15: región y escalón de dificultad (E0–E7) con los que se jugó una criatura: los guardados al sortear los encuentros (ya
 * con la dificultad de la sala y el tope de SOLO). Escenas sorteadas antes de la 1.1.15: los del nombre de la región.
 */
export function regionStepOf(core, scene, token) {
  const name = token?.getFlag?.(core.MOD, "encounter") ?? null;
  if (!name) return { region: null, step: null };
  const code = scene?.getFlag?.(core.MOD, "encounters")?.regions?.find((r) => r.region === name)?.diff ?? core.encounterRegions?.(scene)?.find((r) => r.region.name === name)?.diff;
  return { region: name, step: Number.isInteger(code) ? stepOfCode(code) : null };
}

/* ---------- entrega al actor (Foundry) ---------- */

/**
 * Entrega idempotente. share = { xp, coins, item }. Devuelve lo que se aplicó en esta llamada.
 * fromUuid: función para resolver el objeto (inyectable en las pruebas).
 */
export async function deliverToActor(actor, runId, share, { mod, fromUuid = globalThis.fromUuid } = {}) {
  const out = { xp: 0, coins: null, item: null, skipped: [] };
  const last = actor.getFlag?.(mod, "lastReward");
  const done = last?.run === runId ? last : { run: runId };
  const update = {};
  if (share.xp > 0 && !done.xp) {
    update["system.details.xp.value"] = (Number(actor.system?.details?.xp?.value) || 0) + share.xp;
    out.xp = share.xp;
  } else if (share.xp > 0) out.skipped.push("xp");
  const anyCoins = share.coins && Object.values(share.coins).some((n) => n > 0);
  if (anyCoins && !done.coins) {
    for (const [d, n] of Object.entries(share.coins)) {
      if (n > 0) update[`system.currency.${d}`] = (Number(actor.system?.currency?.[d]) || 0) + n;
    }
    out.coins = share.coins;
  } else if (anyCoins) out.skipped.push("coins");
  if (Object.keys(update).length) {
    update[`flags.${mod}.lastReward`] = { run: runId, xp: !!(done.xp || out.xp), coins: !!(done.coins || out.coins) };
    await actor.update(update);
  }
  // v1.1.0: varios objetos; cada uno marcado con la partida y su índice (una recarga no lo repite).
  const list = Array.isArray(share.items) ? share.items : share.item?.uuid ? [{ ...share.item, idx: 0 }] : [];
  out.items = [];
  for (const it of list) {
    if (!it?.uuid) continue;
    const idx = Number(it.idx) || 0;
    const has = actor.items?.find?.((i) => i.getFlag?.(mod, "fromRun") === runId && (Number(i.getFlag?.(mod, "fromRunIdx")) || 0) === idx);
    if (has) { out.skipped.push(`item ${idx}`); continue; }
    const doc = await fromUuid(it.uuid);
    if (!doc) throw new Error(`no encuentro el objeto ${it.uuid}`);
    const data = doc.toObject();
    delete data._id;
    data.flags = { ...(data.flags ?? {}), [mod]: { ...(data.flags?.[mod] ?? {}), fromRun: runId, fromRunIdx: idx } };
    data._stats = { ...(data._stats ?? {}), compendiumSource: it.uuid };
    if (data.system && "identified" in data.system) data.system.identified = true;
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    out.items.push({ name: created?.name ?? data.name, id: created?.id ?? null });
  }
  out.item = out.items[0] ?? null;
  return out;
}
