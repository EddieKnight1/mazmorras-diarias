// Integración de la v0.7.0 con Foundry simulado (node tests/integration.test.mjs <ruta del módulo>).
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

await t("C1 carga: ajustes nuevos registrados y API de combate", async () => {
  assert.equal(game.settings.get(MOD, "midiMode"), "auto");
  assert.equal(game.settings.get(MOD, "economyMode"), "soft");
  assert.ok(game.modules.get(MOD).api.combat);
  assert.ok(game.modules.get(MOD).api.dungeon);
  assert.throws(() => game.settings.get(MOD, "midiIntegration"));
});

await t("C2 sin Midi: useMidi falso; informe dice no instalado", async () => {
  assert.equal(M.getCombatApi().useMidi(), false);
  const rows = game.modules.get(MOD).api.combat.midiReport();
  assert.equal(rows[0].actual, "no instalado");
});

// ---------- luces ----------
await t("L1 luz fuera de su rango de oscuridad no ilumina", async () => {
  const s = F.mkScene({ darkness: 0.2, lights: [{ x: 500, y: 500, config: { dim: 30, bright: 10, darkness: { min: 0.5, max: 1 } } }] });
  assert.equal(M.isLit(s, { x: 550, y: 550 }).lit, false);
  s.environment.darknessLevel = 0.8;
  assert.equal(M.isLit(s, { x: 550, y: 550 }).lit, true);
});
await t("L2 oscuridad mágica anula la luz global", async () => {
  const s = F.mkScene({ global: true, lights: [{ x: 500, y: 500, config: { dim: 10, negative: true } }] });
  assert.equal(M.isLit(s, { x: 520, y: 520 }).lit, false);
  assert.equal(M.isLit(s, { x: 1500, y: 1500 }).lit, true);
});
await t("L3 luz en cono", async () => {
  const s = F.mkScene({ lights: [{ x: 500, y: 500, rotation: 0, config: { dim: 30, angle: 60, darkness: { min: 0, max: 1 } } }] });
  assert.equal(M.isLit(s, { x: 500, y: 700 }).lit, true);
  assert.equal(M.isLit(s, { x: 500, y: 300 }).lit, false);
});

// ---------- puertas y acercarse ----------
const corridor = () => {
  // pasillo horizontal fila 5 con puerta cerrada en x=600 (entre columnas 5 y 6)
  const walls = [{ c: [0, 500, 2000, 500] }, { c: [0, 600, 2000, 600] }, { c: [0, 500, 0, 600] }, { c: [2000, 500, 2000, 600] }, { c: [600, 500, 600, 600], door: 1, ds: 0 }];
  return F.mkScene({ walls });
};
await t("P1 puerta en el camino: doorsOnPath la encuentra; sin puertas hay camino", async () => {
  const s = corridor();
  const g = M.gridInfo(s);
  const doors = M.closedDoors(s, null);
  assert.equal(doors.length, 1);
  const cells = [{ c: 3, r: 5 }, { c: 4, r: 5 }, { c: 5, r: 5 }, { c: 6, r: 5 }, { c: 7, r: 5 }];
  const on = M.doorsOnPath(s, g, cells, doors);
  assert.equal(on.length, 1); assert.equal(on[0].i, 3);
  assert.equal(M.moveWallsNoDoors(s, null).length, 4);
});
await t("P2 acercarse: casilla más cercana alcanzable", async () => {
  const s = corridor();
  const g = M.gridInfo(s);
  const pc = F.mkToken(s, F.mkActor({ name: "PJ", type: "character", owner: true }), { c: 12, r: 5, disposition: 1 });
  const occ = { blockPass: new Set(), blockEnd: new Set() };
  const walls = s.walls.contents; // con la puerta cerrada
  const ap = M.approachPath(s, g, { c: 2, r: 5 }, pc, occ, walls, 30);
  assert.ok(ap); assert.equal(ap.cells.at(-1).c, 5, "se queda junto a la puerta");
  const ap2 = M.approachPath(s, g, { c: 2, r: 5 }, pc, occ, M.moveWallsNoDoors(s, null), 30);
  assert.ok(ap2.cells.at(-1).c > 5);
});
await t("P3 mapa: avisos de niveles, luces apagadas y puertas", async () => {
  const s = corridor();
  s.levels = new F.Coll([{ id: "l1" }, { id: "l2" }]);
  s.lights = new F.Coll([{ id: "x", hidden: false, config: { dim: 10, darkness: { min: 0.5, max: 1 } } }]);
  const w = M.mapWarnings(s);
  assert.ok(w.some((x) => /2 niveles/.test(x)));
  assert.ok(w.some((x) => /luz\(ces\) apagadas/.test(x)));
  assert.ok(w.some((x) => /puerta/.test(x)));
});

// ---------- IA con Midi simulado ----------
function midiSetup(behaviour) {
  game.modules.set("midi-qol", { id: "midi-qol", active: true, version: "14.7.1" });
  globalThis.MidiQOL = {
    configSettings: () => ({ reactionTimeout: 1 }),
    completeActivityUse: behaviour
  };
}
function fightScene() {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20, ac: 15 });
  const npcA = F.mkActor({ name: "Sombra", hp: 16, max: 16 });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  const item = { id: "i1", name: "Draining Swipe", uuid: "Item.i1", img: "a.png", effects: new F.Coll(), flags: { babele: { originalPayload: { system: { description: { value: "Hit: necrotic damage, and the target's Strength score decreases by 1d4." } } } } },
    system: { description: { value: "" }, activities: new F.Coll() } };
  const activity = { id: "act1", uuid: "Item.i1.Activity.act1", name: "Draining Swipe", type: "attack", item, effects: [], attack: { type: { value: "melee", classification: "weapon" } },
    rollAttack: async () => [{ total: 18, isCritical: false, isFumble: false, formula: "1d20+4", d20: { total: 14 } }],
    rollDamage: async () => [{ total: 5, options: { type: "necrotic" }, formula: "2d4+1" }] };
  item.system.activities.set(activity.id, activity);
  return { s, pc, npc, activity, pcA };
}

