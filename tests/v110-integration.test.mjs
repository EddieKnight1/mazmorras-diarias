// Integración de la v1.1.0 con Foundry simulado (node tests/v110-integration.test.mjs <ruta del módulo>).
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
F.setSetting("pcSavesInBrowser", false); // en estas pruebas tira el ejecutor (la pregunta se prueba aparte)
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 4).join("\n     ")}`); } };

/* ---------- utilidades ---------- */
const mkCombat = (s, toks) => {
  const cbs = toks.map((tk, i) => ({ id: `cb${i}`, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name, hasPlayerOwner: tk.actor.type === "character", hidden: false, defeated: false,
    async delete() { combat.combatants.delete(this.id); }, getFlag() { return null; }, async setFlag() {} }));
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async nextTurn() { this.turnPassed = (this.turnPassed ?? 0) + 1; }, async delete() { game.combats.delete(this.id); } };
  game.combats.set(combat.id, combat);
  return combat;
};
const meleeWeapon = (name = "Garra", dmg = 3) => {
  const act = { id: F.nid("ac"), name, type: "attack", attack: { type: { value: "melee" } }, effects: [], _source: { attack: { type: { value: "melee" } } }, activation: { type: "action" },
    getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 15, isCritical: false, isFumble: false, formula: "1d20+4" }], rollDamage: async () => [{ total: dmg, options: { type: "slashing" } }] };
  const item = { id: F.nid("it"), name, type: "weapon", uuid: `Item.${name}`, effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([act]), range: { reach: 5 }, properties: new Set(), description: { value: "" } } };
  act.item = item;
  return item;
};
const spell = ({ name, level = 1, kind = "save", area = null, rangeFt = 60, avg = 10, dmg = 12, conc = false, heal = 0, effects = [] }) => {
  const act = { id: F.nid("sp"), name, type: kind, activation: { type: "action" }, uses: { max: 0 }, effects, consumption: { spellSlot: true },
    save: { ability: new Set(["dex"]), dc: { value: 13 } }, damage: { parts: kind === "heal" ? [] : [{ number: 1, denomination: 6 }], onSave: "half" },
    target: { template: area ?? {} }, range: { value: rangeFt, units: rangeFt ? "ft" : "self" }, duration: { concentration: conc },
    getDamageConfig: () => ({ rolls: [{ parts: [String(avg * 2 - 1)] }] }),
    rollDamage: async () => [{ total: heal || dmg, options: { type: heal ? "healing" : "fire" } }] };
  const item = { id: F.nid("it"), name, type: "spell", uuid: `Item.${name}`, effects: new F.Coll(), flags: {}, system: { level, preparation: { mode: "prepared" }, activities: new F.Coll([act]), range: { value: rangeFt, units: "ft" }, description: { value: "" } },
    async update() {} };
  act.item = item;
  return item;
};
globalThis.Roll = class Roll {
  constructor(f) { this.formula = f; }
  evaluateSync({ minimize, maximize } = {}) { const v = Number(this.formula) || 0; this.total = v; return this; }
  async evaluate() { this.total = 3; return this; }
};

/* ---------- Fase 1 ---------- */

await t("F1 efecto secundario tardío: si el combate ya no existe, no se aplica nada (ai-late-rider)", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 30, max: 30 });
  const npcA = F.mkActor({ name: "Death Dog" });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  const combat = mkCombat(s, [pc, npc]);
  let release;
  const slow = new Promise((r) => { release = r; });
  const saveAct = { id: "sv", type: "save", name: "Midi Save", save: { ability: new Set(["con"]), dc: { value: 12 } }, damage: { parts: [] }, effects: [] };
  const eff = { id: "ef", name: "Poisoned", transfer: false, toObject: () => ({ name: "Poisoned", statuses: ["poisoned"] }) };
  const bite = { id: "bt", type: "attack", name: "Bite", effects: [] };
  const item = { id: "dd", name: "Bite", uuid: "Item.dd", effects: new F.Coll([eff]), flags: {}, system: { activities: new F.Coll([bite, saveAct]), description: { value: "" } } };
  bite.item = item; saveAct.item = item;
  saveAct.effects = [{ _id: "ef", effect: eff }];
  pcA.rollSavingThrow = async () => { game.combats.delete(combat.id); await slow; return [{ total: 5 }]; }; // se cuelga (pestaña oculta) y el combate termina
  const p = M.getCombatApi().npcRiders({ scene: s, token: npc, targetToken: pc, activity: bite, damageTaken: 6, midi: null,
    guard: { ok: () => game.combats.has(combat.id), late: async (what) => M.addEvent({ type: "ai-late-rider", what }) } });
  await new Promise((r) => setTimeout(r, 5));
  release();
  await p;
  assert.equal(pcA.effects.size, 0, "no se aplicó Envenenado");
  assert.ok(M.allEvents().some((e) => e.type === "ai-late-rider"));
});

await t("F2 salvación del PJ en su navegador: se le pregunta y se usa su tirada", async () => {
  F.setSetting("pcSavesInBrowser", true);
  const pcA = F.mkActor({ name: "Aren", type: "character", owner: true });
  const s = F.mkScene({ global: true });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  F.sockets.length = 0;
  const api = M.getCombatApi();
  const p = api.rollPcSave(pcA, pc, { ability: "dex", dc: 13, what: "Bola de fuego", source: { name: "Mago" } });
  await new Promise((r) => setTimeout(r, 10));
  const ask = F.sockets.find((m) => m.type === "dg.ask")?.ask;
  assert.ok(ask, "pregunta enviada al jugador");
  assert.equal(F.sockets.find((m) => m.type === "dg.ask").userIds[0], "u1");
  await api.handleRequest("u1", { op: "answer", id: ask.id, button: "roll", payload: { total: 17 } });
  const r = await p;
  assert.deepEqual([r.total, r.by], [17, "jugador"]);
  F.setSetting("pcSavesInBrowser", false);
});

await t("F3 el combate que termina durante un turno de la IA queda marcado (sin 'reading _id' al pasar el turno)", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Xandor", type: "character", owner: true, hp: 0, max: 30 });
  const npcA = F.mkActor({ name: "Armadura" });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  const combat = mkCombat(s, [pc, npc]);
  const r = await M.checkCombatEnd(combat, "prueba");
  assert.equal(r, "derrota");
  assert.ok(M.state.closingCombats.has(combat.id));
});

await t("F4 plazo del turno de un PJ: aviso y fin del turno (comprobado por evento)", async () => {
  F.setSetting("pcTurnSec", 180); F.setSetting("pcTurnWarnSec", 120);
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Pulga", type: "character", owner: true });
  const npcA = F.mkActor({ name: "Oso" });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 9, r: 5 });
  const combat = mkCombat(s, [pc, npc]);
  combat.combatant = combat.combatants.get("cb0");
  M.state.executor = true;
  M.armPcTurn(combat, combat.combatant);
  const p = M.state.pcTurn.get(combat.id);
  p.warnAt = Date.now() - 1; p.start = Date.now() - 130000;
  M.checkPcTurns("evento");
  assert.ok(M.allEvents().some((e) => e.type === "pc-turn-warning" && e.pc === "Pulga"));
  p.deadline = Date.now() - 1;
  M.checkPcTurns("evento");
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(M.allEvents().some((e) => e.type === "pc-turn-timeout" && e.pc === "Pulga"));
  assert.equal(combat.turnPassed, 1);
  game.combats.delete(combat.id);
});

await t("F5 aviso al entrar con velocidad 0 por un efecto de la ficha", async () => {
  const pcA = F.mkActor({ name: "Pulga", type: "character", owner: true });
  pcA.system.attributes.movement = { walk: 0 };
  pcA._source = { system: { attributes: { movement: { walk: 30 } } } };
  pcA.effects.set("e1", { id: "e1", name: "Envenenado (DDB)", changes: [{ key: "system.attributes.movement.walk", mode: 5, value: "0" }] });
  const txt = M.arrivalWarning(pcA);
  assert.match(txt, /velocidad 0 ft/);
  assert.match(txt, /Envenenado \(DDB\)/);
});

/* ---------- Bloque A ---------- */

await t("A1 área: bola de fuego sobre dos PJ juntos (nivel 3, gasta el espacio), sin pillar al aliado", async () => {
  const s = F.mkScene({ global: true });
  const p1A = F.mkActor({ name: "Aren", type: "character", owner: true, hp: 30, max: 30 });
  const p2A = F.mkActor({ name: "Laker", type: "character", owner: true, hp: 30, max: 30 });
  const mageA = F.mkActor({ name: "Mago", int: 16, items: [spell({ name: "Bola de fuego", level: 3, area: { type: "sphere", size: 20, units: "ft" }, rangeFt: 150, dmg: 20 })] });
  mageA.system.spells = { spell3: { value: 2, max: 2 } };
  const allyA = F.mkActor({ name: "Matón", items: [meleeWeapon()] });
  const p1 = F.mkToken(s, p1A, { c: 10, r: 5, disposition: 1 });
  const p2 = F.mkToken(s, p2A, { c: 11, r: 6, disposition: 1 });
  const mage = F.mkToken(s, mageA, { c: 2, r: 5 });
  const ally = F.mkToken(s, allyA, { c: 4, r: 12 });
  const combat = mkCombat(s, [p1, p2, mage, ally]);
  combat.combatant = combat.combatants.get("cb2");
  globalThis.__saveTotal = 5;
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb2`);
  assert.equal(res, "area");
  assert.equal(p1A.system.attributes.hp.value, 10); assert.equal(p2A.system.attributes.hp.value, 10);
  assert.equal(allyA.system.attributes.hp.value, 10, "el aliado no recibe daño");
  assert.equal(mageA.system.spells.spell3.value, 1, "gasta un espacio de nivel 3");
  const ev = M.allEvents().filter((e) => e.type === "ai-cast").at(-1);
  assert.equal(ev.targets.length, 2);
  game.combats.delete(combat.id);
});

