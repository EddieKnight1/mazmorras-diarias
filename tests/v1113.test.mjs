// Reglas puras de la v1.1.13 (node tests/v1113.test.mjs <ruta del módulo>): CD única, recarga, uso de habilidades, fases.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v1113.mjs`);
const { resolveSaveDc } = await import(`${root}/scripts/rules/v1112.mjs`);
const { repeatsSaveFromText } = await import(`${root}/scripts/rules/v112.mjs`);
const { isFollowUpActivity } = await import(`${root}/scripts/rules/v114.mjs`);
const { bestAreaPlacement } = await import(`${root}/scripts/ai/tactics.mjs`);
let n = 0, fail = 0;
const t = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 4).join("\n     ")}`); } };
const basilisk = { system: { attributes: { prof: 2, spellcasting: "str" }, abilities: { str: { mod: 3 }, con: { mod: 2 } } } };

t("CD: valor preparado → datos → texto original → 8 + comp. + car.; nunca el texto traducido", () => {
  const save = { ability: new Set(["con"]), dc: { calculation: "con", formula: "12" } };
  assert.deepEqual(V.saveDcOf({ save: { ...save, dc: { ...save.dc, value: 15 } } }, { actor: basilisk }), { dc: 15, from: "datos" });
  assert.equal(V.saveDcOf({ save }, { actor: basilisk }).dc, 12);
  const tr = { flags: { babele: { originalPayload: { description: "<p>DC 14 Wisdom saving throw</p>" } } }, system: { description: { value: "CD 99 Sabiduría" } } };
  assert.deepEqual(V.saveDcOf({ save: { dc: { calculation: "", formula: "" } } }, { actor: basilisk, item: tr }), { dc: 14, from: "texto original" });
  assert.equal(V.saveDcOf({ save: { dc: {} } }, { actor: basilisk, item: { flags: { babele: {} }, system: { description: { value: "CD 99 Sabiduría" } } } }).dc, 13);
  assert.equal(V.saveDcOf({ type: "attack" }).dc, null);
  assert.equal(V.saveDcOf(null).dc, null);
});
t("CD como dnd5e 6.1.2: con cálculo se ignora la fórmula (Aliento de fuego: «11»); @attributes.spell.dc ± N", () => {
  assert.equal(resolveSaveDc({ dc: { calculation: "con", formula: "11" } }, { mods: { con: 7 }, prof: 6 }).dc, 21);
  assert.equal(resolveSaveDc({ dc: { calculation: "", formula: "@attributes.spell.dc - 5 + 10" } }, { spellDc: 15 }).dc, 20);
  assert.equal(resolveSaveDc({ ability: ["wis"], dc: { calculation: "", formula: "8 + @mod + @prof" } }, { mods: { str: 5, wis: 1 }, prof: 2 }).dc, 11);
  assert.equal(resolveSaveDc({ dc: { calculation: "initial", formula: "" } }, { spellDc: 14, isSpell: true }).dc, 14);
});
t("ningún fichero lee la CD por su cuenta (solo rules/v1113.mjs y la auditoría)", () => {
  const bad = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.m?js$/.test(f.name) && !/v1113\.mjs$|abilities\.mjs$|data.srd-creature-text\.mjs$/.test(p) && /dc\?*\.value/.test(fs.readFileSync(p, "utf8").replace(/\/\/.*|^\s*\*.*/gm, "").replace(/num\(dc\.value\)/g, ""))) bad.push(p); } };
  walk(`${root}/scripts`);
  assert.deepEqual(bad, []);
});
t("recarga en los usos del objeto (compendio 2024) o de la actividad", () => {
  const u = { max: 1, spent: 1, recovery: [{ period: "recharge", formula: "4" }] };
  assert.deepEqual(V.rechargeOf(u, { recovery: [] }), { on: "item", min: 4, spent: 1 });
  assert.equal(V.rechargeOf(null, u).on, "activity");
  assert.equal(V.rechargeOf({ recovery: [{ period: "recharge" }] }).min, 6);
  assert.equal(V.rechargeOf({ recovery: [{ period: "lr" }] }), null);
});
t("worthUsing y areaRule: con un PJ solo se usan; un conjuro con espacio sigue pidiendo 2", () => {
  assert.equal(V.worthUsing({ bonus: true }).use, true);
  assert.equal(V.worthUsing({ limited: true }).use, true);
  assert.equal(V.worthUsing({ statuses: ["paralyzed"], planValue: 30 }).use, true);
  assert.equal(V.worthUsing({ statuses: ["paralyzed"], planValue: 30, sinceTurns: 1 }).use, false);
  assert.equal(V.worthUsing({ value: 5, planValue: 10 }).use, false);
  assert.deepEqual(V.areaRule({ tier: "instinto", hasDamage: false }), { skip: null, minEnemies: 1, avoidAllies: true });
  assert.equal(V.areaRule({ usesSlot: true, isSpell: true }).minEnemies, 2);
  assert.ok(V.areaRule({ tier: "instinto", usesSlot: true, isSpell: true }).skip);
});
t("cono que solo impone estados: se apunta al lado para no petrificar a otro basilisco; sin hueco, no se usa", () => {
  const o = { caster: { x: 0, y: 0 }, enemies: [{ id: "pj", x: 20, y: 0 }], shape: "cone", sizeFt: 30, int: 2, minEnemies: 1, avoidAllies: true };
  const r = bestAreaPlacement({ ...o, allies: [{ id: "b", x: 25, y: 5 }] });
  assert.deepEqual([r.enemies, r.allies], [["pj"], []]);
  assert.equal(bestAreaPlacement({ ...o, allies: [{ id: "b", x: 28, y: 0 }] }), null);
});
t("failurePhases, seguimiento por datos y repetición de la salvación", () => {
  assert.deepEqual(V.failurePhases([["petrified"], ["restrained"]], "First Failure… Second Failure:"), { first: [1], second: [0] });
  assert.equal(V.failurePhases([["prone"], ["restrained"]], "Failure:"), null);
  assert.equal(isFollowUpActivity({ name: "Otra cosa", activationType: "turnEnd", siblings: 2, isFirst: false, type: "save" }), true);
  assert.equal(isFollowUpActivity({ name: "2nd Save", activationType: "action", siblings: 2, isFirst: false, type: "save" }), true);
  assert.equal(repeatsSaveFromText("At the end of each of its turns, the target repeats the save, ending the effect."), true);
  assert.equal(repeatsSaveFromText("repeats the save at the end of its next turn"), false);
});
t("resolveLookups: la descripción que recibe el LLM lleva la CD y el área", () => {
  const acts = [{ id: "x", save: { dc: { value: 12 } }, target: { template: { size: "30", type: "cone" } } }];
  assert.equal(V.resolveLookups("CD [[lookup @save.dc.value activity=x]], [[lookup @target.template.type activity=x]] de [[lookup @target.template.size activity=x]] pies; [[lookup @nada activity=x]]{?}", { activities: acts }), "CD 12, cone de 30 pies; ?");
});
t("recoverMergedPlans: la respuesta del log (4 basiliscos en un objeto con claves repetidas) → 4 planes", () => {
  const one = (id) => `"id":"${id}","rotacion":[{"turno":1,"accion":"g"},{"turno":2,"accion":"b"}]`;
  const raw = `{"criaturas":[{${["A", "C", "E", "B"].map(one).join(",")}}]}`;
  assert.equal(JSON.parse(raw).criaturas[0].id, "B", "JSON.parse pierde las demás");
  assert.deepEqual(V.recoverMergedPlans(raw, 1).map((x) => x.id), ["A", "C", "E", "B"]);
  assert.equal(V.recoverMergedPlans(`{"criaturas":[{${one("A")}},{${one("B")}}]}`, 2), null);
});
console.log(`\n${n - fail}/${n} pruebas de la v1.1.13`);
process.exit(fail ? 1 : 0);