await t("A1 con Midi: el ataque lo resuelve Midi (impacto, daño aplicado por Midi) y se aplican los drenajes del texto", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  let called = null;
  midiSetup(async (act, usage) => {
    called = usage;
    Hooks.callAll("midi-qol.preItemRoll", { activity: act });
    pcA.system.attributes.hp.value -= 6; // Midi aplica el daño
    return { id: "wf1", hitTargets: new Set([pc]), isCritical: false, attackTotal: 17, damageTotal: 6, damageList: [], damageRolls: [], saves: new Set(), failedSaves: new Set() };
  });
  F.queueRolls(2); // 1d4 de Fuerza
  const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
  assert.equal(res, "impacta");
  assert.deepEqual(called.midiOptions.targetUuids, [pc.uuid]);
  assert.equal(pcA.system.attributes.hp.value, 14);
  assert.equal(pcA.applied.length, 0, "el módulo no aplica daño (ya lo hizo Midi)");
  const eff = pcA.effects.contents.find((e) => e.flags?.[MOD]?.rider === "strength-drain");
  assert.ok(eff, "drenaje de Fuerza aplicado"); assert.equal(eff.changes[0].value, "-2");
});

await t("A2 con Midi que no aplica el daño: lo aplica el módulo", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  midiSetup(async (act) => { Hooks.callAll("midi-qol.preItemRoll", { activity: act }); return { hitTargets: new Set([pc]), isCritical: true, attackTotal: 25, damageTotal: 8, damageList: [], damageRolls: [{ total: 8, options: { type: "necrotic" } }], saves: new Set(), failedSaves: new Set() }; });
  F.queueRolls(1);
  const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
  assert.equal(res, "critico");
  assert.equal(pcA.applied.length, 1);
  assert.equal(pcA.system.attributes.hp.value, 12);
});

await t("A3 Midi no arranca: plan B (rollAttack/rollDamage del módulo)", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  midiSetup(async () => undefined);
  F.queueRolls(1);
  const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
  assert.equal(res, "impacta");
  assert.equal(pcA.system.attributes.hp.value, 15);
});

await t("A4 Debilitar (Sap) da desventaja al siguiente ataque del hostil y se gasta", async () => {
  const { s, pc, npc, activity } = fightScene();
  midiSetup(async () => undefined);
  let cfgSeen = null;
  activity.rollAttack = async (cfg) => { cfgSeen = cfg; return [{ total: 3, isCritical: false, isFumble: false, formula: "1d20" }]; };
  await npc.setFlag(MOD, "sap", { by: pc.id, round: 1 });
  const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Garra", mode: "melee" });
  assert.equal(res, "falla");
  assert.equal(cfgSeen.disadvantage, true);
  assert.equal(npc.getFlag(MOD, "sap"), undefined);
});

// ---------- vigilante ----------
await t("W1 extendAiDeadline alarga el plazo vigente", async () => {
  M.state.aiDeadline.set("c1", { key: "k", deadline: Date.now() + 1000 });
  M.extendAiDeadline("c1", 60000);
  assert.ok(M.state.aiDeadline.get("c1").deadline > Date.now() + 50000);
  M.state.aiDeadline.delete("c1");
});

// ---------- jugadores, plan B ----------
function pcFight() {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Bruja", type: "character", owner: true });
  const npcA = F.mkActor({ name: "Orco", hp: 30, max: 30, ac: 12 });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll([{ id: "cb1", tokenId: pc.id }, { id: "cb2", tokenId: npc.id }]), getFlag: (m, k) => (k === "encounter" ? true : undefined), _source: { scene: s.id } };
  game.combats.set(combat.id, combat);
  return { s, pcA, npcA, pc, npc, combat };
}
const atkMsg = (pcA, s, pc, npc, { total, crit = false, act = "Item.w.Activity.a1" }) => ({ id: F.nid("m"), speaker: { scene: s.id, token: pc.id, actor: pcA.id }, speakerActor: pcA,
  flags: { dnd5e: { roll: { type: "attack" }, activity: { uuid: act, type: "attack" }, targets: [{ uuid: npc.actor.uuid, name: npc.name, ac: 12 }] } },
  rolls: [{ total, isCritical: crit, isFumble: false, formula: "1d20+5", options: {} }] });
const dmgMsg = (pcA, s, pc, npc, { total, act, type = "utility", crit = false }) => ({ id: F.nid("m"), speaker: { scene: s.id, token: pc.id, actor: pcA.id }, speakerActor: pcA,
  flags: { dnd5e: { roll: { type: "damage" }, activity: { uuid: act, type }, targets: [{ uuid: npc.actor.uuid, name: npc.name }] } },
  rolls: [{ total, isCritical: crit, formula: "1d6", dice: [{ number: 1, faces: 6 }], options: { type: "necrotic" } }] });

await t("H1 Hex tras un crítico: se aplica y se duplican sus dados", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 25, crit: true }));
  F.queueRolls(4); // dados extra del crítico
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 3, act: "Item.hex.Activity.h1" }));
  assert.equal(npcA.system.attributes.hp.value, 30 - 3 - 4);
});
await t("H2 Hex tras un fallo: no se aplica", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 5 }));
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 3, act: "Item.hex.Activity.h1" }));
  assert.equal(npcA.system.attributes.hp.value, 30);
});
await t("H3 Hex dos veces para el mismo ataque: solo una", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 20 }));
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 3, act: "Item.hex.Activity.h1" }));
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 3, act: "Item.hex.Activity.h1" }));
  assert.equal(npcA.system.attributes.hp.value, 27);
});
await t("H4 actividad de solo daño sin ataque (Booming Blade al moverse): daño directo", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 7, act: "Item.bb.Activity.d2", type: "damage" }));
  assert.equal(npcA.system.attributes.hp.value, 23);
});
await t("H5 con Midi activo, el módulo no aplica el daño de los jugadores", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  game.modules.set("midi-qol", { id: "midi-qol", active: true, version: "14.7.1" }); globalThis.MidiQOL = { completeActivityUse: async () => undefined };
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 20, act: "Item.w.Activity.a9" }));
  await M.onPcRollMessage(dmgMsg(pcA, s, pc, npc, { total: 9, act: "Item.w.Activity.a9", type: "attack" }));
  assert.equal(npcA.system.attributes.hp.value, 30);
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
});
// v1.1.15: con el motor propio también la propia (antes la aplicaba Midi o el jugador desde la tarjeta).
await t("H6 curación: la aplica el ejecutor, a un aliado y a uno mismo", async () => {
  const { s, pcA } = pcFight();
  const ally = F.mkActor({ name: "Aliado", type: "character", owner: false, hp: 5, max: 20 });
  const self = pcA; self.system.attributes.hp.value = 5; self.system.attributes.hp.max = 20;
  const msg = { id: F.nid("m"), author: F.players[0], speaker: { scene: s.id, actor: pcA.id }, speakerActor: pcA,
    flags: { dnd5e: { roll: { type: "damage" }, activity: { uuid: "Item.pot.Activity.p", type: "heal" }, targets: [{ uuid: ally.uuid, name: ally.name }, { uuid: self.uuid, name: self.name }] } },
    rolls: [{ total: 7, options: { type: "healing" }, formula: "2d4+2" }] };
  await M.onPcRollMessage(msg);
  assert.equal(ally.system.attributes.hp.value, 12);
  assert.equal(self.system.attributes.hp.value, 12);
});

