// Pruebas de la v1.0.2 (node tests/v102.test.mjs <ruta del módulo>): reglas puras nuevas.
import assert from "node:assert/strict";
const root = process.argv[2];
const P = await import(`${root}/scripts/combat/pure.mjs`);
const MQ = await import(`${root}/scripts/combat/midi.mjs`);
let n = 0, fail = 0;
const t = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.message}`); } };

const DAGA = ["oneHanded", "offhand", "thrown", "thrown-offhand"];
const LANZA = ["oneHanded", "twoHanded", "thrown"];

t("M1 modo de la IA: Daga pegada al objetivo → una mano (sin diálogo de Midi)", () => {
  assert.equal(P.npcAttackModeDecision({ modes: DAGA, distFt: 5 }).mode, "oneHanded");
});
t("M2 modo de la IA: Daga a 15 ft (alcance 20/60) → lanzada; a 40 ft → lanzada a larga distancia", () => {
  assert.equal(P.npcAttackModeDecision({ modes: DAGA, distFt: 15, rangeFt: 20, longFt: 60 }).mode, "thrown");
  const d = P.npcAttackModeDecision({ modes: DAGA, distFt: 40, rangeFt: 20, longFt: 60 });
  assert.equal(d.mode, "thrown");
  assert.equal(d.long, true);
});
t("M3 modo de la IA: Lanza (versátil) cuerpo a cuerpo → dos manos sin escudo, una mano con escudo", () => {
  assert.equal(P.npcAttackModeDecision({ modes: LANZA, distFt: 5 }).mode, "twoHanded");
  assert.equal(P.npcAttackModeDecision({ modes: LANZA, distFt: 5, shield: true }).mode, "oneHanded");
});
t("M4 modo de la IA: fuera del alcance de lanzamiento sigue siendo lanzada (nunca null); arco → ranged; sin modos → null", () => {
  assert.equal(P.npcAttackModeDecision({ modes: DAGA, distFt: 90, rangeFt: 20, longFt: 60 }).mode, "thrown");
  assert.equal(P.npcAttackModeDecision({ modes: ["ranged"], distFt: 60 }).mode, "ranged");
  assert.equal(P.npcAttackModeDecision({ modes: [] }), null);
});

t("D1 diálogo de tirada: se pulsa la ventaja que decidió la IA; si no, el botón propuesto", () => {
  const b = [{ action: "advantage" }, { action: "normal" }, { action: "disadvantage", default: true }];
  assert.equal(MQ.rollDialogButton(b, "ventaja").action, "advantage");
  assert.equal(MQ.rollDialogButton(b, "normal").action, "disadvantage", "respeta la desventaja que propone dnd5e/Midi");
  assert.equal(MQ.rollDialogButton([{ action: "normal" }, { action: "advantage" }], "normal").action, "normal");
  assert.equal(MQ.rollDialogButton([], "normal"), null);
});

t("S1 velocidad explicada: sobrecargado (30 → 20), por encima de la capacidad (5 ft), armadura sin Fuerza", () => {
  assert.match(P.speedExplain({ base: 30, now: 20, encumbered: true }), /20 ft \(ficha: 30 ft; −10 por ir sobrecargado\)/);
  assert.match(P.speedExplain({ base: 30, now: 5, exceeding: true }), /máximo 5 ft/);
  assert.match(P.speedExplain({ base: 30, now: 20, armor: "Cota de mallas", armorStr: 13, str: 10 }), /Cota de mallas \(Fuerza 10, pide 13\)/);
});
t("S2 velocidad explicada: sin reducción, nada; reducción sin motivo conocido, se dice igualmente", () => {
  assert.equal(P.speedExplain({ base: 30, now: 30 }), null);
  assert.match(P.speedExplain({ base: 30, now: 25 }), /25 ft \(ficha: 30 ft\)/);
});
t("S3 ayuda del bloqueo: correr y teletransporte; sin repetir correr si ya corre", () => {
  assert.match(P.moveHelpText({ teleportLabel: "Parpadeo" }), /Mazmorra: correr.*«Parpadeo»/);
  assert.doesNotMatch(P.moveHelpText({ dashed: true }), /correr/);
});

t("T1 correr: dash, correr, carrera, esprintar, sprint", () => {
  for (const name of ["Dash", "Correr", "Carrera", "Esprintar", "Sprint"]) assert.ok(P.isDashUse({ name }), name);
  assert.equal(P.isDashUse({ name: "Ataque" }), false);
});
t("T2 teletransporte: Paso brumoso (30 ft aunque no tenga alcance), actividad teleport con su alcance, otros no", () => {
  assert.equal(P.teleportRangeFt({ itemName: "Paso brumoso", units: "self" }), 30);
  assert.equal(P.teleportRangeFt({ name: "Misty Step" }), 30);
  assert.equal(P.teleportRangeFt({ type: "teleport", rangeFt: 500 }), 500);
  assert.equal(P.teleportRangeFt({ itemName: "Puerta dimensional", rangeFt: 500, units: "ft" }), 500);
  assert.equal(P.teleportRangeFt({ itemName: "Bola de fuego", rangeFt: 150 }), 0);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.0.2`);
process.exit(fail ? 1 : 0);
