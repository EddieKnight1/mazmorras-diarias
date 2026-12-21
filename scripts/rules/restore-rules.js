// Reglas de restauración del PJ al salir de una mazmorra (PoC 6, v0.6.0).
//
// Todas las salidas dejan el actor vivo, con PG máximos, espacios de conjuro y recursos de clase recuperados y sin
// restos de la mazmorra, pero lo consumido se pierde de verdad. No se usa el descanso largo de dnd5e, porque
// recargaría las cargas de los objetos.
//
// Este archivo es lo único que hay que tocar para cambiar qué se restaura. Cada entrada es una regla; se aplican en
// este orden. Para desactivar una, coméntala o pon `enabled: false`.
//
// Tipos de regla (los interpreta scripts/dungeon/restore.mjs):
//   effects     mode "removeNew": borra los efectos activos del actor que no estaban al entrar (incluye concentración).
//   statuses    remove: [ids de estado de dnd5e]: los quita si siguen puestos.
//   set         path + value: escribe un valor fijo en el actor.
//   hp          value "max", temp: PG actuales al máximo y PG temporales al valor indicado.
//   spellSlots  levels: [1..9] y pact: true/false: espacios de conjuro y de magia de pacto al máximo.
//   itemUses    itemTypes + periods: usos de los objetos de esos tipos (y de sus actividades) cuya recuperación
//               incluye alguno de esos periodos vuelven a 0 gastados. excludeFlag: objetos con ese flag del módulo
//               se saltan.
//   snapshot    what "hitDice" o path: vuelve al valor guardado al entrar (dados de golpe por clase, agotamiento…).
//   moduleFlags unset: [claves]: quita esos flags del módulo del actor (p. ej. "stable", la marca de estable a 0 PG).
//
// Lo que NO se restaura (porque ninguna regla lo toca): cantidades de consumibles (pociones, pergaminos), munición,
// usos o cargas de equipo, armas y objetos mágicos (tipos consumable, weapon, equipment, tool, loot, container).
// Los usos propios de los conjuros (tipo spell) sí se restauran desde la 1.1.19 (regla «conjurosConUsos»).

export default [
  { id: "efectos", kind: "effects", mode: "removeNew" },
  { id: "estados", kind: "statuses", remove: ["dead", "unconscious", "hiding"] },
  { id: "estable", kind: "moduleFlags", unset: ["stable", "autoUnconscious"] },
  { id: "salvacionesMuerte", kind: "set", path: "system.attributes.death", value: { success: 0, failure: 0 } },
  { id: "pg", kind: "hp", value: "max", temp: 0 },
  { id: "conjuros", kind: "spellSlots", levels: [1, 2, 3, 4, 5, 6, 7, 8, 9], pact: true },
  // Rasgos de clase, subclase, dotes y especie: en dnd5e 5.x son objetos de tipo "feat".
  { id: "rasgos", kind: "itemUses", itemTypes: ["feat"], periods: ["sr", "lr"], excludeFlag: "flee" },
  // v1.1.19 (#16, decisión del usuario 21/12): lanzamientos gratuitos guardados en el propio conjuro (dotes, invocaciones,
  // Hex de Shadowmoor Hexer, Healing Word, Shield de iniciado en la magia). Las cargas de objetos mágicos siguen sin tocarse.
  { id: "conjurosConUsos", kind: "itemUses", itemTypes: ["spell"], periods: ["sr", "lr"] },
  { id: "dadosDeGolpe", kind: "snapshot", what: "hitDice" },
  { id: "agotamiento", kind: "snapshot", path: "system.attributes.exhaustion" }
];