// ---------- salvación sin daño (Expulsar muertos vivientes) ----------
await t("S1 salvación sin daño: el hostil que falla recibe los efectos de la actividad", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  const eff = { id: "ef1", name: "Expulsado", transfer: false, toObject() { return { _id: "ef1", name: "Expulsado", statuses: ["frightened", "incapacitated"] }; } };
  const item = { name: "Turn Undead", uuid: "Item.tu", effects: new F.Coll([eff]) };
  const act = { id: "tu1", uuid: "Item.tu.Activity.tu1", type: "save", item, save: { ability: new Set(["wis"]), dc: { value: 13 } }, damage: { parts: [] }, effects: [{ _id: "ef1" }] };
  F.uuids.set(act.uuid, act);
  globalThis.__saveTotal = 4;
  await M.onPcSaveUsage({ id: F.nid("m"), type: "usage", speakerActor: pcA, speaker: { actor: pcA.id }, flags: { dnd5e: { messageType: "usage", activity: { uuid: act.uuid, type: "save" }, targets: [{ uuid: npcA.uuid, name: npcA.name }] } } });
  const got = npcA.effects.contents.find((e) => e.name === "Expulsado");
  assert.ok(got, "efecto aplicado");
  globalThis.__saveTotal = 20;
  const npc2A = F.mkActor({ name: "Zombi 2" }); F.mkToken(s, npc2A, { c: 7, r: 5 });
  // segundo, salva: sin efecto
});

// ---------- economía (cliente) ----------
await t("K1 economía: segundo ataque sin Ataque adicional pide confirmación y se bloquea", async () => {
  const { s, pcA, pc, combat } = pcFight();
  game.user = F.players[0];
  combat.combatant = combat.combatants.get("cb1");
  combat.combatants.get("cb1").actor = pcA;
  combat.combatants.get("cb1").name = pcA.name;
  combat.combatants.get("cb1").flags = {};
  combat.combatants.get("cb1").getFlag = function (m, k) { return this.flags?.[m]?.[k]; };
  combat.combatants.get("cb1").setFlag = async function (m, k, v) { (this.flags[m] ??= {})[k] = v; };
  const weapon = { name: "Espada", type: "weapon", system: { properties: new Set() }, flags: {}, actor: pcA };
  const act = { uuid: "Item.sw.Activity.1", type: "attack", item: weapon, actor: pcA, activation: { type: "action" }, attack: { type: { classification: "weapon", value: "melee" } }, use() {} };
  assert.notEqual(Hooks.call("dnd5e.preUseActivity", act), false, "primer ataque permitido");
  Hooks.callAll("dnd5e.postUseActivity", act);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(combat.combatants.get("cb1").flags[MOD].economy.attacks, 1);
  globalThis.__confirm = false;
  assert.equal(Hooks.call("dnd5e.preUseActivity", act), false, "segundo ataque bloqueado (pregunta)");
  game.user = F.gmUser;
});



