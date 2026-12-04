// Pruebas de la v1.1.6 (node tests/v116.test.mjs <ruta del módulo>): reglas puras nuevas (backlog 1.1.6) y frontera.
import assert from "node:assert/strict";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v116.mjs`);
const S = await import(`${root}/scripts/dungeon/scope.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };
const MOD = "mazmorras-diarias";
const scene = (flags = {}) => ({ id: "s" + Math.random().toString(36).slice(2, 6), flags: { [MOD]: flags }, tokens: [] });

/* ---------- 1: frontera ---------- */
await t("1 isDungeonScene: solo con la marca instance; con lista de partidas, solo las suyas", () => {
  assert.equal(V.isDungeonScene(scene({ instance: "r1" }), { mod: MOD }), true);
  assert.equal(V.isDungeonScene(scene({ watch: true }), { mod: MOD }), false, "watch sola no basta");
  assert.equal(V.isDungeonScene(null, { mod: MOD }), false);
  assert.equal(V.isDungeonScene(scene({ instance: "r1" }), { mod: MOD, runIds: ["r2"] }), false);
  assert.equal(V.isDungeonScene(scene({ instance: "r2" }), { mod: MOD, runIds: new Set(["r2"]) }), true);
});
await t("1 scope: inInstance / inDungeon (instance + watch) y contador de descartes", () => {
  S.scopeSkips.clear();
  assert.equal(S.inInstance(scene({ instance: "r" })), true);
  assert.equal(S.inDungeon(scene({ instance: "r" })), false, "sin visión activa");
  assert.equal(S.inDungeon(scene({ instance: "r", watch: true })), true);
  assert.equal(S.inDungeon(scene({ watch: true }), "prueba"), false, "escena de PoC con watch: fuera");
  assert.equal(S.inDungeon(null, "prueba"), false);
  assert.equal(S.scopeSkips.get("prueba"), 2);
});
await t("1 scope: dungeonSceneOfActor (token sintético y actor vinculado) e isDungeonCombat", () => {
  const inst = scene({ instance: "r" }); inst.tokens = [{ actorId: "a1", actorLink: true }];
  const other = scene({}); other.tokens = [{ actorId: "a2", actorLink: true }];
  assert.equal(S.dungeonSceneOfActor({ id: "a1" }, [other, inst]), inst);
  assert.equal(S.dungeonSceneOfActor({ id: "a2" }, [other, inst]), null);
  assert.equal(S.dungeonSceneOfActor({ id: "x", isToken: true, token: { parent: inst } }, []), inst);
  assert.equal(S.dungeonSceneOfActor({ id: "x", isToken: true, token: { parent: other } }, []), null);
  assert.equal(S.isDungeonCombat({ flags: { [MOD]: { encounter: true } }, scene: inst }, []), true);
  assert.equal(S.isDungeonCombat({ flags: { [MOD]: { encounter: true } }, scene: other }, []), false);
  assert.equal(S.isDungeonCombat({ flags: {}, scene: inst }, []), false, "combate ajeno al módulo");
});

/* ---------- 3: notas del cliente ---------- */
await t("3 noteData: quita op y kind; el kind de la economía pasa a slot", () => {
  assert.deepEqual(V.noteData({ op: "x", kind: "bonus", pc: "Yago" }), { slot: "bonus", pc: "Yago" });
  assert.deepEqual(V.noteData({ slot: "action", kind: "bonus" }), { slot: "action" }, "slot explícito manda");
  assert.deepEqual(V.noteData(null), {});
});

/* ---------- 4 y 19: Esconderse / Acción astuta ---------- */
await t("4/19 isHideUse: Esconderse sí; Correr o Retirarse de la Acción astuta, no", () => {
  assert.equal(V.isHideUse({ name: "Hide" }), true);
  assert.equal(V.isHideUse({ name: "Esconderse" }), true);
  assert.equal(V.isHideUse({ name: "Dash", itemName: "Cunning Action: Hide" }), false);
  assert.equal(V.isHideUse({ name: "Retirarse", itemName: "Acción astuta (esconderse)" }), false);
  assert.equal(V.isHideUse({ name: "Usar", itemName: "Esconderse" }), true);
});
await t("4/19 hideCost: pagado por la actividad; Acción astuta usa la adicional; sin nada, denegado", () => {
  const check = (eco, u) => (eco[u.activation] ? { ok: true } : { ok: false, why: `sin ${u.activation}` });
  assert.deepEqual(V.hideCost({ eco: { hidePaid: true }, check }), { ok: true, kind: "paid" });
  assert.equal(V.hideCost({ eco: { bonus: true, action: true }, cunning: true, check }).kind, "bonus");
  assert.equal(V.hideCost({ eco: { bonus: true, action: true }, cunning: false, check }).kind, "action");
  const no = V.hideCost({ eco: {}, cunning: true, check });
  assert.equal(no.ok, false); assert.match(no.why, /action/);
});

