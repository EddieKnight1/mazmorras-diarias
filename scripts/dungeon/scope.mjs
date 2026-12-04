// v1.1.6 (backlog 1.1.6 #1, decisión del usuario 04/12 15:26): frontera de la mazmorra. El módulo solo actúa en las
// escenas que son instancias de una partida (marca `instance` que pone el ejecutor al clonar la plantilla). La marca
// `watch` sigue siendo el interruptor "la visión ya está activa" dentro de la instancia, pero ya no basta por sí sola:
// hasta la 1.1.5 la ponían también `poc.watch`, poblar una escena cualquiera y las escenas de prueba de las PoC.

const MOD = "mazmorras-diarias";
const flag = (doc, key) => (typeof doc?.getFlag === "function" ? doc.getFlag(MOD, key) : doc?.flags?.[MOD]?.[key]);

/** Contadores de procesos descartados por la frontera (diagnóstico: api.scopeReport()). */
export const scopeSkips = new Map();
const skip = (where) => { if (where) scopeSkips.set(where, (scopeSkips.get(where) ?? 0) + 1); return false; };

/**
 * ¿Es una instancia de mazmorra diaria? (marca `instance`, con o sin la visión activa).
 * @param {object|null} scene  Scene (o datos con flags)
 * @param {string} [where]     nombre del proceso, para el contador
 * @returns {boolean}
 */
export function inInstance(scene, where = null) {
  return flag(scene, "instance") ? true : skip(where);
}

/**
 * ¿Escena de mazmorra con la visión activa? (instancia + `watch`). Sustituye a `scene.getFlag(MOD, "watch")`.
 * @param {object|null} scene
 * @param {string} [where]
 * @returns {boolean}
 */
export function inDungeon(scene, where = null) {
  return flag(scene, "instance") && flag(scene, "watch") ? true : skip(where);
}

/**
 * ¿Está el actor dentro de una mazmorra? Para los hooks que no traen escena (updateActor, descansos, efectos…).
 * Token sintético: su escena. Actor del mundo: algún token vinculado en una instancia.
 * @param {object|null} actor
 * @param {Iterable<object>} scenes  game.scenes
 * @param {string} [where]
 * @returns {object|null} la escena, o null
 */
export function dungeonSceneOfActor(actor, scenes, where = null) {
  if (!actor) return null;
  if (actor.isToken && actor.token) return inInstance(actor.token.parent) ? actor.token.parent : (skip(where), null);
  for (const s of scenes ?? []) {
    if (!flag(s, "instance")) continue;
    for (const t of s.tokens ?? []) if ((t.actorId ?? t.actor?.id) === actor.id && (t.actorLink ?? true)) return s;
  }
  skip(where);
  return null;
}

/** ¿Combate del módulo en una instancia? (marca `encounter` y escena con `instance`). */
export function isDungeonCombat(combat, scenes, where = null) {
  if (!flag(combat, "encounter")) return skip(where);
  const sceneId = combat?.scene?.id ?? combat?._source?.scene ?? combat?.sceneId ?? null;
  const scene = combat?.scene ?? (sceneId ? [...(scenes ?? [])].find((s) => s.id === sceneId) : null);
  return scene ? inInstance(scene, where) : true; // sin escena conocida: decide la marca del combate
}
