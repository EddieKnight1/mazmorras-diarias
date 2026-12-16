// Pruebas de la v1.1.0 (node tests/v110.test.mjs <ruta del módulo>): reglas puras nuevas.
import assert from "node:assert/strict";
const root = process.argv[2];
const P = await import(`${root}/scripts/combat/pure.mjs`);
const G = await import(`${root}/scripts/rules/generic.mjs`);
const PR = await import(`${root}/scripts/combat/prompt.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

/* ---------- Fase 1: arreglos del log C y genéricos ---------- */

await t("J1 JSON del LLM: válido tal cual; con ```json alrededor", () => {
  assert.deepEqual(P.repairJson('{"a":1}'), { a: 1 });
  assert.deepEqual(P.repairJson('texto ```json\n{"a":[1,2]}\n```'), { a: [1, 2] });
});
await t("J2 JSON del LLM: coma que falta entre objetos y comas finales (error del log del 30/11)", () => {
  const r = P.repairJson('{"criaturas":[{"id":"a","rotacion":[{"turno":1}]} {"id":"b","rotacion":[{"turno":1},]}]}');
  assert.equal(r.criaturas.length, 2);
  assert.ok(r.__repaired.includes("comas que faltaban"));
  const r2 = P.repairJson('{"x":[{"turno":1,"accion":"MULTI"\n"objetivo":"cercano"}]}');
  assert.equal(r2.x[0].objetivo, "cercano");
});
await t("J3 JSON del LLM: respuesta cortada → se cierra tras el último elemento completo", () => {
  const r = P.repairJson('{"criaturas":[{"id":"a","rotacion":[{"turno":1,"accion":"x"}]},{"id":"b","rotacion":[{"turno":1,"acc');
  assert.equal(r.criaturas.length, 1);
  assert.equal(r.criaturas[0].id, "a");
  assert.throws(() => P.repairJson("sin json"));
});
await t("J4 cuerpo openai_compat: response_format con jsonFormat; rechazo detectado", () => {
  assert.deepEqual(P.openAiBody({ model: "m" }, "s", "u", { noThink: false, jsonFormat: true }).response_format, { type: "json_object" });
  assert.equal(P.openAiBody({ model: "m" }, "s", "u", { noThink: false }).response_format, undefined);
  assert.equal(P.rejectsJsonFormat(400, "unknown field response_format"), true);
  assert.equal(P.rejectsJsonFormat(500, "response_format"), false);
});

await t("V1 velocidad: efecto que la pone a 0 (Pulga) aparece en la explicación", () => {
  const eff = G.movementEffects([{ name: "Envenenado (DDB)", changes: [{ key: "system.attributes.movement.walk", mode: 5, value: "0" }] },
    { name: "Bendición", changes: [{ key: "system.bonuses.abilities.save", mode: 2, value: "1d4" }] }]);
  assert.deepEqual(eff, [{ name: "Envenenado (DDB)", text: "velocidad = 0 ft" }]);
  const txt = P.speedExplain({ base: 30, now: 0, statuses: ["poisoned"], effects: eff });
  assert.match(txt, /Tu velocidad es 0 ft \(ficha: 30 ft; efecto «Envenenado \(DDB\)» \(velocidad = 0 ft\)\)/);
});
await t("V2 velocidad: efecto de todas las velocidades y de vuelo; la de andar no cuenta para volar", () => {
  const all = G.movementEffects([{ name: "Lento", changes: [{ key: "system.attributes.movement.all", mode: 1, value: "0.5" }] }], "fly");
  assert.equal(all[0].text, "velocidad × 0.5");
  assert.deepEqual(G.movementEffects([{ name: "x", changes: [{ key: "system.attributes.movement.walk", mode: 2, value: "-10" }] }], "fly"), []);
});

