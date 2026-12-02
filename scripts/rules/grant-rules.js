// v1.1.2 (punto 4): concesiones de la economía de acciones por identificador estable (`system.identifier`).
//
// Paso 3 del orden de reconocimiento (fundación §4): datos → identificador → ESTA TABLA → texto acotado.
// Cada regla:
//   id          identificador del objeto (dnd5e `system.identifier`; también los alias de las importaciones)
//   kind        "pack": la misma actividad N veces por un solo coste (el primer uso paga; los siguientes, no)
//   count       número de usos del paquete; `byLevel` sube el número con el nivel de la clase (`classId`)
//   origin      "regla D&D 2024" (de dónde sale la regla)
// Caso que debe quedar fuera: el golpe adicional de Artes marciales (una acción adicional de UN golpe).

export default [
  {
    id: "flurry-of-blows", aliases: ["flurry"], kind: "pack", count: 2, classId: "monk", byLevel: [[10, 3]],
    label: "Ráfaga de golpes", origin: "regla D&D 2024 (monje nv 2; Heightened Focus nv 10: tres golpes)"
  }
];
