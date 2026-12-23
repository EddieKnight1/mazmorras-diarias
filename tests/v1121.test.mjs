// v1.1.21 (node tests/v1121.test.mjs <ruta del módulo>): los puntos de claude/backlog-1.1.21.md.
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
  // `arena` arranca como GM: los hooks de la economía ya están puestos. En la mesa, estos van antes.
  const pre = Hooks._hooks.get("dnd5e.preUseActivity"), n0 = pre.length;
  M.getV1121().clientInitFirst(); const w = M.getWindows(); w.clientInitFirst(); M.getV1117().clientInitFirst(); M.getV1119().clientInitFirst(); M.getV1119().clientInit(); M.getV1120().clientInitFirst(null); M.getV1121().clientInitStrike();
  pre.unshift(...pre.splice(n0));
  M.getV1121().clientInitLast(); M.getV1120().clientInitLast(); w.clientInitLast();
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



/* ========== pruebas de la 1.1.21 ========== */
const R = await import(`${root}/scripts/rules/v1121.mjs`);
const A = await import(`${root}/scripts/combat/standaside.mjs`);
const I = await import(`${root}/scripts/dungeon/instance.mjs`);
ChatMessage.getSpeaker ??= ({ actor } = {}) => ({ alias: actor?.name });
const W = M.getV1121(), api = () => M.getCombatApi();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
game.users.set(PLAYER.id, PLAYER);
// Red de pega: las peticiones del navegador llegan al ejecutor, como en la mesa.
M.ext.net = { request: async (op, d) => { sent.push(d); if (op !== "dg.combat") return {}; try { return await M.ext.combatRequest(PLAYER.id, d); } catch (e) { return { ok: false, why: e.message }; } }, push() {} };
CONFIG.Dice ??= {};
/** Ventanas: `answers` es una lista de respuestas (acción del botón o función que elige). */
const windowsShown = [];
let answers = [];
foundry.applications.api.DialogV2.wait = async (o) => { windowsShown.push(o); const a = answers.shift(); return typeof a === "function" ? a(o) : a ?? null; };
/** El mismo proceso hace de jugador y de ejecutor: como usuario jugador, `addEvent` no guarda el evento y lo escribe en la consola. */
const loose = [], print = console.log.bind(console);
console.log = (...a) => { const e = a.find((x) => x && typeof x === "object" && x.type && x.t); if (e) loose.push(e); else print(...a); };
/** Turno del jugador, con su economía limpia. */
function table(o = {}) {
  const f = scene({ player: true, ...o });
  f.pcA.system.attributes.movement = { walk: 30, units: "ft" };
  f.pcA.testUserPermission = () => true;
  f.pcA.system.spells = { spell1: { value: 3, max: 4, level: 1 }, spell2: { value: 2, max: 2, level: 2 } };
  const l0 = loose.length, stored = f.events; f.events = (type) => [...stored(type), ...loose.slice(l0).filter((e) => e.type === type)];
  f.cb = f.combat.combatants.get("a");
  f.eco = () => P.currentEconomy(f.cb.getFlag(MOD, "economy"), { turnKey: M.turnKey(f.combat), isTurn: f.combat.combatant.id === "a" });
  f.target = (...ts) => { game.user.targets = new Set(ts.map((x) => ({ document: x, name: x.name, id: x.id }))); };
  globalThis.canvas.tokens.setTargets = (ids) => f.target(...ids.map((i) => f.s.tokens.get(i)));
  f.target(f.npc);
  f.extra = (name, distFt = 5) => { const x = F.mkToken(f.s, live(F.mkActor({ name, hp: 100, max: 100, ac: 13 })), { c: 5, r: 4 }); x.documentName = "Token"; x.x = f.pc.x; x.y = x._source.y = f.pc.y - (distFt / 5) * 100;
    f.combat.combatants.set(x.id, F.mkCombatant({ id: x.id, tokenId: x.id, token: x, actor: x.actor, name })); return x; };
  windowsShown.length = 0; answers = []; warns.length = 0;
  Mi.dice.crit = false;
  return f;
}
const sword = (f, o = {}) => act(f, "attack", { name: "Espada solar", activation: { type: "action" }, attack: { type: { value: "melee", classification: "weapon" } }, ...o });
/** Ataque completo: usar, tirar y resolver. Devuelve la configuración de la tirada, o null si no llegó a tirar. */
async function attack(a, { total = 20, crit = false } = {}) { const n0 = a.attacksRolled ?? 0; Mi.dice.attack = [total]; Mi.dice.crit = crit; await a.use(); await wait(90); return (a.attacksRolled ?? 0) > n0 ? a.lastAttackConfig : null; }
const damage = async (a, n = 8, crit = false) => { Mi.dice.damage = [n]; await a.rollDamage({ isCritical: crit }); await wait(40); };

