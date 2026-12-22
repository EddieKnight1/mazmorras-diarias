// v1.1.17 (node tests/v1117.test.mjs <ruta del módulo>): los puntos de claude/backlog-1.1.17.md, jugados con el banco de la 1.1.15.
// Los textos de rasgos y conjuros son los del SRD 5.2 o frases cortas con la misma redacción.
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
import * as Mi from "./midi-fake.mjs";
const root = process.argv[2], MOD = "mazmorras-diarias";
const V = await import(`${root}/scripts/rules/v1117.mjs`);
const P = await import(`${root}/scripts/combat/pure.mjs`);
const G = await import(`${root}/scripts/rules/generic.mjs`);
const { M, ALL, get, fight } = await (await import("./arena.mjs")).arena(root);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 8).join("\n     ")}`); } };

/* ---------- navegador del jugador ---------- */
const PLAYER = { ...F.gmUser, id: "p1", name: "Jugador", isGM: false, active: true };
foundry.utils.flattenObject ??= (o, p = "") => Object.entries(o ?? {}).reduce((r, [k, v]) => (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length ? { ...r, ...foundry.utils.flattenObject(v, `${p}${k}.`) } : { ...r, [`${p}${k}`]: v }), {});
foundry.utils.getProperty ??= (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
const warns = [], sent = [];
ui.notifications.warn = (m) => { warns.push(String(m)); };
{
  const gm = game.user; game.user = PLAYER;
  const w = M.getWindows(); w.clientInitFirst(); M.getV1117().clientInitFirst(); w.clientInitLast();
  M.getV114().clientInit({ request: async (op, d) => { sent.push(d); return {}; } });
  game.user = gm;
}

/* ---------- documentos con los hooks de Foundry ---------- */
const effects = (a) => [...a.effects];
const named = (a, name) => effects(a).filter((e) => e.name === name);
/** Efectos del actor con uuid, padre y hooks de creación y borrado (un `false` lo impide), como en Foundry. */
function live(actor) {
  if (actor.liveDone) return actor;
  actor.liveDone = true;
  actor.documentName = "Actor";
  for (const e of actor.effects) e.parent = actor;
  actor.createEmbeddedDocuments = async function (type, list, options = {}) {
    const out = [];
    for (const d of list) {
      const e = { id: F.nid("e"), flags: {}, duration: {}, changes: [], ...d, statuses: new Set(d.statuses ?? []), parent: this, documentName: "ActiveEffect" };
      e.uuid = `${this.uuid}.ActiveEffect.${e.id}`;
      e.getFlag = (m, k) => e.flags?.[m]?.[k];
      e.updateSource = (u) => Object.assign(e, u);
      e.delete = (o) => this.deleteEmbeddedDocuments("ActiveEffect", [e.id], o);
      e.update = async (u) => this.updateEmbeddedDocuments("ActiveEffect", [{ _id: e.id, ...u }]);
      if (Hooks.call("preCreateActiveEffect", e, d, options, game.user.id) === false) continue;
      this.effects.set(e.id, e);
      for (const s of e.statuses) this.statuses.add(s);
      F.uuids.set(e.uuid, e);
      Hooks.callAll("createActiveEffect", e, options, game.user.id);
      out.push(e);
    }
    return out;
  };
  actor.deleteEmbeddedDocuments = async function (type, ids, options = {}) {
    for (const id of ids) {
      const e = this.effects.get(id);
      if (!e || Hooks.call("preDeleteActiveEffect", e, options, game.user.id) === false) continue;
      this.effects.delete(id);
      this.statuses = new Set(effects(this).flatMap((x) => [...(x.statuses ?? [])]));
      Hooks.callAll("deleteActiveEffect", e, options, game.user.id);
    }
  };
  actor.updateEmbeddedDocuments = async function (type, list) {
    for (const { _id, ...u } of list) for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = this.effects.get(_id); for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; }
  };
  return actor;
}
/** Combate con flags de verdad en los combatientes, visto desde el navegador de un jugador si `player`. */
function scene({ distFt = 5, hp = 100, creature = null, player = false, walls = [] } = {}) {
  const f = fight(creature, "14.7", { hp });
  f.npc.x = f.pc.x + (distFt / 5) * 100; f.npc._source.x = f.npc.x;
  f.ally.x = f.ally._source.x = 1500; f.ally.y = f.ally._source.y = 1500;
  for (const a of [f.pcA, f.allyA, f.npcA]) { live(a); a.isOwner = true; }
  f.pcA.getActiveTokens = () => [f.pc];
  for (const c of f.combat.combatants) { c.flags = {}; c.getFlag = function (m, k) { return this.flags[m]?.[k]; }; c.setFlag = async function (m, k, v) { (this.flags[m] ??= {})[k] = v; }; c.unsetFlag = async function (m, k) { delete this.flags[m]?.[k]; }; }
  Object.assign(f.combat.combatants.get("a"), { initiative: 20 }); Object.assign(f.combat.combatants.get("b"), { initiative: 5 }); Object.assign(f.combat.combatants.get("n"), { initiative: 10 });
  for (const w of walls) { const id = F.nid("w"); f.s.walls.set(id, { id, move: 20, sight: 20, light: 20, door: 0, ds: 0, dir: 0, ...w }); }
  if (player) game.user = { ...PLAYER, targets: new Set() };
  f.turn = async (key) => { const prior = { combatantId: f.combat.combatant.id, tokenId: f.combat.combatant.tokenId, round: f.combat.round, turn: f.combat.turn }; f.combat.combatant = f.combat.combatants.get(key); f.combat.turn += 1; Hooks.callAll("combatTurnChange", f.combat, prior, { combatantId: key, tokenId: f.combat.combatant.tokenId, round: f.combat.round, turn: f.combat.turn }); await Mi.settle(60); };
  return f;
}
const act = (f, type, o = {}) => { const { identifier, text, level, props, range, uses, levels, actor = f.pcA, ...rest } = o; const a = Mi.activity(actor, { type, name: o.name, itemType: o.itemType ?? "weapon", ...rest }); Object.assign(a.item.system, { identifier: identifier ?? "", description: { value: text ?? "" }, level, properties: new Set(props ?? []), range: range ?? { reach: 5 }, ...(uses ? { uses } : {}), ...(levels ? { levels } : {}) }); a.item.parent = actor; a.item.documentName = "Item"; F.uuids.set(a.item.uuid, a.item); return a; };
const feat = (f, name, o = {}) => { const i = { id: F.nid("i"), name, type: "feat", flags: {}, system: { identifier: o.identifier ?? "", description: { value: o.text ?? "" } }, effects: [] }; f.pcA.items.set(i.id, i); return i; };
const rogue = (f, level) => f.pcA.items.set("rg", { id: "rg", name: "Rogue", type: "class", system: { identifier: "rogue", levels: level } });
const concentrate = async (f, a, actor = f.pcA) => (await actor.createEmbeddedDocuments("ActiveEffect", [{ name: `Concentrándose: ${a.item.name}`, statuses: ["concentrating"], origin: a.item.uuid, duration: { seconds: 60, remaining: 54 }, flags: { dnd5e: { item: { id: a.item.id } } } }]))[0];
const use = (a, usage = {}) => { const u = { create: {}, consume: {}, scaling: false, ...usage }, dialog = { configure: true }; return { ok: Hooks.call("dnd5e.preUseActivity", a, u, dialog, {}) !== false, window: dialog.configure }; };

/* ---------- 1 ---------- */
await t("1 ventana de uso: el nivel solo si hay más de uno disponible; nunca al mover la marca", () => {
  const f = scene({ player: true }); Mi.target(f.npc);
  f.pcA.system.spells = { spell1: { value: 2, max: 4, level: 1 }, spell2: { value: 1, max: 3, level: 2 }, spell3: { value: 0, max: 2, level: 3 }, pact: { value: 0, max: 0, level: 1 } };
  const cure = act(f, "heal", { name: "Curar heridas", itemType: "spell", level: 1 });
  const asks = (a, usage) => use(a, { scaling: 0, consume: { spellSlot: true }, ...usage }).window;
  Mi.target(f.pc);
  assert.equal(asks(cure), true, "dos niveles");
  f.pcA.system.spells.spell2.value = 0; assert.equal(asks(cure), false, "uno");
  f.pcA.system.spells.spell1.value = 0; f.pcA.system.spells.spell3.value = 1;
  assert.equal(asks(cure, { spell: { slot: "spell1" } }), true, "dnd5e iba a gastar uno vacío");
  f.pcA.system.spells.spell1.value = 4; f.pcA.system.spells.spell2.value = 3;
  Mi.target(f.npc);
  assert.equal(asks(act(f, "utility", { name: "Move Hunter's Mark", itemType: "spell", level: 1 })), false, "mover");
  assert.equal(V.hasScalingChoice({ spell: true, consumesSlot: false, level: 1, slots: [{ key: "spell1", level: 1, value: 4 }, { key: "spell2", level: 2, value: 3 }], scalingAllowed: false }), false, "daño de la marca: no gasta espacio");
  f.done();
});

/* ---------- 2 ---------- */
await t("2 mover Marca del cazador: la concentración sigue y solo queda una marca, dos veces seguidas", async () => {
  const f = scene(), hm = act(f, "utility", { name: "Hunter's Mark", itemType: "spell", identifier: "hunters-mark", level: 1 });
  const conc = await concentrate(f, hm), b = F.mkToken(f.s, live(F.mkActor({ name: "Orco B", hp: 20 })), { c: 8, r: 5 }), c = F.mkToken(f.s, live(F.mkActor({ name: "Orco C", hp: 20 })), { c: 9, r: 5 });
  const mark = (tok) => tok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Marcado", origin: hm.item.uuid, duration: { seconds: 3600 } }]);
  await mark(f.npc); await Mi.settle(20);
  for (const [from, to] of [[f.npc, b], [b, c]]) {
    from.actor.system.attributes.hp.value = 0;
    M.getV111().noteMarkMove(f.pcA); await mark(to); await Mi.settle(40);
    assert.ok(f.pcA.effects.get(conc.id), "concentración viva");
    assert.deepEqual([f.npc, b, c].filter((x) => named(x.actor, "Marcado").length).map((x) => x.id), [to.id]);
  }
  f.done();
});

/* ---------- 3 ---------- */
await t("3 teletransporte: con el permiso del conjuro no hay ataque de oportunidad, y el permiso se gasta", async () => {
  const f = scene(), cbt = f.combat.combatants.get("a"), api = M.getCombatApi();
  // 1) navegador del jugador: movimiento libre (lo mueve la animación).
  const ec = { x: f.pc.x - 400, y: f.pc.y };
  await cbt.setFlag(MOD, "economy", { turnKey: M.turnKey(f.combat), teleportFt: 30 });
  const options = { movement: { [f.pc.id]: { waypoints: [{ ...ec, action: "blink" }] } } };
  game.user = { ...PLAYER, targets: new Set() };
  assert.equal(api.movementCheck(f.pc, ec, options), null);
  game.user = F.gmUser;
  assert.equal(options[MOD]?.teleport, true, "el ejecutor lo sabe");
  // 2) ejecutor, aunque `options` no traiga nada.
  const from = { x: f.pc.x, y: f.pc.y };
  Object.assign(f.pc, ec); f.pc._source = { ...ec };
  await M.oaAgainstPc(f.pc, from, {});
  assert.deepEqual(f.events("ai-oa-skip").map((e) => e.why), ["teletransporte (permiso del conjuro)"]);
  assert.equal(f.events("ai-oa").length, 0);
  await Mi.settle(1600);
  assert.equal(cbt.flags[MOD].economy.teleportFt, 0, "gastado: el siguiente movimiento es a pie");
  f.done();
});

/* ---------- 4 ---------- */
await t("4 Espíritus guardianes: la región de dnd5e no actúa; al perder la concentración se van la región y sus efectos", async () => {
  const f = scene(), sg = act(f, "save", { name: "Spirit Guardians", itemType: "spell", identifier: "spirit-guardians", level: 3 });
  const other = act(f, "utility", { name: "Web", itemType: "spell", identifier: "web", level: 2 });
  f.pcA.items.get(sg.item.id).system.properties.add("concentration");
  const region = (a) => { const r = { id: F.nid("r"), parent: f.s, flags: { dnd5e: { origin: `${a.item.uuid}.Activity.${a.id}` } }, behaviors: new F.Coll([{ id: "b1", type: "dnd5e.difficultTerrain" }]), documentName: "Region", async deleteEmbeddedDocuments(type, ids) { for (const i of ids) this.behaviors.delete(i); }, async delete() { f.s.regions.delete(this.id); } }; f.s.regions.set(r.id, r); Hooks.callAll("createRegion", r, {}, game.user.id); return r; };
  const slow = (tok, r) => tok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Velocidad reducida a la mitad", origin: `Scene.${f.s.id}.Region.${r.id}.RegionBehavior.b1` }]);
  const r1 = region(sg), r2 = region(other); await Mi.settle(20);
  assert.deepEqual([r1.behaviors.size, r2.behaviors.size], [0, 1], "solo la que lleva el módulo");
  for (const k of [f.pc, f.ally, f.npc]) { await slow(k, r1); assert.equal(named(k.actor, "Velocidad reducida a la mitad").length, 0, k.name); }
  await slow(f.ally, r2); assert.equal(named(f.allyA, "Velocidad reducida a la mitad").length, 1);
  const c1 = await concentrate(f, sg);
  await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [c1.id]); await Mi.settle(30);
  assert.deepEqual([f.s.regions.has(r1.id), f.s.regions.has(r2.id)], [false, true]);
  const c2 = await concentrate(f, other); await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [c2.id]); await Mi.settle(30);
  assert.equal(f.s.regions.size, 0); assert.equal(named(f.allyA, "Velocidad reducida a la mitad").length, 0);
  f.done();
});

/* ---------- 6 ---------- */
await t("6 las rondas de una mazmorra no mueven el reloj del mundo ni caducan lo de otra; las propias, sí", async () => {
  const f = scene(), opts = { worldTime: { delta: 6 }, direction: 1 };
  for (const h of ["combatRound", "combatTurn"]) { const o = structuredClone(opts); Hooks.callAll(h, f.combat, {}, o); assert.equal(o.worldTime.delta, 0, h); }
  const alien = { getFlag() {}, scene: { getFlag() {}, flags: {} } }, o = structuredClone(opts); Hooks.callAll("combatRound", alien, {}, o); assert.equal(o.worldTime.delta, 6, "combate de otra cosa");
  // Aunque otro mueva el reloj, Bless sigue mientras le quede tiempo en su instancia.
  const bless = act(f, "utility", { name: "Bless", itemType: "spell", identifier: "bless", level: 1, props: ["concentration"] });
  const conc = await concentrate(f, bless);
  const [e] = await f.allyA.createEmbeddedDocuments("ActiveEffect", [{ name: "Bless", origin: bless.item.uuid, duration: { seconds: 60 }, flags: { [MOD]: { concOf: conc.uuid } } }]); await Mi.settle(20);
  Hooks.callAll("updateWorldTime", 100, 60);
  await f.allyA.deleteEmbeddedDocuments("ActiveEffect", [e.id]); assert.ok(f.allyA.effects.get(e.id), "Foundry no lo caduca");
  M.getV118().advance(f.s, 60);
  await Mi.settle(20); assert.ok(!f.allyA.effects.get(e.id), "sus 10 rondas sí");
  f.done();
});
await t("6 perder la concentración quita Bless aunque el reloj acabe de moverse", async () => {
  const f = scene(), bless = act(f, "utility", { name: "Bless", itemType: "spell", identifier: "bless", level: 1, props: ["concentration"] }), conc = await concentrate(f, bless);
  await f.allyA.createEmbeddedDocuments("ActiveEffect", [{ name: "Bless", origin: bless.item.uuid, duration: { seconds: 60 }, flags: { [MOD]: { concOf: conc.uuid } } }]); await Mi.settle(20);
  Hooks.callAll("updateWorldTime", 100, 60);
  await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [conc.id]); await Mi.settle(40);
  assert.equal(named(f.allyA, "Bless").length, 0);
  f.done();
});

/* ---------- 7 ---------- */
const THUNDER = "Each creature in a 15-foot Cube makes a Constitution saving throw. On a failed save, a creature takes 2d8 Thunder damage and is pushed 10 feet away from you.";
for (const [total, wall, cells, name] of [[1, false, 2, "falla: 10 ft"], [30, false, 0, "salva: no se mueve"], [1, true, 1, "falla con un muro a 5 ft: 5 ft"]]) await t(`7 Ola atronadora, ${name}`, async () => {
  const f = scene({ walls: wall ? [{ c: [800, 0, 800, 2000] }] : [] });
  globalThis.__saveTotal = total; const x = f.npc.x;
  const a = act(f, "save", { name: "Thunderwave", itemType: "spell", identifier: "thunderwave", level: 1, text: THUNDER, save: { ability: new Set(["con"]), dc: { value: 13 } }, damage: { onSave: "half", parts: [{ types: new Set(["thunder"]) }] } });
  Mi.dice.damage = [8]; await a.rollDamage(); await Mi.settle(80);
  assert.equal((f.npc.x - x) / 100, cells, JSON.stringify(f.events("pc-push")));
  assert.equal(f.hp(), total > 13 ? 96 : 92);
  f.done();
});
await t("7 pies de empuje en los textos", () => { assert.equal(V.pushFeet(THUNDER), 10); assert.equal(V.pushFeet("es empujada 3 metros"), 10); assert.equal(V.pushFeet("la criatura es empujada 10 pies"), 10); assert.equal(V.pushFeet("takes 3d8 damage"), 0); });

/* ---------- 9 y 18 ---------- */
const STEADY = "As a Bonus Action, you give yourself Advantage on your next attack roll on the current turn. You can use this feature only if you haven't moved during this turn, and after you use it, your Speed is 0 until the end of the current turn.";
await t("9 y 18 Puntería firme: ventaja en un ataque, velocidad 0 solo este turno, sin efectos repetidos", async () => {
  const f = scene({ distFt: 20 }), sa = act(f, "utility", { name: "Steady Aim", itemType: "feat", identifier: "steady-aim", text: STEADY });
  const zero = () => f.pcA.createEmbeddedDocuments("ActiveEffect", [{ name: "Speed is 0", origin: sa.item.uuid, duration: { value: Infinity, units: "seconds" } }]);
  await zero(); await zero(); await Mi.settle(60);
  assert.equal(named(f.pcA, "Speed is 0").length, 1);
  const bow = act(f, "attack", { name: "Arco", props: ["amm"], range: { value: 80, long: 320 }, attack: { type: { value: "ranged" } } });
  Mi.dice.attack = [15, 15];
  await bow.rollAttack(); assert.equal(!!bow.lastAttackConfig.advantage, true, "el siguiente ataque"); await Mi.settle(60);
  await bow.rollAttack(); assert.equal(!!bow.lastAttackConfig.advantage, false, "solo uno"); await Mi.settle(60);
  await f.turn("n");
  assert.equal(named(f.pcA, "Speed is 0").length, 0);
  f.done();
});
await t("9 y 18 si el combate acaba en ese turno, también se quita", async () => {
  const f = scene(), sa = act(f, "utility", { name: "Puntería firme", itemType: "feat", text: STEADY });
  await f.pcA.createEmbeddedDocuments("ActiveEffect", [{ name: "Speed is 0", origin: sa.item.uuid, duration: { value: Infinity } }]); await Mi.settle(40);
  Hooks.callAll("deleteCombat", f.combat, {}, game.user.id); await Mi.settle(40);
  assert.equal(named(f.pcA, "Speed is 0").length, 0);
  f.done();
});
await t("9 Puntería firme se para sin gastar nada si ya se ha movido, fuera de su turno o fuera de combate", () => {
  const f = scene({ player: true }), sa = act(f, "utility", { name: "Steady Aim", itemType: "feat", identifier: "steady-aim", text: STEADY }), cbt = f.combat.combatants.get("a");
  assert.equal(use(sa).ok, true);
  cbt.flags[MOD] = { economy: { turnKey: M.turnKey(f.combat), moveFt: 10 } }; assert.equal(use(sa).ok, false); assert.match(warns.at(-1), /ya te has movido/);
  cbt.flags = {}; f.combat.combatant = f.combat.combatants.get("n"); assert.equal(use(sa).ok, false);
  f.combat.combatant = cbt; f.combat.started = false; assert.equal(use(sa).ok, false); assert.match(warns.at(-1), /en tu turno de combate/);
  f.done();
});

/* ---------- 10 y D ---------- */
await t("10 iniciativa: Assassinate tira dos dados; un hostil sorprendido, con desventaja; un PJ, nunca; se anulan", async () => {
  const f = scene(), formulas = {};
  feat(f, "Assassinate", { identifier: "assassinate" });
  for (const a of [f.pcA, f.allyA, f.npcA]) a.getInitiativeRoll = () => new Roll("1d20 + 3");
  for (const c of f.combat.combatants) c.initiative = null;
  f.combat.rollInitiative = async (ids) => { for (const id of [].concat(ids)) { const c = f.combat.combatants.get(id); formulas[id] = c.actor._cachedInitiativeRoll?.formula; c.initiative = 10; } };
  M.state.surprised = new Set([f.npc.id, f.ally.id]);
  await M.autoInit(f.combat, [...f.combat.combatants], null, "prueba");
  assert.deepEqual(formulas, { a: "2d20kh + 3", b: "1d20 + 3", n: "2d20kl + 3" });
  assert.equal(V.initiativeMode({ hidden: true, surprised: true }).mode, "normal");
  assert.equal(V.initiativeFormula("2d20adv + 3", "ventaja"), "2d20kh + 3"); assert.equal(V.initiativeFormula("2d20khmin10 + 3", "normal"), "1d20min10 + 3");
  f.done();
});
await t("10 Assassinate al atacar: ventaja en la ronda 1 contra quien no ha actuado; contra quien actuó o en la ronda 2, no", () => {
  const f = scene(), adv = () => M.conditionMods(f.s, f.pc, f.npc).advantage;
  assert.equal(!!adv(), false, "sin el rasgo");
  feat(f, "Assassinate", { identifier: "assassinate" });
  assert.equal(adv(), true);
  f.combat.combatants.get("n").initiative = 25; assert.equal(!!adv(), false, "ya actuó");
  f.combat.combatants.get("n").initiative = 10; f.combat.round = 2; assert.equal(!!adv(), false, "ronda 2");
  f.done();
});
await t("10 Assassinate: el Ataque furtivo de la ronda 1 suma el nivel de pícaro una vez, sin doblarse; en la 2, nada", () => {
  const f = scene({ player: true }); Mi.target(f.npc); rogue(f, 3); feat(f, "Assassinate", { identifier: "assassinate" });
  const sneak = act(f, "damage", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack" });
  const parts = () => { const c = { subject: sneak, rolls: [{ parts: ["2d6"], options: { types: ["piercing"] } }] }; Hooks.call("dnd5e.preRollDamageV2", c, {}, {}); Hooks.call("dnd5e.preRollDamageV2", c, {}, {}); return c.rolls[0].parts; };
  assert.deepEqual(parts(), ["2d6", "3"]);
  f.combat.round = 2; assert.deepEqual(parts(), ["2d6"]);
  f.done();
});

/* ---------- 11 y 12 ---------- */
const HOLD = "Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration. At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.";
async function hold(f) {
  const a = act(f, "save", { name: "Hold Person", itemType: "spell", identifier: "hold-person", level: 2, text: HOLD, props: ["concentration"], save: { ability: new Set(["wis"]), dc: { value: 13 } }, damage: { parts: [] } });
  a.effects = [{ _id: "ef1", onSave: false, effect: { id: "ef1", name: "Hold Person: Paralyzed", statuses: new Set(["paralyzed"]), duration: { seconds: 60 }, toObject() { return { name: this.name, statuses: ["paralyzed"], duration: this.duration, changes: [] }; } } }];
  a.item.effects.set("ef1", a.effects[0].effect);
  const conc = await concentrate(f, a);
  globalThis.__saveTotal = 1; Mi.target(f.npc);
  await a.use(); await Mi.settle(80);
  assert.ok(f.npcA.statuses.has("paralyzed"), "paralizado");
  return { a, conc };
}
await t("11 perder la concentración de Inmovilizar persona quita la parálisis y el Incapacitado que la acompaña", async () => {
  const f = scene(), { conc } = await hold(f);
  const old = CONFIG.statusEffects; CONFIG.statusEffects = [{ id: "incapacitated", _id: "dnd5eincapacitat" }, { id: "paralyzed", _id: "dnd5eparalyzed00" }];
  const inc = { id: "dnd5eincapacitat", name: "Incapacitated", statuses: new Set(["incapacitated"]), parent: f.npcA, flags: {}, origin: null }; f.npcA.effects.set(inc.id, inc); f.npcA.statuses.add("incapacitated");
  await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [conc.id]); await Mi.settle(60);
  assert.deepEqual([...f.npcA.statuses], []); assert.equal(f.events("concentration-dependents").length, 1);
  CONFIG.statusEffects = old; f.done();
});
await t("12 la criatura repite la salvación al final de su turno: si falla sigue; si acierta se libra", async () => {
  const f = scene(); await hold(f);
  await f.turn("n"); await f.turn("b"); assert.ok(f.npcA.statuses.has("paralyzed")); assert.equal(f.events("npc-repeat-save").length, 1);
  globalThis.__saveTotal = 30;
  await f.turn("n"); await f.turn("b"); assert.ok(!f.npcA.statuses.has("paralyzed"));
  assert.deepEqual(f.events("npc-repeat-save").map((e) => e.success), [false, true]);
  f.done();
});

/* ---------- 13 ---------- */
await t("13 Preservar vida: reparto con −, + y Máx., sin pasar de la reserva ni de la mitad del máximo", () => {
  const rows = [{ id: "y", ...V.preserveRow({ hp: 4, max: 15 }) }, { id: "l", ...V.preserveRow({ hp: 20, max: 48 }) }, { id: "n", ...V.preserveRow({ hp: 40, max: 48 }) }, { id: "m", ...V.preserveRow({ hp: 0, max: 30, dead: true }) }];
  assert.deepEqual(rows.map((r) => [r.missing, r.cap]), [[11, 3], [28, 4], [8, 0], [30, 0]]);
  let g = { y: 0, l: 0, n: 0, m: 0 }; const step = (id, op, pool = 5) => { g = V.preserveStep({ pool, rows, given: g, id, op }); };
  step("y", "max"); step("y", "plus"); assert.equal(g.y, 3); step("l", "max"); assert.equal(g.l, 2, "solo quedaban 2"); step("y", "minus"); step("y", "minus"); step("l", "plus"); step("n", "max");
  assert.deepEqual(g, { y: 1, l: 3, n: 0, m: 0 }); step("y", "minus"); step("y", "minus"); assert.equal(g.y, 0);
  assert.deepEqual(V.preserveApply({ pool: 5, rows, given: { y: 99, l: 99, n: 5, m: 5 } }), [{ id: "y", heal: 3 }, { id: "l", heal: 2 }]);
});
await t("13 Preservar vida jugado: ventana, un uso gastado sin la tirada de la ficha, y el ejecutor aplica una sola vez", async () => {
  const f = scene(), v = M.getV1117();
  f.ally.x = f.ally._source.x = f.pc.x; f.ally.y = f.ally._source.y = f.pc.y + 100;
  f.pcA.items.set("cl", { id: "cl", name: "Cleric", type: "class", system: { identifier: "cleric", levels: 5 } });
  Object.assign(f.pcA.system.attributes.hp, { value: 4, max: 15 }); Object.assign(f.allyA.system.attributes.hp, { value: 10, max: 40 });
  const pl = act(f, "heal", { name: "Preserve Life", itemType: "feat", identifier: "preserve-life" });
  assert.match(v.preserveHtml(25, v.preserveRows(f.pcA)), /10 \/ 40<\/td><td>30<\/td><td>10</);
  F.uuids.set(f.pcA.uuid, f.pcA); const user = { ...PLAYER }; f.pcA.testUserPermission = () => true;
  const ask = { op: "preserve-life", actorUuid: f.pcA.uuid, itemId: pl.item.id, messageId: "m1", given: { [f.pc.id]: 99, [f.ally.id]: 8, [f.npc.id]: 5 } };
  assert.equal((await v.handlePreserve(user, ask)).healed, 2);
  assert.equal((await v.handlePreserve(user, ask)).ok, false, "la misma petición");
  assert.deepEqual([f.pcA.system.attributes.hp.value, f.allyA.system.attributes.hp.value, f.hp()], [7, 18, 100]);
  f.pcA.testUserPermission = () => false; assert.equal((await v.handlePreserve(user, { ...ask, messageId: "m2" })).ok, false, "ajeno");
  f.done();
});
await t("13 el uso normal de Preservar vida se sustituye por la ventana; cancelar no gasta nada", async () => {
  const f = scene({ player: true }); Object.assign(f.pcA.system.attributes.hp, { value: 4, max: 15 });
  const pl = act(f, "heal", { name: "Preserve Life", itemType: "feat", identifier: "preserve-life" }), wait = foundry.applications.api.DialogV2.wait;
  let shown = null, used = 0; pl.use = async () => { used++; return {}; };
  foundry.applications.api.DialogV2.wait = async (o) => { shown = o; return "cancel"; };
  assert.equal(use(pl).ok, false); await Mi.settle(20);
  assert.match(shown.content, /data-dg-op="max"/); assert.deepEqual(shown.buttons.map((b) => b.label), ["Curar", "Cancelar"]); assert.equal(used, 0);
  foundry.applications.api.DialogV2.wait = wait; f.done();
});

/* ---------- 14 ---------- */
await t("14 cada ataque de un PJ se resuelve una vez: la marca de Hostigar no la gasta el ataque que la pone", async () => {
  const f = scene(), bow = act(f, "attack", { name: "Arco corto", range: { value: 80, long: 320 } }), v = M.getV111();
  Mi.dice.attack = [20]; Mi.target(f.npc);
  await v.addMark(f.npc, f.pc, { mode: "advantage", on: "attacked", by: "source", uses: 1, until: { event: "turnEnd", of: "source" } }, "Hostigar", "x.png");
  const marks = () => effects(f.npcA).filter((e) => e.flags?.[MOD]?.edge).length;
  assert.equal(marks(), 1);
  f.pcA.testUserPermission = () => true;
  await v.handlePcRoll({ ...PLAYER }, { op: "pc-roll", execId: "x1", kind: "attack", actorUuid: f.pcA.uuid, tokenUuid: f.pc.uuid, targets: [f.npc.uuid], item: bow.item.name, total: 20 });
  assert.equal(f.events("pc-attack").length, 1);
  await Mi.settle(40);
  assert.equal(marks(), 1, "el aviso del navegador no la gasta");
  f.done();
});

/* ---------- 15 ---------- */
await t("15 a distancia con un enemigo pegado o a alcance largo: desventaja; con la dote, incapacitado o cuerpo a cuerpo, no", async () => {
  const run = async (setup = () => {}, o = {}, opt = {}) => {
    const f = scene({ distFt: 5, ...opt }), a = act(f, "attack", { name: "Arco", props: ["amm"], range: { value: 80, long: 320 }, attack: { type: { value: "ranged" } }, ...o });
    Mi.target(f.npc); setup(f); Mi.dice.attack = [15]; await a.rollAttack(); await Mi.settle(30);
    const ev = f.events("pc-attack").at(-1); f.done(); return [!!a.lastAttackConfig.disadvantage, ev?.expected];
  };
  assert.deepEqual(await run(), [true, "desventaja"], "pegado");
  assert.equal((await run((f) => f.npcA.statuses.add("paralyzed")))[0], false, "incapacitado");
  assert.equal((await run(() => {}, {}, { distFt: 30 }))[0], false, "lejos");
  assert.equal((await run(() => {}, { range: { value: 20, long: 60 } }, { distFt: 40 }))[0], true, "alcance largo");
  assert.equal((await run(() => {}, { attack: { type: { value: "melee" } }, props: [], range: { reach: 5 } }))[0], false, "espada");
  assert.equal((await run(() => {}, { attack: { type: { value: "melee" } }, props: ["thr"], range: { value: 20, long: 60, reach: 5 } }))[0], false, "daga pegada: cuerpo a cuerpo");
  assert.equal((await run((f) => feat(f, "Sharpshooter", { identifier: "sharpshooter" })))[0], false, "dote");
});

/* ---------- 16, 20 y 21 ---------- */
await t("16 un PJ pegado pero tras un muro no es un objetivo a mano: la criatura va a por el que sí puede atacar", async () => {
  const f = scene({ creature: "Gargoyle", walls: [[600, 300, 600, 800], [300, 300, 600, 300], [300, 800, 600, 800], [300, 300, 300, 800]].map((c) => ({ c, sight: 0 })) });
  f.ally.x = f.ally._source.x = 900; f.ally.y = f.ally._source.y = 500;
  f.pcA.system.attributes.hp.value = 2; f.allyA.system.attributes.hp.value = 40; // el de detrás del muro es el más apetecible
  f.combat.combatant = f.combat.combatants.get("n"); f.combat.turns = [...f.combat.combatants];
  await M.npcTurn(f.combat, f.combat.combatant, M.turnKey(f.combat));
  const hits = f.events("ai-attack");
  assert.ok(hits.length > 0, JSON.stringify(f.events().map((e) => [e.type, e.why ?? e.reason ?? e.note ?? null])));
  assert.ok(hits.every((e) => e.target === "Aliada"));
  f.done();
});
/** Compendio simulado con las criaturas del SRD y sus entradas de catálogo. */
async function pack(names) {
  const docs = new Map(names.map((x) => { const d = L.liveCreature(get(x)); d.uuid = `Compendium.dnd5e.actors24.Actor.${get(x)._id}`; return [get(x)._id, d]; }));
  game.packs.set("dnd5e.actors24", { collection: "dnd5e.actors24", getUuid: (id) => `Compendium.dnd5e.actors24.Actor.${id}`, getDocument: async (id) => docs.get(id) ?? null, getIndex: async () => ALL.map((a) => ({ _id: a._id, name: a.name, type: "npc", system: structuredClone(a.system) })) });
  await M.loadCatalog();
  return names.map((x) => ({ id: get(x)._id, name: x, uuid: docs.get(get(x)._id).uuid, cr: get(x).system.details.cr }));
}
await t("20 velocidad en tierra: 30 andando y 40 nadando son 30; los peces no entran en encuentros; los demás, sí", async () => {
  assert.equal(P.bestSpeed({ walk: 30, swim: 40 }).ft, 30); assert.equal(P.bestSpeed({ walk: 10, fly: 60 }).action, "fly");
  const r = await M.playableHere(await pack(["Hunter Shark", "Crocodile", "Knight"].filter(get)));
  assert.deepEqual(r.playable.map((e) => e.name), ["Crocodile", "Knight"]);
  assert.match(r.excluded[0].motivos.join(), /nadando/);
});
await t("21 Caballero pegado a un PJ: espadón sin apartarse; lejos, la ballesta", async () => {
  for (const [dist, melee] of [[5, true], [60, false]]) {
    const f = scene({ creature: "Knight", distFt: dist }), x = f.npc.x, bow = [...f.npcA.items].find((i) => /crossbow/i.test(i.name));
    await f.npc.setFlag(MOD, "rotation", { steps: [{ accion: bow.id }] }); // el plan que traía en el log: ballesta
    f.allyA.system.attributes.hp.value = 0; f.combat.combatant = f.combat.combatants.get("n"); f.combat.turns = [...f.combat.combatants];
    await M.npcTurn(f.combat, f.combat.combatant, M.turnKey(f.combat));
    const ev = f.events("ai-attack"); assert.ok(ev.length, `${dist}: ${JSON.stringify(f.events().map((e) => e.type))}`);
    assert.equal(f.events("ai-melee-swap").length > 0, melee);
    if (melee) { assert.equal(f.npc.x, x, "no se mueve"); assert.ok(ev.every((e) => !/crossbow/i.test(`${e.attack ?? ""} ${e.weapon ?? ""} ${e.item ?? ""}`)), JSON.stringify(ev[0])); }
    f.done();
  }
  const plan = [{ mode: "ranged", label: "Ballesta", meleeSwap: { mode: "melee", label: "Espadón" } }];
  assert.equal(V.meleeWhenAdjacent(plan, { adjacent: true, provokes: true }).plan[0].label, "Espadón");
  assert.equal(V.meleeWhenAdjacent(plan, { adjacent: true, provokes: false }).swapped, false, "si apartarse no provoca, puede");
});

/* ---------- 19 ---------- */
await t("19 Ataque furtivo: impacto en uno y otro marcado → va al que recibió el impacto, y se avisa; sin impacto, se para", async () => {
  const f = scene({ player: true }), b = F.mkToken(f.s, live(F.mkActor({ name: "Orco B", hp: 20 })), { c: 5, r: 4 });
  f.combat.combatants.set("z", { id: "z", tokenId: b.id, token: b, actor: b.actor, name: b.name, getFlag() {} });
  const bow = act(f, "attack", { name: "Arco corto", props: ["fin"], range: { value: 80, long: 320 }, attack: { type: { value: "ranged" } }, damage: { parts: [{ types: new Set(["piercing"]) }] } });
  const sneak = act(f, "damage", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack" }); let again = 0; sneak.use = async () => { again++; return {}; };
  Mi.target(b); assert.equal(use(sneak).ok, false); await Mi.settle(20); assert.equal(again, 0); assert.match(warns.at(-1), /tira primero el ataque/);
  Mi.target(f.npc); Hooks.callAll("dnd5e.rollAttackV2", [{ total: 25, formula: "2d20kh", options: { advantageMode: 1 } }], { subject: bow }); await Mi.settle(10);
  Mi.target(b); sent.length = 0; assert.equal(use(sneak).ok, false); await Mi.settle(20);
  assert.equal(again, 1, "se relanza"); assert.deepEqual([...game.user.targets].map((x) => x.id), [f.npc.id]);
  assert.deepEqual(sent.filter((d) => d.kind === "rider-retarget").map((d) => d.to), [f.npc.name]);
  f.done();
});

/* ---------- 17, 22 y 23 ---------- */
await t("22 sesión perdida: mensaje privado a los otros GM, una vez, y a quien entra después", () => {
  const gm2 = { id: "gm2", name: "Yago GM", isGM: true, active: true }, gm3 = { id: "gm3", name: "Otro", isGM: true, active: false }; game.users.set(gm2.id, gm2); game.users.set(gm3.id, gm3);
  const from = F.chat.length; M.noteLostSession(); assert.equal(F.chat.length, from, "sin pérdida, nada");
  M.state.sessionLost = true; M.noteLostSession(); M.noteLostSession(); gm3.active = true; M.noteLostSession(gm3); M.noteLostSession(gm3);
  assert.deepEqual(F.chat.slice(from).map((c) => c.whisper), [["gm2"], ["gm3"]]);
  M.state.sessionLost = false; game.users.delete("gm2"); game.users.delete("gm3");
});
await t("23 al poblar se mira la copia del mundo, que es la que juega: si está incompleta, la criatura no se coloca", async () => {
  const [entry] = await pack(["Knight"]);
  assert.equal((await M.playableHere([entry])).playable.length, 1);
  const old = L.liveCreature(get("Hunter Shark")); old.id = F.nid("w"); old.uuid = `Actor.${old.id}`; old._stats = { compendiumSource: entry.uuid }; old.getFlag = () => null; old.folder = { name: "Mazmorra – Criaturas" }; game.actors.set(old.id, old);
  const r = await M.playableHere([entry]);
  assert.equal(r.playable.length, 0); assert.match(r.excluded[0].motivos[0], /copia del mundo está incompleta/);
  game.actors.delete(old.id);
});
await t("17 ventana de otro módulo en el navegador de un jugador durante el combate: queda anotada una vez; las del juego, no", async () => {
  const { initWindows } = await import(`${root}/scripts/combat/windows.mjs`), notes = [], gm = game.user;
  game.user = PLAYER; initWindows({ MOD, addEvent() {}, isExecutor: () => false, charmersOf: () => [], net: () => ({ request: async (op, d) => { notes.push(d); } }) }).clientInitFirst(); game.user = gm;
  const f = scene({ player: true });
  class ReactionDialog { title = "Reacción"; } class ActivityUsageDialog { title = "Usar"; }
  const d = new ReactionDialog();
  for (const x of [d, d, new ActivityUsageDialog()]) Hooks.callAll("renderApplicationV2", x);
  assert.deepEqual(notes.map((x) => [x.kind, x.dialog]), [["foreign-dialog", "ReactionDialog"]]);
  f.done();
});
await t("17 el efecto que quita velocidad se nombra también con los cambios de dnd5e 6", () => {
  const e = { name: "Speed is 0", system: { changes: [{ key: "system.attributes.movement.multiplier", mode: 5, value: "0" }] } };
  assert.match(JSON.stringify(G.movementEffects([e])), /Speed is 0/);
});

/* ---------- 5 (al final: adelanta la hora) ---------- */
await t("5 jugador desconectado en su turno: pasa a los 30 s con aviso; si vuelve, recupera los 180 s; conectado, como siempre", async () => {
  const real = Date.now; let now = real(); Date.now = () => now;
  const pl = { id: "p9", name: "Tito", isGM: false, active: false }; game.users.set(pl.id, pl);
  try {
    const play = async (steps, on = false) => {
      const f = scene(); let passed = 0; f.combat.nextTurn = async () => { passed++; }; f.pcA.testUserPermission = (u) => u.id === "p9" || u.isGM;
      pl.active = on; M.state.pcTurn?.clear?.(); M.armPcTurn(f.combat, f.combat.combatants.get("a"));
      M.checkPcTurns("prueba");
      for (const [sec, active] of steps) { now += sec * 1000; pl.active = active; M.checkPcTurns("prueba"); }
      await Mi.settle(10);
      const out = { passed, why: f.events("pc-turn-timeout").map((e) => e.why), told: f.events("pc-turn-offline").length }; f.done(); return out;
    };
    assert.deepEqual(await play([[29, false]]), { passed: 0, why: [], told: 1 });
    assert.deepEqual(await play([[31, false]]), { passed: 1, why: ["desconectado"], told: 1 });
    assert.deepEqual(await play([[20, true], [40, true]]), { passed: 0, why: [], told: 1 });
    assert.deepEqual(await play([[170, true]], true), { passed: 0, why: [], told: 0 });
    assert.deepEqual(await play([[181, true]], true), { passed: 1, why: ["plazo"], told: 0 });
  } finally { Date.now = real; game.users.delete(pl.id); clearTimeout(M.state.pcTurnTimer); }
});

await t("ningún error inesperado en el registro", () => { assert.deepEqual(M.allEvents().filter((e) => e.type === "error").map((e) => `${e.where}: ${e.msg}`), []); });
console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