await t("C1 concentración: actividad secundaria del conjuro en el que ya se concentra → se mantiene", () => {
  assert.equal(G.keepConcentrationDecision({ alreadyOnItem: true, activityConcentration: true, consumesSlot: false, isSpell: true }).keep, true);
  assert.equal(G.keepConcentrationDecision({ alreadyOnItem: true, activityConcentration: false, consumesSlot: false, isSpell: true }).keep, true);
});
await t("C2 concentración: volver a lanzar con espacio, u otro conjuro → concentración nueva", () => {
  assert.equal(G.keepConcentrationDecision({ alreadyOnItem: true, activityConcentration: true, consumesSlot: true, isSpell: true }).keep, false);
  assert.equal(G.keepConcentrationDecision({ alreadyOnItem: false, activityConcentration: true, consumesSlot: false, isSpell: true }).keep, false);
});
await t("C3 espacio de conjuro: Hex nivel 1 lanzar sí; mover la maldición (spellSlot false) no; truco no", () => {
  const hex = { type: "spell", system: { level: 1 } };
  assert.equal(G.consumesSpellSlot({ item: hex, consumption: { spellSlot: true } }, {}), true);
  assert.equal(G.consumesSpellSlot({ item: hex, consumption: { spellSlot: false } }, {}), false);
  assert.equal(G.consumesSpellSlot({ item: hex, consumption: { spellSlot: true } }, { consume: { spellSlot: false } }), false);
  assert.equal(G.consumesSpellSlot({ item: { type: "spell", system: { level: 0 } } }, {}), false);
});

await t("M1 maestría por arma base 2024: Estoque → Hostigar, Mayal → Debilitar, Daga → Mella; desconocida → null", () => {
  assert.equal(G.baseWeaponMastery("rapier"), "vex");
  assert.equal(G.baseWeaponMastery("flail"), "sap");
  assert.equal(G.baseWeaponMastery("dagger"), "nick");
  assert.equal(G.baseWeaponMastery("lance"), "topple");
  assert.equal(G.baseWeaponMastery("foo"), null);
  assert.equal(Object.keys(G.BASE_WEAPON_MASTERY).length, 38);
});

await t("T1 daño contra un tipo: Espada matadragones (inglés y español) y Maza de disrupción", () => {
  const en = G.typeConditionalRule("<p>You gain a +1 bonus to attack and damage rolls. When you hit a dragon with this weapon, the dragon takes an extra 3d6 damage of the weapon's type.</p>");
  assert.deepEqual(en, { types: ["dragon"], dice: ["3d6"] });
  const es = G.typeConditionalRule("Cuando impactas a un dragón con esta arma, el dragón recibe 3d6 de daño adicional del tipo del arma.");
  assert.deepEqual(es, { types: ["dragon"], dice: ["3d6"] });
  const mace = G.typeConditionalRule("When you hit a Fiend or an Undead with this magic weapon, that creature takes an extra 2d6 Radiant damage.");
  assert.deepEqual(mace.types.sort(), ["fiend", "undead"]);
  assert.equal(G.typeConditionalRule("A +1 longsword. Extra fine."), null);
});
await t("T2 daño contra un tipo: se quita la parte extra si el objetivo no es del tipo; la base nunca", () => {
  const rule = { types: ["dragon"], dice: ["3d6"] };
  const parts = [{ formula: "1d8 + @mod" }, { formula: "3d6" }];
  assert.deepEqual(G.partsToDrop(parts, rule, "humanoid"), [1]);
  assert.deepEqual(G.partsToDrop(parts, rule, "dragon"), []);
  assert.deepEqual(G.partsToDrop([{ formula: "3d6" }], rule, "humanoid"), [], "una sola parte: es la base");
});

await t("O1 dueño al que preguntar: el que lo tiene como personaje; nunca un GM; desconectado no", () => {
  const actor = { id: "a1", testUserPermission: (u) => u.owner };
  const users = [{ id: "gm", isGM: true, active: true, owner: true }, { id: "u2", active: true, owner: true }, { id: "u1", active: true, owner: true, character: { id: "a1" } }, { id: "u3", active: false, owner: true, character: { id: "a1" } }];
  assert.equal(PR.ownerUserOf(actor, users).id, "u1");
  assert.equal(PR.ownerUserOf(actor, users.filter((u) => u.id !== "u1")).id, "u2");
  assert.equal(PR.ownerUserOf(actor, [users[0]]), null);
});

