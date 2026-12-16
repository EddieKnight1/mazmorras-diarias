// Recompensas y tablas de loot (PoC 6, v0.6.1): valores por defecto.
//
// Lo que se cambia a menudo (derechos, dinero, límite de bagatela, compendio y probabilidades) se edita en la ventana
// de ajustes "Mazmorra: recompensas" y se guarda en el ajuste de mundo `dgRewards`, que manda sobre estos valores.
// Este archivo guarda los valores por defecto y lo que no tiene ventana (tipos de objeto, nombres de las carpetas).
//
// Decisiones (doc de la PoC 6, Registro de decisiones, 17/10/2026):
// - Tablas en dos niveles: 20 tablas de nivel (Nada + 7 categorías, pesos sobre 100.000) que apuntan a 7 tablas de
//   categoría (cada objeto peso 1).
// - Monedas: platino, oro, plata y cobre (sin electro).
// - Objetos del compendio: arma, equipo, consumible, herramienta, botín y contenedor; se entregan identificados.

export default {
  // Derechos por tipo de PJ al completar la mazmorra.
  //   alive: vivo al completar (también a 0 PG, inconsciente o estable, sin el estado Muerto)
  //   dead:  con el estado Muerto, en el grupo que completa
  //   out:   entró pero salió antes (huida o expulsión, v0.6.2)
  rights: {
    alive: { xp: true, coins: true, item: true },
    dead: { xp: true, coins: false, item: false },
    out: { xp: false, coins: false, item: false }
  },

  // bolsa (po) = nivel × (base + extra × (entrados − 1)) × entrados
  coins: { base: 10, extra: 2 },
  // Monedas en las que se entrega (de mayor a menor). Valor en pc.
  denominations: ["pp", "gp", "sp", "cp"],

  // Bagatela: sin rareza y valor > 0 y < este límite (po). Sin rareza y valor ≥ límite: Común.
  // v1.1.12: ya no se usa para clasificar (lo sustituye priceCaps); se deja por compatibilidad con ajustes guardados.
  trinketMaxGp: 25,

  // v1.1.12 (backlog #12, decisión del usuario 16/12): precio máximo (po) de cada categoría. La categoría de un objeto es la
  // MAYOR entre la de su rareza y la de su precio: lo común (lo que más toca) vale como mucho 25 po. Editable en la ventana
  // "Mazmorra: recompensas"; al cambiarlo, las tablas de categoría se regeneran solas al arrancar el ejecutor.
  priceCaps: { trinket: 10, common: 25, uncommon: 500, rare: 5000, veryRare: 50000 },

  // Compendio de objetos. Si no existe, se busca un compendio de objetos con uno de estos títulos.
  pack: "dnd5e.equipment24",
  packTitles: ["items", "objetos", "items24", "items (2024)", "objetos (2024)", "equipment", "equipo"],
  itemTypes: ["weapon", "equipment", "consumable", "tool", "loot", "container"],

  folder: "Encuentros-Loot",
  categoryFolder: "Categorías",

  // Categorías, de menor a mayor rareza. `rarity`: valor de system.rarity de dnd5e.
  categories: [
    { id: "trinket", label: "Bagatela", rarity: null },
    { id: "common", label: "Común", rarity: "common" },
    { id: "uncommon", label: "Poco común", rarity: "uncommon" },
    { id: "rare", label: "Raro", rarity: "rare" },
    { id: "veryRare", label: "Muy raro", rarity: "veryRare" },
    { id: "legendary", label: "Legendario", rarity: "legendary" },
    { id: "artifact", label: "Artefacto", rarity: "artifact" }
  ],

  // Probabilidades (%) por tramo. Cada fila es el valor que se alcanza en el ÚLTIMO nivel del tramo (4, 10, 16, 20);
  // los niveles 1–4 usan la primera fila tal cual y entre anclas se interpola en línea recta. "Nada" = el resto.
  anchors: [
    { level: 4, label: "1–4", pct: { trinket: 50, common: 25, uncommon: 5, rare: 0.1, veryRare: 0.01, legendary: 0.001, artifact: 0 } },
    { level: 10, label: "5–10", pct: { trinket: 35, common: 35, uncommon: 10, rare: 0.3, veryRare: 0.03, legendary: 0.003, artifact: 0 } },
    { level: 16, label: "11–16", pct: { trinket: 15, common: 35, uncommon: 30, rare: 0.6, veryRare: 0.06, legendary: 0.006, artifact: 0 } },
    { level: 20, label: "17–20", pct: { trinket: 10, common: 30, uncommon: 40, rare: 1, veryRare: 0.1, legendary: 0.01, artifact: 0.001 } }
  ]
};
