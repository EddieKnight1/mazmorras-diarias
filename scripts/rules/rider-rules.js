// Efectos secundarios de los ataques de los hostiles que en los datos de dnd5e solo están en el texto (v0.7.0).
//
// Se reconocen por la descripción del ataque (original en inglés de Babele o texto traducido), nunca por el nombre
// visible. Cada regla:
//   id        identificador (registro)
//   match     expresiones regulares; basta con que una case con la descripción
//   kind      "hpMaxDrain": el máximo de PG baja tanto como el daño recibido (Espectro, Tumulario…)
//             "abilityDrain": la característica `ability` baja `formula` (Sombra: Fuerza 1d4)
//   deadAtZero  si el máximo de PG o la característica llega a 0, el PJ muere
// Los efectos se crean en el actor del PJ con el flag del módulo; la restauración al salir de la mazmorra los borra
// (regla "efectos": los efectos nuevos se quitan), así que no duran más allá de la partida.
// Si Midi-QOL u otro módulo ya puso un efecto de ese ataque en el objetivo, la regla no se aplica (no se duplica).

export default [
  {
    id: "life-drain",
    kind: "hpMaxDrain",
    deadAtZero: true,
    label: "Drenaje de vida",
    match: [
      /hit point maximum (decreases|is reduced) by an amount equal to the (necrotic )?damage taken/i,
      /m[aá]ximo de puntos de golpe (se reduce|disminuye|baja)[^.]*(igual|equivalente) al da[nñ]o/i
    ]
  },
  {
    id: "strength-drain",
    kind: "abilityDrain",
    ability: "str",
    formula: "1d4",
    deadAtZero: true,
    label: "Drenaje de Fuerza",
    match: [
      /strength score (decreases|is reduced) by 1d4/i,
      /puntuaci[oó]n de fuerza (se reduce|disminuye|baja) (en )?1d4/i
    ]
  }
];
