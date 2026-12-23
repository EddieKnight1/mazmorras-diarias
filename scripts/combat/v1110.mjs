// v1.1.10 (backlog claude/backlog-1.1.10.md): reglas 2024 de rasgos de monje (#6 Uncanny Metabolism, #16 Open Hand
// Technique) y revisión de la ficha al entrar (#19).
//
// Quién hace qué:
//  - ejecutor: al tirar la iniciativa automática de un PJ, ofrece Uncanny Metabolism (pregunta con plazo) si puede usarlo;
//    al llegar a la mazmorra, revisa la ficha y avisa a los GM de datos mal importados (`dg-sheet-warnings`);
//  - cliente del jugador: lanza Uncanny Metabolism si acepta; bloquea usarlo desde la ficha en otro momento; bloquea Open
//    Hand Technique sin un golpe de Flurry of Blows en su turno.
// Correlación: la oferta, por combate + combatiente; el uso desde la oferta, por la actividad (bypass de 30 s).

import * as V1110 from "../rules/v1110.mjs";
import * as V1111 from "../rules/v1111.mjs"; // v1.1.11 (#9, #15)
import * as V1121 from "../rules/v1121.mjs"; // v1.1.21 (#10)
import { inDungeon } from "../dungeon/scope.mjs";
import { ownerUserOf } from "./prompt.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * @param {{ MOD: string, addEvent: Function, say: Function, isExecutor: Function, combatApi: Function, net: Function,
 *   turnKey: Function }} ctx
 */
