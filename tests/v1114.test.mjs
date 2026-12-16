// v1.1.14 (node tests/v1114.test.mjs <ruta del módulo>): auditoría TOTAL de las criaturas. Decisiones del usuario (16/12): todo lo
// que tiene una criatura se evalúa y se usa; lo que no se reconoce es «falta»; lo que falta, fuera del combate.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
const root = process.argv[2];
globalThis.__MAZMORRA_TEST__ = true;
await import(`${root}/scripts/main.mjs`);
Hooks.callAll("init");
F.setSetting("executorUser", "gm1");
Hooks.callAll("ready");
const M = globalThis.__mazmorra;
for (const k of ["pcSavesInBrowser", "npcFlee", "oaPcToNpc"]) F.setSetting(k, false);
globalThis.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = Number(this.formula) || 6; return this; } evaluateSync() { this.total = Number(this.formula) || 0; return this; } async toMessage() {} };
const V = await import(`${root}/scripts/rules/v1114.mjs`);
const T = await import(`${root}/scripts/data/srd-creature-text.mjs`);
const { initAbilities } = await import(`${root}/scripts/ai/abilities.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 8).join("\n     ")}`); } };
const ALL = L.loadCreatures(root);
const REAL = ALL.filter((a) => a.system.details.cr != null); // sin las invocadas por conjuros
const get = (name) => REAL.find((a) => a.name === name);
const feat = (over) => ({ _id: "x", name: "Nuevo", type: "feat", effects: [], system: { identifier: "nuevo", description: { value: "" }, activities: [], ...over } });
const npc = (...items) => ({ name: "Prueba", system: { details: { cr: 1 }, abilities: {}, attributes: { movement: { walk: 30 } } }, items });

