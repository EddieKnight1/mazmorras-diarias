// Pruebas de la v1.1.1 (node tests/v111.test.mjs <ruta del módulo>): reglas puras nuevas.
import assert from "node:assert/strict";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v111.mjs`);
const G = await import(`${root}/scripts/rules/generic.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

/* ---------- 19: estados no apilables ---------- */
await t("19a Derribado repetido: no se crea un segundo efecto que solo aporta el estado (Bocón → Ruvana)", () => {
  assert.deepEqual(V.dedupDecision({ newStatuses: ["prone"], hasChanges: false, existing: ["prone"] }).create, false);
  const d = V.dedupDecision({ newStatuses: ["prone"], hasChanges: true, existing: ["prone"] });
  assert.equal(d.create, true); assert.deepEqual(d.strip, ["prone"]);
  assert.equal(V.dedupDecision({ newStatuses: ["prone"], existing: [] }).create, true);
  assert.equal(V.dedupDecision({ newStatuses: ["exhaustion"], existing: ["exhaustion"] }).create, true, "agotamiento se acumula");
});
await t("19b quitar un estado entero: borra los efectos que solo lo aportan y se lo quita a los demás", () => {
  const plan = V.statusRemovalPlan([
    { id: "a", statuses: ["prone"], changes: [] },
    { id: "b", statuses: ["prone"], changes: [] },
    { id: "c", statuses: ["prone", "grappled"], changes: [] },
    { id: "d", statuses: ["prone"], changes: [{ key: "x" }] },
    { id: "e", statuses: ["blinded"], changes: [] }
  ], "prone");
  assert.deepEqual(plan, [{ id: "a", action: "delete" }, { id: "b", action: "delete" }, { id: "c", action: "strip", statuses: ["grappled"] }, { id: "d", action: "strip", statuses: [] }]);
});

/* ---------- 30.1 / 17: inmunidades ---------- */
await t("30a Laker: 'Sleep' en inmunidades personalizadas bloquea Dormido del Mefit (incapacitado)", () => {
  const imm = V.conditionImmunities({ value: [], custom: "Sleep" });
  assert.ok(imm.has("sleep"));
  assert.deepEqual(V.immunityBlocks(imm, { statuses: ["incapacitated"], name: "Durmiendo" }), { blocked: true, condition: "sleep" });
  assert.equal(V.immunityBlocks(imm, { statuses: ["incapacitated"], name: "Aturdido por el golpe" }), null);
});
await t("30b Ascendencia feérica (solo texto): inmune a dormir por magia y ventaja contra hechizado", () => {
  const txt = "<p>You have advantage on saving throws against being charmed, and magic can’t put you to sleep.</p>";
  const rules = V.traitRulesFromText(txt);
  assert.ok(rules.some((r) => r.kind === "immune" && r.condition === "sleep"));
  assert.deepEqual(V.saveAdvantageFor(rules, ["charmed"]), { advantage: true, condition: "charmed" });
  assert.equal(V.saveAdvantageFor(rules, ["frightened"]), null);
  assert.ok(V.conditionImmunities({}, [txt]).has("sleep"));
  const es = V.traitRulesFromText("Tienes ventaja en las tiradas de salvación contra ser hechizado y la magia no puede dormirte.");
  assert.ok(es.some((r) => r.kind === "saveAdv" && r.condition === "charmed"));
  assert.ok(es.some((r) => r.kind === "immune" && r.condition === "sleep"));
});
await t("30c inmunidad de dnd5e (ci.value) a envenenado y asustado", () => {
  const imm = V.conditionImmunities({ value: new Set(["poisoned", "frightened"]) });
  assert.equal(V.immunityBlocks(imm, { statuses: ["poisoned"] }).condition, "poisoned");
  assert.equal(V.immunityBlocks(imm, { statuses: ["prone"] }), null);
});