await t("O2 preguntas: respuesta del jugador dentro del plazo; otro jugador no puede responder", async () => {
  const sent = [];
  const net = { push: (type, p) => sent.push({ type, ...p }) };
  const game = { users: new Map([["u1", { id: "u1", active: true }]]) };
  const pr = new PR.Prompts({ MOD: "x", game: () => game, net: () => net, addEvent: () => {} });
  const p = pr.ask({ userId: "u1", kind: "save", title: "t", html: "", buttons: [{ id: "roll", label: "Tirar" }], timeoutMs: 5000 });
  const ask = sent.find((m) => m.type === "dg.ask").ask;
  assert.equal(pr.answer("u2", { id: ask.id, button: "roll" }).ok, false);
  assert.equal(pr.answer("u1", { id: ask.id, button: "roll", payload: { total: 14 } }).ok, true);
  const r = await p;
  assert.equal(r.answered, true);
  assert.equal(r.payload.total, 14);
  assert.ok(sent.some((m) => m.type === "dg.ask-close"));
});
await t("O3 preguntas: vence el plazo (comprobado por evento, sin esperar al temporizador); sin jugador → al momento", async () => {
  const net = { push: () => {} };
  const game = { users: new Map([["u1", { id: "u1", active: true }]]) };
  const pr = new PR.Prompts({ MOD: "x", game: () => game, net: () => net, addEvent: () => {} });
  const p = pr.ask({ userId: "u1", kind: "save", timeoutMs: 1000 });
  for (const o of pr.open.values()) o.deadline = Date.now() - 10; // como si el temporizador se hubiera frenado
  pr.checkDeadlines("evento");
  const r = await p;
  assert.equal(r.answered, false);
  assert.equal(r.timedOut, true);
  const r2 = await pr.ask({ userId: "nadie", kind: "save" });
  assert.equal(r2.answered, false);
  assert.match(r2.why, /sin jugador/);
});

/* ---------- Bloque A: tácticas ---------- */
const T = await import(`${root}/scripts/ai/tactics.mjs`);

