// Pruebas de la v1.1.12 (node tests/v1112.test.mjs <ruta del módulo>): habilidades de los monstruos por datos (auditoría de
// los 380 monstruos del SRD 5.2), loot por precio, composición de las regiones, CA del grupo y arreglos del log del 16/12.
import assert from "node:assert/strict";
import fs from "node:fs";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v1112.mjs`);
const R = await import(`${root}/scripts/dungeon/rewards.mjs`);
const RULES = (await import(`${root}/scripts/rules/loot-rules.js`)).default;
const { LogStore } = await import(`${root}/scripts/dungeon/logstore.mjs`);
const ACTORS = JSON.parse(fs.readFileSync(`${root}/tests/fixtures/actors24-srd52.json`, "utf8"));
const actor = (name) => ACTORS.find((a) => a.name === name);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };

/* ---------- 11: habilidades por datos ---------- */
await t("11 resolveSaveDc: valor, número, CD de conjuros, 8 + car + comp. y fórmula con @mod/@prof", () => {
  assert.deepEqual(V.resolveSaveDc({ dc: { value: 15 } }).dc, 15);
  assert.equal(V.resolveSaveDc({ dc: { calculation: "", formula: "13" } }).dc, 13);
  assert.equal(V.resolveSaveDc({ dc: { calculation: "spellcasting", formula: "" } }, { spellDc: 16 }).dc, 16);
  assert.equal(V.resolveSaveDc({ dc: { calculation: "spellcasting" } }, { mods: { cha: 5 }, prof: 2, spellAbility: "cha" }).dc, 15);
  assert.equal(V.resolveSaveDc({ dc: { calculation: "cha", formula: "8 + @mod + @prof" } }, { mods: { cha: 5 }, prof: 2 }).dc, 15);
  assert.equal(V.resolveSaveDc({ dc: { calculation: "", formula: "8 + @prof" } }, { prof: 2 }).dc, 10);
  assert.equal(V.resolveSaveDc({ dc: {} }).dc, null);
});
await t("11 targetRequirements: «Grappled by» (Chuul) y «Charmed by» (Súcubo); el efecto no cuenta", () => {
  const chuul = actor("Chuul").items.find((i) => i.name === "Paralyzing Tentacles");
  assert.deepEqual(V.targetRequirements(chuul.system.description.value), ["grappled"]);
  const kiss = actor("Succubus").items.find((i) => i.name === "Draining Kiss");
  assert.deepEqual(V.targetRequirements(kiss.system.description.value), ["charmed"]);
  const touch = actor("Succubus").items.find((i) => i.name === "Fiendish Touch");
  assert.deepEqual(V.targetRequirements(touch.system.description.value), []);
  assert.deepEqual(V.targetRequirements("", "<p>Tirada de salvación de Constitución: CD 13, una criatura agarrada por el chuul.</p>"), ["grappled"]);
  assert.equal(V.meetsRequirements(["grappled"], new Set(["grappled", "prone"])), true);
  assert.equal(V.meetsRequirements(["charmed"], ["grappled"]), false);
});
await t("11 multiattackUseGroups: «uses «A» or «B»» → una alternativa; dos «usa» → dos pasos", () => {
  assert.deepEqual(V.multiattackUseGroups("makes one «t» attack and uses «c» or «k»"), [["c", "k"]]);
  assert.deepEqual(V.multiattackUseGroups("realiza 2 ataques de «p» y usa «x»"), [["x"]]);
  assert.deepEqual(V.multiattackUseGroups("uses «a». It also uses «b»"), [["a"], ["b"]]);
});
await t("11 refMatches: [[/item Paralyzing Tentacles]] con la ficha en español (identificador o nombre original)", () => {
  assert.equal(V.refMatches("Paralyzing Tentacles", { name: "Tentáculos Paralizantes", identifier: "paralyzing-tentacles" }), true);
  assert.equal(V.refMatches("Paralyzing Tentacles", { name: "Tentáculos Paralizantes", originalName: "Paralyzing Tentacles" }), true);
  assert.equal(V.refMatches("Pincer", { name: "Tentáculos Paralizantes", identifier: "paralyzing-tentacles" }), false);
});
await t("11 reactionAcBonus: Parada del compendio 2024 (el bono está en roll.formula, no en el texto)", () => {
  const parry = actor("Erinyes").items.find((i) => i.name === "Parry");
  assert.deepEqual(V.reactionAcBonus({ activity: parry.system.activities[0], text: parry.system.description.value }), { bonus: 4, meleeOnly: true });
  assert.equal(V.reactionAcBonus({ activity: {}, text: "<p>The goblin chooses another creature</p>" }), null);
});
await t("11 auditActor: Súcubo (Encantar → Dominate Person, Beso drenador con CD) y Chuul jugables", () => {
  const s = V.auditActor(actor("Succubus"));
  assert.equal(s.playable, true, s.unsupported.join(" | "));
  const charm = s.abilities.find((x) => x.item === "Charm");
  assert.equal(charm.status, "ok");
  assert.match(charm.why, /Dominate Person/);
  const kiss = s.abilities.find((x) => x.item === "Draining Kiss");
  assert.match(kiss.why, /CD 15/);
  assert.deepEqual(kiss.requires, ["charmed"]);
  const c = V.auditActor(actor("Chuul"));
  assert.equal(c.playable, true, c.unsupported.join(" | "));
  assert.deepEqual(c.abilities.find((x) => x.item === "Paralyzing Tentacles").requires, ["grappled"]);
});
await t("11 auditActor: lo que no se sabe jugar sale con motivo (legendarias, auras, invocación, utilidad con efecto)", () => {
  const d = V.auditActor(actor("Adult Red Dragon"));
  assert.equal(d.playable, false);
  assert.ok(d.unsupported.some((x) => /legendaria/.test(x)));
  const f = V.auditActor(actor("Fire Elemental"));
  assert.ok(f.unsupported.some((x) => /aura/.test(x)));
  const tr = V.auditActor(actor("Troll"));
  assert.ok(tr.unsupported.some((x) => /invocación/.test(x)));
  const p = V.auditActor(actor("Priest"));
  assert.ok(p.unsupported.some((x) => /Bless/.test(x)));
  const e = V.auditActor(actor("Erinyes"));
  assert.ok(!e.unsupported.some((x) => /Parry/.test(x)), "la Parada se juega");
});
await t("11 auditActor: lo que no cuenta en combate no bloquea (Detect Magic, cambiar de forma, pruebas del objetivo, licántropo)", () => {
  const g = V.auditActor(actor("Gnoll Warrior") ?? actor("Gnoll"));
  assert.ok(g, "existe el gnoll");
  for (const name of ["Bearded Devil", "Werewolf", "Green Hag"]) {
    const a = V.auditActor(actor(name));
    assert.ok(!a.unsupported.some((x) => /prueba|Become|Detect/.test(x)), `${name}: ${a.unsupported.join(" | ")}`);
  }
});
await t("11 auditoría del compendio SRD 5.2: 380 criaturas, al menos el 75 % jugables (la 1.1.13 saca las auras); VD 0–5 casi todas", () => {
  const audits = ACTORS.map((a) => V.auditActor(a));
  const s = V.auditSummary(audits);
  assert.equal(s.creatures, 380);
  assert.ok(s.playablePct >= 75, `jugables ${s.playablePct} %`);
  const low = ACTORS.filter((a) => !["conjurations", "companions"].includes(a.folder) && a.system.details.cr <= 5).map((a) => V.auditActor(a));
  assert.ok(low.filter((a) => a.playable).length / low.length >= 0.85, `VD 0–5: ${low.filter((a) => a.playable).length}/${low.length}`);
  assert.equal(s.reasons[0].why, "acción legendaria o de guarida");
});

/* ---------- 12: loot por precio ---------- */
await t("12 lootCategory: la mayor entre rareza y precio (placas 1500 → raro; Handy Haversack 4000 → raro; poción 50 común → poco común)", () => {
  assert.equal(V.lootCategory({ rarity: "", gp: 1500 }), "rare");
  assert.equal(V.lootCategory({ rarity: "", gp: 4000 }), "rare");
  assert.equal(V.lootCategory({ rarity: "common", gp: 50 }), "uncommon");
  assert.equal(V.lootCategory({ rarity: "", gp: 2 }), "trinket");
  assert.equal(V.lootCategory({ rarity: "", gp: 25 }), "common");
  assert.equal(V.lootCategory({ rarity: "", gp: 25.5 }), "uncommon");
  assert.equal(V.lootCategory({ rarity: "veryRare", gp: 100 }), "veryRare");
  assert.equal(V.lootCategory({ rarity: "", gp: 0 }), null);
  assert.equal(V.lootCategory({ rarity: "", gp: 1500 }, { common: 2000, uncommon: 3000 }), "common", "topes editables");
});
await t("12 normalizePriceCaps: números positivos y crecientes; lo que falta, por defecto", () => {
  assert.deepEqual(V.normalizePriceCaps({}), V.PRICE_CAPS_DEFAULT);
  const c = V.normalizePriceCaps({ trinket: 50, common: 20, uncommon: -1 });
  assert.equal(c.common, 50);
  assert.equal(c.uncommon, 500);
});
await t("12 classifyItem (rewards.mjs) con priceCaps de loot-rules: Armadura de placas ya no es Común", () => {
  const cfg = R.mergeConfig({});
  const plate = { type: "equipment", system: { rarity: "", price: { value: 1500, denomination: "gp" } } };
  const rope = { type: "consumable", system: { rarity: "", price: { value: 1, denomination: "gp" } } };
  const spy = { type: "equipment", system: { rarity: "", price: { value: 1000, denomination: "gp" } } };
  const ring = { type: "equipment", system: { rarity: "rare", price: { value: 4000, denomination: "gp" } } };
  assert.equal(R.classifyItem(plate, cfg), "rare");
  assert.equal(R.classifyItem(rope, cfg), "trinket");
  assert.equal(R.classifyItem(spy, cfg), "rare");
  assert.equal(R.classifyItem(ring, cfg), "rare");
  assert.equal(R.classifyItem({ type: "spell", system: {} }, cfg), null);
  const cfg2 = R.mergeConfig({ priceCaps: { common: 100 } });
  assert.equal(R.classifyItem({ type: "loot", system: { price: { value: 80, denomination: "gp" } } }, cfg2), "common");
  assert.notEqual(R.classKey(cfg), R.classKey(cfg2), "otra clave: las tablas se regeneran");
});
await t("12 categoryOdds a nivel 5: Bagatela + Común ≈ 93 % del objeto garantizado", () => {
  const o = V.categoryOdds(R.pctForLevel(5, RULES.anchors));
  const g = Object.fromEntries(o.rows.map((r) => [r.cat, r.guaranteedPct]));
  assert.ok(g.trinket + g.common > 92 && g.trinket + g.common < 93.5, `${g.trinket + g.common}`);
  assert.ok(Math.abs(o.nothing - 19.85) < 0.05, `nada ${o.nothing}`);
});

/* ---------- 13 y 14: composición y CA ---------- */
await t("13 mixRequirement y mixOk: 2 criaturas de 2 tipos; con 4 PJ, 3 criaturas", () => {
  assert.deepEqual(V.mixRequirement({ partySize: 1 }), { minN: 2, minKinds: 2 });
  assert.deepEqual(V.mixRequirement({ partySize: 4 }), { minN: 3, minKinds: 2 });
  assert.equal(V.mixOk([{ kind: "a" }, { kind: "a" }], { minN: 2, minKinds: 2 }), false, "dos súcubos");
  assert.equal(V.mixOk([{ kind: "a" }, { kind: "b" }], { minN: 2, minKinds: 2 }), true, "gladiador y basilisco");
  assert.equal(V.mixOk([{ kind: "a" }], { minN: 1, minKinds: 1 }), true, "ajuste a 1: se permite una sola criatura");
});
await t("14 acBudgetFactor: CA 24 a nivel 5 → +40 % (tope) y prefiere salvaciones; CA normal → sin cambio", () => {
  const a = V.acBudgetFactor({ acs: [24], level: 5 });
  assert.equal(a.refAc, 14);
  assert.equal(a.factor, 1.4);
  assert.equal(a.preferNonAttack, true);
  const b = V.acBudgetFactor({ acs: [15], level: 5 });
  assert.equal(b.factor, 1.05);
  assert.equal(b.preferNonAttack, false);
  assert.equal(V.acBudgetFactor({ acs: [12], level: 5 }).factor, 1, "nunca baja");
});

/* ---------- arreglos ---------- */
await t("2 freeCastBlocked2: Shield of Faith de Darian (uso gastado, sin espacios) → bloqueado aunque la actividad «gaste espacio»", () => {
  assert.equal(V.freeCastBlocked2({ level: 1, usesMax: 1, usesLeft: 0, consumesSlot: true, slotAvailable: false }).blocked, true);
  assert.equal(V.freeCastBlocked2({ level: 1, usesMax: 1, usesLeft: 0, consumesSlot: true, slotAvailable: true }).blocked, false);
  assert.equal(V.freeCastBlocked2({ level: 1, usesMax: 1, usesLeft: 1 }).blocked, false);
  assert.equal(V.freeCastBlocked2({ level: 2, consumesSlot: true, slotAvailable: false }).blocked, true, "sin usos propios ni espacios");
  assert.equal(V.freeCastBlocked2({ level: 0 }).blocked, false);
  assert.equal(V.freeCastBlocked2({ level: 1, usesMax: 1, usesLeft: 0, atWill: true }).blocked, false);
});
await t("8 shouldAutoRollInitiative: solo sin iniciativa", () => {
  assert.equal(V.shouldAutoRollInitiative(null), true);
  assert.equal(V.shouldAutoRollInitiative(undefined), true);
  assert.equal(V.shouldAutoRollInitiative(3), false);
  assert.equal(V.shouldAutoRollInitiative(0), false);
});
await t("7 visibilityVerdict: alpha < 1 y oculto se revierten; Invisible sin origen se revierte; con origen, no", () => {
  assert.equal(V.visibilityVerdict({ field: "alpha", value: 0.3 }).revert, true);
  assert.equal(V.visibilityVerdict({ field: "alpha", value: 1 }).revert, false);
  assert.equal(V.visibilityVerdict({ field: "hidden", value: true }).revert, true);
  assert.equal(V.visibilityVerdict({ field: "invisible", value: true }).revert, true);
  assert.equal(V.visibilityVerdict({ field: "invisible", value: true, hasOrigin: true }).revert, false);
  assert.equal(V.visibilityVerdict({ field: "alpha", value: 0, byModule: true }).revert, false);
});
await t("9 lostSession y LogStore: «HTTP 403 User []» → log-session-lost una vez", async () => {
  assert.equal(V.lostSession({ status: 403, message: "User [] does not have permission to upload files." }), true);
  assert.equal(V.lostSession({ status: 403, message: "User [GM-Auto] does not have permission" }), false);
  const settings = { events: [], logConfig: { level: "debug", storage: "files" } };
  globalThis.File = class { constructor(parts, name) { this.text = parts.join(""); this.name = name; } };
  const FP = { createDirectory: async () => {}, upload: async () => false, browse: async () => ({ files: [] }) };
  const store = new LogStore({ MOD: "mazmorras-diarias", isExecutor: () => true, get: (k) => settings[k], set: async (k, v) => { settings[k] = v; }, worldId: () => "w",
    filePicker: () => FP, allowedExtensions: () => null, rawUpload: async () => ({ ok: false, status: 403, message: "User [] does not have permission to upload files." }), notifyGM: () => {} });
  store.add({ t: Date.now(), type: "x" });
  await store.flush();
  store.retryAt = 0;
  await store.flush();
  assert.equal(store.recent.filter((e) => e.type === "log-session-lost").length, 1);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.12`);
if (fail) process.exit(1);
