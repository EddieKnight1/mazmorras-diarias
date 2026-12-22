// v1.1.20 (node tests/v1120.test.mjs <ruta del módulo>): los puntos de claude/backlog-1.1.20.md.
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
  const w = M.getWindows(); w.clientInitFirst(); M.getV1117().clientInitFirst(); M.getV1119().clientInitFirst(); M.getV1119().clientInit(); M.getV1120().clientInitFirst(null); M.getV1120().clientInitLast(); w.clientInitLast();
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



/* ========== pruebas de la 1.1.20 ========== */
const R = await import(`${root}/scripts/rules/v1120.mjs`);
const V111 = await import(`${root}/scripts/rules/v111.mjs`);
const { Prompts } = await import(`${root}/scripts/combat/prompt.mjs`);
const { LogStore } = await import(`${root}/scripts/dungeon/logstore.mjs`);
const { initEngineClient } = await import(`${root}/scripts/combat/engine.mjs`);
ChatMessage.getSpeaker ??= ({ actor } = {}) => ({ alias: actor?.name });
const N = M.getV1120();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 3 ---------- */
await t("3 destrabarse: gasta la acción, dice los pies que quedan y dura solo este turno; la adicional exige el rasgo", async () => {
  const f = scene({ player: true }), old = game.user; game.user = { ...PLAYER, targets: new Set(), character: f.pcA };
  f.pcA.system.attributes.movement = { walk: 30, units: "ft" };
  const cb = f.combat.combatants.get("a"), k = M.turnKey(f.combat), eco = () => cb.flags[MOD]?.economy, defend = (x) => M.getV1118().defend(x);
  cb.flags = { [MOD]: { economy: { ...P.freshEconomy(k), moveFt: 10 } } };
  assert.equal(await defend("disengage-bonus"), null, "sin rasgo, no"); assert.match(warns.at(-1), /necesitas un rasgo/);
  assert.match(await defend("disengage"), /moverte 20 ft/); assert.equal(eco().disengaged, true); assert.equal(eco().actions, 1);
  assert.equal(await defend("disengage"), null, "repetir no gasta nada"); assert.equal(eco().actions, 1);
  assert.equal(M.getCombatApi().pcDisengaged(f.pc), true);
  f.combat.round = 2; assert.equal(M.getCombatApi().pcDisengaged(f.pc), false, "el turno siguiente vuelve a provocar");
  feat(f, "Acción astuta", { identifier: "cunning-action" });
  assert.match(await defend("disengage-bonus"), /30 ft/); assert.equal(eco().bonus, 1); assert.equal(eco().actions || 0, 0);
  f.combat.round = 3; cb.flags[MOD].economy = { ...P.freshEconomy(M.turnKey(f.combat)), actions: 1 };
  F.setSetting("economyMode", "strict"); assert.equal(await defend("disengage"), null, "acción gastada: no deja"); F.setSetting("economyMode", "soft");
  game.user = old; f.done();
});
await t("3 reglas: Defensa paciente solo en 2024", () => {
  assert.equal(R.bonusDisengage([{ identifier: "patient-defense", name: "Patient Defense", rules: "2024" }]), "Patient Defense");
  assert.equal(R.bonusDisengage([{ identifier: "patient-defense", name: "Patient Defense", rules: "2014" }]), null);
  assert.equal(R.feetLeft({ speedFt: 30, moveFt: 10, dash: 1 }), 50);
});

