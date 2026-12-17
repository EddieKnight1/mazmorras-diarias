// Pruebas de la v1.0.1 (node tests/v101.test.mjs <ruta del módulo>): reglas puras nuevas.
import assert from "node:assert/strict";
const root = process.argv[2];
const P = await import(`${root}/scripts/combat/pure.mjs`);
let n = 0, fail = 0;
const t = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.message}`); } };

t("W1 velocidad: el Manto oscuro (andar 10, volar 30) y la Avispa (10/50) vuelan", () => {
  assert.deepEqual(P.bestSpeed({ walk: 10, fly: 30 }), { ft: 30, action: "fly", hover: false });
  assert.deepEqual(P.bestSpeed({ walk: 10, fly: 50 }), { ft: 50, action: "fly", hover: false });
});
t("W2 velocidad: el Fantasma (andar 5, volar 40, flotar) y el Espectro (0 / 50) vuelan", () => {
  assert.deepEqual(P.bestSpeed({ walk: 5, fly: 40, hover: true }), { ft: 40, action: "fly", hover: true });
  assert.equal(P.bestSpeed({ walk: 0, fly: 50 }).ft, 50);
});
t("W3 velocidad: andar si es la mayor; nunca trepar ni nadar (v1.1.17); sin datos, 30", () => {
  assert.deepEqual(P.bestSpeed({ walk: 30, climb: 30 }), { ft: 30, action: "walk", hover: false });
  assert.deepEqual(P.bestSpeed({ walk: 30, swim: 40, climb: 40 }), { ft: 30, action: "walk", hover: false });
  assert.equal(P.bestSpeed({ walk: 0, swim: 40 }).ft, 0);
  assert.equal(P.bestSpeed({}).ft, 30);
});
t("W4 velocidad: agarrado o apresado = 0", () => {
  assert.equal(P.bestSpeed({ walk: 30, fly: 60 }, new Set(["grappled"])).ft, 0);
  assert.equal(P.bestSpeed({ walk: 30 }, ["restrained"]).ft, 0);
});

t("L1 letras: A…Z, después AA, AB", () => {
  assert.equal(P.letterOf(1), "A");
  assert.equal(P.letterOf(26), "Z");
  assert.equal(P.letterOf(27), "AA");
  assert.equal(P.letterOf(28), "AB");
});

t("I1 empate PJ–hostil: el hostil baja 0,005; el PJ no cambia", () => {
  const plan = P.pcTiePlan([{ id: "w", name: "Avispa", initiative: 19 }, { id: "x", name: "Xandor", initiative: 19, hasPlayerOwner: true }, { id: "p", name: "Pirata", initiative: 15 }]);
  assert.deepEqual(plan.map((p) => [p._id, p.initiative]), [["w", 18.995]]);
});
t("I2 empate PJ–hostil respeta las centésimas del desempate entre iguales", () => {
  const plan = P.pcTiePlan([{ id: "a", initiative: 8 }, { id: "b", initiative: 7.99 }, { id: "x", initiative: 8, hasPlayerOwner: true }]);
  assert.deepEqual(plan.map((p) => [p._id, p.initiative]), [["a", 7.995]]);
  assert.ok(7.995 > 7.99, "sigue delante de su compañero");
});
t("I3 sin empates con PJ: nada", () => {
  assert.equal(P.pcTiePlan([{ id: "a", initiative: 12 }, { id: "x", initiative: 9, hasPlayerOwner: true }, { id: "z", initiative: null }]).length, 0);
});

t("R1 LLM: sin razonamiento por defecto (reasoning_effort: none); se puede desactivar", () => {
  const b = { model: "hf.co/unsloth/Qwen3.5-9B-GGUF:Q5_K_M" };
  assert.equal(P.openAiBody(b, "s", "u").reasoning_effort, "none");
  assert.equal(P.openAiBody({ ...b, noThink: false }, "s", "u").reasoning_effort, undefined);
  assert.equal(P.openAiBody(b, "s", "u", { noThink: false }).reasoning_effort, undefined);
  assert.deepEqual(P.openAiBody(b, "s", "u").messages.map((m) => m.role), ["system", "user"]);
});
t("R2 LLM: un 400 que habla del razonamiento se reintenta sin él; otros errores no", () => {
  assert.equal(P.rejectsReasoningParam(400, "Unrecognized request argument supplied: reasoning_effort"), true);
  assert.equal(P.rejectsReasoningParam(400, "bad json"), false);
  assert.equal(P.rejectsReasoningParam(404, "reasoning"), false);
});
t("R3 LLM: avisos de configuración (modelo con URL, http con Foundry en https)", () => {
  const w = P.llmConfigWarnings({ url: "http://ia1.descansocorto.com/v1/chat/completions", model: "https://api.groq.com/openai/v1/chat/completions" }, { pageHttps: true });
  assert.ok(w.some((x) => /Modelo contiene una URL/.test(x)));
  assert.ok(w.some((x) => /contenido mixto/.test(x)));
  assert.equal(P.llmConfigWarnings({ url: "https://ia1.descansocorto.com/v1/chat/completions", model: "qwen2.5:7b" }, { pageHttps: true }).length, 0);
});
t("R4 LLM: explicación de los errores de Probar", () => {
  assert.match(P.llmErrorHint("Failed to fetch", { url: "http://x/v1", pageHttps: true }), /contenido mixto/);
  assert.match(P.llmErrorHint("Failed to fetch", { url: "https://x/v1", pageHttps: true }), /CORS/);
  assert.match(P.llmErrorHint("tiempo agotado (20 s)"), /razona/);
  assert.match(P.llmErrorHint("HTTP 404: model_not_found model"), /modelo no existe/);
  assert.equal(P.llmErrorHint("respuesta vacía"), null);
});

t("X1 ventanas de repartir XP: se reconocen por título o clase; otras no", () => {
  assert.ok(P.looksLikeXpAward({ title: "Award XP" }));
  assert.ok(P.looksLikeXpAward({ title: "Repartir experiencia" }));
  assert.ok(P.looksLikeXpAward({ className: "Award" }));
  assert.equal(P.looksLikeXpAward({ title: "Hoja de personaje" }), false);
  assert.equal(P.looksLikeXpAward({ title: "Combat Tracker" }), false);
});

console.log(`\n${n - fail}/${n} pruebas de la v1.0.1`);
process.exit(fail ? 1 : 0);