/* ---------- 1 ---------- */
const mistySetup = (f) => {
  const misty = act(f, "utility", { name: "Misty Step", itemType: "spell", level: 2, identifier: "misty-step", activation: { type: "bonus" }, uses: { max: 1, spent: 0 }, consumption: { targets: [{ type: "itemUses" }] } });
  misty.item.system.description.value = "Briefly surrounded by silvery mist, you teleport up to 30 feet to an unoccupied space you can see.";
  const steps = act(f, "utility", { name: "Taunting Step", itemType: "feat", identifier: "steps-of-the-fey" });
  steps.item.name = "Steps of the Fey";
  return { misty, steps };
};
await t("1 caso del 22/12: Taunting Step sin Misty Step se para sin gastar nada y ofrece lanzarlo; con él, funciona", async () => {
  const f = table(), { misty, steps } = mistySetup(f);
  answers = ["cancel"];
  assert.equal(use(steps).ok, false); await wait(5);
  assert.match(windowsShown[0].content, /Misty Step/); assert.deepEqual(f.eco(), P.freshEconomy(M.turnKey(f.combat)));
  // Aceptar: lanza el conjuro y ofrece elegir el efecto.
  let cast = 0; const u0 = misty.use.bind(misty); misty.use = (...x) => { cast++; return u0(...x); };
  answers = ["cast", "none"];
  use(steps); await wait(120);
  assert.equal(cast, 1); assert.equal(f.eco().bonus, 1); assert.equal(f.eco().teleport?.ft, 30); assert.equal(f.eco().mistyCast, true);
  assert.match(windowsShown.at(-1).content, /antes de mover/);
  assert.equal(use(steps).ok, true, "ya lanzado: se puede");
  await steps.use(); await wait(20);
  assert.equal(f.eco().stepRiderUsed, true); assert.equal(use(steps).ok, false, "uno por lanzamiento"); assert.match(warns.at(-1), /ya has elegido/);
  f.done();
});
await t("1 al lanzar Misty Step: elegir Taunting marca a los que están a 5 ft; sin Steps of the Fey no pregunta", async () => {
  const f = table(), { misty } = mistySetup(f), far = f.extra("Lejano", 20);
  answers = ["r0"]; f.target(f.npc, far);
  await misty.use(); await wait(140);
  assert.deepEqual([...game.user.targets].map((x) => x.id), [f.npc.id]); assert.equal(f.eco().stepRiderUsed, true);
  f.done();
  const g = table(), only = act(g, "utility", { name: "Misty Step", itemType: "spell", level: 2, identifier: "misty-step", activation: { type: "bonus" } });
  await only.use(); await wait(90); assert.equal(windowsShown.length, 0); g.done();
});
async function step(f, dx, { free = false } = {}) {
  const from = { x: f.pc.x, y: f.pc.y }, to = { x: f.pc.x + (dx / 5) * 100, y: f.pc.y }, o = free ? { movement: { [f.pc.id]: { waypoints: [{ ...to, action: "blink" }] } } } : {};
  const v = api().movementCheck(f.pc, to, o);
  if (v?.block) return v;
  await api().movementRecord(f.pc, to, o, "p1");
  Object.assign(f.pc, to); Object.assign(f.pc._source, to);
  const u = game.user; game.user = F.gmUser; await M.oaAgainstPc(f.pc, from, o[MOD] ? { [MOD]: o[MOD] } : {}); game.user = u;
  return v;
}
const claw = (f) => { const a = Mi.activity(f.npcA, { type: "attack", name: "Garra" }); a.item.system.equipped = true; Mi.dice.attack = [5, 5, 5]; return a; };
const zephyr = (f) => { const a = act(f, "damage", { name: "Zephyr Strike", itemType: "spell", level: 1, identifier: "zephyr-strike", activation: { type: "special" }, consumption: { spellSlot: true, targets: [] }, damageType: "force" }); a.item.system.activation = { type: "bonus" }; return a; };
const lit = async (f) => { const z = zephyr(f); await concentrate(f, z); return z; };
await t("1 teletransporte: un lanzamiento cubre sus dos movimientos; andar después provoca y cuenta; 35 ft se avisa", async () => {
  const f = table(); claw(f);
  const grant = () => f.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(f.combat)), teleportFt: 30, teleport: { ft: 30, x: f.pc.x, y: f.pc.y, movedAt: null }, mistyCast: true });
  await grant();
  await step(f, -5); await step(f, -20);
  assert.equal(f.events("ai-oa").length, 0, "ninguno de los dos tramos"); assert.equal(f.eco().moveFt || 0, 0);
  f.pc.x = f.pc._source.x = f.npc.x - 100; await wait(5);
  const e = f.eco(); await f.cb.setFlag(MOD, "economy", { ...e, teleport: { ...e.teleport, movedAt: Date.now() - R.TELEPORT_WINDOW_MS - 3000 } });
  await step(f, -20);
  assert.equal(f.events("ai-oa").length, 1, "andando, sí"); assert.equal(f.eco().moveFt, 20);
  f.done();
  const g = table(); claw(g); await g.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(g.combat)), teleportFt: 30, teleport: { ft: 30, x: g.pc.x, y: g.pc.y, movedAt: null } });
  const v = await step(g, -35, { free: true });
  assert.equal(v?.block, true); assert.match(v.why, /30 ft/); assert.equal(g.events("ai-oa").length, 0); g.done();
});
await t("1 el permiso, los destrabes y lo de céfiro no pasan al turno siguiente", async () => {
  const f = table(); await f.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(f.combat)), disengaged: true, teleportFt: 30, speedBonusFt: 30, mistyCast: true });
  f.combat.round = 2; const e = f.eco();
  for (const k of ["disengaged", "teleportFt", "speedBonusFt", "mistyCast"]) assert.ok(k in e && !e[k], k);
  f.done();
});

