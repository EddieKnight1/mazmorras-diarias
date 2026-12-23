// v1.1.1: conexión con Foundry de las reglas de scripts/rules/v111.mjs.
//
//   - Estados (punto 19): no se crea un estado que el actor ya tiene; quitar un estado borra todos los efectos que lo dan.
//   - Inmunidades (30.1, 17): un efecto que aplica un estado al que el portador es inmune no se crea (traits.ci, también
//     personalizadas como "Sleep", y rasgos de texto como Ascendencia feérica).
//   - Marcas de ventaja (1): un efecto sin datos cuya descripción da ventaja/desventaja pasa a ser una marca del módulo
//     (con los flags de Midi equivalentes), visible y con caducidad.
//   - Motor de caducidad sin Times Up (1): duraciones especiales de DAE, rondas con expiry, marcas y concentración.
//   - Registro de los ataques y del daño de los PJ (1, 3) y desglose del daño en el chat.
//   - Agarre (4): se suelta al morir o quedar incapacitado el agarrador, o al alejarse más allá de su alcance.
//   - Elegir un efecto (15) y mover la marca (29).
//   - Rasgos al morir (20).
//   - Plantillas de las áreas instantáneas (16).
//
// ctx: { MOD, addEvent, say, isPC, hpOf, isAlive, tokensOfActor, isExecutor, net, combatApi, aiActions, tokenDistFt,
//        combatOfToken, rollPcSave }

import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V from "../rules/v111.mjs";
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#4)
import * as V117 from "../rules/v117.mjs"; // v1.1.7 (#3, #7)
import * as V112 from "../rules/v112.mjs"; // v1.1.2
import * as V113 from "../rules/v113.mjs"; // v1.1.3
import * as V114 from "../rules/v114.mjs"; // v1.1.4
import { ownerUserOf } from "./prompt.mjs";
import { charmEndsOnDamage } from "../rules/v1116.mjs";
import * as V1117 from "../rules/v1117.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const DAMAGE_ES = { acid: "ácido", bludgeoning: "contundente", cold: "frío", fire: "fuego", force: "fuerza", lightning: "relámpago", necrotic: "necrótico",
  piercing: "perforante", poison: "veneno", psychic: "psíquico", radiant: "radiante", slashing: "cortante", thunder: "trueno", healing: "curación" };
const CONDITION_ES = { sleep: "dormido", charmed: "hechizado", frightened: "asustado", poisoned: "envenenado", paralyzed: "paralizado", stunned: "aturdido",
  prone: "derribado", grappled: "agarrado", restrained: "apresado", blinded: "cegado", deafened: "ensordecido", petrified: "petrificado",
  incapacitated: "incapacitado", unconscious: "inconsciente", invisible: "invisible" };
const INCAP = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified", "dead"];