await t("A1 nivel táctico por Inteligencia", () => {
  assert.equal(T.tacticTier(2), "instinto"); assert.equal(T.tacticTier(7), "astuto"); assert.equal(T.tacticTier(12), "tactico");
});
await t("A2 objetivo: instinto el más cercano; astuto a igual distancia el más dañado; táctico remata", () => {
  const c = [{ pc: "Cerca", pathFt: 5, hp: 30, hpMax: 30, ac: 18 }, { pc: "Herido", pathFt: 10, hp: 3, hpMax: 30, ac: 18, killable: true }, { pc: "Lejos", pathFt: 40, hp: 30, hpMax: 30, ac: 10 }];
  assert.equal(T.pickTarget(c, { int: 2 }).target.pc, "Cerca");
  assert.equal(T.pickTarget(c, { int: 7 }).target.pc, "Herido", "a 5 ft de diferencia, el más dañado");
  assert.equal(T.pickTarget(c, { int: 14 }).target.pc, "Herido");
  assert.equal(T.pickTarget(c, { int: 14, pref: "ca_baja" }).target.pc, "Lejos", "la preferencia del LLM manda");
  assert.equal(T.pickTarget([{ pc: "A", pathFt: 5, edge: -1 }, { pc: "B", pathFt: 30, edge: 1 }], { int: 2 }).target.pc, "B", "primero con ventaja");
});
await t("A3 frustración: 2 turnos sin poder atacar → descartado; al atacar vuelve a 0", () => {
  const st = new Map();
  T.noteFrustration(st, "n", "p", false); assert.equal(T.isFrustrated(st, "n", "p"), false);
  T.noteFrustration(st, "n", "p", false); assert.equal(T.isFrustrated(st, "n", "p"), true);
  T.noteFrustration(st, "n", "p", true); assert.equal(T.isFrustrated(st, "n", "p"), false);
});
await t("A4 huida: decide por PG, mente y tipo; jefes y muertos vivientes no huyen", () => {
  assert.equal(T.fleeDecision({ hpPct: 0.2, int: 10 }).flee, true);
  assert.equal(T.fleeDecision({ hpPct: 0.5, int: 10 }).flee, false);
  assert.equal(T.fleeDecision({ hpPct: 0.1, int: 2 }).flee, false);
  assert.equal(T.fleeDecision({ hpPct: 0.1, int: 10, type: "undead" }).flee, false);
  assert.equal(T.fleeDecision({ hpPct: 0.1, int: 10, boss: true }).flee, false);
  assert.equal(T.fleeDecision({ hpPct: 0.1, int: 10, canMove: false }).flee, false);
});
await t("A5 casilla de huida: primero fuera de la vista, luego la más lejana; ninguna mejor → null", () => {
  const c = [{ c: 1, r: 1, costFt: 30, minPcFt: 40, seenByPc: true }, { c: 2, r: 2, costFt: 30, minPcFt: 25, seenByPc: false }];
  assert.equal(T.pickFleeCell(c, 5).c, 2);
  assert.equal(T.pickFleeCell([{ c: 1, r: 1, costFt: 5, minPcFt: 5, seenByPc: true }], 5), null);
});
await t("A6 curación: primero uno mismo bajo su umbral; si no, el aliado más herido alcanzable", () => {
  assert.equal(T.healDecision({ self: { id: "s", hpPct: 0.4 }, heals: 1 }).target, "s");
  assert.equal(T.healDecision({ self: { id: "s", hpPct: 0.8 }, allies: [{ id: "a", hpPct: 0.3, reachable: true }, { id: "b", hpPct: 0.1, reachable: false }], heals: 1 }).target, "a");
  assert.equal(T.healDecision({ self: { id: "s", hpPct: 0.2 }, heals: 0 }).target, null);
});
await t("A7 rol: quieto sin velocidad o guardián; distancia con arco; cuerpo a cuerpo; el LLM puede mandar", () => {
  assert.equal(T.movementRole({ best: { mode: "melee" }, speedFt: 0 }), "quieto");
  assert.equal(T.movementRole({ best: { mode: "ranged", rangeFt: 80 }, speedFt: 30 }), "distancia");
  assert.equal(T.movementRole({ best: { mode: "melee" }, speedFt: 30 }), "cuerpo");
  assert.equal(T.movementRole({ best: { mode: "melee" }, speedFt: 30, llmRole: "distancia" }), "distancia");
  assert.deepEqual(T.flankCell({ c: 5, r: 5 }, { c: 4, r: 5 }), { c: 6, r: 5 });
  assert.equal(T.flankCell({ c: 5, r: 5 }, { c: 3, r: 5 }), null);
});
await t("A8 nivel de lanzamiento: el más bajo que basta; si no basta ninguno, sin gastar el último espacio alto", () => {
  const avgAt = (L) => L * 7;
  assert.equal(T.castLevel({ base: 1, slots: { 1: 2, 3: 1 }, scales: true, targetHp: 6, avgAt }), 1);
  assert.equal(T.castLevel({ base: 1, slots: { 1: 2, 3: 2 }, scales: true, targetHp: 20, avgAt }), 3);
  assert.equal(T.castLevel({ base: 3, slots: { 1: 2 } }), null);
  assert.equal(T.castLevel({ base: 2, slots: { 2: 1, 4: 1 }, scales: false }), 2);
});
await t("A9 áreas: esfera, cubo, cono 2024 (semiángulo atan ½) y línea", () => {
  const c = { x: 0, y: 0 };
  assert.equal(T.inArea("sphere", { sizeFt: 20, center: c }, { x: 15, y: 10 }), true);
  assert.equal(T.inArea("sphere", { sizeFt: 20, center: c }, { x: 20, y: 10 }), false);
  assert.equal(T.inArea("cube", { sizeFt: 10, center: c }, { x: 5, y: -5 }), true);
  const o = { x: 0, y: 0 }, aim = { x: 30, y: 0 };
  assert.equal(T.inArea("cone", { sizeFt: 30, origin: o, center: aim }, { x: 20, y: 9 }), true);
  assert.equal(T.inArea("cone", { sizeFt: 30, origin: o, center: aim }, { x: 20, y: 12 }), false);
  assert.equal(T.inArea("line", { sizeFt: 60, widthFt: 5, origin: o, center: aim }, { x: 55, y: 2 }), true);
  assert.equal(T.inArea("line", { sizeFt: 60, widthFt: 5, origin: o, center: aim }, { x: -5, y: 0 }), false);
});
await t("A10 sitio del área: dos enemigos juntos; el táctico evita a su aliado; el astuto lo acepta si gana", () => {
  const enemies = [{ id: "e1", x: 50, y: 25 }, { id: "e2", x: 60, y: 30 }, { id: "e3", x: 200, y: 200 }];
  const allies = [{ id: "a1", x: 55, y: 40 }];
  const caster = { x: 0, y: 0 };
  const r1 = T.bestAreaPlacement({ enemies, allies: [], caster, rangeFt: 150, shape: "sphere", sizeFt: 20, int: 14 });
  assert.deepEqual(r1.enemies.sort(), ["e1", "e2"]);
  // v1.1.15: el centro también puede ir detrás de los enemigos: el táctico los alcanza sin tocar a su aliado (antes desistía).
  const r2 = T.bestAreaPlacement({ enemies, allies, caster, rangeFt: 150, shape: "sphere", sizeFt: 20, int: 14 });
  assert.deepEqual([r2.enemies.length, r2.allies.length], [2, 0]);
  const between = [{ id: "a1", x: 55, y: 27 }]; // aliado justo entre los dos: no hay hueco
  assert.equal(T.bestAreaPlacement({ enemies, allies: between, caster, rangeFt: 150, shape: "sphere", sizeFt: 20, int: 14 }), null);
  const r3 = T.bestAreaPlacement({ enemies, allies: between, caster, rangeFt: 150, shape: "sphere", sizeFt: 20, int: 6 });
  assert.equal(r3.allies.length, 1); assert.equal(r3.enemies.length, 2);
  assert.equal(T.bestAreaPlacement({ enemies, caster, rangeFt: 30, shape: "sphere", sizeFt: 20, int: 14 }), null, "fuera de alcance");
  const cone = T.bestAreaPlacement({ enemies: [{ id: "e1", x: 10, y: 0 }, { id: "e2", x: 14, y: 4 }], caster, rangeFt: 0, shape: "cone", sizeFt: 15, int: 14 });
  assert.equal(cone.enemies.length, 2);
});
await t("A11 daño de salvación: mitad hacia abajo, nada o entero", () => {
  assert.equal(T.saveDamage(15, true, "half"), 7); assert.equal(T.saveDamage(15, true, "none"), 0); assert.equal(T.saveDamage(15, false, "none"), 15);
});
await t("A12 valor de una opción: los conjuros con espacio se guardan un poco; el último espacio, más", () => {
  assert.ok(T.optionValue({ avg: 20, kind: "save", slotLevel: 3, slotsLeft: 2 }) > T.optionValue({ avg: 20, kind: "save", slotLevel: 3, slotsLeft: 1 }));
  assert.equal(T.optionValue({ avg: 10, kind: "attack" }), 6.5);
});

