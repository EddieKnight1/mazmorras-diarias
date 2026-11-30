// Pruebas del bloque D de la v1.1.0 (node tests/v110-loot.test.mjs <ruta del módulo>): loot y reparto.
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
const root = process.argv[2];
const L = await import(`${root}/scripts/dungeon/loot-plan.mjs`);
const R = await import(`${root}/scripts/dungeon/rewards.mjs`);
const { Executor } = await import(`${root}/scripts/dungeon/executor.mjs`);
const { PHASE } = await import(`${root}/scripts/dungeon/state.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

await t("D1 tipo de tesoro de la ficha 2024 (Set, array o texto) y tramo de VD", () => {
  assert.deepEqual(L.treasureTypesOf({ system: { details: { treasure: { value: new Set(["individual", "arcana", "x"]) } } } }), ["individual", "arcana"]);
  assert.deepEqual(L.treasureTypesOf({ system: { details: { treasure: { value: "armaments, relics" } } } }), ["armaments", "relics"]);
  assert.deepEqual(L.treasureTypesOf({ system: {} }), []);
  assert.deepEqual([L.crTier(0.5), L.crTier(5), L.crTier(16), L.crTier(21)], ["0-4", "5-10", "11-16", "17+"]);
});

await t("D2 loot por criatura: monedas solo con tesoro individual o cualquiera; objeto con la probabilidad del tramo", () => {
  const cr = [{ name: "Goblin A", cr: 0.25, types: ["individual"] }, { name: "Mago", cr: 6, types: ["arcana", "individual"] }, { name: "Lobo", cr: 0.25, types: [] }];
  const p = L.creatureLootPlan(cr, L.CREATURE_LOOT_DEFAULT, { roll: (f) => (f === "3d6" ? 10 : 90), rnd: () => 0.05 });
  assert.equal(p.coinsGp, 100);
  assert.deepEqual(p.coinRolls.map((x) => x.name), ["Goblin A", "Mago"]);
  assert.deepEqual(p.itemRolls, [{ name: "Mago", type: "arcana" }], "5 % < 15 %: objeto del mago; el goblin no tiene tesoro de objetos");
  const none = L.creatureLootPlan(cr, L.CREATURE_LOOT_DEFAULT, { roll: () => 1, rnd: () => 0.99 });
  assert.equal(none.itemRolls.length, 0);
  assert.equal(L.creatureLootPlan(cr, { ...L.CREATURE_LOOT_DEFAULT, enabled: false }).coinsGp, 0);
});

await t("D3 objeto que encaja con el tipo de tesoro: armamento, instrumentos, arcano, reliquias", () => {
  assert.equal(L.itemMatchesTreasure({ type: "weapon" }, "armaments"), true);
  assert.equal(L.itemMatchesTreasure({ type: "equipment", system: { type: { value: "heavy" } } }, "armaments"), true);
  assert.equal(L.itemMatchesTreasure({ type: "consumable", system: { type: { value: "potion" } } }, "armaments"), false);
  assert.equal(L.itemMatchesTreasure({ type: "consumable", system: { type: { value: "wand" } } }, "implements"), true);
  assert.equal(L.itemMatchesTreasure({ type: "consumable", system: { type: { value: "scroll" } } }, "arcana"), true);
  assert.equal(L.itemMatchesTreasure({ type: "weapon", system: { rarity: "veryRare" } }, "relics"), true);
  assert.equal(L.itemMatchesTreasure({ type: "weapon", system: { rarity: "common" } }, "relics"), false);
  assert.equal(L.itemMatchesTreasure({ type: "loot" }, "any"), true);
});

await t("D4 loot de escena y región: normalización, lista de objetos y valores por defecto (los de la 1.0.2)", () => {
  assert.deepEqual(L.normalizeLoot(null, L.SCENE_LOOT_DEFAULT), { coins: { mode: "purse", formula: "" }, rolls: 1, items: [] });
  assert.deepEqual(L.normalizeLoot(undefined, L.REGION_LOOT_DEFAULT), { coins: { mode: "none", formula: "" }, rolls: 0, items: [] });
  const r = L.normalizeLoot({ coins: { mode: "formula", formula: "2d6*10" }, rolls: 2, items: [{ uuid: "Item.a", qty: 3 }, { nope: 1 }] }, L.REGION_LOOT_DEFAULT);
  assert.deepEqual(r, { coins: { mode: "formula", formula: "2d6*10" }, rolls: 2, items: [{ uuid: "Item.a", name: null, qty: 3 }] });
  assert.equal(L.normalizeLoot({ coins: { mode: "formula", formula: "rm -rf" } }, L.REGION_LOOT_DEFAULT).coins.mode, "none", "fórmula no válida");
  assert.deepEqual(L.parseItemList("Compendium.dnd5e.items.Item.abc x2, Item.def\nbasura"), [{ uuid: "Compendium.dnd5e.items.Item.abc", qty: 2 }, { uuid: "Item.def", qty: 1 }]);
});

await t("D5 reparto: Necesidad gana a Codicia; empate se vuelve a tirar; todos pasan → sorteo entre todos; sin voto = Paso", () => {
  const items = [{ idx: 0 }, { idx: 1 }, { idx: 2 }];
  const votes = { a: { 0: "greed", 1: "pass", 2: "need" }, b: { 0: "need", 1: "pass", 2: "need" }, c: { 0: "greed" } };
  const seq = [40, /* objeto 0: solo b */ 70, /* objeto 1: sorteo a,b,c */ 10, 99, /* objeto 2: a, b empatan */ 50, 50, 20, 80];
  let i = 0;
  const res = L.resolveLootVotes(items, votes, ["a", "b", "c"], { d100: () => seq[i++] ?? 1 });
  assert.equal(res[0].to, "b"); assert.equal(res[0].how, "need");
  assert.equal(res[1].how, "sorteo"); assert.equal(res[1].to, "c");
  assert.equal(res[2].to, "b"); assert.ok(res[2].rolls.some((x) => x.desempate === 1), "desempate");
  assert.equal(L.resolveLootVotes([{ idx: 0 }], {}, ["solo"])[0].how, "solo");
  assert.equal(L.allVoted(items, votes, ["a", "b"]), true);
  assert.equal(L.allVoted(items, votes, ["a", "c"]), false);
});

await t("D6 entrega de varios objetos: cada uno una vez (índice); una recarga no repite", async () => {
  const actor = F.mkActor({ name: "Aren", type: "character", owner: true });
  actor.system.details.xp = { value: 0 };
  actor.items = new F.Coll();
  actor.createEmbeddedDocuments = async (type, list) => { const out = list.map((d) => ({ id: F.nid("i"), ...d, getFlag(m, k) { return this.flags?.[m]?.[k]; } })); for (const x of out) actor.items.set(x.id, x); return out; };
  const docs = { "Item.a": { name: "Daga +1", toObject: () => ({ name: "Daga +1", system: {} }) }, "Item.b": { name: "Poción", toObject: () => ({ name: "Poción", system: {} }) } };
  const share = { xp: 0, coins: null, items: [{ uuid: "Item.a", idx: 0 }, { uuid: "Item.b", idx: 2 }] };
  const r1 = await R.deliverToActor(actor, "run1", share, { mod: "mazmorras-diarias", fromUuid: async (u) => docs[u] });
  assert.deepEqual(r1.items.map((x) => x.name), ["Daga +1", "Poción"]);
  const r2 = await R.deliverToActor(actor, "run1", share, { mod: "mazmorras-diarias", fromUuid: async (u) => docs[u] });
  assert.equal(r2.items.length, 0); assert.equal(actor.items.size, 2);
  const sh = R.shareOf({ rights: { u1: "alive" }, xp: { to: [] }, coins: {}, items: [{ uuid: "Item.a", to: "u1" }, { uuid: "Item.b", to: "u2" }] }, "u1");
  assert.deepEqual(sh.items.map((x) => x.uuid), ["Item.a"]);
});

/* ---------- ejecutor: plan del loot y votación (con un ejecutor falso) ---------- */
const G0 = { combats: new F.Coll(), tables: new F.Coll(), packs: new F.Coll(), folders: new F.Coll(), users: new F.Coll([{ id: "u1", name: "Eddie", active: true }, { id: "u2", name: "Byorj", active: true }, { id: "u3", name: "Alex", active: false }]), actors: new F.Coll(), settings: { get: () => 300 } };
const mkExec = (runs) => {
  const pushes = [], events = [], chats = [];
  const state = { runs };
  const ex = Object.create(Executor.prototype);
  Object.assign(ex, {
    core: { MOD: "mazmorras-diarias", game: () => G0, encounterRegions: () => [], C: () => ({ HOSTILE: -1 }), isPC: () => false, isAlive: () => true },
    store: { run: (id) => state.runs[id], async mutate(fn) { fn(state); } },
    net: { push: (type, p) => pushes.push({ type, ...p }) },
    event: (e) => events.push(e), userName: (u) => u, advance: () => {}, setting: () => 300
  });
  ex.chat = async (run, content) => chats.push(content);
  return { ex, pushes, events, chats, state };
};
globalThis.Roll = class { constructor(f) { this.f = f; } async evaluate() { this.total = 42; return this; } };

await t("D7 plan del loot: bolsa por nivel por defecto; en grupo los objetos fijos van a votación; en SOLO, al único", async () => {
  const cfg = R.mergeConfig({});
  const scene = { id: "sc", tokens: new F.Coll(), getFlag: (m, k) => (k === "loot" ? { coins: { mode: "purse" }, rolls: 0, items: [{ uuid: "Item.a", name: "Daga +1", qty: 2 }] } : null) };
  const run = { id: "r1", members: [{ userId: "u1", order: 1, status: "arrived", arrivedAt: 1 }, { userId: "u2", order: 2, status: "arrived", arrivedAt: 2 }] };
  const plan = R.planRewards({ members: run.members, creatorId: "u1", level: 3, cfg });
  const { ex } = mkExec({ r1: run });
  await ex.addLoot(plan, run, scene, [], cfg);
  assert.equal(plan.coins.purseGp, 3 * (10 + 2) * 2);
  assert.equal(plan.items.length, 2);
  assert.deepEqual(plan.itemEligible, ["u1", "u2"]);
  assert.equal(plan.vote.needed, true);
  const solo = { id: "r2", members: [{ userId: "u1", order: 1, status: "arrived", arrivedAt: 1 }] };
  const p2 = R.planRewards({ members: solo.members, creatorId: "u1", level: 3, cfg });
  await mkExec({ r2: solo }).ex.addLoot(p2, solo, scene, [], cfg);
  assert.equal(p2.vote.needed, false);
  assert.ok(p2.items.every((x) => x.to === "u1"));
});

await t("D8 votación: se abre a los conectados, espera, y al votar todos se resuelve (Necesidad gana)", async () => {
  const run = { id: "r1", phase: PHASE.REWARDING, members: [{ userId: "u1", order: 1, status: "arrived", arrivedAt: 1, actorId: "x" }, { userId: "u2", order: 2, status: "arrived", arrivedAt: 2, actorId: "y" }],
    rewards: { itemEligible: ["u1", "u2"], items: [{ idx: 0, name: "Daga +1", uuid: "Item.a", to: null }], vote: { needed: true, done: false } } };
  const { ex, pushes, events, state } = mkExec({ r1: run });
  assert.equal(await ex.lootVoteStep("r1"), true, "abre y espera");
  assert.deepEqual(pushes[0].userIds, ["u1", "u2"]);
  assert.equal(await ex.lootVoteStep("r1"), true, "sigue esperando");
  await ex.reqLootVote("u1", { runId: "r1", votes: { 0: "greed" } });
  await ex.reqLootVote("u2", { runId: "r1", votes: { 0: "need" } });
  assert.equal(await ex.lootVoteStep("r1"), false, "resuelto");
  assert.equal(state.runs.r1.rewards.items[0].to, "u2");
  assert.ok(events.some((e) => e.type === "loot-vote-result"));
  await assert.rejects(() => ex.reqLootVote("u3", { runId: "r1", votes: { 0: "need" } }));
});

await t("D9 votación: al vencer el plazo, quien no votó cuenta como Paso", async () => {
  const run = { id: "r1", phase: PHASE.REWARDING, members: [{ userId: "u1", order: 1, status: "arrived", arrivedAt: 1 }, { userId: "u2", order: 2, status: "arrived", arrivedAt: 2 }],
    rewards: { itemEligible: ["u1", "u2"], items: [{ idx: 0, name: "Escudo", uuid: "Item.s", to: null }], vote: { needed: true, done: false } } };
  const { ex, state } = mkExec({ r1: run });
  await ex.lootVoteStep("r1");
  await ex.reqLootVote("u1", { runId: "r1", votes: { 0: "greed" } });
  state.runs.r1.lootVote.deadline = Date.now() - 1;
  assert.equal(await ex.lootVoteStep("r1"), false);
  assert.equal(state.runs.r1.rewards.items[0].to, "u1", "Codicia gana a quien no votó");
});

console.log(`\n${n - fail}/${n} pruebas del loot de la v1.1.0`);
process.exit(fail ? 1 : 0);
