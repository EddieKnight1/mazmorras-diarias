// Pruebas de la v1.1.11 (node tests/v1111.test.mjs <ruta del módulo>): reglas puras nuevas (backlog 1.1.11) y el registro.
import assert from "node:assert/strict";
const root = process.argv[2];
const V = await import(`${root}/scripts/rules/v1111.mjs`);
const { LogStore } = await import(`${root}/scripts/dungeon/logstore.mjs`);
let n = 0, fail = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.stack?.split("\n").slice(0, 3).join("\n     ")}`); } };
const ev = (t, type, extra = {}) => ({ t, iso: new Date(t).toISOString(), type, ...extra });

/* ---------- 3: registro ---------- */
await t("3 mergeLogEvents: archivos + ajuste + memoria, sin duplicados y en orden", () => {
  const a = ev(1000, "x", { v: 1 }), b = ev(2000, "y"), c = ev(1500, "z");
  const m = V.mergeLogEvents([b, a], [a, c], [c, ev(3000, "w")]);
  assert.deepEqual(m.events.map((e) => e.t), [1000, 1500, 2000, 3000]);
  assert.deepEqual(m.counts, [2, 1, 1]);
  assert.equal(m.duplicates, 2);
});
await t("3 mergeLogEvents: el mismo instante y tipo con distinto contenido no es duplicado; `_f` no cuenta", () => {
  const m = V.mergeLogEvents([ev(1, "a", { pc: "X" }), ev(1, "a", { pc: "Y" })], [{ ...ev(1, "a", { pc: "X" }), _f: "archivo" }]);
  assert.equal(m.events.length, 2);
  assert.equal(m.duplicates, 1);
});
await t("3 logGaps: hueco de más de 20 min; con arranque en medio, `restart`", () => {
  const H = 60000;
  const g = V.logGaps([ev(0, "diag-health"), ev(15 * H, "diag-health"), ev(60 * H, "diag-health"), ev(70 * H, "executor-start"), ev(90 * H, "diag-health"), ev(105 * H, "diag-health")]);
  assert.equal(g.length, 2);
  assert.equal(g[0].minutes, 45);
  assert.equal(g[0].restart, false);
  assert.equal(g[1].restart, true);
});
await t("3 logDaysBetween: días UTC que cubre el intervalo", () => {
  const d = V.logDaysBetween({ fromMs: Date.UTC(2026, 11, 11, 23, 0), toMs: Date.UTC(2026, 11, 13, 1, 0) });
  assert.deepEqual(d, ["2026-12-11", "2026-12-12", "2026-12-13"]);
});
await t("3 uploadFailure: estado HTTP y mensaje; sin datos, «subida rechazada»", () => {
  assert.match(V.uploadFailure({ result: false }).why, /subida rechazada/);
  const f = V.uploadFailure({ result: false, http: { status: 403, message: "sin permiso" }, bytes: 10, path: "a/b.json" });
  assert.match(f.why, /HTTP 403: sin permiso/);
  assert.equal(f.status, 403);
  assert.match(V.uploadFailure({ error: new Error("red"), online: false }).why, /red · navegador sin conexión/);
});
await t("3 fitsKeepalive: hasta ~60 KB", () => {
  assert.equal(V.fitsKeepalive(1000), true);
  assert.equal(V.fitsKeepalive(70000), false);
  assert.equal(V.fitsKeepalive(0), false);
});

function fakeStore({ files = {}, setting = [], storage = "files", uploadOk = true, raw = null } = {}) {
  const settings = { events: [...setting], logConfig: { level: "debug", storage } };
  const uploads = [];
  globalThis.File = class { constructor(parts, name) { this.text = parts.join(""); this.name = name; } };
  globalThis.fetch = async (url) => ({ text: async () => files[url] ?? "[]" });
  const FP = {
    createDirectory: async () => {},
    upload: async (src, dir, file) => { uploads.push({ dir, name: file.name }); return uploadOk ? { status: "success" } : false; },
    browse: async (src, dir) => ({ files: Object.keys(files).filter((f) => f.startsWith(`${dir}/`)) })
  };
  const store = new LogStore({ MOD: "mazmorras-diarias", isExecutor: () => true, get: (k) => settings[k], set: async (k, v) => { settings[k] = v; }, worldId: () => "w",
    filePicker: () => FP, allowedExtensions: () => null, rawUpload: raw });
  return { store, settings, uploads };
}

await t("3 LogStore.collectAll: lee los archivos Y el ajuste del mundo (log del 13/12: solo traía el ajuste)", async () => {
  const day = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  const files = { [`worlds/w/mazmorras-diarias-logs/${day}/000001-0000.json`]: JSON.stringify([ev(now - 5000, "dg-start", { run: "a" }), ev(now - 4000, "diag-health")]) };
  const { store } = fakeStore({ files, setting: [ev(now - 4000, "diag-health"), ev(now - 3000, "log-fallback")] });
  store.mode = "setting"; // el modo de este momento ya no decide qué se lee
  store.add(ev(now - 1000, "combat-end"));
  store.pending = [];
  const r = await store.collectAll({ days: 1 });
  assert.deepEqual(r.events.map((e) => e.type), ["dg-start", "diag-health", "log-fallback", "combat-end"]);
  assert.equal(r.sources.files, 2);
  assert.equal(r.sources.setting, 1);
  assert.equal(r.sources.duplicates, 1);
});
await t("3 LogStore: si FilePicker rechaza y la subida directa funciona, el lote queda guardado", async () => {
  const { store } = fakeStore({ uploadOk: false, raw: async () => ({ ok: true, status: 200, message: null }) });
  store.add(ev(Date.now(), "x"));
  await store.flush();
  assert.equal(store.mode, "files");
  assert.equal(store.stats.rawSaves, 1);
});
await t("3 LogStore: fallo con estado HTTP → modo antiguo con el estado en `log-fallback`", async () => {
  const { store, settings } = fakeStore({ uploadOk: false, raw: async () => ({ ok: false, status: 403, message: "prohibido" }) });
  store.add(ev(Date.now(), "x"));
  for (let i = 0; i < 4; i++) { store.retryAt = 0; await store.flush(); }
  assert.equal(store.mode, "setting");
  const fb = settings.events.find((e) => e.type === "log-fallback");
  assert.ok(fb, "log-fallback guardado");
  assert.equal(fb.status, 403);
  assert.match(fb.why, /HTTP 403: prohibido/);
});
await t("3 LogStore.flushOnUnload: con subida directa, el último lote va a archivo con keepalive; sin ella, al ajuste", async () => {
  const sent = [];
  const a = fakeStore({ raw: (o) => { sent.push(o); return Promise.resolve({ ok: true }); } });
  a.store.mode = "files";
  a.store.add(ev(Date.now(), "executor-stop"));
  assert.equal(a.store.flushOnUnload(), "files");
  assert.equal(sent[0].keepalive, true);
  const b = fakeStore({});
  b.store.mode = "files";
  b.store.add(ev(Date.now(), "executor-stop"));
  assert.equal(b.store.flushOnUnload(), "setting");
  assert.equal(b.store.flushOnUnload(), "nothing");
});

/* ---------- 5: Esquivar ---------- */
await t("5 dodgeDisadvantage: esquivando → desventaja; incapacitado, velocidad 0 o sin ver al atacante → no", () => {
  assert.equal(V.dodgeDisadvantage({ statuses: ["dodging"], speedFt: 40 }).applies, true);
  assert.equal(V.dodgeDisadvantage({ statuses: ["dodging", "unconscious"], speedFt: 40 }).applies, false);
  assert.equal(V.dodgeDisadvantage({ statuses: ["dodging", "grappled"], speedFt: 40 }).applies, false);
  assert.equal(V.dodgeDisadvantage({ statuses: ["dodging"], speedFt: 0 }).applies, false);
  assert.equal(V.dodgeDisadvantage({ statuses: ["dodging"], speedFt: 30, seesAttacker: false }).applies, false);
  assert.equal(V.dodgeDisadvantage({ statuses: [], speedFt: 30 }).applies, false);
  assert.equal(V.dodgeDexSaveAdvantage({ statuses: new Set(["dodging"]), speedFt: 30 }), true);
});

/* ---------- 4: reacciones ---------- */
await t("4 reactionOf: por identificador primero; por nombre (también el original de Babele) después", () => {
  assert.equal(V.reactionOf({ type: "spell", identifier: "shield", name: "Lo que sea" }).id, "shield");
  assert.equal(V.reactionOf({ type: "spell", name: "Escudo" }).id, "shield");
  assert.equal(V.reactionOf({ type: "feat", name: "Cutting Words" }).id, "cutting-words");
  assert.equal(V.reactionOf({ type: "spell", name: "Púas plateadas" }).id, "silvery-barbs");
  assert.equal(V.reactionOf({ type: "spell", name: "X", originalName: "Hellish Rebuke" }).id, "hellish-rebuke");
  assert.equal(V.reactionOf({ type: "feat", name: "Uncanny Dodge" }).id, "uncanny-dodge");
  assert.equal(V.reactionOf({ type: "equipment", name: "Escudo" }), null, "el escudo de armadura no es el conjuro");
  assert.equal(V.reactionOf({ type: "spell", name: "Fireball" }), null);
});
await t("4 slotFor: el espacio más bajo disponible; el de pacto si llega al nivel", () => {
  assert.deepEqual(V.slotFor({ spell1: { value: 0 }, spell2: { value: 2 } }, 1), { key: "spell2", level: 2 });
  assert.deepEqual(V.slotFor({ spell1: { value: 1 } }, 1), { key: "spell1", level: 1 });
  assert.deepEqual(V.slotFor({ pact: { value: 1, level: 3 } }, 1), { key: "pact", level: 3 });
  assert.equal(V.slotFor({ spell1: { value: 0 }, pact: { value: 0, level: 2 } }, 1), null);
});
await t("4 reactionAvailable: Cutting Words a un aliado a 30 ft sí; a 70 ft no; sin usos no; reacción gastada no", () => {
  const cw = V.REACTIONS.find((r) => r.id === "cutting-words");
  assert.equal(V.reactionAvailable({ rule: cw, isTarget: false, distFt: 30, trigger: "hit" }).offer, true);
  assert.equal(V.reactionAvailable({ rule: cw, isTarget: false, distFt: 70, trigger: "hit" }).offer, false);
  assert.match(V.reactionAvailable({ rule: cw, isTarget: false, distFt: 30, trigger: "hit", resourceOk: false }).why, /Bardic Inspiration/);
  assert.equal(V.reactionAvailable({ rule: cw, isTarget: true, distFt: 0, trigger: "hit", reactionFree: false }).offer, false);
  assert.equal(V.reactionAvailable({ rule: cw, isTarget: false, distFt: 30, trigger: "hit", seesAttacker: false }).offer, false);
});
await t("4 reactionAvailable: Shield solo para el objetivo; Absorb Elements solo con daño elemental; Hellish Rebuke tras el daño", () => {
  const sh = V.REACTIONS.find((r) => r.id === "shield");
  const ae = V.REACTIONS.find((r) => r.id === "absorb-elements");
  const hr = V.REACTIONS.find((r) => r.id === "hellish-rebuke");
  assert.equal(V.reactionAvailable({ rule: sh, isTarget: false, trigger: "hit" }).offer, false);
  assert.equal(V.reactionAvailable({ rule: sh, isTarget: true, trigger: "hit" }).offer, true);
  assert.equal(V.reactionAvailable({ rule: sh, isTarget: true, trigger: "damaged", damage: 5 }).offer, false);
  assert.equal(V.reactionAvailable({ rule: ae, isTarget: true, trigger: "damage-roll", damage: 8, damageTypes: ["fire"] }).offer, true);
  assert.equal(V.reactionAvailable({ rule: ae, isTarget: true, trigger: "damage-roll", damage: 8, damageTypes: ["slashing"] }).offer, false);
  assert.equal(V.reactionAvailable({ rule: hr, isTarget: true, trigger: "damaged", damage: 6, distFt: 10 }).offer, true);
  assert.equal(V.reactionAvailable({ rule: hr, isTarget: true, trigger: "damaged", damage: 6, distFt: 90 }).offer, false);
  assert.equal(V.reactionAvailable({ rule: hr, isTarget: true, trigger: "damaged", damage: 0, distFt: 10 }).offer, false);
});
await t("4 stillHits y silveryBarbs: un 20 natural impacta siempre; Silvery Barbs se queda con el menor", () => {
  assert.equal(V.stillHits({ total: 15, ac: 17 }), false);
  assert.equal(V.stillHits({ total: 20, ac: 20 }), true);
  assert.equal(V.stillHits({ total: 25, ac: 30, natural: 20 }), true);
  const sb = V.silveryBarbs({ total: 22, d20: 17, reroll: 5 });
  assert.deepEqual(sb, { d20: 5, total: 10, changed: true });
  assert.equal(V.silveryBarbs({ total: 12, d20: 7, reroll: 15 }).changed, false);
});
await t("4 reactionDamage: Uncanny Dodge (mitad), Absorb Elements (resistencia a su tipo) y Cutting Words (resta)", () => {
  assert.equal(V.reactionDamage([{ type: "slashing", value: 13 }], { halveAll: true }).after, 6);
  const ae = V.reactionDamage([{ type: "fire", value: 9 }, { type: "slashing", value: 5 }], { resistTypes: ["fire"] });
  assert.deepEqual(ae.parts.map((p) => p.value), [4, 5]);
  const cw = V.reactionDamage([{ type: "piercing", value: 3 }, { type: "necrotic", value: 6 }], { subtract: 5 });
  assert.deepEqual(cw.parts.map((p) => p.value), [0, 4]);
  assert.equal(cw.before, 9);
  assert.equal(cw.after, 4);
});
await t("4 hellishRebukeFormula: 2d10 a nivel 1, +1d10 por nivel", () => {
  assert.equal(V.hellishRebukeFormula(1), "2d10");
  assert.equal(V.hellishRebukeFormula(3), "4d10");
});

/* ---------- 6: daño sin tipo ---------- */
await t("6 fillUntypedDamage: arma base, nombre o ataque con arma (Daga umbría del 13/12)", () => {
  assert.deepEqual(V.fillUntypedDamage({ types: ["necrotic"], untypedParts: 1, baseItem: "dagger" }).types, ["necrotic", "piercing"]);
  assert.equal(V.fillUntypedDamage({ types: ["necrotic"], untypedParts: 1, name: "Daga umbría" }).filled, "piercing");
  assert.equal(V.fillUntypedDamage({ types: [], untypedParts: 1, name: "Golpe" }).filled, "bludgeoning");
  assert.deepEqual(V.fillUntypedDamage({ types: [], untypedParts: 1, name: "Rayo extraño", weaponAttack: true }).types, ["bludgeoning", "piercing", "slashing"]);
  assert.equal(V.fillUntypedDamage({ types: ["fire"], untypedParts: 0, baseItem: "dagger" }).filled, null, "con tipo no se toca");
  assert.deepEqual(V.fillUntypedDamage({ types: ["fire"], untypedParts: 1, name: "Llamarada" }).types, ["fire"], "conjuro sin tipo: no se inventa");
});
await t("6 npcSheetWarnings: ataques con partes sin tipo", () => {
  const w = V.npcSheetWarnings([{ name: "Daga umbría", attacks: [{ name: "", untypedParts: 1 }] }, { name: "Mordisco", attacks: [{ name: "Mordisco", untypedParts: 0 }] }]);
  assert.equal(w.length, 1);
  assert.match(w[0], /Daga umbría: daño sin tipo \(1 parte\)/);
});

/* ---------- 7: Empujar ---------- */
await t("7 unarmedOption: Empujar / Agarrar del golpe sin armas (por identificador o nombre)", () => {
  assert.equal(V.unarmedOption({ itemIdentifier: "unarmed-strike", activityName: "Shove" }), "shove");
  assert.equal(V.unarmedOption({ itemName: "Golpe sin armas", activityName: "Agarrar" }), "grapple");
  assert.equal(V.unarmedOption({ itemIdentifier: "unarmed-strike", activityName: "Unarmed Strike" }), null);
  assert.equal(V.unarmedOption({ itemIdentifier: "dagger", activityName: "Shove" }), null);
});
await t("7 unarmedResultText: salva, falla o sin datos", () => {
  assert.match(V.unarmedResultText({ option: "shove", target: "Familiar", ability: "str", total: 17, dc: 13, saved: true }), /Empujar: Familiar supera la salvación de Fuerza \(17 contra CD 13\)/);
  assert.match(V.unarmedResultText({ option: "grapple", target: "Orco", saved: false }), /Agarrar: Orco falla/);
  assert.match(V.unarmedResultText({ option: "shove", target: "X", saved: null }), /no consta/);
});

/* ---------- 8: LLM ---------- */
await t("8 llmBackendOrder: los que calientan o fallaron van detrás de los sanos; los caídos al final", () => {
  const o = V.llmBackendOrder([{ name: "1660", warmingSinceMs: 12000 }, { name: "3080" }, { name: "Gemini", paused: true }]);
  assert.deepEqual(o.order, ["3080", "1660", "Gemini"]);
  assert.equal(o.deferred.length, 2);
  const p = V.llmBackendOrder([{ name: "1660", lastWarmFailMs: 60000 }, { name: "3080", lastWarmFailMs: 20 * 60000 }]);
  assert.deepEqual(p.order, ["3080", "1660"]);
  const q = V.llmBackendOrder([{ name: "1660", warmingSinceMs: 1000 }]);
  assert.deepEqual(q.order, ["1660"], "calentando hace poco: no se aparta");
  assert.deepEqual(V.llmBackendOrder([{ name: "a", warmingSinceMs: 60000 }]).deferred, [], "sin alternativa sana no hay aplazados");
});

/* ---------- 9 y 15: fichas ---------- */
await t("9 freeCastBlocked: conjuro de dote con los usos agotados y sin consumo → bloqueado", () => {
  assert.equal(V.freeCastBlocked({ level: 1, usesMax: 1, usesLeft: 0 }).blocked, true);
  assert.equal(V.freeCastBlocked({ level: 1, usesMax: 1, usesLeft: 1 }).blocked, false);
  assert.equal(V.freeCastBlocked({ level: 1, usesMax: 1, usesLeft: 0, consumesSlot: true }).blocked, false);
  assert.equal(V.freeCastBlocked({ level: 0, usesMax: 1, usesLeft: 0 }).blocked, false, "trucos");
});
await t("15 sheetWarnings1111: Shield of Faith sin coste, Silvery Barbs como acción, Healing Word; los conjuros heredan del objeto", () => {
  const items = [
    { id: "a", name: "Shield of Faith", type: "spell", level: 1, uses: { max: "1" }, itemActivation: "bonus", activities: [{ activation: "bonus", spellSlot: false, targets: [] }] },
    { id: "b", name: "Silvery Barbs", type: "spell", level: 1, itemActivation: "action", activities: [{ activation: "action", override: false, spellSlot: true }] },
    { id: "c", name: "Healing Word", type: "spell", level: 1, itemActivation: "bonus", activities: [{ activation: "action", override: false, spellSlot: true }] },
    { id: "d", name: "Shield", type: "spell", level: 1, itemActivation: "reaction", activities: [{ activation: "action", override: false, spellSlot: true }] },
    { id: "e", name: "Cutting Words", type: "feat", activities: [{ activation: "reaction", targets: [{ type: "itemUses", target: "bi" }] }] }
  ];
  const w = V.sheetWarnings1111({ items });
  assert.ok(w.some((x) => /Shield of Faith: se puede lanzar sin gastar/.test(x)));
  assert.ok(w.some((x) => /Silvery Barbs: debería ser una reacción/.test(x)));
  assert.ok(!w.some((x) => /Healing Word/.test(x)), "Healing Word: el conjuro dice acción adicional y la actividad la hereda");
  assert.ok(!w.some((x) => /^Shield:/.test(x)), "Shield: hereda reacción");
  assert.ok(!w.some((x) => /Cutting Words/.test(x)));
});
await t("15 effectiveActivation: conjuro sin override → la del conjuro; con override o rasgo → la de la actividad", () => {
  assert.equal(V.effectiveActivation({ activityActivation: "action", override: false, itemActivation: "reaction", itemType: "spell" }), "reaction");
  assert.equal(V.effectiveActivation({ activityActivation: "action", override: true, itemActivation: "reaction", itemType: "spell" }), "action");
  assert.equal(V.effectiveActivation({ activityActivation: "reaction", itemType: "feat" }), "reaction");
});

/* ---------- 2: indicador del espectador ---------- */
await t("2 spectatorBadge: solo para los miembros que juegan; nombres en el título", () => {
  const runs = [{ members: [{ userId: "p1", status: "inside" }, { userId: "p2", status: "exited" }], spectators: ["s1", "s2"] }];
  const names = { s1: "EddieKnight", s2: "Xajmar" };
  const b = V.spectatorBadge({ runs, userId: "p1", names });
  assert.equal(b.show, true);
  assert.equal(b.text, "Mirando: 2");
  assert.match(b.title, /EddieKnight, Xajmar/);
  assert.equal(V.spectatorBadge({ runs, userId: "p2", names }).show, false, "ya salió");
  assert.equal(V.spectatorBadge({ runs, userId: "s1", names }).show, false, "el espectador no lo ve");
  assert.equal(V.spectatorBadge({ runs: [{ members: [{ userId: "p1" }], spectators: ["s1"] }], userId: "p1", names }).text, "Mirando: EddieKnight");
  assert.equal(V.spectatorBadge({ runs: [{ members: [{ userId: "p1" }], spectators: [] }], userId: "p1" }).show, false);
});

/* ---------- 10: otro GM ---------- */
await t("10 harmlessGmChange: lastMovedToken y BG3 HUD no se anotan; un cambio de PG sí", () => {
  assert.equal(V.harmlessGmChange(["flags.dnd5e.lastMovedToken"]), true);
  assert.equal(V.harmlessGmChange(["flags.bg3-hud-dnd5e.selectedPassives"]), true);
  assert.equal(V.harmlessGmChange(["flags.dnd5e.lastMovedToken", "system.attributes.hp.value"]), false);
  assert.equal(V.harmlessGmChange([]), false);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.1.11`);
if (fail) process.exit(1);
