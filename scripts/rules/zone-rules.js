// v1.1.4 (backlog 1.1.4 #1): zonas de conjuro de los PJ por identificador estable (`system.identifier`).
// Paso 3 del orden de reconocimiento (fundación §4): datos → identificador → ESTA TABLA → texto acotado.
// triggers   cuándo se tira la salvación: "startTurn" (empieza su turno dentro), "enter" (entra durante su turno)
// save       característica y estados si falla (la CD es la del lanzamiento: datos de la actividad o del objeto)
// difficult  la zona es terreno difícil
// escape     cómo se libera: acción + prueba (característica) contra la CD
// origin     de dónde sale la regla
export default [
  { id: "web", names: ["web", "telarana"], triggers: ["startTurn", "enter"], save: { ability: "dex", onFail: ["restrained"] }, difficult: true,
    escape: { action: true, check: "str", skill: "ath" }, origin: "regla D&D 2024 (Web)" },
  { id: "entangle", names: ["entangle", "enmaranar"], triggers: ["enter"], save: { ability: "str", onFail: ["restrained"] }, difficult: true,
    escape: { action: true, check: "str", skill: "ath" }, origin: "regla D&D 2024 (Entangle: al aparecer y al entrar)" },
  { id: "grease", names: ["grease", "grasa"], triggers: ["startTurn", "enter"], save: { ability: "dex", onFail: ["prone"] }, difficult: true,
    escape: null, origin: "regla D&D 2024 (Grease)" },
  { id: "spike-growth", names: ["spike growth", "crecimiento de espinas"], triggers: [], save: null, difficult: true, escape: null,
    damagePer5ft: "2d4", origin: "regla D&D 2024 (Spike Growth: 2d4 perforante por cada 5 ft)" },
  { id: "sleet-storm", names: ["sleet storm", "tormenta de aguanieve"], triggers: ["startTurn", "enter"], save: { ability: "dex", onFail: ["prone"] }, difficult: true,
    escape: null, origin: "regla D&D 2024 (Sleet Storm)" },
  { id: "stinking-cloud", names: ["stinking cloud", "nube apestosa"], triggers: ["startTurn"], save: { ability: "con", onFail: ["poisoned"] }, difficult: false,
    escape: null, origin: "regla D&D 2024 (Stinking Cloud)" }
];
