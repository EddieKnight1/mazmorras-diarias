// Pruebas de la v1.1.2 (node tests/v112.test.mjs <ruta del módulo>): reglas puras nuevas (backlog 1.1.2).
import assert from "node:assert/strict";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v112.mjs`);
const P = await import(`${root}/scripts/combat/pure.mjs`);
const L = await import(`${root}/scripts/dungeon/loot.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

/* ---------- 1 y 2: API obsoleta ---------- */
await t("1 constantes: EDGE_* si existen (sin tocar WALL_*); WALL_* solo en Foundry < 14", () => {
  let touched = false;
  const v14 = { EDGE_SENSE_TYPES: { NONE: 0, NORMAL: 20 }, get WALL_SENSE_TYPES() { touched = true; return { NONE: 0 }; } };
  assert.deepEqual(V.edgeConst(v14, "SENSE_TYPES"), { NONE: 0, NORMAL: 20 });
  assert.equal(touched, false, "no se lee el getter obsoleto");
  assert.deepEqual(V.edgeConst({ WALL_DIRECTIONS: { BOTH: 0 } }, "DIRECTIONS"), { BOTH: 0 });
  assert.equal(V.edgeConst({}, "DIRECTIONS"), null);
});
await t("2 resultUuid: texto → null sin leer campos viejos; documentUuid; formato antiguo solo desde _source", () => {
  let touched = false;
  const textRow = { type: "text", get documentCollection() { touched = true; return "x"; }, documentId: "y" };
  assert.equal(L.resultUuid(textRow), null);
  assert.equal(touched, false);
  assert.equal(L.resultUuid({ type: "document", documentUuid: "Compendium.a.b.Item.c" }), "Compendium.a.b.Item.c");
  assert.equal(L.resultUuid({ type: "document", _source: { documentCollection: "dnd5e.items", documentId: "abc" }, toObject() {} }), "Compendium.dnd5e.items.Item.abc");
  assert.equal(L.resultUuid({ type: "document", documentCollection: "Item", documentId: "abc" }), "Item.abc");
});

/* ---------- 8: identificador de ejecución ---------- */
await t("8 el mismo pc-roll dos veces = un cambio; dos golpes de la Ráfaga = dos cambios", () => {
  const R = new V.ExecRegistry();
  const a = V.execId({ use: "wf1:r1", phase: "attack" });
  assert.equal(R.first(a), true);
  assert.equal(R.first(a), false, "repetido");
  assert.equal(R.dups, 1);
  assert.equal(R.first(V.execId({ use: "wf2:r2", phase: "attack" })), true, "segundo golpe: otra tirada, otro id");
  assert.equal(R.first(null), true, "sin id: no se descarta");
  R.clear();
  assert.equal(R.first(a), true, "el registro dura lo que el combate");
});

