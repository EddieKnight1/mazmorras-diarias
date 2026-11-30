// v1.1.0 – Bloque D: loot por criatura, de escena y de encuentro, y reparto Necesidad / Codicia / Paso. Puro (Node).
//
// Referencia funcional: Looter (lee el tipo de tesoro de la ficha 2024 y tira monedas y objetos por criatura según su VD;
// el reparto lo hace el GM). Implementación propia y sin GM: el reparto lo votan los jugadores.
//
// Decisiones del usuario (29/11): loot por criatura, monedas por criatura, loot de escena y de cada encuentro; fuera de
// SOLO, reparto Necesidad / Codicia / Paso con 300 s; el dinero siempre a partes iguales; si todos pasan, se sortea entre
// todos; Necesidad es solo una prioridad frente a Codicia (sin restricciones).

export const TREASURE_TYPES = ["any", "arcana", "armaments", "implements", "individual", "relics"];
export const TREASURE_ES = { any: "cualquiera", arcana: "arcano", armaments: "armamento", implements: "instrumentos", individual: "individual", relics: "reliquias" };

/** Tipos de tesoro de un actor (system.details.treasure.value: Set, array o texto). */
export function treasureTypesOf(actor) {
  const raw = actor?.system?.details?.treasure?.value ?? actor?._source?.system?.details?.treasure?.value ?? null;
  const arr = raw instanceof Set ? [...raw] : Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,;\s]+/) : raw?.value ? [...raw.value] : [];
  return [...new Set(arr.map((x) => String(x).toLowerCase().trim()).filter((x) => TREASURE_TYPES.includes(x)))];
}

/** Tramo de VD de las tablas de tesoro 2024. */
export function crTier(cr) {
  const v = Number(cr) || 0;
  return v <= 4 ? "0-4" : v <= 10 ? "5-10" : v <= 16 ? "11-16" : "17+";
}

/**
 * Configuración por defecto del loot por criatura (editable en el ajuste dgRewards.creatureLoot).
 * coins: fórmula en po por criatura con tesoro individual (o "cualquiera"); itemPct: probabilidad de que una criatura
 * con tesoro de objetos (arcano, armamento, instrumentos, reliquias o cualquiera) suelte un objeto.
 */
export const CREATURE_LOOT_DEFAULT = {
  enabled: true,
  tiers: {
    "0-4": { coins: "3d6", itemPct: 10 },
    "5-10": { coins: "2d8*10", itemPct: 15 },
    "11-16": { coins: "2d10*100", itemPct: 20 },
    "17+": { coins: "2d8*1000", itemPct: 25 }
  }
};

export function mergeCreatureLoot(saved = {}) {
  const out = structuredClone(CREATURE_LOOT_DEFAULT);
  if (typeof saved?.enabled === "boolean") out.enabled = saved.enabled;
  for (const k of Object.keys(out.tiers)) {
    const s = saved?.tiers?.[k] ?? {};
    if (typeof s.coins === "string" && validFormula(s.coins)) out.tiers[k].coins = s.coins.trim();
    if (Number.isFinite(Number(s.itemPct))) out.tiers[k].itemPct = Math.min(100, Math.max(0, Number(s.itemPct)));
  }
  return out;
}

/** Fórmula de dados sencilla (2d8*10, 3d6+5, 50). */
export const validFormula = (f) => /^\s*(\d+d\d+|\d+)(\s*[-+*/]\s*(\d+d\d+|\d+))*\s*$/i.test(String(f ?? ""));

const ITEM_TYPES = new Set(["arcana", "armaments", "implements", "relics", "any"]);

/**
 * Loot de las criaturas derrotadas. creatures: [{ name, cr, types }]. roll(formula, creature) → número; rnd() ∈ [0,1).
 * Devuelve { coinsGp, coinRolls: [{ name, gp }], itemRolls: [{ name, type }] } (los objetos los tira después el
 * ejecutor con las tablas, filtrando por el tipo).
 */
export function creatureLootPlan(creatures = [], cfg = CREATURE_LOOT_DEFAULT, { roll = () => 0, rnd = Math.random } = {}) {
  const out = { coinsGp: 0, coinRolls: [], itemRolls: [] };
  if (!cfg?.enabled) return out;
  for (const c of creatures) {
    const tier = cfg.tiers[crTier(c.cr)];
    const types = c.types ?? [];
    if (types.includes("individual") || types.includes("any")) {
      const gp = Math.max(0, Math.floor(Number(roll(tier.coins, c)) || 0));
      if (gp) { out.coinsGp += gp; out.coinRolls.push({ name: c.name, gp }); }
    }
    const itemTypes = types.filter((x) => ITEM_TYPES.has(x));
    if (itemTypes.length && rnd() * 100 < tier.itemPct) out.itemRolls.push({ name: c.name, type: itemTypes[Math.floor(rnd() * itemTypes.length)] });
  }
  return out;
}