/* ---------- 2 y 3 ---------- */
async function reaction({ feature, reroll, status = null }) {
  const f = scene(); game.user = F.gmUser;
  const a = Mi.activity(f.npcA, { type: "attack", name: "Garra" }), roll0 = a.rollAttack.bind(a);
  a.rollAttack = async (...x) => { const r = await roll0(...x); r[0].d20 = { total: 20 }; return r; };
  Mi.dice.attack = [27]; Mi.dice.crit = true; Mi.dice.damage = [9]; f.pcA.system.attributes.ac.value = 12;
  f.ally.x = f.ally._source.x = f.pc.x; f.ally.y = f.ally._source.y = f.pc.y + 100;
  f.allyA.testUserPermission = () => true; f.allyA.ownership = { u1: 3 };
  f.allyA.items.set("it1", { id: "it1", type: feature === "silvery-barbs" ? "spell" : "feat", name: feature, flags: {}, system: { identifier: feature, level: 1, prepared: 1, method: "spell", uses: { max: "", spent: 0 } }, async update() {} });
  f.allyA.items.set("bi", { id: "bi", type: "feat", name: "Bardic Inspiration", flags: {}, system: { identifier: "bardic-inspiration", uses: { max: 3, spent: 0, value: 3 } }, async update() {} });
  f.allyA.system.spells = { spell1: { value: 3, max: 4, level: 1 } };
  if (status) f.pcA.statuses.add(status);
  const p = api().prompts, old = p.ask; let html = "";
  p.ask = async (o) => { if (o.kind === "reaction11") html = `${o.title} ${o.html} ${JSON.stringify(o.buttons)}`; return { answered: true, button: o.kind === "reaction11" ? feature : "no", ms: 1 }; };
  F.queueRolls(reroll); const c0 = F.chat.length;
  let crit; const dmg0 = a.rollDamage.bind(a); a.rollDamage = async (c, ...x) => { crit = c.isCritical; return dmg0(c, ...x); };
  await M.doAttack(f.s, f.npc, f.pc, { activity: a, label: "Garra", name: "Garra", mode: "melee", reachFt: 5 });
  p.ask = old; const said = F.chat.slice(c0).map((c) => c.content ?? "").join(" ");
  f.done();
  return { crit: !!crit, html, said };
}
await t("2 Palabras cortantes contra un 20 natural: la ventana y el chat dicen que sigue siendo crítico", async () => {
  const r = await reaction({ feature: "cutting-words", reroll: 4 });
  assert.equal(r.crit, true); assert.match(r.html, /crítico/); assert.match(r.html, /No quita el crítico/); assert.match(r.said, /sigue siendo crítico: 20 natural/);
});
await t("2 Púas plateadas: 20 → 7 deja de ser crítico; 20 → 20, no", async () => {
  const r = await reaction({ feature: "silvery-barbs", reroll: 7 });
  assert.equal(r.crit, false); assert.match(r.html, /Si no sale otro 20/); assert.match(r.said, /ya no es crítico/);
  assert.equal((await reaction({ feature: "silvery-barbs", reroll: 20 })).crit, true);
});
await t("3 paralizado a 5 ft: Púas baja el 20 a 7, sigue impactando y sigue siendo crítico", async () => {
  const r = await reaction({ feature: "silvery-barbs", reroll: 7, status: "paralyzed" });
  assert.equal(r.crit, true); assert.match(r.said, /paralizado o inconsciente/);
});

/* ---------- 4 ---------- */
await t("4 poción de reacción: si el Taller ofrece applyConsumption se llama una vez con quien bebe; si no, queda anotado", async () => {
  const f = scene(), it = { id: "p1", name: "Poción", flags: { "taller-elaboracion-pociones": { onConsume: { x: 1 } } } }, calls = [];
  game.modules.set("taller-elaboracion-pociones", { id: "taller-elaboracion-pociones", active: true, api: { applyConsumption: async (i, a) => { calls.push([i.id, a.name]); } } });
  assert.equal(await W.potionExtras(f.pcA, it), true); assert.deepEqual(calls, [["p1", "Héroe"]]);
  assert.equal(await W.potionExtras(f.pcA, { id: "p2", flags: {} }), null, "una poción normal no llama"); assert.equal(calls.length, 1);
  game.modules.set("taller-elaboracion-pociones", { id: "taller-elaboracion-pociones", active: true, api: {} });
  assert.equal(await W.potionExtras(f.pcA, it), false); assert.equal(f.events("potion-extras-skipped").length, 1);
  game.modules.delete("taller-elaboracion-pociones"); f.done();
});