await t("barrera: las 380 criaturas, cada objeto y cada frase con su veredicto, y ningún «se usa» sin ejecutor", () => {
  let elements = 0;
  for (const a of ALL) {
    const au = V.auditCreature(a);
    for (const e of au.elements) {
      elements++;
      assert.ok(["used", "none", "missing"].includes(e.status), `${a.name} / ${e.item}: sin veredicto`);
      assert.ok(e.why, `${a.name} / ${e.item}: sin motivo`);
      if (e.status === "used") assert.ok(V.EXECUTORS[e.by], `${a.name} / ${e.item}: ejecutor «${e.by}» desconocido`);
    }
    for (const i of a.items) if (!i.flags?.dnd5e?.cachedFor) assert.ok(au.elements.some((e) => e.item === i.name), `${a.name}: ${i.name} sin evaluar`);
    assert.equal(au.playable, au.elements.every((e) => e.status !== "missing"), `${a.name}: jugable con algo que falta`);
  }
  console.log(`     ${elements} elementos evaluados`);
});
await t("cada ejecutor existe en el código", () => {
  for (const [k, e] of Object.entries(V.EXECUTORS)) {
    const src = fs.readFileSync(`${root}/${e.file}`, "utf8");
    assert.match(src, new RegExp(`(?:function|const)\\s+${e.fn}\\b`), `${k}: no encuentro ${e.fn} en ${e.file}`);
  }
});
await t("lo desconocido nunca es bueno: frase, rasgo vacío, conjuro, actividad, defensa a mano y ficha vacía", () => {
  assert.equal(V.sentenceVerdict("X devours the hopes of its enemies.").status, "missing");
  assert.equal(V.sentenceVerdict("The target has the Prone condition and loses an eye.", { statuses: ["prone"] }).status, "missing", "una coletilla de más no pasa");
  assert.equal(V.spellVerdict("power-word-dance", "Power Word Dance").status, "missing");
  for (const i of [feat({}), feat({ description: { value: "<p>Hace algo raro.</p>" } }), feat({ activities: [{ type: "enchant", activation: { type: "action" } }] }), feat({ activities: [{ type: "heal", activation: { type: "special" } }] })]) assert.equal(V.auditCreature(npc(i)).playable, false);
  assert.equal(V.auditCreature({ name: "Nada", items: [] }).playable, false);
  const a = npc(); a.system.traits = { dr: { value: [], custom: "armas no mágicas" } };
  assert.equal(V.auditCreature(a).playable, false);
});
await t("estado escrito pero sin efecto en los datos → falta; con el efecto → se usa", () => {
  const s = "If the target is a Large or smaller creature, it has the Prone condition.";
  assert.equal(V.sentenceVerdict(s, {}).status, "missing");
  assert.equal(V.sentenceVerdict(s, { statuses: ["prone"] }).by, "effects");
});
await t("casos que se escaparon: Trasgo, Mago, Jabalí y Deva quedan fuera y dicen por qué; el Zombi ya entra (1.1.15, P1)", () => {
  const why = (name) => V.auditCreature(get(name)).missing.join(" | ");
  assert.equal(why("Zombie"), "");
  assert.match(why("Goblin Warrior"), /Esconderse/);
  assert.match(why("Mage"), /Counterspell/);
  assert.match(why("Boar"), /Gore/);
  assert.match(why("Deva"), /Lesser Restoration/);
  assert.match(why("Hydra"), /Reactive Heads/);
});
await t("una versión de Midi que no se puede apartar: Parada y Resistencia legendaria son «falta»", () => {
  assert.equal(V.auditCreature(get("Knight")).playable, true);
  const k = V.auditCreature(get("Knight"), { midi: true });
  assert.equal(k.playable, false);
  assert.match(k.missing.join(), /Parada.*Midi-QOL/);
  assert.equal(V.auditCreature(get("Wolf"), { midi: true }).playable, true);
});
await t("ficha traducida: con el original de Babele o con la tabla del SRD, el mismo resultado; sin texto inglés, ninguna", () => {
  const es = "<p>El objetivo tiene la condición de derribado y la criatura realiza dos ataques con su garra.</p>";
  for (const a of REAL) {
    const want = V.auditCreature(a).playable;
    const tr = structuredClone(a);
    for (const i of tr.items) if (i.type !== "spell" && i.system.description.value) i.system.description.value = es;
    tr.name = "Criatura"; tr.originalName = T.srdName(a._id);
    assert.equal(V.auditCreature(tr, { fallback: (it) => T.srdText(a._id, it._id) }).playable, want, `${a.name} (tabla)`);
    const bab = structuredClone(tr);
    bab.items.forEach((i, k) => { i.flags = { ...i.flags, babele: { originalPayload: { description: a.items[k].system.description.value } } }; });
    assert.equal(V.auditCreature(bab).playable, want, `${a.name} (Babele)`);
    if (a.items.some((i) => i.type !== "spell" && i.system.description.value)) assert.equal(V.auditCreature(tr).playable, false, `${a.name}: sin texto inglés no entra`);
  }
});
await t("filtro: una criatura sin ficha o que da error queda fuera (antes pasaba)", async () => {
  const good = { ...structuredClone(get("Wolf")), toObject() { return structuredClone(get("Wolf")); }, uuid: "c.ok", items: new Map(), system: {} };
  const bad = { name: "Rota", uuid: "c.mal", system: {}, items: new Map(), toObject() { throw new Error("ficha rota"); } };
  const ab = initAbilities({ MOD: "mazmorras-diarias", addEvent() {} });
  const pack = { getDocument: async (id) => ({ ok: good, mal: bad })[id] ?? null };
  const r = await ab.filterPlayable(pack, ["ok", "mal", "no"].map((id) => ({ id, uuid: `c.${id}`, name: id, cr: 0 })));
  assert.deepEqual(r.playable.map((x) => x.name), ["ok"]);
  assert.deepEqual(r.excluded.map((x) => x.name), ["mal", "no"]);
});
await t("ventana: se amplía con completas cercanas que quepan; asegura una barata; vacía si no hay", () => {
  const c = (xp) => ({ xp });
  const w = V.completeWindow({ complete: [c(25), c(450), c(9000)], lo: 100, hi: 300, weakest: 50, strongest: 1000 });
  assert.deepEqual(w.window.map((x) => x.xp).sort((a, b) => a - b), [25, 450]);
  assert.equal(V.completeWindow({ complete: [], lo: 1, hi: 2 }).empty, true);
  assert.equal(V.completeWindow({ complete: [c(9000)], lo: 1, hi: 2, strongest: 100 }).empty, true, "nunca una que no cabe");
  assert.equal(V.completeWindow({ complete: [c(100), c(150), c(200)], lo: 100, hi: 300, weakest: 100, strongest: 1000 }).widened, 0);
});
await t("al crear el combate: la incompleta se oculta y no entra; la completa sí", async () => {
  const s = F.mkScene({ global: true });
  const pc = F.mkToken(s, F.mkActor({ name: "Héroe", type: "character", owner: true, hp: 50, max: 50 }), { c: 5, r: 5, disposition: 1 });
  const zombie = F.mkToken(s, L.liveCreature(get("Rust Monster")), { c: 9, r: 5 }), skeleton = F.mkToken(s, L.liveCreature(get("Skeleton")), { c: 9, r: 8 });
  assert.deepEqual(await M.blockIncomplete(s, [pc.id, zombie.id, skeleton.id], "prueba"), [pc.id, skeleton.id]);
  assert.deepEqual([zombie.hidden, zombie.flags["mazmorras-diarias"].ignore, skeleton.hidden], [true, true, false]);
  const ev = M.allEvents().filter((e) => e.type === "creature-blocked").at(-1);
  assert.match(ev.motivos.join(), /Antennae/); // descartada por el usuario: nunca estará completa
  game.scenes.delete(s.id);
});