/* ---------- 4: concesiones ---------- */
const turn = { turnKey: "c:1:a", isTurn: true };
await t("4a Ráfaga de golpes: 2 golpes por una acción adicional y un punto; el segundo no gasta ni consume", () => {
  const rule = V.grantRuleFor({ identifier: "flurry-of-blows", activationType: "bonus", classLevels: { monk: 3 } });
  assert.deepEqual([rule.kind, rule.count], ["pack", 2]);
  let eco = P.currentEconomy(null, turn);
  const use = { activation: "bonus", grantKey: "fob|a1", grantRule: rule, label: "Ráfaga" };
  const r1 = V.economyWithGrants(eco, use, { isTurn: true }, P.economyCheck);
  assert.equal(r1.ok, true); assert.equal(r1.noConsume, undefined); assert.equal(r1.next.bonus, 1); assert.equal(r1.grant.used, 1);
  eco = r1.next;
  const r2 = V.economyWithGrants(eco, use, { isTurn: true }, P.economyCheck);
  assert.equal(r2.ok, true); assert.equal(r2.noConsume, true); assert.equal(r2.next.bonus, 1, "no gasta otra acción adicional"); assert.match(r2.note, /2\/2/);
  const r3 = V.economyWithGrants(r2.next, use, { isTurn: true }, P.economyCheck);
  assert.equal(r3.ok, false, "un tercer golpe ya no (acción adicional gastada)");
});
await t("4b Heightened Focus (monje nv 10): tres golpes", () => {
  assert.equal(V.grantRuleFor({ identifier: "flurry-of-blows", classLevels: { monk: 10 } }).count, 3);
});
await t("4c caso negativo: el golpe adicional de Artes marciales no es un paquete", () => {
  assert.equal(V.grantRuleFor({ identifier: "martial-arts", activationType: "bonus", text: "You can make one Unarmed Strike as a Bonus Action." }), null);
  const txt = V.grantRuleFor({ activationType: "bonus", text: "you can expend 1 Focus Point to make two Unarmed Strikes as a Bonus Action." });
  assert.deepEqual([txt.kind, txt.count, txt.source], ["pack", 2, "texto"]);
});
await t("4d el paquete caduca al terminar el turno (economía nueva)", () => {
  const eco = { ...P.currentEconomy(null, turn), grants: [{ key: "k", left: 1, total: 2 }] };
  // v1.1.21: la economía nueva trae todas sus claves vacías; antes faltaba esta y, al guardarla, el paquete viejo se quedaba en el flag.
  assert.deepEqual(P.currentEconomy(eco, { turnKey: "c:2:a", isTurn: true }).grants, []);
});

/* ---------- 5: usos por turno y Atacante salvaje ---------- */
await t("5a Savage Attacker de DDB (period lr, type turn): mal importado, una vez por turno", () => {
  const r = V.perTurnUses({ uses: { max: 1, spent: 1, recovery: [{ period: "lr", type: "turn" }] }, identifier: "savage-attacker" });
  assert.equal(r.perTurn, true); assert.equal(r.malformed, true);
  assert.equal(V.perTurnUses({ uses: { max: 1, recovery: [{ period: "turn", type: "recoverAll" }] } }).malformed, false);
  assert.equal(V.perTurnUses({ uses: { max: 3, recovery: [{ period: "lr", type: "recoverAll" }] }, text: "Once per day" }), null);
  assert.match(V.perTurnUses({ uses: { max: 1, recovery: [] }, text: "Una vez por turno, cuando impactas" }).why, /texto: una vez por turno/);
  assert.equal(V.perTurnUses({ uses: { max: 2, recovery: [{ period: "lr", type: "recoverAll" }] }, text: "Once per turn when you hit... PB times per Long Rest" }), null, "negativo: usos por descanso");
});
await t("5b Atacante salvaje: dobla solo los dados del arma y se queda el mayor", () => {
  assert.equal(V.savageFormula("1d8 + 3"), "{1d8,1d8}kh + 3");
  assert.equal(V.savageFormula("2d6 + @mod"), "{2d6,2d6}kh + @mod");
  assert.equal(V.savageFormula("5"), null);
  assert.equal(V.savageFormula("{1d8,1d8}kh + 3"), null, "no se dobla dos veces");
  assert.ok(V.isSavageAttacker({ identifier: "savage-attacker" }));
  assert.equal(V.isSavageAttacker({ text: "you can reroll a damage die" }), null);
});

/* ---------- 6: alcance ---------- */
await t("6 alcance: Látigo de espinas 30 ft; arma normal 5; con alcance 10; toque 5; arrojadiza cuerpo a cuerpo 5", () => {
  assert.equal(V.useReachFt({ itemRange: { value: 30, units: "ft" }, melee: true, isWeapon: false }).ft, 30);
  assert.equal(V.useReachFt({ itemRange: { reach: null, units: "" }, melee: true, isWeapon: true }).ft, 5);
  assert.equal(V.useReachFt({ itemRange: { units: "" }, melee: true, isWeapon: true, reachProp: true }).ft, 10);
  assert.equal(V.useReachFt({ itemRange: { units: "touch" }, melee: true }).ft, 5);
  assert.equal(V.useReachFt({ itemRange: { value: 20, long: 60, units: "ft" }, melee: true, isWeapon: true }).ft, 5);
  assert.equal(V.useReachFt({ activityRange: { override: true, value: 60, units: "ft" }, itemRange: { value: 5, units: "ft" }, melee: false }).ft, 60);
});