/* ---------- 5 ---------- */
const markSpell = (f, { identifier = "hex", name = "Hex", type = "necrotic", actor = f.pcA } = {}) => { const a = act(f, "utility", { name, itemType: "spell", level: 1, identifier, actor }); a.item.system.activities.set("d", { id: "d", type: "damage", damage: { parts: [{ number: 1, denomination: 6, types: new Set([type]) }] } }); return a; };
const putMark = (f, item, extra = {}) => f.npcA.createEmbeddedDocuments("ActiveEffect", [{ name: "Marca", origin: item.uuid, ...extra }]);
await t("5 caso del 22/12: Hex lanzado con una copia y movido con la otra → 1d6 en el golpe, 2d6 en crítico, una vez", async () => {
  for (const [identifier, name] of [["hex", "Hex"], ["hunters-mark", "Hunter's Mark"]]) for (const swap of [false, true]) {
    const f = table(), a = markSpell(f, { identifier, name }), b = markSpell(f, { identifier, name }), s = sword(f);
    await concentrate(f, swap ? b : a); await putMark(f, (swap ? a : b).item);
    assert.ok(await attack(s, { total: 25 })); F.queueRolls(4); await damage(s, 8);
    assert.equal(f.hp(), 100 - 12); assert.match(f.events("pc-mark-damage")[0].marks[0], /1d6/);
    f.cb.flags = {}; assert.ok(await attack(s, { total: 25, crit: true })); F.queueRolls(7); await damage(s, 10, true);
    assert.equal(f.hp(), 88 - 17); assert.match(f.events("pc-mark-damage")[1].marks[0], /2d6/); assert.equal(f.events("pc-mark-damage").length, 2);
    f.done();
  }
});
await t("5 sin concentración o con la marca de otro PJ no hay daño, y queda escrito por qué", async () => {
  const f = table(), a = markSpell(f), s = sword(f); await putMark(f, a.item);
  await attack(s, { total: 25 }); await damage(s, 8); assert.equal(f.hp(), 92); assert.equal(f.events("pc-mark-skip").length, 1); assert.match(f.events("pc-mark-skip")[0].why, /concentr/); f.done();
  const g = table(), other = markSpell(g, { actor: g.allyA }), own = markSpell(g), s2 = sword(g); await concentrate(g, own); await concentrate(g, other, g.allyA); await putMark(g, other.item);
  await attack(s2, { total: 25 }); await damage(s2, 8); assert.equal(g.hp(), 92); g.done();
});

/* ---------- 6 ---------- */
/** nextTurn con el comportamiento del log: mientras el muerto se está ocultando, el turno vuelve a él. */
function liveTurns(f, order) {
  let i = order.indexOf(f.combat.combatant.id);
  const go = (to) => { i = to; f.combat.combatant = f.combat.combatants.get(order[i]); f.combat.turn = i; M.noteTurnChange(f.combat, { turn: i }, game.user.id); };
  f.combat.nextTurn = async () => { let k = i; do { k = (k + 1) % order.length; if (k === 0) f.combat.round += 1; } while (f.combat.combatants.get(order[k]).defeated); go(k); };
  f.go = (id) => go(order.indexOf(id));
}
await t("6 una criatura muere en su turno: se termina de marcar antes de pasar, y el turno no vuelve a ella", async () => {
  const f = scene(), x = F.mkCombatant({ id: "x", tokenId: "tx", name: "Gladiador A", token: null }); game.user = F.gmUser; f.combat.combatants.set("x", x);
  f.combat.combatant = f.combat.combatants.get("n"); f.combat.turn = 1; liveTurns(f, ["a", "n", "x", "b"]);
  const n = f.combat.combatants.get("n"), order = [];
  n.update = async function (u) { await wait(40); Object.assign(this, u); order.push(`marca ${Object.keys(u)[0]}`); };
  const nt = f.combat.nextTurn; f.combat.nextTurn = async () => { order.push("pasa"); await nt(); };
  f.npcA.system.attributes.hp.value = 0; f.npcA.toggleStatusEffect = async (s) => { f.npcA.statuses.add(s); }; f.npc.update = async (u) => { f.npc.hidden = true; (f.npc.flags ??= {})[MOD] = { deadHidden: true }; };
  const key = M.turnKey(f.combat), dying = M.markDefeated(f.npc);
  assert.equal(await M.passTurnIf(f.combat, key, "derrotado"), true); await dying;
  assert.ok(order.indexOf("pasa") > order.indexOf("marca defeated"), order.join(", ")); assert.equal(order.at(-1), "pasa"); assert.equal(f.combat.combatant.id, "x");
  f.done();
});
await t("6 si aun así vuelve al muerto se corrige en el acto; si lo mueve un GM a mano, se respeta", async () => {
  const f = scene(); game.user = F.gmUser; f.combat.combatant = f.combat.combatants.get("n"); f.combat.turn = 1; liveTurns(f, ["a", "n", "b"]);
  const n = f.combat.combatants.get("n"); M.noteTurnChange(f.combat, {}, game.user.id);
  await M.passTurnIf(f.combat, M.turnKey(f.combat), "derrotado"); assert.equal(f.combat.combatant.id, "b");
  n.defeated = true; f.npcA.system.attributes.hp.value = 0; f.go("n"); await wait(30);
  assert.equal(f.combat.combatant.id, "b"); assert.equal(f.events("combat-turn-slip").length, 1);
  f.combat.combatant = n; f.combat.turn = 1; M.noteTurnChange(f.combat, {}, "otro-gm"); await wait(30);
  assert.equal(f.combat.combatant.id, "n", "decisión de un GM"); f.done();
});
await t("6 un turno abortado sin mover ni atacar se vuelve a jugar una vez; si ya actuó, no", () => {
  assert.equal(R.replayTurn({ result: "abortado" }), true); assert.equal(R.replayTurn({ result: "abortado", acted: true }), false);
  assert.equal(R.replayTurn({ result: "abortado", replays: 1 }), false); assert.equal(R.replayTurn({ result: "impacta" }), false);
});