/* ---------- 4 ---------- */
await t("4 cuenta atrás: se ve a los 60 s, se destaca a los 30 y desaparece al cambiar el turno", () => {
  const f = scene(), k = M.turnKey(f.combat), t0 = Date.now();
  N.startClock({ combatId: f.combat.id, key: k, name: "Héroe", leftMs: 180000, warnMs: 60000 }, t0);
  assert.equal(N.tickClock(t0 + 119000).visible, false);
  assert.deepEqual(N.tickClock(t0 + 121000), { visible: true, urgent: false, left: 59 });
  assert.deepEqual(N.tickClock(t0 + 151000), { visible: true, urgent: true, left: 29 });
  f.combat.combatant = f.combat.combatants.get("n"); assert.equal(N.tickClock(t0 + 152000), null); assert.equal(N.tickClock(t0 + 152500), null);
  // Llega antes que el cambio de turno: espera a verlo; si no llega nunca, se quita.
  N.startClock({ combatId: f.combat.id, key: k, name: "Héroe", leftMs: 50000, warnMs: 60000 }, t0); assert.equal(N.tickClock(t0 + 500).visible, false);
  f.combat.combatant = f.combat.combatants.get("a"); assert.equal(N.tickClock(t0 + 1000).visible, true);
  game.combats.delete(f.combat.id); assert.equal(N.tickClock(t0 + 2000), null, "combate borrado");
  f.done();
});
await t("4 ejecutor: manda lo que queda al empezar el turno, lo repite a quien recarga y no manda la notificación antigua", async () => {
  const pl = { id: "p9", name: "Tito", isGM: false, active: true }; game.users.set(pl.id, pl);
  const f = scene(), net = M.core.net?.() ?? null; f.pcA.testUserPermission = (u) => u.id === "p9" || u.isGM;
  const real = Date.now; let now = real(); Date.now = () => now;
  try {
    M.state.pcTurn?.clear?.(); M.armPcTurn(f.combat, f.combat.combatants.get("a"));
    now += 100000; const c = M.clockFor("p9"); assert.equal(c.leftMs, 80000); assert.equal(c.warnMs, 60000); assert.equal(M.clockFor("otro"), null);
    M.checkPcTurns("prueba"); assert.equal(f.events("pc-turn-warning").length, 0);
    now += 20500; M.checkPcTurns("prueba"); const w = f.events("pc-turn-warning")[0]; assert.equal(w.leftSec, 60); assert.equal(w.lateMs, 500);
  } finally { Date.now = real; game.users.delete(pl.id); clearTimeout(M.state.pcTurnTimer); M.state.pcTurn.clear(); f.done(); }
});
await t("4 ajuste antiguo → nuevo", () => {
  assert.equal(R.warnLeftFrom({ turnSec: 240, oldWarnSec: 150 }), 90); assert.equal(R.warnLeftFrom({ turnSec: 180, oldWarnSec: 0 }), 0); assert.equal(R.warnLeftFrom({ turnSec: 60, oldWarnSec: 120 }), 5);
  assert.equal(R.clockView({ leftMs: 1000, warnMs: 0 }).visible, false);
});

/* ---------- 5 ---------- */
const hound = get("Hell Hound");
const breaths = (d) => d.events.filter((e) => e.type === "ai-cast");
await t("5 Sabueso infernal: con la ficha buena, sin usos en la ficha o sin guardarse el gasto, un aliento por recarga", async () => {
  const RealRoll = globalThis.Roll; let die = 3;
  globalThis.Roll = class { constructor(f) { this.formula = f; } evaluateSync() { this.total = Number(this.formula) || 0; return this; } async evaluate() { this.total = die; return this; } async toMessage() {} };
  try {
    const breath = (c) => c.npcA.items.find((i) => i.name === "Fire Breath"), play = (o) => L.duel(M, hound, { rounds: 6, distFt: 10, ...o });
    const noMax = async (r, c) => { const i = breath(c); i.system.uses.max = 0; i.name = "Fire Breath (Recharge 5–6)"; };
    const lost = async (r, c) => { breath(c).update = async () => {}; };
    die = 3; assert.equal(breaths(await play()).length, 1); assert.equal(breaths(await play({ between: async (r, c) => { const i = c.npcA.items.find((x) => /Fire Breath/.test(x.name)); i.system.uses.max = 0; i.name = "Fire Breath (Recharge 5–6)"; } })).length, 1, "sin usos en la ficha");
    const d = await play({ between: lost }); assert.equal(breaths(d).length, 1, "gasto sin guardar");
    die = 5; const all = await play(); assert.equal(breaths(all).length, 6); assert.equal(breaths(all)[0].uses, "0 → 1 de 1");
    assert.equal(breaths(await play({ between: lost })).length, 6, "y recarga con 5 o 6"); void noMax;
    assert.ok(F.chat.some((m) => /recarga con 5–6: saca 3 y no lo recupera/.test(m.content ?? "")), "la tirada fallada también se ve");
    assert.ok(F.chat.some((m) => /saca 5 y <b>lo recupera/.test(m.content ?? "")));
  } finally { globalThis.Roll = RealRoll; }
});
await t("5 texto de recarga: en español y en inglés; un descanso o unos pies no lo son", () => {
  for (const [x, n] of [["Fire Breath (Recharge 5–6)", 5], ["Aliento de fuego (Recarga 5-6)", 5], ["Web (Recharge 6)", 6], ["Recharges after a Short or Long Rest", null], ["Recarga tras un descanso corto", null], ["cono de 15 pies", null]]) assert.equal(R.rechargeFromText(x), n, x);
  const bad = ALL.flatMap((a) => a.items.filter((i) => !(Number(i.system.uses?.max) > 0) && !i.system.uses?.max && R.rechargeFromText(i.name, i.system.description?.value)).map((i) => `${a.name}: ${i.name}`));
  assert.deepEqual(bad, [], "ninguna criatura del SRD gana una recarga que no tiene");
});