/* ---------- Bloque B: reglas puras ---------- */
await t("B1 reacción defensiva por la característica: efecto +2 CA o texto (inglés/español); sin bono → null", () => {
  assert.deepEqual(T.acReactionBonus({ changes: [{ key: "system.attributes.ac.bonus", mode: 2, value: "+2" }], text: "" }), { bonus: 2, meleeOnly: false });
  assert.deepEqual(T.acReactionBonus({ text: "Trigger: hit by a melee attack roll. Response: The creature adds 3 to its AC against that attack." }), { bonus: 3, meleeOnly: true });
  assert.equal(T.acReactionBonus({ text: "Desencadenante: un ataque cuerpo a cuerpo le impacta. Respuesta: +2 a su CA contra ese ataque." }).bonus, 2);
  assert.equal(T.acReactionBonus({ text: "It moves 10 feet." }), null);
});
await t("B2 defensa: la de menor bono que evita el impacto; ni críticos ni a distancia si es solo cuerpo a cuerpo", () => {
  const options = [{ id: "parry", bonus: 2, meleeOnly: true }, { id: "shield", bonus: 5, meleeOnly: false }];
  assert.equal(T.defenseDecision({ hit: true, total: 15, ac: 14, melee: true, options }).use, "parry");
  assert.equal(T.defenseDecision({ hit: true, total: 17, ac: 14, melee: true, options }).use, "shield");
  assert.equal(T.defenseDecision({ hit: true, total: 15, ac: 14, melee: false, options }).use, "shield");
  assert.equal(T.defenseDecision({ hit: true, total: 25, ac: 14, melee: true, options }), null, "no basta");
  assert.equal(T.defenseDecision({ hit: true, crit: true, total: 15, ac: 14, options }), null);
});
await t("B3 ataque de oportunidad: casilla de salida del alcance (5 y 10 ft); dentro todo el rato → -1", () => {
  const cells = T.straightCells({ c: 5, r: 5 }, { c: 9, r: 5 });
  assert.equal(cells.length, 5);
  const d = (cell) => Math.max(Math.abs(cell.c - 4), Math.abs(cell.r - 5)) * 5; // atacante en (4,5)
  assert.equal(T.oaExitIndex(cells, d, 5), 0);
  assert.equal(T.oaExitIndex(cells, d, 10), 1);
  assert.equal(T.oaExitIndex([{ c: 5, r: 5 }, { c: 5, r: 6 }], d, 5), -1);
});
await t("B4 legendarias: la de más valor que tenga objetivo y se pueda pagar", () => {
  const o = [{ id: "a", cost: 1, value: 5, ready: true }, { id: "b", cost: 2, value: 12, ready: true }, { id: "c", cost: 1, value: 20, ready: false }];
  assert.equal(T.pickLegendary(o, 3).id, "b");
  assert.equal(T.pickLegendary(o, 1).id, "a");
  assert.equal(T.pickLegendary(o, 0), null);
  assert.equal(T.legendaryCost({ activation: { value: 2 } }), 2);
  assert.equal(T.legendaryCost({}), 1);
});
await t("B5 resistencia legendaria: sí contra conjuros con efectos o de nivel; no en trucos de solo daño ni sin usos", () => {
  assert.equal(T.useLegendaryResistance({ failed: true, left: 2, spellLevel: 3 }), true);
  assert.equal(T.useLegendaryResistance({ failed: true, left: 2, spellLevel: 0 }), false);
  assert.equal(T.useLegendaryResistance({ failed: true, left: 2, spellLevel: 0, effects: 1 }), true);
  assert.equal(T.useLegendaryResistance({ failed: true, left: 0, spellLevel: 3 }), false);
  assert.equal(T.useLegendaryResistance({ failed: false, left: 2, spellLevel: 3 }), false);
});
await t("B6 validar acciones: alcance cuerpo a cuerpo, a distancia, aliado y número de objetivos", () => {
  assert.equal(T.validateUse({ kind: "attack", melee: true, reachFt: 5, distFt: 10 }).ok, false);
  assert.match(T.validateUse({ kind: "attack", melee: false, rangeFt: 20, longFt: 60, distFt: 75 }).why, /llega a 60 ft/);
  assert.equal(T.validateUse({ kind: "attack", melee: false, rangeFt: 20, longFt: 60, distFt: 50 }).ok, true);
  assert.equal(T.validateUse({ kind: "save", friendlyTarget: true, distFt: 10, rangeFt: 60 }).ok, false);
  assert.equal(T.validateUse({ kind: "heal", friendlyTarget: true, heals: true, distFt: 5, rangeFt: 5 }).ok, true);
  assert.equal(T.validateUse({ kind: "save", targets: 3, maxTargets: 1 }).ok, false);
});
await t("B7 Retirarse por el nombre (dnd5e no lo marca): Disengage, Retirarse, Acción astuta: Retirarse", async () => {
  assert.equal(G.isDisengageUse({ name: "Disengage" }), true);
  assert.equal(G.isDisengageUse({ name: "Acción astuta: Retirarse" }), true);
  assert.equal(G.isDisengageUse({ name: "Dash" }), false);
});

await t("D20 convivencia con Looter: su ventana de recompensas también se cierra", () => {
  assert.equal(P.looksLikeXpAward({ title: "Looter Rewards", id: "looter-encounter-rewards", className: "LooterEncounterApp" }), true);
  assert.equal(P.looksLikeXpAward({ title: "Monster Registry", id: "looter-monster-table" }), false);
});

/* ---------- Bloque C ---------- */
await t("C1 jefe: legendario que llena al menos la mitad; si no, el de más XP que cabe; si nada cabe, el menor", () => {
  const c = [{ id: "a", xp: 450 }, { id: "b", xp: 1100, legendary: true }, { id: "c", xp: 1800 }, { id: "d", xp: 2300 }];
  assert.equal(T.pickBoss(c, 2000).id, "b");
  assert.equal(T.pickBoss(c, 3000).id, "d", "el legendario no llega a la mitad");
  assert.equal(T.pickBoss(c, 300).id, "a");
  assert.equal(T.pickBoss([], 1000), null);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.0`);
if (fail) process.exit(1);
