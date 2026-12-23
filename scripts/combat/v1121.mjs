// v1.1.21 (claude/backlog-1.1.21.md): lo que necesita Foundry de las reglas de rules/v1121.mjs.
//
//   Pasos feéricos (#1)            navegador del jugador: sus efectos se eligen al lanzar Paso brumoso
//   un ataque, un objetivo (#8)    navegador del jugador: pregunta a quién; el ejecutor resuelve solo los que admite el ataque
//   Golpe de céfiro (#7)           navegador: lanzarlo y ofrecer el golpe; ejecutor: no provocar, 1d8 y 30 ft
//   objetos de Cauldron (#10)      navegador: Maleficio, Marca del cazador y Ataque furtivo sin datos propios; ejecutor: marca y daño
//   pociones de reacción (#4)      ejecutor: efectos añadidos, si el Taller de pociones ofrece la función
//
// Correlación: el golpe va en la tarjeta del ataque (`flags[MOD].zephyr`), que es lo que resuelve el ejecutor. Gastado, queda apuntado
// en el efecto de concentración del conjuro: dura lo mismo que él y sobrevive a una recarga.

import * as V from "../rules/v1121.mjs";
import * as V1117 from "../rules/v1117.mjs";
import * as V1119 from "../rules/v1119.mjs";
import * as P from "./pure.mjs";
import { markUseKind } from "../rules/v118.mjs";
import { cardData } from "../rules/v1115.mjs";
import { rollKindOf } from "../rules/v113.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const itemOf = (a) => a?.item ?? a?.parent?.parent ?? null;
const describe = (i) => ({ identifier: i?.system?.identifier ?? "", name: i?.name ?? "", originalName: i?.flags?.babele?.originalName ?? "" });

/**
 * @param {object} ctx  MOD, S, addEvent, say, net, isPC, isAlive, isExecutor, turnKey, combatOfToken, tokensOfActor, tokenDistFt, v111, v114,
 *   attackEdge(attackerTok, targetTok, activity) → { disadvantage, why }, classLevel(actor, id), hasAssassinate(actor)
 */