/* ---------- 7 y 27: casilla final ocupada ---------- */
await t("7 no se termina en la casilla de otro PJ; sí en la de un cadáver o un Diminuto", () => {
  const occ = [{ id: "n", name: "Nacht", cells: [{ c: 14, r: 18 }] }, { id: "d", name: "Cubo", cells: [{ c: 3, r: 3 }], npcDown: true }, { id: "x", name: "Rata", cells: [{ c: 5, r: 5 }], size: "tiny" }];
  assert.deepEqual(V.endCellCheck([{ c: 14, r: 18 }], occ, { selfId: "a" }), { ok: false, by: "Nacht", why: "ocupada" });
  assert.equal(V.endCellCheck([{ c: 3, r: 3 }], occ).ok, true);
  assert.equal(V.endCellCheck([{ c: 5, r: 5 }], occ).ok, true);
  assert.equal(V.endCellCheck([{ c: 14, r: 18 }], occ, { selfId: "n" }).ok, true, "uno mismo no ocupa");
});

/* ---------- 9: camino del PJ ---------- */
await t("9 casilla donde sale del alcance (Laker cruza junto a la Súcubo)", () => {
  const path = [{ c: 15, r: 14 }, { c: 14, r: 15 }, { c: 14, r: 16 }, { c: 14, r: 17 }, { c: 13, r: 18 }];
  const dist = (x) => Math.max(Math.abs(x.c - 15), Math.abs(x.r - 18)) * 5 - 5;
  const e = V.leaveReachCell([{ c: 14, r: 17 }, { c: 12, r: 19 }], dist, 5);
  assert.deepEqual(e.to, { c: 12, r: 19 });
  assert.equal(V.leaveReachCell(path.slice(0, 2), dist, 5), null);
});

/* ---------- 13 ---------- */
await t("13 PG tras el daño: espera si aún no cambiaron; después null (no el valor viejo)", () => {
  assert.deepEqual(V.hpAfterDecision({ hpBefore: 28, hpNow: 16, total: 12 }), { flush: true, hpAfter: 16 });
  assert.equal(V.hpAfterDecision({ hpBefore: 28, hpNow: 28, total: 12, tries: 0 }).flush, false);
  assert.equal(V.hpAfterDecision({ hpBefore: 28, hpNow: 28, total: 12, tries: 3 }).hpAfter, null);
});

/* ---------- 15 ---------- */
await t("15 efecto del mismo uso = misma clave; otro momento u otro workflow = otra", () => {
  const a = V.effectUseKey({ origin: "Actor.x.Item.y", name: "Vigorizante", startTime: 100, round: 2, turn: 1 });
  assert.equal(a, V.effectUseKey({ origin: "Actor.x.Item.y", name: "vigorizante", startTime: 100, round: 2, turn: 1 }));
  assert.notEqual(a, V.effectUseKey({ origin: "Actor.x.Item.y", name: "Vigorizante", startTime: 106, round: 3, turn: 1 }));
  assert.equal(V.effectUseKey({ name: "x" }), null, "sin origen no se deduplica");
});

/* ---------- 17 ---------- */
await t("17 cambio de plan: sin tipo de daño no es 'inmune'; inmune de verdad; plan con daño no cambia", () => {
  assert.equal(V.immuneSwapReason([{ types: [], avg: 0, mult: 1 }]).why, "el plan no hace daño a este objetivo (sin tipo de daño)");
  assert.equal(V.immuneSwapReason([{ types: ["poison"], avg: 7, mult: 0 }]).why, "el objetivo es inmune a ese daño");
  assert.equal(V.immuneSwapReason([{ types: ["fire"], avg: 7, mult: 1 }]).swap, false);
  assert.equal(V.immuneSwapReason([{ types: [], avg: 0, family: "drain-heal" }]).why, "rasgo de drenar sin objetivo a 0 PG");
});