/* ---------- 1: marcas de ventaja y caducidad ---------- */
await t("1a Saeta guiada (descripción del JSON del 01/12): marca de 1 uso hasta el fin del siguiente turno del lanzador", () => {
  const desc = "<p>You hurl a bolt of light toward a creature within range. Make a ranged spell attack against the target. On a hit, it takes 4d6 Radiant damage, and the next attack roll made against it before the end of your next turn has Advantage.</p>";
  const m = V.edgeFromText(desc);
  assert.deepEqual(m, { mode: "advantage", on: "attacked", by: "any", uses: 1, until: { event: "turnEnd", of: "source" } });
  assert.deepEqual(V.midiChangesFor(m), [{ key: "flags.midi-qol.grants.advantage.attack.all", mode: 0, value: "1", priority: 20 }]);
  assert.equal(V.effectHasEdgeData([]), false);
  assert.equal(V.effectHasEdgeData([{ key: "flags.midi-qol.grants.advantage.attack.all" }]), true);
});
await t("1b marcas en un ataque: ventaja contra el marcado, se gasta; ventaja + desventaja se anulan", () => {
  const marks = [{ id: "g", bearerId: "T", sourceId: "L", name: "Saeta guiada", mark: { mode: "advantage", on: "attacked", by: "any", uses: 1 } },
    { id: "s", bearerId: "A", sourceId: "N", name: "Debilitar", mark: { mode: "disadvantage", on: "attack", by: "any", uses: 1 } }];
  const r = V.edgeForAttack(marks, { attackerId: "N", targetId: "T" });
  assert.equal(r.advantage, true); assert.deepEqual(r.consume, ["g"]);
  const r2 = V.edgeForAttack(marks, { attackerId: "A", targetId: "T" });
  assert.equal(r2.advantage && r2.disadvantage, true); assert.deepEqual(r2.consume.sort(), ["g", "s"]);
  const vex = [{ id: "v", bearerId: "T", sourceId: "N", mark: { mode: "advantage", on: "attacked", by: "source", uses: 1 } }];
  assert.equal(V.edgeForAttack(vex, { attackerId: "X", targetId: "T" }).advantage, false, "Hostigar solo para quien la puso");
});
await t("1c caducidad: isAttacked, turnStart de 1 ronda (Glittering de DDB) y fin del turno del origen", () => {
  const glit = { specialDuration: ["isAttacked"], durationRounds: 1, expiry: "turnStart", bearerId: "T", sourceId: "L", startRound: 2, expiryOf: "source" };
  assert.match(V.expiryReason(glit, { type: "attacked", targetId: "T" }), /isAttacked/);
  assert.equal(V.expiryReason(glit, { type: "attacked", targetId: "X" }), null);
  assert.equal(V.expiryReason(glit, { type: "turnStart", tokenId: "L", round: 2 }), null, "mismo turno: aún no");
  assert.match(V.expiryReason(glit, { type: "turnStart", tokenId: "L", round: 3 }), /ronda/);
  const mark = { mark: { until: { event: "turnEnd", of: "source" } }, bearerId: "T", sourceId: "L", startRound: 2 };
  assert.equal(V.expiryReason(mark, { type: "turnEnd", tokenId: "L", round: 2 }), null);
  assert.match(V.expiryReason(mark, { type: "turnEnd", tokenId: "L", round: 3 }), /quien la puso/);
  const fire = { mark: { until: { event: "concentration" } }, sourceId: "L" };
  assert.match(V.expiryReason(fire, { type: "concentrationEnded", sourceId: "L" }), /concentración/);
});

/* ---------- 7: cobertura ---------- */
await t("7 cobertura (SRD 5.2.1, rejilla): la mejor esquina; criatura = media; 3–4 líneas por muro = tres cuartos; todas = total", () => {
  assert.deepEqual(V.coverFromCorners([{ wall: 0, creature: 0, total: 4 }]), { level: "none", ac: 0 });
  assert.deepEqual(V.coverFromCorners([{ wall: 0, creature: 2, total: 4 }]), { level: "half", ac: 2 });
  assert.deepEqual(V.coverFromCorners([{ wall: 3, total: 4 }, { wall: 4, total: 4 }]), { level: "threeQuarters", ac: 5 });
  assert.deepEqual(V.coverFromCorners([{ wall: 4, total: 4 }, { wall: 4, total: 4 }]), { level: "total", ac: null });
  assert.equal(V.coverFromCorners([{ wall: 4, total: 4 }, { wall: 1, total: 4 }]).level, "half");
});