export function initV1121(ctx) {
  const { MOD } = ctx;
  const request = (op, data, ms = 15000) => { try { return ctx.net?.()?.request?.("dg.combat", { ...data, op }, ms) ?? Promise.resolve(null); } catch (err) { return Promise.resolve(null); } };
  const note = (kind, data) => { request("pc-note", { ...data, kind }, 10000)?.catch?.(() => {}); };
  const targetsNow = () => [...(game.user?.targets ?? [])].map((t) => t.document ?? t);
  const dialog = (o) => foundry.applications.api.DialogV2.wait({ rejectClose: false, ...o });
  function mine(activity) {
    if (game.user.isGM || !activity) return null;
    const item = itemOf(activity), actor = activity.actor ?? item?.actor;
    if (!item || actor?.type !== "character" || !actor.isOwner || !dungeonSceneOfActor(actor, game.scenes)) return null;
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;
    return tok ? { actor, item, tok } : null;
  }
  /** Turno del PJ en un combate empezado: { combat, cbt, eco, isTurn } o null. */
  function turnOf(tok) {
    const combat = tok ? ctx.combatOfToken(tok) : null, cbt = combat?.started ? list(combat.combatants).find((c) => c.tokenId === tok.id) : null;
    if (!cbt) return null;
    const isTurn = combat.combatant?.id === cbt.id;
    return { combat, cbt, isTurn, eco: P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(combat), isTurn }) };
  }
  const relaunched = new Map(); // uuid de la actividad → pasos ya contestados en este uso
  async function relaunch(activity, step) {
    const done = relaunched.get(activity.uuid) ?? new Set();
    done.add(step);
    relaunched.set(activity.uuid, done);
    const live = (activity.actor ?? itemOf(activity)?.actor)?.items?.get?.(itemOf(activity)?.id)?.system?.activities?.get?.(activity.id) ?? activity;
    try { return await live.use(); } finally { done.delete(step); if (!done.size) relaunched.delete(activity.uuid); }
  }
  const answered = (activity, step) => !!relaunched.get(activity.uuid)?.has(step);
  const later = (p, where) => { Promise.resolve(p).catch((err) => console.error(`${MOD} | ${where}`, err)); };

  /* ================================ 1: Pasos feéricos ================================ */

  const usesLeft = (i) => { const u = i?.system?.uses; return Number(u?.max) > 0 ? Math.max(0, Number(u.max) - (Number(u.spent) || 0)) : null; };
  /** Lanzamientos de Paso brumoso que tiene, primero los que no gastan espacio. */
  function mistySteps(actor) {
    const slots = Object.entries(actor.system?.spells ?? {}).some(([k, s]) => (/^spell[2-9]$/.test(k) || (k === "pact" && Number(s?.level) >= 2)) && Number(s?.value) > 0);
    const out = [];
    for (const i of list(actor.items)) for (const a of list(i.system?.activities)) {
      if (!V.isMistyStep({ ...describe(i), name: `${i.name} ${a.name ?? ""}` }) || V.stepRider({ activityName: a.name })) continue;
      const left = usesLeft(i);
      if (left === 0 && !(i.type === "spell" && a.consumption?.spellSlot && slots)) continue;
      if (left === null && i.type === "spell" && Number(i.system?.level) > 0 && a.consumption?.spellSlot && !slots) continue;
      out.push({ activity: a, item: i, free: left > 0 });
      break;
    }
    return out.sort((a, b) => Number(b.free) - Number(a.free));
  }
  const ridersOf = (actor) => list(actor.items).flatMap((i) => list(i.system?.activities).filter((a) => V.stepRider({ activityName: a.name })).map((a) => ({ item: i, activity: a, id: V.stepRider({ activityName: a.name }) })));

  function onPreUseStep(activity) {
    const m = mine(activity), rider = m ? V.stepRider({ activityName: activity.name }) : null;
    if (!rider) return undefined;
    const t = turnOf(m.tok), chk = V.stepRiderCheck({ inTurn: !!t?.isTurn, cast: !!t?.eco.mistyCast, used: !!t?.eco.stepRiderUsed });
    if (chk.ok) return undefined;
    note("use-cancelled", { pc: m.actor.name, item: `${m.item.name}: ${activity.name}`, why: chk.why });
    const casts = chk.code === "no-cast" ? mistySteps(m.actor) : [];
    if (!casts.length) { ui.notifications.warn(`${activity.name}: ${chk.why}. No se ha gastado nada.`); return false; }
    const c = casts[0], left = usesLeft(c.item);
    later(dialog({ window: { title: activity.name },
      content: `<p><b>${esc(activity.name)}</b> ${esc(chk.why)}.</p><p>¿Lanzas ahora <b>${esc(c.item.name)}</b>${left ? ` (te quedan ${left} usos)` : ""}? Gasta tu acción adicional. Después podrás elegir el efecto.</p>`,
      buttons: [{ action: "cast", label: "Lanzarlo", default: true }, { action: "cancel", label: "Cancelar" }] })
      .then((r) => (r === "cast" ? c.activity.use() : null)), "Pasos feéricos");
    return false;
  }
  /** Tras lanzar Paso brumoso: se ofrece el efecto. Paso provocador afecta a los que están a 5 ft del sitio que deja: se elige antes de moverse. */
  async function offerStepRider(activity) {
    const m = mine(activity);
    if (!m || V.stepRider({ activityName: activity.name }) || !V.isMistyStep({ ...describe(m.item), name: `${m.item.name} ${activity.name ?? ""}` })) return null;
    const t = turnOf(m.tok), riders = ridersOf(m.actor);
    if (!t?.isTurn || !riders.length) return null;
    const pick = await dialog({ window: { title: m.item.name }, content: "<p>¿Qué efecto añades a este Paso brumoso? Elígelo <b>antes de mover el token</b>.</p>",
      buttons: [...riders.map((r, i) => ({ action: `r${i}`, label: r.activity.name })), { action: "none", label: "Ninguno", default: true }] });
    const r = /^r\d+$/.test(String(pick ?? "")) ? riders[Number(String(pick).slice(1))] : null;
    if (!r) return null;
    if (r.id === "taunting" || r.id === "dreadful") {
      const near = m.tok.parent.tokens.filter((x) => x.actor && !ctx.isPC(x) && !x.hidden && ctx.isAlive(x) && x.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE && ctx.tokenDistFt(m.tok.parent, m.tok, x) <= 5.01);
      if (!near.length) { ui.notifications.info(`${r.activity.name}: no hay enemigos a 5 ft. No se usa.`); return null; }
      ctx.setTargets(near.map((x) => x.id));
    }
    await r.activity.use();
    return r.id;
  }
  function onPostUseStep(activity) {
    const m = mine(activity);
    if (!m) return;
    if (V.stepRider({ activityName: activity.name })) return; // lo apunta la economía, en la misma escritura (combat/index.mjs)
    // Después de que la economía apunte el lanzamiento.
    setTimeout(() => later(offerStepRider(activity), "Pasos feéricos"), 50);
  }

  /* ================================ 8: un ataque, un objetivo ================================ */

  const capOf = (activity, item) => V.attackTargetCap({ template: activity?.target?.template?.type ?? "", count: activity?.target?.affects?.count ?? item?.system?.target?.affects?.count ?? null, affects: activity?.target?.affects?.type ?? "" });
  const rangeOf = (activity, item) => { const r = activity.range?.override ? activity.range : item.system?.range ?? {}, a = activity.range ?? {}; return Math.max(Number(r.reach) || 0, Number(r.long) || 0, Number(r.value) || 0, Number(a.reach) || 0, Number(a.long) || 0, Number(a.value) || 0) || 5; };

  function onPreUseTargets(activity) {
    if (activity?.type !== "attack" || answered(activity, "target")) return undefined;
    const m = mine(activity);
    if (!m) return undefined;
    const ts = targetsNow().filter((t) => t.parent?.id === m.tok.parent.id && t.actor), cap = capOf(activity, m.item);
    if (ts.length <= cap || cap > 1) return undefined; // con varios objetivos permitidos, el exceso lo recorta el ejecutor
    const far = rangeOf(activity, m.item), rows = ts.map((t) => ({ t, d: Math.round(ctx.tokenDistFt(m.tok.parent, m.tok, t)) }));
    const reach = rows.filter((r) => ctx.isAlive(r.t) && r.d <= far + 0.01).sort((a, b) => a.d - b.d);
    const go = async (id) => {
      if (!ctx.setTargets([id])) { ui.notifications.warn(`${m.item.name}: marca solo a quien atacas (tecla T). No se ha gastado nada.`); return; }
      await relaunch(activity, "target");
    };
    if (reach.length === 1) {
      ui.notifications.info(`${m.item.name}: un ataque, un objetivo. Atacas a ${reach[0].t.name}, el único a tu alcance.`);
      later(new Promise((r) => setTimeout(r, 0)).then(() => go(reach[0].t.id)), "objetivo del ataque");
      return false;
    }
    if (!reach.length) { ui.notifications.warn(`${m.item.name}: has marcado ${ts.length} objetivos y ninguno está a tu alcance. No se ha gastado nada.`); return false; }
    later(dialog({ window: { title: `${m.item.name}: ¿a quién atacas?` }, content: `<p>Has marcado ${ts.length} objetivos y este ataque solo afecta a uno.</p>`,
      buttons: [...reach.slice(0, 8).map((r, i) => ({ action: r.t.id, label: `${r.t.name} (${r.d} ft)`, default: i === 0 })), { action: "cancel", label: "Cancelar" }] })
      .then((id) => { note("target-choice", { pc: m.actor.name, item: m.item.name, marked: ts.map((t) => t.name), chosen: ts.find((t) => t.id === id)?.name ?? null }); return ts.some((t) => t.id === id) ? go(id) : null; }), "objetivo del ataque");
    return false;
  }
  /** Ejecutor: objetivos que cuentan en la tarjeta de un ataque o de su daño. */
  function limitTargets(activity, targets, { pc = null, what = "ataque" } = {}) {
    const cap = capOf(activity, itemOf(activity));
    if (activity?.type !== "attack" || targets.length <= cap) return targets;
    const kept = targets.slice(0, cap);
    ctx.addEvent({ type: "pc-attack-extra-target", pc, item: itemOf(activity)?.name ?? null, what, kept: kept.map((t) => t.name), dropped: targets.slice(cap).map((t) => t.name) })?.catch?.(() => {});
    return kept;
  }

  /* ================================ 7: Golpe de céfiro ================================ */

  /** Concentración viva en Golpe de céfiro: { effect, spent, item } o null. */
  function zephyrOf(actor) {
    for (const e of list(actor?.effects)) {
      if (!e.statuses?.has?.("concentrating") || e.disabled) continue;
      const id = String(e.origin ?? "").match(/Item\.([^.]+)/)?.[1] ?? e.flags?.dnd5e?.item?.id ?? null, item = id ? actor.items?.get?.(id) : null;
      if (item && V.isZephyr(describe(item))) return { effect: e, item, spent: !!e.flags?.[MOD]?.zephyrSpent };
    }
    return null;
  }
  /** Ejecutor: motivo por el que moverse no provoca, o null. */
  const noProvoke = (tok) => { const z = zephyrOf(tok?.actor); return z ? z.item.name : null; };

  const decided = new Map(); // uuid de la actividad → { at, yes, done }: respuesta que vale si otra ventana (cobertura, economía) relanza el mismo uso
  const armed = new Map(); // uuid de la actividad → { at, actorId }: ataque que lleva el golpe
  const isArmed = (activity) => { const a = armed.get(activity?.uuid); return !!a && Date.now() - a.at < 120000; };

  /** Lanzarlo: ni daño ni objetivo. Con el conjuro activo, no se lanza otra vez. */
  function onPreUseZephyr(activity, usage) {
    const m = mine(activity);
    if (!m || !V.isZephyr(describe(m.item))) return undefined;
    if (zephyrOf(m.actor)) {
      ui.notifications.info(`${m.item.name}: ya lo tienes activo. ${zephyrOf(m.actor).spent ? "Ya has gastado el golpe; tu movimiento sigue sin provocar." : "La ventaja y el 1d8 se ofrecen al atacar con un arma."} No se ha gastado nada.`);
      note("use-cancelled", { pc: m.actor.name, item: m.item.name, why: "ya está activo" });
      return false;
    }
    if (usage && typeof usage === "object") usage.subsequentActions = false; // la actividad de la ficha es la del daño: dnd5e la tiraría sola
    return undefined;
  }
  function onPostUseZephyr(activity) {
    const m = mine(activity);
    if (!m || !V.isZephyr(describe(m.item))) return;
    ui.notifications.info(`${m.item.name}: tu movimiento no provoca ataques de oportunidad. Cuando ataques con un arma en tu turno te ofreceré la ventaja.`);
    note("zephyr", { pc: m.actor.name, phase: "lanzado" });
  }
  /** El 1d8 no se tira aparte: va con el golpe. */
  function onPreDamageZephyr(config) {
    const m = mine(config?.subject);
    if (!m || !V.isZephyr(describe(m.item))) return undefined;
    ui.notifications.info(`${m.item.name}: el 1d8 se suma solo al ataque en el que lo uses.`);
    return false;
  }

  /** ¿Le queda un ataque este turno? Si no, no se pregunta nada: la economía lo parará. */
  function canStillAttack(actor, eco) {
    const apa = Math.max(P.attacksPerAction(list(actor.items).filter((i) => i.type === "feat").map((i) => i.system?.identifier ?? "")), list(actor.items).some((i) => i.system?.identifier === "thirsting-blade") ? 2 : 1);
    return eco.actions < 1 + (eco.extraActions || 0) || (eco.attackAction && eco.attacks < apa + (eco.extraAttacks || 0)) || (eco.lightAttack && !eco.lightExtraUsed) || list(eco.grants).some((g) => g.left > 0);
  }
  function onPreUseStrike(activity) {
    if (activity?.type !== "attack") return undefined;
    armed.delete(activity.uuid);
    const d = decided.get(activity.uuid);
    if (d && !d.done && Date.now() - d.at < 30000) { if (d.yes) armed.set(activity.uuid, { at: Date.now() }); return undefined; }
    decided.delete(activity.uuid);
    const m = mine(activity), z = m ? zephyrOf(m.actor) : null;
    if (!z) return undefined;
    const t = turnOf(m.tok), unarmed = m.item.system?.identifier === "unarmed-strike" || (m.item.type !== "spell" && activity.attack?.type?.classification === "unarmed");
    const weapon = V.weaponAttack({ itemType: m.item.type, activityType: activity.type, classification: activity.attack?.type?.classification ?? "", unarmed });
    if (!V.zephyrOffer({ active: true, spent: z.spent, ownTurn: !!t?.isTurn, weapon }) || !canStillAttack(m.actor, t.eco)) return undefined;
    const target = targetsNow().find((x) => x.parent?.id === m.tok.parent.id) ?? null;
    const edge = target ? ctx.attackEdge?.(m.tok, target, activity) ?? null : null;
    const warned = edge?.disadvantage ? `<p><b>Ojo:</b> este ataque va con desventaja (${esc(edge.why.join("; "))}): la ventaja solo la anula.</p>` : "";
    later(dialog({ window: { title: z.item.name },
      content: `<p>¿Usas el golpe en este ataque${target ? ` contra <b>${esc(target.name)}</b>` : ""}? Ventaja, <b>+1d8 de fuerza</b> si impacta y <b>+30 ft</b> de velocidad hasta el final del turno. Solo puedes hacerlo una vez por lanzamiento.</p>${warned}`,
      buttons: [{ action: "yes", label: "Usarlo", default: !warned }, { action: "no", label: "Guardarlo", default: !!warned }] })
      .then(async (r) => {
        const yes = r === "yes";
        if (!yes) note("zephyr", { pc: m.actor.name, phase: "guardado", item: m.item.name, closed: r == null });
        decided.set(activity.uuid, { at: Date.now(), yes });
        await relaunch(activity, "zephyr");
      }), "Golpe de céfiro");
    return false;
  }
  /** Marca la tarjeta del ataque: es lo que lee el ejecutor. Se gasta el permiso de este navegador. */
  function onPreCreateCard(msg) {
    if (!armed.size || !msg?.updateSource) return;
    const uuid = cardData(msg).activity?.uuid ?? null;
    if (!uuid || rollKindOf(msg).type !== "attack" || !isArmed({ uuid })) return;
    armed.delete(uuid);
    msg.updateSource({ [`flags.${MOD}.zephyr`]: true });
  }
  /**
   * Ejecutor: el ataque trae el golpe. Se comprueba aquí, se gasta y se dan los 30 ft, impacte o falle.
   * @returns {Promise<{ name: string, formula: string, type: string }|null>} daño que se suma si impacta
   */
  async function strike(msg, actor, tok, activity) {
    if (!msg?.flags?.[MOD]?.zephyr) return null;
    const z = zephyrOf(actor), t = turnOf(tok), item = itemOf(activity);
    const unarmed = item?.system?.identifier === "unarmed-strike" || activity?.attack?.type?.classification === "unarmed";
    const ok = V.zephyrOffer({ active: !!z, spent: !!z?.spent, ownTurn: !!t?.isTurn, weapon: V.weaponAttack({ itemType: item?.type, activityType: activity?.type, classification: activity?.attack?.type?.classification ?? "", unarmed }) });
    if (!ok) { await ctx.addEvent({ type: "pc-zephyr", pc: actor.name, phase: "rechazado", why: !z ? "sin concentración" : z.spent ? "ya gastado" : !t?.isTurn ? "fuera de su turno" : "no es un ataque con arma" }); return null; }
    await actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: z.effect.id, [`flags.${MOD}.zephyrSpent`]: true }], { [MOD]: { v1121: "zephyr" } });
    const eco = P.currentEconomy(t.cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(t.combat), isTurn: true });
    await t.cbt.setFlag(MOD, "economy", { ...eco, speedBonusFt: (Number(eco.speedBonusFt) || 0) + V.ZEPHYR.speedFt });
    await ctx.addEvent({ type: "pc-zephyr", pc: actor.name, phase: "usado", item: item?.name ?? null, speedFt: V.ZEPHYR.speedFt });
    await ctx.say(tok.parent, `<p><i>${esc(actor.name)} usa ${esc(z.item.name)}: ventaja, +1d8 si impacta y +30 ft hasta el final del turno.</i></p>`);
    return { name: z.item.name, formula: V.ZEPHYR.die, type: V.ZEPHYR.type };
  }

  /* ================================ 5 y 10: objetos de Cauldron ================================ */

  const isMoveActivity = (a) => a?.type === "utility" && markUseKind({ consumesSlot: !!a.consumption?.spellSlot, consumesUses: false, activityConcentration: true, activityName: a.name ?? "" }) === "move";
  /**
   * La actividad «mover» de Cauldron está oculta hasta que la enseña su macro, que en la mazmorra no corre: al volver a usar el conjuro con
   * la marca viva se ofrece moverla.
   */
  function onPreUseMark(activity) {
    const m = mine(activity);
    if (!m || !V.automationSource(m.item.flags) || !V.markFamily(describe(m.item)) || answered(activity, "mark") || isMoveActivity(activity)) return undefined;
    const v = ctx.v114(), fam = v.familyOf(m.item), concs = v.concentrationsOf(m.actor).filter((c) => v.familyOf(c.item) === fam);
    const move = list(m.item.system?.activities).find(isMoveActivity);
    if (!concs.length || !move || v.markBearers(m.actor, concs, m.tok.parent).some((b) => (b.hp ?? 1) > 0)) return undefined;
    later(dialog({ window: { title: m.item.name }, content: `<p>Sigues concentrándote en ${esc(m.item.name)} y su objetivo ha caído. ¿Mueves la marca a la criatura marcada, sin gastar espacio?</p>`,
      buttons: [{ action: "move", label: "Mover la marca", default: true }, { action: "cast", label: "Lanzarlo de nuevo" }, { action: "cancel", label: "Cancelar" }] })
      .then((r) => (r === "move" ? move.use() : r === "cast" ? relaunch(activity, "mark") : null)), "mover la marca");
    return false;
  }
  /** Tras lanzar o mover una marca que no trae efectos: la pone el ejecutor. */
  function onPostUseMark(activity) {
    const m = mine(activity);
    if (!m || activity.type === "damage" || !V.markFamily(describe(m.item)) || list(activity.effects).length) return;
    const t = targetsNow().find((x) => x.parent?.id === m.tok.parent.id && !ctx.isPC(x));
    if (!t) return;
    later(request("mark-place", { activityUuid: activity.uuid, targetUuid: t.uuid, move: isMoveActivity(activity) }), "poner la marca");
  }
  /** Ejecutor: marca del módulo, ligada a la concentración. Una por conjuro. */
  async function placeMark(user, data) {
    const act = await fromUuid(data.activityUuid ?? "").catch(() => null), item = itemOf(act), actor = act?.actor ?? item?.actor ?? null;
    const target = await fromUuid(data.targetUuid ?? "").catch(() => null);
    if (!item || actor?.type !== "character" || !actor.testUserPermission?.(user, "OWNER") || !V.markFamily(describe(item)) || !target?.actor || ctx.isPC(target)) return { ok: false };
    const scene = target.parent;
    if (!inDungeon(scene) || !ctx.combatOfToken(target) || !ctx.isAlive(target) || !scene.tokens.some((t) => t.actor?.id === actor.id)) return { ok: false };
    let conc = null;
    for (let i = 0; i < 20 && !conc; i++) { conc = ctx.v111()?.concentrationOf?.(actor, item) ?? null; if (!conc) await new Promise((r) => setTimeout(r, 100)); }
    if (!conc) { await ctx.addEvent({ type: "mark-skipped", pc: actor.name, effect: item.name, bearer: target.name, why: "sin concentración" }); return { ok: false }; }
    const uuids = new Set([item, ...ctx.v114().copiesOf(actor, item)].map((i) => i.uuid)), from = [];
    for (const t of scene.tokens) {
      if (!t.actor || t.actor.id === actor.id) continue;
      const ids = list(t.actor.effects).filter((e) => !e.statuses?.has?.("concentrating") && (e.flags?.[MOD]?.concOf === conc.uuid || uuids.has(e.origin))).map((e) => e.id);
      if (!ids.length) continue;
      await t.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v1121: "marca" } }).catch(() => {});
      from.push(t.name);
    }
    await target.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${item.name} (marca de ${actor.name})`, img: item.img ?? "icons/svg/target.svg", origin: item.uuid, disabled: false, transfer: false, duration: { value: null, expiry: null },
      flags: { [MOD]: { applied: `${actor.name}: ${item.name}`, at: Date.now(), concOf: conc.uuid, ownMark: true } } }], { [MOD]: { v1121: "marca" } });
    await ctx.addEvent({ type: "mark-placed", pc: actor.name, spell: item.name, target: target.name, from, move: !!data.move, source: V.automationSource(item.flags) });
    await ctx.say(scene, `<p><i>${esc(actor.name)} marca a <b>${esc(target.name)}</b> con ${esc(item.name)}: +1d6 en cada impacto.</i></p>`);
    return { ok: true };
  }

  /** Ataque furtivo de Cauldron: su actividad no trae daño. Se busca el impacto del turno y lo tira el ejecutor. */
  function onPreUseSneak(activity) {
    const m = mine(activity);
    if (!m || m.item.system?.identifier !== "sneak-attack" || !V.automationSource(m.item.flags) || list(activity.damage?.parts).length) return undefined;
    const v = ctx.v114(), rule = { id: "sneak-attack", oncePerTurn: true, needsMark: false };
    const foes = m.tok.parent.tokens.filter((t) => t.actor && !ctx.isPC(t) && ctx.isAlive(t)), marked = new Set(targetsNow().map((t) => t.id));
    const picks = foes.map((t) => ({ t, p: v.pickFor(m.actor, t, rule, m.item) })).sort((a, b) => Number(marked.has(b.t.id)) - Number(marked.has(a.t.id)));
    const hit = picks.find((x) => x.p.entry);
    if (!hit) {
      const best = picks.find((x) => x.p.code && x.p.code !== "none") ?? null, why = best?.p.why ?? "tira primero el ataque: se aplica si impacta en este turno";
      ui.notifications.warn(`${m.item.name}: ${why}. No se ha gastado nada.`);
      note("damage-ignored", { pc: m.actor.name, item: m.item.name, target: best?.t.name ?? null, why, client: true });
      return false;
    }
    v.spendRider(m.actor, hit.p.entry, rule);
    later(request("sneak", { actorUuid: m.actor.uuid, itemId: m.item.id, targetUuid: hit.t.uuid, damageType: hit.p.entry.damageType ?? null }).then((r) => { if (r && !r.ok) ui.notifications.warn(`${m.item.name}: ${r.why ?? "no se ha aplicado"}.`); }), "Ataque furtivo");
    return false;
  }
  /** Fórmula del Ataque furtivo de ese PJ (doble en un crítico), con el daño de Asesinar en la primera ronda. */
  function sneakFormula(actor, { crit = false, combat = null } = {}) {
    const lvl = ctx.classLevel?.(actor, "rogue") ?? 0, dice = V.sneakDice({ scale: actor.system?.scale?.rogue?.["sneak-attack"] ?? null, rogueLevel: lvl });
    if (!dice) return null;
    const extra = V1117.assassinDamage({ has: !!combat?.started && !!ctx.hasAssassinate?.(actor), round: combat?.round, rogueLevel: lvl });
    return `${crit ? V1119.doubleDice(dice) : dice}${extra ? ` + ${extra}` : ""}`;
  }

  /* ================================ 4: pociones de reacción ================================ */

  /** Lo que añade el Taller de pociones (Defectuosa, Purificante, PG temporales…) a una poción que da de beber el módulo. */
  async function potionExtras(actor, item) {
    if (!item?.flags?.["taller-elaboracion-pociones"]?.onConsume && !item?.flags?.["taberna-apuestas"]?.onConsume) return null;
    const mod = game.modules.get("taller-elaboracion-pociones"), fn = mod?.active ? mod.api?.applyConsumption : null;
    if (typeof fn !== "function") { await ctx.addEvent({ type: "potion-extras-skipped", pc: actor.name, item: item.name, why: "el Taller de pociones no ofrece applyConsumption" }); return false; }
    try { await fn.call(mod.api, item, actor); await ctx.addEvent({ type: "potion-extras", pc: actor.name, item: item.name }); return true; } catch (err) { await ctx.addEvent({ type: "error", where: "potion-extras", msg: err.message }); return false; }
  }

  /* ================================ enganches ================================ */

  const safe = (fn) => (...a) => { try { return fn(...a); } catch (err) { console.warn(`${MOD} | v1.1.21`, err); return undefined; } };
  /** Antes que nadie (avisos de alcance, munición y economía): si una ventana para el uso, todavía no se ha cobrado nada. */
  function clientInitFirst() {
    if (game.user.isGM) return;
    const steps = [onPreUseStep, onPreUseZephyr, onPreUseSneak, onPreUseMark, onPreUseTargets];
    Hooks.on("dnd5e.preUseActivity", safe((activity, usage) => { for (const f of steps) if (f(activity, usage) === false) return false; return undefined; }));
  }
  /** Tras elegir objetivo y los avisos de alcance: el golpe se ofrece cuando ya se sabe contra quién va. */
  function clientInitStrike() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preUseActivity", safe((activity) => (onPreUseStrike(activity) === false ? false : undefined)));
    Hooks.on("preCreateChatMessage", safe(onPreCreateCard));
    Hooks.on("dnd5e.preRollDamage", safe((config) => (onPreDamageZephyr(config) === false ? false : undefined)));
  }
  /** Después de la economía. */
  function clientInitLast() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.postUseActivity", safe((activity) => { const d = decided.get(activity?.uuid); if (d) d.done = true; onPostUseStep(activity); onPostUseZephyr(activity); onPostUseMark(activity); }));
  }
  return { clientInitFirst, clientInitStrike, clientInitLast, onPreUseStep, offerStepRider, mistySteps, onPreUseTargets, limitTargets, zephyrOf, noProvoke, isArmed, onPreUseZephyr, onPreUseStrike, onPreCreateCard, strike,
    onPreUseMark, onPostUseMark, placeMark, onPreUseSneak, sneakFormula, potionExtras };
}
