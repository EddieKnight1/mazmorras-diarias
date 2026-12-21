// Pruebas de la v1.1.10 (node tests/v1110.test.mjs <ruta del módulo>): reglas puras del backlog 1.1.10.
// v1.1.11: reescritas. Las de la entrega de la 1.1.10 no llegaron al repositorio (el commit 3da4796 no tiene tests/ ni
// package.json del parche).
import assert from "node:assert/strict";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v1110.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

await t("2 stalledTurn: PNJ jugado y parado 20 s → pasar; sin empezar → jugar; con IA en marcha, nada", () => {
  assert.equal(V.stalledTurn({ isNpc: true, aiDone: true, sinceMs: 21000 }).action, "pasar");
  assert.equal(V.stalledTurn({ isNpc: true, aiDone: false, sinceMs: 21000 }).action, "jugar");
  assert.equal(V.stalledTurn({ isNpc: true, aiBusy: true, sinceMs: 60000 }).stalled, false);
  assert.equal(V.stalledTurn({ isNpc: false, sinceMs: 60000 }).stalled, false);
  assert.equal(V.stalledTurn({ isNpc: true, aiDone: true, sinceMs: 60000, sinceFixMs: 5000 }).stalled, false, "un intento cada 20 s");
});
await t("2 turnWentBack: ronda menor o mismo turno anterior", () => {
  assert.equal(V.turnWentBack({ round: 2, turn: 3 }, { round: 2, turn: 1 }), true);
  assert.equal(V.turnWentBack({ round: 2, turn: 3 }, { round: 1, turn: 5 }), true);
  assert.equal(V.turnWentBack({ round: 2, turn: 3 }, { round: 3, turn: 0 }), false);
  assert.equal(V.turnWentBack(null, { round: 1, turn: 0 }), false);
});
await t("3 fleeOrder y fleeBudgetSpent: los más lejanos primero; 300 ms con opción, 1500 sin ninguna", () => {
  assert.deepEqual(V.fleeOrder([{ minPcFt: 10 }, { minPcFt: 40 }, { minPcFt: 25 }]).map((c) => c.minPcFt), [40, 25, 10]);
  assert.equal(V.fleeBudgetSpent({ elapsedMs: 310, found: 1 }), true);
  assert.equal(V.fleeBudgetSpent({ elapsedMs: 310, found: 0 }), false);
  assert.equal(V.fleeBudgetSpent({ elapsedMs: 1600, found: 0 }), true);
});
await t("4 isStandardStatusEffect: id del estado, statusId o nombre igual con un solo estado", () => {
  assert.equal(V.isStandardStatusEffect({ id: "dnd5eprone000000", statusDefId: "dnd5eprone000000", status: "prone" }), true);
  assert.equal(V.isStandardStatusEffect({ statusId: "prone", status: "prone" }), true);
  assert.equal(V.isStandardStatusEffect({ name: "Derribado", label: "Derribado", statuses: ["prone"], status: "prone" }), true);
  assert.equal(V.isStandardStatusEffect({ name: "Toppled", label: "Derribado", statuses: ["prone", "restrained"], status: "prone" }), false);
});
await t("1 fogSourceUser: el creador si sigue dentro; si no, el primer miembro dentro", () => {
  const run = { creatorId: "c", members: [{ userId: "c", status: "exited" }, { userId: "m", status: "inside" }] };
  assert.equal(V.fogSourceUser(run), "m");
  assert.equal(V.fogSourceUser({ ...run, members: [{ userId: "c", status: "inside" }, { userId: "m", status: "inside" }] }), "c");
  assert.equal(V.fogSourceUser({ members: [] }), null);
});
await t("8 refundKeepingMove y slotRefundPlan", () => {
  const committed = { turnKey: "k", actions: 1, attacks: 1, moveFt: 0 };
  const r = V.refundKeepingMove({ previous: { turnKey: "k", actions: 0, attacks: 0 }, committed, current: { ...committed, moveFt: 15 } });
  assert.equal(r.ok, true);
  assert.equal(r.value.moveFt, 15);
  assert.equal(r.value.actions, 0);
  assert.equal(V.refundKeepingMove({ previous: null, committed, current: { ...committed, bonus: 1 } }).ok, false);
  assert.deepEqual(V.slotRefundPlan({ slot: "spell2", castAt: 1000, useAt: 1500, value: 1, max: 3 }), { ok: true, value: 2 });
  assert.equal(V.slotRefundPlan({ slot: "spell2", castAt: 1000, useAt: 60000, value: 1, max: 3 }).ok, false);
  assert.equal(V.slotRefundPlan({ slot: "spell2", castAt: 1000, useAt: 1000, value: 3, max: 3 }).ok, false);
});
await t("5 thrownToReturn: solo las del combate y sin las ya devueltas", () => {
  const e = [{ id: "a", combatId: "c1" }, { id: "b", combatId: "c2" }, { id: "c", combatId: "c1" }];
  assert.deepEqual(V.thrownToReturn(e, { combatId: "c1", returned: new Set(["c"]) }).map((x) => x.id), ["a"]);
});
await t("6 featureKind, crossItemRecovery y uncannyOffer", () => {
  assert.equal(V.featureKind({ identifier: "uncanny-metabolism" }), "uncanny-metabolism");
  assert.equal(V.featureKind({ name: "Focus Point" }), "focus");
  const rec = V.crossItemRecovery({ itemId: "fp", name: "Focus Point", recent: { itemId: "um", itemName: "Uncanny Metabolism" }, sinceMs: 200 });
  assert.equal(rec.ok, true);
  assert.equal(V.crossItemRecovery({ itemId: "fp", name: "Focus Point", recent: { itemId: "um", itemName: "Uncanny Metabolism" }, sinceMs: 5000 }).ok, false);
  assert.equal(V.uncannyOffer({ featureLeft: 1, focusSpent: 2 }).offer, true);
  assert.equal(V.uncannyOffer({ featureLeft: 0, focusSpent: 2 }).offer, false);
  assert.equal(V.uncannyOffer({ featureLeft: 1, focusSpent: 0, hpMissing: 0 }).offer, false);
});
await t("16 openHandAllowed: solo en su turno, tras Flurry of Blows y contra un golpeado", () => {
  assert.equal(V.openHandAllowed({ inCombat: true, myTurn: true, flurryThisTurn: true, flurryTargets: ["x"], targets: ["x"] }).ok, true);
  assert.equal(V.openHandAllowed({ inCombat: true, myTurn: false, flurryThisTurn: true }).ok, false);
  assert.equal(V.openHandAllowed({ inCombat: true, myTurn: true, flurryThisTurn: true, flurryTargets: ["x"], targets: ["y"] }).ok, false);
});
await t("14 manualItemVerdict y 15 economyActivation", () => {
  assert.equal(V.manualItemVerdict({ doc: "item", op: "update", qtyBefore: 0, qtyAfter: 3 }).revert, true);
  assert.equal(V.manualItemVerdict({ doc: "item", op: "update", qtyBefore: 0, qtyAfter: 3, viaActivity: true }).revert, false);
  assert.equal(V.manualItemVerdict({ doc: "item", op: "created" }).action, "delete");
  assert.equal(V.economyActivation({ activation: "action", itemType: "consumable", consumableType: "potion" }), "bonus");
  assert.equal(V.economyActivation({ activation: "reaction", itemType: "consumable", consumableType: "potion" }), "reaction"); // v1.1.19 (#1)
  assert.equal(V.economyActivation({ activation: "action", itemType: "weapon" }), "action");
});
await t("11 logRetryDelayMs y logTryFilesAgain", () => {
  assert.deepEqual([1, 2, 3, 4].map((a) => V.logRetryDelayMs(a)), [5000, 15000, 60000, null]);
  assert.equal(V.logTryFilesAgain({ by: "fallo", sinceMs: 600000 }), true);
  assert.equal(V.logTryFilesAgain({ by: "config", sinceMs: 600000 }), false);
  assert.equal(V.logTryFilesAgain({ by: "fallo", sinceMs: 1000 }), false);
});
await t("12 changedKeys: claves con puntos, sin _id ni _stats", () => {
  assert.deepEqual(V.changedKeys({ _id: "x", flags: { dnd5e: { lastMovedToken: "t" } }, system: { attributes: { hp: { value: 3 } } } }), ["flags.dnd5e.lastMovedToken", "system.attributes.hp.value"]);
});
await t("19 sheetWarnings: sintonía NaN, recuperación «turn», usos que no se gastan, consumo sin destino", () => {
  const w = V.sheetWarnings({ items: [
    { id: "a", name: "Hacha", attunement: "NaN", activities: [] },
    { id: "b", name: "Savage Attacker", type: "feat", uses: { max: "1", recovery: [{ period: "lr", type: "turn" }] }, activities: [] },
    { id: "c", name: "Focus Point", type: "feat", uses: { max: "4" }, activities: [{ activation: "bonus", targets: [] }] },
    { id: "d", name: "Cutting Words", type: "feat", uses: { max: "" }, activities: [{ activation: "reaction", targets: [{ type: "itemUses", target: "" }] }] }
  ] });
  assert.ok(w.some((x) => /Hacha: el campo de sintonía es inválido/.test(x)));
  assert.ok(w.some((x) => /Savage Attacker: recuperación mal importada/.test(x)));
  assert.ok(w.some((x) => /Focus Point: tiene usos pero su activación no los gasta/.test(x)));
  assert.ok(w.some((x) => /Cutting Words: consume usos propios pero no tiene usos/.test(x)));
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.10`);
if (fail) process.exit(1);
