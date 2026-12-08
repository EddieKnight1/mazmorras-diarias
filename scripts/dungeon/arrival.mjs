// v1.1.7 (backlog 1.1.7 #12): ficha limpia al entrar en la mazmorra.
// Decisión del usuario (08/12 18:57): "Quítalo TODO. Ficha limpia." Log del 04/12 (22:33): Aren entró envenenado desde otra
// partida (un efecto de 60 s que nunca caducó porque Times-Up no está instalado) y tuvo desventaja en todo el combate.

import * as V117 from "../rules/v117.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);

/**
 * Datos de los efectos propios del actor para `V117.arrivalCleanPlan`. Los efectos que transfieren sus objetos no están
 * en `actor.effects` (viven en el objeto), así que nunca se tocan.
 * @param {Actor} actor
 * @returns {Array<{ id: string, name: string, statuses: string[], fromOwnItem: boolean, temporary: boolean }>}
 */
export function arrivalEffects(actor) {
  return list(actor?.effects).map((e) => {
    const origin = String(e.origin ?? "");
    const own = !!origin && origin.startsWith(`Actor.${actor.id}.Item.`);
    const d = e.duration ?? {};
    const temporary = !!(e.isTemporary ?? (d.seconds || d.rounds || d.turns || (d.value && d.units && d.units !== "inst" && d.units !== "perm")));
    return { id: e.id, name: e.name, statuses: [...(e.statuses ?? [])], fromOwnItem: own, temporary };
  });
}

/**
 * Quita todos los estados y efectos temporales del PJ y el agotamiento. Escribe en el actor.
 * @param {{ MOD: string }} core
 * @param {Actor} actor
 * @returns {Promise<{ removed: string[], exhaustion: number }>} nombres de lo quitado y agotamiento que tenía
 */
export async function cleanSheet(core, actor) {
  const effects = arrivalEffects(actor);
  const plan = V117.arrivalCleanPlan(effects);
  const names = effects.filter((e) => plan.remove.includes(e.id)).map((e) => e.name);
  if (plan.remove.length) await actor.deleteEmbeddedDocuments("ActiveEffect", plan.remove, { [core.MOD]: { arrivalClean: true } });
  const exhaustion = Number(actor.system?.attributes?.exhaustion) || 0;
  if (exhaustion > 0) await actor.update({ "system.attributes.exhaustion": 0 }, { [core.MOD]: { arrivalClean: true } });
  // Estados que no vienen de un efecto propio (p. ej. puestos por la ficha): fuera también.
  for (const st of [...(actor.statuses ?? [])]) {
    try { await actor.toggleStatusEffect(st, { active: false }); names.push(st); } catch (err) { /* sin ese estado */ }
  }
  return { removed: names, exhaustion };
}
