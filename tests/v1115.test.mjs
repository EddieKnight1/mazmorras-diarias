// v1.1.15, lote 0 (node tests/v1115.test.mjs <ruta del módulo>): motor propio con Midi-QOL simulado activo, inactivo y con una
// versión que no se puede desviar. Todo jugado: el PJ usa su arma o su conjuro y se mira qué le pasa a la criatura.
import assert from "node:assert/strict";
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
import * as Mi from "./midi-fake.mjs";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v1115.mjs`);
const { M, E, ALL, get, PLAYER, fight } = await (await import("./arena.mjs")).arena(root);
const MOD = "mazmorras-diarias";
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 8).join("\n     ")}`); } };
const MODES = ["14.7", null];
const label = (m) => (m ? "con Midi activo" : "sin Midi");

/* ---------- desvío ---------- */
await t("desvío: dentro responde dnd5e (usar, atacar, daño y botones); fuera, Midi como siempre", async () => {
  const f = fight(null, "14.7");
  assert.equal(f.engine.diverted, true);
  assert.equal(M.getCombatApi().useMidi(), false);
  const inside = Mi.activity(f.pcA), outside = Mi.activity(F.mkActor({ name: "Otro", type: "character", owner: true }));
  assert.equal(inside.metadata.usage.actions.who(), "dnd5e");
  assert.equal(outside.metadata.usage.actions.who(), "midi");
  inside.prepareData(); assert.equal(inside.preparedByMidi, true, "la preparación de datos no se toca");
  Mi.target(); await outside.rollAttack();
  assert.deepEqual(Mi.midiRuns, ["rollAttack:Espada"]);
  const again = E.installEngine(); assert.equal(again.methods, f.engine.methods, "repetir la instalación no envuelve dos veces");
  f.done();
});
await t("una versión de Midi que no se puede desviar: resuelve Midi, el módulo no aplica nada y la auditoría lo cuenta", async () => {
  const f = fight(null, "futura");
  assert.equal(f.engine.diverted, false);
  assert.equal(M.getCombatApi().useMidi(), true);
  await Mi.activity(f.pcA).use(); await Mi.settle();
  assert.equal(f.hp(), 100);
  assert.equal(f.events("pc-damage-applied").length, 0);
  f.done();
});
await t("tarjetas: dnd5e 5.3 (flags) y 6.x (system) dan los mismos datos", () => {
  const a = { id: "x", type: "attack", uuid: "I.x" };
  const v5 = V.cardData({ flags: { dnd5e: { messageType: "roll", activity: a, targets: [{ uuid: "Actor.1", name: "Orco", ac: 13 }] } } });
  const v6 = V.cardData({ type: "attack", flags: {}, system: { activity: a, targets: [{ actor: "Actor.1", token: "Scene.s.Token.1", name: "Orco", ac: 13 }] } });
  assert.deepEqual([v5.activity, v5.targets[0].uuid, v5.targets[0].ac], [a, "Actor.1", 13]);
  assert.deepEqual([v6.activity, v6.targets[0].uuid, v6.targets[0].ac, v6.messageType], [a, "Scene.s.Token.1", 13, "attack"]);
  assert.deepEqual(V.cardData({}).targets, []);
});