/** Compendio simulado con las criaturas del SRD y escena con regiones, para poblar una mazmorra de verdad. */
function mkWorld(creatures, regions) {
  const live = new Map(creatures.map((a) => {
    const doc = L.liveCreature(a);
    doc.uuid = `Compendium.dnd5e.actors24.Actor.${a._id}`;
    doc.getTokenDocument = async (d) => ({ toObject: () => ({ ...d, name: d.name ?? doc.name, actorSrc: doc }) });
    return [a._id, doc];
  }));
  const pack = { collection: "dnd5e.actors24", getUuid: (id) => `Compendium.dnd5e.actors24.Actor.${id}`, getDocument: async (id) => live.get(id) ?? null,
    getIndex: async () => creatures.map((a) => ({ _id: a._id, name: a.name, type: "npc", system: structuredClone(a.system) })) };
  game.packs.set("dnd5e.actors24", pack);
  game.actors.importFromCompendium = async (pk, id, data) => { const d = live.get(id); d.flags = { ...d.flags, ...data.flags }; game.actors.set(d.id, d); return d; };
  globalThis.Folder ??= { implementation: { create: async (d) => { const f = { id: "fold", ...d }; game.folders.set(f.id, f); return f; } } };
  const s = F.mkScene({ global: true });
  s.width = s.height = 6000;
  regions.forEach((name, i) => {
    const box = { x: 200, y: 200 + i * 1600, width: 1400, height: 1400 };
    const r = { id: `r${i}`, name, parent: s, shapes: [{ type: "rectangle", ...box }], flags: {}, getFlag() { return null; }, elevation: {}, tokens: new Set(), testPoint: (p) => p.x >= box.x && p.x < box.x + box.width && p.y >= box.y && p.y < box.y + box.height };
    s.regions.set(r.id, r);
  });
  s.update = async () => {};
  s.createEmbeddedDocuments = async (type, list) => list.map((d) => { const tk = F.mkToken(s, d.actorSrc, { c: d.x / 100, r: d.y / 100 }); Object.assign(tk, { name: d.name, hidden: d.hidden, flags: structuredClone(d.flags) }); return tk; });
  return s;
}
await t("poblar de principio a fin: en los 5 tipos de mapa y niveles 1 a 10, solo criaturas completas (Midi activo o no)", async () => {
  const pop = game.modules.get("mazmorras-diarias")?.api?.populate ?? M.core.populateScene;
  const complete = { false: new Set(REAL.filter((a) => V.auditCreature(a).playable).map((a) => a.name)), true: new Set(REAL.filter((a) => V.auditCreature(a, { midi: true }).playable).map((a) => a.name)) };
  let placed = 0; const rows = [];
  const s = mkWorld(REAL, ["Encuentro-A-1-1", "Encuentro-B-2-2", "Encuentro-C-1-3"]);
  const s2 = mkWorld(REAL, ["Encuentro-A-2-4", "Encuentro-B-1-5", "Encuentro-C-3-5"]);
  for (const midi of [false, true]) {
    M.getCombatApi().useMidi = () => midi;
    for (const lv of [1, 3, 5, 8, 10]) for (const sc of [s, s2]) {
      sc.tokens.clear();
      const rep = await pop(sc, { levels: [lv, lv], reason: "prueba" });
      assert.equal(rep.length, 3);
      for (const r of rep) { assert.ok(r.criaturas > 0, `${r.region} nivel ${lv}: vacía`); rows.push(Number.parseInt(r.coberturaMin, 10)); }
      for (const tk of sc.tokens) { placed++; const name = tk.actor.name; assert.ok(complete[midi].has(name), `${name} (Midi ${midi}) no está completa`); }
    }
  }
  M.getCombatApi().useMidi = () => false;
  console.log(`     ${placed} criaturas colocadas en 60 regiones; peor cobertura del presupuesto: ${Math.min(...rows)} %, media ${Math.round(rows.reduce((a, b) => a + b, 0) / rows.length)} %`);
  for (const x of [s, s2]) game.scenes.delete(x.id);
});