/* ---------- 6 ---------- */
const spell = (f, o = {}) => { const a = act(f, "utility", { name: "Paso brumoso", itemType: "spell", identifier: "misty-step", level: 2 }); a.item.system.uses = { max: 1, spent: o.spent ?? 0, value: 1 - (o.spent ?? 0), recovery: [{ period: "lr" }] }; a.item.system.method = o.method ?? "spell"; a.consumption = { spellSlot: o.slot ?? true, targets: o.targets ?? [{ type: "itemUses", target: "", value: "1" }] }; return a; };
/** El uso entero, como dnd5e: antes de la ventana, la ventana (`choice` cambia lo marcado), lo que se gasta. */
const pay = (a, choice = null, slotKey = "spell2") => {
  const u = { consume: { resources: a.consumption.targets.map((_, i) => i), spellSlot: a.consumption.spellSlot }, spell: { slot: slotKey } };
  if (Hooks.call("dnd5e.preUseActivity", a, u, { configure: true }, {}) === false) return "parado";
  if (choice) u.consume = choice(u.consume);
  Hooks.call("dnd5e.preActivityConsumption", a, u, {});
  const updates = { actor: {}, item: [] }; Hooks.call("dnd5e.activityConsumption", a, u, {}, updates);
  return `${u.consume && (u.consume.resources ?? []).includes(0) ? "uso" : ""}${u.consume?.spellSlot || Object.keys(updates.actor).length ? "espacio" : ""}` || "gratis";
};
await t("6 conjuro con uso propio: el uso o un espacio, uno de los dos y nunca gratis (Gumersindo, 21/12 21:38:45)", () => {
  const f = scene({ player: true }), none = (c) => ({ ...c, resources: [], spellSlot: false }), noSlot = (c) => ({ ...c, spellSlot: false });
  f.pcA.system.spells = { spell2: { value: 2, max: 3 }, spell3: { value: 1, max: 1 } };
  assert.equal(pay(spell(f)), "uso", "las dos marcadas: solo una"); assert.equal(pay(spell(f), noSlot), "uso"); assert.equal(pay(spell(f), none), "uso"); assert.equal(pay(spell(f), () => false), "uso");
  assert.equal(pay(spell(f), (c) => ({ ...c, resources: [] })), "espacio", "prefiere el espacio"); assert.equal(pay(spell(f), null, "spell3"), "espacio", "a más nivel");
  assert.equal(pay(spell(f, { spent: 1 })), "espacio"); assert.equal(pay(spell(f, { spent: 1 }), noSlot), "espacio", "desmarcado: se cobra igual"); assert.equal(pay(spell(f, { spent: 1 }), none), "espacio");
  assert.equal(pay(spell(f, { spent: 1, slot: false })), "parado", "la ficha no deja usar espacios"); assert.equal(pay(spell(f, { slot: false }), none), "uso");
  f.pcA.system.spells = { spell2: { value: 0, max: 3 } }; assert.equal(pay(spell(f, { spent: 1 })), "parado"); assert.equal(pay(spell(f)), "uso");
  assert.equal(R.spellPayment({ usesMax: 1, usesSpent: 1, level: 2, canSlot: true, slots: [{ key: "pact", level: 3, value: 1 }] }).key, "pact");
  f.done();
});