/* ---------- 28: rol del LLM ---------- */
await t("28 rol 'quieto' del LLM en un cuerpo a cuerpo sin objetivo a su alcance → se corrige (Esqueletos de caballo)", () => {
  const melee = { mode: "melee", rangeFt: 5 };
  assert.deepEqual(V.validateLlmRole({ llmRole: "quieto", best: melee, speedFt: 60 }), { role: "cuerpo", corrected: true, asked: "quieto", why: "quieto solo para guardianes o con un objetivo a su alcance" });
  assert.equal(V.validateLlmRole({ llmRole: "quieto", best: melee, speedFt: 60, targetInReach: true }).role, "quieto");
  assert.equal(V.validateLlmRole({ llmRole: "quieto", best: melee, speedFt: 0 }).role, "quieto");
  assert.equal(V.validateLlmRole({ llmRole: "distancia", best: melee, speedFt: 30 }).corrected, true);
  assert.equal(V.validateLlmRole({ llmRole: "distancia", best: { mode: "ranged", rangeFt: 80 }, speedFt: 30 }).role, "distancia");
  assert.equal(V.validateLlmRole({ llmRole: "flanquear", best: melee, speedFt: 30 }).role, "cuerpo");
});

/* ---------- 20: rasgos al morir ---------- */
await t("20 rasgos al morir (Mefits, Magmin): sí; un ataque o un conjuro no", () => {
  assert.equal(V.isDeathTrait({ name: "Death Burst", description: "The mephit explodes in a cloud of dust. Dexterity Saving Throw: DC 10…", activationType: "" }), true);
  assert.equal(V.isDeathTrait({ name: "Estallido mortal", description: "Cuando el mefit muere, explota…", activationType: "special" }), true);
  assert.equal(V.isDeathTrait({ name: "Death Burst", description: "When the magmin dies, it explodes in a burst of fire", activationType: "special" }), true);
  assert.equal(V.isDeathTrait({ name: "Garra", description: "Melee Attack Roll: +4", activationType: "action", itemType: "weapon" }), false);
  assert.equal(V.isDeathTrait({ name: "Aliento cegador", description: "The mephit exhales a 15-foot Cone of blinding dust", activationType: "action" }), false);
});

/* ---------- 15 / 29: efectos alternativos ---------- */
await t("15 Hex de DDB: 6 efectos 'Hexed - X' son alternativos; otros efectos no", () => {
  const g = V.alternativeEffectGroups([{ id: 1, name: "Hexed - Strength" }, { id: 2, name: "Hexed - Dexterity" }, { id: 3, name: "Hexed - Wisdom" }, { id: 4, name: "Bless" }, { id: 5, name: "Template" }]);
  assert.equal(g.length, 1); assert.equal(g[0].root, "Hexed"); assert.equal(g[0].options.length, 3);
  assert.equal(V.optionLabelEs("Dexterity"), "Destreza");
  assert.deepEqual(V.alternativeEffectGroups([{ id: 1, name: "Hunter's Mark: Marked" }]), []);
});