await t("N0 turno de IA sin obstáculos (regresión): avanza y ataca como antes", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20, ac: 10 });
  const npcA = F.mkActor({ name: "Bandido" });
  const act = { id: "a1", uuid: "Item.sc3.Activity.a1", name: "Cimitarra", type: "attack", attack: { type: { value: "melee" } }, effects: [], _source: { attack: { type: { value: "melee" } } },
    getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 15, isCritical: false, isFumble: false }], rollDamage: async () => [{ total: 3, options: { type: "slashing" } }] };
  const item = { id: "sc3", name: "Cimitarra", type: "weapon", uuid: "Item.sc3", effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), range: { reach: 5 }, properties: new Set(), description: { value: "" } } };
  act.item = item; npcA.items = new F.Coll([item]);
  const pc = F.mkToken(s, pcA, { c: 8, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 4, r: 5 });
  const cbs = [{ id: "p", tokenId: pc.id, token: pc, actor: pcA, name: "Eddie", hasPlayerOwner: true }, { id: "n", tokenId: npc.id, token: npc, actor: npcA, name: "Bandido", hidden: false, defeated: false }];
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  combat.combatant = combat.combatants.get("n");
  game.combats.set(combat.id, combat);
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:n`);
  assert.equal(npc.x, 700); assert.equal(res, "impacta"); assert.equal(pcA.system.attributes.hp.value, 17);
  game.combats.delete(combat.id);
});


await t("U1 usos: detecta un rasgo con usos que ninguna actividad gasta y lo arregla", async () => {
  const updates = [];
  const feat = { id: "f1", name: "Segundo aliento", type: "feat", flags: {}, system: { uses: { max: 2, spent: 0 }, activities: new F.Coll([{ id: "x1", name: "Usar", activation: { type: "bonus" }, consumption: { targets: [] }, uses: { max: 0 } }]) },
    async update(u) { updates.push(u); } };
  const a = F.mkActor({ name: "Guerrera", type: "character", owner: true, items: [feat] });
  const rows = game.modules.get(MOD).api.combat.usesAudit("Guerrera");
  assert.equal(rows.length, 1); assert.match(rows[0].problema, /ninguna actividad gasta/);
  const fixed = await game.modules.get(MOD).api.combat.usesFix("Guerrera");
  assert.equal(fixed[0].objeto, "Segundo aliento");
  assert.equal(updates[0]["system.activities.x1.consumption.targets"][0].type, "itemUses");
});


await t("MA1 maestría Derribar (plan B): el hostil falla la salvación de Con y queda derribado; Hostigar da ventaja", async () => {
  const { s, pcA, npcA, pc, npc } = pcFight();
  pcA.system.traits.weaponProf = { mastery: { value: new Set(["maul", "shortsword"]) } };
  const maul = { id: "maul", name: "Mazo", type: "weapon", uuid: "Item.maul", flags: {}, system: { mastery: "topple", type: { baseItem: "maul" }, properties: new Set() } };
  const act = { id: "m1", uuid: "Item.maul.Activity.m1", type: "attack", item: maul, attack: { type: { value: "melee", classification: "weapon" } }, ability: "str" };
  F.uuids.set(act.uuid, act);
  globalThis.__saveTotal = 3;
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 20, act: act.uuid }));
  assert.ok(npcA.statuses.has("prone"), "derribado");
  const ss = { id: "ss", name: "Espada corta", type: "weapon", uuid: "Item.ss", flags: {}, system: { mastery: "vex", type: { baseItem: "shortsword" }, properties: new Set(["lgt"]) } };
  const act2 = { id: "v1", uuid: "Item.ss.Activity.v1", type: "attack", item: ss, attack: { type: { value: "melee", classification: "weapon" } }, ability: "dex" };
  F.uuids.set(act2.uuid, act2);
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 20, act: act2.uuid }));
  // v1.1.1: Hostigar es una marca visible en el objetivo (solo para quien la puso) y se gasta en su siguiente ataque.
  const vexMark = () => npcA.effects.contents.find((e) => e.flags?.[MOD]?.edge?.mark?.by === "source");
  assert.ok(vexMark(), "Hostigar anotado (marca en el objetivo)");
  assert.equal(M.combinedMods(s, pc, npc).advantage, true, "ventaja para quien la puso");
  await M.onPcRollMessage(atkMsg(pcA, s, pc, npc, { total: 2, act: "Item.w.Activity.a1" }));
  assert.equal(vexMark(), undefined, "Hostigar gastado en el siguiente ataque");
});

// ---------- turno completo de la IA con una puerta cerrada ----------
await t("N1 turno de IA: puerta cerrada entre el hostil y el PJ → la abre, avanza y ataca", async () => {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const walls = [{ c: [0, 500, 2000, 500] }, { c: [0, 600, 2000, 600] }, { c: [0, 500, 0, 600] }, { c: [2000, 500, 2000, 600] }, { c: [600, 500, 600, 600], door: 1, ds: 0 }];
  const s = F.mkScene({ walls, global: true });
  const pcA = F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20, ac: 10 });
  const npcA = F.mkActor({ name: "Bandido", hp: 11, max: 11, int: 10 });
  const act = { id: "a1", uuid: "Item.sc.Activity.a1", name: "Cimitarra", type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, effects: [], _source: { attack: { type: { value: "melee" } } },
    getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 15, isCritical: false, isFumble: false, formula: "1d20+3" }], rollDamage: async () => [{ total: 4, options: { type: "slashing" }, formula: "1d6+1" }] };
  const item = { id: "sc", name: "Cimitarra", type: "weapon", uuid: "Item.sc", effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), range: { reach: 5 }, properties: new Set(), description: { value: "" } } };
  act.item = item;
  npcA.items = new F.Coll([item]);
  const pc = F.mkToken(s, pcA, { c: 8, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 4, r: 5 });
  const cbs = [{ id: "cbP", tokenId: pc.id, token: pc, actor: pcA, name: pcA.name, hasPlayerOwner: true }, { id: "cbN", tokenId: npc.id, token: npc, actor: npcA, name: npcA.name, hasPlayerOwner: false, defeated: false, hidden: false }];
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  combat.combatant = combat.combatants.get("cbN");
  game.combats.set(combat.id, combat);
  const key = `${combat.id}:1:cbN`;
  const res = await M.npcTurn(combat, combat.combatant, key);
  const door = s.walls.contents.find((w) => w.door === 1);
  assert.equal(door.ds, 1, "puerta abierta");
  assert.ok(npc.x >= 700, `avanza más allá de la puerta (x=${npc.x})`);
  assert.match(String(res), /impacta|critico|falla/);
  assert.equal(pcA.system.attributes.hp.value, 16);
  game.combats.delete(combat.id);
});

await t("N2 turno de IA: casillas de ataque ocupadas por aliados → se acerca en vez de esperar", async () => {
  const s = F.mkScene({ global: true, walls: [{ c: [0, 500, 2000, 500] }, { c: [0, 600, 2000, 600] }, { c: [0, 500, 0, 600] }, { c: [2000, 500, 2000, 600] }] });
  const pcA = F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20, ac: 10 });
  const pc = F.mkToken(s, pcA, { c: 12, r: 5, disposition: 1 });
  const mates = [11, 13].map((c) => F.mkToken(s, F.mkActor({ name: `Aliado ${c}` }), { c, r: 5 }));
  const npcA = F.mkActor({ name: "Bandido" });
  const act = { id: "a1", uuid: "Item.sc2.Activity.a1", name: "Cimitarra", type: "attack", attack: { type: { value: "melee" } }, effects: [], _source: { attack: { type: { value: "melee" } } },
    getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 1, isFumble: true }], rollDamage: async () => [] };
  const item = { id: "sc2", name: "Cimitarra", type: "weapon", uuid: "Item.sc2", effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), range: { reach: 5 }, properties: new Set(), description: { value: "" } } };
  act.item = item; npcA.items = new F.Coll([item]);
  const npc = F.mkToken(s, npcA, { c: 2, r: 5 });
  const cbs = [{ id: "p", tokenId: pc.id, token: pc, actor: pcA, name: "Eddie", hasPlayerOwner: true }, { id: "n", tokenId: npc.id, token: npc, actor: npcA, name: "Bandido", hidden: false, defeated: false }];
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  combat.combatant = combat.combatants.get("n");
  game.combats.set(combat.id, combat);
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:n`);
  assert.ok(npc.x > 200, `se ha movido (x=${npc.x}, resultado ${res})`);
  assert.match(String(res), /acerca/);
  game.combats.delete(combat.id);
});


