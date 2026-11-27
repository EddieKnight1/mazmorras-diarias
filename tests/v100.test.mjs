// Pruebas de la v1.0.0 (node tests/v100.test.mjs <ruta del módulo>): reglas puras nuevas y registro diario.
import assert from "node:assert/strict";
const root = process.argv[2];
const P = await import(`${root}/scripts/combat/pure.mjs`);
const S = await import(`${root}/scripts/dungeon/state.mjs`);
let n = 0, fail = 0;
const t = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.message}`); } };

// setFlag de Foundry fusiona: se simula así (lo guardado + lo nuevo).
const save = (saved, next) => ({ ...(saved ?? {}), ...next });
const DAGGER = { activation: "action", isWeaponAttack: true, isLight: true };

t("V1 Mella en dos turnos seguidos (registro guardado fusionando, como setFlag)", () => {
  let flag = null;
  for (const turn of ["k1", "k2", "k3"]) {
    let e = P.currentEconomy(flag, { turnKey: turn, isTurn: true });
    let c = P.economyCheck(e, DAGGER, { isTurn: true, attacksPerAction: 1, nick: true });
    assert.ok(c.ok, `${turn}: 1.er ataque`);
    flag = save(flag, c.next);
    e = P.currentEconomy(flag, { turnKey: turn, isTurn: true });
    c = P.economyCheck(e, DAGGER, { isTurn: true, attacksPerAction: 1, nick: true });
    assert.ok(c.ok, `${turn}: 2.º ataque (Mella)`);
    assert.equal(c.next.bonus, 0, `${turn}: Mella no gasta la adicional`);
    flag = save(flag, c.next);
    e = P.currentEconomy(flag, { turnKey: turn, isTurn: true });
    c = P.economyCheck(e, DAGGER, { isTurn: true, attacksPerAction: 1, nick: true });
    assert.equal(c.ok, false, `${turn}: 3.er ataque no`);
    assert.match(c.why, /2 ataque\(s\) de este turno \(1 de la acción de Atacar \+ 1 de arma ligera\)/);
  }
});

t("V2 registro nuevo con todas las claves (nada se queda pegado del turno anterior)", () => {
  const old = { turnKey: "k1", lightExtraUsed: true, cleaveTurn: "k1", moveFt: 30, dash: 1, stood: true, attacks: 2, actions: 1, attackAction: true };
  const e = P.currentEconomy(old, { turnKey: "k2", isTurn: true });
  const merged = save(old, e);
  for (const k of ["lightExtraUsed", "stood"]) assert.equal(merged[k], false, k);
  for (const k of ["moveFt", "dash", "attacks", "actions"]) assert.equal(merged[k], 0, k);
  assert.equal(merged.cleaveTurn, null);
});

t("V3 texto con Mella: ataques 2/2", () => {
  const txt = P.economyText({ ...P.freshEconomy("k"), actions: 1, attackAction: true, attacks: 2, lightExtraUsed: true }, { attacksPerAction: 1 });
  assert.match(txt, /ataques 2\/2 \(con el de arma ligera\)/);
});

const DAGGER_MODES = ["oneHanded", "offhand", "thrown", "thrown-offhand"];
t("V4 modo de ataque: daga a 5 ft → cuerpo a cuerpo; a 15 ft → lanzada; a 40 ft → larga; a 70 ft → bloqueo", () => {
  const base = { modes: DAGGER_MODES, current: "oneHanded", reachFt: 5, rangeFt: 20, longFt: 60 };
  assert.equal(P.attackModeDecision({ ...base, distFt: 5 }).mode, "oneHanded");
  const th = P.attackModeDecision({ ...base, distFt: 15 });
  assert.equal(th.mode, "thrown"); assert.equal(th.thrown, true); assert.equal(th.long, false);
  const lg = P.attackModeDecision({ ...base, distFt: 40 });
  assert.equal(lg.mode, "thrown"); assert.equal(lg.long, true);
  assert.equal(P.attackModeDecision({ ...base, distFt: 70 }).block, true);
});

t("V5 modo de ataque: último modo «lanzada» con el objetivo al lado → vuelve a cuerpo a cuerpo", () => {
  assert.equal(P.attackModeDecision({ modes: DAGGER_MODES, current: "thrown", distFt: 5, rangeFt: 20, longFt: 60 }).mode, "oneHanded");
});

t("V6 modo de ataque: ataque extra de arma ligera → mano torpe (y lanzada → thrown-offhand)", () => {
  assert.equal(P.attackModeDecision({ modes: DAGGER_MODES, current: "oneHanded", distFt: 5, lightExtra: true }).mode, "offhand");
  assert.equal(P.attackModeDecision({ modes: DAGGER_MODES, current: "oneHanded", distFt: 15, rangeFt: 20, longFt: 60, lightExtra: true }).mode, "thrown-offhand");
});

t("V7 modo de ataque: versátil a dos manos se respeta; arco sin modos → lo que traiga", () => {
  assert.equal(P.attackModeDecision({ modes: ["oneHanded", "twoHanded"], current: "twoHanded", distFt: 5 }).mode, "twoHanded");
  assert.equal(P.attackModeDecision({ modes: ["ranged"], current: "ranged", distFt: 60 }).mode, "ranged");
  assert.equal(P.attackModeDecision({ modes: DAGGER_MODES, current: "oneHanded", distFt: null }).mode, "oneHanded");
});

t("V8 distancia entre fichas: adyacentes 5 ft, a 2 casillas 15 ft, grandes borde a borde", () => {
  assert.equal(P.tokenGapFt({ x: 0, y: 0, w: 100, h: 100 }, { x: 100, y: 100, w: 100, h: 100 }, 100, 5), 5);
  assert.equal(P.tokenGapFt({ x: 0, y: 0, w: 100, h: 100 }, { x: 300, y: 0, w: 100, h: 100 }, 100, 5), 15);
  assert.equal(P.tokenGapFt({ x: 0, y: 0, w: 200, h: 200 }, { x: 200, y: 0, w: 100, h: 100 }, 100, 5), 5);
});

t("V9 desempate: dos cultistas con 8 → 8 y 7,99; el PJ con 8 y otro actor no cambian", () => {
  const list = [
    { id: "a", name: "Cultista A", actorId: "cult", disposition: -1, initiative: 8, dex: 1 },
    { id: "c", name: "Cultista C", actorId: "cult", disposition: -1, initiative: 8, dex: 1 },
    { id: "p", name: "PJ", actorId: "pj", disposition: 1, initiative: 8, hasPlayerOwner: true },
    { id: "z", name: "Zombi", actorId: "zom", disposition: -1, initiative: 8 }
  ];
  const plan = P.untiePlan(list, () => 0.5);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].initiative, 7.99);
});

t("V10 desempate: tres iguales → 8, 7,99, 7,98; primero el de más Destreza; sin choque con 7,99 ya usado", () => {
  const list = [
    { id: "a", actorId: "g", disposition: -1, initiative: 8, dex: 0 },
    { id: "b", actorId: "g", disposition: -1, initiative: 8, dex: 3 },
    { id: "c", actorId: "g", disposition: -1, initiative: 8, dex: 1 },
    { id: "d", actorId: "g", disposition: -1, initiative: 7.99, dex: 0 }
  ];
  const plan = P.untiePlan(list, () => 0.5);
  const byId = Object.fromEntries(plan.map((p) => [p._id, p.initiative]));
  assert.equal(byId.b, undefined, "el de más Destreza se queda con 8");
  assert.deepEqual([byId.c, byId.a], [7.98, 7.97]);
  assert.equal(P.untiePlan([{ id: "x", actorId: "g", disposition: -1, initiative: null }, { id: "y", actorId: "g", disposition: -1, initiative: null }]).length, 0);
});

// Registro diario
const resetCfg = () => Object.assign(S.dailyCfg, { perDay: 1, by: "user", tz: "UTC" });
t("V11 día en la zona horaria: 23:30 UTC del 27/11 es el 28/11 en Madrid", () => {
  resetCfg();
  const at = Date.UTC(2026, 10, 27, 23, 30);
  assert.equal(S.todayUtc(at), "2026-11-27");
  S.dailyCfg.tz = "Europe/Madrid";
  assert.equal(S.todayUtc(at), "2026-11-28");
  resetCfg();
});

t("V12 partidas por día: 2 por jugador; la 3.ª no; devolver una", () => {
  resetCfg(); S.dailyCfg.perDay = 2;
  const s = S.emptyState(), day = "2026-11-27";
  assert.equal(S.playedToday(s, "u1", day), false);
  S.spendDaily(s, "u1", day);
  assert.equal(S.playedToday(s, "u1", day), false);
  S.spendDaily(s, "u1", day);
  assert.equal(S.playedToday(s, "u1", day), true);
  assert.equal(S.refundDaily(s, "u1", day), true);
  assert.equal(S.playsToday(s, "u1", day), 1);
  S.dailyCfg.perDay = 0;
  S.spendDaily(s, "u1", day); S.spendDaily(s, "u1", day);
  assert.equal(S.playedToday(s, "u1", day), false, "0 = sin límite");
  resetCfg();
});

t("V13 límite por personaje: otro PJ del mismo jugador puede jugar", () => {
  resetCfg(); S.dailyCfg.by = "actor";
  const s = S.emptyState(), day = "2026-11-27";
  S.spendDaily(s, S.dailyKey("u1", "pj1"), day);
  assert.equal(S.playedToday(s, "u1", day, "pj1"), true);
  assert.equal(S.playedToday(s, "u1", day, "pj2"), false);
  resetCfg();
  assert.equal(S.playedToday(s, "u1", day, "pj1"), false, "por jugador, la entrada del personaje no cuenta");
});

t("V14 registro de la 0.x (solo la fecha) cuenta como 1; la purga borra los de otro día", () => {
  resetCfg();
  const s = S.normalize({ daily: { u1: "2026-11-27", u2: "2026-11-26", u3: { day: "2026-11-27", n: 2 } } });
  assert.equal(S.playsToday(s, "u1", "2026-11-27"), 1);
  assert.equal(S.purgeDaily(s, "2026-11-27"), 1);
  assert.deepEqual(Object.keys(s.daily).sort(), ["u1", "u3"]);
});

t("V15 derrota: a 0 PG cuenta como caído; con salvaciones solo muerto o estable", () => {
  const actor = (hp, death = {}, statuses = [], stable = false) => ({ system: { attributes: { hp: { value: hp }, death } }, statuses: new Set(statuses), getFlag: () => stable });
  assert.equal(S.pcIsOut(actor(0), "zero"), true);
  assert.equal(S.pcIsOut(actor(3), "zero"), false);
  assert.equal(S.pcIsOut(actor(0, { success: 1, failure: 1 }), "deathSaves", "m"), false);
  assert.equal(S.pcIsOut(actor(0, { failure: 3 }), "deathSaves", "m"), true);
  assert.equal(S.pcIsOut(actor(0, { success: 3 }), "deathSaves", "m"), true);
  assert.equal(S.pcIsOut(actor(0, {}, [], true), "deathSaves", "m"), true);
  assert.equal(S.pcIsOut(actor(5, {}, ["dead"]), "deathSaves", "m"), true);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.0.0`);
if (fail) process.exit(1);
