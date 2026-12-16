// v1.1.16 (node tests/v1116.test.mjs <ruta del módulo>): ventanas de ataque, uso y daño; munición; ataque sin objetivo; hechizado;
// muerte por un ataque de oportunidad; usos que recupera otro rasgo; salas vacías. Las configuraciones de tirada y de uso copian
// las que prepara dnd5e 6.1.2 (module/documents/activity/{attack,mixin}.mjs): la munición ya viene puesta y `scaling` es false
// cuando no se puede subir de nivel. El orden de los hooks es el de dice/basic-roll.mjs (nombre y nombre + V2).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
import * as Mi from "./midi-fake.mjs";
const root = process.argv[2], MOD = "mazmorras-diarias";
const V = await import(`${root}/scripts/rules/v1116.mjs`);
const V1110 = await import(`${root}/scripts/rules/v1110.mjs`);
const { M, ALL, get, fight } = await (await import("./arena.mjs")).arena(root);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 8).join("\n     ")}`); } };

// El navegador del jugador: los hooks que no se registran en un GM se añaden aquí con un usuario que no lo es.
const PLAYER = { ...F.gmUser, id: "p1", name: "Jugador", isGM: false };
foundry.utils.flattenObject ??= (o, p = "") => Object.entries(o ?? {}).reduce((r, [k, v]) => (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length ? { ...r, ...foundry.utils.flattenObject(v, `${p}${k}.`) } : { ...r, [`${p}${k}`]: v }), {});
foundry.utils.getProperty ??= (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
const warns = [];
ui.notifications.warn = (m) => { warns.push(String(m)); };
{ const gm = game.user; game.user = PLAYER; const w = M.getWindows(); w.clientInitFirst(); w.clientInitLast(); M.getV114().clientInit({ request: async () => ({}) }); game.user = gm; }

/** Escena con un PJ en combate, vista desde el navegador de su jugador. */
function scene({ distFt = 5, target = true, npcHp = 100 } = {}) {
  const f = fight(null, "14.7", { hp: npcHp });
  f.npc.x = f.pc.x + (distFt / 5) * 100; f.npc._source.x = f.npc.x;
  f.pcA.getActiveTokens = () => [f.pc];
  f.pcA.isOwner = true;
  game.user = { ...PLAYER, targets: new Set() };
  if (target) Mi.target(f.npc);
  return f;
}
const item = (f, o = {}) => { const i = { id: F.nid("i"), name: o.name ?? "Arma", type: o.type ?? "weapon", actor: f.pcA, flags: {}, system: { properties: new Set(o.props ?? []), range: o.range ?? { reach: 5 }, uses: { max: 0, spent: 0 }, identifier: o.identifier ?? "", description: { value: o.text ?? "" }, ammunition: { type: "arrow" }, ...(o.system ?? {}) }, async update(u) { Object.assign(this, u); } }; i.uuid = `${f.pcA.uuid}.Item.${i.id}`; f.pcA.items.set(i.id, i); return i; };
const act = (f, it, o = {}) => { const a = { id: F.nid("a"), type: "attack", attack: { type: { value: "melee" } }, item: it, actor: f.pcA, target: {}, consumption: { targets: [] }, damage: { parts: [] }, effects: [], activation: { type: "action" }, range: {}, ...o }; a.uuid = `${it.uuid}.Activity.${a.id}`; it.system.activities = new F.Coll([a]); return a; };
const arrows = (f, id, qty) => f.pcA.items.set(id, { id, name: `Flechas ${id}`, type: "consumable", system: { quantity: qty, type: { value: "ammo", subtype: "arrow" } } });
/** BasicRoll.buildConfigure: hooks en orden; después, `configure ??= true`. */
function roll(kind, a, rolls, extra = {}) {
  const config = { subject: a, rolls, ...extra }, dialog = {};
  for (const h of [`dnd5e.preRoll${kind}`, `dnd5e.preRoll${kind}V2`]) if (Hooks.call(h, config, dialog, {}) === false) return { config, dialog, cancelled: true };
  dialog.configure ??= true;
  return { config, dialog, cancelled: false };
}
const attack = (a, ammunition) => roll("Attack", a, [{ options: { ammunition } }], ammunition ? { ammunition } : {});
/** Activity#use hasta la ventana. */
function use(a, usage = {}) {
  const u = { create: {}, consume: { resources: a.consumption.targets.map((_, i) => i) }, hasConsumption: a.consumption.targets.length > 0, scaling: false, ...usage }, dialog = { configure: true };
  const ok = Hooks.call("dnd5e.preUseActivity", a, u, dialog, {}) !== false;
  const asks = dialog.configure && ((u.hasConsumption && u.consume.resources?.length > 0) || u.scaling !== false || u.concentration?.begin === true);
  return { ok, window: ok && !!asks };
}

/* ---------- 1 y 3 ---------- */
await t("1 ataque sin ventana: arco, daga (pegada y lanzada), Ráfaga y conjuro de ataque", () => {
  for (const [name, dist, it, ac] of [
    ["arco", 30, { props: ["amm", "two"], range: { value: 80, long: 320 } }, { attack: { type: { value: "ranged" } } }],
    ["daga", 5, { props: ["fin", "lgt", "thr"], range: { value: 20, long: 60, reach: 5 } }, {}],
    ["daga lanzada", 20, { props: ["fin", "lgt", "thr"], range: { value: 20, long: 60, reach: 5 } }, {}],
    ["Ráfaga", 5, { type: "feat", identifier: "flurry-of-blows" }, {}],
    ["conjuro", 30, { type: "spell" }, { attack: { type: { value: "ranged" } } }]]) {
    const f = scene({ distFt: dist }); arrows(f, "ar1", 20);
    const r = attack(act(f, item(f, { name, ...it }), ac), name === "arco" ? "ar1" : undefined);
    assert.deepEqual([r.cancelled, r.dialog.configure], [false, false], name);
    f.done();
  }
});
await t("1 la ventaja que calcula el módulo llega a la tirada sin ventana (Ráfaga contra quien no le ve)", () => {
  const f = scene(); f.npcA.statuses.add("blinded");
  const r = attack(act(f, item(f, { type: "feat", identifier: "flurry-of-blows" })));
  assert.deepEqual([r.config.advantage, r.dialog.configure], [true, false]);
  f.done();
});
await t("1 fuera de la mazmorra y con el ajuste apagado, la ventana de dnd5e sigue", () => {
  const f = scene(), a = act(f, item(f, { type: "spell" }));
  F.setSetting("autoAttackMode", false); assert.equal(attack(a).dialog.configure, true); F.setSetting("autoAttackMode", true);
  const out = F.mkScene({ instance: null }); f.pc.parent = out; const c = canvas.scene; canvas.scene = out;
  f.s.tokens.delete(f.pc.id);
  assert.equal(attack(a).dialog.configure, true);
  canvas.scene = c; f.done(); game.scenes.delete(out.id);
});
await t("3 munición: si la puesta está a 0, otra pila (también en la tirada); sin ninguna, no se dispara; un cargador no se bloquea", () => {
  const bow = { props: ["amm", "two"], range: { value: 80, long: 320 } }, ranged = { attack: { type: { value: "ranged" } } };
  let f = scene({ distFt: 30 }); arrows(f, "vacia", 0); arrows(f, "llena", 5);
  let a = act(f, item(f, bow), ranged);
  assert.equal(use(a).ok, true);
  const r = attack(a, "vacia");
  assert.deepEqual([r.config.ammunition, r.config.rolls[0].options.ammunition, r.dialog.configure], ["llena", "llena", false]);
  f.done();
  f = scene({ distFt: 30 }); arrows(f, "vacia", 0);
  let touched = 0; const it = item(f, bow); it.updateSource = () => { touched++; };
  assert.equal(use(act(f, it, ranged)).ok, false);
  assert.match(warns.at(-1), /sin munición/);
  const gun = act(f, item(f, { ...bow, name: "Pistola", system: { uses: { max: 6, spent: 1 } } }), { ...ranged, consumption: { targets: [{ type: "itemUses", value: "1" }] } });
  assert.equal(use(gun).ok, true);
  assert.equal(touched, 0, "el arma no se toca");
  f.done();
});

/* ---------- 2 ---------- */
await t("2 ventana de uso: fuera si no hay nada que elegir; se queda con nivel de espacio, cambio de concentración o tipos con opciones", () => {
  const f = scene(), cost = { consumption: { targets: [{ type: "itemUses", value: "1" }] } };
  const feat = (o = {}) => act(f, item(f, { type: "feat" }), { type: "utility", ...cost, ...o });
  assert.deepEqual(use(feat()), { ok: true, window: false });
  assert.equal(use(feat(), { scaling: undefined }).window, true, "nivel del espacio");
  assert.equal(use(feat(), { concentration: { begin: true } }).window, false, "primera concentración");
  f.pcA.statuses.add("concentrating");
  assert.equal(use(feat(), { concentration: { begin: true } }).window, true, "cambiar de concentración");
  assert.equal(use(feat({ type: "summon" })).window, true);
  game.user = F.gmUser; assert.equal(use(feat()).window, true, "a un GM no se le toca");
  f.done();
});
await t("2 Ataque furtivo tras un impacto con ventaja: ni ventana de uso ni de daño, y del tipo del arma; sin saber el tipo, se pregunta", async () => {
  const f = scene();
  const dagger = item(f, { name: "Daga", props: ["fin", "lgt", "thr"], system: { damage: { base: { types: new Set(["piercing"]) } } } });
  const sneak = act(f, item(f, { name: "Sneak Attack", type: "feat", identifier: "sneak-attack" }), { type: "damage", consumption: { targets: [{ type: "itemUses", value: "1" }] }, damage: { parts: [{ types: new Set(["bludgeoning", "piercing", "slashing"]) }] } });
  const dmg = () => roll("Damage", sneak, [{ options: { types: ["bludgeoning", "piercing", "slashing"], type: "bludgeoning" } }]);
  assert.equal(dmg().dialog.configure, true, "sin ataque anterior no se sabe el tipo");
  Hooks.callAll("dnd5e.rollAttackV2", [{ total: 20, formula: "2d20adv + 5", options: { advantageMode: 1 } }], { subject: act(f, dagger) });
  await Mi.settle(5);
  assert.deepEqual(use(sneak), { ok: true, window: false });
  const r = dmg();
  assert.deepEqual([r.dialog.configure, r.config.rolls[0].options.type], [false, "piercing"]);
  f.done();
});

/* ---------- 4 ---------- */
await t("4 una ventana ajena en GM-Auto durante un combate queda en el registro, una vez; una hoja o sin combate, no", () => {
  const f = fight(null, null), w = M.getWindows();
  class ReactionDialog { constructor() { this.title = "Reacción"; this.actor = { name: "Darian" }; } } class ActorSheet { title = "Darian"; }
  const d = new ReactionDialog();
  w.onRender(d); w.onRender(d); w.onRender(new ActorSheet());
  const ev = f.events("executor-dialog");
  assert.deepEqual(ev.map((e) => [e.dialog, e.title, e.actor]), [["ReactionDialog", "Reacción", "Darian"]]);
  f.combat.started = false; w.onRender(new ReactionDialog()); assert.equal(f.events("executor-dialog").length, 1);
  f.done();
});

/* ---------- 5 ---------- */
for (const [hp, dead] of [[1, true], [100, false]]) await t(`5 ataque de oportunidad que ${dead ? "mata: el hostil no sigue moviéndose ni ataca" : "no mata: sigue"}, con el daño 200 ms después del resultado`, async () => {
  F.setSetting("oaPcToNpc", true);
  const f = fight(null, null, { hp }), api = M.getCombatApi(), old = { ask: api.prompts.ask, wait: api.waitOaResult };
  const sword = Mi.activity(f.pcA); sword.item.system.equipped = true; f.pcA.testUserPermission = () => true;
  const pl = { ...PLAYER, active: true, character: f.pcA }; game.users.set(pl.id, pl);
  api.prompts.ask = async () => ({ answered: true, button: `atacar:${sword.item.id}`, id: "q" });
  Mi.dice.attack = [30]; Mi.dice.damage = [8];
  api.waitOaResult = async () => { setTimeout(() => { sword.use(); }, 200); return { hit: true, total: 30, damage: 8 }; };
  const cells = [6, 7, 8, 9].map((c) => ({ c, r: 5 }));
  const moved = await M.moveWithOa(f.s, f.npc, cells, M.gridInfo(f.s), { combat: f.combat, occ: { blockEnd: new Set() } });
  assert.equal(moved.via === "derribado en la oportunidad", dead, moved.via);
  assert.equal(f.hp(), dead ? 0 : 92);
  Object.assign(api.prompts, { ask: old.ask }); api.waitOaResult = old.wait; game.users.delete(pl.id); F.setSetting("oaPcToNpc", false);
  f.done();
});

/* ---------- 6 ---------- */
await t("6 Uncanny Metabolism tras una ventana de 7 s: el plazo cuenta desde que se gasta, y la recuperación se reconoce", async () => {
  const f = scene(), real = Date.now; let now = real(); Date.now = () => now;
  try {
    const um = act(f, item(f, { name: "Uncanny Metabolism", type: "feat", identifier: "uncanny-metabolism" }), { type: "heal", consumption: { targets: [{ type: "itemUses", target: "", value: "1" }] } });
    const sent = []; game.user = { ...game.user }; const v = M.getV114();
    const focus = item(f, { name: "Focus Point", type: "feat", identifier: "monks-focus", system: { uses: { max: 2, spent: 1 } } });
    focus.parent = f.pcA; focus.documentName = "Item";
    v.clientInit({ request: async (op, d) => { if (d.op === "integrity") sent.push(d.change); return {}; } });
    Mi.target(); F.uuids.set(f.pcA.uuid, f.pcA);
    // El jugador acepta la oferta y tarda 7 s con la ventana de dnd5e abierta (18:39:53 → 18:40:00).
    um.use = async () => { if (Hooks.call("dnd5e.preUseActivity", um, {}, {}, {}) === false) return; now += 7000; return {}; };
    assert.deepEqual(await M.getCombatApi().prompts.clientActions["uncanny-metabolism"]({ data: { actorUuid: f.pcA.uuid, itemId: um.item.id } }, "yes"), { used: true });
    Hooks.call("dnd5e.preActivityConsumption", um, {}, {});
    Hooks.callAll("preUpdateItem", focus, { system: { uses: { spent: 0 } } }, {}, game.user.id);
    assert.ok(sent.length, "llega a la integridad");
    assert.deepEqual([sent[0].viaActivity, sent[0].crossRecovery], [true, "Uncanny Metabolism"]);
    // A mano, mucho después: sin recuperación cruzada.
    now += 60000; sent.length = 0;
    Hooks.callAll("preUpdateItem", focus, { system: { uses: { spent: 0 } } }, {}, game.user.id);
    assert.equal(sent[0].crossRecovery, null);
  } finally { Date.now = real; f.done(); }
});

/* ---------- 7 y 9 ---------- */
await t("7 atacar sin objetivo se para antes de gastar nada, al usar y desde la tarjeta; un área sí puede", () => {
  const f = scene({ target: false });
  for (const it of [{ props: ["fin"] }, { type: "feat", identifier: "unarmed-strike" }, { type: "spell" }]) {
    const a = act(f, item(f, it)), k = warns.length;
    assert.equal(use(a).ok, false); assert.equal(attack(a).cancelled, true);
    assert.match(warns[k], /marca antes un objetivo/);
  }
  assert.equal(use(act(f, item(f, { type: "spell" }), { target: { template: { type: "line" } } })).ok, true);
  Mi.target(f.npc); assert.equal(use(act(f, item(f, {}))).ok, true);
  game.user = F.gmUser; Mi.target(); assert.equal(attack(act(f, item(f, {}))).cancelled, false, "el GM y la IA no pasan por aquí");
  f.done();
});
const charm = (f, o = {}) => f.pcA.createEmbeddedDocuments("ActiveEffect", [{ name: "Hechizado", statuses: ["charmed"], flags: { [MOD]: { sourceToken: f.npc.uuid, ...o } } }]);
await t("9 hechizado: no puede atacar ni dañar a quien le hechizó; a otro, o sin daño, sí", async () => {
  const f = scene(); await charm(f);
  const sword = act(f, item(f, {})), k = warns.length;
  assert.equal(use(sword).ok, false); assert.match(warns[k], /te ha hechizado/);
  assert.equal(use(act(f, item(f, { type: "spell" }), { type: "save", damage: { parts: [{}] } })).ok, false);
  assert.equal(use(act(f, item(f, { type: "spell" }), { type: "utility" })).ok, true);
  const other = F.mkToken(f.s, F.mkActor({ name: "Otro", hp: 10 }), { c: 5, r: 4 }); Mi.target(other);
  assert.equal(use(sword).ok, true);
  f.done();
});
await t("9 el hechizo acaba al recibir daño solo si el conjuro lo dice, también con el primer daño del combate", async () => {
  for (const [flag, left] of [[true, 0], [false, 1]]) {
    const f = fight(null, null); await charm(f, { endsOnDamage: flag });
    f.pcA.system.attributes.hp.value = 40;
    Hooks.callAll("updateActor", f.pcA, { system: { attributes: { hp: { value: 40 } } } }, { [MOD]: { hpBefore: { value: 50, temp: 0 } } });
    await Mi.settle(20);
    assert.equal([...f.pcA.effects].filter((e) => [...(e.statuses ?? [])].includes("charmed")).length, left);
    f.done();
  }
});
await t("9 textos reales del SRD: qué hechizos acaban con el daño", () => {
  const text = (c, i) => get(c).items.find((x) => x.name === i).system.description.value;
  for (const [c, i] of [["Oni", "Charm Person"], ["Dryad", "Charm Monster"], ["Dryad", "Animal Friendship"], ["Incubus", "Hypnotic Pattern"], ["Ancient Green Dragon", "Modify Memory"]].filter(([c]) => get(c))) assert.equal(V.charmEndsOnDamage(text(c, i)), true, `${c}: ${i}`);
  for (const [c, i] of [["Aboleth", "Dominate Mind"], ["Succubus", "Dominate Person"], ["Lamia", "Geas"], ["Harpy", "Luring Song"]].filter(([c]) => get(c))) assert.equal(V.charmEndsOnDamage(text(c, i)), false, `${c}: ${i}`);
  assert.equal(V.charmEndsOnDamage("El objetivo queda hechizado hasta que el conjuro termine o hasta que tú o tus aliados le hagáis daño."), true);
  assert.equal(V.charmEndsOnDamage("Cada vez que recibe daño, repite la salvación y el efecto termina si la supera."), false);
});
await t("9 la IA deja escrito quién hechiza: el Oni lanza Hechizar persona y Darian ya no puede atacarle", async () => {
  const f = fight("Oni", null);
  const it = [...f.npcA.items].find((i) => i.name === "Charm Person"), a = [...it.system.activities][0];
  globalThis.__saveTotal = 1; F.setSetting("pcSavesInBrowser", false);
  await M.getAiActions().cast(f.s, f.npc, [f.pc], { kind: "save", item: it, activity: a, name: it.name, label: it.name, onSave: "none", conditions: ["charmed"], spellLevel: 0, uses: null }, { reason: "prueba" });
  assert.deepEqual(M.getV111().charmersOf(f.pcA), [f.npc.uuid]);
  f.done();
});

/* ---------- 8 ---------- */
function mkWorld(creatures, regions) {
  const live = new Map(creatures.map((a) => { const doc = L.liveCreature(a); doc.uuid = `Compendium.dnd5e.actors24.Actor.${a._id}`; doc.getTokenDocument = async (d) => ({ toObject: () => ({ ...d, name: d.name ?? doc.name, actorSrc: doc }) }); return [a._id, doc]; }));
  game.packs.set("dnd5e.actors24", { collection: "dnd5e.actors24", getUuid: (id) => `Compendium.dnd5e.actors24.Actor.${id}`, getDocument: async (id) => live.get(id) ?? null, getIndex: async () => creatures.map((a) => ({ _id: a._id, name: a.name, type: "npc", system: structuredClone(a.system) })) });
  game.actors.importFromCompendium = async (pk, id, data) => { const d = live.get(id); d.flags = { ...d.flags, ...data.flags }; game.actors.set(d.id, d); return d; };
  globalThis.Folder ??= { implementation: { create: async (d) => { const f = { id: "fold", ...d }; game.folders.set(f.id, f); return f; } } };
  const s = F.mkScene({ global: true }); s.width = s.height = 9000;
  regions.forEach((name, i) => { const box = { x: 200, y: 200 + i * 1600, width: 1400, height: 1400 }; s.regions.set(`r${i}`, { id: `r${i}`, name, parent: s, shapes: [{ type: "rectangle", ...box }], flags: {}, getFlag() { return null; }, elevation: {}, tokens: new Set(), testPoint: (p) => p.x >= box.x && p.x < box.x + box.width && p.y >= box.y && p.y < box.y + box.height }); });
  s.update = async () => {};
  s.unsetFlag = async (m, k) => { delete s.flags[m]?.[k]; };
  s.createEmbeddedDocuments = async (type, list) => list.map((d) => { const tk = F.mkToken(s, d.actorSrc, { c: d.x / 100, r: d.y / 100 }); Object.assign(tk, { name: d.name, hidden: d.hidden, flags: structuredClone(d.flags) }); return tk; });
  s.updateEmbeddedDocuments = async (type, ups) => { for (const u of ups) { const tk = s.tokens.get(u._id); if ("hidden" in u) tk.hidden = u.hidden; for (const [k, v] of Object.entries(u)) { const m = k.match(/^flags\.mazmorras-diarias\.(\w+)$/); if (m) (tk.flags[MOD] ??= {})[m[1]] = v; } } };
  return s;
}
const crOf = (tk) => Number(tk.actor.system.details.cr) || 0;
const s8 = mkWorld(ALL, ["Encuentro-A-0-1", "Encuentro-B-1-2", "Encuentro-C-3-3", "Encuentro-D-3-4", "Encuentro-E-2-5"]);
await t("8 Aprendiz, los 5 tipos de mapa, niveles 1 a 10, solo y en grupo: ninguna región vacía y nadie pasa del tope de VD", async () => {
  let k = 0;
  for (const level of [1, 2, 3, 5, 8, 10]) for (const size of [1, 4]) for (let rep = 0; rep < 3; rep++) {
    s8.tokens.clear();
    const cap = Math.max(0.25, level - (size <= 1 ? 2 : 1));
    const r = await M.startInstanceEncounters(s8, { level, size, difficultyOffset: -2 });
    assert.equal(r.regions.length, 5);
    for (const x of r.regions) { assert.ok(x.xp > 0, `nivel ${level}, ${size} PJ, ${x.region}: ${x.aviso}`); k++; }
    for (const tk of s8.tokens) assert.ok(crOf(tk) <= cap, `${tk.name} (VD ${crOf(tk)}) pasa de ${cap}`);
  }
  console.log(`     ${k} regiones, ninguna vacía`);
});
await t("8 las demás dificultades tampoco dejan regiones vacías", async () => {
  for (const level of [1, 2, 4, 7, 10]) for (const off of [-1, 0, 1, 3]) {
    s8.tokens.clear();
    for (const x of (await M.startInstanceEncounters(s8, { level, size: 1, difficultyOffset: off })).regions) assert.ok(x.xp > 0, `nivel ${level}, ${off}, ${x.region}: ${x.aviso}`);
  }
});
await t("8 jugado: sin criaturas de VD bajo en Mazmorra, la sala se llena con las de otros estilos, completas y bajo el tope", async () => {
  // Compendio sin ninguna criatura de hasta VD 1/4 que encaje en el estilo Mazmorra (hábitats y tipos del módulo).
  const dungeon = (a) => ["underdark", "urban", "planar", "any"].some((h) => (a.system.details.habitat?.value ?? []).some((x) => x.type === h));
  (await M.loadCatalog()).entries.splice(0, Infinity, ...(await M.loadCatalog()).entries.filter((c) => !(c.cr <= 0.25 && dungeon(get(c.original) ?? get(c.name)))));
  const s = mkWorld(ALL, ["Encuentro-A-1-1"]), from = M.allEvents().length;
  const r = await M.startInstanceEncounters(s, { level: 2, size: 1, difficultyOffset: -2 });
  const ev = M.allEvents().slice(from).filter((e) => e.type === "encounter-fill");
  assert.ok(ev.length && ev[0].added.length, "queda en el registro");
  assert.ok(r.regions[0].xp > 0, r.regions[0].aviso);
  for (const tk of s.tokens) { assert.ok(crOf(tk) <= 0.25); assert.equal(await M.blockIncomplete(s, [tk.id], "prueba").then((x) => x.length), 1); }
  console.log(`     ${r.regions[0].composicion}`);
});
await t("8 estilo que no da para un encuentro: entran completas de otros estilos de la misma ventana de PX; si se basta, ninguna", () => {
  const own = [{ key: "a", xp: 700 }], others = [{ key: "b", xp: 50 }, { key: "c", xp: 100 }, { key: "d", xp: 5000 }, { key: "e", xp: 10 }];
  assert.deepEqual(V.otherStyleFill({ own, others, lo: 25, hi: 1000, weakest: 150 }).map((c) => c.key), ["b", "c"]);
  assert.deepEqual(V.otherStyleFill({ own: [{ key: "a", xp: 50 }], others, lo: 25, hi: 1000, weakest: 150 }), []);
  assert.equal(V.fillRatio([50], 165).toFixed(2), "0.91"); assert.equal(V.fillRatio([10], 1000, 14), 0.14); assert.equal(V.fillRatio([], 100), 0);
});
await t("8 el aviso de una región vacía dice el motivo real", () => {
  assert.match(V.emptyRegionWhy({ inside: 7, incomplete: 0, crCap: 0.25 }), /tope de VD de Aprendiz \(1\/4\)/);
  assert.match(V.emptyRegionWhy({ inside: 7, incomplete: 7 }), /incompletas/);
  assert.match(V.emptyRegionWhy({ inside: 7, cands: 3 }), /presupuesto/);
  assert.equal(V.emptyRegionWhy({ inside: 7, cands: 3, chosen: 1 }), null);
});

/* ---------- control ---------- */
await t("ningún módulo de combate o IA usa una función de `ctx` que main.mjs no le pasa (ctx.isDungeonScene, 1.1.6–1.1.15)", () => {
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  const main = strip(readFileSync(`${root}/scripts/main.mjs`, "utf8"));
  const keysAt = (i) => { let d = 0, expect = true; const out = new Set(); for (let k = i; k < main.length; k++) { const c = main[k];
    if ("\"'`".includes(c)) { k++; while (main[k] !== c) { if (main[k] === "\\") k++; k++; } continue; }
    if ("{[(".includes(c)) { d++; continue; } if ("}])".includes(c)) { if (!--d) break; continue; }
    if (d !== 1) continue; if (c === ",") { expect = true; continue; }
    if (expect && /[A-Za-z_$]/.test(c)) { const m = /^(?:get |async )?([A-Za-z_$][\w$]*)/.exec(main.slice(k, k + 80)); out.add(m[1]); k += m[0].length - 1; expect = false; } } return out; };
  const from = Object.fromEntries([...main.matchAll(/import \{([^}]*)\} from "\.\/([^"]+)"/g)].flatMap((m) => m[1].split(",").map((x) => [x.trim(), m[2]])));
  let checked = 0;
  for (const m of main.matchAll(/\b(init[A-Z]\w*)\((\{|combatCtx)/g)) {
    if (!from[m[1]]) continue;
    const keys = keysAt(m[2] === "{" ? m.index + m[0].length - 1 : main.indexOf("{", main.indexOf("const combatCtx =")));
    const used = [...strip(readFileSync(`${root}/scripts/${from[m[1]]}`, "utf8")).matchAll(/\bctx\??\.([A-Za-z_$][\w$]*)/g)].map((x) => x[1]);
    assert.deepEqual([...new Set(used)].filter((u) => !keys.has(u)), [], m[1]);
    checked++;
  }
  assert.ok(checked >= 17, `solo ${checked} módulos revisados`);
});

await t("ningún error inesperado en el registro", () => { assert.deepEqual(M.allEvents().filter((e) => e.type === "error").map((e) => `${e.where}: ${e.msg}`), []); });

console.log(`\n${n - fail}/${n} pruebas`);
process.exit(fail ? 1 : 0);