/* ---------- 27: multiataque con 'usa X', corrosión, utilidad ---------- */
await t("27a multiataque 'one «bite» attack and uses «antennae»' → paso de usar las Antenas", () => {
  assert.deepEqual(V.multiattackUses("The rust monster makes one «b1» attack and uses «a2»."), ["a2"]);
  assert.deepEqual(V.multiattackUses("realiza un ataque de «b1» y usa su «a2»"), ["a2"]);
  assert.deepEqual(V.multiattackUses("makes two «c» attacks"), []);
});
await t("27b corrosión por la descripción; acciones de utilidad con Int ≥ 6", () => {
  assert.equal(V.corrosionFromText("The rust monster corrodes a nonmagical ferrous metal object it can see").target, "any");
  assert.equal(V.corrosionFromText("If the object is armor, its AC is reduced by 1"), null);
  assert.equal(V.corrosionFromText("La armadura que toca se corroe y pierde 1 de CA").target, "armor");
  assert.equal(V.utilityKind({ name: "Invisibility" }), "invisibility");
  assert.equal(V.utilityKind({ name: "Cambiar de forma" }), "shapeshift");
  assert.equal(V.shouldUseUtility({ int: 6, kind: "invisibility", targetInReach: false }), true);
  assert.equal(V.shouldUseUtility({ int: 6, kind: "invisibility", targetInReach: true, hpPct: 80 }), false);
  assert.equal(V.shouldUseUtility({ int: 6, kind: "invisibility", targetInReach: true, hpPct: 40 }), true);
  assert.equal(V.shouldUseUtility({ int: 3, kind: "hide", targetInReach: false }), false);
  assert.equal(V.shouldUseUtility({ int: 12, kind: "invisibility", targetInReach: false, alreadyInvisible: true }), false);
});

/* ---------- 3: daño por tipo de criatura ---------- */
await t("3a Espada solar (JSON del 01/12): la regla se lee de la descripción y se AÑADE contra un no muerto", () => {
  const en = "When you hit an undead with it, that target takes an extra 1d8 radiant damage.";
  const es = "Cuando impactas a un muerto viviente con ella, el objetivo recibe 1d8 de daño radiante adicional.";
  const r = G.typeConditionalRule(en);
  assert.deepEqual(r, { types: ["undead"], dice: ["1d8"] });
  assert.deepEqual(G.typeConditionalRule(es), { types: ["undead"], dice: ["1d8"] });
  assert.deepEqual(G.typeConditionalRule("Cuando golpeas a un no-muerto, 1d8 de daño radiante adicional").types, ["undead"]);
  assert.equal(V.damageTypeFromText(en), "radiant");
  assert.equal(V.damageTypeFromText(es), "radiant");
  const base = [{ formula: "1d8 + @mod + 2" }];
  assert.deepEqual(V.typePartToAdd(r, base, "undead", "radiant"), { formula: "1d8", type: "radiant" });
  assert.equal(V.typePartToAdd(r, base, "humanoid", "radiant"), null);
  assert.equal(V.typePartToAdd(r, [...base, { formula: "1d8[radiant]" }], "undead"), null, "ya está en los datos");
});
await t("3b quitar la parte con sabor de DDB ('1d8[radiant]') contra otro tipo", () => {
  const r = { types: ["undead"], dice: ["1d8"] };
  assert.deepEqual(G.partsToDrop([{ formula: "1d8+5", index: 0 }, { formula: "1d8[radiant]", index: 1 }], r, "humanoid"), [1]);
});
await t("3c desglose del daño y estado del hostil sin PG", () => {
  assert.equal(V.hpState(65, 65), "ileso"); assert.equal(V.hpState(40, 65), "herido"); assert.equal(V.hpState(30, 65), "ensangrentado"); assert.equal(V.hpState(0, 65), "derrotado");
  const line = V.breakdownLine({ attacker: "Nacht", target: "Veterano guerrero", parts: [{ source: "Espada solar", formula: "1d8+5", total: 9, type: "radiant" }, { source: "Marca del cazador", formula: "1d6", total: 4, type: "force" }], state: "ensangrentado", damageEs: { radiant: "radiante", force: "fuerza" } });
  assert.equal(line, "Nacht → Veterano guerrero: Espada solar 1d8+5 radiante = 9 · Marca del cazador 1d6 fuerza = 4 · total 13 (ensangrentado)");
});

/* ---------- 6: AO de varios PJ ---------- */
await t("6 AO: dos PJ que salen en la misma casilla van juntos; otro, después", () => {
  assert.deepEqual(V.oaExitGroups([{ pcId: "N", i: 1 }, { pcId: "L", i: 1 }, { pcId: "R", i: 3 }, { pcId: "X", i: -1 }]), [{ i: 1, pcIds: ["N", "L"] }, { i: 3, pcIds: ["R"] }]);
});

