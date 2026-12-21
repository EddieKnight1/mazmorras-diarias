// v1.1.2 – resolución en Foundry de los puntos del backlog 1.1.2 que tienen estado o ventanas:
//   5  usos "una vez por turno" mal importados (se devuelven al empezar el turno del PJ, solo en la mazmorra)
//   15 efectos duplicados (el mismo uso los crea el cliente y Midi en el GM)
//   18 marcas movibles (Hex, Marca del cazador): terminan con el combate
//   25 librarse de Agarrado/Apresado con la acción (ventana al empezar el turno) y repetir la salvación al terminarlo
//   26 Desviar ataques: reacción del módulo al impactar, antes del daño, con Midi y en el plan B; redirigir a 5 ft
// Las reglas puras están en ../rules/v112.mjs (probadas en Node). Aquí: hooks, ventanas y escritura.
//
// Autoridad (regla de trabajo 6): las ventanas son del cliente del jugador (Prompts: dg.ask → respuesta); el ejecutor
// comprueba titularidad, turno, reacción libre y vigencia antes de escribir. Todo deja evento en el log (regla 8).
//
// ctx: { MOD, addEvent, say, isPC, hpOf, isExecutor, combatApi(), v111(), turnKey(c), tokenDistFt(sc,a,b),
//        combatOfToken(t), tokensOfActor(a), extendAiDeadline(id, ms), canSee(sc,a,b) }