await t("A2 área: con un solo PJ al alcance no gasta la bola de fuego (ataca con su arma)", async () => {
  const s = F.mkScene({ global: true });
  const p1A = F.mkActor({ name: "Aren", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const mageA = F.mkActor({ name: "Mago", int: 16, items: [spell({ name: "Bola de fuego", level: 3, area: { type: "sphere", size: 20, units: "ft" }, rangeFt: 150 }), meleeWeapon("Daga", 2)] });
  mageA.system.spells = { spell3: { value: 2, max: 2 } };
  const p1 = F.mkToken(s, p1A, { c: 6, r: 5, disposition: 1 });
  const mage = F.mkToken(s, mageA, { c: 5, r: 5 });
  const combat = mkCombat(s, [p1, mage]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  assert.notEqual(res, "area");
  assert.equal(mageA.system.spells.spell3.value, 2);
  game.combats.delete(combat.id);
});

await t("A3 curación: el sacerdote con 40 % de PG se cura con su conjuro", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Darian", type: "character", owner: true });
  const prA = F.mkActor({ name: "Acólito", hp: 4, max: 10, items: [spell({ name: "Curar heridas", level: 1, kind: "heal", rangeFt: 5, heal: 5 }), meleeWeapon("Maza")] });
  prA.system.spells = { spell1: { value: 1, max: 1 } };
  const pc = F.mkToken(s, pcA, { c: 6, r: 5, disposition: 1 });
  const pr = F.mkToken(s, prA, { c: 5, r: 5 });
  const combat = mkCombat(s, [pc, pr]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  assert.equal(res, "cura");
  assert.equal(prA.system.attributes.hp.value, 9);
  assert.equal(prA.system.spells.spell1.value, 0);
  game.combats.delete(combat.id);
});

await t("A4 huida: con 20 % de PG se aleja; si un muro lo tapa de los PJ, sale del combate sin XP", async () => {
  // Muro vertical en x=800 con hueco abajo: el hostil puede rodearlo y esconderse detrás.
  const s = F.mkScene({ global: true, walls: [{ c: [800, 0, 800, 900] }] });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true });
  const gobA = F.mkActor({ name: "Goblin", hp: 2, max: 10, int: 10, items: [meleeWeapon()] });
  gobA.system.attributes.movement.walk = 40;
  const pc = F.mkToken(s, pcA, { c: 3, r: 5, disposition: 1 });
  const gob = F.mkToken(s, gobA, { c: 7, r: 8 });
  const combat = mkCombat(s, [pc, gob]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  const ev = M.allEvents().filter((e) => e.type === "ai-flee").at(-1);
  assert.equal(res, "huye");
  assert.ok(ev.minPcFt > 20, `se aleja (${ev.minPcFt} ft)`);
  assert.ok(gob.getFlag(MOD, "fled"), "huido");
  assert.ok(!combat.combatants.has("cb1"), "fuera del combate");
  assert.equal(M.combatSides(combat)?.hostiles.length ?? 0, 0, "no cuenta como hostil vivo");
  // vuelve si le atacan
  await M.npcHpLoss(gobA); // primera lectura
  gobA.system.attributes.hp.value = 1;
  await M.npcHpLoss(gobA);
  assert.equal(gob.getFlag(MOD, "fled"), undefined, "vuelve al ser atacado");
  game.combats.delete(combat.id);
});

await t("A5 huida: los muertos vivientes, los constructos y los jefes no huyen", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true, ac: 10 });
  const zA = F.mkActor({ name: "Zombi", hp: 1, max: 20, int: 3, ctype: "undead", items: [meleeWeapon()] });
  const pc = F.mkToken(s, pcA, { c: 6, r: 5, disposition: 1 });
  const z = F.mkToken(s, zA, { c: 5, r: 5 });
  const combat = mkCombat(s, [pc, z]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  assert.equal(res, "impacta");
  game.combats.delete(combat.id);
});