// ---------- v1.0.0 ----------
const ownCbt = (combat, pcA) => {
  const c = combat.combatants.get("cb1");
  Object.assign(c, { actor: pcA, name: pcA.name, flags: {} });
  c.getFlag = function (m, k) { return this.flags?.[m]?.[k]; };
  c.setFlag = async function (m, k, v) { (this.flags[m] ??= {})[k] = v; };
  combat.combatant = c;
  return c;
};

await t("MV1 movimiento: 35 ft con velocidad 30 → en «Bloquear» no deja; en «Avisar» deja, suma y avisa", async () => {
  const { pcA, pc, combat } = pcFight();
  const cbt = ownCbt(combat, pcA);
  game.user = F.players[0];
  await game.settings.set(MOD, "movementMode", "strict");
  assert.equal(Hooks.call("preUpdateToken", pc, { x: pc.x + 700 }, {}), false, "bloqueado");
  await game.settings.set(MOD, "movementMode", "soft");
  const before = F.chat.length;
  assert.notEqual(Hooks.call("preUpdateToken", pc, { x: pc.x + 700 }, {}), false, "en avisar deja moverse");
  Hooks.callAll("updateToken", pc, { x: pc.x + 700 }, {}, game.user.id);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(cbt.flags[MOD].economy.moveFt, 35);
  assert.ok(F.chat.slice(before).some((m) => /más de su velocidad/.test(m.content ?? "")), "nota en el chat");
  game.user = F.gmUser;
  game.combats.delete(combat.id);
});

await t("MV2 movimiento: 25 ft caben; teletransporte no cuenta; correr duplica", async () => {
  const { pcA, pc, combat } = pcFight();
  const cbt = ownCbt(combat, pcA);
  game.user = F.players[0];
  pcA.isOwner = true;
  game.user.character = pcA;
  await game.settings.set(MOD, "movementMode", "strict");
  assert.notEqual(Hooks.call("preUpdateToken", pc, { x: pc.x + 500 }, {}), false);
  Hooks.callAll("updateToken", pc, { x: pc.x + 500 }, {}, game.user.id);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(cbt.flags[MOD].economy.moveFt, 25);
  const tp = { movement: { [pc.id]: { waypoints: [{ x: pc.x + 1500, y: pc.y, action: "teleport" }] } } };
  assert.notEqual(Hooks.call("preUpdateToken", pc, { x: pc.x + 1500 }, tp), false, "teletransporte libre");
  assert.equal(Hooks.call("preUpdateToken", pc, { x: pc.x + 300 }, {}), false, "25 + 15 > 30");
  const txt = await game.modules.get(MOD).api.combat.dash("action");
  assert.match(String(txt), /corre/);
  assert.notEqual(Hooks.call("preUpdateToken", pc, { x: pc.x + 300 }, {}), false, "corriendo: 25 + 15 ≤ 60");
  await game.settings.set(MOD, "movementMode", "soft");
  delete game.user.character;
  game.user = F.gmUser;
  game.combats.delete(combat.id);
});

await t("MIG1 migración desde mazmorra-poc-vision: ajustes de mundo y flags de escenas, tokens, actores y objetos", async () => {
  game.user = F.gmUser;
  const OLD = "mazmorra-poc-vision";
  game.settings.storage = new Map([["world", new F.Coll([
    { id: "s1", key: `${OLD}.dgMaxRunning`, value: "7" },
    { id: "s2", key: `${OLD}.dgTemplateFolder`, value: JSON.stringify("Mis/Plantillas") },
    { id: "s3", key: `${OLD}.events`, value: "[]" },
    { id: "s4", key: `${OLD}.ajusteQueYaNoExiste`, value: "1" }
  ])]]);
  const sc = F.mkScene({ name: "Plantilla vieja" });
  sc.flags[OLD] = { tpl: true }; delete sc.flags[MOD];
  sc.update = async function (u) { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = this; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } };
  const a = F.mkActor({ name: "PJ viejo", type: "character" });
  const tok = F.mkToken(sc, a, { c: 1, r: 1 });
  tok.flags[OLD] = { selected: true };
  sc.updateEmbeddedDocuments = async (type, list) => { for (const u of list) { const d = sc.tokens.get(u._id); d.flags[MOD] = u[`flags.${MOD}`]; } };
  const flee = { id: "i1", name: "FLEE", flags: { [OLD]: { flee: true } } };
  a.items = new F.Coll([flee]);
  a.updateEmbeddedDocuments = async (type, list) => { for (const u of list) a.items.get(u._id).flags[MOD] = u[`flags.${MOD}`]; };
  const r = await game.modules.get(MOD).api.migrate(true);
  assert.ok(r, "informe");
  assert.equal(game.settings.get(MOD, "dgMaxRunning"), 7);
  assert.equal(game.settings.get(MOD, "dgTemplateFolder"), "Mis/Plantillas");
  assert.ok(r.skipped.includes("events"), "el registro no se copia");
  assert.deepEqual(sc.flags[MOD], { tpl: true });
  assert.deepEqual(tok.flags[MOD], { selected: true });
  assert.deepEqual(flee.flags[MOD], { flee: true });
  assert.ok(game.settings.get(MOD, "migratedFrom")[OLD], "marcada como hecha");
  assert.equal(await game.modules.get(MOD).api.migrate(false), null, "no se repite");
  delete game.settings.storage;
  game.scenes.delete(sc.id);
});

await t("DF1 IA: hostil marcado como derrotado pero vivo → se desmarca y juega", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20, ac: 10 });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npcA = F.mkActor({ name: "Cultista C" });
  const npc = F.mkToken(s, npcA, { c: 1, r: 5 });
  const cn = { id: "n", tokenId: npc.id, token: npc, actor: npcA, name: "Cultista C", hidden: false, defeated: true, async update(u) { Object.assign(this, u); } };
  const cbs = [{ id: "p", tokenId: pc.id, token: pc, actor: pcA, name: "Eddie", hasPlayerOwner: true }, cn];
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  combat.combatant = cn;
  game.combats.set(combat.id, combat);
  const res = await M.npcTurn(combat, cn, `${combat.id}:1:n`);
  assert.equal(cn.defeated, false, "desmarcado");
  assert.notEqual(res, "muerto");
  game.combats.delete(combat.id);
});

