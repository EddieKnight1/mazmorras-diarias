// Fin de la mazmorra (v0.6.0).
// Hostil vivo: criatura hostil, no PJ, que forma parte de los encuentros (elegida por la PoC 4 o aparecida después,
// p. ej. invocaciones de los hostiles), no Hidden, no ignorada y no muerta ni a 0 PG. Las invocaciones de los PJ no
// son hostiles (disposición amistosa), así que no cuentan.
// Encuentro resuelto: ya se ha activado (sorteo hecho) y no tiene hostiles vivos.
// La mazmorra termina cuando los encuentros se han iniciado, no queda ningún combate abierto en la instancia (así la
// XP del último combate ya está sumada) y no queda ningún hostil vivo.

import { sceneCombats } from "./instance.mjs";

export function aliveHostiles(core, scene) {
  const K = core.C();
  return scene.tokens.filter((t) => !core.isPC(t) && t.disposition === K.HOSTILE && !t.hidden
    && !t.getFlag(core.MOD, "ignore") && !t.getFlag(core.MOD, "fled") && t.actor && core.isAlive(t)); // v1.1.0: los que huyeron no cuentan
}

/**
 * v0.6.1 (decisión 17/10): criaturas que dan XP al completar. Las elegidas del encuentro (flag `selected`), visibles
 * (las Hidden no cuentan) y derrotadas (0 PG o muertas), hayan pasado o no por un combate. Las invocaciones de los
 * hostiles no llevan `selected`, así que no dan XP.
 */
export function defeatedHostiles(core, scene) {
  const K = core.C();
  return scene.tokens.filter((t) => !core.isPC(t) && t.disposition === K.HOSTILE && !t.hidden
    && t.getFlag(core.MOD, "selected") && t.actor && !core.isAlive(t));
}

export function completionStatus(core, scene) {
  const started = !!scene.getFlag(core.MOD, "encounters")?.startedAt;
  const alive = aliveHostiles(core, scene);
  const combats = sceneCombats(core, scene.id);
  const regions = core.encounterRegions(scene).map((r) => {
    const chosen = scene.tokens.filter((t) => t.getFlag(core.MOD, "encounter") === r.region.name && t.getFlag(core.MOD, "selected"));
    const left = alive.filter((t) => t.getFlag(core.MOD, "encounter") === r.region.name);
    return { region: r.region.name, elegidas: chosen.length, vivas: left.length, resuelto: started && !left.length };
  });
  const done = started && !combats.length && !alive.length;
  return {
    done, started, combats: combats.length, alive: alive.map((t) => t.name), regions,
    // v0.6.0.4: PJ dentro y si están en pie (para la muerte de todo el grupo).
    pcs: scene.tokens.filter((t) => core.isPC(t)).map((t) => `${t.name}: ${t.actor?.statuses?.has?.("dead") ? "muerto" : `${t.actor?.system?.attributes?.hp?.value ?? "?"} PG`}`),
    why: done ? "todos los encuentros resueltos" : !started ? "encuentros sin iniciar"
      : combats.length ? "combate abierto" : `${alive.length} hostil(es) vivo(s)`
  };
}