await t("6 caso del Gladiador A: el turno vuelve al muerto mientras empieza; cuando regresa, juega", async () => {
  const f = scene(); game.user = F.gmUser; claw(f).item.system.actionType = "mwak";
  const n = f.combat.combatants.get("n"), b = f.combat.combatants.get("b"); f.combat.combatant = n; f.combat.turn = 1; f.combat.nextTurn = async () => { f.combat.combatant = b; };
  const key = M.turnKey(f.combat), sf = f.combat.setFlag; let first = true;
  f.combat.setFlag = async function (m, k, v) { const r = await sf?.call(this, m, k, v); if (k === "aiTurn" && first) { first = false; f.combat.combatant = b; } return r; };
  await M.driveTurn(f.combat, "prueba");
  assert.equal(f.events("ai-turn-end")[0].result, "abortado"); assert.equal(f.events("ai-turn-replay").length, 1); assert.equal(f.events("ai-turn-passed").length, 0);
  f.combat.combatant = n; assert.equal(M.turnKey(f.combat), key); await M.driveTurn(f.combat, "vuelve");
  const ends = f.events("ai-turn-end"); assert.equal(ends.length, 2); assert.notEqual(ends[1].result, "abortado"); assert.equal(f.events("ai-turn-passed").length, 1); assert.equal(f.events("ai-turn-resumed").length, 0);
  f.done();
});
await t("7 lanzarlo con otra concentración: la marca que dependía de ella se va", async () => {
  const f = table(), hm = markSpell(f, { identifier: "hunters-mark", name: "Hunter's Mark" }), c = await concentrate(f, hm); await putMark(f, hm.item, { flags: { [MOD]: { concOf: c.uuid, applied: "x" } } });
  assert.equal(M.getV114().marksOn(f.pcA, f.npc).length, 1); await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [c.id]); await lit(f); await wait(40);
  assert.equal(M.getV114().marksOn(f.pcA, f.npc).length, 0); assert.equal(effects(f.npcA).length, 0); f.done();
});

/* ---------- 7 ---------- */
await t("7 caso de Nacht: lanzarlo tras impactar no hace daño y gasta la acción adicional; repetirlo se para", async () => {
  const f = table(), s = sword(f), z = zephyr(f);
  await attack(s, { total: 25 }); await damage(s, 8);
  await z.use(); await wait(40);
  assert.equal(f.hp(), 92, "sin daño"); assert.equal(f.eco().bonus, 1); assert.equal(z.damageMessages, undefined);
  await concentrate(f, z); assert.equal(use(z).ok, false, "ya activo");
  f.done();
  const g = table(), y = zephyr(g); await g.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(g.combat)), bonus: 1 }); assert.equal(use(y).ok, false, "acción adicional gastada"); g.done();
});
await t("7 mientras dura no se provoca; sin concentración, sí", async () => {
  const f = table(); claw(f); await lit(f); await step(f, -20);
  assert.equal(f.events("ai-oa").length, 0); assert.match(f.events("ai-oa-skip")[0].why, /Zephyr/); f.done();
  const g = table(); claw(g); zephyr(g); await step(g, -20); assert.equal(g.events("ai-oa").length, 1); g.done();
});
await t("7 Usarlo e impactar: ventaja, 1d8 una vez y +30 ft; ya no se ofrece más y sigue sin provocar", async () => {
  const f = table(), s = sword(f); await lit(f); answers = ["yes"];
  const cfg = await attack(s, { total: 25 }); assert.equal(cfg.advantage, true); assert.match(windowsShown[0].content, /1d8/);
  assert.equal(f.eco().speedBonusFt, 30); F.queueRolls(5); await damage(s, 8); assert.equal(f.hp(), 87);
  assert.equal(f.events("pc-zephyr").filter((e) => e.phase === "usado").length, 1);
  await f.cb.setFlag(MOD, "economy", { ...f.eco(), actions: 0, attacks: 0, attackAction: false });
  const c2 = await attack(s, { total: 25 }); assert.equal(windowsShown.length, 1, "gastado: no pregunta"); assert.ok(!c2.advantage); await damage(s, 8); assert.equal(f.hp(), 79);
  assert.ok(W.noProvoke(f.pc)); f.done();
});
await t("7 fallar: sin 1d8 pero con +30 ft; crítico: 2d8", async () => {
  const f = table(), s = sword(f); await lit(f); answers = ["yes"]; await attack(s, { total: 5 }); await damage(s, 8);
  assert.equal(f.hp(), 100); assert.equal(f.eco().speedBonusFt, 30); f.done();
  const g = table(), s2 = sword(g); await lit(g); answers = ["yes"]; await attack(s2, { total: 25, crit: true }); F.queueRolls(9); await damage(s2, 10, true);
  assert.equal(g.hp(), 81); assert.match(g.events("pc-mark-damage")[0].marks[0], /2d8/); g.done();
});
await t("7 Guardarlo o cerrar la ventana: ataque normal y se vuelve a ofrecer; en conjuros, fuera de su turno o sin tirar, no se gasta", async () => {
  const f = table(), s = sword(f); await lit(f); answers = ["no", null];
  const c = await attack(s, { total: 25 }); assert.ok(c && !c.advantage); assert.equal(f.eco().speedBonusFt || 0, 0);
  f.combat.round = 2; assert.ok(await attack(s, { total: 5 })); assert.equal(windowsShown.length, 2); assert.equal(W.zephyrOf(f.pcA).spent, false);
  f.combat.round = 3; const ray = act(f, "attack", { name: "Rayo", itemType: "spell", level: 0, attack: { type: { value: "ranged", classification: "spell" } } }); await attack(ray); assert.equal(windowsShown.length, 2, "conjuro");
  f.combat.round = 4; f.combat.combatant = f.combat.combatants.get("n"); W.onPreUseStrike(s); assert.equal(windowsShown.length, 2, "fuera de su turno");
  f.combat.combatant = f.cb; s.rollAttack = async () => null; answers = ["yes"]; await s.use(); await wait(60); assert.equal(W.zephyrOf(f.pcA).spent, false, "sin tirada no se gasta"); assert.equal(f.eco().speedBonusFt || 0, 0);
  f.done();
});
await t("7 +30 ft: correr antes da 90 y después 120; el límite del turno los cuenta y se acaban con el turno", async () => {
  assert.equal(R.moveLimit({ speed: 30, dash: 1, bonusFt: 30, bonusDash: 0 }), 90); assert.equal(R.moveLimit({ speed: 30, dash: 1, bonusFt: 30, bonusDash: 1 }), 120);
  F.setSetting("movementMode", "strict");
  const f = table(); await f.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(f.combat)), moveFt: 30, speedBonusFt: 30 });
  assert.ok(!api().movementCheck(f.pc, { x: f.pc.x - 500, y: f.pc.y }, {})?.block, "25 ft más");
  await f.cb.setFlag(MOD, "economy", { ...P.freshEconomy(M.turnKey(f.combat)), moveFt: 30 }); assert.equal(api().movementCheck(f.pc, { x: f.pc.x - 500, y: f.pc.y }, {})?.block, true);
  F.setSetting("movementMode", "soft"); f.done();
});
await t("7 avisa si algo anula la ventaja, y un mensaje falso no la da dos veces", async () => {
  const f = table(), s = sword(f); await lit(f); f.pcA.statuses.add("poisoned"); answers = ["no"]; await attack(s);
  assert.match(windowsShown[0].content, /desventaja/); f.pcA.statuses.delete("poisoned");
  const msg = { flags: { [MOD]: { zephyr: true } } };
  assert.ok(await W.strike(msg, f.pcA, f.pc, s)); assert.equal(await W.strike(msg, f.pcA, f.pc, s), null); assert.equal(f.eco().speedBonusFt, 30); f.done();
});
await t("7 economía: un conjuro cobra al menos su tiempo de lanzamiento", () => {
  assert.equal(R.castActivation({ itemType: "spell", level: 1, activityActivation: "special", itemActivation: "bonus", casts: true }), "bonus");
  assert.equal(R.castActivation({ itemType: "spell", level: 1, activityActivation: "special", itemActivation: "bonus", casts: false }), "special");
  assert.equal(R.castActivation({ itemType: "feat", level: 0, activityActivation: "", itemActivation: "bonus", casts: true }), "");
});