// ---------- v1.0.1 ----------
function meleeNpc(name, { walk = 30, fly = 0, hover = false } = {}) {
  const npcA = F.mkActor({ name });
  npcA.system.attributes.movement = { walk, fly, hover };
  const act = { id: "a1", uuid: `Item.${name}.Activity.a1`, name: "Aguijón", type: "attack", attack: { type: { value: "melee" } }, effects: [], _source: { attack: { type: { value: "melee" } } },
    getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 15, isCritical: false, isFumble: false }], rollDamage: async () => [{ total: 3, options: { type: "piercing" } }] };
  const item = { id: `it${name}`, name: "Aguijón", type: "weapon", uuid: `Item.${name}`, effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), range: { reach: 5 }, properties: new Set(), description: { value: "" } } };
  act.item = item; npcA.items = new F.Coll([item]);
  return npcA;
}
function combatOf(s, pc, npc) {
  const cbs = [{ id: "p", tokenId: pc.id, token: pc, actor: pc.actor, name: pc.name, hasPlayerOwner: true }, { id: "n", tokenId: npc.id, token: npc, actor: npc.actor, name: npc.name, hidden: false, defeated: false }];
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  combat.combatant = combat.combatants.get("n");
  game.combats.set(combat.id, combat);
  return combat;
}

await t("V101-1 IA: la Avispa gigante (andar 10, volar 50) vuela 50 ft y llega", async () => {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 42, max: 42, ac: 10 });
  const pc = F.mkToken(s, pcA, { c: 12, r: 5, disposition: 1 });
  const npc = F.mkToken(s, meleeNpc("Avispa", { walk: 10, fly: 50 }), { c: 2, r: 5 });
  let action = null;
  const move0 = npc.move.bind(npc);
  npc.move = async (wps, o) => { action = wps.at(-1).action; return move0(wps, o); };
  const combat = combatOf(s, pc, npc);
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:n`);
  assert.equal(action, "fly");
  assert.equal(npc.x, 1100, "a 5 ft del PJ (10 casillas en un turno)");
  assert.equal(res, "impacta");
  game.combats.delete(combat.id);
});

await t("V101-2 IA en escena sin cuadrícula: ataca con la cuadrícula virtual (antes se saltaba el turno)", async () => {
  const s = F.mkScene({ global: true });
  s.grid.type = 0; // sin cuadrícula
  const pcA = F.mkActor({ name: "Nacht", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const pc = F.mkToken(s, pcA, { c: 6, r: 5, disposition: 1 });
  pc.x = 612; pc.y = 497; pc._source = { x: 612, y: 497 }; // no cae en casilla
  const npc = F.mkToken(s, meleeNpc("Knight"), { c: 5, r: 5 });
  const combat = combatOf(s, pc, npc);
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:n`);
  assert.equal(res, "impacta");
  assert.equal(pcA.system.attributes.hp.value, 27);
  const w = M.mapWarnings(s);
  assert.ok(w.some((x) => /cuadrícula no cuadrada/.test(x)), "aviso al validar");
  game.combats.delete(combat.id);
});

await t("V101-3 Midi con la pestaña del ejecutor oculta: plan B, sin llamar a Midi", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  let midiCalled = false;
  midiSetup(async () => { midiCalled = true; return undefined; });
  globalThis.document.visibilityState = "hidden";
  try {
    F.queueRolls(1);
    const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
    assert.equal(midiCalled, false);
    assert.equal(res, "impacta");
    assert.equal(pcA.system.attributes.hp.value, 15);
  } finally { globalThis.document.visibilityState = "visible"; }
});

await t("V101-4 Midi no termina (timeout sin tirada): «sin resolver», no «falla», y aviso en el chat", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  midiSetup(async () => undefined);
  const api = M.getCombatApi();
  const orig = api.npcAttack;
  api.npcAttack = async () => ({ hit: false, crit: false, fumble: false, total: null, raw: 0, applied: false, before: 20, after: 20, timeout: true, abortedWorkflow: false });
  try {
    const before = F.chat.length;
    const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
    assert.equal(res, "sin-resolver");
    assert.ok(F.chat.slice(before).some((m) => /no se ha podido resolver/.test(m.content ?? "")));
    assert.equal(pcA.system.attributes.hp.value, 20);
  } finally { api.npcAttack = orig; }
});

await t("V101-5 Midi no termina y la pestaña está oculta con el uso abortado: plan B", async () => {
  const { s, pc, npc, activity, pcA } = fightScene();
  midiSetup(async () => undefined);
  const api = M.getCombatApi();
  const orig = api.npcAttack;
  api.npcAttack = async () => { globalThis.document.visibilityState = "hidden"; return { hit: false, total: null, raw: 0, timeout: true, abortedWorkflow: true }; };
  try {
    F.setSetting("midiHiddenTab", "midi"); // para que llegue a Midi con la pestaña visible al empezar
    const resMidi = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
    assert.equal(resMidi, "sin-resolver", "con el ajuste «Midi igualmente» no hay plan B");
    globalThis.document.visibilityState = "visible";
    F.setSetting("midiHiddenTab", "planB");
    F.queueRolls(1);
    const res = await M.doAttack(s, npc, pc, { activity, label: "x", name: "Draining Swipe", mode: "melee" });
    assert.equal(res, "impacta");
    assert.equal(pcA.system.attributes.hp.value, 15);
  } finally { api.npcAttack = orig; globalThis.document.visibilityState = "visible"; F.setSetting("midiHiddenTab", "planB"); }
});

await t("V101-6 PJ saliendo (flag leaving): no se ve ni se vuelve a añadir al combate", async () => {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const s = F.mkScene({ global: true });
  const a = F.mkToken(s, F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 20, max: 20 }), { c: 5, r: 5, disposition: 1 });
  const k = F.mkToken(s, F.mkActor({ name: "Kuromori", type: "character", owner: true, hp: 0, max: 12 }), { c: 5, r: 6, disposition: 1 });
  F.mkToken(s, F.mkActor({ name: "Jefe B" }), { c: 7, r: 5 });
  await k.setFlag(MOD, "leaving", true);
  const { pcs } = M.computeSightings(s);
  assert.deepEqual(pcs.map((t) => t.name), ["Xandor"]);
  assert.ok(a);
});