export function initV1110(ctx) {
  const { MOD } = ctx;
  const itemOf = (activity) => activity?.item ?? activity?.parent?.parent ?? null;
  const note = (kind, data) => { try { ctx.net?.()?.request?.("dg.combat", { ...(data ?? {}), op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const featureOf = (actor, kind) => list(actor?.items).find((i) => V1110.featureKind({ identifier: i.system?.identifier ?? "", name: i.name }) === kind) ?? null;
  const usesLeft = (item) => {
    const max = Number(item?.system?.uses?.max) || 0;
    return max > 0 ? max - (Number(item.system?.uses?.spent) || 0) : null;
  };

  /* ======================= 6: Uncanny Metabolism (regla 2024: al tirar la iniciativa) ======================= */
  const offerBypass = new Map(); // activity.uuid → ms (uso lanzado desde la oferta)

  /** Ejecutor: tras la iniciativa automática de los PJ, ofrece Uncanny Metabolism a quien pueda usarlo. Sin esperar. */
  async function offerAtInitiative(combat, combatants) {
    if (!ctx.isExecutor?.()) return;
    for (const cbt of combatants ?? []) {
      try {
        const actor = cbt?.actor;
        if (!actor || actor.type !== "character") continue;
        const um = featureOf(actor, "uncanny-metabolism");
        if (!um) continue;
        const focus = featureOf(actor, "focus");
        const d = V1110.uncannyOffer({ featureLeft: usesLeft(um), focusSpent: Number(focus?.system?.uses?.spent) || 0, hpMissing: (Number(actor.system?.attributes?.hp?.max) || 0) - (Number(actor.system?.attributes?.hp?.value) || 0) });
        if (!d.offer) { ctx.addEvent({ type: "pc-feature-offer", pc: actor.name, feature: um.name, offered: false, why: d.why }); continue; }
        const owner = ownerUserOf(actor, game.users);
        const ans = owner ? await ctx.combatApi?.()?.prompts?.ask?.({ userId: owner.id, kind: "uncanny-metabolism", title: um.name, timeoutMs: 20000,
          html: `<p>Has tirado la iniciativa. ¿Usas <b>${esc(um.name)}</b>?</p><p>Recuperas todos tus puntos de concentración y te curas (dado de Artes marciales + nivel de monje). Solo se puede usar <b>ahora</b> (una vez por descanso largo).</p>`,
          buttons: [{ id: "yes", label: "Usar" }, { id: "no", label: "No" }], data: { actorUuid: actor.uuid, itemId: um.id } }) ?? { answered: false } : { answered: false, why: "sin jugador conectado" };
        ctx.addEvent({ type: "pc-feature-offer", pc: actor.name, feature: um.name, offered: true, answered: !!ans.answered, used: ans.button === "yes" && !!ans.payload?.used, error: ans.payload?.error ?? null });
      } catch (err) { ctx.addEvent({ type: "error", where: "uncanny-offer", msg: err.message }); }
    }
  }

  /** Cliente: el jugador acepta la oferta: se lanza la actividad del rasgo. */
  async function clientUseUncanny(ask, button) {
    if (button !== "yes") return { used: false };
    const actor = await fromUuid(ask.data?.actorUuid).catch(() => null);
    const item = actor?.items?.get(ask.data?.itemId);
    const act = item ? list(item.system?.activities)[0] : null;
    if (!act || !actor?.isOwner) return { used: false, error: "rasgo no disponible" };
    offerBypass.set(act.uuid, Date.now());
    try { const r = await act.use(); return { used: r !== false && r != null }; }
    catch (err) { return { used: false, error: err.message }; }
    finally { setTimeout(() => offerBypass.delete(act.uuid), 30000); }
  }

  /* ======================= 16: Open Hand Technique ======================= */
  const flurryHits = new Map(); // actorId → { turnKey, targets: Set<tokenId> }
  const curTurnKey = (actor) => {
    const c = game.combats.find((x) => x.started && x.getFlag?.(MOD, "encounter") && x.combatants.some((y) => y.actor?.id === actor?.id));
    return c ? { key: ctx.turnKey(c), mine: c.combatant?.actor?.id === actor?.id } : null;
  };
  function onRolledAttack(rolls, data) {
    try {
      const a = data?.subject;
      const item = itemOf(a);
      const actor = a?.actor ?? item?.actor;
      if (game.user.isGM || !actor?.isOwner || actor.type !== "character") return;
      if (V1110.featureKind({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "" }) !== "flurry") return;
      const t = curTurnKey(actor);
      if (!t?.mine) return;
      const prev = flurryHits.get(actor.id);
      const targets = prev?.turnKey === t.key ? prev.targets : new Set();
      for (const tg of game.user?.targets ?? []) targets.add(tg.document?.id ?? tg.id);
      flurryHits.set(actor.id, { turnKey: t.key, targets });
    } catch (err) { /* nada */ }
  }

  /** preUseActivity (cliente): Uncanny Metabolism fuera de la oferta y Open Hand Technique sin Flurry → no. */
  function onPreUse(activity) {
    try {
      if (game.user.isGM) return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || !actor.isOwner) return undefined;
      const token = actor.getActiveTokens?.(true, true)?.find((t) => inDungeon(t.parent)) ?? null;
      if (!token) return undefined;
      const kind = V1110.featureKind({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "" });
      if (kind === "uncanny-metabolism") {
        if (Date.now() - (offerBypass.get(activity.uuid) ?? 0) < 30000) return undefined;
        ui.notifications.warn(`${item.name}: solo se puede usar al tirar la iniciativa (el módulo te lo ofrece entonces). No se gasta nada.`);
        note("feature-denied", { pc: actor.name, item: item.name, why: "solo al tirar la iniciativa (2024)" });
        return false;
      }
      if (kind === "open-hand") {
        const t = curTurnKey(actor);
        const fh = flurryHits.get(actor.id);
        const targets = [...(game.user?.targets ?? [])].map((x) => x.document?.id ?? x.id);
        const v = V1110.openHandAllowed({ inCombat: !!t, myTurn: !!t?.mine, flurryThisTurn: !!t && fh?.turnKey === t.key, flurryTargets: fh?.turnKey === t?.key ? [...fh.targets] : [], targets });
        if (v.ok) return undefined;
        ui.notifications.warn(`${item.name}: ${v.why}. No se gasta nada.`);
        note("feature-denied", { pc: actor.name, item: item.name, activity: activity.name ?? null, why: v.why });
        return false;
      }
    } catch (err) { console.warn(`${MOD} | v1.1.10 preUse`, err); }
    return undefined;
  }

  /* ======================= 19: revisión de la ficha al entrar ======================= */
  /**
   * Resumen de la ficha para `V1110.sheetWarnings` (sin Foundry). Lee los cambios de los efectos de v14
   * (`system.changes`) y de versiones anteriores (`changes`).
   * @param {object} actor
   */
  function sheetSummary(actor) {
    const ids = new Set(list(actor?.items).map((i) => i.id));
    return {
      itemIds: ids,
      items: list(actor?.items).map((i) => ({
        id: i.id, name: i.name, type: i.type, attunement: i.system?.attunement ?? null,
        // v1.1.11 (#9, #15)
        level: Number(i.system?.level) || 0, identifier: i.system?.identifier ?? "", originalName: i.flags?.babele?.originalName ?? "", itemActivation: i.system?.activation?.type ?? "",
        uses: { max: i.system?.uses?.max ?? null, recovery: list(i.system?.uses?.recovery).map((r) => ({ period: r?.period ?? "", type: r?.type ?? "", formula: r?.formula ?? "" })) },
        activities: list(i.system?.activities).map((a) => ({ type: a.type, activation: a.activation?.type ?? "", override: !!a.activation?.override, spellSlot: !!a.consumption?.spellSlot, targets: list(a.consumption?.targets).map((t) => ({ type: t?.type ?? "", target: t?.target ?? "" })),
          effects: list(a.effects).length, damageTypes: list(a.damage?.parts).map((p) => list(p?.types)) })),
        effects: list(i.effects).map((e) => ({ name: e.name, transfer: !!e.transfer, disabled: !!e.disabled, seconds: Number(e.duration?.seconds ?? (e.duration?.units === "seconds" ? e.duration?.value : null)) || null,
          rounds: Number(e.duration?.rounds ?? (e.duration?.units === "rounds" ? e.duration?.value : null)) || null, changes: list(e.changes ?? e.system?.changes).length }))
      }))
    };
  }

  /** Ejecutor (al llegar): avisos de ficha a los GM. No bloquea nada. */
  async function sheetCheck(actor, { run = null } = {}) {
    try {
      const sum = sheetSummary(actor);
      // v1.1.21 (#10): objetos que ha sustituido Cauldron y que aquí no hacen nada: su macro no corre y no traen datos que leer.
      const lost = V1121.lostAutomations(list(actor?.items).map((i) => ({ name: i.name, identifier: i.system?.identifier ?? "", flags: i.flags, effects: list(i.effects).length,
        activities: list(i.system?.activities).map((a) => ({ type: a.type, effects: list(a.effects).length })) })));
      const w = [...lost.slice(0, 8).map((x) => `${x.name}: es la versión de ${x.source === "chris-premades" ? "Cauldron" : x.source}, que funciona con una macro. En la mazmorra no hará nada`), ...V1110.sheetWarnings(sum), ...V1111.sheetWarnings1111(sum)].slice(0, 16); // v1.1.11 (#9, #15)
      if (!w.length) return [];
      await ctx.addEvent({ type: "dg-sheet-warnings", run, actor: actor.name, warnings: w });
      const gms = game.users.filter((u) => u.isGM && u.active && u.id !== game.user.id).map((u) => u.id);
      if (gms.length) await ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, whisper: gms,
        content: `<p><b>Ficha de ${esc(actor.name)}</b> (revisión al entrar):</p><ul>${w.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` }).catch(() => {});
      return w;
    } catch (err) { await ctx.addEvent({ type: "error", where: "sheet-check", msg: err.message }); return []; }
  }

  function clientInit() {
    Hooks.on("dnd5e.preUseActivity", (activity) => onPreUse(activity));
    Hooks.on("dnd5e.rollAttack", (rolls, data) => onRolledAttack(rolls, data));
    ctx.combatApi?.()?.prompts?.onKind?.("uncanny-metabolism", clientUseUncanny);
  }

  return { clientInit, offerAtInitiative, sheetCheck, sheetSummary, onPreUse };
}
