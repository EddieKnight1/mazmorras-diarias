// v1.1.18 (node tests/v1118.test.mjs <ruta del módulo>): los puntos de claude/backlog-1.1.18.md.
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


/* ========== pruebas de la 1.1.18 ========== */
const R = await import(`${root}/scripts/rules/v1118.mjs`);
const V114 = await import(`${root}/scripts/rules/v114.mjs`);
const N = M.getV1118(), esc = (t) => t.actor.statuses.has("hiding");

await t("1 reglas: sale si es su turno; si no, nada y el sigilo se queda", () => {
  assert.deepEqual(R.heldAttack({ hidden: true, myTurn: true }), { launch: true, advantage: true, keepsStealth: false });
  assert.deepEqual(R.heldAttack({ hidden: true, myTurn: false }), { launch: false, advantage: false, keepsStealth: true });
  assert.deepEqual(R.heldAttack({ hidden: false, myTurn: false }), { launch: false, advantage: false, keepsStealth: false });
  assert.deepEqual(R.heldAttack({ myTurn: true, type: "save" }), { launch: true, advantage: false, keepsStealth: false });
});
await t("1 el navegador guarda el ataque y lo cancela sin gastar nada", () => {
  const f = scene({ player: true }); f.combat.started = false; game.combats.delete(f.combat.id); sent.length = 0;
  f.npc.disposition = -1; Mi.target(f.npc);
  const bow = act(f, "attack", { name: "Arco" });
  assert.equal(use(bow).ok, false);
  const r = sent.find((x) => x.op === "start-by-attack");
  assert.ok(r, JSON.stringify(sent)); assert.equal(r.activityUuid, bow.uuid); assert.equal(r.activityType, "attack"); assert.equal(r.itemName, "Arco");
  f.done();
});
await t("1 quien ataca tira la iniciativa con ventaja, una sola vez", async () => {
  const f = scene(), formulas = {};
  for (const a of [f.pcA, f.allyA, f.npcA]) a.getInitiativeRoll = () => new Roll("1d20 + 3");
  for (const c of f.combat.combatants) c.initiative = null;
  f.combat.rollInitiative = async (ids) => { for (const id of [].concat(ids)) { const c = f.combat.combatants.get(id); formulas[id] = c.actor._cachedInitiativeRoll?.formula; c.initiative = 10; } };
  M.state.openers = new Set([f.pc.id]); M.state.surprised = new Set([f.npc.id]);
  await M.autoInit(f.combat, [f.combat.combatants.get("n")], null, "criaturas");
  await M.autoInit(f.combat, [f.combat.combatants.get("a"), f.combat.combatants.get("b")], null, "PJ");
  assert.deepEqual(formulas, { n: "2d20kl + 3", a: "2d20kh + 3", b: "1d20 + 3" });
  assert.equal(M.state.openers.size, 0);
  f.done();
});
const hide = (f) => f.pcA.createEmbeddedDocuments("ActiveEffect", [{ name: "Escondido", statuses: ["hiding"], flags: { [MOD]: { escondido: true } } }]);
await t("1 su turno primero: se lanza con ventaja; no es el primero: ni ventaja ni disparo, y sigue sin saberse", async () => {
  for (const mine of [true, false]) {
    const f = scene(), bow = act(f, "attack", { name: "Arco" });
    await hide(f); assert.equal(esc(f.pc), true, "escondido");
    f.combat.combatant = f.combat.combatants.get(mine ? "a" : "n");
    N.hold(f.pc, { userId: "p1", uuid: bow.uuid, type: "attack", name: "Arco", targets: [f.npc] });
    assert.equal(N.isUnaware(f.pc), true);
    await N.resolveHeld(f.combat); await N.resolveHeld(f.combat); await Mi.settle(30);
    const ev = f.events("held-attack"); assert.equal(ev.length, 1, "una sola vez"); assert.deepEqual([ev[0].launched, ev[0].advantage, ev[0].hidden], [mine, mine, true]);
    assert.equal(effects(f.pcA).filter((e) => e.flags?.[MOD]?.edge).length, mine ? 1 : 0);
    assert.equal(N.isUnaware(f.pc), !mine); assert.equal(esc(f.pc), true, "solo lo pierde al atacar");
    if (mine) { Mi.dice.attack = [15, 15]; await N.launchHeld({ activityUuid: bow.uuid, tokenUuid: f.pc.uuid, targetUuids: [f.npc.uuid] }); await Mi.settle(80);
      assert.equal(!!bow.lastAttackConfig?.advantage, true, "con ventaja"); }
    else { f.combat.combatant = f.combat.combatants.get("a"); assert.equal(N.isUnaware(f.pc), true); await f.turn("n"); assert.equal(N.isUnaware(f.pc), false, "acabado su turno, ya no"); }
    f.done();
  }
});
await t("1 a quien nadie ha detectado no se le busca ni se le encuentra; después de su turno, sí", async () => {
  const f = scene({ distFt: 20 }); await hide(f); f.combat.combatant = f.combat.combatants.get("n");
  N.hold(f.pc, { targets: [f.npc] });
  const x = f.npc.x; f.ally.hidden = true;
  await M.npcTurn(f.combat, f.combat.combatant, M.turnKey(f.combat)); await Mi.settle(60);
  assert.equal(f.npc.x, x, JSON.stringify(f.events().map((e) => e.type)));
  assert.equal(esc(f.pc), true);
  assert.deepEqual(f.events().filter((e) => /search|stealth-found|ai-attack|ai-move/.test(e.type)).map((e) => e.type), []);
  f.done();
});