await t("V101-7 fin del combate: un hostil del combate con otra disposición impide la victoria", async () => {
  const s = F.mkScene({ global: true });
  const pc = F.mkToken(s, F.mkActor({ name: "Eddie", type: "character", owner: true, hp: 20, max: 20 }), { c: 5, r: 5, disposition: 1 });
  const pirate = F.mkToken(s, F.mkActor({ name: "Pirata", hp: 0, max: 10 }), { c: 6, r: 5 });
  const ghost = F.mkToken(s, F.mkActor({ name: "Fantasma", hp: 20, max: 20 }), { c: 9, r: 5, disposition: 0 });
  const cbs = [pc, pirate, ghost].map((t, i) => ({ id: `c${i}`, tokenId: t.id, token: t, actor: t.actor, name: t.name, hasPlayerOwner: i === 0 }));
  let deleted = false;
  const combat = { id: F.nid("c"), started: true, round: 3, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async delete() { deleted = true; game.combats.delete(this.id); } };
  game.combats.set(combat.id, combat);
  const sides = M.combatSides(combat);
  assert.deepEqual(sides.hostiles.map((t) => t.name).sort(), ["Fantasma", "Pirata"]);
  assert.equal(deleted, false);
  game.combats.delete(combat.id);
});

await t("V101-9 detección: hostil iluminado a 200 ft no empieza el encuentro (límite 120 ft)", async () => {
  const s = F.mkScene({ global: true });
  F.mkToken(s, F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 20, max: 20 }), { c: 2, r: 5, disposition: 1 });
  F.mkToken(s, F.mkActor({ name: "Manto" }), { c: 42, r: 5 });
  const n0 = game.combats.size;
  await M.evaluate(s, { kind: "prueba", at: Date.now() });
  assert.equal(game.combats.size, n0, "sin combate");
  assert.ok(M.allEvents().some((e) => e.type === "sighting-too-far" && e.scene === s.name));
  game.scenes.delete(s.id);
});

await t("V101-8 registro por lotes: addEvent no escribe al momento; flushLog lo guarda todo", async () => {
  F.setSetting("events", []);
  await M.addEvent({ type: "prueba-1" });
  await M.addEvent({ type: "prueba-2" });
  assert.equal(game.settings.get(MOD, "events").length, 0, "aún en memoria");
  assert.equal(M.allEvents().filter((e) => /^prueba-/.test(e.type)).length, 2, "el informe ve los pendientes");
  await game.modules.get(MOD).api.flushLog();
  assert.deepEqual(game.settings.get(MOD, "events").map((e) => e.type).filter((x) => /^prueba-/.test(x)), ["prueba-1", "prueba-2"]);
});

// ---------- v1.0.2 ----------
function daggerScene({ gapCells = 0 } = {}) {
  const f = fightScene();
  const { activity, npc } = f;
  activity.name = "Daga";
  activity.item.name = "Daga";
  activity.item.type = "weapon";
  activity.item.system.properties = new Set(["thr", "fin", "lgt"]);
  activity.item.system.range = { value: 20, long: 60, reach: 5 };
  if (gapCells) { npc.x += gapCells * 100; npc._source = { x: npc.x, y: npc.y }; }
  return f;
}
const okWf = (pc, act) => ({ id: "wf", hitTargets: new Set(), isCritical: false, attackTotal: 9, damageTotal: 0, damageList: [], damageRolls: [], saves: new Set(), failedSaves: new Set(), activity: act });

await t("V102-1 Midi: la IA indica el modo de ataque (Daga pegada → oneHanded; a 15 ft → thrown)", async () => {
  const { s, pc, npc, activity } = daggerScene();
  let usage = null;
  midiSetup(async (act, u) => { usage = u; Hooks.callAll("midi-qol.preItemRoll", { activity: act }); return okWf(pc, act); });
  await M.doAttack(s, npc, pc, { activity, label: "Daga", name: "Daga", mode: "melee" });
  assert.equal(usage.midiOptions.workflowOptions.attackMode, "oneHanded");
  assert.equal(usage.attackMode, "oneHanded");
  const far = daggerScene({ gapCells: 2 });
  await M.doAttack(far.s, far.npc, far.pc, { activity: far.activity, label: "Daga", name: "Daga", mode: "ranged" });
  assert.equal(usage.midiOptions.workflowOptions.attackMode, "thrown");
  const ev = M.allEvents().filter((e) => e.type === "ai-attack" && e.attackMode).at(-1);
  assert.equal(ev.attackMode, "thrown");
});

await t("V102-2 durante un ataque de la IA: preRollAttack fija el modo y quita el diálogo", async () => {
  const { s, pc, npc, activity } = daggerScene();
  let seen = null;
  midiSetup(async (act) => {
    Hooks.callAll("midi-qol.preItemRoll", { activity: act });
    const config = { subject: act }, dialog = { configure: true };
    Hooks.callAll("dnd5e.preRollAttack", config, dialog);
    seen = { mode: config.attackMode, configure: dialog.configure };
    return okWf(pc, act);
  });
  await M.doAttack(s, npc, pc, { activity, label: "Daga", name: "Daga", mode: "melee" });
  assert.deepEqual(seen, { mode: "oneHanded", configure: false });
  // Fuera de un ataque de la IA (p. ej. el GM a mano), no se toca.
  const config = { subject: activity }, dialog = { configure: true };
  Hooks.callAll("dnd5e.preRollAttack", config, dialog);
  assert.equal(dialog.configure, true);
});

await t("V102-3 si aun así se abre el diálogo de tirada de la IA, se pulsa el botón propuesto (ai-roll-dialog)", async () => {
  const { s, pc, npc, activity } = daggerScene();
  const clicked = [];
  const btn = (action, def) => ({ dataset: { action }, hasAttribute: (k) => k === "autofocus" && def, click: () => clicked.push(action) });
  midiSetup(async (act) => {
    Hooks.callAll("midi-qol.preItemRoll", { activity: act });
    const app = { config: { subject: act }, constructor: { name: "AttackRollConfigurationDialog" } };
    const element = { querySelectorAll: () => [btn("advantage"), btn("normal", true), btn("disadvantage")] };
    Hooks.callAll("renderRollConfigurationDialog", app, element);
    await new Promise((r) => setTimeout(r, 80));
    return okWf(pc, act);
  });
  await M.doAttack(s, npc, pc, { activity, label: "Daga", name: "Daga", mode: "melee" });
  assert.deepEqual(clicked, ["normal"]);
  const ev = M.allEvents().filter((e) => e.type === "ai-roll-dialog").at(-1);
  assert.equal(ev.clicked, "normal");
  assert.equal(ev.dialog, "AttackRollConfigurationDialog");
});