/* ---------- 6: munición ---------- */
await t("6 ammoDecision: elegida con cantidad; otra del mismo tipo; ninguna = denegado; sin datos = sí", () => {
  assert.equal(V.ammoDecision({ needsAmmo: false }).ok, true);
  assert.equal(V.ammoDecision({ needsAmmo: true, ammoType: "arrow", selectedId: "a", ammo: [{ id: "a", type: "arrow", qty: 3, name: "Flechas" }] }).name, "Flechas");
  assert.equal(V.ammoDecision({ needsAmmo: true, ammoType: "arrow", selectedId: "a", ammo: [{ id: "a", type: "arrow", qty: 0 }, { id: "b", type: "arrow", qty: 2, name: "Otras" }] }).name, "Otras");
  const no = V.ammoDecision({ needsAmmo: true, ammoType: "arrow", selectedId: "a", ammo: [{ id: "a", type: "arrow", qty: 0, name: "Flechas" }] });
  assert.equal(no.ok, false); assert.match(no.why, /Flechas: 0/);
  assert.equal(V.ammoDecision({ needsAmmo: true, ammoType: "arrow", ammo: [] }).ok, true);
});

/* ---------- 7: modo de la tirada ---------- */
await t("7 rollAdvMode: fórmula primero, luego advantageMode; sin datos = null", () => {
  assert.equal(V.rollAdvMode({ formula: "2d20kh + 7" }), "ventaja");
  assert.equal(V.rollAdvMode({ formula: "2d20kl + 7", advantageMode: 1 }), "desventaja");
  assert.equal(V.rollAdvMode({ formula: "1d20 + 5", advantageMode: 1 }), "normal");
  assert.equal(V.rollAdvMode({ advantageMode: -1 }), "desventaja");
  assert.equal(V.rollAdvMode({ advantageMode: 0 }), "normal");
  assert.equal(V.rollAdvMode({}), null);
});

/* ---------- 11: PNJ muertos ---------- */
await t("11 deadNpcPlan: ocultar el token, estado en el actor solo si no está vinculado; nunca un PJ", () => {
  assert.deepEqual(V.deadNpcPlan({ actorLink: false }), { markDead: true, statusOnActor: true, hideToken: true, skip: null });
  assert.equal(V.deadNpcPlan({ actorLink: true }).statusOnActor, false, "vinculado: no se toca el actor");
  assert.equal(V.deadNpcPlan({ isPC: true }).hideToken, false);
  assert.equal(V.deadNpcPlan({ deadHidden: true }).skip, "ya oculto");
});

/* ---------- 12: final sin hostiles ---------- */
await t("12 noHostilesEnd: muertos = victoria; solo huidos = huida; quedan vivos u ocultos = sigue", () => {
  assert.equal(V.noHostilesEnd({ pcsAlive: 1, dead: 1, fled: 0 }).result, "victoria");
  assert.equal(V.noHostilesEnd({ pcsAlive: 1, dead: 1, fled: 1 }).result, "victoria");
  assert.equal(V.noHostilesEnd({ pcsAlive: 1, fled: 2 }).result, "huida");
  assert.equal(V.noHostilesEnd({ pcsAlive: 1, alive: 1, dead: 1 }), null);
  assert.equal(V.noHostilesEnd({ pcsAlive: 1, hidden: 1 }), null);
  assert.equal(V.noHostilesEnd({ pcsAlive: 0, dead: 2 }), null, "derrota la decide otra regla");
});

