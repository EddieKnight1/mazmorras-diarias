// v1.1.2 (puntos 21, 16, 22, 26): rasgos que los datos de la ficha no clasifican bien, por identificador estable.
//
// Paso 3 del orden de reconocimiento (fundación §4): datos → identificador → ESTA TABLA → texto acotado.
//   id        `system.identifier` del objeto (y alias de importaciones)
//   family    familia del motor de rasgos (ver scripts/rules/v112.mjs, TRAIT_FAMILIES) o "movement" / "deflect"
//   params    parámetros de la familia
//   origin    de dónde sale la regla

export default [
  { id: "consume-life", family: "drain-heal", params: { reachFt: 5, ability: "con", dc: 10 }, origin: "regla D&D 2024 (Fuego fatuo, MM 2024)" },
  { id: "ooze-cube", family: "reactive", origin: "regla D&D 2024 (Cubo gelatinoso: el ácido es al entrar o empezar el turno dentro)" },
  { id: "charm", family: "save-condition", params: { ability: "wis", conditions: ["charmed"] }, origin: "regla D&D 2024 (Súcubo/Íncubo)" },
  { id: "incorporeal-movement", family: "movement", params: { incorporeal: true }, origin: "regla D&D 2024" },
  { id: "deflect-attacks", aliases: ["deflect-attack"], family: "deflect", params: { types: ["bludgeoning", "piercing", "slashing"], redirectFt: 5 },
    origin: "regla D&D 2024 (monje nv 3); redirigir a 5 ft: regla de casa (02/12)" },
  { id: "savage-attacker", family: "savage", params: {}, origin: "regla D&D 2024 (dote de origen); siempre la tirada mayor: regla de casa aprobada (01/12)" }
];