await t("A6 objetivo: un hostil listo (Int 14) remata al PJ herido aunque otro esté más cerca; una bestia va al más cercano", async () => {
  const mk = (int) => {
    const s = F.mkScene({ global: true });
    const nearA = F.mkActor({ name: "Cerca", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
    const hurtA = F.mkActor({ name: "Herido", type: "character", owner: true, hp: 2, max: 30, ac: 10 });
    const npcA = F.mkActor({ name: "Bandido", int, items: [meleeWeapon("Espada", 8)] });
    npcA.system.attributes.movement.walk = 30;
    const near = F.mkToken(s, nearA, { c: 6, r: 5, disposition: 1 });
    const hurt = F.mkToken(s, hurtA, { c: 8, r: 5, disposition: 1 });
    const npc = F.mkToken(s, npcA, { c: 4, r: 5 });
    const combat = mkCombat(s, [near, hurt, npc]);
    combat.combatant = combat.combatants.get("cb2");
    return { combat, nearA, hurtA };
  };
  const a = mk(14);
  await M.npcTurn(a.combat, a.combat.combatant, `${a.combat.id}:1:cb2`);
  assert.equal(a.hurtA.system.attributes.hp.value, 0, "remata al herido");
  game.combats.delete(a.combat.id);
  const b = mk(2);
  await M.npcTurn(b.combat, b.combat.combatant, `${b.combat.id}:1:cb2`);
  assert.equal(b.nearA.system.attributes.hp.value, 22, "la bestia ataca al más cercano");
  game.combats.delete(b.combat.id);
});

await t("A7 a distancia: el arquero dispara sin acercarse a pegarse al PJ", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const bowAct = { id: "bw", name: "Arco", type: "attack", attack: { type: { value: "ranged" } }, _source: { attack: { type: { value: "ranged" } } }, effects: [], activation: { type: "action" },
    range: {}, getDamageConfig: () => ({ rolls: [] }), rollAttack: async () => [{ total: 15 }], rollDamage: async () => [{ total: 4, options: { type: "piercing" } }] };
  const bow = { id: "bow", name: "Arco", type: "weapon", uuid: "Item.bow", effects: new F.Coll(), flags: {}, system: { activities: new F.Coll([bowAct]), range: { value: 80, long: 320 }, properties: new Set(), description: { value: "" } } };
  bowAct.item = bow;
  const arA = F.mkActor({ name: "Arquero", items: [bow] });
  const pc = F.mkToken(s, pcA, { c: 4, r: 5, disposition: 1 });
  const ar = F.mkToken(s, arA, { c: 30, r: 5 });
  const combat = mkCombat(s, [pc, ar]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  assert.equal(res, "impacta");
  assert.ok(Math.abs(ar.x / 100 - 4) > 1, `no se pega al PJ (columna ${ar.x / 100})`);
  const tg = M.allEvents().filter((e) => e.type === "ai-target").at(-1);
  assert.equal(tg.role, "distancia");
  game.combats.delete(combat.id);
});

await t("A8 concentración del hostil: al recibir daño tira Con sola y la pierde si falla", async () => {
  const npcA = F.mkActor({ name: "Druida", hp: 20, max: 20, statuses: ["concentrating"] });
  const s = F.mkScene({ global: true });
  const npc = F.mkToken(s, npcA, { c: 5, r: 5 });
  const pcA = F.mkActor({ name: "Nacht", type: "character", owner: true });
  const pc = F.mkToken(s, pcA, { c: 6, r: 5, disposition: 1 });
  const combat = mkCombat(s, [pc, npc]);
  combat.flags[MOD].encounter = true;
  let ended = false;
  npcA.endConcentration = async () => { ended = true; npcA.statuses.delete("concentrating"); };
  globalThis.__saveTotal = 4;
  await M.npcHpLoss(npcA);
  npcA.system.attributes.hp.value = 6;
  await M.npcHpLoss(npcA);
  const ev = M.allEvents().filter((e) => e.type === "ai-concentration").at(-1);
  assert.equal(ev?.dc, 10); assert.equal(ev?.kept, false); assert.ok(ended);
  game.combats.delete(combat.id);
});

await t("A9 multiataque frente a un conjuro mejor: usa el conjuro; sin espacios vuelve al multiataque", async () => {
  const claw = meleeWeapon("Garra", 2);
  const feat = { id: "mt", name: "Multiattack", type: "feat", flags: {}, system: { identifier: "multiattack", description: { value: "The creature makes two [[/item .Garra]] attacks." }, activities: new F.Coll() } };
  const bolt = spell({ name: "Rayo de hielo", level: 2, kind: "save", rangeFt: 60, avg: 20 });
  const a = F.mkActor({ name: "Bruja", items: [claw, feat, bolt] });
  a.system.spells = { spell2: { value: 1, max: 1 } };
  claw.id = "Garra";
  const atks = M.attackOptions(a);
  const plan = M.resolvePlan(a, atks, null);
  assert.equal(plan.plan[0].name, "Rayo de hielo");
  a.system.spells.spell2.value = 0;
  const plan2 = M.resolvePlan(a, M.attackOptions(a), null);
  assert.equal(plan2.plan.length, 2);
  assert.equal(plan2.plan[0].name, "Garra");
});

/* ---------- Bloque B ---------- */

await t("B1 Parada (plan B): el ataque de 13 contra CA 12 falla con +2; la reacción se gasta y no se repite", async () => {
  delete globalThis.MidiQOL; game.modules.delete("midi-qol");
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Nacht", type: "character", owner: true });
  const parry = { id: "pa", name: "Parada", type: "feat", flags: {}, effects: new F.Coll(), system: { description: { value: "Reaction. Trigger: The knight is hit by a melee attack roll while holding a weapon. Response: The knight adds 2 to its AC against that attack." },
    activities: new F.Coll([{ id: "r1", type: "utility", name: "Parada", activation: { type: "reaction" }, effects: [] }]) } };
  const npcA = F.mkActor({ name: "Caballero", hp: 30, max: 30, ac: 12, items: [parry] });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  const combat = mkCombat(s, [pc, npc]);
  const msg = (total) => ({ id: F.nid("m"), speaker: { scene: s.id, token: pc.id, actor: pcA.id }, speakerActor: pcA,
    flags: { dnd5e: { roll: { type: "attack" }, activity: { uuid: "Item.w.Activity.a1", type: "attack" }, targets: [{ uuid: npcA.uuid, name: npc.name, ac: 12 }] } },
    rolls: [{ total, isCritical: false, isFumble: false, formula: "1d20+5", options: {} }] });
  await M.onPcRollMessage(msg(13));
  let ev = M.allEvents().filter((e) => e.type === "pc-attack").at(-1);
  assert.equal(ev.hit, false, "parado");
  assert.ok(M.allEvents().some((e) => e.type === "ai-reaction" && e.reaction === "Parada"));
  await M.onPcRollMessage(msg(13));
  ev = M.allEvents().filter((e) => e.type === "pc-attack").at(-1);
  assert.equal(ev.hit, true, "sin reacción en la misma ronda");
  game.combats.delete(combat.id);
});

await t("B2 Resistencia legendaria: falla la salvación contra un conjuro de nivel 1 y la gasta", async () => {
  const npcA = F.mkActor({ name: "Dragón", hp: 100, max: 100 });
  npcA.system.resources = { legres: { value: 2, max: 3 } };
  const s = F.mkScene({ global: true });
  const npc = F.mkToken(s, npcA, { c: 5, r: 5 });
  globalThis.__saveTotal = 3;
  const act = { save: { ability: new Set(["wis"]), dc: { value: 15 } }, item: { name: "Hechizar persona", type: "spell", system: { level: 1 } }, effects: [{}] };
  const r = await M.npcSave(npcA, npc, act);
  assert.equal(r.success, true); assert.equal(r.legendary, true);
  assert.equal(npcA.system.resources.legres.value, 1);
});

await t("B3 acción legendaria tras el turno de un PJ: el jefe ataca sin moverse y gasta la acción", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const tail = meleeWeapon("Cola", 6);
  for (const a of tail.system.activities) a.activation = { type: "legendary", value: 1 };
  const bossA = F.mkActor({ name: "Jefe", hp: 80, max: 80, items: [tail] });
  bossA.system.resources = { legact: { value: 3, max: 3 } };
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const boss = F.mkToken(s, bossA, { c: 6, r: 5 });
  const combat = mkCombat(s, [pc, boss]);
  await M.legendaryAfterTurn(combat, "cb1"); // tras su propio turno: nada
  assert.equal(bossA.system.resources.legact.value, 3);
  await M.legendaryAfterTurn(combat, "cb0"); // tras el turno del PJ
  assert.equal(bossA.system.resources.legact.value, 2);
  assert.equal(pcA.system.attributes.hp.value, 24);
  assert.ok(M.allEvents().some((e) => e.type === "ai-legendary" && e.npc === "Jefe"));
  game.combats.delete(combat.id);
});

await t("B4 oportunidad hostil → PJ: el PJ sale del alcance andando y recibe el ataque; teletransportándose, no", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const orcA = F.mkActor({ name: "Orco", items: [meleeWeapon("Hacha", 5)] });
  const pc = F.mkToken(s, pcA, { c: 8, r: 5, disposition: 1 });
  const orc = F.mkToken(s, orcA, { c: 4, r: 5 });
  const combat = mkCombat(s, [pc, orc]);
  M.state.executor = true;
  await M.oaAgainstPc(pc, { x: 500, y: 500 }, { movement: { [pc.id]: { waypoints: [{ x: 800, y: 500, action: "blink" }] } } });
  assert.equal(pcA.system.attributes.hp.value, 30, "el teletransporte no provoca");
  await M.oaAgainstPc(pc, { x: 500, y: 500 }, {});
  assert.equal(pcA.system.attributes.hp.value, 25, "ataque de oportunidad");
  assert.ok(M.allEvents().some((e) => e.type === "ai-oa" && e.npc === "Orco"));
  pc.x = 500; await M.oaAgainstPc(pc, { x: 500, y: 600 }, {}); // sigue a su alcance
  pc.x = 900; await M.oaAgainstPc(pc, { x: 500, y: 500 }, {});
  assert.equal(pcA.system.attributes.hp.value, 25, "ya gastó la reacción");
  game.combats.delete(combat.id);
});