/* ---------- ataque y daño del PJ ---------- */
for (const mode of MODES) {
  await t(`ataque del PJ ${label(mode)}: impacta, el daño se tira solo y se aplica UNA vez`, async () => {
    const f = fight(null, mode); const a = Mi.activity(f.pcA);
    Mi.dice.attack = [15]; Mi.dice.damage = [7];
    await a.use(); await Mi.settle();
    assert.deepEqual([f.hp(), a.attacksRolled, a.damageMessages.length, f.events("pc-damage-applied").length], [93, 1, 1, 1]);
    assert.deepEqual(Mi.midiRuns, [], "no nace ningún flujo de Midi");
    const dmg = a.damageMessages[0].system;
    assert.equal(dmg.origin.type, "usage", "la tarjeta de daño cuelga de la del uso");
    assert.deepEqual(dmg.targets.map((x) => x.token), [f.npc.uuid]);
    assert.equal(Mi.scaledAsked.at(-1), true, "el daño va al nivel del espacio gastado");
    f.done();
  });
  await t(`ataque fallado ${label(mode)}: ni daño ni tirada de daño; con el ajuste apagado, no se tira solo`, async () => {
    const f = fight(null, mode); const a = Mi.activity(f.pcA);
    Mi.dice.attack = [12]; await a.use(); await Mi.settle();
    assert.deepEqual([f.hp(), a.damageMessages], [100, undefined]);
    F.setSetting("autoPcDamage", false); Mi.dice.attack = [20]; await a.use(); await Mi.settle();
    assert.deepEqual([f.hp(), a.damageMessages], [100, undefined]);
    F.setSetting("autoPcDamage", true); f.done();
  });
  await t(`el daño espera a la ventana de Atacante salvaje ${label(mode)}, y la ventana sale aunque el ejecutor conteste antes`, async () => {
    const f = fight(null, mode); const a = Mi.activity(f.pcA, { damage: { parts: [{ types: new Set(["slashing"]) }] } });
    f.pcA.items.set("sv", { id: "sv", name: "Atacante salvaje", type: "feat", flags: {}, system: { identifier: "savage-attacker", description: { value: "" }, uses: { max: 0 }, activities: new F.Coll() }, update: async () => {} });
    const D = foundry.applications.api.DialogV2, old = D.confirm; const order = [];
    D.confirm = async () => { order.push("pregunta"); await Mi.settle(40); order.push("respuesta"); return false; };
    const roll = a.rollDamage.bind(a); a.rollDamage = async (...x) => { order.push("daño"); return roll(...x); };
    game.user = Object.assign(Object.create(F.gmUser), { isGM: false, targets: game.user.targets }); // la ventana solo sale a los jugadores
    await a.use(); await Mi.settle(120);
    D.confirm = old; game.user = F.gmUser;
    assert.deepEqual(order, ["pregunta", "respuesta", "daño"]);
    f.done();
  });
  await t(`crítico ${label(mode)}: la tirada de daño va en crítico`, async () => {
    const f = fight(null, mode); const a = Mi.activity(f.pcA);
    Mi.dice.crit = true; await a.use(); await Mi.settle();
    assert.equal(a.damageMessages[0].rolls[0].isCritical, true);
    f.done();
  });

  /* ---------- L1: Parada y Resistencia legendaria ---------- */
  await t(`L1 Parada del Caballero ${label(mode)}: convierte el impacto en fallo, una vez por ronda, y no se tira daño`, async () => {
    const f = fight("Knight", mode, { ac: 18 }); const a = Mi.activity(f.pcA);
    Mi.dice.attack = [18, 18, 25]; Mi.dice.damage = [6, 6];
    await a.use(); await Mi.settle();
    assert.equal(f.hp(), 100);
    assert.deepEqual(f.events("ai-reaction").map((e) => [e.kind, e.reaction]), [["defensa", "Parry"]]);
    assert.equal(a.damageMessages, undefined, "el jugador no tira un daño que no cuenta");
    await a.use(); await Mi.settle();
    assert.equal(f.hp(), 94, "ya no tiene reacción");
    await M.npcTurnStartRecover(f.combat, f.combat.combatants.get("n"));
    await a.use(); await Mi.settle();
    assert.equal(f.hp(), 88, "con un 25 la Parada no basta y no la gasta");
    assert.equal(f.events("ai-reaction").length, 1);
    f.done();
  });
  await t(`L1 Parada de las 7 criaturas que la tienen ${label(mode)}; un ataque a distancia no la dispara`, async () => {
    const owners = ALL.filter((x) => x.items.some((i) => i.system.identifier === "parry"));
    assert.equal(owners.length, 7);
    for (const c of owners) {
      const f = fight(c.name, mode, { ac: 15 });
      const far = Mi.activity(f.pcA, { name: "Arco", attack: { type: { value: "ranged" } } });
      Mi.dice.attack = [15, 15]; Mi.dice.damage = [5];
      await far.use(); await Mi.settle();
      assert.equal(f.hp(), 95, `${c.name}: a distancia no para`);
      await Mi.activity(f.pcA).use(); await Mi.settle();
      assert.equal(f.hp(), 95, `${c.name}: cuerpo a cuerpo para`);
      assert.equal(f.events("ai-reaction").length, 1, c.name);
      f.done();
    }
  });
  await t(`L1 Resistencia legendaria de las 32 criaturas ${label(mode)}: falla la salvación de un conjuro y elige superarla, hasta gastarlas`, async () => {
    const owners = ALL.filter((x) => x.items.some((i) => i.system.identifier === "legendary-resistance"));
    assert.equal(owners.length, 32);
    for (const c of owners) {
      const f = fight(c.name, mode, { hp: 200 });
      f.npcA.system.resources = { ...(f.npcA.system.resources ?? {}), legres: { max: 2, spent: 0, get value() { return this.max - this.spent; } } };
      const a = Mi.activity(f.pcA, { type: "save", name: "Bola de fuego", itemType: "spell", save: { ability: new Set(["dex"]), dc: { value: 15 } }, damageType: "force", system: { level: 3 } });
      globalThis.__saveTotal = 3;
      const lost = [];
      for (let i = 0; i < 3; i++) { const b = f.hp(); Mi.dice.damage = [20]; await a.use(); await Mi.settle(15); lost.push(b - f.hp()); }
      assert.deepEqual(lost, [10, 10, 20], `${c.name}: mitad, mitad y completo`);
      assert.equal(f.events("ai-reaction").filter((e) => e.kind === "resistencia-legendaria").length, 2, c.name);
      f.done();
    }
  });

  /* ---------- lo que antes solo hacía Midi ---------- */
  await t(`área del PJ ${label(mode)}: alcanza a quien está dentro (criatura y aliada), no a quien está fuera`, async () => {
    const f = fight(null, mode);
    const a = Mi.activity(f.pcA, { type: "save", name: "Onda", itemType: "spell", save: { ability: new Set(["con"]), dc: { value: 13 } }, damageType: "thunder", system: { level: 1 }, target: { template: { type: "cube" } },
      placed: [{ testPoint: (p) => p.x >= 500 && p.x < 700 && p.y >= 500 && p.y < 700 && !(p.x < 600 && p.y < 600) }] });
    Mi.target(); globalThis.__saveTotal = 2; Mi.dice.damage = [8];
    await a.use(); await Mi.settle();
    assert.deepEqual([f.hp(), f.allyA.system.attributes.hp.value, f.pcA.system.attributes.hp.value], [92, 2, 50]);
    // El área instantánea se borra; la de otro jugador, no.
    const region = { documentName: "Region", uuid: "Scene.x.Region.r", parent: f.s, flags: { dnd5e: { activity: a.uuid } }, gone: false, async delete() { this.gone = true; } };
    F.uuids.set(region.uuid, region);
    assert.equal((await M.core.ext.combatRequest("gm1", { op: "pc-area-end", areas: [region.uuid] })).removed, 1);
    region.parent = F.mkScene({ instance: null });
    assert.equal((await M.core.ext.combatRequest("gm1", { op: "pc-area-end", areas: [region.uuid] })).removed, 0, "fuera de una mazmorra no toca nada");
    assert.deepEqual([V.instantArea({ duration: { units: "inst" } }), V.instantArea({ duration: { units: "minute", concentration: true } })], [true, false]);
    f.done();
  });
  await t(`salvación sin daño ${label(mode)}: el que falla recibe el efecto, una sola vez; el que salva, no`, async () => {
    const f = fight(null, mode);
    const a = Mi.activity(f.pcA, { type: "save", name: "Inmovilizar", itemType: "spell", save: { ability: new Set(["wis"]), dc: { value: 14 } }, damage: { parts: [] }, effects: [{ _id: "e1" }], system: { level: 2 } });
    a.item.effects.set("e1", { id: "e1", transfer: false, statuses: new Set(["paralyzed"]), toObject: () => ({ name: "Paralizado", statuses: ["paralyzed"] }) });
    globalThis.__saveTotal = 3; await a.use(); await Mi.settle();
    assert.deepEqual(f.npcA.effects.map((e) => e.name), ["Paralizado"]);
    assert.equal(f.events("pc-save-effects").length, 1);
    f.npcA.effects.clear(); globalThis.__saveTotal = 18; await a.use(); await Mi.settle();
    assert.equal(f.npcA.effects.size, 0);
    f.done();
  });
  await t(`efectos de apoyo ${label(mode)}: a la aliada marcada; sin marcar, a uno mismo`, async () => {
    const f = fight(null, mode);
    const a = Mi.activity(f.pcA, { type: "utility", name: "Escudo de la fe", itemType: "spell", effects: [{ _id: "e1" }], system: { level: 1 } });
    a.item.effects.set("e1", { id: "e1", transfer: false, statuses: new Set(), toObject: () => ({ name: "Escudo de la fe", changes: [{ key: "system.attributes.ac.bonus", value: "2" }] }) });
    Mi.target(f.ally); await a.use(); await Mi.settle();
    assert.deepEqual([f.allyA.effects.size, f.pcA.effects.size], [1, 0]);
    Mi.target(); await a.use(); await Mi.settle();
    assert.deepEqual([f.allyA.effects.size, f.pcA.effects.size], [1, 1]);
    f.done();
  });
  await t(`curaciones ${label(mode)}: a la aliada o a uno mismo, una vez y sin ventana; la tarjeta ya no se aplica a mano`, async () => {
    const f = fight(null, mode);
    const a = Mi.activity(f.pcA, { type: "heal", name: "Curar heridas", itemType: "spell", healing: { types: new Set(["healing"]) } });
    Mi.target(f.ally); Mi.dice.damage = [9, 4]; await a.use(); await Mi.settle();
    assert.equal(f.allyA.system.attributes.hp.value, 19);
    assert.equal(a.lastDamageDialog.configure, false);
    Mi.target(); await a.use(); await Mi.settle();
    assert.equal(f.pcA.system.attributes.hp.value, 54);
    assert.equal(Hooks.call("dnd5e.preApplyDamage", f.pcA, 4, {}, { origin: a.damageMessages[1] }), false);
    assert.equal(Hooks.call("dnd5e.preApplyDamage", f.pcA, 4, {}, {}), true);
    f.done();
  });
  await t(`ventaja de los efectos con claves de Midi ${label(mode)}: la aplica el motor propio y se gasta`, async () => {
    const f = fight(null, mode); const a = Mi.activity(f.pcA);
    f.pcA.flags["midi-qol"] = { advantage: { attack: { mwak: "1" } } };
    f.npcA.flags["midi-qol"] = { grants: { disadvantage: { attack: { rwak: 1 } } } };
    await f.pcA.createEmbeddedDocuments("ActiveEffect", [{ uuid: "ef.1", name: "Guía", duration: {}, flags: { dae: { specialDuration: ["1Hit:mwak"] } } }]);
    Mi.dice.attack = [5, 20]; await a.use(); await Mi.settle();
    assert.deepEqual([a.lastAttackConfig.advantage, a.lastAttackConfig.disadvantage], [true, undefined]);
    assert.equal(f.pcA.effects.size, 1, "ha fallado: sigue");
    await a.use(); await Mi.settle();
    assert.equal(f.pcA.effects.size, 0, "ha impactado cuerpo a cuerpo: caduca");
    f.done();
  });
}
/** PJ cuyos cambios de PG pasan por los hooks, como en Foundry (preUpdateActor → cambio → updateActor). */
function hooked(a) {
  const plain = a.update.bind(a);
  a.applyDamage = async function (parts, o = {}) { const hp = this.system.attributes.hp, n2 = parts.reduce((x, d) => x + Math.floor(d.value * (o.multiplier ?? 1)), 0), tmp = Math.min(hp.temp, n2); await this.update({ "system.attributes.hp.temp": hp.temp - tmp, "system.attributes.hp.value": Math.max(0, hp.value - n2 + tmp) }); };
  a.update = async function (u, options = {}) { const hp = {}; for (const [k, v] of Object.entries(u)) if (k.startsWith("system.attributes.hp.")) hp[k.split(".").at(-1)] = v; const ch = { system: { attributes: { hp } } }; a.lastOptions = options; Hooks.call("preUpdateActor", this, ch, options, "gm1"); await plain(u); Hooks.callAll("updateActor", this, ch, options, "gm1"); };
  return a;
}
for (const mode of MODES) await t(`concentración del PJ ${label(mode)}: una salvación por golpe, sea ataque, área o PG temporales; ni dnd5e ni Midi la piden`, async () => {
  const f = fight(null, mode); const a = hooked(f.pcA);
  // Midi (modo «item») tira en su preUpdateActor si nadie le ha dicho que no.
  let byMidi = 0; const id = Hooks.on("preUpdateActor", (x, ch, o) => { if (mode && !o.noConcentrationCheck) byMidi++; });
  const concentrate = () => { a.effects.clear(); a.effects.set("c", { id: "c", name: "Concentración: Bendición", statuses: new Set(["concentrating"]), flags: {} }); a.system.attributes.hp.value = 50; };
  let rolls = 0; const old = a.rollSavingThrow; a.rollSavingThrow = async (o) => { if (o.ability === "con") rolls++; return [{ total: globalThis.__saveTotal }]; };
  globalThis.__saveTotal = 25;
  // Área de otro PJ que le alcanza.
  concentrate();
  await a.applyDamage([{ value: 12, type: "fire" }]); await Mi.settle(60);
  assert.deepEqual([rolls, a.effects.size, a.lastOptions.dnd5e.concentrationCheck], [1, 1, false]);
  // Solo PG temporales: también es daño.
  a.system.attributes.hp.temp = 10; await a.applyDamage([{ value: 6, type: "fire" }]); await Mi.settle(60);
  assert.equal(rolls, 2);
  // Ataque de una criatura: la pide el ataque, una sola vez; con un 1 la pierde.
  globalThis.__saveTotal = 1; concentrate(); a.system.attributes.hp.temp = 0; rolls = 0;
  const w = L.liveCreature(get("Wolf")), wt = F.mkToken(f.s, w, { c: 6, r: 6 }); wt.documentName = "Token"; f.combat.combatants.set("w", { id: "w", tokenId: wt.id, token: wt, actor: w, getFlag() {} });
  await M.doAttack(f.s, wt, f.pc, M.attackOptions(w)[0], {}); await Mi.settle(60);
  assert.deepEqual([rolls, a.effects.has("c")], [1, false]);
  assert.equal(f.events("concentration-lost").length, 1);
  // Una curación no la pide, y fuera de la mazmorra no se toca nada.
  concentrate(); rolls = 0; await a.update({ "system.attributes.hp.value": 55 }); await Mi.settle(60);
  assert.equal(rolls, 0);
  const out = hooked(F.mkActor({ name: "Fuera", type: "character", owner: true, hp: 20, max: 20 })); await out.applyDamage([{ value: 5 }]);
  assert.equal(out.lastOptions.noConcentrationCheck, undefined);
  assert.equal(byMidi, mode ? 1 : 0, "Midi solo la pide al de fuera");
  Hooks.off("preUpdateActor", id); a.rollSavingThrow = old; f.done();
});
await t("claves de Midi con una condición escrita: no se inventan, se anotan", () => {
  const e = V.midiFlagEdge({ attacker: { advantage: { all: "target.hp < 10" }, disadvantage: { attack: { all: "0" } } } });
  assert.deepEqual([e.advantage, e.disadvantage, e.skipped.length], [false, false, 1]);
  assert.equal(V.midiSaveEdge({ advantage: { save: { wis: "1" } } }, "wis").advantage, true);
  assert.equal(V.midiSaveEdge({ advantage: { save: { wis: "1" } } }, "dex").advantage, false);
});
await t("la actividad de otro jugador no se puede mandar como propia (pc-use)", async () => {
  const f = fight(null, null);
  const other = F.mkActor({ name: "Ajeno", type: "character", owner: false }); F.mkToken(f.s, other, { c: 8, r: 8 });
  const a = Mi.activity(other, { type: "utility", effects: [{ _id: "e" }] });
  assert.deepEqual(await game.modules.get(MOD).api && await M.core.ext.combatRequest("u1", { op: "pc-use", activityUuid: a.uuid, targets: [f.npc.uuid] }), { ok: false });
  f.done();
});

