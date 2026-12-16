// v1.1.12 – guardia de visibilidad de los PJ y segunda tirada de iniciativa (backlog 1.1.12 #7 y #8).
//
// #7 (Xajmar, 14/12; decisión del usuario 16/12): el token de Xandor se volvió invisible en el combate final. GM-Auto cambió
// su `alpha` a las 12:42:18 y el módulo no toca `alpha` en ningún sitio: lo hizo otro módulo o alguien. Dentro de una
// mazmorra, un cambio de visibilidad de un PJ que no explica el módulo, un conjuro o un objeto se revierte y se anota
// (puede ser una trampa).
// #8: si un PJ ya tiene iniciativa, su navegador no deja que se vuelva a tirar dentro de un combate de la mazmorra.
//
// Reglas puras en ../rules/v1112.mjs (visibilityVerdict). Sin probar en Foundry.

import { inDungeon } from "../dungeon/scope.mjs";
import * as V1112 from "../rules/v1112.mjs";

/**
 * @param {object} ctx  { MOD, addEvent, isPC(token), isExecutor(), net() }
 */
export function initV1112(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor?.();
  const userName = (id) => game.users?.get?.(id)?.name ?? id ?? null;

  async function revertToken(doc, field, value, userId, why) {
    const fix = field === "alpha" ? { alpha: 1 } : { hidden: false };
    await doc.update(fix, { [MOD]: { v1112: "visibility" } }).catch(() => {});
    await ctx.addEvent({ type: "integrity-visibility", pc: doc.name, field, value, user: userName(userId), reverted: true, why });
  }

  function executorHooks() {
    // Token del PJ: opacidad u ocultación.
    Hooks.on("updateToken", (doc, changes, options, userId) => {
      try {
        if (!isExec() || !doc?.actor || !ctx.isPC(doc) || !inDungeon(doc.parent)) return;
        if (options?.[MOD]) return;
        for (const field of ["alpha", "hidden"]) {
          if (!(field in (changes ?? {}))) continue;
          const v = V1112.visibilityVerdict({ field, value: changes[field] });
          if (v.revert) revertToken(doc, field, changes[field], userId, v.why);
        }
      } catch (err) { ctx.addEvent({ type: "error", where: "v1112-visibility", msg: err.message }).catch?.(() => {}); }
    });
    // Estado Invisible sin conjuro, objeto ni criatura que lo explique (un jugador que se lo pone a mano).
    Hooks.on("createActiveEffect", (effect, options, userId) => {
      try {
        if (!isExec() || options?.[MOD]) return;
        const actor = effect?.parent;
        if (!actor || actor.documentName !== "Actor" || actor.type !== "character") return;
        if (!effect.statuses?.has?.("invisible")) return;
        const tok = actor.getActiveTokens?.(false, true)?.[0] ?? null;
        if (!tok || !inDungeon(tok.parent)) return;
        const v = V1112.visibilityVerdict({ field: "invisible", value: true, hasOrigin: !!effect.origin });
        if (!v.revert) { ctx.addEvent({ type: "integrity-visibility", pc: actor.name, field: "invisible", value: true, user: userName(userId), reverted: false, why: v.why, origin: effect.origin ?? null }).catch?.(() => {}); return; }
        effect.delete({ [MOD]: { v1112: "visibility" } }).catch(() => {});
        ctx.addEvent({ type: "integrity-visibility", pc: actor.name, field: "invisible", value: true, user: userName(userId), reverted: true, why: v.why, effect: effect.name }).catch?.(() => {});
      } catch (err) { ctx.addEvent({ type: "error", where: "v1112-invisible", msg: err.message }).catch?.(() => {}); }
    });
    // Al empezar cada combate de la mazmorra, los PJ con opacidad 1 (por si el cambio llegó antes de vigilarlo).
    Hooks.on("combatStart", (combat) => {
      try {
        if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
        for (const c of combat.combatants) {
          const t = c.token;
          if (t?.actor && ctx.isPC(t) && Number(t.alpha ?? 1) < 1) revertToken(t, "alpha", t.alpha, null, "opacidad distinta de 1 al empezar el combate");
        }
      } catch (err) { /* nada */ }
    });
  }

  function clientInit() {
    // #8: una segunda tirada de iniciativa del jugador dentro de un combate de la mazmorra no se aplica.
    Hooks.on("preUpdateCombatant", (combatant, changes, options) => {
      try {
        if (game.user.isGM || options?.[MOD]) return true;
        if (!("initiative" in (changes ?? {}))) return true;
        const combat = combatant?.parent;
        if (!combat?.getFlag?.(MOD, "encounter")) return true;
        if (V1112.shouldAutoRollInitiative(combatant.initiative)) return true;
        ui.notifications?.info?.(`${combatant.name} ya tiene iniciativa (${combatant.initiative}): no se vuelve a tirar.`);
        ctx.net?.()?.request?.("dg.trace", { step: "initiative-duplicate", pc: combatant.name, kept: combatant.initiative, wanted: changes.initiative }).catch?.(() => {});
        return false;
      } catch (err) { return true; }
    });
  }

  return { executorHooks, clientInit };
}