import { saveDcOf } from "../rules/v1113.mjs"; // v1.1.13
import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V112 from "../rules/v112.mjs";
import * as V1111 from "../rules/v1111.mjs"; // v1.1.11 (#6)
import * as P from "./pure.mjs";
import { ownerUserOf } from "./prompt.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const textOf = (item) => {
  const bp = item?.flags?.babele?.originalPayload ?? {};
  return `${typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;
};
const docsOf = (set) => (set ? (set.documents ? [...set.documents] : [...set]).map((t) => t?.document ?? t).filter(Boolean) : []);
const INCAP = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified"];
const DAMAGE_ES = { bludgeoning: "contundente", piercing: "perforante", slashing: "cortante" };

export function initV112(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
  const prompts = () => ctx.combatApi()?.prompts ?? null;
  const watchedToken = (actor) => ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;

  /* ======================= 15: efectos duplicados ======================= */

  /** preCreateActiveEffect (cualquier cliente): si el actor ya tiene el efecto del MISMO uso, no se crea otro. */
  function onPreCreateEffect(effect, data) {
    try {
      const actor = effect?.parent;
      if (!actor || actor.documentName !== "Actor" || !watchedToken(actor)) return undefined;
      const stack = data?.flags?.dae?.stackable ?? effect.flags?.dae?.stackable;
      if (stack && !["none", "noneName", "noneNameOnly"].includes(stack)) return undefined;
      const origin = data?.origin ?? effect.origin;
      const dur = data?.duration ?? effect.duration ?? {};
      const key = V112.effectUseKey({ origin, name: data?.name ?? effect.name, startTime: dur.startTime ?? game.time?.worldTime ?? null,
        round: dur.startRound ?? game.combat?.round ?? null, turn: dur.startTurn ?? game.combat?.turn ?? null, workflowId: data?.flags?.["midi-qol"]?.workflowId ?? null });
      if (!key) return undefined;
      const dup = list(actor.effects).find((e) => V112.effectUseKey({ origin: e.origin, name: e.name, startTime: e.duration?.startTime ?? null,
        round: e.duration?.startRound ?? null, turn: e.duration?.startTurn ?? null, workflowId: e.flags?.["midi-qol"]?.workflowId ?? null }) === key);
      if (!dup) return undefined;
      const ev = { type: "effect-dedup", actor: actor.name, effect: data?.name ?? effect.name, origin, by: game.user?.name ?? null, basis: data?.flags?.["midi-qol"]?.workflowId ? "workflow" : "origen + momento" };
      if (isExec()) ctx.addEvent(ev).catch?.(() => {});
      else ctx.net?.()?.request?.("dg.trace", { step: "effect-dedup", ...ev }).catch(() => {});
      return false;
    } catch (err) { return undefined; }
  }

  /* ======================= 5: usos por turno ======================= */

  /** Al empezar el turno de un PJ: devuelve los usos de los rasgos "una vez por turno" mal importados (solo en la mazmorra). */
  async function restorePerTurnUses(actor) {
    const fixed = [];
    for (const item of list(actor?.items)) {
      const u = item.system?.uses;
      const r = V112.perTurnUses({ uses: u, identifier: item.system?.identifier ?? "", text: textOf(item) });
      if (!r?.malformed || !(Number(u?.spent) > 0)) continue;
      await item.update({ "system.uses.spent": 0 }, { [MOD]: { v112: "uses-per-turn" } }).catch(() => {});
      fixed.push(`${item.name} (${r.why})`);
    }
    if (fixed.length) await ctx.addEvent({ type: "uses-per-turn", pc: actor.name, items: fixed, note: "usos devueltos al empezar su turno (rasgo de una vez por turno: el motivo de cada uno va entre paréntesis)" }); // v1.1.4 (#13)
    return fixed;
  }

  /* ======================= 18: marcas movibles al terminar el combate ======================= */

  function movableMarkItem(item) {
    const acts = list(item?.system?.activities);
    const leveled = item?.type === "spell" && Number(item.system?.level) > 0;
    return V112.isMovableMark({ itemType: item?.type, concentration: !!(item?.system?.properties?.has?.("concentration") || item?.system?.duration?.concentration),
      activities: acts.map((a) => ({ consumesSlot: leveled && a?.consumption?.spellSlot !== false })) });
  }
  async function endMovableMarks(scene, why) {
    const ended = [];
    for (const t of scene?.tokens ?? []) {
      if (!t.actor || !ctx.isPC(t)) continue;
      for (const e of list(t.actor.effects)) {
        if (!e.statuses?.has?.("concentrating")) continue;
        const item = t.actor.items.find((i) => e.origin === i.uuid || String(e.origin ?? "").startsWith(`${i.uuid}.`) || e.flags?.dnd5e?.item?.id === i.id);
        if (!item || !movableMarkItem(item)) continue;
        await e.delete().catch(() => {});
        ctx.v111?.()?.forgetChoices?.(e.id);
        ended.push(`${t.name}: ${item.name}`);
      }
    }
    if (ended.length) {
      await ctx.addEvent({ type: "concentration-ended-combat", ended, why, rule: "regla de casa (02/12): las marcas movibles terminan con el combate" });
      await ctx.say(scene, `<p><i>Termina el combate: ${esc(ended.join(", "))} (la marca y su concentración terminan; en el siguiente combate hay que lanzarlo otra vez).</i></p>`);
    }
    return ended;
  }

  /* ======================= Economía de un PJ (reacción y acción) ======================= */

  function pcEconomy(tok) {
    const c = ctx.combatOfToken(tok);
    const cbt = c?.combatants?.find?.((x) => x.tokenId === tok.id) ?? null;
    if (!c || !cbt) return null;
    const isTurn = c.combatant?.id === cbt.id;
    return { combat: c, cbt, isTurn, eco: P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(c), isTurn }) };
  }
  async function spend(tok, field, note) {
    const e = pcEconomy(tok);
    if (!e) return false;
    await e.cbt.setFlag(MOD, "economy", { ...e.eco, [field]: (Number(e.eco[field]) || 0) + 1, ...(note ? { lastNote: note } : {}) });
    return true;
  }

  /* ======================= 25: librarse de estados ======================= */

  function escapeDcOf(actor, effect, status) {
    const v = ctx.v111?.();
    const o = v?.originOf?.(effect) ?? { doc: null, item: null, actor: null };
    const flagDc = Number(effect.flags?.[MOD]?.escapeDc) || null;
    if (flagDc) return { dc: flagDc, source: "datos del efecto", from: o.actor?.name ?? null };
    const actDc = saveDcOf(o.doc).dc; // v1.1.13
    if (actDc && status === "restrained") return { dc: actDc, source: "actividad que lo causó", from: o.actor?.name ?? null };
    const txt = V112.escapeDcFromText(textOf(o.item));
    if (txt) return { dc: txt, source: "texto del rasgo", from: o.actor?.name ?? null };
    if (actDc) return { dc: actDc, source: "actividad que lo causó", from: o.actor?.name ?? null };
    const g = o.actor;
    if (g) {
      // v1.1.14: «escape DC [[lookup @skills.ath.passive]]» (compendio 2024): la CD es el Atletismo pasivo del que agarra.
      const passive = Number(g.system?.skills?.ath?.passive);
      if (passive > 0 && /escape DC \[\[lookup @skills\.ath\.passive/i.test(`${o.item?.flags?.babele?.originalPayload?.description ?? ""} ${o.item?.system?.description?.value ?? ""}`)) return { dc: passive, source: "Atletismo pasivo del agarrador", from: g.name };
      const str = Number(g.system?.abilities?.str?.mod) || 0, prof = Number(g.system?.attributes?.prof) || 2;
      return { dc: 8 + str + prof, source: "8 + Fue + BC del agarrador (sin CD en los datos)", from: g.name, warn: true };
    }
    return { dc: 10, source: "por defecto (sin origen)", from: null, warn: true };
  }

  /** Al empezar el turno de un PJ con Agarrado o Apresado: ventana para gastar la acción y librarse. */
  async function offerEscape(tok) {
    const actor = tok.actor;
    const p = prompts();
    if (!actor || !p) return;
    const opts = [];
    for (const status of V112.ESCAPE_STATUSES) {
      if (!actor.statuses?.has?.(status)) continue;
      // v1.1.13: el Apresado de una petrificación no se quita con la acción: solo con la salvación del final de su turno.
      const mine = list(actor.effects).filter((x) => x.statuses?.has?.(status));
      if (mine.length && mine.every((x) => x.flags?.[MOD]?.followUp)) continue;
      const e = mine.find((x) => !x.flags?.[MOD]?.followUp) ?? null;
      const dc = e ? escapeDcOf(actor, e, status) : { dc: 10, source: "por defecto", from: null, warn: true };
      opts.push({ status, effectId: e?.id ?? null, ...dc });
    }
    if (!opts.length) return;
    const user = ownerUserOf(actor, game.users);
    const sk = actor.system?.skills ?? {};
    const mods = { ath: Number(sk.ath?.total ?? sk.ath?.mod) || 0, acr: Number(sk.acr?.total ?? sk.acr?.mod) || 0 };
    for (const o of V112.escapeOptions(opts, mods)) {
      const ES = { grappled: "Agarrado", restrained: "Apresado" };
      ctx.extendAiDeadline?.(ctx.combatOfToken(tok)?.id, 45000);
      const ans = await p.ask({ userId: user?.id, kind: "escape", title: `Librarte: ${ES[o.status]}`, timeoutMs: 30000,
        html: `<p>Estás <b>${ES[o.status]}</b>${o.from ? ` por <b>${esc(o.from)}</b>` : ""} (CD de escape ${o.dc}). ¿Quieres liberarte? <b>Gasta tu acción.</b></p>`,
        buttons: [...o.checks.map((c) => ({ id: c.skill, label: `Liberarme con ${c.label}` })), { id: "no", label: "Ahora no" }],
        data: { actorUuid: actor.uuid, dc: o.dc } });
      const base = { type: "pc-escape", pc: actor.name, status: o.status, dc: o.dc, dcSource: o.source, from: o.from };
      if (!ans.answered || ans.button === "no" || !ans.payload) {
        await ctx.addEvent({ ...base, decision: ans.answered ? "ahora no" : ans.timedOut ? "sin respuesta" : ans.why ?? "sin jugador" });
        continue;
      }
      // Autoridad: sigue siendo su turno y el estado sigue activo.
      const e = pcEconomy(tok);
      if (!e?.isTurn || !actor.statuses?.has?.(o.status)) { await ctx.addEvent({ ...base, decision: "fuera de plazo", why: "ya no es su turno o el estado terminó" }); continue; }
      const total = Number(ans.payload.total);
      const ok = Number.isFinite(total) && total >= o.dc;
      await spend(tok, "actions", `librarse de ${o.status}`);
      if (ok) {
        const v = ctx.v111?.();
        const eff = o.effectId ? actor.effects.get(o.effectId) : null;
        const grabber = eff ? v?.originOf?.(eff)?.actor : null;
        if (grabber && v?.releaseGrapplesBy) await v.releaseGrapplesBy(grabber, `${actor.name} se libera`, tok.id);
        if (actor.statuses?.has?.(o.status)) await v?.removeStatus?.(actor, o.status, "se libera");
      }
      await ctx.addEvent({ ...base, decision: ans.button, total, success: ok, actionSpent: true });
      await ctx.say(tok.parent, `<p><i>${esc(actor.name)} intenta liberarse (${ans.button === "ath" ? "Atletismo" : "Acrobacias"} ${total} vs CD ${o.dc}): ${ok ? "<b>lo consigue</b>" : "no lo consigue"}. Gasta su acción.</i></p>`);
    }
  }

  /** Al terminar el turno de un PJ: repetir la salvación de los estados que lo permiten (texto o datos), si Midi no lo hace ya. */
  async function offerRepeatSaves(tok) {
    const actor = tok.actor;
    const api = ctx.combatApi();
    if (!actor || !api?.rollPcSave) return;
    const v = ctx.v111?.();
    for (const e of list(actor.effects)) {
      const st = [...(e.statuses ?? [])].filter((x) => !V112.ESCAPE_STATUSES.includes(x) && !["concentrating", "dead"].includes(x));
      if (list(e.changes).some((c) => String(c.key).includes("OverTime"))) continue; // Midi la repite
      if (e.flags?.[MOD]?.followUp || e.flags?.[MOD]?.sleep?.stage === 1) continue; // v1.1.13: ya tiene programada su segunda salvación
      const o = v?.originOf?.(e) ?? {};
      // v1.1.19 (#13, log del 18/12: Aliento debilitador de un dragón dorado): también los efectos sin estado de dnd5e, si los
      // puso una criatura con una salvación que se repite. Antes solo se miraban los que llevaban un estado.
      if (!st.length && (!e.flags?.[MOD]?.applied || o.item?.actor?.type === "character" || o.item?.parent?.type === "character")) continue;
      const dc = saveDcOf(o.doc).dc || Number(e.flags?.[MOD]?.saveDc) || null; // v1.1.13
      const ability = [...(o.doc?.save?.ability ?? [])][0] ?? e.flags?.[MOD]?.saveAbility ?? null;
      if (!dc || !ability || !V112.repeatsSaveFromText(textOf(o.item))) continue;
      const sv = await api.rollPcSave(actor, tok, { ability, dc, what: `${e.name} (repetir la salvación)`, source: null, conditions: st }).catch(() => null);
      const ok = sv?.total !== null && sv?.total !== undefined && sv.total >= dc;
      if (ok) await e.delete().catch(() => {});
      await ctx.addEvent({ type: "pc-repeat-save", pc: actor.name, effect: e.name, statuses: st, ability, dc, total: sv?.total ?? null, by: sv?.by ?? null, success: ok });
      await ctx.say(tok.parent, `<p><i>${esc(actor.name)} repite la salvación contra ${esc(e.name)} (${ability.toUpperCase()} ${sv?.total ?? "?"} vs CD ${dc}): ${ok ? "<b>se libra</b>" : "sigue afectado"}.</i></p>`);
    }
  }

  /** v1.1.17 (#12): lo mismo para una criatura contra el conjuro de un PJ (Inmovilizar persona…). La tira el ejecutor. */
  async function npcRepeatSaves(tok) {
    const actor = tok.actor, v = ctx.v111?.();
    if (ctx.combatApi()?.useMidi?.() || !ctx.isAlive(tok)) return;
    for (const e of list(actor.effects)) {
      const f = e.flags?.[MOD], st = [...(e.statuses ?? [])].filter((x) => !["concentrating", "dead"].includes(x));
      if (!f?.applied || f.followUp || f.sleep) continue; // v1.1.19 (#13): también sin estado de dnd5e
      const { item } = v?.originOf?.(e) ?? {};
      const act = item?.parent?.type === "character" || item?.actor?.type === "character" ? item.system?.activities?.get?.(f.activityId) : null;
      if (act?.type !== "save" || !V112.repeatsSaveFromText(textOf(item))) continue;
      const sv = await ctx.npcSave(actor, tok, act);
      if (sv.success) await v.dropEffects(actor, [e]);
      await ctx.addEvent({ type: "npc-repeat-save", npc: tok.name, effect: e.name, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success });
      await ctx.say(tok.parent, `<p><i>${esc(tok.name)} repite la salvación contra ${esc(item.name)} (${sv.auto ?? `${sv.total} vs CD ${sv.dc ?? "?"}`}): ${sv.success ? "<b>se libra</b>" : "sigue afectado"}.</i></p>`);
    }
  }

  async function onTurnChange(combat, prior, current) {
    if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
    const scene = combat.scene ?? game.scenes.get(combat._source?.scene);
    const prevTok = prior?.tokenId ? scene?.tokens?.get(prior.tokenId) : null;
    if (prevTok?.actor && !ctx.isPC(prevTok)) await npcRepeatSaves(prevTok).catch((err) => ctx.addEvent({ type: "error", where: "v112-npc-repeat-save", msg: err.message })); // v1.1.17 (#12)
    if (prevTok?.actor && ctx.isPC(prevTok)) await offerRepeatSaves(prevTok).catch((err) => ctx.addEvent({ type: "error", where: "v112-repeat-save", msg: err.message }));
    const tok = current?.tokenId ? scene?.tokens?.get(current.tokenId) : null;
    if (!tok?.actor || !ctx.isPC(tok)) return;
    await restorePerTurnUses(tok.actor).catch((err) => ctx.addEvent({ type: "error", where: "v112-uses", msg: err.message }));
    if (S("escapePrompt", true)) offerEscape(tok).catch((err) => ctx.addEvent({ type: "error", where: "v112-escape", msg: err.message }));
  }

  /* ======================= 26: Desviar ataques ======================= */

  function deflectItemOf(actor) {
    for (const item of list(actor?.items)) {
      const d = V112.isDeflect({ identifier: item.system?.identifier ?? "", text: textOf(item) });
      if (d) return { item, ...d };
    }
    return null;
  }
  function monkLevel(actor) { return Number(actor?.classes?.monk?.system?.levels) || Number(actor?.system?.details?.level) || 1; }
  function focusOf(actor, d) {
    // El recurso que gasta la actividad de redirigir (datos) o el rasgo de concentración del monje (identificador).
    for (const a of list(d?.item?.system?.activities)) {
      for (const t of list(a?.consumption?.targets)) {
        if (t?.type === "itemUses" && t.target) { const it = actor.items.get(t.target) ?? actor.items.find((i) => i.system?.identifier === t.target); if (it) return it; }
      }
    }
    return actor.items.find((i) => ["monks-focus", "focus-points", "monk-focus", "ki", "ki-points"].includes(i.system?.identifier)) ?? null;
  }
  const usesLeft = (it) => Math.max(0, (Number(it?.system?.uses?.max) || 0) - (Number(it?.system?.uses?.spent) || 0));
  function activityDamageTypes(activity) {
    const item = activity?.item ?? activity?.parent?.parent ?? null;
    const parts = list(activity?.damage?.parts);
    const types = parts.flatMap((p) => [...(p?.types ?? [])]);
    let untyped = parts.filter((p) => !(p?.types?.size ?? p?.types?.length)).length;
    if (activity?.damage?.includeBase !== false && item?.system?.damage?.base) {
      const bt = [...(item.system.damage.base.types ?? [])];
      types.push(...bt);
      if (!bt.length && (item.system.damage.base.number || item.system.damage.base.custom?.formula)) untyped++;
    }
    // v1.1.11 (#6): partes sin tipo de un ataque con arma → tipo del arma base (o del nombre); log del 13/12 (Daga umbría).
    const f = V1111.fillUntypedDamage({ types, untypedParts: untyped, baseItem: item?.system?.type?.baseItem ?? null, name: `${item?.name ?? ""} ${item?.flags?.babele?.originalName ?? ""}`,
      weaponAttack: item?.type === "weapon" || activity?.attack?.type?.classification === "weapon" });
    return f.types;
  }

  /**
   * Tras un impacto contra un PJ y antes de tirar el daño. Devuelve null o { reduction, … } (la reducción ya tirada).
   * `execId` enlaza la decisión con la tirada de daño (regla de trabajo 5).
   */
  async function deflectOnHit({ attacker, target, activity, crit = false, via = "midi", execId = null }) {
    const actor = target?.actor;
    if (!actor || !ctx.isPC(target) || !S("deflectAttacks", true)) return null;
    const d = deflectItemOf(actor);
    if (!d) return null;
    const e = pcEconomy(target);
    const types = activityDamageTypes(activity);
    const imm = [...(actor.system?.traits?.di?.value ?? [])];
    const off = V112.deflectOffer({ isAttackRoll: activity?.type === "attack", hit: true, damageTypes: types, reactionFree: !e || (Number(e.eco.reaction) || 0) < 1,
      incapacitated: INCAP.some((s) => actor.statuses?.has?.(s)), immune: imm });
    const base = { type: "pc-reaction", feature: d.item.name, pc: actor.name, attacker: attacker?.name ?? null, attack: activity?.item?.name ?? activity?.name ?? null, execId, via, crit };
    if (!off.offer) { await ctx.addEvent({ ...base, offered: false, why: off.why }); return null; }
    const user = ownerUserOf(actor, game.users);
    const dex = Number(actor.system?.abilities?.dex?.mod) || 0, lv = monkLevel(actor);
    const formula = `1d10 + ${dex} + ${lv}`;
    const physEs = types.filter((t) => DAMAGE_ES[t]).map((t) => DAMAGE_ES[t]).join("/");
    if (ctx.combatOfToken(target)) ctx.extendAiDeadline?.(ctx.combatOfToken(target).id, 45000);
    const ans = await prompts()?.ask({ userId: user?.id, kind: "deflect", title: `${d.item.name} (reacción)`, timeoutMs: 20000,
      html: `<p><b>${esc(attacker?.name ?? "Un enemigo")}</b> te impacta con <b>${esc(activity?.item?.name ?? activity?.name ?? "un ataque")}</b> (${esc(physEs)})${crit ? " — <b>crítico</b>" : ""}.</p><p>¿Usas <b>${esc(d.item.name)}</b>? Reduce el daño en ${formula} (gasta tu reacción).</p>`,
      buttons: [{ id: "yes", label: "Desviar" }, { id: "no", label: "No" }], data: { actorUuid: actor.uuid, formula, flavor: d.item.name } }) ?? { answered: false, why: "sin ventanas" };
    if (!ans.answered || ans.button !== "yes" || !Number.isFinite(Number(ans.payload?.total))) {
      await ctx.addEvent({ ...base, offered: true, used: false, decision: ans.answered ? "no" : ans.timedOut ? "sin respuesta" : ans.why ?? "sin jugador" });
      return null;
    }
    // Autoridad: la reacción sigue libre.
    const e2 = pcEconomy(target);
    if (e2 && (Number(e2.eco.reaction) || 0) >= 1) { await ctx.addEvent({ ...base, offered: true, used: false, decision: "reacción ya gastada" }); return null; }
    if (e2) await spend(target, "reaction", d.item.name);
    return { d, reduction: Number(ans.payload.total), formula, base, user, actor, target, attacker };
  }

  /**
   * Aplica la reducción a las partes del daño (antes de las resistencias) y registra. parts: [{ type, value }].
   * Devuelve { parts, before, after }. Si el daño queda en 0, lanza (sin esperar) la ventana de redirigir.
   */
  async function deflectApply(p, parts) {
    const resist = [...(p.actor.system?.traits?.dr?.value ?? [])];
    const res = V112.applyDeflect(parts, p.reduction, { resist });
    await ctx.addEvent({ ...p.base, offered: true, used: true, damageBefore: res.before, reduction: p.reduction, reductionFormula: p.formula, damageAfter: res.after,
      order: "antes de resistencias, PG temporales y concentración" });
    await ctx.say(p.target.parent, `<p><i>${esc(p.actor.name)} desvía el ataque (${esc(p.d.item.name)}): ${res.before} − ${p.reduction} = <b>${res.after}</b>.</i></p>`);
    if (res.after <= 0) offerRedirect(p, parts).catch((err) => ctx.addEvent({ type: "error", where: "v112-redirect", msg: err.message }));
    return res;
  }

  async function offerRedirect(p, parts) {
    const actor = p.actor, scene = p.target.parent;
    const focus = focusOf(actor, p.d);
    const maxFt = Number(S("deflectRedirectFt", 5)) || p.d.redirectFt || 5;
    const selected = null; // la preselección la hace el cliente (Prompts: `preselectFrom`), solo si su objetivo está en la lista
    const cands = scene.tokens.filter((t) => t.actor && t.id !== p.target.id && !t.hidden && !t.actor.statuses?.has?.("dead") && (Number(ctx.hpOf(t).value) || 0) > 0)
      .map((t) => ({ id: t.id, name: t.name, distFt: ctx.tokenDistFt(scene, p.target, t), seen: ctx.canSee ? ctx.canSee(scene, p.target, t).seen : true, self: false }));
    const ro = V112.redirectOptions({ damageAfter: 0, focusLeft: usesLeft(focus), candidates: cands, selectedId: selected, maxFt });
    if (!ro.offer) { await ctx.addEvent({ type: "pc-redirect", pc: actor.name, offered: false, why: ro.why, execId: p.base.execId }); return; }
    const type = V112.redirectType(parts);
    const ans = await prompts()?.ask({ userId: p.user?.id, kind: "redirect", title: "Redirigir el ataque", timeoutMs: 20000,
      html: `<p>El daño ha quedado en 0. ¿Lo rediriges (gasta 1 punto de concentración; te quedan ${usesLeft(focus)})? Elige una criatura a ${maxFt} ft o menos.</p>`,
      buttons: [...ro.list.slice(0, 8).map((c) => ({ id: c.id, label: c.name })), { id: "no", label: "No" }], data: { actorUuid: actor.uuid, preselectFrom: ro.list.map((c) => c.id) } }) ?? { answered: false };
    const chosen = ans.answered ? ro.list.find((c) => c.id === ans.button) : null;
    if (!chosen) { await ctx.addEvent({ type: "pc-redirect", pc: actor.name, offered: true, used: false, decision: ans.answered ? "no" : ans.timedOut ? "sin respuesta" : "sin jugador", execId: p.base.execId }); return; }
    const t = scene.tokens.get(chosen.id);
    if (!t?.actor || usesLeft(focus) < 1) { await ctx.addEvent({ type: "pc-redirect", pc: actor.name, offered: true, used: false, decision: "objetivo o puntos ya no válidos", execId: p.base.execId }); return; }
    await focus.update({ "system.uses.spent": (Number(focus.system?.uses?.spent) || 0) + 1 });
    const dc = 8 + (Number(actor.system?.abilities?.wis?.mod) || 0) + (Number(actor.system?.attributes?.prof) || 2);
    const api = ctx.combatApi();
    const sv = ctx.isPC(t) && api?.rollPcSave
      ? await api.rollPcSave(t.actor, t, { ability: "dex", dc, what: `${p.d.item.name} (redirigir)`, source: p.target }).catch(() => null)
      : await t.actor.rollSavingThrow({ ability: "dex", target: dc }, { configure: false }, { create: true }).then((r) => ({ total: (Array.isArray(r) ? r[0] : r)?.total ?? null })).catch(() => null);
    const saved = sv?.total !== null && sv?.total !== undefined && sv.total >= dc;
    let dmg = 0, before = ctx.hpOf(t).value;
    if (!saved) {
      const sc = actor.system?.scale?.monk ?? {};
      const die = sc["martial-arts"] ?? sc.die ?? null;
      const faces = Number(die?.faces) || Number(String(die?.die ?? die ?? "").replace(/\D/g, "")) || 6;
      const roll = await new Roll(`2d${faces} + ${Number(actor.system?.abilities?.dex?.mod) || 0}`).evaluate();
      await roll.toMessage({ speaker: { alias: actor.name }, flavor: `${p.d.item.name}: redirige el ataque a ${t.name} (${DAMAGE_ES[type] ?? type})` }).catch(() => {});
      dmg = roll.total;
      await t.actor.applyDamage([{ value: dmg, type, properties: new Set() }]);
      if (!ctx.isPC(t) && (Number(ctx.hpOf(t).value) || 0) <= 0) await ctx.markDefeated?.(t).catch?.(() => {});
    }
    await ctx.addEvent({ type: "pc-redirect", pc: actor.name, offered: true, used: true, target: t.name, distFt: Math.round(chosen.distFt), dc, save: sv?.total ?? null, saved, damage: dmg, damageType: type,
      hp: `${before} → ${ctx.hpOf(t).value}`, focusLeft: usesLeft(focus), rule: `a ${maxFt} ft (regla de casa)`, execId: p.base.execId });
    await ctx.say(scene, `<p><i>${esc(actor.name)} redirige el ataque a ${esc(t.name)} (DES ${sv?.total ?? "?"} vs CD ${dc}): ${saved ? "salva" : `<b>${dmg}</b> de daño ${esc(DAMAGE_ES[type] ?? type)}`}.</i></p>`);
  }

  // Con Midi: decisión tras comprobar el impacto (AttackRollComplete) y reducción antes de aplicar (DamageRollComplete).
  const pendingDeflect = new Map(); // workflow id → datos de deflectOnHit
  function registerMidiHooks() {
    Hooks.on("midi-qol.AttackRollComplete", async (wf) => {
      try {
        if (!isExec() || !wf || wf.activity?.type !== "attack" || wf.actor?.type === "character") return;
        for (const tDoc of docsOf(wf.hitTargets)) {
          if (!tDoc?.actor || !ctx.isPC(tDoc) || !inDungeon(tDoc.parent)) continue;
          const p = await deflectOnHit({ attacker: wf.token?.document ?? wf.token, target: tDoc, activity: wf.activity, crit: !!wf.isCritical, via: "midi", execId: `${wf.id}|${tDoc.id}` });
          if (p) pendingDeflect.set(wf.id, p);
        }
      } catch (err) { ctx.addEvent({ type: "error", where: "v112-deflect-midi-hit", msg: err.message }).catch?.(() => {}); }
    });
    Hooks.on("midi-qol.DamageRollComplete", async (wf) => {
      const p = wf?.id ? pendingDeflect.get(wf.id) : null;
      if (!p) return;
      pendingDeflect.delete(wf.id);
      try {
        const rolls = list(wf.damageRolls);
        const parts = rolls.map((r) => ({ type: r.options?.type ?? null, value: Number(r.total) || 0 }));
        const res = await deflectApply(p, parts);
        const R = CONFIG.Dice?.DamageRoll ?? Roll;
        const out = [];
        for (let i = 0; i < rolls.length; i++) {
          if (res.parts[i].value === parts[i].value) { out.push(rolls[i]); continue; }
          const nr = new R(String(res.parts[i].value), {}, { ...(rolls[i].options ?? {}) });
          await nr.evaluate();
          out.push(nr);
        }
        if (typeof wf.setDamageRolls === "function") await wf.setDamageRolls(out);
        else await ctx.addEvent({ type: "error", where: "v112-deflect-midi", msg: "Midi sin setDamageRolls: la reducción no se aplicó" });
      } catch (err) { ctx.addEvent({ type: "error", where: "v112-deflect-midi-damage", msg: err.message }).catch?.(() => {}); }
    });
  }

  /* ======================= Cliente ======================= */

  function clientInit() {
    Hooks.on("preCreateActiveEffect", (effect, data) => onPreCreateEffect(effect, data));
    if (game.modules.get("midi-qol")?.active) {
      Hooks.on("midi-qol.ReactionFilter", (reactions, options, triggerType, uuids) => {
        try {
          for (let i = (reactions?.length ?? 0) - 1; i >= 0; i--) {
            const a = reactions[i];
            const item = a?.item ?? a?.parent?.parent ?? null;
            if (item?.actor && watchedToken(item.actor) && V112.isDeflect({ identifier: item.system?.identifier ?? "", text: textOf(item) })) {
              if (Array.isArray(uuids)) { const k = uuids.indexOf(a.uuid); if (k >= 0) uuids.splice(k, 1); }
              reactions.splice(i, 1);
            }
          }
        } catch (err) { /* nada */ }
        return true;
      });
    }
    const p = prompts();
    if (!p) return;
    // 26: la reducción se tira en el navegador del monje (visible en el chat).
    p.onKind("deflect", async (ask, button) => {
      if (button !== "yes") return null;
      const actor = await fromUuid(ask.data?.actorUuid).catch(() => null);
      if (!actor?.isOwner) return null;
      const roll = await new Roll(ask.data.formula).evaluate();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${ask.data.flavor ?? "Desviar ataques"}: reducción del daño` }).catch(() => {});
      return { total: roll.total, formula: roll.formula };
    });
    p.onKind("redirect", async () => ({ selected: [...(game.user?.targets ?? [])].map((t) => t.document?.id).filter(Boolean)[0] ?? null }));
    // 25: prueba de Atletismo o Acrobacias para liberarse.
    p.onKind("escape", async (ask, button) => {
      if (!["ath", "acr"].includes(button)) return null;
      const actor = await fromUuid(ask.data?.actorUuid).catch(() => null);
      if (!actor?.isOwner) return null;
      const res = await actor.rollSkill({ skill: button, target: ask.data.dc ?? undefined }, {}, { create: true });
      const roll = Array.isArray(res) ? res[0] : res;
      return roll ? { total: roll.total } : null;
    });
  }

  function executorHooks() {
    Hooks.on("combatTurnChange", (combat, prior, current) => { onTurnChange(combat, prior, current).catch((err) => ctx.addEvent({ type: "error", where: "v112-turn", msg: err.message })); });
    // v1.1.8 (backlog 1.1.8 #13, decisión del usuario 09/12 20:48): se retira la regla de casa del 02/12 (las marcas
    // movibles terminaban con el combate). Con las reglas 2024 la concentración dura según el espacio (combat/v118.mjs).
    // `endMovableMarks` queda solo para la macro y las pruebas antiguas.
    registerMidiHooks();
  }

  return { V112, clientInit, executorHooks, onPreCreateEffect, restorePerTurnUses, endMovableMarks, movableMarkItem, deflectOnHit, deflectApply, offerEscape, offerRepeatSaves, deflectItemOf };
}