/* ---------- M1: multiataque ---------- */
const { auditCreature, NONE_PROPOSED, NONE_APPROVED, DISCARDED } = await import(`${root}/scripts/rules/v1114.mjs`);
game.user = F.gmUser; globalThis.canvas = null; Mi.installSystem(null); E.resetEngine(); E.installEngine();

// Las 34 criaturas del bloqueo M1, con lo que dice su texto: [a 5 ft, alternativa a distancia, qué puede sustituir un ataque].
// «u:» = usa; «c:» = conjuro. Escrito a mano a partir del SRD 5.2.1, no sacado del lector.
const M1 = {
  Aboleth: ["Tentacle Tentacle u:Consume Memories/Dominate Mind"], Roper: ["Tentacle Tentacle u:Reel Bite Bite"], Planetar: ["Radiant Sword*3"], "Clay Golem": ["Slam Slam"],
  "Adult Black Dragon": ["Rend*3", null, "c:Melf's Acid Arrow"], "Adult Blue Dragon": ["Rend*3", null, "c:Shatter"], "Adult Brass Dragon": ["Rend*3", null, "Sleep Breath,c:Scorching Ray"],
  "Adult Bronze Dragon": ["Rend*3", null, "Repulsion Breath,c:Guiding Bolt"], "Adult Copper Dragon": ["Rend*3", null, "Slowing Breath,c:Mind Spike"], "Adult Gold Dragon": ["Rend*3", null, "Weakening Breath,c:Guiding Bolt"],
  "Adult Green Dragon": ["Rend*3", null, "c:Mind Spike"], "Adult Red Dragon": ["Rend*3", null, "c:Scorching Ray"], "Adult Silver Dragon": ["Rend*3", null, "Paralyzing Breath,c:Ice Knife"],
  "Ancient Black Dragon": ["Rend*3", null, "c:Melf's Acid Arrow"], "Ancient Blue Dragon": ["Rend*3", null, "c:Shatter"], "Ancient Brass Dragon": ["Rend*3", null, "Sleep Breath,c:Scorching Ray"],
  "Ancient Bronze Dragon": ["Rend*3", null, "Repulsion Breath,c:Guiding Bolt"], "Ancient Copper Dragon": ["Rend*3", null, "Slowing Breath,c:Mind Spike"], "Ancient Gold Dragon": ["Rend*3", null, "Weakening Breath,c:Guiding Bolt"],
  "Ancient Green Dragon": ["Rend*3", null, "c:Mind Spike"], "Ancient Red Dragon": ["Rend*3", null, "c:Scorching Ray"], "Ancient Silver Dragon": ["Rend*3", null, "Paralyzing Breath,c:Ice Knife"],
  "Young Bronze Dragon": ["Rend*3", null, "Repulsion Breath"], Dryad: ["Vine Lash|Thorn Burst c:Charm Monster"], "Barbed Devil": ["Claws Tail", "Hurl Flame Hurl Flame"], Erinyes: ["Withering Sword*3 u:Entangling Rope"],
  "Cloud Giant": ["(Thunderous Mace|Thundercloud)*2", null, "c:Fog Cloud"], Chimera: ["Ram Bite Claw", null, "Fire Breath"], Doppelganger: ["Slam Slam u:Unsettling Visage"], Hydra: ["Bite*5"],
  Kraken: ["Tentacle Tentacle u:Fling/Lightning Strike/Swallow"], Medusa: ["Claw Claw Snake Hair", "Poison Ray*3"], "Rust Monster": ["Bite u:Antennae u:Antennae"], Tarrasque: ["Bite (Claw|Tail)*3"],
  Weretiger: ["(Scratch|Longbow (Humanoid or Hybrid Form Only))*2", null, "Bite (Tiger or Hybrid Form Only)"]
};
const V12 = await import(`${root}/scripts/rules/v1112.mjs`);
/** Lo que lee el lector, escrito como la tabla. */
function readAs(c) {
  const byId = new Map(c.items.map((i) => [i._id, i]));
  const resolve = (ref) => { const i = byId.get(ref) ?? c.items.find((x) => V12.refMatches(ref, { name: x.name, identifier: x.system.identifier })); return i ? { id: i._id } : null; };
  const html = V.fixMultiattackText(c.items.find((i) => i.system.identifier === "multiattack").system.description.value, c.items.map((i) => i.system.identifier));
  const r = V.readMultiattack(V.markReferences(html, resolve));
  const nm = (id) => byId.get(id)?.name ?? byId.get(resolve(id.replace("?", ""))?.id)?.name ?? `¿${id}?`;
  const spell = (k) => { if (k.spell) return k.spell; const s = c.items.find((i) => i.flags?.dnd5e?.cachedFor?.endsWith(`.Activity.${k.activity}`)); return s?.name ?? "¿?"; };
  const steps = (o) => o.steps.flatMap((x) => (x.kind === "cast" ? [`c:${spell(x.cast)}`] : x.kind === "use" ? Array(x.times).fill(`u:${x.ids.map(nm).join("/")}`) : Array(x.perHead ? 5 : x.count).fill(x.ids.map(nm).join("|"))));
  return { options: r.options.map(steps), when: r.options.map((o) => o.when), replace: r.replace.flatMap((x) => x.picks.map((p) => (p.kind === "cast" ? `c:${spell(p.cast)}` : nm(p.id)))), rest: r.rest, raw: r };
}
/** «Claw Claw Snake Hair», «Rend*3», «(A|B)*2» → lista. */
const NAMES = (c) => [...new Set(c.items.map((i) => i.name))].sort((a, b) => b.length - a.length);
function expand(text, c) {
  const out = []; let s = text.trim();
  const name = () => { const n2 = NAMES(c).find((x) => s.startsWith(x)); assert.ok(n2, `${c.name}: «${s}»`); s = s.slice(n2.length); return n2; };
  while (s) {
    let pre = "", item;
    const p = /^(u:|c:)/.exec(s); if (p) { pre = p[1]; s = s.slice(2); }
    const par = s[0] === "("; if (par) s = s.slice(1);
    item = name(); while (s[0] === "|" || s[0] === "/") { const sep = s[0]; s = s.slice(1); item += sep + name(); }
    if (par) s = s.slice(1);
    const k = /^\*(\d)/.exec(s); if (k) s = s.slice(2);
    out.push(...Array(Number(k?.[1] ?? 1)).fill(pre + item)); s = s.trim();
  }
  return out;
}
await t("M1 lector: las 34 criaturas, número exacto de ataques según su texto; las alternativas no se suman", () => {
  assert.equal(Object.keys(M1).length, 35, "las 34 del análisis y la Tarasca");
  for (const [name, [near, far, repl]] of Object.entries(M1)) {
    const c = get(name), r = readAs(c);
    assert.deepEqual(r.options[0], expand(near, c), name);
    if (far) assert.deepEqual(r.options[1], expand(far, c), `${name} (alternativa)`);
    assert.deepEqual(r.replace.sort(), (repl ? repl.split(",") : []).sort(), `${name} (sustituye)`);
  }
  assert.deepEqual(readAs(get("Planetar")).options[1], ["u:Holy Burst", "u:Holy Burst"]);
  const g = readAs(get("Clay Golem"));
  assert.deepEqual([g.options[1].length, g.when], [3, [null, "Hasten"]]);
});
await t("M1: las demás criaturas con multiataque, también entero y sin palabras sueltas", () => {
  let k = 0;
  for (const c of ALL) {
    if (!c.items.some((i) => i.system.identifier === "multiattack")) continue;
    k++;
    const bad = auditCreature(c).elements.filter((e) => e.item === "Multiattack" && e.status === "missing").map((e) => e.why);
    assert.deepEqual(bad, c.name === "Adult Brass Dragon" ? ["multiataque: lanza Scorching Ray, que no está en la ficha"] : [], c.name);
  }
  console.log(`     ${k} multiataques leídos enteros`);
});
await t("M1 lector: lo que no entiende lo dice; el español de respaldo da los mismos pasos", () => {
  assert.ok(V.readMultiattack("The X makes two «a» attacks and juggles three knives.").rest.includes("juggles"));
  const es = V.readMultiattack("El monstruo realiza dos ataques de «a» y un ataque de «b», o bien realiza tres ataques de «c». Puede sustituir un ataque por un uso de «d».");
  assert.deepEqual(es.options.map((o) => o.steps.map((s) => [s.count, s.ids])), [[[2, ["a"]], [1, ["b"]]], [[3, ["c"]]]]);
  assert.deepEqual(es.replace[0].picks, [{ kind: "item", id: "d" }]);
});