/* ---------- 14: versión ---------- */
await t("14 versionCheck: igual = ok; distinta o sin versión = recargar", () => {
  assert.equal(V.versionCheck("1.1.6", "1.1.6").ok, true);
  assert.match(V.versionCheck("1.1.5", "1.1.6").why, /1\.1\.5.*1\.1\.6/);
  assert.match(V.versionCheck(undefined, "1.1.6").why, /antigua/);
});

/* ---------- 15: tirada antes de postUseActivity ---------- */
await t("15 rolledSinceUse: tirada de Midi antes del postUse cuenta; una tirada vieja no", () => {
  assert.equal(V.rolledSinceUse({ startedAt: 1000, rolls: [1200] }), true);
  assert.equal(V.rolledSinceUse({ startedAt: 1000, rolls: [980] }), true, "margen de 50 ms");
  assert.equal(V.rolledSinceUse({ startedAt: 1000, rolls: [500] }), false);
  assert.equal(V.rolledSinceUse({ startedAt: 1000, rolls: [] }), false);
});

/* ---------- 16: escena del ejecutor ---------- */
await t("16 executorViewPick: si ya ve una escena, nada; si no, la primera en curso o la activa", () => {
  assert.equal(V.executorViewPick({ viewing: "a", viewingExists: true, running: ["b"] }), null);
  assert.equal(V.executorViewPick({ viewing: "a", viewingExists: false, running: ["b"] }), "b");
  assert.equal(V.executorViewPick({ viewing: null, running: [], active: "c" }), "c");
  assert.equal(V.executorViewPick({}), null);
});

/* ---------- 17: integridad ---------- */
await t("17 integrityAutoOrigin: módulo, estados de dnd5e, efecto propio, espacio al lanzar, recuperación por turno", () => {
  assert.equal(V.integrityAutoOrigin({ moduleOption: true }), "lo hizo el módulo");
  assert.match(V.integrityAutoOrigin({ doc: "effect", op: "delete", statuses: ["bloodied"] }), /dnd5e/);
  assert.match(V.integrityAutoOrigin({ doc: "effect", op: "delete", statuses: ["heavilyEncumbered"] }), /dnd5e/);
  assert.equal(V.integrityAutoOrigin({ doc: "effect", op: "delete", statuses: ["bloodied", "prone"] }), null, "mezcla con un estado real");
  assert.match(V.integrityAutoOrigin({ doc: "effect", op: "create", ownOrigin: true }), /propio/);
  assert.match(V.integrityAutoOrigin({ doc: "actor", op: "update", paths: ["system.spells.spell3.value"], recentCastMs: 1200 }), /lanzar/);
  assert.equal(V.integrityAutoOrigin({ doc: "actor", op: "update", paths: ["system.spells.spell3.value"], recentCastMs: 60000 }), null);
  assert.equal(V.integrityAutoOrigin({ doc: "actor", op: "update", paths: ["system.spells.spell3.value"] }), null, "sin lanzamiento");
  assert.equal(V.integrityAutoOrigin({ doc: "actor", op: "update", paths: ["system.spells.spell3.value", "system.attributes.hp.value"], recentCastMs: 100 }), null);
  assert.match(V.integrityAutoOrigin({ doc: "item", op: "update", turnRecovery: true }), /turno/);
  assert.equal(V.integrityAutoOrigin({ doc: "item", op: "update" }), null);
});

/* ---------- 18: ventana de tirada ---------- */
await t("18 normalAttackMode: una mano antes que mano torpe o arrojada", () => {
  assert.equal(V.normalAttackMode(["offhand", "thrown", "thrown-offhand", "oneHanded"]), "oneHanded");
  assert.equal(V.normalAttackMode(["twoHanded"]), "twoHanded");
  assert.equal(V.normalAttackMode(["thrown", "offhand"]), null);
  assert.equal(V.normalAttackMode([]), null);
});

/* ---------- 20: nivel del lanzamiento ---------- */
await t("20 castLevel: el del espacio si es mayor (Saeta guía a nivel 3)", () => {
  assert.equal(V.castLevel({ base: 1, slot: "3" }), 3);
  assert.equal(V.castLevel({ base: 1, slot: null }), 1);
  assert.equal(V.castLevel({ base: 0, slot: 2 }), 2);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.6`);
if (fail) process.exit(1);