/* ---------- 8c / 26 ---------- */
await t("8c botín garantizado: se vuelve a tirar al salir 'Nada'; tope de 10", async () => {
  let k = 0;
  const r = await V.guaranteedDraw(async () => (++k < 3 ? { none: "Nada" } : { uuid: "x", name: "Raciones" }));
  assert.equal(r.tries, 3); assert.equal(r.got.uuid, "x"); assert.deepEqual(r.discarded, ["Nada", "Nada"]);
  const r2 = await V.guaranteedDraw(async () => ({ none: "Nada" }), { tries: 10 });
  assert.equal(r2.got, null); assert.equal(r2.tries, 10);
});
await t("26 valor en po: denominaciones y formato", () => {
  assert.equal(V.priceGp({ value: 5, denomination: "sp" }), 0.5);
  assert.equal(V.priceGp({ value: 4000, denomination: "gp" }), 4000);
  assert.equal(V.priceGp({ value: 3, denomination: "pp" }), 30);
  assert.equal(V.priceGp({ value: 0 }), null);
  assert.equal(V.fmtGp(0.5), "0,5 po"); assert.equal(V.fmtGp(1200), "1.200 po"); assert.equal(V.fmtGp(null), "sin valor");
});

/* ---------- 25: escala de dificultad ---------- */
await t("25a escalones: código de región × selector, recorte a E0–E7 (tabla de la propuesta)", () => {
  const table = V.SELECTOR.map((s) => [0, 1, 2, 3].map((code) => V.stepOfCode(code + s.offset)));
  assert.deepEqual(table, [[0, 0, 1, 2], [0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6], [4, 5, 6, 7]]);
  assert.equal(V.selectorOf(1).label, "Moderada"); assert.equal(V.validSelector(4), true); assert.equal(V.validSelector(5), false);
});
await t("25b presupuesto por escalón (fila de nivel 4 de 2024: 125 / 250 / 375)", () => {
  const row = [125, 250, 375];
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((s) => V.stepBudget(row, s, 1.5)), [63, 125, 250, 375, 563, 750, 938, 1125]);
  assert.equal(V.apprenticeCrCap(4, 1), 2); assert.equal(V.apprenticeCrCap(4, 4), 3); assert.equal(V.apprenticeCrCap(1, 1), 0.25);
  assert.equal(V.partyFactor("1,1,0.9,0.8", 4), 0.8); assert.equal(V.partyFactor("", 3), 1); assert.equal(V.partyFactor("1,0.9", 5), 0.9);
});

/* ---------- 30.4 / 30.5 / 30.6 ---------- */
await t("30d la IA: inmune = ×0, vulnerable = ×2, resistente = ×0,5", () => {
  assert.equal(V.damageMultiplier(["poison"], { di: ["poison"] }), 0);
  assert.equal(V.damageMultiplier(["radiant"], { dv: { value: new Set(["radiant"]) } }), 2);
  assert.equal(V.damageMultiplier(["fire"], { dr: ["fire"] }), 0.5);
  assert.equal(V.damageMultiplier([], { dr: ["fire"] }), 1);
});
await t("30e sentidos de la ficha y sensibilidad a vibraciones (no a voladores)", () => {
  assert.deepEqual(V.sensesOf({ attributes: { senses: { ranges: { darkvision: 60, tremorsense: 30 } } } }), { darkvision: 60, blindsight: 0, truesight: 0, tremorsense: 30 });
  assert.equal(V.tremorsenseLocates({ rangeFt: 30, distFt: 25 }), true);
  assert.equal(V.tremorsenseLocates({ rangeFt: 30, distFt: 25, targetFlying: true }), false);
  assert.equal(V.tremorsenseLocates({ rangeFt: 30, distFt: 35 }), false);
  assert.equal(V.defensesSummary({ dr: ["fire"], ciCustom: "Sleep", senses: { darkvision: 60 } }, { fire: "fuego" }), "resistente a fuego; inmune a los estados: Sleep; visión en la oscuridad 60 ft");
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.1`);
if (fail) process.exit(1);
