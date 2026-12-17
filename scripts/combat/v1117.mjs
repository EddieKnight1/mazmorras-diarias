// v1.1.17 (claude/backlog-1.1.17.md): lo que necesita Foundry de las reglas de rules/v1117.mjs.
//
//   reloj del mundo       los combates de la mazmorra no lo mueven, y lo que otro mueva no caduca nada de aquí (#6)
//   regiones de conjuro   la de Espíritus guardianes no actúa (la lleva v117.mjs) y todas se borran con su concentración (#4)
//   rasgos de un turno    Puntería firme: ventaja en el próximo ataque y velocidad 0 hasta el fin del turno (#9, #18)
//   Preservar vida        ventana de reparto en el navegador del jugador; valida y aplica el ejecutor (#13)

import * as V from "../rules/v1117.mjs";
import * as P from "./pure.mjs";
import * as V118 from "../rules/v118.mjs";
import { hasOwnDuration } from "../rules/v1118.mjs";
import { isSpiritGuardians } from "./v117.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const itemOf = (a) => a?.item ?? a?.parent?.parent ?? null;
const originalName = (i) => i?.flags?.babele?.originalName ?? i?.flags?.babele?.originalPayload?.name ?? "";
const textOf = (i) => `${i?.flags?.babele?.originalPayload?.description ?? ""} ${i?.flags?.babele?.originalPayload?.system?.description?.value ?? ""} ${i?.system?.description?.value ?? ""}`;
export const describe = (i) => ({ identifier: i?.system?.identifier ?? "", name: i?.name ?? "", originalName: originalName(i), text: textOf(i) });
/** Niveles de una clase del PJ; si no se encuentra, su nivel total. */
export function classLevel(actor, id) {
  const c = list(actor?.items).find((i) => i.type === "class" && (i.system?.identifier === id || i.name?.toLowerCase() === id));
  return Number(c?.system?.levels) || Number(actor?.system?.details?.level) || 1;
}
export const hasAssassinate = (actor) => list(actor?.items).some((i) => i.type === "feat" && V.isAssassinate(describe(i)));

/**
 * @param {object} ctx  MOD, addEvent, say, isPC, isAlive, hpOf, isDead, tokensOfActor, isExecutor, net, turnKey, combatOfToken, tokenDistFt,
 *   clockOf (segundos de la instancia de una escena), effectStart (segundo de la instancia en que empezó un efecto, o null), v111
 */