const regens = (d) => M.allEvents().filter((e) => e.type === "ai-regen" && (e.npc === d.npc.name || e.npc === "Oni")).slice(seenRegens).map((e) => { seenRegens++; return e; });
let seenRegens = 0;
await t("Oni herido: se regenera 10 al empezar cada turno y además ataca; el chat y el registro lo dicen", async () => {
  const d = await L.duel(M, get("Oni"), { rounds: 2, distFt: 5, between: (r, c) => { c.npcA.system.attributes.hp.value = 100; } });
  const regen = regens(d);
  assert.deepEqual(regen.map((e) => [e.heal, e.hp]), [[10, "100 → 110"], [10, "100 → 110"]]);
  assert.ok(d.events.some((e) => e.type === "ai-attack"), "no gasta su acción");
  assert.ok(!d.events.some((e) => e.type === "ai-heal"), "la IA no la usa como curación");
});
await t("Regeneración: no pasa del máximo, no actúa a PG completos ni a 0, y una sola vez aunque el turno arranque dos veces", async () => {
  const at = async (hp, twice = false) => { const d = await L.duel(M, get("Oni"), { rounds: 1, distFt: 60, between: async (r, c) => { c.npcA.system.attributes.hp.value = hp; if (twice) await M.npcTurnStartRecover(c.combat, c.combat.combatant); } }); return regens(d); };
  assert.equal((await at(195))[0].heal, 5);
  assert.match((await at(200))[0].skip, /máximo/);
  assert.match((await at(0))[0].skip, /0 PG/);
  assert.equal((await at(50, true)).length, 1);
  for (const name of ["Troll", "Troll Limb", "Shield Guardian"]) assert.ok(V.regenerationOf(get(name).items.find((i) => i.name === "Regeneration")), name);
  assert.equal(V.regenerationOf({ system: { identifier: "healing-touch", activities: [{ type: "heal", activation: { type: "action" }, healing: { bonus: "10" } }] } }), null, "una curación normal no");
});
await t("Vuelo rasante solo volando; Ágil siempre; nadie más", () => {
  const items = (name) => get(name).items.map((i) => ({ name: i.name, identifier: i.system.identifier }));
  assert.equal(V.noProvokeTrait(items("Giant Wasp"), "fly"), "Flyby");
  assert.equal(V.noProvokeTrait(items("Giant Wasp"), "walk"), null);
  assert.equal(V.noProvokeTrait(items("Rat"), "walk"), "Agile");
  assert.equal(V.noProvokeTrait(items("Wolf"), "walk"), null);
});
await t("Vuelo rasante en juego: la Avispa gigante se aleja del PJ y no se le pregunta por el ataque de oportunidad; el Lobo sí", async () => {
  F.setSetting("oaPcToNpc", true);
  const asked = async (name) => {
    const d = await L.duel(M, get(name), { rounds: 0, distFt: 5 });
    game.scenes.set(d.scene.id, d.scene); game.combats.set(d.combat.id, d.combat);
    const api = M.getCombatApi(), old = api.prompts.ask;
    let q = 0; api.prompts.ask = async () => { q++; return { answered: true, button: "no" }; };
    const g = M.gridInfo(d.scene), cells = [5, 6, 7, 8, 9].map((c) => ({ c, r: 10 }));
    await M.moveWithOa(d.scene, d.npc, cells, g, { combat: d.combat, occ: { blockEnd: new Set() } });
    api.prompts.ask = old; game.combats.delete(d.combat.id); game.scenes.delete(d.scene.id);
    return q;
  };
  assert.equal(await asked("Wolf"), 1);
  assert.equal(await asked("Giant Wasp"), 0);
  F.setSetting("oaPcToNpc", false);
});