await t("B5 oportunidad PJ → hostil: se para al salir del alcance, pregunta al jugador y sigue si dice que no", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true });
  const gobA = F.mkActor({ name: "Goblin" });
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 });
  const gob = F.mkToken(s, gobA, { c: 6, r: 5 });
  const combat = mkCombat(s, [pc, gob]);
  const g = M.gridInfo(s);
  F.sockets.length = 0;
  const cells = [{ c: 6, r: 5 }, { c: 7, r: 5 }, { c: 8, r: 5 }, { c: 9, r: 5 }];
  const p = M.moveWithOa(s, gob, cells, g, { combat });
  for (let k = 0; k < 50 && !F.sockets.some((m) => m.type === "dg.ask"); k++) await new Promise((r) => setTimeout(r, 10));
  const ask = F.sockets.find((m) => m.type === "dg.ask")?.ask;
  assert.equal(ask?.kind, "oa");
  assert.equal(gob.x, 600, "parado en la última casilla al alcance");
  await M.getCombatApi().handleRequest("u1", { op: "answer", id: ask.id, button: "no" });
  const r = await p;
  assert.equal(r.ok, true);
  assert.equal(gob.x, 900, "sigue su camino");
  assert.ok(M.allEvents().some((e) => e.type === "pc-oa-ask" && e.button === "no"));
  game.combats.delete(combat.id);
});