/* ---------- 8 ---------- */
await t("8 dos marcados: pregunta a quién, un solo impacto; con uno no pregunta; cerrar no gasta nada", async () => {
  const f = table(), s = sword(f), d = f.extra("Gladiador D"); f.target(d, f.npc);
  answers = [null]; assert.equal(await attack(s), null); assert.equal(f.eco().actions || 0, 0); assert.match(windowsShown[0].window.title, /a quién/);
  answers = [f.npc.id]; assert.ok(await attack(s, { total: 25 })); await damage(s, 12);
  assert.equal(f.hp(), 88); assert.equal(d.actor.system.attributes.hp.value, 100); assert.equal(f.events("pc-attack").length, 1);
  f.combat.round = 2; await attack(s); assert.equal(windowsShown.length, 2, "ya hay uno"); f.done();
});
await t("8 si solo uno está al alcance se elige solo; un ataque con varios objetivos en sus datos no se recorta", async () => {
  const f = table(), s = sword(f), far = f.extra("Lejano", 30); f.target(far, f.npc);
  assert.ok(await attack(s, { total: 25 })); assert.equal(windowsShown.length, 0); assert.deepEqual(f.events("pc-attack").map((e) => e.target), [f.npc.name]); f.done();
  const g = table(), y = g.extra("Otro"), multi = sword(g, { target: { affects: { count: 2, type: "creature" } } }); g.target(g.npc, y); await attack(multi, { total: 25 });
  assert.equal(windowsShown.length, 0); assert.equal(g.events("pc-attack").length, 2); g.done();
});
await t("8 red de seguridad: un navegador antiguo manda dos objetivos y el ejecutor resuelve solo el primero", async () => {
  const f = table(), s = sword(f), d = f.extra("Gladiador D"); f.target(f.npc, d); Mi.dice.attack = [25];
  await s.rollAttack(); await wait(40); assert.equal(f.events("pc-attack").length, 1); assert.deepEqual(f.events("pc-attack-extra-target")[0].dropped, ["Gladiador D"]);
  await damage(s, 12); assert.equal(f.hp(), 88); assert.equal(d.actor.system.attributes.hp.value, 100); f.done();
});