/* ---------- 18 ---------- */
await t("18 Hex: marca movible por los datos; Bendición no; preguntar solo al gastar espacio", () => {
  assert.equal(V.isMovableMark({ itemType: "spell", concentration: true, activities: [{ consumesSlot: true }, { consumesSlot: false }] }), true);
  assert.equal(V.isMovableMark({ itemType: "spell", concentration: true, activities: [{ consumesSlot: true }] }), false, "Bendición");
  assert.equal(V.markChoiceDecision({ consumesSlot: true, remembered: "dex" }).ask, true);
  assert.deepEqual(V.markChoiceDecision({ consumesSlot: false, remembered: "dex" }), { ask: false, use: "dex", why: "mover la marca: la del lanzamiento" });
});

/* ---------- 20 ---------- */
await t("20 modo alternativo: Midi inactivo, Midi desactivado o pestaña oculta; la escena del ejecutor no cuenta", () => {
  assert.deepEqual(V.altModeReasons({ midiInstalled: true, midiActive: true, midiMode: "auto", tabHidden: false }), []);
  assert.match(V.altModeReasons({ midiActive: false })[0], /no está activo/);
  assert.match(V.altModeReasons({ midiActive: true, midiMode: "off" })[0], /no usar Midi/);
  assert.match(V.altModeReasons({ midiActive: true, tabHidden: true })[0], /oculta/);
  assert.deepEqual(V.altModeReasons({ midiActive: true, tabHidden: true, hiddenTabSetting: "midi" }), [], "con el ajuste 'Midi igualmente' no hay plan B");
});

/* ---------- 21, 16, 10, 12 ---------- */
await t("21 familias: Cubo de moco reactivo; Consumir vida drenar; Encantar salvación con estado (texto); ataque", () => {
  assert.equal(V.classifyTrait({ itemType: "feat", activityType: "damage", activationType: "special", text: "pulls" }).family, "reactive");
  const wisp = V.classifyTrait({ itemType: "feat", activityType: "heal", activationType: "bonus", text: "One creature within 5 feet of the will-o'-wisp that has 0 Hit Points must succeed on a DC 10 Constitution saving throw or die. The will-o'-wisp regains 10 (3d6) Hit Points." });
  assert.equal(wisp.family, "drain-heal"); assert.deepEqual([wisp.params.dc, wisp.params.ability], [10, "con"]);
  assert.equal(V.classifyTrait({ itemType: "feat", activityType: "save", activationType: "bonus", siblingTypes: ["heal"], text: "One creature within 5 feet that has 0 Hit Points must succeed" }).family, "drain-heal", "la salvación del mismo rasgo también");
  const charm = V.classifyTrait({ itemType: "feat", activityType: "utility", activationType: "action", text: "One Humanoid the succubus can see within 30 feet must succeed on a DC 15 Wisdom saving throw or have the Charmed condition for 24 hours." });
  assert.equal(charm.family, "save-condition"); assert.deepEqual(charm.params.conditions, ["charmed"]); assert.equal(charm.params.dc, 15); assert.equal(charm.params.ability, "wis");
  assert.equal(V.classifyTrait({ itemType: "weapon", activityType: "attack", activationType: "action" }).family, "attack");
  assert.equal(V.classifyTrait({ itemType: "feat", activityType: "heal", activationType: "action", text: "The priest regains 2d8 hit points." }).family, "heal", "curación normal (negativo del drenaje)");
  assert.equal(V.classifyTrait({ itemType: "feat", activityType: "save", activationType: "action", text: "Something odd." }).family, "unsupported");
  assert.equal(V.classifyTrait({ identifier: "consume-life", itemType: "feat", activityType: "heal" }).source, "tabla");
});
await t("16 Consumir vida: solo con un PJ a 0 PG a su alcance y si necesita curarse", () => {
  const base = { reachFt: 5, moveFt: 0, healSelfPct: 0.5 };
  assert.equal(V.traitCanUse("drain-heal", { ...base, selfPct: 0.3, targets: [{ id: "x", hp: 42, distFt: 5 }] }).ok, false, "PJ con PG");
  const ok = V.traitCanUse("drain-heal", { ...base, selfPct: 0.3, targets: [{ id: "x", hp: 0, distFt: 5 }] });
  assert.equal(ok.ok, true); assert.equal(ok.target, "x");
  const full = V.traitCanUse("drain-heal", { ...base, selfPct: 1, targets: [{ id: "x", hp: 0, distFt: 5 }] });
  assert.deepEqual([full.ok, full.legal], [false, true], "legal pero no lo necesita (preferencia táctica)");
  assert.equal(V.traitCanUse("drain-heal", { ...base, selfPct: 0.2, targets: [{ id: "x", hp: 0, distFt: 15 }] }).ok, false, "lejos");
  assert.equal(V.traitCanUse("drain-heal", { ...base, selfPct: 0.2, targets: [{ id: "x", hp: 0, distFt: 5, dead: true }] }).ok, false, "muerto");
  assert.equal(V.traitCanUse("reactive").ok, false);
});

