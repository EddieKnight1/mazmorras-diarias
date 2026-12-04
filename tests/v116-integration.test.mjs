// Integración de la v1.1.6 con Foundry simulado (node tests/v116-integration.test.mjs <ruta del módulo>).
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
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 4).join("\n     ")}`); } };

const mkCombat = (s, toks) => {
  const cbs = toks.map((tk, i) => ({ id: `cb${i}`, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name, hasPlayerOwner: tk.actor.type === "character", hidden: false, defeated: false,
    async delete() { combat.combatants.delete(this.id); }, getFlag() { return null; }, async setFlag() {}, async update(d) { Object.assign(this, d); } }));
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async nextTurn() {}, async delete() { game.combats.delete(this.id); } };
  game.combats.set(combat.id, combat);
  return combat;
};
const fight = (opts = {}) => {
  const s = F.mkScene({ global: true, ...opts });
  const pcA = F.mkActor({ name: "Yago", type: "character", owner: true, hp: 20, max: 20 });
  const npcA = F.mkActor({ name: "Mefit", hp: 10, max: 10 });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  return { s, pcA, npcA, pc, npc };
};

await t("19 Retirarse de la Acción astuta: la API del combate exporta pcDisengaged", async () => {
  const api = M.getCombatApi();
  assert.equal(typeof api.pcDisengaged, "function");
});

await t("11 combatSides: un muerto oculto por el módulo cuenta como derrotado (da XP), no como oculto", async () => {
  const { s, pc, npc, npcA } = fight();
  npcA.system.attributes.hp.value = 0;
  npc.hidden = true; npc.flags[MOD] = { deadHidden: true };
  const combat = mkCombat(s, [pc, npc]);
  const sides = M.combatSides(combat);
  assert.equal(sides.hostiles.length, 1);
  assert.equal(sides.hiddenHostiles.length, 0);
  game.combats.delete(combat.id);
});

await t("12 un hostil huido que vuelve y muere cuenta como derrotado; uno huido vivo no impide el final", async () => {
  const { s, pc, npc, npcA } = fight();
  npc.flags[MOD] = { fled: true };
  const combat = mkCombat(s, [pc, npc]);
  let sides = M.combatSides(combat);
  assert.equal(sides.hostiles.length, 0, "huido vivo: fuera de los hostiles");
  assert.equal(sides.fled.length, 1);
  npcA.system.attributes.hp.value = 0;
  sides = M.combatSides(combat);
  assert.equal(sides.hostiles.length, 1, "huido muerto: derrotado");
  assert.equal(sides.fled.length, 0);
  game.combats.delete(combat.id);
});

await t("12 checkCombatEnd: si todos los hostiles huyeron el combate termina (huida), no se queda colgado", async () => {
  const { s, pc, npc } = fight();
  npc.flags[MOD] = { fled: true };
  const combat = mkCombat(s, [pc, npc]);
  const r = await M.checkCombatEnd(combat, "prueba");
  assert.ok(r && r !== null, `resultado: ${r}`);
  assert.notEqual(r, "derrota");
});

await t("1 fuera de una instancia: movementBlock y syncUnconscious no hacen nada", async () => {
  const { pc, pcA } = fight({ instance: null });
  const before = M.allEvents().length;
  pcA.system.attributes.hp.value = 0;
  const r = await M.syncUnconscious?.(pcA);
  assert.ok(!pcA.statuses.has("unconscious"), "no se marca inconsciente fuera de la mazmorra");
  assert.equal(M.movementBlock(pc, { x: 900, y: 900 }, {}) ?? null, null);
  assert.ok(M.allEvents().length - before <= 1, `eventos nuevos: ${M.allEvents().length - before} (${r})`);
});

console.log(`\n${n - fail}/${n} pruebas de integración de la v1.1.6`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