/* ---------- 7 ---------- */
const dark = (f) => { f.s.environment = { darknessLevel: 1, globalLight: { enabled: false } }; };
await t("7 a oscuras y sin ver al PJ: la criatura no se queda quieta con el arco, avanza; si le ve, dispara", async () => {
  const run = async (dist, lit = false) => {
    const f = fight("Skeleton", "14.7", {}); for (const x of [f.npc]) { x.x = f.pc.x + dist * 20; x._source.x = x.x; }
    f.ally.x = f.ally._source.x = 0; f.allyA.system.attributes.hp.value = 0; f.s.width = 6000; f.s.height = 2000; dark(f);
    if (lit) f.pc.light = { dim: 20, bright: 10 };
    f.npcA.system.attributes.senses = { ranges: { darkvision: 30 } };
    f.combat.combatant = f.combat.combatants.get("n"); const x0 = f.npc.x;
    const r = await M.npcTurn(f.combat, f.combat.combatant, M.turnKey(f.combat));
    const out = { r, moved: Math.abs(f.npc.x - x0) / 20, shots: f.events("ai-attack").filter((e) => e.mode === "ranged").length, note: f.events("ai-attack").map((e) => e.note).filter(Boolean) }; f.done(); return out;
  };
  const far = await run(70); assert.ok(far.moved >= 25, JSON.stringify(far)); assert.equal(far.shots, 0);
  const seen = await run(70, true); assert.equal(seen.shots, 1, JSON.stringify(seen));
});
await t("7 desde dónde ve: distancia de visión, luz sobre el objetivo y muros", () => {
  const f = scene({ distFt: 70 }); dark(f); f.npcA.system.attributes.senses = { ranges: { darkvision: 30 } };
  const c = { x: f.pc.x + 50, y: f.pc.y + 50 }, from = (ft) => ({ x: c.x + ft * 20, y: c.y });
  let see = M.seerFor(f.s, f.npc, f.pc); assert.equal(see(from(25)), true); assert.equal(see(from(60)), false);
  f.pc.light = { dim: 20, bright: 10 }; see = M.seerFor(f.s, f.npc, f.pc); assert.equal(see(from(60)), true);
  f.s.walls.set("w1", { id: "w1", move: 20, sight: 20, light: 20, door: 0, ds: 0, dir: 0, c: [c.x + 400, 0, c.x + 400, 2000] }); assert.equal(see(from(60)), false);
  f.done();
});

/* ---------- 8 ---------- */
await t("8 un PNJ de la campaña no se usa como criatura (Tavian Rusk); la copia del módulo, sí", () => {
  const entry = { uuid: "Compendium.dnd5e.actors24.Actor.bandit", name: "Bandido", original: "Bandit" }, add = (o) => { const a = { id: F.nid("w"), getFlag: (m, k) => o.flags?.[k] ?? null, _stats: { compendiumSource: entry.uuid }, folder: null, ...o }; game.actors.set(a.id, a); return a; };
  const npc = add({ name: "Tavian Rusk", folder: { name: "PNJ" } }); assert.equal(M.worldCopyOf(entry), null);
  const dup = add({ name: "Aldren Vey", flags: { source: entry.uuid } }); assert.equal(M.worldCopyOf(entry), null, "copia del módulo renombrada y fuera de su carpeta");
  const mine = add({ name: "Bandido con espada", folder: { name: "2 Cueva", ancestors: [{ name: "Mazmorra – Criaturas" }] } }); assert.equal(M.worldCopyOf(entry), mine);
  game.actors.delete(mine.id); const moved = add({ name: "bandit", flags: { source: entry.uuid }, folder: { name: "Otra" } }); assert.equal(M.worldCopyOf(entry), moved, "movida de carpeta sin renombrar");
  for (const a of [npc, dup, moved]) game.actors.delete(a.id);
});