export function initV111(ctx) {
  const MOD = ctx.MOD;
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
  const isExec = () => !!ctx.isExecutor();
  const effChanges = (e) => list(e?.changes ?? e?.system?.changes ?? e?._source?.changes ?? e?._source?.system?.changes);
  const effStatuses = (e) => [...(e?.statuses ?? [])];
  const actorOfEffect = (e) => (e?.parent instanceof Actor ? e.parent : e?.parent?.actor ?? null);
  const watchedToken = (actor) => ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;
  const report = (e) => {
    if (isExec()) return ctx.addEvent(e);
    try { return ctx.net()?.request?.("dg.trace", { step: e.type, ...e }).catch(() => {}); } catch (err) { return null; }
  };
  const chat = (scene, html) => (isExec() ? ctx.say(scene, html) : ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: html }).catch(() => {}));

  /* ======================= Utilidades ======================= */

  /** Documento de origen de un efecto (actividad, objeto, efecto) y el objeto. */
  function originOf(effect) {
    const uuid = effect?.origin;
    if (!uuid) return { doc: null, item: null, actor: null };
    let doc = null;
    try { doc = fromUuidSync(uuid, { strict: false }); } catch (err) { doc = null; }
    // "Actor.X.Item.Y.Activity.Z": fromUuidSync devuelve la actividad (o el objeto si no la resuelve).
    let item = doc?.item ?? (doc?.documentName === "Item" ? doc : doc?.parent?.documentName === "Item" ? doc.parent : null);
    if (!item && doc?.documentName === "ActiveEffect" && doc.parent?.documentName === "Item") item = doc.parent;
    const actor = doc?.actor ?? item?.actor ?? (doc?.documentName === "Actor" ? doc : doc?.parent?.documentName === "Actor" ? doc.parent : null);
    return { doc, item, actor };
  }
  const descOf = (item) => `${item?.flags?.babele?.originalPayload?.description ?? item?.flags?.babele?.originalPayload?.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;

  /** Inmunidades a estados del actor (ficha + rasgos de texto), con caché corta. */
  const immCache = new Map();
  function immunitiesOf(actor) {
    const c = immCache.get(actor.id);
    if (c && Date.now() - c.at < 5000) return c.imm;
    const texts = list(actor.items).filter((i) => i.type === "feat").map((i) => descOf(i));
    const imm = V.conditionImmunities(actor.system?.traits?.ci ?? {}, texts);
    immCache.set(actor.id, { imm, at: Date.now() });
    return imm;
  }
  /** Reglas de ventaja en salvaciones leídas de los rasgos (30.2). */
  function saveRulesOf(actor) {
    return list(actor?.items).filter((i) => i.type === "feat").flatMap((i) => V.traitRulesFromText(descOf(i)));
  }

  /** Quita un estado entero (todos los efectos que lo aportan). */
  async function removeStatus(actor, status, why = null) {
    if (!actor) return 0;
    // v1.1.10 (#4): ¿es el efecto estándar del estado? (id de CONFIG.statusEffects, statusId de core o su nombre).
    const def = list(globalThis.CONFIG?.statusEffects).find((x) => x?.id === status) ?? null;
    const label = def ? String(globalThis.game?.i18n?.localize?.(def.name ?? def.label ?? "") ?? def.name ?? "") : "";
    const plan = V.statusRemovalPlan(list(actor.effects).map((e) => ({ id: e.id, statuses: effStatuses(e), changes: effChanges(e),
      standard: V1110.isStandardStatusEffect({ id: e.id, statusDefId: def?._id ?? null, statusId: e.getFlag?.("core", "statusId") ?? e.flags?.core?.statusId ?? null,
        status, name: e.name, label, statuses: effStatuses(e) }) })), status);
    const del = plan.filter((p) => p.action === "delete").map((p) => p.id);
    if (del.length) await actor.deleteEmbeddedDocuments("ActiveEffect", del, { [MOD]: { v111: true } }).catch(() => {});
    const strips = plan.filter((x) => x.action === "strip").map((p) => ({ _id: p.id, statuses: p.statuses }));
    if (strips.length) await actor.updateEmbeddedDocuments?.("ActiveEffect", strips, { [MOD]: { v111: true } }).catch(() => {});
    if (actor.statuses?.has?.(status)) await actor.toggleStatusEffect?.(status, { active: false }).catch(() => {});
    if (plan.length && why) await report({ type: "status-removed", actor: actor.name, status, effects: plan.length, why });
    return plan.length;
  }

  /* ======================= Estados e inmunidades (todos los clientes) ======================= */
  const recentBlock = new Map(); // actorId → { statuses, at }
  function onPreCreateEffect(effect, data, options) {
    try {
      if (options?.[MOD]?.v111) return undefined;
      const actor = effect.parent instanceof Actor ? effect.parent : null;
      if (!actor || effect.transfer || !watchedToken(actor)) return undefined;
      const statuses = effStatuses(effect).length ? effStatuses(effect) : [...(data?.statuses ?? [])];
      const scene = watchedToken(actor)?.parent;
      // 30.1: inmunidad a estados.
      if (statuses.length || /sleep|dorm/i.test(effect.name ?? "")) {
        const src = originOf(effect);
        const b = V.immunityBlocks(immunitiesOf(actor), { statuses, name: effect.name, sourceName: src.item?.name ?? "" });
        if (b) {
          recentBlock.set(actor.id, { statuses, at: Date.now() });
          report({ type: "immune-condition", actor: actor.name, effect: effect.name, condition: b.condition, source: src.item?.name ?? null });
          chat(scene, `<p><i>${esc(actor.name)} es inmune a ${esc(CONDITION_ES[b.condition] ?? b.condition)}: no le afecta ${esc(effect.name ?? "el efecto")}.</i></p>`);
          return false;
        }
        const rb = recentBlock.get(actor.id);
        if (rb && Date.now() - rb.at < 4000 && !effect.origin && statuses.length && statuses.every((s) => rb.statuses.includes(s) || s === "incapacitated")) return false;
      }
      // v1.1.3 (backlog 1.1.3 #7b): el efecto estándar de un estado que ya tiene no se crea (antes se creaba sin el estado
      // y con sus cambios, que seguían activos tras quitar el estado).
      if (statuses.length && !statuses.includes("concentrating")) {
        const statusNames = Object.fromEntries((CONFIG.statusEffects ?? []).map((x) => [x.id, game.i18n?.localize?.(x.name ?? x.label ?? "") ?? x.name]));
        const std = V113.isStandardStatusEffect({ id: data?._id ?? effect.id ?? "", name: effect.name, statuses, statusNames });
        if (V113.skipDuplicateStatusEffect({ newStatuses: statuses, existing: [...(actor.statuses ?? [])], isStatusEffect: std })) {
          report({ type: "status-dedup", actor: actor.name, effect: effect.name, statuses, why: `ya tiene ${statuses.join(", ")} (efecto estándar del estado: no se crea)` });
          return false;
        }
      }
      // 19: estados no apilables.
      if (statuses.length) {
        const d = V.dedupDecision({ newStatuses: statuses, hasChanges: effChanges(effect).length > 0, existing: [...(actor.statuses ?? [])] });
        if (!d.create) { report({ type: "status-dedup", actor: actor.name, effect: effect.name, statuses, why: d.why }); return false; }
        if (d.strip.length) effect.updateSource({ statuses: statuses.filter((s) => !d.strip.includes(s)) });
      }
    } catch (err) { console.warn(`${MOD} | v1.1.1 preCreateActiveEffect`, err); }
    return undefined;
  }

  /* ======================= Ejecutor: efectos creados ======================= */
  const starts = new Map(); // effect.uuid → { round, turnTokenId }
  const markMoves = new Map(); // actorId → at (mover la marca: punto 29)
  const markMovedLogged = new Set(); // v1.1.9 (#10): un `mark-moved` por movimiento
  const choices = new Map(); // `${actorId}|${root}` → etiqueta elegida (punto 15)
  const groupTimers = new Map();

  function combatInfoFor(actor) {
    const t = watchedToken(actor);
    const c = t ? ctx.combatOfToken(t) : null;
    return { token: t, combat: c, round: c?.round ?? 0, turnTokenId: c?.combatant?.tokenId ?? null };
  }

  async function onCreateEffect(effect, options) {
    if (!isExec() || options?.[MOD]?.v111) return;
    const actor = actorOfEffect(effect);
    if (!actor) return;
    const info = combatInfoFor(actor);
    if (!info.token) return;
    starts.set(effect.uuid, { round: info.round, turnTokenId: info.turnTokenId });
    const st = effStatuses(effect);
    // 4: el agarrador queda incapacitado o muere → suelta.
    if (st.some((s) => INCAP.includes(s))) await releaseGrapplesBy(actor, st.includes("dead") ? "muere" : "queda incapacitado").catch(() => {});
    if (st.includes("dead") && !ctx.isPC(info.token)) await onHostileDeath(info.token).catch((err) => ctx.addEvent({ type: "error", where: "death-trait", msg: err.message }));
    const src = originOf(effect);
    // 29: mover la marca → se quitan los mismos efectos (mismo origen) de los demás objetivos.
    if (src.actor && markMoves.has(src.actor.id) && Date.now() - markMoves.get(src.actor.id) < 15000 && effect.origin) {
      const removed = [];
      for (const t of info.token.parent.tokens) {
        // v1.1.17 (#2): ni quien la lanza ni su concentración, que sale del mismo objeto (se borraba y la marca nueva moría con ella).
        if (!t.actor || t.actor.id === actor.id || t.actor.id === src.actor.id) continue;
        const ids = list(t.actor.effects).filter((e) => (e.origin === effect.origin || (effect.flags?.[MOD]?.concOf && e.flags?.[MOD]?.concOf === effect.flags[MOD].concOf)) && !effStatuses(e).includes("concentrating")).map((e) => e.id);
        if (ids.length) { await t.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v111: true } }).catch(() => {}); removed.push(`${t.name} (${ids.length})`); }
      }
      // v1.1.9 (#10): un registro por movimiento (antes, uno por cada efecto «Maleficio: …» del nuevo objetivo).
      const mk = `${src.actor.id}|${actor.id}|${markMoves.get(src.actor.id)}`;
      if (removed.length && !markMovedLogged.has(mk)) { markMovedLogged.add(mk); await ctx.addEvent({ type: "mark-moved", by: src.actor.name, to: actor.name, from: removed }); }
    }
    // 15: efectos alternativos del mismo origen (Hex): se agrupan y se elige uno.
    // v1.1.4 (#2): "Maleficio: Fuerza" (sin espacio antes de los dos puntos) también es una opción.
    if (effect.origin && V114.looksAlternative(effect.name ?? "")) {
      const k = `${actor.id}|${effect.origin}`;
      clearTimeout(groupTimers.get(k));
      groupTimers.set(k, setTimeout(() => { groupTimers.delete(k); chooseAlternative(actor, effect.origin, src).catch((err) => ctx.addEvent({ type: "error", where: "effect-choice", msg: err.message })); }, 600));
    }
    // 1: marca de ventaja leída de la descripción (efecto sin datos).
    if (!effect.flags?.[MOD]?.edge && !V.effectHasEdgeData(effChanges(effect)) && src.item) {
      const mark = V.edgeFromText(descOf(src.item));
      // v1.1.4 (#19): ninguna marca sobre una criatura muerta ni fuera de un combate del módulo.
      if (mark && !effChanges(effect).length && (!info.combat || !ctx.isAlive(info.token))) {
        await info.token.actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id], { [MOD]: { v111: true, why: "marca sin combate o sobre una criatura muerta" } }).catch(() => {});
        await ctx.addEvent({ type: "mark-skipped", effect: effect.name, bearer: info.token.name, why: !info.combat ? "fuera de combate" : "objetivo muerto" });
        return;
      }
      if (mark && !effChanges(effect).length) await makeMark(effect, mark, src, info).catch((err) => ctx.addEvent({ type: "error", where: "edge-mark", msg: err.message }));
    }
  }

  /** Convierte un efecto en marca: flags de Midi, nombre legible y datos del módulo. */
  async function makeMark(effect, mark, src, info) {
    const scene = info.token.parent;
    const srcTok = src.actor ? ctx.tokensOfActor(src.actor).find((t) => t.parent?.id === scene.id) : null;
    const text = markText(mark, srcTok?.name ?? src.actor?.name);
    const key = effect._source?.system?.changes !== undefined ? "system.changes" : "changes";
    await info.token.actor.updateEmbeddedDocuments?.("ActiveEffect", [{ _id: effect.id, [key]: [...effChanges(effect), ...V.midiChangesFor(mark)], name: `${src.item.name}: ${text}`, ...V114.noCoreExpiry(), // v1.1.4 (#19): solo la caduca el módulo
      [`flags.${MOD}.edge`]: { mark, bearerId: info.token.id, sourceId: srcTok?.id ?? null, startRound: info.round, item: src.item.name } }], { [MOD]: { v111: true } });
    await ctx.addEvent({ type: "edge-mark", effect: effect.name, item: src.item.name, bearer: info.token.name, source: srcTok?.name ?? null, mark });
    await ctx.say(scene, `<p><i>${esc(info.token.name)}: ${esc(text)} (${esc(src.item.name)}).</i></p>`);
  }
  function markText(mark, sourceName) {
    const what = mark.on === "attacked" ? `${mark.uses ? "el próximo ataque" : "los ataques"} contra él tiene${mark.uses ? "" : "n"} ${mark.mode === "advantage" ? "ventaja" : "desventaja"}${mark.by === "source" ? ` (solo ${sourceName ?? "quien la puso"})` : ""}`
      : mark.on === "attack" ? `${mark.mode === "advantage" ? "ventaja" : "desventaja"} en su próximo ataque` : `${mark.mode === "advantage" ? "ventaja" : "desventaja"} en sus salvaciones`;
    const u = mark.until ?? {};
    const until = u.event === "concentration" ? "mientras dure la concentración" : u.event === "turnEnd" ? `hasta el fin del turno de ${u.of === "self" ? "su portador" : sourceName ?? "quien la puso"}`
      : u.event === "turnStart" ? `hasta el inicio del turno de ${u.of === "self" ? "su portador" : sourceName ?? "quien la puso"}` : "";
    return `${what}${until ? ` ${until}` : ""}`;
  }

  /** Crea una marca del módulo (maestrías Debilitar y Hostigar). */
  async function addMark(bearerTok, sourceTok, mark, name, img = "icons/svg/aura.svg") {
    if (!bearerTok?.actor) return null;
    const c = ctx.combatOfToken(bearerTok);
    if (mark.until?.first) mark = { ...mark, until: { ...mark.until, madeIn: c?.combatant?.tokenId ?? null } }; // v1.1.15
    const [e] = await bearerTok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${name}: ${markText(mark, sourceTok?.name)}`, img, origin: sourceTok?.actor?.uuid ?? null,
      changes: V.midiChangesFor(mark), duration: { value: null, expiry: null }, flags: { [MOD]: { edge: { mark, bearerId: bearerTok.id, sourceId: sourceTok?.id ?? null, startRound: c?.round ?? 0, item: name } } } }], { [MOD]: { v111: true } }).catch(() => []);
    return e ?? null;
  }

  /** Marcas que afectan a un ataque (plan B y diálogo del jugador). Devuelve { advantage, disadvantage, why, consume }. */
  function marksFor(attacker, target) {
    const marks = [];
    for (const t of [attacker, target]) {
      for (const e of list(t?.actor?.effects)) {
        const ed = e.flags?.[MOD]?.edge;
        if (ed?.mark) marks.push({ id: e.uuid, bearerId: t.id, sourceId: ed.sourceId, mark: ed.mark, name: e.name });
      }
    }
    return V.edgeForAttack(marks, { attackerId: attacker?.id, targetId: target?.id });
  }

  /* ======================= Motor de caducidad (ejecutor) ======================= */
  async function fire(scene, ev) {
    if (!isExec() || !scene) return;
    for (const t of scene.tokens) {
      for (const e of list(t.actor?.effects)) {
        if (e.transfer) continue;
        const ed = e.flags?.[MOD]?.edge ?? null;
        const sd = list(e.flags?.dae?.specialDuration);
        const dur = e.duration ?? {};
        const rounds = Number(dur.rounds ?? (dur.units === "rounds" ? dur.value : 0)) || 0;
        const expiry = dur.expiry ?? e._source?.duration?.expiry ?? null;
        const st = starts.get(e.uuid);
        if (!ed && !sd.length && !(rounds && expiry && st)) continue;
        const src = ed?.sourceId ?? (() => { const o = originOf(e); return o.actor ? ctx.tokensOfActor(o.actor).find((x) => x.parent?.id === scene.id)?.id ?? null : null; })() ?? st?.turnTokenId ?? null;
        const info = { specialDuration: sd, mark: ed?.mark ?? null, bearerId: t.id, sourceId: src, startRound: ed?.startRound ?? st?.round ?? 0,
          // v1.1.3 (backlog 1.1.3 #10): si la marca dice cuándo acaba, manda la marca (no la duración en rondas del efecto).
          durationRounds: rounds && expiry && st ? V113.markDurationRounds(ed?.mark, rounds) : 0, expiry, expiryOf: "source" };
        let why = V.expiryReason(info, ev);
        // Marcas de un solo uso: se gastan con el ataque.
        if (!why && ed?.mark && Number(ed.mark.uses) > 0) {
          if (ev.type === "attacked" && ed.mark.on === "attacked" && ev.targetId === t.id && (ed.mark.by !== "source" || ev.attackerId === ed.sourceId)) why = "gastada en un ataque";
          if (ev.type === "attack" && ed.mark.on === "attack" && ev.attackerId === t.id) why = "gastada en su ataque";
        }
        if (!why) continue;
        await t.actor.deleteEmbeddedDocuments("ActiveEffect", [e.id], { [MOD]: { v111: true } }).catch(() => {});
        await ctx.addEvent({ type: "effect-expired", actor: t.name, effect: e.name, why });
        if (ed) await ctx.say(scene, `<p><i>${esc(t.name)}: ${esc(e.name)} — ${esc(why)}.</i></p>`).catch(() => {});
      }
    }
  }
  const sceneOfCombat = (c) => game.scenes.get(c?._source?.scene ?? c?.scene?.id);

  /** Cambio de turno: fin del anterior e inicio del nuevo. */
  async function onTurnChange(combat, prior, current) {
    if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
    const scene = sceneOfCombat(combat);
    if (!scene) return;
    const prevTok = prior?.tokenId ?? combat.combatants.get(prior?.combatantId)?.tokenId ?? null;
    const curTok = current?.tokenId ?? combat.combatants.get(current?.combatantId)?.tokenId ?? combat.combatant?.tokenId ?? null;
    const prevRound = Number(prior?.round ?? combat.previous?.round ?? combat.round) || 0;
    if (prevTok) {
      await fire(scene, { type: "turnEnd", tokenId: prevTok, round: prevRound });
      await ctx.onTurnEnd?.(scene.tokens.get(prevTok))?.catch?.((err) => ctx.addEvent({ type: "error", where: "creature-turn-end", msg: err.message })); // v1.1.15
      await sleepSecondSave(scene, prevTok).catch((err) => ctx.addEvent({ type: "error", where: "sleep-save", msg: err.message }));
    }
    if (curTok) await fire(scene, { type: "turnStart", tokenId: curTok, round: Number(current?.round ?? combat.round) || 0 });
  }

  /** Un ataque resuelto (IA o PJ): marcas que se gastan y duraciones especiales. */
  async function onAttackResolved({ attacker, target, hit = false, actionType = null }) {
    if (!isExec() || !attacker || !target) return;
    const scene = target.parent;
    await fire(scene, { type: "attacked", targetId: target.id, attackerId: attacker.id, hit, actionType });
    await fire(scene, { type: "attack", attackerId: attacker.id, targetId: target.id, hit, actionType });
  }

  /** v1.1.16 (#9): tokens que tienen hechizado al actor: la marca del módulo o, si no, el dueño del objeto de origen. */
  function charmersOf(actor) {
    const out = [];
    for (const e of list(actor?.effects)) {
      if (e.disabled || !effStatuses(e).includes("charmed")) continue;
      const src = originOf(e).actor;
      const uuid = e.flags?.[MOD]?.sourceToken ?? src?.token?.uuid ?? (src ? ctx.tokensOfActor(src).find((t) => inDungeon(t.parent))?.uuid : null);
      if (uuid) out.push(uuid);
    }
    return out;
  }
  /** Hechizos que acaban cuando dañan al hechizado (Hechizar persona…), según el texto del objeto de origen. */
  async function endCharmsOnDamage(actor, t) {
    const ids = list(actor.effects).filter((e) => effStatuses(e).includes("charmed") && (e.flags?.[MOD]?.endsOnDamage ?? charmEndsOnDamage(descOf(originOf(e).item)))).map((e) => e.id);
    if (!ids.length) return;
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v111: true } }).catch(() => {});
    await ctx.addEvent({ type: "charm-ended", actor: actor.name, why: "recibe daño" });
    await ctx.say(t.parent, `<p><i>${esc(actor.name)} deja de estar hechizado al recibir daño.</i></p>`);
  }

  /** PG perdidos (cualquier actor de la instancia): isDamaged y despertar de Dormir. */
  async function onDamaged(actor) {
    if (!isExec()) return;
    const t = watchedToken(actor);
    if (!t) return;
    await fire(t.parent, { type: "damaged", targetId: t.id });
    await endCharmsOnDamage(actor, t);
    const sleepers = list(actor.effects).filter((e) => V.effectSleeps({ statuses: effStatuses(e), name: e.name, sourceName: originOf(e).item?.name ?? "" }));
    if (sleepers.length) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", sleepers.map((e) => e.id), { [MOD]: { v111: true } }).catch(() => {});
      for (const s of ["unconscious", "incapacitated"]) if (actor.statuses?.has?.(s) && !list(actor.effects).some((e) => effStatuses(e).includes(s))) await actor.toggleStatusEffect(s, { active: false }).catch(() => {});
      await ctx.addEvent({ type: "sleep-woken", actor: actor.name, why: "recibe daño" });
      await ctx.say(t.parent, `<p><i>${esc(actor.name)} se despierta al recibir daño.</i></p>`);
    }
  }

  /**
   * v1.1.17 (#11, #12): borra efectos y, con ellos, los estados que dnd5e añadió por su cuenta (Paralizado trae Incapacitado en un
   * efecto aparte, sin origen), si ningún otro efecto los sostiene.
   */
  async function dropEffects(actor, effects) {
    const ids = new Set(effects.map((e) => e.id)), defs = list(globalThis.CONFIG?.statusEffects);
    const wide = new Set(effects.flatMap(effStatuses));
    if ([...wide].some((s) => INCAP.includes(s))) wide.add("incapacitated");
    const standard = (e) => !e.origin && defs.some((d) => d?._id === e.id && wide.has(d.id));
    const held = new Set(list(actor.effects).filter((e) => !ids.has(e.id) && !standard(e)).flatMap(effStatuses));
    for (const e of list(actor.effects)) if (!ids.has(e.id) && standard(e) && !held.has(defs.find((d) => d._id === e.id).id) && !effStatuses(e).some((s) => held.has(s))) ids.add(e.id);
    await actor.deleteEmbeddedDocuments("ActiveEffect", [...ids].filter((id) => actor.effects.get(id)), { [MOD]: { v111: true } }).catch((err) => ctx.addEvent({ type: "error", where: "drop-effects", msg: err.message }));
    for (const s of wide) if (!held.has(s) && actor.statuses?.has?.(s) && !list(actor.effects).some((e) => effStatuses(e).includes(s))) await actor.toggleStatusEffect?.(s, { active: false }).catch(() => {});
  }

  /** Fin de una concentración: marcas y efectos vinculados (punto 21). */
  async function onConcentrationEnded(actor, concEffect) {
    if (!isExec()) return;
    const t = watchedToken(actor);
    if (!t) return;
    await fire(t.parent, { type: "concentrationEnded", sourceId: t.id });
    const removed = [];
    // v1.1.17 (#11): por el vínculo o, si falta, por el objeto que lo puso.
    const itemId = concEffect?.flags?.dnd5e?.item?.id ?? V1117.itemRef(concEffect?.origin)?.itemId ?? null;
    const conc = { uuid: concEffect?.uuid, actorUuid: actor.uuid, itemUuid: itemId ? `${actor.uuid}.Item.${itemId}` : null };
    for (const tok of t.parent.tokens) {
      const gone = list(tok.actor?.effects).filter((e) => V1117.endsWithConcentration({ concentrating: effStatuses(e).includes("concentrating"), concOf: e.flags?.[MOD]?.concOf, applied: !!e.flags?.[MOD]?.applied, origin: e.origin }, conc));
      if (gone.length) { await dropEffects(tok.actor, gone); removed.push(`${tok.name} (${gone.length})`); }
    }
    for (const [k] of choices) if (k.startsWith(`${actor.id}|`)) choices.delete(k);
    if (removed.length) await ctx.addEvent({ type: "concentration-dependents", actor: actor.name, removed });
  }

  /** Dormir 2024: al final de su turno, el dormido incapacitado vuelve a salvar; si falla, queda inconsciente. */
  async function sleepSecondSave(scene, tokenId) {
    const t = scene.tokens.get(tokenId);
    const actor = t?.actor;
    if (!actor) return;
    for (const e of list(actor.effects)) {
      const f = e.flags?.[MOD]?.sleep;
      if (!f || f.stage !== 1) continue;
      const res = ctx.isPC(t) && ctx.combatApi()?.rollPcSave
        ? await ctx.combatApi().rollPcSave(actor, t, { ability: f.ability ?? "wis", dc: f.dc, what: e.name })
        : { total: (await actor.rollSavingThrow({ ability: f.ability ?? "wis", target: f.dc, dgMagic: true }, { configure: false }, { create: true }))?.[0]?.total ?? null };
      const ok = res?.total !== null && f.dc && res.total >= f.dc;
      if (ok) { await actor.deleteEmbeddedDocuments("ActiveEffect", [e.id], { [MOD]: { v111: true } }).catch(() => {}); await ctx.say(scene, `<p><i>${esc(t.name)} resiste el sueño (${res.total} vs CD ${f.dc}).</i></p>`); }
      else { await actor.updateEmbeddedDocuments?.("ActiveEffect", [{ _id: e.id, statuses: ["unconscious"], [`flags.${MOD}.sleep.stage`]: 2 }], { [MOD]: { v111: true } }).catch(() => {}); await ctx.say(scene, `<p><i>${esc(t.name)} cae dormido (${res?.total ?? "?"} vs CD ${f.dc}): inconsciente hasta que reciba daño o lo despierten.</i></p>`); }
      await ctx.addEvent({ type: "sleep-save", actor: t.name, total: res?.total ?? null, dc: f.dc, ok });
    }
  }

  /* ======================= Agarre (punto 4) ======================= */
  async function releaseGrapplesBy(grabberActor, why, onlyToken = null) {
    const t0 = watchedToken(grabberActor);
    if (!t0) return;
    const scene = t0.parent;
    const released = [];
    for (const t of scene.tokens) {
      if (!t.actor || t.actor.id === grabberActor.id || (onlyToken && t.id !== onlyToken)) continue;
      const mine = list(t.actor.effects).filter((e) => {
        if (!effStatuses(e).some((s) => s === "grappled" || s === "restrained")) return false;
        const o = originOf(e);
        return o.actor?.id === grabberActor.id || t.getFlag?.(MOD, "source.grappled") === t0.id;
      });
      if (!mine.length) continue;
      await t.actor.deleteEmbeddedDocuments("ActiveEffect", mine.map((e) => e.id), { [MOD]: { v111: true } }).catch(() => {});
      // El estado suelto (sin origen) solo si ya no queda otra fuente.
      for (const s of ["grappled", "restrained"]) {
        const others = list(t.actor.effects).filter((e) => effStatuses(e).includes(s) && e.origin);
        if (!others.length) await removeStatus(t.actor, s);
      }
      if (t.getFlag?.(MOD, "source.grappled") === t0.id) await t.unsetFlag(MOD, "source.grappled").catch(() => {});
      released.push(t.name);
    }
    if (released.length) {
      await ctx.addEvent({ type: "grapple-released", by: t0.name, why, released });
      await ctx.say(scene, `<p><i>${esc(released.join(", "))} ${released.length > 1 ? "quedan" : "queda"} libre${released.length > 1 ? "s" : ""}: ${esc(t0.name)} ${esc(why)}.</i></p>`);
    }
  }
  /** El agarrador se mueve: si se aleja más allá de su alcance (5 ft, o el de la actividad), suelta. */
  async function checkGrappleDistance(tokenDoc) {
    if (!isExec() || !tokenDoc?.actor || !inDungeon(tokenDoc.parent)) return;
    for (const t of tokenDoc.parent.tokens) {
      if (!t.actor || t.id === tokenDoc.id) continue;
      const grab = list(t.actor.effects).find((e) => effStatuses(e).includes("grappled") && originOf(e).actor?.id === tokenDoc.actor.id);
      if (!grab) continue;
      const o = originOf(grab);
      const reach = Number(o.doc?.range?.reach ?? o.item?.system?.range?.reach ?? o.doc?.range?.value) || 5;
      if (ctx.tokenDistFt(tokenDoc.parent, tokenDoc, t) > reach + 0.5) await releaseGrapplesBy(tokenDoc.actor, "se aleja más allá de su alcance", t.id);
    }
  }

  /** v1.1.2 (punto 18): efecto de concentración del actor ligado a un objeto (dnd5e: origin del objeto o flags.dnd5e.item). */
  function concentrationOf(actor, item) {
    if (!actor || !item) return null;
    const own = (it) => list(actor.effects).find((e) => e.statuses?.has?.("concentrating") && (e.origin === it.uuid || String(e.origin ?? "").startsWith(`${it.uuid}.`)
      || e.flags?.dnd5e?.item?.id === it.id || e.flags?.dnd5e?.itemData?._id === it.id)) ?? null;
    // v1.1.19 (#17, log del 18/12: Xandor lanza Hex con la copia gratuita y mueve la marca con la otra): las copias del
    // mismo conjuro (mismo identificador) comparten la concentración.
    const id = item.system?.identifier;
    return own(item) ?? (id ? list(actor.items).filter((i) => i.id !== item.id && i.type === item.type && i.system?.identifier === id).map(own).find(Boolean) ?? null : null);
  }
  /** v1.1.2 (punto 18): olvida las elecciones de una concentración que termina. */
  function forgetChoices(concId) {
    if (!concId) return;
    for (const k of [...choices.keys()]) if (k.endsWith(`|${concId}`)) choices.delete(k);
  }

  /* ======================= Elegir un efecto (15) ======================= */
  async function chooseAlternative(actor, origin, src) {
    const effects = list(actor.effects).filter((e) => e.origin === origin);
    const groups = V.alternativeEffectGroups(effects.map((e) => ({ id: e.id, name: e.name })));
    if (!groups.length) return;
    const scene = watchedToken(actor)?.parent;
    // v1.1.2 (punto 18): la elección va ligada al LANZAMIENTO (su efecto de concentración), no al actor: un lanzamiento
    // nuevo (gasta espacio: otra concentración) vuelve a preguntar; mover la marca (misma concentración) la reutiliza.
    const conc = concentrationOf(src.actor, src.item);
    for (const g0 of groups) {
      // v1.1.7 (#3): variantes repetidas (mismo nombre) cuentan una vez; con una sola, no se tira ni se pregunta.
      const uniq = V117.dedupeVariants(g0.options.map((o) => ({ ...o, name: o.label })));
      const g = { ...g0, options: uniq };
      const isNpc = !!src.actor && src.actor.type !== "character";
      const key = `${src.actor?.id ?? origin}|${g.root}|${conc?.id ?? "sin-concentracion"}`;
      const dec = V112.markChoiceDecision({ consumesSlot: !conc || !choices.has(key), remembered: choices.get(key) ?? null });
      // v1.1.9 (#10): al MOVER la marca (Maldecir a una criatura nueva) el motivo lo dice; antes salía «lanzamiento (gasta espacio)».
      if (src.actor && markMoves.has(src.actor.id) && Date.now() - markMoves.get(src.actor.id) < 15000) dec.why = dec.ask ? "mover la marca (sin elección guardada)" : dec.why;
      let pick = dec.ask ? null : dec.use;
      let how = pick ? "recordada (mismo lanzamiento)" : null;
      if (!pick && g.options.length === 1) { pick = g.options[0].label; how = "única opción"; }
      // v1.1.4 (#2): una criatura no pregunta a nadie: tira el dado de tantas caras como opciones (Sombra: 1d4 de Fuerza).
      if (!pick && src.actor && src.actor.type !== "character") {
        const roll = 1 + Math.floor(Math.random() * g.options.length);
        const np = V114.npcAlternativePick(g.options, roll);
        if (np) {
          pick = np.label; how = `dado 1d${g.options.length} = ${roll}`;
          await ctx.addEvent({ type: "effect-variant", actor: actor.name, source: src.actor.name, root: g.root, die: `1d${g.options.length}`, roll, chosen: pick, dropped: g.options.filter((o) => o.label !== pick).map((o) => o.label) });
        }
      }
      if (!pick) {
        const owner = src.actor ? ownerUserOf(src.actor, game.users) : null;
        const ans = owner ? await ctx.combatApi().prompts.ask({ userId: owner.id, kind: "choice", title: g.root, timeoutMs: 30000,
          html: `<p><b>${esc(g.root)}</b> sobre <b>${esc(actor.name)}</b>: elige una opción.</p>`,
          buttons: g.options.map((o) => ({ id: o.label, label: V.optionLabelEs(o.label) })) }) : { answered: false };
        pick = ans.answered && g.options.some((o) => o.label === ans.button) ? ans.button : g.options[0].label;
        how = ans.answered ? "jugador" : owner ? "plazo (la primera)" : "sin jugador (la primera)";
        choices.set(key, pick);
      }
      const keep = g.options.find((o) => o.label === pick)?.id ?? null;
      const drop = g0.options.filter((o) => o.id !== keep).map((o) => o.id).filter((id) => actor.effects.get(id));
      if (drop.length) await actor.deleteEmbeddedDocuments("ActiveEffect", drop, { [MOD]: { v111: true } }).catch(() => {});
      await ctx.addEvent({ type: "effect-choice", actor: actor.name, root: g.root, options: g.options.map((o) => o.label), duplicates: g0.options.length - g.options.length, chosen: pick, how, removed: drop.length, concentration: conc?.id ?? null, why: isNpc ? "criatura (sin espacios de conjuro)" : dec.why });
      if (scene) await ctx.say(scene, `<p><i>${esc(g.root)} sobre ${esc(actor.name)}: ${esc(V.optionLabelEs(pick))}.</i></p>`);
    }
  }

  /* ======================= Rasgos al morir (20) ======================= */
  const deadDone = new Set();
  async function onHostileDeath(token) {
    if (!token?.actor || deadDone.has(token.id) || !ctx.aiActions()) return;
    deadDone.add(token.id);
    // Concentración del hostil: termina (y sus efectos vinculados).
    const concIds = list(token.actor.effects).filter((x) => effStatuses(x).includes("concentrating")).map((x) => x.id);
    if (concIds.length) await token.actor.deleteEmbeddedDocuments("ActiveEffect", concIds).catch(() => {});
    const opts = ctx.aiActions().castOptions(token.actor, { deathOnly: true });
    if (!opts.length) return;
    const scene = token.parent;
    for (const o of opts) {
      const size = o.area?.sizeFt ?? 5;
      const targets = scene.tokens.filter((t) => t.id !== token.id && t.actor && ctx.isAlive(t) && !t.hidden && ctx.tokenDistFt(scene, token, t) <= size + 0.01);
      await ctx.addEvent({ type: "death-burst", npc: token.name, trait: o.label, sizeFt: size, targets: targets.map((t) => t.name) });
      if (!targets.length) { await ctx.say(scene, `<p><i>${esc(token.name)}: ${esc(o.name)} (no alcanza a nadie).</i></p>`); continue; }
      await ctx.aiActions().cast(scene, token, targets, { ...o, cost: null }, { reason: "al morir", areaInfo: { shape: o.area?.shape ?? "emanation", sizeFt: size, enemies: targets.filter((t) => ctx.isPC(t)).length, allies: targets.filter((t) => !ctx.isPC(t)).length } });
    }
  }

  /* ======================= Registro de los PJ y desglose del daño (1, 3) ======================= */
  const breakdowns = new Map(); // `${attacker}|${target}` → { parts, timer, hpBefore, scene, attacker, target }
  // v1.1.2 (punto 8): ejecuciones ya procesadas (identificador de ejecución, no ventana de tiempo).
  const execs = new V112.ExecRegistry();
  async function handlePcRoll(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    if (!actor || !actor.testUserPermission?.(user, "OWNER")) return { ok: false };
    if (!execs.first(data.execId)) {
      await ctx.addEvent({ type: "dup-request", op: "pc-roll", kind: data.kind, pc: actor.name, item: data.item ?? null, execId: String(data.execId).slice(0, 120), total: execs.dups });
      return { ok: true, dup: true };
    }
    const attacker = data.tokenUuid ? await fromUuid(data.tokenUuid).catch(() => null) : null;
    const atk = attacker?.documentName === "Token" ? attacker : watchedToken(actor);
    if (!atk) return { ok: false };
    const targets = [];
    for (const u of (data.targets ?? []).slice(0, 8)) {
      const d = await fromUuid(u).catch(() => null);
      const tok = d?.documentName === "Token" ? d : d?.token ?? null;
      if (tok?.actor) targets.push(tok);
    }
    if (data.kind === "attack") {
      for (const tok of targets) {
        const ac = Number(tok.actor.system?.attributes?.ac?.value) || null;
        const hit = data.fumble ? false : data.crit ? true : ac !== null && Number(data.total) >= ac;
        const targetDead = !ctx.isAlive(tok); // v1.1.4 (#13)
        await ctx.addEvent({ type: "pc-attack", pc: atk.name, item: data.item, activity: data.activity, target: tok.name, total: data.total, ac, hit, crit: !!data.crit, fumble: !!data.fumble, advMode: data.advMode ?? "normal",
          ...(targetDead ? { targetDead: true } : {}), ...(data.grant ? { grant: data.grant } : {}), ...(data.ammo ? { ammo: data.ammo } : {}),
          d20: data.d20 ?? null, formula: data.formula ? String(data.formula).slice(0, 80) : null, execId: data.execId ?? null,
          ...(data.attackMode ? { attackMode: data.attackMode } : {}), ...(data.itemId ? { itemId: data.itemId } : {}), ...(data.critImmune ? { critCancelled: data.critImmune } : {}),
          ...(() => { const w = ctx.advWhy?.(atk, tok, data); return Array.isArray(w) ? { advWhy: w } : {}; })() }); // v1.1.5 (#6)
        // v1.1.17 (#14): con el motor propio lo resuelve la tarjeta del ataque (main.mjs). Aquí sería la segunda vez, y gastaba la marca
        // de Hostigar que ese mismo ataque acababa de poner.
        if (ctx.combatApi?.()?.useMidi?.()) await onAttackResolved({ attacker: atk, target: tok, hit });
        // v1.1.4 (#5, #6, #25, #27): fin del Escondido, impactos del turno (daños acompañantes), trucos de hoja y maniobras.
        await ctx.onPcAttack?.({ attacker: atk, target: tok, hit, crit: !!data.crit, data }).catch?.((err) => ctx.addEvent({ type: "error", where: "v114-pc-attack", msg: err.message }));
      }
      return { ok: true };
    }
    if (data.kind === "damage") {
      for (const tok of targets) {
        if (ctx.isPC(tok)) continue;
        const k = `${atk.id}|${tok.id}`;
        let b = breakdowns.get(k);
        if (!b) { b = { parts: [], scene: tok.parent, attacker: atk, target: tok, hpBefore: ctx.pcDamageBefore?.(tok) ?? ctx.hpOf(tok).value, execIds: [], tries: 0 }; breakdowns.set(k, b); }
        if (data.execId) b.execIds.push(data.execId);
        for (const p of (data.parts ?? []).slice(0, 10)) b.parts.push({ source: data.item ?? "?", formula: String(p.formula ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "").slice(0, 40), total: Number(p.total) || 0, type: p.type ?? null });
        clearTimeout(b.timer);
        b.timer = setTimeout(() => flushBreakdown(k).catch(() => {}), 6000);
      }
      return { ok: true };
    }
    // v1.1.2 (punto 11): curaciones y PG temporales de los PJ (antes no quedaban en el log).
    if (data.kind === "heal") {
      const list = targets.length ? targets : [atk];
      // v1.1.3 (backlog 1.1.3 #2): PG "antes" = el menor entre lo que vio el jugador al tirar y lo que ve el ejecutor ahora
      // (si Midi ya aplicó la curación cuando llega la petición, el del ejecutor sería el "después").
      const before = list.map((t) => ({ t, hp: V113.healHpBefore(data.hpSeen?.[t.uuid], ctx.hpOf(t).value), temp: Number(t.actor?.system?.attributes?.hp?.temp) || 0 }));
      const parts = (data.parts ?? []).slice(0, 6).map((p) => ({ formula: String(p.formula ?? "").replace(/\[[^\]]*\]/g, "").slice(0, 40), total: Number(p.total) || 0, type: p.type ?? "healing" }));
      ctx.onPcHeal?.({ attacker: atk, targets: list, before })?.catch?.(() => {}); // v1.1.4 (#3): curación a un hostil sin confirmar
      setTimeout(() => {
        ctx.addEvent({ type: "pc-heal", pc: atk.name, item: data.item ?? null, activity: data.activity ?? null, execId: data.execId ?? null,
          parts: parts.map((p) => `${p.formula} ${p.type} = ${p.total}`), total: parts.reduce((s, p) => s + p.total, 0),
          targets: before.map(({ t, hp, temp }) => `${t.name}: ${hp}${temp ? `+${temp}` : ""} → ${ctx.hpOf(t).value}${Number(t.actor?.system?.attributes?.hp?.temp) ? `+${Number(t.actor?.system?.attributes?.hp?.temp)}` : ""} PG`) }).catch(() => {});
      }, 3000);
      return { ok: true };
    }
    return { ok: false };
  }
  async function flushBreakdown(k) {
    const b = breakdowns.get(k);
    if (!b?.parts.length) { breakdowns.delete(k); return; }
    const hp = ctx.hpOf(b.target);
    // v1.1.2 (punto 13): si los PG aún no han cambiado (daño de un área, salvaciones en curso), se espera un poco más.
    const total = b.parts.reduce((s, p) => s + p.total, 0);
    const dec = V112.hpAfterDecision({ hpBefore: b.hpBefore, hpNow: hp.value, total, tries: b.tries });
    if (!dec.flush) { b.tries += 1; b.timer = setTimeout(() => flushBreakdown(k).catch(() => {}), 6000); return; }
    breakdowns.delete(k);
    const state = V.hpState(hp.value, hp.max);
    await ctx.addEvent({ type: "pc-damage", pc: b.attacker.name, target: b.target.name, parts: b.parts.map((p) => `${p.source}: ${p.formula} ${p.type ?? ""} = ${p.total}`), total, hpBefore: b.hpBefore, hpAfter: dec.hpAfter, state,
      ...(dec.note ? { note: dec.note } : {}), execIds: b.execIds.slice(0, 6) });
    await ctx.say(b.scene, `<p><i>${esc(V.breakdownLine({ attacker: b.attacker.name, target: b.target.name, parts: b.parts, state, damageEs: DAMAGE_ES }))}</i></p>`);
  }

  /* ======================= Cliente: tiradas de los PJ y plantillas ======================= */
  function clientInit(net) {
    Hooks.on("preCreateActiveEffect", (effect, data, options) => onPreCreateEffect(effect, data, options));
    const send = (payload) => { try { net?.request?.("dg.combat", { op: "pc-roll", ...payload }, 15000).catch(() => {}); } catch (err) { /* sin red */ } };
    const ctxOf = (activity) => {
      const item = activity?.item ?? activity?.parent?.parent ?? null;
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || !actor.isOwner || game.user.isGM) return null;
      const scene = canvas?.scene;
      if (!inDungeon(scene)) return null;
      const tok = (actor.isToken ? actor.token : null) ?? scene.tokens.find((t) => t.actor?.id === actor.id);
      const targets = [...(game.user.targets ?? [])].map((t) => t.document?.uuid).filter(Boolean);
      return { item, actor, tok, targets };
    };
    // v1.1.2 (punto 8): dnd5e 6 llama a la vez a `dnd5e.rollAttack` y a su alias `dnd5e.rollAttackV2` (y lo mismo con el
    // daño): cada tirada se enviaba dos veces. Un solo envío por tirada (la misma lista de tiradas en los dos hooks) y un
    // identificador de ejecución que el ejecutor deduplica.
    const sentRolls = new WeakSet();
    const preHealSeen = new Map(); // v1.1.4 (#13): actorId → { at, hp: { uuid: PG } }
    const execOf = (rolls, activity, phase) => {
      const r = rolls?.[0];
      let use = null;
      try { use = globalThis.MidiQOL?.Workflow?.workflowFor?.(activity)?.id ?? null; } catch (err) { use = null; }
      if (r?.options) r.options.dgExec ??= foundry.utils.randomID();
      return V112.execId({ use: `${use ?? "roll"}:${r?.options?.dgExec ?? "?"}`, phase });
    };
    const onAttack = (rolls, data) => {
      try {
        if (!rolls || sentRolls.has(rolls)) return;
        sentRolls.add(rolls);
        const c = ctxOf(data?.subject);
        if (!c || !c.targets.length) return;
        const r = rolls?.[0];
        if (!r) return;
        const am = Number(r.options?.advantageMode ?? 0);
        const d20 = r.d20?.results?.map?.((x) => x.result) ?? null;
        send({ kind: "attack", actorUuid: c.actor.uuid, tokenUuid: c.tok?.uuid, item: c.item?.name, activity: data.subject?.name ?? null, targets: c.targets,
          total: r.total, crit: !!r.isCritical, fumble: !!r.isFumble, advMode: am > 0 ? "ventaja" : am < 0 ? "desventaja" : "normal",
          d20, formula: r.formula ?? null, execId: execOf(rolls, data?.subject, "attack"),
          attackMode: r.options?.attackMode ?? data?.attackMode ?? null, itemId: c.item?.id ?? null, // v1.1.3 (#6)
          rangeType: data?.subject?.attack?.type?.value ?? null }); // v1.1.5 (#6): cuerpo a cuerpo o a distancia, para advWhy
      } catch (err) { /* nada */ }
    };
    const onDamage = (rolls, data) => {
      try {
        if (!rolls || sentRolls.has(rolls)) return;
        sentRolls.add(rolls);
        const c = ctxOf(data?.subject);
        if (!c) return;
        const parts = (rolls ?? []).map((r) => ({ formula: r.formula, total: r.total, type: r.options?.type ?? null }));
        if (data?.subject?.type === "heal") {
          // v1.1.2 (punto 11): curaciones y PG temporales; sin objetivo marcado, el propio PJ.
          // v1.1.3 (backlog 1.1.3 #2): los PG que ve el jugador al tirar, antes de que Midi aplique la curación.
          const hpSeen = {};
          // v1.1.4 (#13): los PG vistos al empezar el uso (antes de que Midi aplique la curación), si los hay.
          const pre = preHealSeen.get(c.actor.id);
          for (const u of (c.targets.length ? c.targets : [c.tok?.uuid].filter(Boolean))) {
            try { const d = fromUuidSync(u); const v = Number((d?.actor ?? d)?.system?.attributes?.hp?.value); if (Number.isFinite(v)) hpSeen[u] = v; } catch (err) { /* nada */ }
            if (pre && Date.now() - pre.at < 30000 && Number.isFinite(pre.hp[u])) hpSeen[u] = Math.min(hpSeen[u] ?? Infinity, pre.hp[u]);
          }
          if (parts.length) send({ kind: "heal", actorUuid: c.actor.uuid, tokenUuid: c.tok?.uuid, item: c.item?.name, activity: data.subject?.name ?? null, targets: c.targets, parts, hpSeen, execId: execOf(rolls, data?.subject, "heal") });
          return;
        }
        if (!c.targets.length) return;
        // v1.1.9 (#7): la tirada de daño de la activación de una maniobra (Feinting Attack con Midi) no se aplica: el dado lo
        // tira y lo suma el módulo al acertar (pc-maneuver). No va al desglose de daño.
        if (data?.subject?.type !== "attack" && V114.maneuverRuleOf({ identifier: c.item?.system?.identifier ?? "", name: c.item?.name ?? "", originalName: c.item?.flags?.babele?.originalName ?? "" })) return;
        if (parts.length) send({ kind: "damage", actorUuid: c.actor.uuid, tokenUuid: c.tok?.uuid, item: c.item?.name, targets: c.targets, parts, execId: execOf(rolls, data?.subject, "damage") });
        scheduleTemplateCleanup(data?.subject);
      } catch (err) { /* nada */ }
    };
    // v1.1.4 (#13): PG de los objetivos de una curación al empezar el uso.
    Hooks.on("dnd5e.preUseActivity", (activity) => {
      try {
        if (activity?.type !== "heal") return;
        const c = ctxOf(activity);
        if (!c) return;
        const hp = {};
        for (const u of (c.targets.length ? c.targets : [c.tok?.uuid].filter(Boolean))) {
          try { const d = fromUuidSync(u); const v = Number((d?.actor ?? d)?.system?.attributes?.hp?.value); if (Number.isFinite(v)) hp[u] = v; } catch (err) { /* nada */ }
        }
        preHealSeen.set(c.actor.id, { at: Date.now(), hp });
      } catch (err) { /* nada */ }
    });
    Hooks.on("dnd5e.rollAttack", onAttack);
    Hooks.on("dnd5e.rollAttackV2", onAttack);
    Hooks.on("dnd5e.rollDamage", onDamage);
    Hooks.on("dnd5e.rollDamageV2", onDamage);
    // 16: áreas de los PJ sin daño (salvación sin daño): también al terminar el workflow de Midi.
    Hooks.on("midi-qol.RollComplete", (wf) => { try { scheduleTemplateCleanup(wf?.activity); } catch (err) { /* nada */ } });
    Hooks.on("dnd5e.postUseActivity", (activity) => { try { if (activity?.type === "save" && !(activity.damage?.parts ?? []).length) scheduleTemplateCleanup(activity, 8000); } catch (err) { /* nada */ } });
  }

  /** 16: borra la plantilla de un área instantánea del PJ (y el efecto "… Template") unos segundos después. */
  const tplPending = new Set();
  function scheduleTemplateCleanup(activity, delay = 4000) {
    const item = activity?.item ?? activity?.parent?.parent ?? null;
    const actor = activity?.actor ?? item?.actor;
    if (!item || !actor?.isOwner) return;
    const tpl = activity?.target?.template ?? item.system?.target?.template ?? {};
    if (!tpl.type) return;
    const units = activity?.duration?.units ?? item.system?.duration?.units ?? "inst";
    if (!["inst", "", "instantaneous"].includes(units) || activity?.duration?.concentration) return;
    const scene = canvas?.scene;
    if (!inDungeon(scene)) return;
    const k = `${item.uuid}|${Math.floor(Date.now() / 3000)}`;
    if (tplPending.has(k)) return;
    tplPending.add(k);
    setTimeout(async () => {
      tplPending.delete(k);
      let n = 0;
      const effs = list(actor.effects).filter((e) => /template$/i.test(e.name ?? "") && String(e.origin ?? "").startsWith(item.uuid));
      if (effs.length) { await actor.deleteEmbeddedDocuments("ActiveEffect", effs.map((e) => e.id)).catch(() => {}); n += effs.length; }
      const mine = (coll) => list(coll).filter((d) => {
        const f = d.flags?.dnd5e ?? {};
        const o = String(f.origin ?? f.item ?? d.flags?.["midi-qol"]?.originUuid ?? d.flags?.dae?.origin ?? "");
        return (o && (o.startsWith(item.uuid) || o === item.id)) && (d.author?.id ?? d.user?.id ?? game.user.id) === game.user.id;
      });
      const tpls = mine(scene.templates);
      if (tpls.length) { await scene.deleteEmbeddedDocuments("MeasuredTemplate", tpls.map((d) => d.id)).catch(() => {}); n += tpls.length; }
      if (n) report({ type: "template-removed", pc: actor.name, item: item.name, removed: n });
    }, delay);
  }

  /* ======================= Ejecutor: hooks ======================= */
  function executorHooks() {
    Hooks.on("deleteCombat", () => { if (isExec()) execs.clear(); }); // v1.1.2 (punto 8): el registro dura lo que el combate
    Hooks.on("createActiveEffect", (effect, options) => { onCreateEffect(effect, options).catch((err) => ctx.addEvent({ type: "error", where: "v111-createEffect", msg: err.message })); });
    Hooks.on("deleteActiveEffect", (effect) => {
      if (!isExec()) return;
      if (effStatuses(effect).includes("concentrating")) { const a = actorOfEffect(effect); forgetChoices(effect.id); if (a) onConcentrationEnded(a, effect).catch((err) => ctx.addEvent({ type: "error", where: "concentration-end", msg: err.message })); }
      starts.delete(effect.uuid);
    });
    Hooks.on("combatTurnChange", (combat, prior, current) => { onTurnChange(combat, prior, current).catch((err) => ctx.addEvent({ type: "error", where: "v111-turn", msg: err.message })); });
    Hooks.on("updateActor", (actor, changes, options) => {
      if (!isExec() || !foundry.utils.hasProperty(changes, "system.attributes.hp")) return;
      if (!dungeonSceneOfActor(actor, game.scenes, "v111-hp")) return; // v1.1.6 (#1)
      const k = actor.uuid;
      const now = Number(actor.system?.attributes?.hp?.value);
      const prev = options?.[MOD]?.hpBefore?.value ?? hpSeen.get(k); // v1.1.16: sin esto, el primer daño de cada actor no se veía
      hpSeen.set(k, now);
      if (Number.isFinite(prev) && now < prev) onDamaged(actor).catch(() => {});
      if (now <= 0 && actor.type !== "character") releaseGrapplesBy(actor, "cae").catch(() => {});
      if (foundry.utils.hasProperty(changes, "system.traits")) immCache.delete(actor.id);
    });
    Hooks.on("updateToken", (doc, changes) => { if (isExec() && ("x" in changes || "y" in changes)) checkGrappleDistance(doc).catch(() => {}); });
  }
  const hpSeen = new Map();

  /** Petición del cliente: mover la marca (29). */
  function noteMarkMove(actor) { if (actor) markMoves.set(actor.id, Date.now()); }
  // v1.1.2 (punto 18): al terminar una concentración se olvidan sus elecciones y su "mover la marca".

  return { V, clientInit, executorHooks, onPreCreateEffect, removeStatus, dropEffects, marksFor, addMark, onAttackResolved, handlePcRoll, noteMarkMove, concentrationOf, forgetChoices, originOf,
    charmersOf, immunitiesOf, saveRulesOf, releaseGrapplesBy, onHostileDeath, fire, starts };
}