await t("2 la duración Infinity de Foundry no cuenta como duración propia; una de verdad, sí", () => {
  assert.equal(R.hasOwnDuration({ value: Infinity, units: "seconds" }), false); assert.equal(R.hasOwnDuration({ value: null }), false); assert.equal(R.hasOwnDuration({}), false);
  assert.equal(R.hasOwnDuration({ value: 60, units: "seconds" }), true); assert.equal(R.hasOwnDuration({ rounds: 1 }), true);
  assert.ok(Object.values(V114.durationSummary({ duration: { value: Infinity, units: "seconds" } })).includes("sin límite"));
});
await t("3 integridad: un uso gastado no tapa otros cambios", () => {
  assert.equal(R.onlySpendsUses(["system.uses.spent"]), true); assert.equal(R.onlySpendsUses(["system.uses.spent", "system.damage.base.bonus"]), false);
});

await t("8 pausas: entre ataques se espera lo configurado, no tras el último, y el plazo del turno no se gasta", async () => {
  const f = scene({ creature: "Brown Bear" }); f.combat.combatant = f.combat.combatants.get("n");
  f.pcA.system.attributes.hp.value = f.pcA.system.attributes.hp.max = 500;
  const play = async (turn, attack) => { F.setSetting("npcTurnPauseSec", turn); F.setSetting("npcAttackPauseSec", attack); const at = Date.now(); f.combat.round += 1; const n0 = f.events("ai-attack").length;
    await M.driveTurn(f.combat, "prueba"); return { ms: Date.now() - at, n: f.events("ai-attack").length - n0 }; };
  const none = await play(0, 0); f.combat.combatant = f.combat.combatants.get("n");
  assert.ok(none.n >= 2, JSON.stringify(f.events()).slice(0, 1500));
  const both = await play(1, 0.5);
  assert.ok(both.ms - none.ms >= 1450 && both.ms - none.ms < 2600, `${both.ms} frente a ${none.ms}`);
  F.setSetting("npcTurnPauseSec", 0); F.setSetting("npcAttackPauseSec", 0);
  assert.equal(R.pauseMs(99, 15), 15000); assert.equal(R.pauseMs("x", 15), 0);
  f.done();
});
await t("8 la pausa se corta si el turno deja de ser suyo", async () => {
  const f = scene(); f.combat.combatant = f.combat.combatants.get("n"); F.setSetting("npcTurnPauseSec", 5);
  const key = M.turnKey(f.combat), at = Date.now(), p = N.creaturePause(f.combat, key, "turn");
  setTimeout(() => { f.combat.turn += 1; f.combat.combatant = f.combat.combatants.get("a"); }, 300);
  assert.equal(await p, false); assert.ok(Date.now() - at < 1500); F.setSetting("npcTurnPauseSec", 0);
  f.done();
});

