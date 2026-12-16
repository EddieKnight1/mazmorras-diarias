// v1.1.13 (node tests/v1113-turns.test.mjs <ruta del módulo>): las criaturas jugables del SRD 5.2 JUEGAN turnos contra un PJ
// solo y tienen que usar sus habilidades de salvación con su CD. La auditoría de la 1.1.12 solo miraba los datos: daba por
// jugable la Mirada del Basilisco y la IA no la eligió ni una vez en 27 turnos (log del 16/12).
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
const root = process.argv[2];
globalThis.__MAZMORRA_TEST__ = true;
await import(`${root}/scripts/main.mjs`);
Hooks.callAll("init");
F.setSetting("executorUser", "gm1");
Hooks.callAll("ready");
const M = globalThis.__mazmorra, MOD = "mazmorras-diarias";
const { auditActor } = await import(`${root}/scripts/rules/v1112.mjs`);
for (const k of ["pcSavesInBrowser", "npcFlee", "oaPcToNpc"]) F.setSetting(k, false);
let die = () => 6;
globalThis.Roll = class { constructor(f) { this.formula = f; } evaluateSync() { this.total = Number(this.formula) || 0; return this; } async evaluate() { this.total = die(); return this; } async toMessage() {} };
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 6).join("\n     ")}`); } };
const ALL = L.loadCreatures(root);
const creature = (name) => ALL.find((a) => a.name === name);
const casts = (d, re) => d.events.filter((e) => e.type === "ai-cast" && re.test(e.spell));
const bites = (d) => d.events.filter((e) => e.type === "ai-attack" && e.target);
const clean = (r, c) => { c.pcA.effects.clear(); c.pcA.statuses.clear(); };

await t("basilisco (caso del log): un PJ solo, a 25 ft → mira (CD 12, Con) y en el mismo turno avanza y muerde", async () => {
  const d = await L.duel(M, creature("Basilisk"), { rounds: 1, distFt: 25 });
  const [c] = casts(d, /Petrifying Gaze/);
  assert.ok(c, "usa la Mirada");
  assert.deepEqual([c.dc, c.dcFrom, c.ability, c.area.shape, c.paid], [12, "datos", "con", "cone", "itemUses"]);
  assert.match(c.targets[0], /con 1 vs CD 12 → falla, restrained/);
  assert.equal(bites(d).length, 1, "y muerde (la Mirada es acción adicional)");
});
await t("basilisco a 45 ft: fuera del cono, se acerca y mira al terminar de moverse; a 90 ft dice por qué no", async () => {
  assert.equal(casts(await L.duel(M, creature("Basilisk"), { rounds: 1, distFt: 45 }), /Gaze/).length, 1);
  const far = await L.duel(M, creature("Basilisk"), { rounds: 1, distFt: 90 });
  assert.equal(casts(far, /Gaze/).length, 0);
  assert.ok(far.events.some((e) => e.type === "ai-area-skip" && /no alcanza/.test(e.why[0])), "motivo en el registro");
});
await t("basilisco: supera la salvación → sin estado", async () => {
  const d = await L.duel(M, creature("Basilisk"), { rounds: 1, distFt: 25, saveTotal: 12 });
  assert.match(casts(d, /Gaze/)[0].targets[0], /12 vs CD 12 → salva/);
  assert.equal(d.pcA.effects.size, 0);
});
await t("recarga 4–6: con un 3 no mira otra vez; con un 4 sí. Una tirada por turno aunque el turno arranque dos veces", async () => {
  die = () => 3;
  assert.equal(casts(await L.duel(M, creature("Basilisk"), { rounds: 4, distFt: 10, between: clean }), /Gaze/).length, 1);
  die = () => 4;
  const d = await L.duel(M, creature("Basilisk"), { rounds: 4, distFt: 10, between: clean });
  assert.equal(casts(d, /Gaze/).length, 4);
  let rolls = 0; die = () => { rolls++; return 3; };
  await L.duel(M, creature("Basilisk"), { rounds: 2, distFt: 10, between: async (r, c) => { clean(r, c); await M.npcTurnStartRecover(c.combat, c.combat.combatant); } });
  assert.equal(rolls, 1);
  die = () => 6;
});
await t("un muro entre el basilisco y el PJ: la Mirada no lo atraviesa", async () => {
  const d = await L.duel(M, creature("Basilisk"), { rounds: 1, distFt: 25, walls: [{ c: [700, 0, 700, 3000] }] });
  assert.equal(casts(d, /Gaze/).length, 0);
});
await t("Gorgona: las dos fases están en UNA actividad: el primer fallo solo Apresa (no petrifica de golpe)", async () => {
  const d = await L.duel(M, creature("Gorgon"), { rounds: 1, distFt: 20 });
  assert.ok(casts(d, /Petrifying Breath/).length);
  const st = [...d.pcA.effects.values()].flatMap((e) => [...e.statuses]);
  assert.ok(st.includes("restrained") && !st.includes("petrified"), st.join());
  const f = [...d.pcA.effects.values()][0].flags[MOD];
  assert.deepEqual([f.saveDc, f.saveAbility], [15, "con"], "la CD queda guardada para la segunda salvación");
  // segunda fase
  const gaze = d.npcA.items.find((i) => i.name === "Petrifying Breath");
  d.pcA.effects.clear();
  await M.getCombatApi().activityEffects([...gaze.system.activities][0], d.pcA, { why: "segunda", extraFlags: { followUpFinal: true } });
  assert.deepEqual([...d.pcA.effects.values()].flatMap((e) => [...e.statuses]), ["petrified"]);
  assert.equal([...d.pcA.effects.values()][0].duration.expiry, null, "Petrificado no caduca solo");
});
await t("Cocatriz: el mordisco tira la primera salvación y NO la segunda en el mismo golpe", async () => {
  const d = await L.duel(M, creature("Cockatrice"), { rounds: 1, distFt: 5 });
  const st = [...d.pcA.effects.values()].flatMap((e) => [...e.statuses]);
  assert.deepEqual(st, ["restrained"]);
});
await t("Mamut: Pisotear solo a un PJ derribado", async () => {
  assert.equal(casts(await L.duel(M, creature("Mammoth"), { rounds: 2, distFt: 5, between: clean }), /Trample/).length, 0);
  const d = await L.duel(M, creature("Mammoth"), { rounds: 2, distFt: 5, between: (r, c) => c.pcA.statuses.add("prone") });
  assert.equal(casts(d, /Trample/).length, 2);
  assert.ok(bites(d).length >= 2, "y además ataca");
});

/** Hace lo que Foundry: avisa de los efectos creados y aplica los cambios con claves con puntos. */
async function settle(d, combat) {
  d.pcA.documentName = "Actor";
  d.pcA.getActiveTokens = () => [d.pc];
  d.pcA.updateEmbeddedDocuments = async (type, list) => { for (const u of list) { const e = d.pcA.effects.get(u._id); for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = e; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } } };
  for (const e of d.pcA.effects.values()) { e.parent = d.pcA; d.pcA.statuses.add(...e.statuses); Hooks.callAll("createActiveEffect", e, {}, "gm1"); }
  await new Promise((r) => setTimeout(r, 20));
}
/** Fin del turno del PJ (ronda siguiente a la de la Mirada). */
async function endPcTurn(d, round) {
  const c = d.combat;
  game.scenes.set(d.scene.id, d.scene); game.combats.set(c.id, c);
  Object.assign(c, { round, turn: 1, previous: { tokenId: d.pc.id, round, turn: 0, combatantId: "pc" } });
  Hooks.callAll("updateCombat", c, { turn: 1 }, {}, "gm1");
  Hooks.callAll("combatTurnChange", c, { tokenId: d.pc.id, round, turn: 0, combatantId: "pc" }, { tokenId: d.npc.id, round, turn: 1, combatantId: "npc" });
  await new Promise((r) => setTimeout(r, 60));
  game.combats.delete(c.id);
  game.scenes.delete(d.scene.id);
}
const stat = (d) => [...d.pcA.effects.values()].flatMap((e) => [...e.statuses]).filter((x) => x !== "prone"); // la cornada derriba aparte
for (const name of ["Basilisk", "Gorgon"]) await t(`${name}: al final del siguiente turno del PJ, segunda salvación: falla → Petrificado; salva → libre`, async () => {
  for (const [total, want] of [[1, ["petrified"]], [25, []]]) {
    const d = await L.duel(M, creature(name), { rounds: 1, distFt: 20 });
    game.combats.set(d.combat.id, d.combat); game.scenes.set(d.scene.id, d.scene);
    await settle(d);
    const fu = [...d.pcA.effects.values()][0].flags[MOD].followUp;
    assert.ok(fu?.dc >= 12, "programada con su CD");
    globalThis.__saveTotal = total;
    await endPcTurn(d, 2);
    assert.deepEqual(stat(d), want);
    const ev = M.allEvents().filter((e) => e.type === "follow-up-save").at(-1);
    assert.deepEqual([ev.dc, ev.total, ev.ok], [fu.dc, total, total > 1]);
    if (total === 1) { // lo Petrificado no se vuelve a programar ni se quita al turno siguiente
      globalThis.__saveTotal = 30;
      await settle(d); game.combats.set(d.combat.id, d.combat); await endPcTurn(d, 3);
      assert.deepEqual(stat(d), ["petrified"]);
    }
  }
});
await t("Chuul: Paralizado/Envenenado por los tentáculos repite la salvación al final de su turno (la CD se guarda en el efecto)", async () => {
  const d = await L.duel(M, creature("Chuul"), { rounds: 1, distFt: 5, between: (r, c) => c.pcA.statuses.add("grappled") });
  assert.ok(casts(d, /Paralyzing Tentacles/).length, "tentáculos contra el agarrado");
  const e = [...d.pcA.effects.values()][0];
  assert.equal(e.flags[MOD].saveDc, 13);
  game.combats.set(d.combat.id, d.combat);
  await settle(d);
  for (const x of d.pcA.effects.values()) x.delete = async () => { d.pcA.effects.delete(x.id); };
  globalThis.__saveTotal = 20;
  await endPcTurn(d, 2);
  assert.equal(d.pcA.effects.size, 0, "se libra");
  assert.ok(M.allEvents().some((x) => x.type === "pc-repeat-save" && x.dc === 13 && x.success));
});
await t("cuatro basiliscos alrededor: ninguno petrifica a otro", async () => {
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Darian", type: "character", owner: true, hp: 9000, max: 9000, ac: 22 });
  const toks = [F.mkToken(s, pcA, { c: 10, r: 10, disposition: 1 }), ...[[15, 10], [5, 10], [10, 15], [14, 13]].map(([c, r]) => F.mkToken(s, L.liveCreature(creature("Basilisk")), { c, r }))];
  const cbs = toks.map((tk, i) => ({ id: `k${i}`, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name, hasPlayerOwner: !i, hidden: false, getFlag() { return null; }, async setFlag() {}, async update() {} }));
  const c = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll(cbs), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, getFlag(m, k) { return this.flags[m]?.[k]; }, async setFlag(m, k, v) { this.flags[m][k] = v; }, async nextTurn() {}, async delete() {} };
  game.combats.set(c.id, c);
  const before = M.allEvents().filter((e) => e.type === "ai-cast").length;
  globalThis.__saveTotal = 25;
  for (let r = 1; r <= 3; r++) for (const cb of cbs.slice(1)) { c.round = r; c.combatant = cb; await M.npcTurnStartRecover(c, cb); await M.npcTurn(c, cb, `${c.id}:${r}:${cb.id}`); }
  const used = M.allEvents().filter((e) => e.type === "ai-cast").slice(before);
  console.log(`     ${used.length} Miradas en 12 turnos (en el log: 0 en 27)`);
  assert.ok(used.length >= 4);
  assert.ok(used.every((e) => e.area.allies === 0 && e.targets.length === 1));
  game.combats.delete(c.id);
});

// Lo que no se usa en un duelo a PG completos, con su motivo. Cualquier otra ausencia es un fallo.
const EXPECTED = [
  [/Consume Life/, "solo con una criatura a 0 PG"],
  [/^Were\w+ \/ (Bite|Gore)/, "maldición de licantropía: la aplica el ataque si el plan lo elige"],
];
for (const mode of ["ready", "missing"]) await t(`las criaturas jugables con salvaciones las usan TODAS contra un PJ solo y con la CD de dnd5e (${mode === "ready" ? "CD preparada, ficha traducida" : "peor caso: la CD no llega preparada"})`, async () => {
  const missing = [], wrongDc = [];
  let creatures = 0, total = 0, k = 0;
  die = () => (k++ % 3 ? 6 : 1);
  for (const a of ALL) {
    const au = auditActor(a);
    if (!au.playable) continue;
    const want = new Set(au.abilities.filter((x) => x.status === "ok" && (x.kind === "save" || (x.kind === "cast" && /\(save\)/.test(x.why)))).map((x) => x.item));
    if (!want.size) continue;
    creatures++;
    const seen = new Set();
    for (const distFt of [40, 5]) {
      const d = await L.duel(M, a, { rounds: 14, distFt, creature: { dc: mode, translate: mode === "ready" }, between: async (r, c) => { clean(r, c); if (r > 5) c.pcA.statuses.add("grappled"); if (r > 8) c.pcA.statuses.add("prone"); if (r > 11) c.pcA.statuses.add("charmed"); } });
      for (const e of d.events) {
        if (["ai-cast-skip", "error"].includes(e.type)) wrongDc.push(`${a.name}: ${e.type} ${e.why ?? e.msg}`);
        if (!["ai-cast", "ai-riders", "ai-drain", "ai-use", "ai-heal"].includes(e.type) || e.skipped) continue;
        const name = String(e.spell ?? e.item ?? e.trait).split(" / ")[0];
        seen.add(name);
        const it = a.items.find((i) => i.name === name && i.system.activities.some((x) => x.type === "save"));
        for (const s of a.items) if (s.name === name && s.flags?.dnd5e?.cachedFor) seen.add(a.items.find((i) => i._id === s.flags.dnd5e.cachedFor.match(/Item\.([^.]+)/)?.[1])?.name);
        if (e.type === "ai-cast" && e.kind === "save" && it) {
          const ref = L.liveCreature(a);
          const dcs = [...(ref.items.get(it._id)?.system.activities ?? [])].filter((x) => x.save).map((x) => x.save.dc.value);
          if (!dcs.includes(e.dc)) wrongDc.push(`${a.name} / ${name}: ${e.dc} (dnd5e ${dcs})`);
        }
      }
    }
    for (const w of want) { total++; if (![...seen].some((x) => x?.startsWith(w)) && !EXPECTED.some(([re]) => re.test(w) || re.test(`${a.name} / ${w}`))) missing.push(`${a.name} / ${w}`); }
  }
  console.log(`     ${creatures} criaturas, ${total} habilidades, ${missing.length} sin usar`);
  if (missing.length) console.log(`     ${missing.join(" | ")}`);
  assert.deepEqual([...new Set(wrongDc)], []);
  assert.deepEqual(missing, []);
});

console.log(`\n${n - fail}/${n} pruebas de turnos de la v1.1.13`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
