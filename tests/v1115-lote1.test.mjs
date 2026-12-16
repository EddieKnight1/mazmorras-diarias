// v1.1.15, lote 1 (node tests/v1115-lote1.test.mjs <ruta del módulo>): tiradas (T1–T4) y daño recibido (P1). Todo jugado sobre las
// criaturas reales del SRD, con su disparador y sin él; lo que depende de una tirada del PJ, con Midi-QOL simulado activo y sin él.
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
import * as Mi from "./midi-fake.mjs";
const root = process.argv[2], MOD = "mazmorras-diarias";
const R = await import(`${root}/scripts/rules/creature-rules.mjs`);
const { auditCreature } = await import(`${root}/scripts/rules/v1114.mjs`);
const { M, ALL, get, fight } = await (await import("./arena.mjs")).arena(root);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 8).join("\n     ")}`); } };
globalThis.Roll = class { constructor(f) { this.formula = String(f); } async evaluate() { this.total = globalThis.__roll ?? 3; return this; } evaluateSync() { this.total = 3; return this; } async toMessage() {} };
const having = (id) => ALL.filter((a) => a.items.some((i) => i.system.identifier === id));
const saves = () => globalThis.__saves ?? (globalThis.__saves = []);
const spell = (pcA, o = {}) => Mi.activity(pcA, { type: "save", name: "Bola de fuego", itemType: "spell", save: { ability: new Set([o.ability ?? "dex"]), dc: { value: 15 } }, damageType: "force", system: { level: 3 }, damage: { parts: [{}], onSave: "half" }, ...o });
const breath = (pcA, o = {}) => spell(pcA, { name: "Aliento", itemType: "feat", system: {}, ...o });
/** Un turno (o más) de la criatura contra un PJ; devuelve los eventos de un tipo. */
const turn = async (name, o = {}, type = "ai-attack") => (await L.duel(M, typeof name === "string" ? get(name) : name, { rounds: 1, distFt: 5, ...o })).events.filter((e) => e.type === type);
/** La criatura, pegada al PJ (o a `distFt`), usa ESE objeto: { label, advMode, pcA, f }. prep(f) prepara la situación. */
const strike = async (name, item, { prep = null, distFt = 5, hp = 100, times = 1 } = {}) => {
  const f = fight(name, null, { hp }); f.npcA.system.attributes.hp.max = hp; f.pcA.system.attributes.hp = { value: 1000, max: 1000, temp: 0 };
  f.npc.x = f.pc.x + (distFt / 5) * 100; f.npc._source.x = f.npc.x; await prep?.(f);
  const pick = M.attackOptions(f.npcA).find((o) => o.item.name === item && (distFt > 10 ? o.mode === "ranged" : o.mode === "melee")) ?? M.attackOptions(f.npcA).find((o) => o.item.name === item);
  assert.ok(pick, `${name} / ${item}`);
  for (let i = 0; i < times; i++) await M.doAttack(f.s, f.npc, f.pc, pick);
  const ev = f.events("ai-attack"); f.done();
  return { label: ev[0].activity, adv: ev.map((e) => e.advMode), pcA: f.pcA, npcA: f.npcA };
};
const marksOf = (a) => [...a.effects].map((e) => e.flags?.[MOD]?.edge?.mark).filter(Boolean);
const daylight = (scene, code) => { const r = { id: F.nid("r"), name: `Encuentro-Z-1-${code}`, testPoint: () => true, parent: scene }; scene.regions.set(r.id, r); };

for (const mode of ["14.7", null]) {
  const lb = mode ? "con Midi activo" : "sin Midi";
  await t(`T1 Resistencia mágica ${lb}: ventaja contra un conjuro o un efecto mágico en TODAS las que la tienen; contra un aliento no mágico, no`, async () => {
    const owners = having("magic-resistance");
    assert.ok(owners.length >= 30);
    for (const c of [...owners, get("Ogre")]) {
      const f = fight(c.name, mode, { hp: 500 }), want = c.name !== "Ogre";
      globalThis.__saveTotal = 20;
      for (const [act, adv] of [[spell(f.pcA), want], [breath(f.pcA), false], [breath(f.pcA, { name: "Varita", system: { properties: new Set(["mgc"]) } }), want]]) {
        saves().length = 0; Mi.dice.damage = [10];
        await act.use(); await Mi.settle(10);
        assert.deepEqual(saves().filter((s) => s.actor === f.npcA.name).map((s) => s.advantage).slice(0, 1), [adv], `${c.name}: ${act.item.name}`);
      }
      f.done();
    }
  });
  await t(`T1 Resistencia mágica superior del Rakshasa ${lb}: supera sola los conjuros y los ataques de conjuro fallan; una espada, no`, async () => {
    const f = fight("Rakshasa", mode, { hp: 200, ac: 13 });
    globalThis.__saveTotal = 1; Mi.dice.damage = [20];
    const s = spell(f.pcA, { damage: { parts: [{}], onSave: "none" } }); await s.use(); await Mi.settle();
    assert.equal(f.hp(), 200, "salvación superada sin tirar lo bastante");
    const bolt = Mi.activity(f.pcA, { name: "Descarga de fuego", itemType: "spell" }); Mi.dice.attack = [30]; Mi.dice.damage = [20];
    await bolt.use(); await Mi.settle();
    assert.equal(f.events("pc-attack").at(-1).hit, false); assert.equal(f.hp(), 200);
    Mi.dice.attack = [30]; Mi.dice.damage = [20];
    await Mi.activity(f.pcA).use(); await Mi.settle();
    assert.equal(f.hp(), 180);
    f.done();
  });
  await t(`T1 Evasión del Asesino ${lb}: nada si salva, la mitad si falla; incapacitado, o con otra salvación, como todos`, async () => {
    const f = fight("Assassin", mode, { hp: 400 });
    const go = async (total, o = {}) => { const before = f.hp(); globalThis.__saveTotal = total; Mi.dice.damage = [20]; const a = spell(f.pcA, o); await a.use(); await Mi.settle(10); return before - f.hp(); };
    assert.deepEqual([await go(20), await go(1)], [0, 10]);
    assert.deepEqual([await go(20, { ability: "con" }), await go(1, { ability: "con" })], [10, 20]);
    f.npcA.statuses.add("incapacitated");
    assert.deepEqual([await go(20), await go(1)], [10, 20]);
    f.done();
  });
  await t(`P1 Fortaleza de no muerto ${lb}: a 0 PG salva y queda a 1; si falla, cae; con daño radiante o un crítico, ni tira`, async () => {
    for (const c of having("undead-fortitude")) {
      const go = async ({ save, type = "slashing", crit = false, hp = 10 }) => {
        const f = fight(c.name, mode, { hp, ac: 10 });
        globalThis.__saveTotal = save; saves().length = 0; Mi.dice.attack = [20]; Mi.dice.damage = [12]; Mi.dice.crit = crit;
        await Mi.activity(f.pcA, { damageType: type }).use(); await Mi.settle(40);
        const r = { hp: f.hp(), dead: f.npcA.statuses.has("dead"), con: saves().filter((s) => s.ability === "con").length, ev: f.events("ai-fortitude").at(-1) };
        f.done(); return r;
      };
      const ok = await go({ save: 17 }), ko = await go({ save: 16 });
      assert.deepEqual([ok.hp, ok.dead, ok.ev.dc, ok.ev.saved], [1, false, 17, true], c.name);
      assert.deepEqual([ko.hp, ko.dead, ko.ev.saved], [0, true, false], c.name);
      const rad = await go({ save: 30, type: "radiant" }), cr = await go({ save: 30, crit: true }), far = await go({ save: 30, hp: 50 });
      assert.deepEqual([rad.hp, rad.dead, rad.con], [0, true, 0], "radiante");
      assert.deepEqual([cr.hp, cr.dead, cr.con], [0, true, 0], "crítico");
      assert.deepEqual([far.hp, far.con, far.ev], [38, 0, undefined], "sin llegar a 0 no salta");
    }
  });
  await t(`P1 absorción ${lb}: su tipo de daño cura, también la mitad al salvar; otro tipo daña`, async () => {
    for (const [name, type] of [["Iron Golem", "fire"], ["Clay Golem", "acid"], ["Flesh Golem", "lightning"], ["Shambling Mound", "lightning"]]) {
      const f = fight(name, mode, { hp: 100, ac: 10 }); f.npcA.system.attributes.hp.max = 200;
      Mi.dice.attack = [20, 20]; Mi.dice.damage = [12, 12];
      await Mi.activity(f.pcA, { damageType: type }).use(); await Mi.settle();
      assert.equal(f.hp(), 112, name); assert.deepEqual(f.events("ai-absorb")[0]?.types, [type]);
      await Mi.activity(f.pcA, { damageType: "cold" }).use(); await Mi.settle();
      assert.equal(f.hp(), 100, name);
      globalThis.__saveTotal = 30; Mi.dice.damage = [12];
      const s = spell(f.pcA, { damageType: type }); await s.use(); await Mi.settle();
      assert.equal(f.hp(), 106, `${name}: la mitad`);
      f.done();
    }
  });
  await t(`P1 cabezas de la Hidra ${lb}: 25 de daño en un turno mata una (sumando golpes); crecen dos y cura 20; con fuego no; sin cabezas muere`, async () => {
    const f = fight("Hydra", mode, { hp: 400, ac: 10 }); f.npcA.system.attributes.hp.max = 400;
    const hit = async (dmg, type = "slashing") => { Mi.dice.attack = [20]; Mi.dice.damage = [dmg]; await Mi.activity(f.pcA, { damageType: type }).use(); await Mi.settle(); };
    const C = M.getCreature(), headsNow = () => f.npcA.getFlag(MOD, "heads");
    await hit(24); assert.notEqual(headsNow(), 4);
    await hit(1); assert.equal(headsNow(), 4, "24 + 1 en el mismo turno");
    await hit(60); assert.equal(headsNow(), 4, "una por turno");
    const before = f.hp(); await C.onTurnEnd(f.npc);
    assert.deepEqual([headsNow(), f.hp() - before], [6, 20]);
    f.combat.round = 2; await hit(30, "fire"); await C.onTurnEnd(f.npc);
    assert.equal(headsNow(), 5, "el fuego lo impide");
    f.combat.round = 3; await C.onTurnEnd(f.npc); assert.equal(headsNow(), 5);
    for (let r = 4; r < 9; r++) { f.combat.round = r; f.npcA.system.attributes.hp.value = 300; await hit(25); }
    assert.deepEqual([headsNow(), f.hp(), f.npcA.statuses.has("dead")], [0, 0, true]);
    f.done();
  });
}

await t("T1 la criatura que lanza sobre un aliado también cuenta: conjuro con ventaja, aliento no mágico sin ella (acciones de la IA)", async () => {
  const f = fight("Satyr", null, { hp: 200 });
  const c = M.getCreature();
  assert.equal(c.isMagical({ item: { type: "spell" } }), true);
  assert.equal(c.isMagical({ item: { type: "feat", system: { properties: new Set() } } }), false);
  f.done();
});

await t("T2 sol: desventaja al atacar solo de día y en un mapa exterior; la Sombra también al salvar", async () => {
  for (const name of ["Kobold Warrior", "Wight", "Specter", "Wraith", "Drider", "Shadow"]) {
    const f = fight(name, null);
    const mods = () => M.conditionMods(f.s, f.npc, f.pc);
    assert.equal(mods().disadvantage, false, `${name}: sin región exterior`);
    daylight(f.s, 2); assert.equal(mods().disadvantage, false, `${name}: cueva iluminada`);
    f.s.regions.clear?.(); for (const r of [...f.s.regions]) f.s.regions.delete(r.id);
    daylight(f.s, 5); assert.equal(mods().disadvantage, true, `${name}: campo abierto de día`);
    saves().length = 0; await f.npcA.rollSavingThrow({ ability: "con", target: 10 });
    assert.equal(saves()[0].disadvantage, name === "Shadow", name);
    f.s.environment.darknessLevel = 0.8; assert.equal(mods().disadvantage, false, `${name}: de noche`);
    f.done();
  }
});
await t("T2 luz brillante (Manto): de día o en el radio brillante de una luz, no en su penumbra", async () => {
  const f = fight("Cloaker", null);
  const dis = () => M.conditionMods(f.s, f.npc, f.pc).why.some((w) => /luz brillante/.test(w));
  assert.equal(dis(), true);
  f.s.environment.globalLight.enabled = false; assert.equal(dis(), false);
  const l = { id: "lz", hidden: false, walls: false, rotation: 0, x: 650, y: 550, config: { bright: 10, dim: 40 } }; f.s.lights.set("lz", l);
  assert.equal(dis(), true); l.x = 1200; assert.equal(dis(), false, "solo penumbra");
  f.done();
});
await t("T2 ensangrentado: Jabalí y Berserker atacan con ventaja a la mitad de PG o menos; el Berserker también salva con ella", async () => {
  for (const name of ["Boar", "Giant Boar", "Berserker"]) {
    const f = fight(name, null, { hp: 100 });
    for (const [hp, want] of [[51, false], [50, true]]) {
      f.npcA.system.attributes.hp.value = hp;
      assert.equal(M.conditionMods(f.s, f.npc, f.pc).advantage, want, `${name} a ${hp}`);
      saves().length = 0; await f.npcA.rollSavingThrow({ ability: "wis" });
      assert.equal(saves()[0].advantage, want && name === "Berserker", name);
    }
    f.done();
  }
});
await t("T2 Frenesí de sangre, forma borrosa y aura de autoridad, con y sin su condición", async () => {
  let f = fight("Sahuagin Warrior", null);
  const mods = (a = f.npc, b = f.pc) => M.conditionMods(f.s, a, b);
  f.pcA.system.attributes.hp.value = f.pcA.system.attributes.hp.max; assert.equal(mods().advantage, false);
  f.pcA.system.attributes.hp.value -= 1; assert.equal(mods().advantage, true); f.done();
  f = fight("Steam Mephit", null);
  assert.equal(mods(f.pc, f.npc).disadvantage, true, "el jugador ataca con desventaja");
  f.npcA.statuses.add("incapacitated"); assert.equal(mods(f.pc, f.npc).disadvantage, false); f.done();
  f = fight("Hobgoblin Captain", null);
  const ally = F.mkToken(f.s, F.mkActor({ name: "Guerrero" }), { c: 7, r: 5 });
  assert.equal(mods(f.npc).advantage && mods(ally).advantage, true, "él y su aliado a 5 ft");
  saves().length = 0; await ally.actor.rollSavingThrow({ ability: "wis" }); assert.equal(saves()[0].advantage, true);
  assert.equal(mods(f.pc, f.npc).advantage, false, "los PJ no");
  await ally.update({ x: 1700 }); assert.equal(mods(ally).advantage, false, "lejos"); await ally.update({ x: 700 });
  f.npcA.statuses.add("stunned"); assert.equal(mods(ally).advantage, false, "capitán incapacitado"); f.done();
});
await t("T2 Grito de guerra del Gigante de escarcha: acción adicional, PG temporales y ventaja hasta su siguiente turno", async () => {
  const d = await L.duel(M, get("Frost Giant"), { rounds: 1, distFt: 10 });
  const cry = d.events.find((e) => e.family === "war-cry");
  assert.ok(cry && cry.temp > 0); assert.equal(d.npcA.system.attributes.hp.temp, cry.temp);
  const atk = d.events.filter((e) => e.type === "ai-attack");
  assert.equal(atk.length, 2, "no gasta la acción"); assert.ok(atk.every((e) => e.advMode === "ventaja"));
  assert.equal(d.events.some((e) => e.type === "ai-heal"), false, "no se juega como una curación");
  assert.equal((await turn("Frost Giant", { rounds: 2 }, "ai-use")).filter((e) => e.family === "war-cry").length, 1, "recarga 5–6: no en todos los turnos");
});

await t("T3 variantes: Trasgos y Quimera con ventaja, Halcón sangriento contra ensangrentado y enjambres ensangrentados", async () => {
  const held = (f) => f.pcA.statuses.add("restrained"), both = (f) => { f.pcA.statuses.add("restrained"); f.npcA.statuses.add("poisoned"); };
  for (const [name, item] of [["Goblin Warrior", "Scimitar"], ["Goblin Warrior", "Shortbow"], ["Goblin Boss", "Scimitar"], ["Goblin Boss", "Shortbow"], ["Chimera", "Bite"]]) {
    const distFt = item === "Shortbow" ? 30 : 5;
    assert.doesNotMatch((await strike(name, item, { distFt })).label, /Advantage/, name);
    assert.match((await strike(name, item, { distFt, prep: held })).label, /Advantage/, name);
    assert.doesNotMatch((await strike(name, item, { distFt, prep: both })).label, /Advantage/, `${name}: ventaja y desventaja se anulan`);
  }
  assert.doesNotMatch((await strike("Blood Hawk", "Beak")).label, /Bloodied/);
  assert.match((await strike("Blood Hawk", "Beak", { prep: (f) => { f.pcA.system.attributes.hp.value = 500; } })).label, /Bloodied/);
  const swarms = ALL.filter((a) => a.name.startsWith("Swarm of") && a.items.some((i) => i.system.activities?.some((x) => x.name === "Bloodied Attack")));
  assert.ok(swarms.length >= 6);
  for (const c of swarms) {
    const item = c.items.find((i) => i.system.activities?.some((x) => x.name === "Bloodied Attack")).name;
    assert.doesNotMatch((await strike(c.name, item)).label, /Bloodied/, c.name);
    assert.match((await strike(c.name, item, { prep: (f) => { f.npcA.system.attributes.hp.value = 50; } })).label, /Bloodied/, c.name);
  }
});
await t("T3 «con ventaja si…»: agarrado por ella (no por otro), herido y primera ronda", async () => {
  assert.deepEqual((await strike("Doppelganger", "Slam")).adv, ["ventaja"]);
  assert.deepEqual((await strike("Doppelganger", "Slam", { prep: (f) => { f.combat.round = 2; } })).adv, ["normal"]);
  for (const [name, item] of [["Giant Shark", "Bite"], ["Piranha", "Bite"], ["Hunter Shark", "Bite"], ["Swarm of Piranhas", "Bites"]]) {
    assert.deepEqual((await strike(name, item)).adv, ["normal"], name);
    assert.deepEqual((await strike(name, item, { prep: (f) => { f.pcA.system.attributes.hp.value -= 1; } })).adv, ["ventaja"], name);
  }
  for (const [name, item] of [["Bugbear Warrior", "Light Hammer"], ["Bugbear Stalker", "Morningstar"], ["Ankheg", "Bite"]]) {
    const by = (who) => ({ prep: (f) => { f.pcA.statuses.add("grappled"); f.pc.flags[MOD] = { "source.grappled": who(f) }; } });
    assert.deepEqual((await strike(name, item, by((f) => f.npc.id))).adv, ["ventaja"], name);
    assert.deepEqual((await strike(name, item, by((f) => f.ally.id))).adv, ["normal"], name);
    assert.deepEqual((await strike(name, item)).adv, ["normal"], name);
  }
});

await t("T4 marcas al impactar: Huargo, Ettin, Gigante de fuego y Capitán pirata; se gastan o caducan", async () => {
  assert.deepEqual(marksOf((await strike("Worg", "Bite")).pcA).map((m) => [m.mode, m.on, m.uses]), [["advantage", "attacked", 1]]);
  for (const [name, item, distFt] of [["Ettin", "Morningstar", 5], ["Fire Giant", "Hammer Throw", 30]])
    assert.deepEqual(marksOf((await strike(name, item, { distFt })).pcA).map((m) => [m.mode, m.on, m.uses]), [["disadvantage", "attack", 1]], name);
  assert.deepEqual(marksOf((await strike("Ettin", "Battleaxe")).pcA), [], "el hacha no marca");
  assert.deepEqual((await strike("Pirate Captain", "Rapier", { times: 2 })).adv, ["normal", "ventaja"]);
  const X = await import(`${root}/scripts/rules/v111.mjs`);
  const info = (first, madeIn) => ({ mark: { until: { event: "turnEnd", of: "self", first, madeIn } }, bearerId: "pj", sourceId: "ettin", startRound: 2 });
  assert.ok(X.expiryReason(info("next", "ettin"), { type: "turnEnd", tokenId: "pj", round: 2 }), "le toca después en la misma ronda: caduca al acabar ese turno");
  assert.equal(X.expiryReason(info("next", "pj"), { type: "turnEnd", tokenId: "pj", round: 2 }), null, "impactado en su propio turno (oportunidad): dura hasta el siguiente");
  assert.ok(X.expiryReason(info("next", "pj"), { type: "turnEnd", tokenId: "pj", round: 3 }));
});
await t("T4 Aliento debilitador: resta su dado al daño del PJ, desventaja con Fuerza y no repite sobre quien ya lo sufre; no toca las pruebas con −1d6", async () => {
  for (const name of ["Gold Dragon Wyrmling", "Young Gold Dragon", "Adult Gold Dragon", "Ancient Gold Dragon"]) {
    const rule = R.penaltyOfText(get(name).items.find((i) => i.system.identifier === "weakening-breath").system.description.value);
    assert.equal(rule.damageDie, { "Gold Dragon Wyrmling": "1d4", "Ancient Gold Dragon": "1d10" }[name] ?? "1d6", name);
  }
  const f = fight("Young Gold Dragon", null, { hp: 200, ac: 10 });
  const it = [...f.npcA.items].find((i) => i.system.identifier === "weakening-breath"), act = [...it.system.activities][0];
  await M.getCombatApi().activityEffects(act, f.pcA, { success: false });
  const e = [...f.pcA.effects].find((x) => x.flags[MOD].penalty);
  assert.ok(e); assert.deepEqual([e.changes ?? [], e.system?.changes ?? []], [[], []]);
  const mods = (ability) => M.conditionMods(f.s, f.pc, f.npc, null, { ability });
  assert.deepEqual([mods("str").disadvantage, mods("dex").disadvantage], [true, false]);
  saves().length = 0; await f.pcA.rollSavingThrow({ ability: "str" }); await f.pcA.rollSavingThrow({ ability: "dex" });
  assert.deepEqual(saves().map((s) => s.disadvantage), [true, false]);
  globalThis.__roll = 4; Mi.dice.attack = [20]; Mi.dice.damage = [10]; await Mi.activity(f.pcA).use(); await Mi.settle(); globalThis.__roll = undefined;
  assert.equal(f.hp(), 194); assert.equal(f.events("pc-weakened")[0].minus, 4);
  f.pcA.effects.clear(); Mi.dice.attack = [20]; Mi.dice.damage = [10]; await Mi.activity(f.pcA).use(); await Mi.settle();
  assert.equal(f.hp(), 184, "sin el efecto, daño entero"); f.done();
  const uses = (await L.duel(M, get("Young Gold Dragon"), { rounds: 6, distFt: 10 })).events.filter((x) => /Weakening Breath/.test(JSON.stringify(x)) && ["ai-cast", "ai-area-skip"].includes(x.type));
  assert.equal(uses.filter((x) => x.type === "ai-cast").length, 1, "una vez; luego ya está afectado");
});
await t("T4 Cacofonía: ensordecido, desventaja al atacar y en las pruebas", async () => {
  const f = fight("Swarm of Ravens", null);
  const it = [...f.npcA.items].find((i) => i.system.identifier === "cacophony");
  await M.getCombatApi().activityEffects([...it.system.activities][0], f.pcA, { success: false });
  assert.equal(M.conditionMods(f.s, f.pc, f.npc).disadvantage, true);
  const cfg = { subject: f.pcA, ability: "wis" }; Hooks.call("dnd5e.preRollAbilityCheck", cfg); assert.equal(cfg.disadvantage, true);
  f.done();
});

await t("P1 muere si este ataque lo deja a 0 PG (Boca balbuceante, Momia, Señor de las momias); un Ogro lo deja inconsciente", async () => {
  for (const [name, item, dies] of [["Gibbering Mouther", "Bite", true], ["Mummy", "Rotting Fist", true], ["Mummy Lord", "Rotting Fist", true], ["Ogre", "Greatclub", false]]) {
    const low = await strike(name, item, { prep: (f) => { f.pcA.system.attributes.hp.value = 1; } });
    assert.deepEqual([low.pcA.system.attributes.hp.value, low.pcA.statuses.has("dead")], [0, dies], name);
    assert.equal((await strike(name, item)).pcA.statuses.has("dead"), false, `${name}: con PG de sobra`);
  }
});

await t("los rasgos se reconocen por identificador o texto original, nunca por el nombre traducido", () => {
  const tr = (name, over) => R.creatureTraits(get(name).items.map((i) => ({ identifier: i.system.identifier, text: R.originalText(i), ...over })));
  assert.equal(tr("Zombie").fortitude, true);
  assert.deepEqual(tr("Iron Golem").absorb, ["fire"]);
  assert.equal(R.creatureTraits([{ identifier: "", text: "Resistencia mágica. Ventaja contra conjuros." }]).magicResistance, false);
  const it = { name: "Absorción de fuego", system: { identifier: "x", description: { value: "Absorbe" } }, flags: { babele: { originalPayload: { description: get("Iron Golem").items.find((i) => i.system.identifier === "fire-absorption").system.description.value } } } };
  assert.deepEqual(R.creatureTraits([{ identifier: "x", text: R.originalText(it) }]).absorb, ["fire"]);
});
await t("lote 1: entran estas criaturas y ninguna condición de ataque del SRD queda sin entender", () => {
  for (const name of ["Iron Golem", "Kobold Warrior", "Steam Mephit", "Hobgoblin Captain", "Worg", "Sahuagin Warrior", "Ettin", "Frost Giant", "Berserker", "Wight", "Zombie", "Blood Hawk", "Gold Dragon Wyrmling", "Young Gold Dragon", "Chimera", "Doppelganger"])
    assert.deepEqual(auditCreature(get(name)).missing, [], name);
  for (const a of ALL) for (const e of auditCreature(a).elements) assert.doesNotMatch(e.why ?? "", /condición del ataque|daño distinto según/, `${a.name}: ${e.item}`);
});

console.log(`\n${n - fail}/${n} pruebas del lote 1 de la v1.1.15`);
process.exit(fail ? 1 : 0);