/** ¿Encaja un objeto (datos del índice o documento) con un tipo de tesoro? any = siempre. */
export function itemMatchesTreasure(item, type) {
  if (!type || type === "any") return true;
  const t = item?.type, sub = String(item?.system?.type?.value ?? "").toLowerCase(), rarity = String(item?.system?.rarity ?? "").toLowerCase();
  switch (type) {
    case "armaments": return t === "weapon" || (t === "equipment" && ["light", "medium", "heavy", "shield", "natural"].includes(sub));
    case "implements": return t === "tool" || ["wand", "rod", "staff"].includes(sub);
    case "arcana": return t === "consumable" ? ["scroll", "potion", "wand", "rod"].includes(sub) || !sub : t === "equipment" && ["trinket", "ring", "wondrous", "clothing", ""].includes(sub);
    case "relics": return ["rare", "veryrare", "legendary", "artifact"].includes(rarity.replace(/\s/g, ""));
    case "individual": return false;
    default: return true;
  }
}

/* ----------------------- Loot de escena y de encuentro ----------------------- */

/** Loot por defecto de una plantilla: lo de la 1.0.2 (bolsa por nivel y una tirada en la tabla del nivel). */
export const SCENE_LOOT_DEFAULT = { coins: { mode: "purse", formula: "" }, rolls: 1, items: [] };
/** Loot por defecto de una región: nada. */
export const REGION_LOOT_DEFAULT = { coins: { mode: "none", formula: "" }, rolls: 0, items: [] };

/** Normaliza el flag `loot` de una escena o región. items: [{ uuid, name?, qty }]. */
export function normalizeLoot(flag, def = SCENE_LOOT_DEFAULT) {
  const f = flag && typeof flag === "object" ? flag : {};
  const mode = ["purse", "formula", "none"].includes(f.coins?.mode) ? f.coins.mode : def.coins.mode;
  const formula = validFormula(f.coins?.formula) ? String(f.coins.formula).trim() : "";
  const rolls = Number.isFinite(Number(f.rolls)) ? Math.min(10, Math.max(0, Math.floor(Number(f.rolls)))) : def.rolls;
  const items = (Array.isArray(f.items) ? f.items : []).filter((x) => x && typeof x.uuid === "string" && x.uuid)
    .map((x) => ({ uuid: x.uuid, name: x.name ? String(x.name) : null, qty: Math.min(20, Math.max(1, Math.floor(Number(x.qty) || 1))) }));
  return { coins: { mode: mode === "formula" && !formula ? def.coins.mode : mode, formula }, rolls, items };
}

/** "Compendium.dnd5e.items.Item.abc x2, Item.def" → [{ uuid, qty }]. */
export function parseItemList(text) {
  return String(text ?? "").split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = s.match(/^(.+?)(?:\s*[x×]\s*(\d+))?$/i);
    return { uuid: m[1].trim(), qty: Math.max(1, Number(m[2]) || 1) };
  }).filter((x) => /\./.test(x.uuid));
}

/* ----------------------- Reparto ----------------------- */

export const VOTES = ["need", "greed", "pass"];
export const VOTE_ES = { need: "Necesidad", greed: "Codicia", pass: "Paso" };

/**
 * Resuelve el reparto de los objetos. items: [{ idx, name }], votes: { userId: { idx: "need"|"greed"|"pass" } },
 * eligible: [userId] (con derecho a objeto, en orden de entrada). Sin voto = Paso. d100(): número 1–100.
 * Por objeto: los de Necesidad tiran 1d100 y gana el más alto; si nadie pide Necesidad, los de Codicia; si todos pasan,
 * se sortea entre todos con derecho. Empate: se vuelve a tirar entre los empatados.
 * Devuelve [{ idx, to, how: "need" | "greed" | "sorteo" | "solo", rolls: [{ userId, vote, roll }] }].
 */
export function resolveLootVotes(items = [], votes = {}, eligible = [], { d100 = () => 1 + Math.floor(Math.random() * 100) } = {}) {
  const out = [];
  for (const it of items) {
    if (!eligible.length) { out.push({ idx: it.idx, to: null, how: "nadie", rolls: [] }); continue; }
    if (eligible.length === 1) { out.push({ idx: it.idx, to: eligible[0], how: "solo", rolls: [] }); continue; }
    const vote = (u) => (VOTES.includes(votes?.[u]?.[it.idx]) ? votes[u][it.idx] : "pass");
    const need = eligible.filter((u) => vote(u) === "need");
    const greed = eligible.filter((u) => vote(u) === "greed");
    const pool = need.length ? need : greed.length ? greed : eligible;
    const how = need.length ? "need" : greed.length ? "greed" : "sorteo";
    let contenders = pool, rolls = [];
    for (let round = 0; round < 10; round++) {
      const r = contenders.map((u) => ({ userId: u, vote: vote(u), roll: d100() }));
      rolls = round ? [...rolls, ...r.map((x) => ({ ...x, desempate: round }))] : r;
      const top = Math.max(...r.map((x) => x.roll));
      const winners = r.filter((x) => x.roll === top).map((x) => x.userId);
      if (winners.length === 1) { out.push({ idx: it.idx, to: winners[0], how, rolls }); break; }
      contenders = winners;
      if (round === 9) out.push({ idx: it.idx, to: winners[0], how, rolls });
    }
  }
  return out;
}

/** ¿Han votado todos los objetos todos los que deben votar? */
export function allVoted(items = [], votes = {}, voters = []) {
  return voters.every((u) => items.every((it) => VOTES.includes(votes?.[u]?.[it.idx])));
}