await t("9 la reacción que protege a otro no defiende a la criatura; la Parada, sí", () => {
  assert.equal(R.defendsSelf("When an attack roll hits the wearer of the guardian's amulet while the wearer is within 5 feet, the wearer gains a +5 bonus to AC"), false);
  assert.equal(R.defendsSelf("<p>Cuando una tirada de ataque impacta al portador del amuleto</p>"), false);
  assert.equal(R.defendsSelf("The creature is hit by a melee attack roll while holding a weapon. Response: adds 3 to its AC against that attack"), true);
  assert.equal(R.defendsSelf("El gladiador suma 3 a su CA contra un ataque cuerpo a cuerpo que le impactaría"), true);
});

await t("11 concentración: ventaja por War Caster, la ficha o Midi; el daño cuenta los PG temporales", () => {
  assert.deepEqual(R.concentrationEdge({ warCaster: true }), { advantage: true, disadvantage: false, why: "War Caster" });
  assert.equal(R.concentrationEdge({ mode: 1 }).advantage, true); assert.equal(R.concentrationEdge({}).advantage, false);
  for (const n of ["War Caster", "Lanzador de guerra"]) assert.equal(R.isWarCaster({ name: n }), true, n); assert.equal(R.isWarCaster({ identifier: "war-caster", name: "X" }), true); assert.equal(R.isWarCaster({ name: "Spellcaster" }), false);
  assert.equal(R.damageTaken({ value: 30, temp: 8 }, { value: 28, temp: 0 }), 10); assert.equal(R.damageTaken({ value: 30, temp: null }, { value: 30 }), 0);
});
await t("11 la salvación de concentración se tira con ventaja y como concentración", async () => {
  const f = scene(), got = []; feat(f, "War Caster", { identifier: "war-caster" });
  f.pcA.rollConcentration = async (cfg) => { got.push(cfg); return [{ total: 18, d20: { total: 15 } }]; };
  const r = await M.getCombatApi().rollPcSave(f.pcA, f.pc, { ability: "con", dc: 10, what: "concentración", concentration: true });
  assert.equal(r.total, 18); assert.equal(got.length, 1); assert.equal(got[0].advantage, true); assert.equal(got[0].target, 10);
  f.done();
});

await t("13 Esquivar: lo pone el ejecutor en su turno, una vez, y se va al empezar el siguiente", async () => {
  const f = scene(); f.pcA.testUserPermission = () => true; const user = { id: "p1", name: "Jugador" };
  F.uuids.set(f.pcA.uuid, f.pcA);
  f.s.flags ??= {};
  assert.deepEqual(await N.handleDodge(user, { actorUuid: f.pcA.uuid }), { ok: true });
  assert.equal(f.pcA.statuses.has("dodging"), true);
  assert.equal((await N.handleDodge(user, { actorUuid: f.pcA.uuid })).ok, false);
  await f.turn("n"); assert.equal(f.pcA.statuses.has("dodging"), true); await f.turn("a"); await Mi.settle(40); assert.equal(f.pcA.statuses.has("dodging"), false);
  await f.turn("n"); assert.equal((await N.handleDodge(user, { actorUuid: f.pcA.uuid })).ok, false, "fuera de su turno");
  f.pcA.testUserPermission = () => false; await f.turn("a"); assert.equal((await N.handleDodge(user, { actorUuid: f.pcA.uuid })).ok, false, "no es suyo");
  f.done();
});
await t("13 Retirarse gasta la acción y no provoca ataques de oportunidad", async () => {
  const f = scene({ player: true }); game.user = { ...PLAYER, character: f.pcA, targets: new Set() };
  assert.ok(await M.getCombatApi().api.defend("disengage")); const eco = f.combat.combatants.get("a").flags[MOD].economy;
  assert.equal(eco.disengaged, true); assert.equal(await M.getCombatApi().api.defend("disengage"), null, "ya no queda acción");
  f.done();
});