const RollOld = globalThis.Roll;
globalThis.Roll = class { constructor(f) { this.formula = f; } evaluateSync() { this.total = Number(this.formula) || 0; return this; } async evaluate() { this.total = Number(this.formula) || 6; return this; } async toMessage() {} };
const play = async (name, o) => { const d = await L.duel(M, get(name), { rounds: 1, ...o }); return { ...d, attacks: d.events.filter((e) => e.type === "ai-attack" && e.target && !e.note).map((e) => e.activity.replace(/ \/.*| \(distancia\)/, "")), casts: d.events.filter((e) => e.type === "ai-cast").map((e) => e.spell), errors: d.events.filter((e) => e.type === "error") }; };
/** Otro PJ en la escena del duelo. */
const addPc = (c, col, row) => { const a = F.mkActor({ name: "Otro", type: "character", owner: true, hp: 9e6, max: 9e6, ac: 10 }), tk = F.mkToken(c.scene, a, { c: col, r: row, disposition: 1 }); tk.documentName = "Token"; tk.actorLink = true; const id = F.nid("pc"); c.combat.combatants.set(id, { ...c.combat.combatants.get("pc"), id, tokenId: tk.id, token: tk, actor: a }); };
/** Gasta los alientos y los conjuros contados, para ver el multiataque solo. */
const spend = (names) => (r, c) => { for (const i of c.npcA.items) if (names.includes(i.name)) { i.system.uses.max = 1; i.system.uses.spent = 1; i.system.uses.recovery = []; } for (const i of c.npcA.items) if (i.name === "Spellcasting") for (const a of i.system.activities) if (a.uses.max) a.uses.spent = a.uses.max; };
await t("M1 jugado: Medusa a 5 ft hace 3 ataques (2 garras y pelo), no 6; a distancia, 3 rayos", async () => {
  const near = await play("Medusa", { distFt: 5 });
  assert.deepEqual(near.attacks, ["Claw", "Claw", "Snake Hair"]);
  const far = await play("Medusa", { distFt: 100 });
  assert.deepEqual(far.attacks, ["Poison Ray", "Poison Ray", "Poison Ray"]);
  assert.deepEqual([near.errors, far.errors], [[], []]);
});
await t("M1 jugado: Diablo con púas, garras y cola (2) o 2 llamas, nunca 4", async () => {
  assert.deepEqual((await play("Barbed Devil", { distFt: 5 })).attacks, ["Claws", "Tail"]);
  assert.deepEqual((await play("Barbed Devil", { distFt: 100 })).attacks, ["Hurl Flame", "Hurl Flame"]);
});
await t("M1 jugado: Gólem de arcilla, 2 golpes; 3 si este turno ha usado Acelerar", async () => {
  const d = await play("Clay Golem", { distFt: 5 });
  assert.deepEqual(d.attacks, ["Slam", "Slam"]);
  const hasten = d.npcA.items.find((i) => i.system.identifier === "hasten").id;
  const plan = (since) => M.resolvePlan(d.npcA, M.attackOptions(d.npcA), null, { since }).plan.map((a) => a.name);
  assert.equal(plan(() => Infinity).length, 2);
  assert.equal(plan((a) => (a.itemId === hasten ? 0 : Infinity)).length, 3);
});
await t("M1 jugado: Quimera con el aliento listo sustituye la garra (aliento, cornada y mordisco); sin él, los tres ataques", async () => {
  const d = await play("Chimera", { distFt: 5 });
  assert.deepEqual([d.casts, d.attacks], [["Fire Breath"], ["Ram", "Bite"]]);
  const spent = await play("Chimera", { distFt: 5, between: (r, c) => { const it = c.npcA.items.find((i) => i.name === "Fire Breath"); it.system.uses.spent = 1; it.system.uses.recovery = []; } });
  assert.deepEqual([spent.casts, spent.attacks], [[], ["Ram", "Bite", "Claw"]]);
});
await t("M1 jugado: un dragón cambia UN ataque por su aliento o su conjuro y hace los otros dos", async () => {
  const brass = await play("Ancient Brass Dragon", { distFt: 10, between: spend(["Fire Breath"]) });
  assert.deepEqual([brass.casts.map((x) => x.split(" /")[0]), brass.attacks.filter((a) => a === "Rend").length], [["Sleep Breath"], 2]);
  const blue = await play("Ancient Blue Dragon", { distFt: 5, between: (r, c) => { spend(["Lightning Breath"])(r, c); addPc(c, 4, 11); addPc(c, 3, 10); } });
  assert.deepEqual([blue.casts, blue.attacks], [["Shatter"], ["Rend", "Rend"]], "Añicos con varios PJ juntos");
  assert.deepEqual((await play("Ancient Blue Dragon", { distFt: 5, between: spend(["Lightning Breath"]) })).attacks, ["Rend", "Rend", "Rend"], "con uno solo, su garra hace más");
});
await t("M1 jugado: Dragón rojo anciano lanza Rayo abrasador (4 rayos, un solo uso) antes de acercarse y hace dos desgarros; pegado, tres", async () => {
  const d = await play("Ancient Red Dragon", { distFt: 60, between: spend(["Fire Breath"]) });
  assert.deepEqual(d.attacks, [1, 2, 3, 4].map((k) => `Scorching Ray (rayo ${k} de 4)`).concat(["Rend", "Rend"]));
  assert.deepEqual((await play("Ancient Red Dragon", { distFt: 5, between: spend(["Fire Breath"]) })).attacks, ["Rend", "Rend", "Rend"]);
});
await t("M1 jugado: el Oni cambia una garra por un conjuro y ataca con la otra", async () => {
  const d = await play("Oni", { distFt: 5 });
  assert.equal(d.casts.length, 1); assert.deepEqual(d.attacks, ["Claw"]);
});
await t("M1 jugado: Planetar usa Estallido sagrado dos veces o tres espadas; Monstruo oxidante, mordisco y antenas dos veces; Hidra, 5 mordiscos", async () => {
  const second = (r, c) => { spend([])(r, c); for (const i of c.npcA.items) if (i.name === "Divine Aid") i.system.uses.spent = i.system.uses.max; addPc(c, 4, 11); };
  const p = await play("Planetar", { distFt: 100, between: second });
  assert.deepEqual([p.casts, p.attacks], [["Holy Burst", "Holy Burst"], []]);
  assert.equal((await play("Planetar", { distFt: 5, between: (r, c) => { for (const i of c.npcA.items) if (i.name === "Divine Aid") i.system.uses.spent = i.system.uses.max; } })).attacks.length, 3);
  const rust = M.resolvePlan((await play("Rust Monster", { distFt: 5 })).npcA, M.attackOptions((await play("Rust Monster", { distFt: 5 })).npcA), null).plan.map((a) => a.name);
  assert.deepEqual(rust, ["Bite", "Antennae", "Antennae"]);
  assert.equal((await play("Hydra", { distFt: 5 })).attacks.length, 5);
  const h = L.liveCreature(get("Hydra")); h.flags[MOD] = { heads: 3 };
  assert.equal(M.resolvePlan(h, M.attackOptions(h), null).plan.length, 3, "cada cabeza perdida, un mordisco menos");
});
globalThis.Roll = RollOld;

