// v1.1.4 (backlog 1.1.4 #27): maniobras del Maestro de batalla por identificador (sin el prefijo "maneuvers-") o nombre.
// trigger    "bonus" (acción adicional), "onHit" (al impactar, antes del daño), "reaction"
// addDie     dónde va el dado de superioridad: "damage" (al daño del ataque) | "damage-next-hit" | "reduce-enemy-melee" | null
// save       característica de la salvación del objetivo (CD 8 + competencia + Fue o Des) | null
// mark       marca que deja (familia de marcas de la 1.1.1): advantageNext (ventaja en el siguiente ataque del que la
//            usa contra ese objetivo este turno), goaded (desventaja contra cualquiera que no sea el que la usa hasta el
//            final de su siguiente turno), demoralized (resta el dado a su siguiente impacto cuerpo a cuerpo contra otro)
// origin     de dónde sale la regla
export default [
  { id: "feinting-attack", names: ["feinting attack", "ataque de finta", "finta"], trigger: "bonus", addDie: "damage-next-hit", save: null, mark: "advantageNext",
    origin: "regla D&D 2024 (Battle Master)" },
  { id: "goading-attack", names: ["goading attack", "ataque provocador", "provocar"], trigger: "onHit", addDie: "damage", save: "wis", mark: "goaded",
    origin: "regla D&D 2024 (Battle Master)" },
  { id: "precision-attack", names: ["precision attack", "ataque de precision"], trigger: "onHit", addDie: "attack", save: null, mark: null, origin: "regla D&D 2024" },
  { id: "trip-attack", names: ["trip attack", "derribo"], trigger: "onHit", addDie: "damage", save: "str", mark: null, onFail: ["prone"], origin: "regla D&D 2024" },
  { id: "pushing-attack", names: ["pushing attack", "ataque de empuje"], trigger: "onHit", addDie: "damage", save: "str", mark: null, push: 15, origin: "regla D&D 2024" },
  { id: "menacing-attack", names: ["menacing attack", "ataque amenazador"], trigger: "onHit", addDie: "damage", save: "wis", mark: null, onFail: ["frightened"], origin: "regla D&D 2024" },
  { id: "demoralizing-shout", names: ["demoralizing shout", "grito desmoralizador", "grito desmoralizante"], trigger: "bonus", addDie: "reduce-enemy-melee", save: null, mark: "demoralized",
    radiusFt: 30, origin: "ficha (fuente WoW, Plutonium; JSON 04/12): no es del PHB 2024" }
];