/* ---------- 22 ---------- */
await t("22 movimiento incorpóreo por texto o tabla; Amorfo no", () => {
  assert.equal(V.movementTraits([{ name: "Incorporeal Movement", text: "The wisp can move through other creatures and objects as if they were Difficult Terrain." }]).incorporeal, true);
  assert.equal(V.movementTraits([{ name: "x", identifier: "incorporeal-movement" }]).source, "tabla");
  assert.equal(V.movementTraits([{ name: "Amorphous", text: "can move through a space as narrow as 1 inch without expending extra movement" }]).incorporeal, false);
});

/* ---------- 23 ---------- */
await t("23 registro del LLM: sin claves ni tokens; recorte a 32 KB", () => {
  const r = V.llmLogText('{"Authorization":"Bearer sk-abcdefghijklmnop","x":1} key AIzaSyA1234567890123456789012 https://h/x?key=SECRETO&b=1');
  assert.ok(!/sk-abcdef|AIzaSy|SECRETO/.test(r.text), r.text);
  const big = V.llmLogText("a".repeat(40000));
  assert.equal(big.truncated, true); assert.ok(big.text.length < 33000);
  assert.equal(V.safeUrl("https://user:pw@api.x.com/v1/chat?key=1"), "https://api.x.com/v1/chat");
});

/* ---------- 24 ---------- */
await t("24 zonas: dos rectángulos = dos zonas; un muro parte una forma; reparto en todas; 1–2 criaturas a la mayor", () => {
  const rect = (c0, r0, w, h) => { const o = []; for (let c = c0; c < c0 + w; c++) for (let r = r0; r < r0 + h; r++) o.push({ c, r }); return o; };
  const cells = [...rect(0, 0, 4, 4), ...rect(10, 0, 3, 3)];
  const z = V.regionZones(cells);
  assert.deepEqual(z.map((x) => x.length), [16, 9]);
  const wall = V.regionZones(rect(0, 0, 6, 2), (a, b) => (a.c <= 2) !== (b.c <= 2));
  assert.equal(wall.length, 2, "muro en medio");
  const d = V.distributeAcrossZones(z, [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], { rand: () => 0.5 });
  assert.ok(Object.values(d).includes(0) && Object.values(d).includes(1), JSON.stringify(d));
  assert.deepEqual(V.distributeAcrossZones(z, [{ id: "a" }, { id: "b" }]), { a: 0, b: 0 });
  const big = V.distributeAcrossZones([rect(0, 0, 1, 3), rect(5, 5, 3, 3)], [{ id: "g", n: 2 }, { id: "a" }, { id: "b" }], { rand: () => 0.5 });
  assert.equal(big.g, 1, "la criatura 2x2 solo cabe en la zona ancha");
  // Anillo: las casillas del hueco no se pasan (la prueba de punto de Foundry ya las quita): ninguna zona las contiene.
  const ring = rect(0, 0, 5, 5).filter((x) => !(x.c === 2 && x.r === 2));
  assert.ok(!V.regionZones(ring).flat().some((x) => x.c === 2 && x.r === 2));
});

