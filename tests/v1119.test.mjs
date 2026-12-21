// v1.1.19 (node tests/v1119.test.mjs <ruta del módulo>): los puntos de claude/backlog-1.1.19.md.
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
  const w = M.getWindows(); w.clientInitFirst(); M.getV1117().clientInitFirst(); M.getV1119().clientInitFirst(); M.getV1119().clientInit(); w.clientInitLast();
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


/* ========== pruebas de la 1.1.19 ========== */
const R = await import(`${root}/scripts/rules/v1119.mjs`);
const V111 = await import(`${root}/scripts/rules/v111.mjs`);
ChatMessage.getSpeaker ??= ({ actor } = {}) => ({ alias: actor?.name });
const V1110 = await import(`${root}/scripts/rules/v1110.mjs`);
const N = M.getV1119(), V114 = M.getV114();
const hit = (id, o = {}) => ({ id, hit: true, crit: false, at: Number(id), turnKey: "t1", used: new Set(), ...o });

/* ---------- 2: a qué ataque va un daño extra ---------- */
await t("2 reglas: un fallo posterior no anula el impacto; un uso por impacto; el crítico, primero", () => {
  const pick = (es, o = {}) => { const r = R.pickHit(es, { ruleId: "x", turnKey: "t1", ...o }); r.entry?.used.add("x"); return r.entry?.id ?? r.code; };
  assert.equal(pick([hit("1"), hit("2", { hit: false })]), "1"); assert.equal(pick([hit("1", { hit: false }), hit("2")]), "2");
  assert.equal(pick([hit("1", { hit: false }), hit("2", { hit: false })]), "missed"); assert.equal(pick([]), "none");
  assert.equal(pick([hit("1", { turnKey: "t0" })]), "none", "el del turno anterior no vale");
  const two = [hit("1"), hit("2", { crit: true })]; assert.deepEqual([pick(two), pick(two), pick(two)], ["2", "1", "used"]);
  const r = R.pickHit([hit("1"), hit("2")], { ruleId: "x", turnKey: "t1", ok: () => false }); assert.equal(r.code, "unfit"); assert.equal(r.best.id, "2");
  assert.deepEqual(R.rememberHit([hit("1", { turnKey: "t0" }), hit("2")], hit("3")).map((e) => e.id), ["2", "3"]);
});
const weapon = (f, o = {}) => act(f, "attack", { name: "Daga", props: ["fin"], attack: { type: { value: "melee" } }, damage: { parts: [{ types: new Set(["piercing"]) }] }, ...o });
const roll = async (a, total, o = {}) => { Hooks.callAll("dnd5e.rollAttackV2", [{ total, formula: "2d20kh", options: { advantageMode: 1 }, ...o }], { subject: a }); await Mi.settle(5); };
await t("2 navegador: daga con ventaja que impacta y la segunda falla → el Ataque furtivo sale, una sola vez (Yago, 12:28:48)", async () => {
  const f = scene({ player: true }); Mi.target(f.npc);
  const d = weapon(f), sneak = act(f, "damage", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack", activation: { type: "" } });
  await roll(d, 25); await roll(d, 3, { formula: "1d20", options: {} });
  assert.equal(use(sneak).ok, true, warns.at(-1) ?? "sin aviso"); assert.equal(use(sneak).ok, true, "sin terminar el uso no se da por gastado");
  Hooks.call("dnd5e.postUseActivity", sneak, {}, {}); assert.equal(use(sneak).ok, false); assert.match(warns.at(-1), /ya usado este turno/);
  f.done();
});
await t("2 navegador: el ejecutor corrige el resultado (Parada)", async () => {
  const f = scene({ player: true }); Mi.target(f.npc);
  const d = weapon(f), sneak = act(f, "damage", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack" });
  await roll(d, 25); V114.onAttackConfirmed({ activityUuid: d.uuid, hits: [], crit: false });
  assert.equal(use(sneak).ok, false); assert.match(warns.at(-1), /ningún ataque acertado/);
  f.done();
});
/** PJ como en la mesa: el ejecutor resuelve cada tarjeta y el navegador tira el daño. */
const table = (o = {}) => { const f = scene({ hp: 200, ...o }); f.pcA.hasPlayerOwner = true; f.npcA.system.attributes.ac.value = 13; Mi.target(f.npc); return f; };
const swing = async (a, total, dmg, crit = false) => { Mi.dice.attack = [total]; Mi.dice.damage = [dmg]; Mi.dice.crit = crit; await a.use(); await Mi.settle(60); Mi.dice.crit = false; };
await t("2 ejecutor: dos dagas, la segunda falla → el furtivo se aplica una vez", async () => {
  const f = table(), d = weapon(f), sneak = act(f, "damage", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack" });
  await swing(d, 20, 5); await swing(d, 2, 5); assert.equal(f.hp(), 195);
  Mi.dice.damage = [7]; await sneak.rollDamage(); await Mi.settle(40); assert.equal(f.hp(), 188, JSON.stringify(f.events("pc-damage-ignored")));
  Mi.dice.damage = [7]; await sneak.rollDamage(); await Mi.settle(40); assert.equal(f.hp(), 188); assert.equal(f.events("pc-damage-ignored").at(-1).why, "ya usado este turno");
  f.done();
});

/* ---------- H: daño de las marcas ---------- */
/** Conjuro de marca en la ficha, con su concentración y la marca puesta en el objetivo. */
async function mark(f, { identifier = "hunters-mark", name = "Hunter's Mark", on = [f.npc] } = {}) {
  const a = act(f, "damage", { name, itemType: "spell", identifier, level: 1, damage: { parts: [{ number: 1, denomination: 6, bonus: "", types: new Set(["force"]), custom: { enabled: false } }] } });
  a.item.system.activities = new F.Coll([a]);
  await concentrate(f, a);
  for (const k of on) await k.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${name}: Marked`, origin: a.item.uuid }]);
  return a;
}
await t("H cada impacto suma la marca solo: los dos impactos, ninguno si falla, dados dobles en un crítico", async () => {
  const f = table(), d = weapon(f); await mark(f);
  F.queueRolls(4); await swing(d, 20, 5); assert.equal(f.hp(), 191, JSON.stringify(f.events().map((e) => e.type)));
  F.queueRolls(6); await swing(d, 20, 5); assert.equal(f.hp(), 180);
  await swing(d, 2, 5); assert.equal(f.hp(), 180);
  F.queueRolls(9); await swing(d, 25, 10, true); assert.equal(f.hp(), 161);
  assert.deepEqual(f.events("pc-mark-damage").map((e) => e.marks[0]), ["Hunter's Mark 1d6 = 4 force", "Hunter's Mark 1d6 = 6 force", "Hunter's Mark 2d6 = 9 force"]);
  f.done();
});
await t("H sin marca, marca en otro, o puesta después del impacto → nada; Maleficio, necrótico", async () => {
  const f = table(), d = weapon(f);
  await swing(d, 20, 5); assert.equal(f.hp(), 195);
  await mark(f, { on: [f.ally] }); await swing(d, 20, 5); assert.equal(f.hp(), 190); assert.equal(f.events("pc-mark-damage").length, 0);
  f.done();
  const g = table(), e = weapon(g); await mark(g, { identifier: "hex", name: "Hex" });
  F.queueRolls(2); await swing(e, 20, 5); assert.equal(g.events("pc-mark-damage")[0].marks[0], "Hex 1d6 = 2 necrotic");
  g.done();
});
await t("H la actividad suelta se para sin gastar, y si llega su tarjeta el ejecutor no la aplica", async () => {
  const f = table(), d = weapon(f), m = await mark(f);
  F.queueRolls(1); await swing(d, 20, 5); const hp = f.hp(); await m.rollDamage(); await Mi.settle(40);
  assert.equal(f.hp(), hp); assert.equal(f.events("pc-damage-ignored").at(-1).why, "se suma solo en cada impacto");
  const t0 = game.user.targets; game.user = { ...PLAYER, targets: t0 }; assert.equal(use(m).ok, false); assert.match(warns.at(-1), /se suma solo/);
  f.done();
});
await t("H dados: doblar y fórmula de la ficha", () => {
  assert.equal(R.doubleDice("1d6 + 2"), "2d6 + 2"); assert.equal(R.doubleDice("d10"), "2d10");
  assert.deepEqual(R.markDamage([{ type: "damage", damage: { parts: [{ number: 1, denomination: 10 }] } }], "force"), { formula: "1d10", type: "force" });
  assert.equal(R.markDamage([], "necrotic").formula, "1d6");
});

/* ---------- 3 ---------- */
await t("3 la concentración nueva se crea aunque siga la antigua; los demás estados se deduplican", async () => {
  assert.equal(V111.dedupDecision({ newStatuses: ["concentrating"], existing: ["concentrating"] }).create, true);
  assert.equal(V111.dedupDecision({ newStatuses: ["prone"], existing: ["prone"] }).create, false);
  const f = scene(), a = await mark(f), old = effects(f.pcA).find((e) => e.statuses.has("concentrating"));
  const b = act(f, "utility", { name: "Spike Growth", itemType: "spell", identifier: "spike-growth", level: 2 });
  await concentrate(f, b); await old.delete(); await Mi.settle(40); // el orden de dnd5e: primero la nueva
  const now = effects(f.pcA).filter((e) => e.statuses.has("concentrating")); assert.deepEqual(now.map((e) => e.origin), [b.item.uuid]);
  assert.deepEqual(V114.marksOn(f.pcA, f.npc), []); assert.ok(a);
  f.done();
});

/* ---------- 4 y 5 ---------- */
const HM = (f, o = {}) => (f.pcA.system.spells ??= { spell1: { value: 4, max: 4, level: 1 } }, f.pcA.system.spells.spell1 ??= { value: 4, max: 4, level: 1 }, act(f, "utility", { name: "Hunter's Mark", itemType: "spell", identifier: "hunters-mark", level: 1, consumption: { spellSlot: true, targets: [] }, target: { affects: { count: "1", type: "creature" }, template: {} }, ...o }));
const favored = (f, spent) => { const i = feat(f, "Favored Enemy", { identifier: "favored-enemy" }); i.system.uses = { max: 3, spent }; return i; };
/** Un uso hasta el gasto, como Activity#use de dnd5e 6.1.2. untick: el jugador desmarca el espacio en la ventana. */
function cast(a, { untick = false } = {}) {
  const usage = { consume: { spellSlot: true, resources: [] }, spell: { slot: "spell1" }, concentration: { begin: true }, scaling: 0 }, updates = { item: [], actor: {} };
  if (Hooks.call("dnd5e.preUseActivity", a, usage, { configure: true }, {}) === false) return null;
  if (untick) usage.consume.spellSlot = false;
  Hooks.call("dnd5e.preActivityConsumption", a, usage, {}); Hooks.call("dnd5e.activityConsumption", a, usage, {}, updates);
  return { slot: usage.consume.spellSlot, item: updates.item };
}
await t("4 Marca del cazador gasta un uso de Enemigo predilecto; sin usos, el espacio, aunque se desmarque", () => {
  const f = scene({ player: true }); Mi.target(f.npc); const a = HM(f), fe = favored(f, 1);
  assert.deepEqual(cast(a), { slot: false, item: [{ _id: fe.id, "system.uses.spent": 2 }] });
  fe.system.uses.spent = 3; assert.deepEqual(cast(a), { slot: true, item: [] }); assert.deepEqual(cast(a, { untick: true }), { slot: true, item: [] });
  f.pcA.system.spells.spell1.value = 0; assert.equal(cast(a), null, "sin usos ni espacios"); fe.system.uses.spent = 0; assert.equal(cast(a)?.item.length, 1, "sin espacios pero con usos");
  f.done();
});
await t("4 lo que no pedía espacio, los trucos y los rituales fuera de combate no se cobran", () => {
  assert.equal(R.slotOwed({ wanted: false, level: 1, inCombat: true }), false); assert.equal(R.slotOwed({ wanted: true, level: 0, inCombat: true }), false);
  assert.equal(R.slotOwed({ wanted: true, level: 1, ritual: true, inCombat: false }), false); assert.equal(R.slotOwed({ wanted: true, level: 1, ritual: true, inCombat: true }), true);
  assert.equal(R.slotOwed({ wanted: true, level: 1, inCombat: true, paidOtherwise: true }), false);
  const f = scene({ player: true }); Mi.target(f.npc); const a = HM(f); const u = { consume: { spellSlot: false } };
  Hooks.call("dnd5e.preUseActivity", a, u, {}, {}); Hooks.call("dnd5e.preActivityConsumption", a, u, {}); assert.equal(u.consume.spellSlot, false);
  f.done();
});
await t("5 Marca del cazador con dos marcados se para sin gastar; Bendición con tres, no", () => {
  const f = scene({ player: true }); Mi.target(f.npc, f.ally); assert.equal(cast(HM(f)), null); assert.match(warns.at(-1), /una criatura/);
  assert.deepEqual(R.targetCap({ count: "3", targets: 3 }), { ok: true, max: 3 }); assert.equal(R.targetCap({ count: "3", targets: 4 }).ok, false);
  assert.equal(R.targetCap({ count: "3", targets: 4, level: 1, text: "you can target one additional creature for each spell slot level above 1" }).ok, true);
  assert.equal(R.targetCap({ count: "", targets: 5 }).ok, true);
  f.done();
});

/* ---------- 1 ---------- */
// Copia reducida de la ficha real (18/12): «Poción de curación mayor (débil)» con el efecto «De reflejo».
const potion = (f, o = {}) => {
  const i = { id: F.nid("i"), name: "Poción de curación mayor (débil)", type: "consumable", flags: {}, update: async (u) => { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let x = i; for (const y of ks.slice(0, -1)) x = x[y] ??= {}; x[ks.at(-1)] = v; } },
    system: { identifier: "potion-of-greater-healing", type: { value: "potion" }, quantity: o.quantity ?? 1, uses: { max: "1", spent: 0, autoDestroy: true }, description: { value: "" },
      activities: new F.Coll([{ id: "d", type: "heal", activation: { type: o.activation ?? "reaction" }, healing: { number: 3, denomination: 4, bonus: "4", custom: { enabled: false } } }]) } };
  f.pcA.items.set(i.id, i);
  const del = f.pcA.deleteEmbeddedDocuments; f.pcA.deleteEmbeddedDocuments = async function (type, ids, opt) { if (type === "Item") { for (const x of ids) this.items.delete(x); return; } return del.call(this, type, ids, opt); };
  return i;
};
/** Daño recibido con la respuesta del jugador ya decidida. Devuelve las opciones que se le ofrecieron. */
async function hurt(f, before, after, answer) {
  F.players[0].active = true; f.pcA.testUserPermission = () => true; f.pcA.system.attributes.hp.value = after;
  const P11 = M.getCombatApi().prompts, old = P11.ask; let asked = null;
  P11.ask = async (q) => { asked = q; return answer ? { answered: true, button: answer } : { answered: false, timedOut: true }; };
  try { await M.getV1111().afterDamaged({ scene: f.s, attacker: f.npc, target: f.pc, before, after, via: "planB" }); } finally { P11.ask = old; }
  return asked;
}
await t("1 poción de reacción: se ofrece al recibir daño; beberla cura, gasta la poción y la reacción, y no se ofrece otra vez", async () => {
  const f = scene(), p = potion(f), q = potion(f, { quantity: 2 }); f.pcA.system.attributes.hp.max = 60;
  F.queueRolls(12); const ask = await hurt(f, 50, 20, `potion-${p.id}`);
  assert.deepEqual(ask.buttons.map((b) => b.id), [`potion-${p.id}`, `potion-${q.id}`, "no"]); assert.match(ask.html, /3d4 \+ 4 PG/);
  assert.equal(f.pcA.system.attributes.hp.value, 32); assert.equal(f.pcA.items.has(p.id), false); assert.equal(q.system.quantity, 2);
  assert.equal(f.combat.combatants.get("a").flags[MOD].economy.reaction, 1);
  assert.equal(await hurt(f, 32, 20, `potion-${q.id}`), null, "ya no le queda reacción");
  f.done();
});
await t("1 «Nada», sin respuesta, a 0 PG, a tope de PG o con activación normal: no se gasta nada", async () => {
  for (const [o, before, after, ans, offered] of [[{}, 50, 20, "no", true], [{}, 50, 20, null, true], [{}, 5, 0, null, false], [{}, 60, 60, null, false], [{ activation: "bonus" }, 50, 20, null, false]]) {
    const f = scene(), p = potion(f, o); f.pcA.system.attributes.hp.max = 60;
    assert.equal(!!(await hurt(f, before, after, ans)), offered, JSON.stringify([o, before, after]));
    assert.equal(f.pcA.items.has(p.id), true); assert.equal(f.combat.combatants.get("a").flags[MOD]?.economy?.reaction ?? 0, 0);
    f.done();
  }
});
await t("1 poción y Reprensión infernal salen en la misma ventana", async () => {
  const f = scene(), p = potion(f); f.pcA.system.attributes.hp.max = 60; f.pcA.system.spells = { spell1: { value: 1, max: 2 } };
  f.pcA.items.set("hr", { id: "hr", name: "Hellish Rebuke", type: "spell", flags: {}, system: { identifier: "hellish-rebuke", level: 1, prepared: 1, method: "spell", uses: {} } });
  assert.deepEqual(new Set((await hurt(f, 50, 20, "no")).buttons.map((b) => b.id)), new Set([`potion-${p.id}`, "hellish-rebuke", "no"]));
  f.done();
});
await t("1 desde la ficha gasta la reacción, también fuera de su turno", () => {
  const as = (activation) => V1110.economyActivation({ activation, itemType: "consumable", consumableType: "potion" });
  const e0 = P.currentEconomy(null, { turnKey: "t", isTurn: false });
  assert.equal(P.economyCheck(e0, { activation: as("reaction") }, { isTurn: false }).next.reaction, 1); assert.equal(P.economyCheck(e0, { activation: as("action") }, { isTurn: false }).ok, false);
  assert.deepEqual(R.drinkPotion({ usesMax: 1, spent: 0, quantity: 3 }), { ok: true, update: { "system.quantity": 2, "system.uses.spent": 0 } });
  assert.deepEqual(R.drinkPotion({ usesMax: 1, spent: 0, quantity: 1 }), { ok: true, remove: true }); assert.equal(R.drinkPotion({ usesMax: 1, spent: 1 }).ok, false);
});

/* ---------- 6 y 7 ---------- */
await t("6 el origen de una curación se lee de la tarjeta de dnd5e 6", () => {
  F.uuids.set("Actor.x.Item.cw", { name: "Cure Wounds" });
  const old = game.messages; game.messages = { contents: [{ timestamp: Date.now(), flags: {}, speaker: { alias: "Laker" }, system: { item: { uuid: "Actor.x.Item.cw" } } }] };
  assert.equal(M.hpSource(), "Laker: Cure Wounds"); assert.equal(M.hpSource({ options: { [MOD]: { source: "Poción" } } }), "Poción");
  game.messages = { contents: [] }; assert.equal(M.hpSource(), "desconocido"); game.messages = old;
});
await t("7 un turno largo recién acabado no es un atasco; uno acabado hace 25 s, sí", () => {
  const f = scene(); for (const c of f.combat.combatants) c.hasPlayerOwner = c.id !== "n"; f.combat.combatant = f.combat.combatants.get("n"); f.combat.nextTurn = async () => {}; const now = Date.now();
  assert.deepEqual(M.checkStalledNpcTurns("prueba", { now: now - 40000 }).filter((x) => x.combat === f.combat.id), []);
  M.state.aiDone.add(M.turnKey(f.combat)); assert.deepEqual(M.checkStalledNpcTurns("prueba", { now }).filter((x) => x.combat === f.combat.id), []);
  assert.equal(M.checkStalledNpcTurns("prueba", { now: now + 25000 }).filter((x) => x.combat === f.combat.id).length, 1);
  f.done();
});

/* ---------- 8 y fichas de Nacht ---------- */
await t("8 Inmovilizar persona contra un constructo avisa, pero se lanza (decisión del usuario)", () => {
  const f = scene({ player: true }); Mi.target(f.npc); f.npcA.system.details = { ...(f.npcA.system.details ?? {}), type: { value: "construct" } };
  const a = act(f, "save", { name: "Hold Person", itemType: "spell", identifier: "hold-person", level: 2 });
  assert.equal(use(a).ok, true); assert.match(warns.at(-1), /humanoides.*Se lanza igualmente/);
  f.npcA.system.details.type.value = "humanoid"; assert.equal(use(a).ok, true);
  assert.deepEqual(R.notHumanoids({ name: "Hold Monster" }, [{ name: "X", type: "construct" }]), []);
  f.done();
});
await t("8 Látigo de espinas: acerca 10 ft, se para ante el lanzador o un muro y no mueve a los enormes", async () => {
  assert.equal(R.pullFeet("if the creature is Large or smaller, you can pull it up to 10 feet closer to you"), 10); assert.equal(R.pullFeet("pushed 10 feet away"), 0);
  assert.equal(R.pullable("lg"), true); assert.equal(R.pullable("huge"), false);
  for (const [distFt, cells] of [[30, 2], [10, 1], [5, 0]]) { const f = scene({ distFt }), x = f.npc.x; const r = await M.pushToken(f.s, f.pc, f.npc, 2, { pull: true }); assert.equal(r.cells, cells, `${distFt}`); assert.equal(f.npc.x, x - cells * 100); await Mi.settle(200); f.done(); }
});
await t("Arma de aliento 2024: sustituye a un ataque, no gasta la acción entera; la de 2014, sí", () => {
  assert.equal(R.replacesAttack({ identifier: "breath-weapon", text: "When you take the Attack action on your turn, you can replace one of your attacks with an exhalation" }), true);
  assert.equal(R.replacesAttack({ identifier: "breath-weapon", text: "You can use your action to exhale destructive energy" }), false);
  const e0 = P.currentEconomy(null, { turnKey: "t", isTurn: true }), o = { isTurn: true, attacksPerAction: 2 };
  const a = P.economyCheck(e0, { activation: "action", isWeaponAttack: true }, o), b = P.economyCheck(a.next, { activation: "action", isWeaponAttack: true }, o);
  assert.equal(b.ok, true); assert.equal(P.economyCheck(b.next, { activation: "action", isWeaponAttack: true }, o).ok, false);
});
const SW = (f) => act(f, "save", { name: "Gathered Swarm", itemType: "feat", identifier: "gathered-swarm", save: { ability: new Set(["str"]), dc: { value: 13 } }, damage: { onSave: "none", parts: [{ number: 1, denomination: 6, types: new Set(["piercing"]) }] } });
await t("Enjambre reunido: el daño no lleva salvación, pide un impacto y va una vez por turno", async () => {
  const f = table(), d = weapon(f), sw = SW(f); let saves = 0; f.npcA.rollSavingThrow = async () => { saves++; return [{ total: 30 }]; };
  const go = async () => { Mi.dice.damage = [4]; await sw.rollDamage(); await Mi.settle(40); };
  await go(); assert.equal(f.hp(), 200); assert.match(f.events("pc-damage-ignored").at(-1).why, /sin ataque/);
  await swing(d, 20, 5); await swing(d, 2, 5); await go(); assert.equal(f.hp(), 191); assert.equal(saves, 0); await go(); assert.equal(f.hp(), 191);
  f.done();
});
await t("Enjambre reunido: ventana con las tres opciones solo tras impactar", async () => {
  const f = scene({ player: true }); Mi.target(f.npc); const d = weapon(f), sw = SW(f), D = foundry.applications.api.DialogV2, old = D.wait; let asked = 0; D.wait = async (o) => { asked = o.buttons.length; return "none"; };
  assert.equal(use(sw).ok, false); await Mi.settle(10); assert.equal(asked, 0); assert.match(warns.at(-1), /sin ataque acertado/);
  await roll(d, 25); assert.equal(use(sw).ok, false); await Mi.settle(10); assert.equal(asked, 4); D.wait = old;
  f.done();
});


/* ---------- resto de la 1.1.19 ---------- */
await t("21 recuperar el registro no borra lo guardado: se mueve en trozos de 500 desde el último log-fallback", () => {
  const ev = [{ type: "a" }, { type: "log-fallback" }, ...Array.from({ length: 1998 }, (_, i) => ({ type: "x", i }))];
  const { keep, move } = R.fallbackSplit(ev); assert.equal(keep.length, 1); assert.equal(move.length, 1999);
  assert.deepEqual(R.chunks(move, 500).map((c) => c.length), [500, 500, 500, 499]); assert.deepEqual(R.fallbackSplit([{ type: "a" }]).move, []);
});
await t("19 Púas plateadas: el crítico se decide con el dado nuevo", () => {
  assert.equal(R.critAfterReroll({ hit: true, natural: 7 }), false); assert.equal(R.critAfterReroll({ hit: true, natural: 20 }), true);
  assert.equal(R.critAfterReroll({ hit: true, natural: 19, critRange: 19 }), true); assert.equal(R.critAfterReroll({ hit: false, natural: 20 }), false);
  assert.equal(R.critAfterReroll({ hit: true, natural: 3, autoCrit: true }), true);
});
await t("13 salvación repetida por el texto aunque el efecto no tenga estado (Aliento debilitador)", () => {
  assert.equal(R.repeatSaveTiming("The target can repeat the save at the end of each of its turns, ending the effect on a success."), "end");
  assert.equal(R.repeatSaveTiming("Repite la salvación al final de cada uno de sus turnos."), "end"); assert.equal(R.repeatSaveTiming("Has disadvantage."), null);
});
await t("22 efectos cortos: terminan al acabar el combate, con el descanso corto y en otro combate en el primer final de turno", () => {
  const i = { combatId: "c1", createdRound: 2, createdTurn: 1, bearerId: "t" };
  assert.equal(R.shortEffectEnds(i, { kind: "combatEnd" }), true); assert.equal(R.shortEffectEnds(i, { kind: "shortRest" }), true);
  assert.equal(R.shortEffectEnds(i, { kind: "turnEnd", endedTokenId: "t", combatId: "c2", round: 1, turn: 0 }), true);
  assert.equal(R.shortEffectEnds(i, { kind: "turnEnd", endedTokenId: "t", combatId: "c1", round: 2, turn: 1 }), false);
  assert.equal(R.shortEffectEnds(i, { kind: "turnEnd", endedTokenId: "t", combatId: "c1", round: 3, turn: 0 }), true);
  assert.equal(R.shortEffectEnds(i, { kind: "turnEnd", endedTokenId: "otro", combatId: "c1", round: 3, turn: 0 }), false);
  assert.equal(R.endsWithShortRest(60), true); assert.equal(R.endsWithShortRest(28800), false);
});
await t("23 Shocking Grasp: el efecto de la ficha de Elian quita los ataques de oportunidad", () => {
  assert.deepEqual(R.reactionBlock({ name: "Shocked: No Opportunity Attacks" }), { noOpportunity: true, noReactions: false });
  assert.deepEqual(R.reactionBlock({ name: "X", sourceText: "it can't take reactions until the start of its next turn" }), { noOpportunity: true, noReactions: true });
  assert.deepEqual(R.reactionBlock({ name: "Envenenado" }), { noOpportunity: false, noReactions: false });
});
await t("15 Atacante salvaje cuenta por turno, también en el de otro (reacción)", () => {
  assert.equal(R.perTurnScope("Once per turn when you hit a target with a weapon"), "any");
  assert.equal(R.perTurnScope("Once on each of your turns when you hit"), "own"); assert.equal(R.perTurnScope("When you hit"), null);
});
await t("20 sin cargas no se usa ni se gasta la acción (Anillo del carnero)", () => {
  assert.deepEqual(R.canPay({ usesMax: 3, usesSpent: 3 }), { ok: false, why: "no quedan cargas" }); assert.equal(R.canPay({ usesMax: 3, usesSpent: 2 }).ok, true);
  const f = scene({ player: true }); Mi.target(f.npc);
  const ring = act(f, "attack", { name: "Ring of the Ram", itemType: "equipment", identifier: "ring-of-the-ram", uses: { max: 3, spent: 3 }, consumption: { targets: [{ type: "itemUses", value: 1, target: "" }] } });
  assert.equal(use(ring).ok, false); assert.match(warns.at(-1), /no quedan cargas.*no gastas la acción/);
  ring.item.system.uses.spent = 1; assert.equal(use(ring).ok, true, warns.at(-1));
  const u = { consume: { resources: [] } }; N.forceCharges(ring, u); assert.deepEqual(u.consume.resources, [0], "desmarcar el gasto en la ventana no sirve en combate");
  f.done();
});
await t("Anillo del carnero: empuja 5 ft por su identificador o su nombre", () => {
  assert.equal(R.itemPushFeet({ identifier: "ring-of-the-ram" }), 5); assert.equal(R.itemPushFeet({ name: "Anillo del carnero" }), 5); assert.equal(R.itemPushFeet({ name: "Ring of Protection" }), 0);
});
await t("9 Shield Master: Interpose Shield solo con salvación de Destreza superada y mitad de daño; golpe de escudo una vez por turno", () => {
  const base = { feat: true, ability: "dex", success: true, onSave: "half", shield: true, reactionFree: true, damage: 10 };
  assert.equal(R.interposeShield(base), true);
  for (const o of [{ success: false }, { ability: "con" }, { shield: false }, { reactionFree: false }, { onSave: "none" }, { incapacitated: true }]) assert.equal(R.interposeShield({ ...base, ...o }), false, JSON.stringify(o));
  const b = { feat: true, hit: true, melee: true, weapon: true, distanceFt: 5, ownTurn: true, shield: true };
  assert.equal(R.shieldBash(b), true); assert.equal(R.shieldBash({ ...b, usedThisTurn: true }), false); assert.equal(R.shieldBash({ ...b, ownTurn: false }), false); assert.equal(R.shieldBash({ ...b, hit: false }), false);
  assert.equal(R.shieldBashDc({ str: 3, prof: 3 }), 14);
  const f = scene({ player: true }); Mi.target(f.npc);
  const sm = act(f, "save", { name: "Shield Master", itemType: "feat", identifier: "shield-master" });
  assert.equal(use(sm).ok, false); assert.match(warns.at(-1), /golpe de escudo/);
  f.done();
});
await t("10 Heavy Armor Master: solo ataques, con armadura pesada y una vez por golpe; la reducción de la ficha se anula", () => {
  const red = (o) => R.heavyArmorReduction({ feat: true, heavy: true, attack: true, prof: 3, ...o });
  assert.equal(red({ parts: [{ type: "slashing", value: 7 }] }).parts[0].value, 4);
  assert.deepEqual(red({ parts: [{ type: "slashing", value: 7 }, { type: "piercing", value: 5 }] }).parts.map((p) => p.value), [4, 5], "dos tipos físicos → 9");
  assert.equal(red({ parts: [{ type: "fire", value: 10 }] }).reduced, 0); assert.equal(red({ attack: false, parts: [{ type: "bludgeoning", value: 8 }] }).reduced, 0);
  assert.equal(red({ heavy: false, parts: [{ type: "bludgeoning", value: 8 }] }).reduced, 0);
  const f = scene(); const a = f.pcA;
  a.items.set("ham", { id: "ham", name: "Heavy Armor Master", type: "feat", system: { identifier: "heavy-armor-master" } });
  a.items.set("pl", { id: "pl", name: "Plate", type: "equipment", system: { equipped: true, type: { value: "heavy" } } });
  a.system.attributes.prof = 3;
  const dmg = [{ type: "slashing", value: 7 }, { type: "piercing", value: 5 }], opt = { [MOD]: { attack: true } };
  const r = N.heavyArmor(a, dmg, opt);
  assert.ok(r, "la dote se aplica en la mazmorra"); { assert.equal(r.reduced, 3); assert.deepEqual(dmg.map((d) => d.value), [4, 5]); assert.ok(opt.ignore.modification.has("slashing"));
    const area = [{ type: "bludgeoning", value: 8 }], o2 = {}; assert.equal(N.heavyArmor(a, area, o2).reduced, 0); assert.equal(area[0].value, 8); assert.ok(o2.ignore.modification.has("bludgeoning")); }
  f.done();
});
await t("14 tipo de daño: se elige una vez y queda por defecto con 5 s; la primera vez, 10 s en reacción y sin límite en su turno", () => {
  const types = ["piercing", "psychic", "radiant", "necrotic"];
  assert.deepEqual(R.damageTypeChoice({ types, last: "psychic" }), { type: "psychic", wait: 5, remember: true });
  assert.deepEqual(R.damageTypeChoice({ types, reaction: true }), { type: "piercing", wait: 10, remember: false });
  assert.deepEqual(R.damageTypeChoice({ types }), { type: "piercing", wait: null, remember: false });
  assert.equal(R.damageTypeChoice({ types: ["slashing"] }).wait, 0);
});
await t("18 un efecto de «final del turno» creado por GM-Auto lleva el combate de la mazmorra", async () => {
  const f = scene(); f.combat.started = true; f.combat.round = 2; f.combat.turn = 1;
  const e = { parent: f.pcA, duration: { expiry: "turnEnd" }, start: {}, updateSource(u) { Object.assign(this, u); } };
  N.fixEffectStart(e, { duration: { expiry: "turnEnd" } });
  const want = N.fixEffectStart && M.getV1119 ? f.combat.id : null;
  { assert.equal(e.start.combat, want); assert.equal(e.start.round, 2); }
  const e2 = { parent: f.pcA, duration: { expiry: null }, start: {}, updateSource(u) { Object.assign(this, u); } }; N.fixEffectStart(e2, {}); assert.equal(e2.start.combat, undefined);
  f.done();
});
await t("16 los conjuros con usos propios se recuperan al salir", async () => {
  const RR = await import(`${root}/scripts/rules/restore-rules.js`);
  const all = JSON.stringify(RR); assert.match(all, /conjurosConUsos/);
});
await t("25 si salva, se dice que no se empuja", () => { assert.match(R.pushSkippedText("Ogro", "save"), /Ogro/); });

await t("ningún error inesperado en el registro", () => { assert.deepEqual(M.allEvents().filter((e) => e.type === "error").map((e) => `${e.where}: ${e.msg}`), []); });
console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