await t("V102-4 al agotarse el plazo se cierra el diálogo que quedó abierto; un workflow tardío se anota", async () => {
  const MQ = await import(`${root}/scripts/combat/midi.mjs`);
  const act = { uuid: "Item.x.Activity.late" };
  const events = [];
  const e = MQ.beginAiRoll(act, { npc: "Pirata A", target: "Aren", addEvent: (x) => events.push(x) });
  let closed = 0;
  e.dialogs.add({ rendered: true, close: async () => { closed++; } });
  assert.equal(await MQ.endAiRoll(act, { closeDialogs: true, lost: true }), 1);
  assert.equal(closed, 1);
  assert.equal(MQ.aiRollOf(act), null);
  Hooks.callAll("midi-qol.RollComplete", { activity: act, hitTargets: new Set([1]), damageTotal: 4 });
  assert.equal(events.at(-1)?.type, "ai-late-workflow");
  assert.equal(events.at(-1)?.damage, 4);
});

await t("V102-5 plan B con Midi activo (pestaña oculta): también indica el modo de ataque", async () => {
  const { s, pc, npc, activity } = daggerScene();
  midiSetup(async () => undefined);
  let cfgSeen = null;
  activity.rollAttack = async (cfg) => { cfgSeen = cfg; return [{ total: 3, isCritical: false, isFumble: false, formula: "1d20", d20: { total: 1 } }]; };
  globalThis.document.visibilityState = "hidden";
  try {
    const res = await M.doAttack(s, npc, pc, { activity, label: "Daga", name: "Daga", mode: "melee" });
    assert.equal(res, "falla");
    assert.equal(cfgSeen.attackMode, "oneHanded");
    assert.equal(cfgSeen.midiOptions.workflowOptions.attackMode, "oneHanded");
  } finally { globalThis.document.visibilityState = "visible"; }
});

await t("V102-6 combate cerrándose: no empieza ningún turno de la IA", async () => {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const s = F.mkScene({ global: true });
  const pc = F.mkToken(s, F.mkActor({ name: "Aren", type: "character", owner: true, hp: 20, max: 20 }), { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, meleeNpc("Pirata"), { c: 6, r: 5 });
  const combat = combatOf(s, pc, npc);
  M.state.closingCombats.add(combat.id);
  const before = M.allEvents().filter((e) => e.type === "ai-turn-start").length;
  await M.driveTurn(combat, "prueba");
  assert.equal(M.allEvents().filter((e) => e.type === "ai-turn-start").length, before);
  M.state.closingCombats.delete(combat.id);
  game.combats.delete(combat.id);
});

await t("V102-7 empate PJ–NPC: se desempata antes de empezar (empieza el PJ)", async () => {
  const s = F.mkScene({ global: true });
  const pcT = F.mkToken(s, F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 30, max: 30 }), { c: 5, r: 5, disposition: 1 });
  const lionT = F.mkToken(s, F.mkActor({ name: "León B" }), { c: 7, r: 5 });
  const cbs = [{ id: "l", tokenId: lionT.id, token: lionT, actor: lionT.actor, actorId: lionT.actor.id, name: "León B", initiative: 5 },
    { id: "x", tokenId: pcT.id, token: pcT, actor: pcT.actor, actorId: pcT.actor.id, name: "Xandor", initiative: 5, hasPlayerOwner: true }];
  const combat = { id: F.nid("c"), started: false, round: 0, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; },
    get turns() { return [...this.combatants.contents ?? this.combatants.values()].sort((a, b) => b.initiative - a.initiative); },
    async updateEmbeddedDocuments(type, ups) { for (const u of ups) Object.assign(this.combatants.get(u._id), u); },
    async startCombat() { this.started = true; this.round = 1; this.combatant = this.turns[0]; } };
  game.combats.set(combat.id, combat);
  await M.checkStart(combat, "prueba");
  assert.equal(combat.combatant?.name, "Xandor");
  assert.equal(combat.combatants.get("l").initiative, 4.995);
  const ev = M.allEvents().filter((e) => e.type === "combat-start" && e.combat === combat.id).at(-1);
  assert.ok(ev.pcsHp?.[0]?.startsWith("Xandor 30/30"), JSON.stringify(ev.pcsHp));
  game.combats.delete(combat.id);
});

await t("V102-8 PG de un PJ en la mazmorra: evento pc-hp con antes, después y quién", async () => {
  const actor = F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 42, max: 42 });
  const ext = M.core.ext ?? {};
  const orig = ext.instanceSceneOf;
  ext.instanceSceneOf = () => ({ tokens: [] });
  try {
    M.pcHpChanged(actor, {}, "gm1"); // primera vez: solo guarda
    actor.system.attributes.hp.value = 19;
    M.pcHpChanged(actor, { dnd5e: {} }, "gm1");
    const ev = M.allEvents().filter((e) => e.type === "pc-hp").at(-1);
    assert.equal(ev.before, "42");
    assert.equal(ev.after, "19");
    assert.equal(ev.delta, -23);
    assert.deepEqual(ev.hints, ["dnd5e"]);
  } finally { ext.instanceSceneOf = orig; }
});

await t("V102-9 informe: versiones del módulo y de Midi", async () => {
  midiSetup(async () => undefined);
  const v = M.moduleVersions();
  // La versión sale de VERSION en scripts/main.mjs (la misma que comprueba tools/stamp-manifest.mjs).
  const mainSrc = (await import("node:fs")).readFileSync(new URL("../scripts/main.mjs", import.meta.url), "utf8");
  assert.equal(v[MOD], mainSrc.match(/const VERSION = "([^"]+)"/)[1]);
  assert.equal(v["midi-qol"], "14.7.1");
  assert.equal(M.report().modulos["midi-qol"], "14.7.1");
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
});

console.log(`\n${n - fail}/${n} pruebas de integración`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