/* ---------- N1: textos ---------- */
await t("N1: todo lo propuesto está aprobado y cada regla casa con alguna frase; nada más cambia de veredicto", () => {
  const els = ALL.flatMap((c) => auditCreature(c).elements.map((e) => ({ ...e, id: c.items.find((i) => i.name === e.item)?.system?.identifier, who: c.name })));
  assert.deepEqual([...new Set(NONE_PROPOSED.map((p) => p[0]))].filter((id) => !NONE_APPROVED.has(id)), [], "propuestas sin aprobar");
  assert.deepEqual(NONE_PROPOSED.filter(([id, re]) => !els.some((e) => e.id === id && e.part === "texto" && re.test(e.text))).map((p) => p[0]), [], "reglas que no casan con nada");
  assert.equal(auditCreature(get("Sprite")).playable, true);
  const lacks = (name, item) => els.filter((e) => e.who === name && e.item === item && e.status === "missing").length;
  for (const [name, item] of [["Efreeti", "Elemental Restoration"], ["Lich", "Spirit Jar"], ["Mummy Lord", "Undead Restoration"], ["Fire Elemental", "Water Susceptibility"], ["Aboleth", "Mucus Cloud"], ["Werewolf", "Bite"], ["Wereboar", "Gore"], ["Otyugh", "Bite"],
    ["Shield Guardian", "Protection"], ["Shield Guardian", "Bound"], ["Vampire", "Misty Escape"], ["Dryad", "Tree Stride"], ["Night Hag", "Nightmare Haunting"], ["Green Hag", "Coven Magic"], ["Sahuagin Warrior", "Aquatic Charge"]]) assert.equal(lacks(name, item), 0, name);
  // Lo aprobado no arrastra lo que sí hace algo: maldiciones con efecto, agarre del Otyugh, luz del vampiro, inmunidad del Rakshasa.
  for (const [name, item] of [["Mummy", "Rotting Fist"], ["Rakshasa", "Cursed Touch"], ["Otyugh", "Tentacle"], ["Vampire", "Vampire Weakness"], ["Wereboar", "Tusk (Boar or Hybrid Form Only)"], ["Treant", "Animate Trees"]]) assert.ok(lacks(name, item) > 0, `${name}: ${item}`);
  const balor = auditCreature(get("Balor")).elements.filter((e) => e.item === "Death Throes" && e.text === "X explodes when it dies.");
  assert.deepEqual(balor.map((e) => e.by), ["death"]);
});