/* ---------- 25 ---------- */
await t("25 librarse: CD de escape del texto; repetir salvación; opciones con Atletismo y Acrobacias", () => {
  assert.equal(V.escapeDcFromText("Hit: 7 damage, and the target has the Grappled condition (escape DC 13)."), 13);
  assert.equal(V.escapeDcFromText("queda agarrado (CD de escape 12)"), 12);
  assert.equal(V.escapeDcFromText("no DC here"), null);
  assert.equal(V.repeatsSaveFromText("The target repeats the save at the end of each of its turns, ending the effect on itself on a success."), true);
  const o = V.escapeOptions([{ status: "grappled", dc: 13 }, { status: "blinded", dc: 12 }], { ath: 5, acr: -1 });
  assert.equal(o.length, 1); assert.deepEqual(o[0].checks.map((c) => c.label), ["Atletismo (+5)", "Acrobacias (-1)"]);
});

/* ---------- 26 ---------- */
await t("26a Desviar ataques: cuándo se ofrece", () => {
  const base = { isAttackRoll: true, hit: true, damageTypes: ["piercing"], reactionFree: true };
  assert.equal(V.deflectOffer(base).offer, true);
  assert.equal(V.deflectOffer({ ...base, isAttackRoll: false }).why, "no es una tirada de ataque");
  assert.equal(V.deflectOffer({ ...base, damageTypes: ["fire"] }).offer, false);
  assert.equal(V.deflectOffer({ ...base, reactionFree: false }).why, "reacción ya gastada");
  assert.equal(V.deflectOffer({ ...base, incapacitated: true }).offer, false);
  assert.equal(V.deflectOffer({ ...base, damageTypes: ["piercing", "poison"] }).offer, true, "con veneno extra también");
  assert.ok(V.isDeflect({ identifier: "deflect-attacks" }));
  assert.equal(V.isDeflect({ text: "In response to taking damage from a creature within 60 feet, you can use your Reaction to deal 2d10 fire damage." }), null, "Reprensión infernal");
});
await t("26b reducción: mayor, igual y menor; nunca cura; primero lo que no resiste; crítico = daño doblado", () => {
  assert.deepEqual(V.applyDeflect([{ type: "piercing", value: 9 }], 12).after, 0);
  assert.deepEqual(V.applyDeflect([{ type: "piercing", value: 12 }], 12).after, 0);
  const r = V.applyDeflect([{ type: "piercing", value: 9 }, { type: "poison", value: 7 }], 10, { resist: ["poison"] });
  assert.deepEqual(r.parts.map((p) => p.value), [0, 6], "se resta antes del perforante (no lo resiste)");
  assert.equal(r.after, 6);
  assert.equal(V.applyDeflect([{ type: "slashing", value: 20 }], 11).after, 9, "crítico: la reducción no se dobla");
});
await t("26c redirigir: solo con daño 0, puntos y criaturas a 5 ft (regla de casa); preselección solo si está en la lista", () => {
  const cands = [{ id: "w", name: "Lobo", distFt: 5 }, { id: "o", name: "Orco", distFt: 15 }, { id: "me", self: true, distFt: 0 }];
  assert.equal(V.redirectOptions({ damageAfter: 2, focusLeft: 3, candidates: cands }).offer, false);
  assert.equal(V.redirectOptions({ damageAfter: 0, focusLeft: 0, candidates: cands }).why, "sin puntos de concentración");
  assert.equal(V.redirectOptions({ damageAfter: 0, focusLeft: 2, candidates: [cands[1]] }).why, "sin criaturas a 5 ft");
  const ok = V.redirectOptions({ damageAfter: 0, focusLeft: 2, candidates: cands, selectedId: "w" });
  assert.deepEqual(ok.list.map((c) => c.id), ["w"]); assert.equal(ok.preselect, "w");
  assert.equal(V.redirectOptions({ damageAfter: 0, focusLeft: 2, candidates: cands, selectedId: "o" }).preselect, null, "marcado fuera de los 5 ft");
  assert.equal(V.redirectType([{ type: "piercing", value: 3 }, { type: "slashing", value: 8 }]), "slashing");
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.2`);
process.exit(fail ? 1 : 0);