/* ---------- 9 ---------- */
await t("9 CAT, Cauldron y Gambit's: dentro no actúan; fuera, como siempre; sin ellos, nada cambia", async () => {
  assert.deepEqual(A.installStandaside({ MOD }).missing, [], "ausentes: nada que apartar");
  const ran = [];
  class CatEvent { constructor(d) { Object.assign(this, d); } async run({ multiResult = false } = {}) { ran.push(this.actor.name); return multiResult ? [true] : true; } runSync({ multiResult = false } = {}) { ran.push(`${this.actor.name} sync`); return multiResult ? [true] : true; } }
  class RegionEvent extends CatEvent { async run() { ran.push(`región ${this.regions[0].name}`); } }
  class CombatEvent extends CatEvent {}
  globalThis.cat = { lib: { Events: { CatEvent, RegionEvent, CombatEvent } } }; const made = [];
  game.gps = { enableOpportunityAttack: async (c, e) => { made.push(e); } };
  for (const id of ["cat", "gambits-premades", "chris-premades"]) game.modules.set(id, { id, active: true, version: "9.9" });
  const f = scene(), out = { name: "Campaña", isToken: false }, camp = F.mkActor({ name: "Campaña", type: "character", owner: true }), outScene = { id: "zz", flags: {}, getFlag: () => null, tokens: [] };
  const st = A.installStandaside({ MOD }); assert.deepEqual(st.missing, []); assert.equal(st.summary().modules.cat, "9.9");
  assert.equal(await new CombatEvent({ actor: f.pcA }).run(), undefined); assert.deepEqual(await new CombatEvent({ actor: f.pcA }).run({ multiResult: true }), []);
  assert.equal(new CombatEvent({ actor: f.pcA }).runSync(), undefined); assert.deepEqual(new CombatEvent({ actor: f.pcA }).runSync({ multiResult: true }), []);
  await new RegionEvent({ regions: [{ name: "dentro", parent: f.s }] }).run(); assert.deepEqual(ran, []);
  assert.equal(await new CombatEvent({ actor: camp }).run(), true); assert.equal(new CombatEvent({ actor: camp }).runSync(), true); await new RegionEvent({ regions: [{ name: "fuera", parent: outScene }] }).run();
  assert.deepEqual(ran, ["Campaña", "Campaña sync", "región fuera"]);
  await game.gps.enableOpportunityAttack(f.combat, "startCombat"); await game.gps.enableOpportunityAttack({ documentName: "Combatant", parent: f.combat }, "enterCombat"); assert.deepEqual(made, []);
  const other = { id: "o", getFlag: () => null, flags: {}, combatants: [] }; await game.gps.enableOpportunityAttack(other, "startCombat"); await game.gps.enableOpportunityAttack({ documentName: "Combatant", parent: other }, "enterCombat"); assert.deepEqual(made, ["startCombat", "enterCombat"]);
  A.installStandaside({ MOD }); await new CombatEvent({ actor: camp }).run(); assert.equal(ran.length, 4, "no se envuelve dos veces");
  void out; f.done();
});
await t("9 aviso de legendarias de CAT: nuestro combate no se detiene; el de la campaña, sí", async () => {
  await game.settings.set("cat", "legendaryActionsPrompt", true);
  let asked = 0; Hooks.on("preUpdateCombat", (c, u, o) => { if (o.direction !== 1) return undefined; const s = c.flags.cat?.legendaryActions; if (s?.round === c.current.round && s?.turn === c.current.turn && s.prompted) return undefined; asked++; return false; });
  const f = scene(); f.combat.current = { round: 1, turn: 0 };
  assert.equal(Hooks.call("preUpdateCombat", f.combat, { turn: 1 }, { direction: 1 }), true); assert.equal(asked, 0);
  assert.equal(Hooks.call("preUpdateCombat", { flags: {}, getFlag: () => null, current: { round: 1, turn: 0 } }, { turn: 1 }, { direction: 1 }), false); assert.equal(asked, 1);
  await game.settings.set("cat", "legendaryActionsPrompt", false); f.done();
});
await t("9 versión sin los puntos de enganche: avisa y sigue; auras apagadas solo en la instancia", () => {
  const old = globalThis.cat; globalThis.cat = { lib: {} }; const st = A.installStandaside({ MOD }); assert.deepEqual(st.missing, ["cat:run", "cat:runSync", "cat:regiones"]); assert.match(warns.at(-1), /CAT 9\.9/);
  globalThis.cat = old;
  const src = { flags: { cat: { x: 1 } }, name: "P" }, o = { mod: MOD, newId: "n", name: "I", runId: "r", templateId: "t" };
  assert.deepEqual(I.buildInstanceData(src, { ...o, catAuras: true }).data.flags.cat, { x: 1, disableAuras: true }); assert.deepEqual(src.flags.cat, { x: 1 }); assert.deepEqual(I.buildInstanceData(src, o).data.flags.cat, { x: 1 });
  for (const id of ["cat", "gambits-premades", "chris-premades"]) game.modules.delete(id); delete globalThis.cat; delete game.gps;
});
await t("9 el objeto que añade «addActions» no saca a una criatura del combate", async () => {
  const { auditActor } = await import(`${root}/scripts/rules/v1112.mjs`);
  const it = (identifier) => ({ _id: "1", type: "feat", name: "X", system: { identifier, activities: { a: { type: "summon", activation: { type: "action" } } } } });
  assert.equal(auditActor({ name: "N", items: [it("generic-actions")] }).playable, true); assert.equal(auditActor({ name: "N", items: [it("otra")] }).playable, false);
});

