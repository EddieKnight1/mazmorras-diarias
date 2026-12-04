// v1.1.4 (backlog 1.1.4 #6): daños sueltos que solo valen si acompañan a un ataque acertado en el mismo turno.
// id          identificador (dnd5e `system.identifier`) | names: nombres normalizados (inglés y español, también el original)
// oncePerTurn una vez por turno
// damageType  "weapon" = el tipo del arma del ataque enlazado; un tipo fijo; null = el de la tirada
// needsMark   solo si el objetivo lleva la marca viva del PJ (concentración): Hex, Marca del cazador
export default [
  { id: "sneak-attack", names: ["sneak attack", "ataque furtivo"], oncePerTurn: true, damageType: "weapon", needsMark: false, origin: "regla D&D 2024 (pícaro)" },
  { id: "hunters-mark", aliases: ["favored-enemy", "hunter-s-mark"], names: ["hunter's mark", "hunters mark", "marca del cazador", "favored enemy", "enemigo predilecto"], oncePerTurn: false, damageType: "force", needsMark: true, origin: "regla D&D 2024 (por impacto)" },
  { id: "maleficio", aliases: ["hex"], names: ["hex", "maleficio", "dano adicional de maleficio"], oncePerTurn: false, damageType: "necrotic", needsMark: true, origin: "regla D&D 2024 (por impacto)" },
  { id: "divine-smite", names: ["divine smite", "castigo divino"], oncePerTurn: false, damageType: "radiant", needsMark: false, origin: "regla D&D 2024" },
  { id: "colossus-slayer", names: ["colossus slayer", "asesino de colosos"], oncePerTurn: true, damageType: "weapon", needsMark: false, origin: "regla D&D 2024 (cazador)" },
  { id: "gathered-swarm", names: ["gathered swarm", "enjambre reunido"], oncePerTurn: true, damageType: "piercing", needsMark: false, origin: "regla D&D 2024 (Swarmkeeper)" },
  { id: "feinting-attack", aliases: ["maneuvers-feinting-attack"], names: ["feinting attack", "ataque de finta"], oncePerTurn: false, damageType: "weapon", needsMark: false, origin: "regla D&D 2024 (maniobra: el dado va al daño del ataque)" },
  { id: "goading-attack", aliases: ["maneuvers-goading-attack"], names: ["goading attack", "ataque provocador"], oncePerTurn: false, damageType: "weapon", needsMark: false, origin: "regla D&D 2024 (maniobra)" }
];