/* ---------- 9 ---------- */
const bow = (f) => { const a = act(f, "attack", { name: "Shortbow", attack: { type: { value: "ranged" } }, damage: { parts: [] } }); a.item.system.range = { value: 80, long: 320, units: "ft" }; a.item.system.equipped = true; return a; };
await t("9 alcance largo: avisa solo si anula una ventaja", () => {
  const f = scene({ distFt: 105 }), b = bow(f);
  assert.equal(M.lostEdgeFor(f.pc, f.npc, b).lost, false, "sin ventaja no hay nada que perder");
  f.pcA.statuses.add("invisible"); const l = M.lostEdgeFor(f.pc, f.npc, b);
  assert.equal(l.lost, true); assert.match(l.text, /Alcance largo \(105 ft, normal 80\): anula tu ventaja\. A 80 ft o menos dispararías con ventaja/);
  f.npc.x = f.npc._source.x = f.pc.x + 80 * 20; assert.equal(M.lostEdgeFor(f.pc, f.npc, b).lost, false);
  f.done();
});
await t("9 Puntería firme a más distancia que el arma: pregunta antes de gastarla", async () => {
  const f = scene({ distFt: 105, player: true }); bow(f); game.user.targets = new Set([{ document: f.npc }]);
  const aim = act(f, "utility", { name: "Steady Aim", itemType: "feat", identifier: "steady-aim", text: "Your Speed is 0 until the end of the current turn. You have Advantage on your next attack roll on the current turn." });
  assert.equal(N.onPreUseAim(aim), false); await wait(5);
  f.npc.x = f.npc._source.x = f.pc.x + 60 * 20; assert.equal(N.onPreUseAim(aim), undefined);
  f.done();
});

/* ---------- 10 ---------- */
class Dlg extends EventTarget { constructor(o) { super(); this.o = o; Dlg.last = this; } async render() { return this; } close() { this.dispatchEvent(new Event("close")); } press(id) { this.o.buttons.find((b) => b.action === id).callback(); this.close(); } }
function asking() {
  const users = new Map([["u", { id: "u", active: true }]]), on = {}, calls = [];
  const net = { push: (type, p) => { on[type]?.(p); }, on: (type, fn) => { on[type] = fn; }, request: async (type, d) => { calls.push(d); return d.op === "answer" ? p.answer("u", d) : d.op === "ask-seen" ? p.seen("u", d) : null; } };
  const p = new Prompts({ MOD, game: () => ({ users }), net: () => net }); p.clientListen(net); return { p, calls };
}
await t("10 cerrar la ventana con la X contesta «Nada» al momento; el botón, lo suyo; una salvación no se da por contestada", async () => {
  const old = foundry.applications.api.DialogV2; foundry.applications.api.DialogV2 = Dlg;
  try {
    const { p, calls } = asking(), q = { userId: "u", kind: "reaction11", html: "", timeoutMs: 1200, buttons: [{ id: "shield", label: "Escudo" }, { id: "no", label: "Nada" }] };
    let r = p.ask(q); await wait(5); Dlg.last.close(); r = await r; assert.equal(r.answered, true); assert.equal(r.button, "no"); assert.equal(r.closed, true); assert.ok(r.ms < 500); assert.equal(r.shown.hidden, false);
    r = p.ask(q); await wait(5); Dlg.last.press("shield"); r = await r; assert.equal(r.button, "shield"); assert.equal(r.closed, undefined);
    assert.equal(calls.filter((c) => c.op === "answer").length, 2, "una respuesta por pregunta");
    r = p.ask(q); r = await r; assert.equal(r.timedOut, true); await wait(5); assert.equal(calls.filter((c) => c.op === "answer").length, 2, "si vence el plazo, el cierre no contesta");
    r = p.ask({ ...q, kind: "save", buttons: [{ id: "roll", label: "Tirar" }] }); await wait(5); Dlg.last.close(); r = await r; assert.equal(r.timedOut, true);
  } finally { foundry.applications.api.DialogV2 = old; }
});
await t("10 la ventana usa el reloj del jugador", async () => {
  const old = foundry.applications.api.DialogV2; foundry.applications.api.DialogV2 = Dlg;
  try {
    const on = {}, p = new Prompts({ MOD, game: () => ({}), net: () => null }); p.clientListen({ on: (k, fn) => { on[k] = fn; }, request: async () => ({}) });
    on["dg.ask"]({ ask: { id: "x", kind: "k", html: "", buttons: [{ id: "no", label: "Nada" }], deadline: Date.now() - 60000, leftMs: 15000 } }); await wait(700);
    assert.match(Dlg.last.o.content, />15</); assert.equal(p.dialogs.has("x"), true, "con el reloj adelantado un minuto sigue abierta"); on["dg.ask-close"]({ id: "x" }); await wait(600);
  } finally { foundry.applications.api.DialogV2 = old; }
});