export function initV1117(ctx) {
  const { MOD } = ctx;
  const isExec = () => !!ctx.isExecutor();
  const note = (kind, data) => { try { ctx.net?.()?.request?.("dg.combat", { ...data, op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const fail = (where) => (err) => { ctx.addEvent({ type: "error", where, msg: err.message })?.catch?.(() => {}); };
  const sceneOf = (combat) => combat?.scene ?? game.scenes.get(combat?._source?.scene) ?? null;
  const ours = (combat) => !!combat?.getFlag?.(MOD, "encounter") || inDungeon(sceneOf(combat));

  /* ---------------- 6: reloj del mundo ---------------- */
  let worldTimeAt = null;
  /** En todos los navegadores: quien pasa el turno es quien mueve el reloj. */
  function worldClockHooks() {
    for (const h of ["combatTurn", "combatRound"]) Hooks.on(h, (combat, data, options) => { if (ours(combat)) V.freezeWorldTime(options); });
    Hooks.on("preUpdateCombat", (combat, changes, options) => { if (ours(combat)) V.freezeWorldTime(options); });
  }
  /** Un conjuro que se apoya en una concentración que ya no está viva puede irse cuando quiera. */
  function orphan(effect) {
    const ref = V.itemRef(effect.origin), concOf = effect.flags?.[MOD]?.concOf;
    const caster = ref ? game.actors.get(ref.actorId) : null;
    if (effect.statuses?.has?.("concentrating") || !caster) return false;
    const item = caster.items?.get?.(ref.itemId);
    if (!concOf && !item?.system?.properties?.has?.("concentration")) return false;
    return !list(caster.effects).some((e) => e.statuses?.has?.("concentrating") && (concOf ? e.uuid === concOf : String(e.origin ?? "").startsWith(item.uuid)));
  }
  function onPreDeleteEffect(effect, options) {
    try {
      if (!isExec() || options?.[MOD] || worldTimeAt === null || effect.parent?.documentName !== "Actor") return undefined;
      const scene = dungeonSceneOfActor(effect.parent, game.scenes);
      if (!scene) return undefined;
      // Si para Foundry aún no ha vencido, lo quita una regla o una persona: adelante.
      if (Number(effect.duration?.remaining) > 0) return undefined;
      const start = ctx.effectStart(effect);
      const keep = V.keepFromWorldClock({ durationSeconds: V118.effectDurationSeconds(effect.duration ?? {}), elapsed: start === null ? null : ctx.clockOf(scene) - start, sinceWorldTimeMs: Date.now() - worldTimeAt, orphan: orphan(effect) });
      if (!keep) return undefined;
      ctx.addEvent({ type: "effect-kept", actor: effect.parent.name, effect: effect.name, why: "el reloj del mundo avanzó por otro combate: aún le queda tiempo" })?.catch?.(() => {});
      return false;
    } catch (err) { return undefined; }
  }

  /* ---------------- 4: regiones de conjuro ---------------- */
  const sourceItem = (region) => { const r = V.regionSource(region?.flags); return r ? game.actors.get(r.actorId)?.items?.get?.(r.itemId) ?? null : null; };
  /** ¿La lleva el módulo con sus propias reglas? Entonces los comportamientos de la región de dnd5e sobran. */
  const managed = (region) => isSpiritGuardians(sourceItem(region));
  function regionOf(effect, scene) { const id = V.regionOfEffect(effect?.origin); return id ? scene?.regions?.get?.(id) ?? null : null; }

  function onPreCreateEffect(effect) {
    try {
      if (!V.regionOfEffect(effect?.origin) || effect.parent?.documentName !== "Actor") return undefined;
      const scene = dungeonSceneOfActor(effect.parent, game.scenes);
      return scene && managed(regionOf(effect, scene)) ? false : undefined;
    } catch (err) { return undefined; }
  }
  async function clearRegionEffects(scene, region) {
    for (const t of scene.tokens) {
      const ids = list(t.actor?.effects).filter((e) => V.regionOfEffect(e.origin) === region.id).map((e) => e.id);
      if (ids.length) await t.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v1117: "region" } }).catch(() => {});
    }
  }
  async function muteRegion(region) {
    if (!managed(region)) return;
    const ids = list(region.behaviors).map((b) => b.id);
    if (ids.length) await region.deleteEmbeddedDocuments("RegionBehavior", ids).catch(() => {});
    await clearRegionEffects(region.parent, region);
    await ctx.addEvent({ type: "region-muted", spell: sourceItem(region)?.name ?? null, behaviors: ids.length, why: "el módulo lleva las reglas de este conjuro" });
  }
  /** Fin de una concentración: fuera las regiones de ese conjuro y lo que hayan puesto. */
  async function endRegions(actor, itemId) {
    const scene = dungeonSceneOfActor(actor, game.scenes);
    if (!scene || !itemId) return;
    const mine = list(scene.regions).filter((r) => { const s = V.regionSource(r.flags); return s?.actorId === actor.id && s.itemId === itemId; });
    for (const r of mine) {
      await r.delete().catch(() => {});
      await clearRegionEffects(scene, r);
    }
    if (mine.length) await ctx.addEvent({ type: "region-ended", pc: actor.name, spell: actor.items?.get?.(itemId)?.name ?? null, removed: mine.length, why: "termina la concentración" });
  }

  /* ---------------- 9 y 18: rasgos de un turno ---------------- */
  async function onFeatureEffect(effect) {
    const actor = effect.parent;
    if (actor?.documentName !== "Actor" || actor.type !== "character" || effect.flags?.[MOD]?.untilTurnEnd || effect.flags?.[MOD]?.edge) return;
    const ref = V.itemRef(effect.origin);
    if (ref?.actorId !== actor.id) return;
    const item = actor.items.get(ref.itemId), tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent));
    if (!item || !tok) return;
    const f = V.turnFeature(describe(item)), d = effect.duration ?? {};
    if (!f.untilTurnEnd) return;
    // v1.1.18 (#2): sin duración, Foundry 14 da `value: Infinity`; `Number(value) > 0` lo tomaba por una duración propia.
    if (hasOwnDuration(d)) { await ctx.addEvent({ type: "turn-feature-skip", pc: actor.name, item: item.name, effect: effect.name, why: "el efecto trae su propia duración" }); return; }
    const old = list(actor.effects).filter((e) => e.id !== effect.id && e.name === effect.name && e.origin === effect.origin).map((e) => e.id);
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old, { [MOD]: { v1117: "repetido" } }).catch(() => {});
    await actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: effect.id, [`flags.${MOD}.untilTurnEnd`]: true }], { [MOD]: { v1117: "turno" } });
    if (f.selfAdvantage && ctx.combatOfToken(tok)) {
      await ctx.v111()?.addMark(tok, tok, { mode: "advantage", on: "attack", by: "any", uses: 1, until: { event: "turnEnd", of: "self", first: "this" } }, item.name, item.img ?? "icons/svg/target.svg");
    }
    await ctx.addEvent({ type: "turn-feature", pc: actor.name, item: item.name, effect: effect.name, advantage: f.selfAdvantage, until: "fin del turno" });
  }
  async function clearTurnEffects(tok, why) {
    const actor = tok?.actor, es = list(actor?.effects).filter((e) => e.flags?.[MOD]?.untilTurnEnd);
    if (!es.length) return;
    await actor.deleteEmbeddedDocuments("ActiveEffect", es.map((e) => e.id), { [MOD]: { v1117: "turno" } }).catch(() => {});
    await ctx.addEvent({ type: "effect-expired", actor: tok.name, effect: es.map((e) => e.name).join(", "), why });
  }

  /** Antes de usarlo: solo en tu turno de un combate y, si el rasgo lo pide, sin haberte movido. Devuelve el motivo para pararlo. */
  function turnFeatureBlock(activity) {
    const item = itemOf(activity), actor = activity?.actor ?? item?.actor;
    if (item?.type !== "feat" || !V.turnFeature(describe(item)).notMoved) return null;
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)), combat = tok ? ctx.combatOfToken(tok) : null;
    if (!combat?.started || combat.combatant?.tokenId !== tok.id) return "solo se puede usar en tu turno de combate";
    const eco = P.currentEconomy(combat.combatant.getFlag?.(MOD, "economy"), { turnKey: ctx.turnKey(combat), isTurn: true });
    return Number(eco?.moveFt) > 0 ? "ya te has movido en este turno" : null;
  }

  /* ---------------- 13: Preservar vida ---------------- */
  const RANGE_FT = 30;
  const poolOf = (actor) => 5 * classLevel(actor, "cleric");
  /** Criaturas que pueden recibir: los PJ de la escena a 30 ft (y quien lo usa). */
  function preserveRows(actor) {
    const me = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent));
    if (!me) return [];
    return list(me.parent.tokens).filter((t) => t.actor && ctx.isPC(t) && !t.hidden && (t.id === me.id || (ctx.tokenDistFt(me.parent, me, t) ?? 999) <= RANGE_FT + 0.01)).map((t) => {
      const hp = t.actor.system?.attributes?.hp ?? {};
      return { id: t.id, name: t.name, ...V.preserveRow({ hp: hp.value, max: hp.max, dead: ctx.isDead(t.actor) }) };
    });
  }
  const given = (rows) => Object.fromEntries(rows.map((r) => [r.id, 0]));
  const spent = (g) => Object.values(g).reduce((s, n) => s + n, 0);

  function preserveHtml(pool, rows) {
    const line = (r) => `<tr data-dg-row="${esc(r.id)}"><td><b>${esc(r.name)}</b></td><td>${r.hp} / ${r.max}</td><td>${r.missing}</td><td>${r.cap || "—"}</td>
      <td style="white-space:nowrap">${r.cap ? `<button type="button" data-dg-op="minus" aria-label="Quitar 1 a ${esc(r.name)}" style="width:2.2em;display:inline-block">−</button>
      <b data-dg-n style="display:inline-block;min-width:2em;text-align:center">0</b>
      <button type="button" data-dg-op="plus" aria-label="Dar 1 a ${esc(r.name)}" style="width:2.2em;display:inline-block">+</button>
      <button type="button" data-dg-op="max" aria-label="Dar el máximo a ${esc(r.name)}" style="width:3.5em;display:inline-block">Máx.</button>` : "<i>no está ensangrentado</i>"}</td></tr>`;
    return `<div data-dg-preserve><p>Puntos por repartir: <b data-dg-left>${pool}</b> de ${pool}.</p>
      <table><thead><tr><th>Personaje</th><th>PG / máximo</th><th>Le faltan</th><th>Puede recibir</th><th>Dar</th></tr></thead><tbody>${rows.map(line).join("")}</tbody></table>
      <p><i>El rasgo solo cura hasta la mitad del máximo de cada uno.</i></p></div>`;
  }
  /** Engancha los botones de la ventana. `state.given` es el reparto que se enviará. */
  function wirePreserve(root, state) {
    const box = root?.querySelector?.("[data-dg-preserve]");
    if (!box || box.dataset?.dgWired) return;
    if (box.dataset) box.dataset.dgWired = "1";
    const paint = () => {
      const left = state.pool - spent(state.given);
      box.querySelector("[data-dg-left]").textContent = String(left);
      for (const tr of box.querySelectorAll("[data-dg-row]")) {
        const row = state.rows.find((r) => r.id === tr.dataset.dgRow), n = state.given[row.id];
        for (const el of tr.querySelectorAll("[data-dg-n]")) el.textContent = String(n);
        for (const b of tr.querySelectorAll("[data-dg-op]")) b.disabled = b.dataset.dgOp === "minus" ? n <= 0 : left <= 0 || n >= row.cap;
      }
    };
    box.addEventListener("click", (ev) => {
      const b = ev.target?.closest?.("[data-dg-op]");
      if (!b) return;
      ev.preventDefault();
      state.given = V.preserveStep({ pool: state.pool, rows: state.rows, given: state.given, id: b.closest("[data-dg-row]").dataset.dgRow, op: b.dataset.dgOp });
      paint();
    });
    paint();
  }
  async function askPreserve(actor, item) {
    const rows = preserveRows(actor), pool = poolOf(actor);
    if (!rows.some((r) => r.cap > 0)) { ui.notifications.warn(`${item.name}: nadie a ${RANGE_FT} ft está por debajo de la mitad de sus PG. No se ha gastado nada.`); return null; }
    const state = { pool, rows, given: given(rows) };
    const ok = await foundry.applications.api.DialogV2.wait({ window: { title: item.name }, rejectClose: false, content: preserveHtml(pool, rows),
      render: (ev, dlg) => wirePreserve(dlg?.element ?? ev?.target?.element ?? null, state),
      buttons: [{ action: "ok", label: "Curar", default: true }, { action: "cancel", label: "Cancelar" }] }).catch(() => null);
    return ok === "ok" && spent(state.given) > 0 ? state.given : null;
  }
  const sharing = new Set(), open = new Set();
  async function usePreserve(activity, actor, item) {
    if (open.has(actor.id)) return;
    open.add(actor.id);
    try {
      const g = await askPreserve(actor, item);
      if (!g) return;
      sharing.add(activity.uuid);
      // Gasta la acción y el uso como siempre, pero sin la tirada de curación de la ficha.
      const used = await activity.use({ subsequentActions: false }, { configure: false }, {});
      if (!used) return;
      const r = await ctx.net()?.request?.("dg.combat", { op: "preserve-life", actorUuid: actor.uuid, itemId: item.id, messageId: used.message?.id ?? foundry.utils.randomID(), given: g }, 15000);
      if (!r?.ok) ui.notifications.warn(`${item.name}: no se pudo aplicar (${r?.why ?? "sin respuesta"}).`);
    } catch (err) {
      console.error(`${MOD} | Preservar vida`, err);
      ui.notifications.error(`${item.name}: ${err.message}`);
    } finally { open.delete(actor.id); sharing.delete(activity.uuid); }
  }
  const served = new Set();
  async function handlePreserve(user, data) {
    const actor = await fromUuid(data.actorUuid ?? "").catch(() => null), item = actor?.items?.get?.(data.itemId);
    if (actor?.type !== "character" || !actor.testUserPermission?.(user, "OWNER") || !item || !V.isPreserveLife(describe(item))) return { ok: false, why: "petición no válida" };
    if (!data.messageId || served.has(data.messageId)) return { ok: false, why: "ya aplicado" };
    served.add(data.messageId);
    const rows = preserveRows(actor), done = V.preserveApply({ pool: poolOf(actor), rows, given: data.given });
    const scene = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent))?.parent ?? null, out = [];
    for (const { id, heal } of done) {
      const t = scene?.tokens.get(id), before = ctx.hpOf(t).value;
      await t.actor.applyDamage([{ value: heal, type: "healing", properties: new Set() }]);
      out.push({ name: t.name, heal, before, after: ctx.hpOf(t).value });
    }
    await ctx.addEvent({ type: "pc-heal-applied", pc: actor.name, item: item.name, pool: poolOf(actor), targets: out.map((x) => `${x.name}: +${x.heal} (${x.before} → ${x.after})`) });
    if (out.length) await ctx.say(scene, `<p><i>${esc(actor.name)} usa ${esc(item.name)}: ${out.map((x) => `<b>${esc(x.name)}</b> +${x.heal} PG (${x.before} → ${x.after})`).join("; ")}.</i></p>`);
    return { ok: true, healed: out.length };
  }

  /* ---------------- hooks ---------------- */

  /** Navegador del jugador, antes que la munición y la economía: si se para aquí, no se gasta nada. */
  function clientInitFirst() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preUseActivity", (activity) => {
      try {
        const item = itemOf(activity), actor = activity?.actor ?? item?.actor;
        if (actor?.type !== "character" || !actor.isOwner || !dungeonSceneOfActor(actor, game.scenes)) return undefined;
        const why = turnFeatureBlock(activity);
        if (why) {
          ui.notifications.warn(`${item.name}: ${why}. No se ha gastado nada.`);
          note("feature-denied", { pc: actor.name, item: item.name, why });
          return false;
        }
        if (activity.type === "heal" && V.isPreserveLife(describe(item)) && !sharing.has(activity.uuid)) { usePreserve(activity, actor, item); return false; }
      } catch (err) { console.warn(`${MOD} | v1.1.17 antes de usar`, err); }
      return undefined;
    });
  }
  function executorHooks() {
    worldClockHooks();
    Hooks.on("updateWorldTime", () => { worldTimeAt = Date.now(); });
    Hooks.on("preDeleteActiveEffect", (effect, options) => onPreDeleteEffect(effect, options));
    Hooks.on("preCreateActiveEffect", (effect) => onPreCreateEffect(effect));
    Hooks.on("createRegion", (region) => { if (isExec() && inDungeon(region?.parent)) muteRegion(region).catch(fail("region-mute")); });
    Hooks.on("createActiveEffect", (effect, options) => { if (isExec() && !options?.[MOD]) onFeatureEffect(effect).catch(fail("turn-feature")); });
    Hooks.on("deleteActiveEffect", (effect) => {
      if (!isExec() || !effect.statuses?.has?.("concentrating") || effect.parent?.documentName !== "Actor") return;
      endRegions(effect.parent, effect.flags?.dnd5e?.item?.id ?? V.itemRef(effect.origin)?.itemId ?? null).catch(fail("region-end"));
    });
    Hooks.on("combatTurnChange", (combat, prior) => {
      if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
      const id = prior?.tokenId ?? combat.combatants.get(prior?.combatantId)?.tokenId;
      if (id) clearTurnEffects(sceneOf(combat)?.tokens.get(id), "fin de su turno").catch(fail("turn-feature-end"));
    });
    Hooks.on("deleteCombat", (combat) => {
      if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
      for (const c of list(combat.combatants)) clearTurnEffects(sceneOf(combat)?.tokens.get(c.tokenId), "termina el combate").catch(fail("turn-feature-end"));
    });
  }

  return { clientInitFirst, executorHooks, handlePreserve, preserveRows, wirePreserve, preserveHtml, turnFeatureBlock, endRegions, muteRegion };
}