/* ---------- factor de XP por dificultad de región y nivel del grupo ---------- */
await t("factor de XP: tramos, tabla 8 × 7, valores raros = 1 y redondeo por región", () => {
  assert.deepEqual([1, 3, 4, 6, 7, 10, 12, 13, 18, 19, 20].map(V.xpBandOf), [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 6]);
  const f = V.normalizeXpFactors([[0.5, "", null, -1, "x", "0", 500]]);
  assert.deepEqual([f.length, f[0].length, f[0], f[7][6]], [8, 7, [0.5, 1, 1, 1, 1, 0, 100], 1]);
  const cr = [{ xp: 25, step: 1, region: "A" }, { xp: 25, step: 1, region: "A" }, { xp: 100, step: 4, region: "B" }, { xp: 10, step: null, region: null }];
  const tab = V.normalizeXpFactors(); tab[1][1] = 0.75; tab[4][1] = 2; tab[1][0] = 9;
  const r = V.xpByDifficulty(cr, tab, 5);
  assert.deepEqual([r.base, r.total, r.regions.map((g) => g.total)], [160, 248, [38, 200, 10]]);
  assert.equal(V.xpByDifficulty(cr, undefined, 5).total, 160, "sin configurar, como siempre");
});
await t("factor de XP jugado: lo aplica el combate en el chat y la entrega al completar, según la dificultad jugada y el nivel medio", async () => {
  const { Executor } = await import(`${root}/scripts/dungeon/executor.mjs`);
  const s = F.mkScene({ global: true });
  const pc = F.mkToken(s, F.mkActor({ name: "Héroe", type: "character", owner: true, hp: 20, max: 20 }), { c: 1, r: 1, disposition: 1 });
  const orc = F.mkToken(s, F.mkActor({ name: "Orco", hp: 0, max: 15, cr: 1 }), { c: 2, r: 1 });
  orc.actor.system.details = { ...orc.actor.system.details, cr: 1 };
  Object.assign((orc.flags[MOD] ??= {}), { selected: true, encounter: "Encuentro-A-1-1" });
  // La región se llama «1» (Moderada), pero la sala la subió a 3 (Muy difícil): manda lo jugado.
  (s.flags[MOD] ??= {}).encounters = { party: { level: 5, size: 1 }, regions: [{ region: "Encuentro-A-1-1", diff: 3 }] };
  const xpFactors = V.normalizeXpFactors(); xpFactors[4][1] = 1.5; xpFactors[2][1] = 7; xpFactors[4][0] = 7;
  F.setSetting("dgRewards", { xpFactors });
  const said = []; const CM = globalThis.ChatMessage.implementation, old = CM.create; CM.create = async (d) => { said.push(d.content); return d; };
  const cb = (id, tk) => ({ id, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name });
  const combat = { id: F.nid("c"), started: true, round: 1, combatants: new F.Coll([cb("a", pc), cb("n", orc)]), flags: { [MOD]: { encounter: true, regions: ["Encuentro-A-1-1"] } }, getFlag(m, k) { return this.flags[m]?.[k]; }, _source: { scene: s.id }, scene: s, async delete() { game.combats.delete(this.id); } };
  game.combats.set(combat.id, combat);
  const from = M.allEvents().length;
  assert.equal(await M.checkCombatEnd(combat, "prueba"), "victoria");
  CM.create = old;
  const ev = M.allEvents().slice(from).find((e) => e.type === "combat-end");
  assert.deepEqual([ev.xp, ev.xpFactored], [200, 300]);
  assert.ok(said.some((x) => /XP del combate: <b>300<\/b> \(acumulada: 300;/.test(x ?? "")), said.join("|"));
  const mk = (level) => Object.assign(Object.create(Executor.prototype), { core: { MOD, game: () => globalThis.game, encounterRegions: () => [], C: () => ({ HOSTILE: -1 }), isPC: (x) => x === pc, isAlive: (x) => x === pc, crToXp: () => 200 }, event: (e) => evs.push(e), addLoot: async () => {} });
  const evs = [], run = (level) => ({ id: "r", sceneId: s.id, partyLevel: level, xp: 200, creatorId: "u1", members: [{ userId: "u1", order: 1, status: "arrived", arrivedAt: 1, actorId: pc.actor.id }] });
  for (const [level, total] of [[5, 300], [2, 1400], [8, 200]]) {
    const plan = await mk().computeRewards(run(level));
    assert.deepEqual([plan.xp.total, plan.xp.perPc, plan.xp.base], [total, total, 200], `nivel ${level}`);
  }
  xpFactors[4][1] = 0.5; F.setSetting("dgRewards", { xpFactors });
  assert.equal((await mk().computeRewards(run(5))).xp.total, 100);
  assert.deepEqual(evs, [], "un factor menor que 1 no es un descuadre");
  delete s.flags[MOD].encounters.regions[0].diff;
  F.setSetting("dgRewards", {});
  assert.equal((await mk().computeRewards(run(5))).xp.total, 200);
  game.scenes.delete(s.id);
});
await t("factor de XP en la ventana de recompensas: 56 casillas con lo guardado", async () => {
  const { RewardsConfigApp } = await import(`${root}/scripts/dungeon/ui/rewards-config.mjs`);
  const xpFactors = V.normalizeXpFactors(); xpFactors[7][6] = 2.25;
  F.setSetting("dgRewards", { xpFactors });
  RewardsConfigApp.ctx ??= { core: { MOD } };
  const app = new RewardsConfigApp(); await app._prepareContext();
  const html = (await app._renderHTML()).innerHTML;
  assert.equal(html.match(/data-xpf=/g).length, 56);
  assert.match(html, /data-xpf="7\.6" value="2\.25"/);
  assert.match(html, /Nivel 19–20/);
  F.setSetting("dgRewards", {});
});

await t("las criaturas descartadas por el usuario existen en el compendio y ninguna queda en el catálogo", async () => {
  for (const name of DISCARDED) assert.ok(ALL.some((c) => c.name.toLowerCase() === name), name);
  game.packs.set("dnd5e.actors24", { getIndex: async () => ALL.map((c) => ({ _id: c._id, name: c.name, type: "npc", system: c.system })), getUuid: (id) => id });
  const { entries, missing } = await M.loadCatalog();
  assert.deepEqual(entries.filter((c) => DISCARDED.has(c.key)), []);
  assert.deepEqual(missing.filter((k) => DISCARDED.has(k)), []);
  assert.equal(entries.length, 287);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.15`);
process.exit(fail || !F.assertNoUnexpectedErrors() ? 1 : 0);