/* ---------- 11 ---------- */
await t("11 registro: lo que dejó una sesión caída se recupera una vez, y lo guardado se quita de la copia", async () => {
  const disk = [], jr = new Map(); let k = 0;
  const journal = (from) => ({ put: (e) => { jr.set(++k, e); return k; }, drop: async (ks) => { for (const x of ks) jr.delete(x); }, takeOld: async () => { const o = [...jr].filter(([n]) => n <= from); for (const [n] of o) jr.delete(n); return o.map(([, e]) => e); } });
  let hang = true;
  const make = () => new LogStore({ MOD, isExecutor: () => true, get: (x) => (x === "events" ? [] : undefined), set: async () => {}, worldId: () => "w", allowedExtensions: () => null, uploadTimeoutMs: 40, journal: journal(k),
    filePicker: () => ({ createDirectory: async () => {}, upload: async (a, b, file) => { if (hang) return new Promise(() => {}); disk.push(...JSON.parse(await file.text())); return { status: "success" }; } }) });
  const a = make(); for (let i = 0; i < 200; i++) a.add({ t: i + 1, iso: `i${i}`, type: "combat-start", n: i });
  await a.flush(); assert.equal(a.pending.length, 200, "la subida colgada vence y se reintenta"); assert.equal(jr.size, 200);
  hang = false; const b = make(); b.add({ t: 999, iso: "z", type: "executor-start" }); await b.flush(); await b.flush();
  assert.equal(disk.filter((e) => e.type === "combat-start").length, 200); assert.equal(disk.find((e) => e.type === "log-recovered").events, 200); assert.equal(jr.size, 0);
});
await t("11 tiempo caído: con y sin cierre limpio", () => {
  assert.equal(R.executorGap(null, 1e9), null); assert.equal(R.executorGap({ t: 1e9 - 30000 }, 1e9), null);
  assert.deepEqual(R.executorGap({ t: 1e9 - 166000 }, 1e9), { sec: 166, clean: false });
});

/* ---------- chat ---------- */
await t("chat: solo mensajes del módulo y tiradas de mazmorra con más de 7 días; lo escrito por la gente, nunca", async () => {
  const now = Date.now(), d = 86400000, msg = (id, days, f = {}) => ({ id, timestamp: now - days * d, flags: { [MOD]: f } });
  const all = [msg("viejo-aviso", 8, { notice: true }), msg("vieja-tirada", 9, { dungeon: true }), msg("viejo-texto", 30), msg("aviso-hoy", 0, { notice: true })];
  const old = game.messages, del = []; game.messages = new F.Coll(all); ChatMessage.implementation.deleteDocuments = async (ids) => { del.push(...ids); };
  const scenes = game.scenes; const none = new F.Coll([]); game.scenes = none; M.state.executor = true;
  try { assert.equal(await N.cleanChat(now), 2); assert.deepEqual(del, ["viejo-aviso", "vieja-tirada"]); F.setSetting("chatRetentionDays", 0); assert.equal(await N.cleanChat(now), 0); } finally { F.setSetting("chatRetentionDays", 7); game.messages = old; game.scenes = scenes; }
  const f = scene(), mk = (o) => { const m = { speaker: { scene: f.s.id }, flags: {}, rolls: [], updateSource(u) { this.u = u; }, ...o }; N.markMessage(m); return !!m.u; };
  assert.equal(mk({ rolls: [{}] }), true); assert.equal(mk({ content: "hola" }), false); assert.equal(mk({ rolls: [{}], speaker: { scene: "otra" } }), false);
  assert.equal(await N.cleanChat(now), 0, "con una mazmorra abierta no se borra"); f.done();
});

/* ---------- 12 ---------- */
await t("12 dificultad final: mapa más sala, con aviso desde Extrema", () => {
  const d = (regions, offset) => R.roomDifficulty({ regions, offset, labels: V111.STEP_LABELS, stepOf: V111.stepOfCode });
  assert.deepEqual([d([3], 1).text, d([3], 1).warn], ["Extrema", true]); assert.deepEqual([d([0, 1, 2], -1).text, d([0, 1, 2], -1).warn], ["de Muy baja a Moderada", false]); assert.equal(d([], 0), null);
});