await t("10 Atacante salvaje no se ofrece si la Parada convierte el impacto en fallo; con impacto confirmado, sí", async () => {
  for (const [attack, asked] of [[18, 0], [25, 1]]) {
    const f = fight("Knight", "14.7", { hp: 100, ac: 18 }), a = Mi.activity(f.pcA, { damage: { parts: [{ types: new Set(["slashing"]) }] } });
    f.pcA.items.set("sv", { id: "sv", name: "Atacante salvaje", type: "feat", flags: {}, system: { identifier: "savage-attacker", description: { value: "" }, uses: { max: 0 }, activities: new F.Coll() }, update: async () => {} });
    const D = foundry.applications.api.DialogV2, old = D.confirm; let n = 0; D.confirm = async () => { n++; return false; };
    game.user = Object.assign(Object.create(F.gmUser), { isGM: false, targets: game.user.targets });
    Mi.dice.attack = [attack]; Mi.dice.damage = [6]; await a.use(); await Mi.settle(150);
    D.confirm = old; game.user = F.gmUser;
    assert.equal(n, asked, `tirada ${attack}`); f.done();
  }
});
await t("1 de principio a fin: el combate se crea, quien ataca gana la iniciativa y su ataque sale, o no se hace", async () => {
  const old = globalThis.Combat;
  for (const [pcInit, npcInit] of [[20, 5], [3, 15]]) {
    const f = scene({ distFt: 20 }); game.combats.delete(f.combat.id); f.npc.disposition = -1; await hide(f);
    f.pcA.hasPlayerOwner = f.allyA.hasPlayerOwner = true; f.s.active = true;
    for (const a of [f.pcA, f.allyA, f.npcA]) a.getInitiativeRoll = () => new Roll("1d20 + 3");
    globalThis.Combat = { implementation: { create: async (d) => {
      const c = { id: F.nid("c"), started: false, round: 0, turn: 0, combatants: new F.Coll([]), flags: d.flags, _source: { scene: f.s.id }, scene: f.s,
        getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; },
        async createEmbeddedDocuments(type, list) { const out = list.map((x) => { const tk = f.s.tokens.get(x.tokenId); return { hidden: false, initiative: null, flags: {}, ...x, id: F.nid("k"), token: tk, actor: tk.actor, name: tk.name, hasPlayerOwner: tk.actor.type === "character", getFlag() {}, async setFlag() {}, async update(u) { Object.assign(this, u); } }; }); for (const o of out) this.combatants.set(o.id, o); return out; },
        async updateEmbeddedDocuments(type, ups) { for (const u of ups) Object.assign(this.combatants.get(u._id), u); }, async deleteEmbeddedDocuments() {},
        async rollInitiative(ids) { for (const id of [].concat(ids)) { const k = this.combatants.get(id); k.initiative = k.tokenId === f.pc.id ? pcInit : k.hasPlayerOwner ? 1 : npcInit; } },
        get turns() { return [...this.combatants].sort((a, b) => b.initiative - a.initiative); },
        async startCombat() { this.started = true; this.round = 1; this.combatant = this.turns[0]; }, async nextTurn() {}, async update() {}, async delete() { game.combats.delete(this.id); } };
      game.combats.set(c.id, c); return c; } } };
    const bow = act(f, "attack", { name: "Arco" });
    await M.startByAttack(f.s, f.pc, [f.npc], "Jugador", { held: { userId: "p1", uuid: bow.uuid, type: "attack", name: "Arco" } });
    await Mi.settle(100);
    const ev = f.events("held-attack"), win = pcInit > npcInit;
    assert.equal(ev.length, 1, JSON.stringify(f.events()).slice(0, 2500));
    assert.equal(ev[0].launched, win); assert.equal(esc(f.pc), true);
    assert.equal(effects(f.pcA).filter((e) => e.flags?.[MOD]?.edge).length, win ? 1 : 0);
    assert.deepEqual(f.events("initiative-auto").flatMap((e) => e.modes).filter((x) => /Héroe: ventaja \(ataca primero/.test(x)).length, 1);
    if (!win) assert.deepEqual(f.events().filter((e) => /search|stealth-found|ai-attack/.test(e.type)).map((e) => e.type), []);
    for (const c of [...game.combats]) if (c.scene === f.s) game.combats.delete(c.id);
    f.done();
  }
  globalThis.Combat = old;
});

await t("ningún error inesperado en el registro", () => { assert.deepEqual(M.allEvents().filter((e) => e.type === "error").map((e) => `${e.where}: ${e.msg}`), []); });
console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