/* ---------- 10 ---------- */
// Los mismos datos que traen los objetos 2024 de Cauldron (f89f182): actividades de utilidad, sin daño ni efectos.
const CPR = { cat: { automation: { source: "chris-premades", version: "1" }, macros: { x: ["y"] } } };
function cprMark(f, identifier, name) {
  const cast = act(f, "utility", { name, itemType: "spell", level: 1, identifier, activation: { type: "bonus" }, consumption: { spellSlot: true, targets: [] } }); cast.name = "Cast"; cast.item.flags = structuredClone(CPR);
  const move = new CONFIG.DND5E.activityTypes.utility.documentClass({ id: F.nid("a"), type: "utility", name: "Move", item: cast.item, actor: f.pcA, damage: { parts: [] }, effects: [], activation: { type: "bonus" }, consumption: { spellSlot: false, targets: [] }, flags: { cat: { hidden: true } } });
  move.uuid = `${cast.item.uuid}.Activity.${move.id}`; cast.item.system.activities.set(move.id, move); F.uuids.set(move.uuid, move);
  return { cast, move, item: cast.item };
}
await t("10 Hex y Hunter's Mark de Cauldron: el módulo pone la marca, 1d6 por impacto, se mueve al caer el objetivo y se va con la concentración", async () => {
  for (const [id, name] of [["hex", "Hex"], ["hunters-mark", "Hunter's Mark"]]) {
    const f = table(), c = cprMark(f, id, name), s = sword(f), d = f.extra("Segundo");
    await c.cast.use(); const conc = await concentrate(f, c.cast); await wait(260);
    assert.equal(effects(f.npcA).filter((e) => e.flags?.[MOD]?.concOf === conc.uuid).length, 1, `${name}: marca puesta`);
    await attack(s, { total: 25 }); F.queueRolls(4); await damage(s, 8); assert.equal(f.hp(), 88);
    // Cae: se ofrece mover, con la actividad que Cauldron tiene oculta.
    f.npcA.system.attributes.hp.value = 0; f.combat.round = 2; f.target(d); answers = ["move"];
    assert.equal(use(c.cast).ok, false); await wait(260); assert.match(windowsShown.at(-1).content, /Mueves|mueves/);
    assert.equal(effects(f.npcA).length, 0); assert.equal(effects(d.actor).length, 1); assert.equal(M.getV114().marksOn(f.pcA, d).length, 1);
    await f.pcA.deleteEmbeddedDocuments("ActiveEffect", [conc.id]); await wait(40); assert.equal(M.getV114().marksOn(f.pcA, d).length, 0); assert.equal(effects(d.actor).length, 0, "la marca se borra");
    f.done();
  }
});
await t("10 Sneak Attack de Cauldron a nivel 5: 3d6 una vez por turno, doble en crítico; sin impacto no gasta", async () => {
  const f = table(); rogue(f, 5); f.ally.x = f.ally._source.x = f.npc.x; f.ally.y = f.ally._source.y = f.npc.y - 100;
  const sn = act(f, "utility", { name: "Sneak Attack", itemType: "feat", identifier: "sneak-attack", activation: { type: "special" } }); sn.item.flags = structuredClone(CPR);
  const s = sword(f, { props: ["fin"] });
  assert.equal(use(sn).ok, false); await wait(20); assert.match(warns.at(-1), /ataque/); assert.equal(f.hp(), 100);
  await attack(s, { total: 25 }); Hooks.callAll("dnd5e.rollAttackV2", [{ total: 25, isCritical: false, isFumble: false, options: {} }], { subject: s }); await damage(s, 8); F.queueRolls(11); assert.equal(use(sn).ok, false); await wait(60);
  assert.equal(f.hp(), 81); assert.match(f.events("pc-damage-applied").at(-1).formulas[0], /^3d6 = 11/);
  use(sn); await wait(40); assert.equal(f.hp(), 81, "una vez por turno"); f.done();
  assert.equal(W.sneakFormula({ system: { scale: { rogue: { "sneak-attack": { formula: "4d6" } } } }, items: [], classes: {} }, { crit: true }), "8d6");
});
await t("10 los nativos siguen igual y la revisión de la ficha nombra los que pierden función", () => {
  const nat = { name: "Sneak Attack", identifier: "sneak-attack", flags: {}, activities: [{ type: "damage" }] };
  assert.deepEqual(R.lostAutomations([nat, { name: "Hex", identifier: "hex", flags: CPR, activities: [{ type: "utility" }] }, { name: "Bless", identifier: "bless", flags: CPR, activities: [{ type: "utility" }], effects: 1 }]), []);
  assert.deepEqual(R.lostAutomations([{ name: "Spiritual Weapon", identifier: "spiritual-weapon", flags: CPR, activities: [{ type: "utility" }] }]), [{ name: "Spiritual Weapon", source: "chris-premades" }]);
  assert.equal(R.markFamily({ identifier: "hunters-mark" }), "hunters-mark"); assert.equal(R.markFamily({ name: "Hexblade's Curse" }), null);
});

console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