/* ---------- restos de la 1.1.19 ---------- */
await t("Evasión de un PJ: nada si salva, la mitad si falla; incapacitado, no", () => {
  const f = scene(); f.pcA.hasPlayerOwner = true; const c = M.getCreature(); assert.equal(c.evades(f.pc), false);
  feat(f, "Evasión", { identifier: "evasion" }); assert.equal(c.evades(f.pc), true); f.pcA.statuses.add("incapacitated"); assert.equal(c.evades(f.pc), false); f.done();
});
await t("Toque electrizante: pone el efecto si la ficha no lo trae, la IA lo ve y se quita al empezar su turno", async () => {
  const f = scene(), item = { id: "sg", uuid: "Actor.x.Item.sg", name: "Shocking Grasp", type: "spell", flags: {}, system: { identifier: "shocking-grasp", description: { value: "<p>On a hit, the target takes 1d8 Lightning damage, and it can't make Opportunity Attacks until the start of its next turn.</p>" } } };
  assert.equal(await N.noOpportunityAfterHit(f.npc, item, "Elian"), "puesto"); assert.equal(await N.noOpportunityAfterHit(f.npc, item, "Elian"), "ya lo tiene");
  assert.equal(effects(f.npcA).filter((e) => e.flags?.[MOD]?.noOa).length, 1);
  await f.turn("b"); await wait(5); assert.equal(effects(f.npcA).length, 1); await f.turn("n"); await wait(5); assert.equal(effects(f.npcA).length, 0);
  assert.equal(await N.noOpportunityAfterHit(f.npc, { ...item, system: { description: { value: "1d10 de fuego" } } }), null); f.done();
});
await t("daño de una reacción sin contestar: se tira una sola vez con el tipo por defecto", async () => {
  let opened = 0, forced = 0, late = 0, closeIt = null;
  class DamageRollConfigurationDialog { close() { closeIt?.(null); } }
  foundry.applications.instances = new Map([["d", new DamageRollConfigurationDialog()]]);
  const actor = { id: "a", type: "character", isOwner: true, items: new Map() };
  const a = { uuid: "Act.late", actor, type: "attack", item: { type: "weapon", system: { damage: { base: { types: new Set(["piercing", "psychic"]) } } } }, damage: { parts: [{ types: new Set(["piercing", "psychic"]) }], includeBase: false },
    async rollDamage(c, d) { if (d.configure) { opened++; return new Promise((r) => { closeIt = r; }); } forced++; return [{ total: 8 }]; } };
  F.uuids.set(a.uuid, a);
  const real = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...x) => real(fn, ms >= 12000 ? 40 : ms, ...x);
  try {
    const c = initEngineClient({ MOD, own: () => true, onLateDamage: () => { late++; } }); let on = null;
    c.clientInit({ on: (k, fn) => { on = fn; } });
    a.use = async () => {}; a.rollAttack = async () => { real(() => on({ activityUuid: a.uuid, messageId: "m", hits: ["T"], total: 20 }), 1); Hooks.callAll("dnd5e.rollAttack", [{}], { subject: a }); return [{ total: 20 }]; };
    const r = await c.attackWith(a); assert.deepEqual(r, { hit: true, total: 20, damage: 8 }); assert.deepEqual([opened, forced, late], [1, 1, 1]);
  } finally { globalThis.setTimeout = real; delete foundry.applications.instances; }
});
await t("truco de hoja: una línea con el total, solo con el golpe que lo sigue", async () => {
  const f = scene(); N.noteBlade(f.pcA.id, f.npc.id, "Booming Blade", 5);
  assert.equal(await N.weaponTotal(f.pcA, f.npc, 8), "arma 8 + Booming Blade 5 = 13"); assert.equal(await N.weaponTotal(f.pcA, f.npc, 8), null); f.done();
});
await t("quién borra un efecto", () => {
  assert.equal(R.effectRemover({ [MOD]: { v1117: "turno" } }, { mod: MOD }), "módulo (v1117: turno)"); assert.equal(R.effectRemover({ "expiry-reason": "x" }, { mod: MOD }), "Foundry: caducado"); assert.match(R.effectRemover({}, { mod: MOD, byExecutor: true }), /GM-Auto/);
});

console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