/* ---------- Bloque C ---------- */
await t("C1 región de jefe: Jefe-<ID>-<tipo> es un encuentro Muy difícil con jefe; el jefe no huye y se presenta", async () => {
  const r = M.parseEncounterRegion("Jefe-1-2");
  assert.deepEqual([r.boss, r.diff, r.typeNum, r.id], [true, 3, 2, "1"]);
  assert.equal(M.parseEncounterRegion("Encuentro-1-2-3").boss, undefined);
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Laker", type: "character", owner: true, hp: 30, max: 30, ac: 10 });
  const bossA = F.mkActor({ name: "Ogro jefe", hp: 2, max: 60, int: 5, items: [meleeWeapon("Garrote", 7)] });
  const pc = F.mkToken(s, pcA, { c: 6, r: 5, disposition: 1 });
  const boss = F.mkToken(s, bossA, { c: 5, r: 5 });
  boss.flags[MOD] = { boss: true };
  const combat = mkCombat(s, [pc, boss]);
  combat.combatant = combat.combatants.get("cb1");
  const res = await M.npcTurn(combat, combat.combatant, `${combat.id}:1:cb1`);
  assert.equal(res, "impacta", "con 3 % de PG no huye");
  assert.ok(M.allEvents().some((e) => e.type === "boss-announced" && e.npc === "Ogro jefe"));
  game.combats.delete(combat.id);
});

console.log(`\n${n - fail}/${n} pruebas de integración de la v1.1.0`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
