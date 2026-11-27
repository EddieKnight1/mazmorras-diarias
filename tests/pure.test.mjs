// Pruebas de las reglas puras de la v0.7.0 (node tests/pure.test.mjs <ruta del módulo>).
import assert from "node:assert/strict";
const root = process.argv[2];
const P = await import(`${root}/scripts/combat/pure.mjs`);
let n = 0, fail = 0;
const t = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.message}`); } };

// Economía
const W = { activation: "action", isWeaponAttack: true };
const SP = { activation: "action", isWeaponAttack: false };
t("E1 ataque con arma sin Ataque adicional: 1 y luego no", () => {
  let e = P.currentEconomy(null, { turnKey: "k", isTurn: true });
  let r = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 1 }); assert.ok(r.ok); e = r.next;
  r = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 1 }); assert.equal(r.ok, false); assert.equal(r.code, "attacks-used");
});
t("E2 Ataque adicional: 2 ataques, el 3.º no", () => {
  let e = P.freshEconomy("k");
  for (let i = 0; i < 2; i++) { const r = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }); assert.ok(r.ok, `ataque ${i + 1}`); e = r.next; }
  assert.equal(P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }).ok, false);
});
t("E3 conjuro tras atacar: no (acción usada)", () => {
  let e = P.economyCheck(P.freshEconomy("k"), W, { isTurn: true }).next;
  const r = P.economyCheck(e, SP, { isTurn: true }); assert.equal(r.ok, false); assert.equal(r.code, "action-used");
});
t("E4 Oleada de acción: otra acción de Atacar", () => {
  let e = P.freshEconomy("k");
  e = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }).next;
  e = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }).next;
  e = P.economyCheck(e, { activation: "special", identifier: "action-surge" }, { isTurn: true }).next;
  assert.equal(e.extraActions, 1);
  let r = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }); assert.ok(r.ok); e = r.next;
  r = P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }); assert.ok(r.ok); e = r.next;
  assert.equal(P.economyCheck(e, W, { isTurn: true, attacksPerAction: 2 }).ok, false);
});
t("E5 acción adicional: 1 por turno", () => {
  let e = P.economyCheck(P.freshEconomy("k"), { activation: "bonus" }, { isTurn: true }).next;
  assert.equal(P.economyCheck(e, { activation: "bonus" }, { isTurn: true }).ok, false);
});
t("E6 fuera de turno: solo reacción, una", () => {
  const e0 = P.currentEconomy(null, { turnKey: "k1", isTurn: false });
  assert.equal(P.economyCheck(e0, W, { isTurn: false }).code, "not-turn");
  const r = P.economyCheck(e0, { activation: "reaction" }, { isTurn: false }); assert.ok(r.ok);
  assert.equal(P.economyCheck(r.next, { activation: "reaction" }, { isTurn: false }).code, "reaction-used");
});
t("E7 la reacción vuelve al empezar su turno", () => {
  const saved = { ...P.freshEconomy("k1"), reaction: 1, actions: 1 };
  const e = P.currentEconomy(saved, { turnKey: "k2", isTurn: true });
  assert.equal(e.reaction, 0); assert.equal(e.actions, 0);
  const off = P.currentEconomy(saved, { turnKey: "k2", isTurn: false });
  assert.equal(off.reaction, 1);
});
t("E8 arma ligera extra: gasta la adicional; con Mella, gratis", () => {
  const L = { activation: "action", isWeaponAttack: true, isLight: true };
  let e = P.economyCheck(P.freshEconomy("k"), L, { isTurn: true }).next;
  let r = P.economyCheck(e, L, { isTurn: true }); assert.ok(r.ok); assert.equal(r.next.bonus, 1);
  r = P.economyCheck(e, L, { isTurn: true, nick: true }); assert.ok(r.ok); assert.equal(r.next.bonus, 0);
  assert.equal(P.economyCheck(r.next, L, { isTurn: true, nick: true }).ok, false, "el ataque extra de Ligera es uno por turno");
});
t("E9 Hender: ataque extra", () => {
  let e = P.economyCheck(P.freshEconomy("k"), W, { isTurn: true }).next;
  e = { ...e, extraAttacks: 1 };
  assert.ok(P.economyCheck(e, W, { isTurn: true }).ok);
});
t("E10 acciones gratis siempre", () => { assert.ok(P.economyCheck(P.freshEconomy("k"), { activation: "special" }, { isTurn: false }).ok); });
t("E11 ataques por acción por rasgos", () => {
  assert.equal(P.attacksPerAction(["extra-attack"]), 2);
  assert.equal(P.attacksPerAction(["three-extra-attacks", "extra-attack"]), 4);
  assert.equal(P.attacksPerAction([]), 1);
});

// Daño extra
t("B1 daño extra tras impacto crítico: aplicar con crítico", () => {
  const d = P.bonusDamageDecision({ hit: true, crit: true, at: 1000 }, { now: 2000, activityType: "utility" });
  assert.equal(d.action, "apply"); assert.equal(d.crit, true);
});
t("B2 daño extra tras fallo: ignorar", () => assert.equal(P.bonusDamageDecision({ hit: false, at: 1000 }, { now: 2000 }).action, "ignore"));
t("B3 ya usado: ignorar", () => assert.equal(P.bonusDamageDecision({ hit: true, at: 1000 }, { now: 2000, used: true }).action, "ignore"));
t("B4 sin ataque, actividad de daño: directo", () => assert.equal(P.bonusDamageDecision(null, { activityType: "damage" }).action, "direct"));
t("B5 sin ataque, utilidad: ignorar", () => assert.equal(P.bonusDamageDecision(null, { activityType: "utility" }).action, "ignore"));
t("B6 ataque viejo: como sin ataque", () => assert.equal(P.bonusDamageDecision({ hit: true, at: 0 }, { now: 120000, activityType: "damage" }).action, "direct"));
t("B7 dados del crítico", () => assert.equal(P.critExtraFormula([{ number: 1, faces: 6 }, { number: 2, faces: 8 }]), "1d6 + 2d8"));

// Daño directo
t("D1 fórmulas válidas", () => { for (const f of ["2d8", "1d6+3", "1d10 + 1d6", "4"]) assert.ok(P.validDirectFormula(f), f); });
t("D2 fórmulas no válidas", () => { for (const f of ["", "d8", "100d6", "1d7", "2d8*2", "1d6;game.x", "1d6+1d6+1d6+1d6+1d6"]) assert.equal(P.validDirectFormula(f), null, f); });

// Maestrías
t("M1 Derribar al impactar", () => assert.equal(P.masteryAction({ mastery: "topple", hit: true }).do, "topple"));
t("M2 Rozar al fallar con mod > 0", () => { assert.equal(P.masteryAction({ mastery: "graze", hit: false, abilityMod: 3 }).do, "graze"); assert.equal(P.masteryAction({ mastery: "graze", hit: false, abilityMod: 0 }).do, null); });
t("M3 Empujar no a Enorme", () => { assert.equal(P.masteryAction({ mastery: "push", hit: true, targetSize: "huge" }).do, null); assert.equal(P.masteryAction({ mastery: "push", hit: true, targetSize: "lg" }).do, "push"); });
t("M4 sin impacto, nada (salvo Rozar)", () => assert.equal(P.masteryAction({ mastery: "vex", hit: false }).do, null));
t("M5 CD de Derribar", () => assert.equal(P.toppleDc(3, 2), 13));
t("M6 empujón hacia la derecha", () => assert.deepEqual(P.pushSteps({ x: 0, y: 0 }, { x: 100, y: 0 }), [{ dc: 1, dr: 0 }, { dc: 2, dr: 0 }]));
t("M7 empujón en diagonal", () => assert.deepEqual(P.pushSteps({ x: 0, y: 0 }, { x: 100, y: 100 }), [{ dc: 1, dr: 1 }, { dc: 2, dr: 2 }]));

// Luces
t("L1 luz activa por oscuridad", () => { assert.ok(P.lightActive({ darkness: { min: 0, max: 1 } }, 0.5)); assert.equal(P.lightActive({ darkness: { min: 0.6, max: 1 } }, 0.2), false); });
t("L2 cono", () => {
  // rotación 0 = hacia abajo (+y)
  assert.ok(P.inLightCone({ x: 0, y: 0 }, { x: 0, y: 100 }, 60, 0));
  assert.equal(P.inLightCone({ x: 0, y: 0 }, { x: 0, y: -100 }, 60, 0), false);
  assert.ok(P.inLightCone({ x: 0, y: 0 }, { x: 0, y: -100 }, 360, 0));
});

// Puertas
t("P1 quién abre puertas", () => {
  assert.ok(P.opensDoors({ int: 10, type: "humanoid" }));
  assert.equal(P.opensDoors({ int: 3, type: "beast" }), false);
  assert.equal(P.opensDoors({ int: 6, type: "beast" }), false);
  assert.ok(P.opensDoors({ int: 3, type: "beast" }, "all"));
  assert.equal(P.opensDoors({ int: 18, type: "humanoid" }, "none"), false);
});

// Midi
t("Q1 informe de Midi con configuración conocida", () => {
  const rows = P.midiSettingsRows({ autoCheckHit: "all", autoRollDamage: "onHit", autoApplyDamage: "yes", doReactions: "all", gmDoReactions: "all", reactionTimeout: 30, optionalRules: { invisAdvantage: "RAW" } });
  const by = Object.fromEntries(rows.map((r) => [r.ajuste.split(" (")[0], r.estado]));
  assert.equal(by["Comprobar si el ataque impacta"], "ok");
  assert.equal(by["Reacciones de los NPC/GM"], "revisar");
  assert.equal(by["Atacantes no vistos/invisibles"], "revisar");
  assert.equal(by["Comprobar salvaciones"], "desconocido");
});

console.log(`\n${n - fail}/${n} pruebas puras`);
process.exit(fail ? 1 : 0);