// Alternativas de la misma acción que el motor básico no llega a elegir (sin plan del LLM). Backlog 1.1.14 #2, «uso real». Solo puede
// menguar: si aparece otra, una criatura «completa» tiene algo que no usa.
const UNUSED = new Set(["Constrictor Snake / Bite", "Dragon Turtle / Tail", "Hobgoblin Warrior / Longsword", "Gnoll Warrior / Rend", "Ogre / Javelin", "Bandit Captain / Scimitar",
  "Bandit / Scimitar", "Guard Captain / Javelin", "Knight / Greatsword", "Scout / Shortsword", "Tough / Mace", "Warrior Veteran / Greatsword"]);
await t("JUGANDO turnos: las criaturas completas usan cada ataque, salvación y conjuro, sin errores (salvo las alternativas anotadas)", async () => {
  const TYPES = new Set(["ai-attack", "ai-cast", "ai-riders", "ai-use", "ai-heal", "ai-utility", "ai-drain"]);
  let k = 0, creatures = 0, total = 0;
  const RollOld = globalThis.Roll;
  globalThis.Roll = class extends RollOld { async evaluate() { this.total = Number(this.formula) || (k++ % 3 ? 6 : 1); return this; } };
  const unused = [], errors = [];
  for (const a of REAL) {
    if (!V.auditCreature(a).playable) continue;
    creatures++;
    const want = new Set(a.items.filter((i) => !i.flags?.dnd5e?.cachedFor && i.system.activities?.some((x) => ["attack", "save", "heal", "damage", "cast"].includes(x.type) && ["action", "bonus"].includes(x.activation?.type))).map((i) => i.name));
    // v1.1.15: un rasgo que solo lanza conjuros se comprueba conjuro a conjuro (los que el módulo dice que usa).
    for (const i of a.items) {
      if (!want.has(i.name) || !i.system.activities.every((x) => x.type === "cast")) continue;
      want.delete(i.name);
      for (const s of a.items) if (s.type === "spell" && String(s.flags?.dnd5e?.cachedFor ?? "").includes(i._id) && V.spellVerdict(s.system.identifier, s.name).status === "used") want.add(s.name);
    }
    // v1.1.15: un rasgo entero sin efecto, aprobado por el usuario (Heart Sight del Duende), no se espera ver en juego.
    for (const n of [...want]) if (V.auditCreature(a).elements.filter((e) => e.item === n).every((e) => e.status === "none")) want.delete(n);
    total += want.size;
    for (const distFt of [5, 15, 40, 90, 150]) {
      if (!want.size) break;
      const d = await L.duel(M, a, { rounds: 12, distFt, between: (r, c) => { c.pcA.effects.clear(); c.pcA.statuses.clear(); c.npcA.system.attributes.hp.value = r > 8 ? 60 : 200; if (r % 4 === 1) c.pcA.statuses.add("prone"); if (r % 4 === 2) c.pcA.statuses.add("grappled"); } });
      for (const e of d.events) {
        if (e.type === "error") errors.push(`${a.name}: ${e.where} ${e.msg}`);
        if (TYPES.has(e.type)) { const s = JSON.stringify(e); for (const w of [...want]) if (s.includes(w)) want.delete(w); }
      }
    }
    for (const w of want) unused.push(`${a.name} / ${w}`);
  }
  globalThis.Roll = RollOld;
  console.log(`     ${creatures} criaturas, ${total} habilidades, ${unused.length} sin usar (anotadas)`);
  assert.deepEqual([...new Set(errors)], []);
  assert.deepEqual(unused.filter((x) => !UNUSED.has(x)), []);
});

const cat = REAL.map((a) => V.auditCreature(a)), sum = V.creatureSummary(cat);
console.log(`\n     SRD: ${sum.playable}/${sum.creatures} completas sin Midi-QOL; ${V.creatureSummary(REAL.map((a) => V.auditCreature(a, { midi: true }))).playable} con Midi-QOL activo. Falta: ${sum.reasons.length} motivos distintos`);
console.log(`\n${n - fail}/${n} pruebas de la v1.1.14`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
