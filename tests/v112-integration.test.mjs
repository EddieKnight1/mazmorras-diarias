// Integración de la v1.1.2 con Foundry simulado (node tests/v112-integration.test.mjs <ruta del módulo>).
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
const root = process.argv[2];
globalThis.__MAZMORRA_TEST__ = true;
await import(`${root}/scripts/main.mjs`);
Hooks.callAll("init");
F.setSetting("executorUser", "gm1");
Hooks.callAll("ready");
const M = globalThis.__mazmorra;
const MOD = "mazmorras-diarias";
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };
const evs = (type) => M.allEvents().filter((e) => e.type === type);

function fight() {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Aren", type: "character", owner: true });
  const npcA = F.mkActor({ name: "Lobo", hp: 20, max: 20, ac: 12 });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  pc.documentName = "Token"; npc.documentName = "Token";
  return { s, pcA, npcA, pc, npc };
}

await t("8 pc-roll repetido con el mismo identificador: un pc-attack y un dup-request", async () => {
  const { pcA, pc, npc } = fight();
  const api = M.getCombatApi();
  const req = { op: "pc-roll", kind: "attack", actorUuid: pcA.uuid, tokenUuid: pc.uuid, item: "Puño", targets: [npc.uuid], total: 15, execId: "wfA:r1|attack|-|0" };
  const before = evs("pc-attack").length;
  await api.handleRequest("u1", req);
  const r2 = await api.handleRequest("u1", req);
  assert.equal(r2.dup, true);
  assert.equal(evs("pc-attack").length - before, 1);
  assert.ok(evs("dup-request").some((e) => e.execId === req.execId));
  await api.handleRequest("u1", { ...req, execId: "wfB:r2|attack|-|0" });
  assert.equal(evs("pc-attack").length - before, 2, "otro golpe (otra tirada) sí cuenta");
});

await t("7 un PJ no termina en la casilla de otra criatura; sí en la de un cadáver", async () => {
  const { s, pc, npcA } = fight();
  const otherA = F.mkActor({ name: "Nacht", type: "character", owner: true });
  F.mkToken(s, otherA, { c: 8, r: 8, disposition: 1 });
  const api = M.getCombatApi();
  game.user = F.players[0];
  try {
    const blocked = api.movementCheck(pc, { x: 800, y: 800 }, {});
    assert.match(blocked?.why ?? "", /No puedes terminar tu movimiento en la casilla de Nacht/);
    npcA.system.attributes.hp.value = 0;
    assert.equal(api.movementCheck(pc, { x: 600, y: 500 }, {}), null, "cadáver de un NPC: no ocupa");
  } finally { game.user = F.gmUser; }
});

await t("21 rasgo reactivo (activación especial) fuera de las opciones de la IA, con aviso en el log", async () => {
  const act = { id: "a1", type: "damage", name: "Daño al que tira", activation: { type: "special" }, damage: { parts: [{ formula: "3d6", types: new Set(["acid"]) }] }, effects: [], range: {}, uses: {}, consumption: { targets: [] } };
  const item = { id: F.nid("it"), name: "Cubo de moco", type: "feat", uuid: "Item.cubo", effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), description: { value: "" }, uses: {} } };
  act.item = item;
  const a = F.mkActor({ name: "Cubo gelatinoso", items: [item] });
  item.actor = a;
  const opts = M.getAiActions().castOptions(a);
  assert.equal(opts.length, 0);
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(evs("ai-trait-filter").some((e) => e.npc === "Cubo gelatinoso" && e.family === "reactive"));
});

await t("16 Consumir vida no sale como curación suelta; drainOptions la ofrece aparte", async () => {
  const heal = { id: "h", type: "heal", name: "Curación", activation: { type: "bonus" }, healing: { formula: "3d6" }, effects: [], range: {}, uses: {}, consumption: { targets: [] }, damage: { parts: [] } };
  const save = { id: "s", type: "save", name: "Salvación", activation: { type: "bonus" }, save: { ability: new Set(["con"]), dc: { value: 10 } }, effects: [], range: {}, uses: {}, consumption: { targets: [] }, damage: { parts: [] } };
  const item = { id: F.nid("it"), name: "Consumir vida", type: "feat", uuid: "Item.cv", effects: new F.Coll(), flags: {},
    system: { activities: new F.Coll([heal, save]), description: { value: "<p>One creature within 5 feet of the wisp that has 0 Hit Points must succeed on a DC 10 Constitution saving throw or die.</p>" }, uses: {} } };
  heal.item = item; save.item = item;
  const a = F.mkActor({ name: "Fuego fatuo", items: [item] });
  item.actor = a;
  const ai = M.getAiActions();
  assert.equal(ai.castOptions(a).filter((o) => o.kind === "heal").length, 0);
  const d = ai.drainOptions(a);
  assert.equal(d.length, 1); assert.equal(d[0].params.dc, 10); assert.equal(d[0].activation, "bonus");
});

await t("17 cambio de plan sin tipo de daño: el motivo ya no dice 'inmune'", async () => {
  const { immuneSwapReason } = await import(`${root}/scripts/rules/v112.mjs`);
  assert.notEqual(immuneSwapReason([{ types: [], avg: 0, mult: 1 }]).why, "el objetivo es inmune a ese daño");
});

await t("23 ajuste del registro del LLM registrado y activo por defecto", async () => {
  assert.equal(game.settings.get(MOD, "llmLog"), true);
  assert.equal(game.settings.get(MOD, "deflectRedirectFt"), 5);
});

// v1.1.15: sin Midi ya no hay «modo alternativo»: resuelve el motor propio, igual que con Midi.
await t("20 sin Midi no hay modo alternativo: no se avisa ni se pregunta a los jugadores antes de entrar", async () => {
  const reasons = M.core.altModeReasons();
  assert.deepEqual(reasons, []);
});

console.log(`\n${n - fail}/${n} pruebas de integración de la v1.1.2`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
