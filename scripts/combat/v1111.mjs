// v1.1.11 – reacciones de los jugadores contra los ataques de los PNJ (backlog 1.1.11 #4).
//
// Comentarios del 11/12 (Xajmar: «no me salen reacciones al recibir ataques»; Balandil: Cutting Words y Silvery Barbs no
// se pueden usar) y log del 12/12 18:17 (Aren lanza Shield en su propio turno porque nadie se lo ofrece). Midi solo pregunta
// reacciones al objetivo del ataque; Cutting Words y Silvery Barbs se usan contra la tirada de otro.
//
// Decisiones del usuario (13/12): Cutting Words y Silvery Barbs se ofrecen siempre que se puedan usar (usos de Bardic
// Inspiration / espacios); además Shield, Hellish Rebuke, Absorb Elements y Uncanny Dodge.
//
// Quién valida, quién decide y quién aplica (AGENTS.md):
//   - el ejecutor detecta el momento (hooks de Midi en su navegador o el plan B), comprueba la reacción libre, la distancia,
//     la visión y el recurso, y pregunta al jugador (Prompts: ventana con plazo; el ataque del PNJ espera);
//   - el jugador decide en su ventana;
//   - el ejecutor vuelve a comprobar la reacción y el recurso, gasta (reacción, espacio, uso), tira los dados (mensaje en
//     el chat a nombre del PJ) y aplica el efecto: quita el objetivo de los impactos de Midi, cambia el daño
//     (`setDamageRolls`) o crea el efecto (Shield, Absorb Elements, Silvery Barbs).
// Correlación: `execId` = `<workflow de Midi>|<token objetivo>` (o `planB|…`). Si la pregunta caduca o el jugador dice que no,
// no se gasta nada. Los objetos de estas reacciones no se pueden usar desde la ficha dentro de un combate de la mazmorra
// (cliente: `dnd5e.preUseActivity`), para que no se usen fuera de su momento.
//
// Reglas puras en ../rules/v1111.mjs (probadas en Node). Sin probar en Foundry.

import { saveDcOf } from "../rules/v1113.mjs"; // v1.1.13
import { inDungeon } from "../dungeon/scope.mjs";
import * as V1111 from "../rules/v1111.mjs";
import * as V1121 from "../rules/v1121.mjs"; // v1.1.21
import * as V1119 from "../rules/v1119.mjs"; // v1.1.19 (#1): pociones de reacción
import { freeFeat } from "./v1119.mjs"; // v1.1.19 (#4)
import * as V1112 from "../rules/v1112.mjs"; // v1.1.12
import * as P from "./pure.mjs";
import { ownerUserOf } from "./prompt.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const docsOf = (set) => (set ? (set.documents ? [...set.documents] : [...set]).map((t) => t?.document ?? t).filter(Boolean) : []);
const INCAP = ["incapacitated", "unconscious", "paralyzed", "stunned", "petrified"];
const DMG_ES = { acid: "ácido", cold: "frío", fire: "fuego", lightning: "rayo", thunder: "trueno" };
const LABEL = { "cutting-words": "Palabras cortantes", "silvery-barbs": "Púas plateadas", shield: "Escudo", "uncanny-dodge": "Esquiva asombrosa", "absorb-elements": "Absorber elementos", "hellish-rebuke": "Reprensión infernal" };

const labelOf = (o) => LABEL[o.rule.id] ?? o.item.name;

/**
 * @param {object} ctx  { MOD, addEvent, say, isPC, hpOf, isExecutor, combatApi(), turnKey(c), tokenDistFt(sc,a,b),
 *                        canSee(sc,a,b), combatOfToken(t), extendAiDeadline(id, ms), markDefeated(t), net() }
 */
export function initV1111(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
  const prompts = () => ctx.combatApi()?.prompts ?? null;
  const pendingDamage = new Map(); // execId → { subtract, by } (Cutting Words que no convierte en fallo: se resta del daño)

  /* ----------------------- economía y recursos ----------------------- */

  function pcEconomy(tok) {
    const c = ctx.combatOfToken(tok);
    const cbt = c?.combatants?.find?.((x) => x.tokenId === tok.id) ?? null;
    if (!c || !cbt) return null;
    const isTurn = c.combatant?.id === cbt.id;
    return { combat: c, cbt, isTurn, eco: P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(c), isTurn }) };
  }
  const reactionFree = (tok) => { const e = pcEconomy(tok); return !e || (Number(e.eco.reaction) || 0) < 1; };
  async function spendReaction(tok, note) {
    const e = pcEconomy(tok);
    if (!e) return false;
    await e.cbt.setFlag(MOD, "economy", { ...e.eco, reaction: (Number(e.eco.reaction) || 0) + 1, lastNote: note });
    return true;
  }

  const usesLeft = (it) => {
    const u = it?.system?.uses;
    if (!u) return 0;
    if (Number.isFinite(Number(u.value)) && u.max !== "" && u.max != null) return Math.max(0, Number(u.value));
    return Math.max(0, (Number(u.max) || 0) - (Number(u.spent) || 0));
  };
  const hasOwnUses = (it) => { const m = it?.system?.uses?.max; return m !== "" && m != null && Number(m) > 0; };
  const bardicOf = (actor) => list(actor?.items).find((i) => i.system?.identifier === "bardic-inspiration")
    ?? list(actor?.items).find((i) => /^(bardic inspiration|inspiraci[oó]n b[aá]rdica)$/i.test(String(i.name ?? "").trim())) ?? null;
  const spellReady = (it) => {
    const m = it?.system?.method ?? it?.system?.preparation?.mode ?? "spell";
    const prep = Number(it?.system?.prepared ?? (it?.system?.preparation?.prepared ? 1 : 0)) || 0;
    return ["atwill", "innate", "always", "pact"].includes(m) || prep >= 1;
  };

  /** Recurso disponible para una reacción: { ok, kind: "slot"|"uses"|"bardic"|"none", key?, level?, item? } */
  function resourceFor(actor, item, rule) {
    if (rule.cost === "potion") {
      const u = item?.system?.uses ?? {}, hp = actor?.system?.attributes?.hp ?? {};
      const d = V1119.drinkPotion({ usesMax: u.max, spent: u.spent, quantity: item?.system?.quantity, autoDestroy: u.autoDestroy });
      return { ok: !!actor?.items?.get?.(item?.id) && d.ok && (Number(hp.value) || 0) < (Number(hp.max) || 0), kind: "potion", item, drink: d };
    }
    if (rule.cost === "none") return { ok: true, kind: "none" };
    if (rule.cost === "bardic") { const bi = bardicOf(actor); return { ok: !!bi && usesLeft(bi) > 0, kind: "bardic", item: bi }; }
    // Usos propios (p. ej. lanzamiento gratis de una dote); agotados, con espacio si el conjuro está preparado.
    if (hasOwnUses(item) && usesLeft(item) > 0) return { ok: true, kind: "uses", item, level: rule.level ?? 1 };
    if (item.type === "spell" && !spellReady(item)) return { ok: false, kind: hasOwnUses(item) ? "uses" : "slot" };
    const s = V1111.slotFor(actor.system?.spells ?? {}, rule.level ?? 1);
    return { ok: !!s, kind: "slot", key: s?.key ?? null, level: s?.level ?? null };
  }
  async function spendResource(actor, res) {
    if (res.kind === "potion") {
      await ctx.potionExtras?.(actor, res.item); // v1.1.21 (#4): antes de borrarla
      if (res.drink.remove) await actor.deleteEmbeddedDocuments("Item", [res.item.id], { [MOD]: { v1119: "potion" } });
      else await res.item.update(res.drink.update, { [MOD]: { v1119: "potion" } });
      return true;
    }
    if (res.kind === "bardic" || res.kind === "uses") {
      const it = res.item;
      if (!it || usesLeft(it) < 1) return false;
      await it.update({ "system.uses.spent": (Number(it.system?.uses?.spent) || 0) + 1 }, { [MOD]: { v1111: "reaction" } });
      return true;
    }
    if (res.kind === "slot") {
      const cur = Number(actor.system?.spells?.[res.key]?.value) || 0;
      if (cur < 1) return false;
      await actor.update({ [`system.spells.${res.key}.value`]: cur - 1 }, { [MOD]: { v1111: "reaction" } });
      return true;
    }
    return true;
  }

  /* ----------------------- quién puede reaccionar ----------------------- */

  /**
   * PJ de la escena que pueden reaccionar, el objetivo primero.
   * @returns {{ token, actor, user, options: { rule, item, res }[] }[]}
   */
  function reactors(scene, attacker, target, trigger, { damage = 0, damageTypes = [] } = {}) {
    const out = [];
    const pcs = scene.tokens.filter((t) => t.actor && ctx.isPC(t) && (Number(ctx.hpOf(t).value) || 0) > 0);
    pcs.sort((a, b) => (a.id === target.id ? -1 : b.id === target.id ? 1 : 0));
    const why = [];
    for (const tok of pcs) {
      const actor = tok.actor;
      const isTarget = tok.id === target.id;
      const free = reactionFree(tok);
      const incap = INCAP.some((s) => actor.statuses?.has?.(s));
      const options = [];
      for (const item of list(actor.items)) {
        const rule = V1111.reactionOf({ type: item.type, identifier: item.system?.identifier ?? "", name: item.name, originalName: item.flags?.babele?.originalName ?? "" }) ?? potionRule(item);
        if (!rule || rule.trigger !== trigger) continue;
        if (options.some((o) => o.rule.id === rule.id)) continue;
        const res = resourceFor(actor, item, rule);
        // v1.1.12 (#3): sin token del atacante no se puede medir: al objetivo se le ofrece igual (distancia 0); a los demás
        // y Reprensión infernal (necesita al atacante), no.
        const distFt = isTarget && rule.id !== "hellish-rebuke" ? 0 : attacker?.noToken ? null : ctx.tokenDistFt(scene, tok, attacker);
        const seesAttacker = attacker?.noToken ? isTarget : ctx.canSee ? !!ctx.canSee(scene, tok, attacker)?.seen : true;
        if (attacker?.noToken && rule.id === "hellish-rebuke") { why.push(`${actor.name}: ${LABEL[rule.id]} (atacante sin token)`); continue; }
        const av = V1111.reactionAvailable({ rule, isTarget, reactionFree: free, incapacitated: incap, distFt, seesAttacker, trigger, damage, damageTypes, resourceOk: res.ok });
        if (av.offer) options.push({ rule, item, res });
        else why.push(`${actor.name}: ${LABEL[rule.id] ?? item.name} (${av.why})`);
      }
      if (!options.length) continue;
      const user = ownerUserOf(actor, game.users);
      if (!user) { why.push(`${actor.name}: jugador no conectado`); continue; }
      out.push({ token: tok, actor, user, options });
    }
    return { list: out, why };
  }

  /**
   * v1.1.19 (#1): poción que la ficha marca como reacción («De reflejo»). Se ofrece al recibir daño, si sigue en pie. Cada una es
   * una opción más de la misma ventana.
   */
  const healOf = (item) => V1119.reactionPotion({ type: item?.type, subtype: item?.system?.type?.value, activities: item?.system?.activities });
  const potionRule = (item) => (healOf(item) ? { id: `potion-${item.id}`, trigger: "damaged", who: "self", cost: "potion", potion: true } : null);
  async function drink(r, opt, { attacker, execId, via }) {
    const actor = r.actor, formula = V1119.partFormula(healOf(opt.item)?.healing) || "0";
    const roll = await rollAs(actor, formula, `${opt.item.name} (reacción)`);
    const before = Number(ctx.hpOf(r.token).value) || 0;
    await actor.applyDamage([{ value: Math.max(0, Number(roll.total) || 0), type: "healing", properties: new Set() }], { [MOD]: { source: `${opt.item.name} (reacción)` } });
    const after = Number(ctx.hpOf(r.token).value) || 0;
    await ctx.addEvent({ type: "pc-reaction", pc: actor.name, feature: "potion", item: opt.item.name, used: true, trigger: "dañado", attacker: attacker.name, formula, heal: roll.total, hp: `${before} → ${after}`, via, execId });
    await ctx.say(r.token.parent, `<p><i>${esc(actor.name)} bebe ${esc(opt.item.name)} como reacción: ${before} → <b>${after}</b> PG.</i></p>`);
    return { used: "potion", heal: after - before };
  }

  async function ask(r, { title, html, combat }) {
    const p = prompts();
    if (!p) return { answered: false, why: "sin ventanas" };
    if (combat) ctx.extendAiDeadline?.(combat.id, 30000);
    const sec = Math.min(20, Math.max(8, Number(S("reactionPromptSec", 15)) || 15));
    return p.ask({ userId: r.user.id, kind: "reaction11", title, timeoutMs: sec * 1000, html,
      buttons: [...r.options.map((o) => ({ id: o.rule.id, label: labelOf(o) })), { id: "no", label: "Nada" }], data: { actorUuid: r.actor.uuid } });
  }

  /** v1.1.12 (#5): aviso directo a un jugador (por el socket del módulo). */
  function notifyUser(userId, text) {
    if (!userId) return;
    try { ctx.net?.()?.push?.("dg.notice", { userIds: [userId], level: "info", text }); } catch (err) { /* sin red */ }
  }

  /**
   * v1.1.12 (#3, log del 15/12 16:20): el atacante de un workflow de Midi puede llegar sin token (Hipogrifo, Manto oscuro):
   * se busca por el UUID del token, el token del actor en la escena o el combatiente. Sin nada, null.
   */
  function attackerOf(wf, scene) {
    const t = wf?.token?.document ?? wf?.token ?? null;
    if (t) return t;
    try { const u = wf?.tokenUuid ? globalThis.fromUuidSync?.(wf.tokenUuid) : null; if (u) return u.document ?? u; } catch (err) { /* sigue */ }
    const actor = wf?.actor;
    if (!actor || !scene) return null;
    return scene.tokens.find((x) => x.actor === actor || (actor.isToken && x.id === actor.token?.id) || (!actor.isToken && x.actorId === actor.id && !x.actorLink)) ?? null;
  }

  async function rollAs(actor, formula, flavor) {
    const roll = await new Roll(formula, actor.getRollData?.() ?? {}).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor }).catch(() => {});
    return roll;
  }

  /* ----------------------- 1) tras la tirada de ataque ----------------------- */

  /**
   * Un PNJ acierta a un PJ. Ofrece Shield (objetivo), Cutting Words y Silvery Barbs (cualquiera a 60 ft que vea al atacante).
   * @returns {Promise<{ hit: boolean, total: number, ac: number, used: string[] }>}
   */
  async function onHit({ scene, attacker, target, total, ac, natural = null, crit = false, autoCrit = false, execId, via = "midi" }) {
    attacker ??= { id: null, name: "el atacante", actor: null, noToken: true }; // v1.1.12 (#3): sin token del atacante, las reacciones del objetivo siguen ofreciéndose
    let state = { hit: true, total: Number(total) || 0, ac: Number(ac) || 10, used: [], natural: natural == null ? null : Number(natural) };
    if (!isExec() || !inDungeon(scene) || !ctx.isPC(target) || S("pcReactions", true) === false) return state;
    const combat = ctx.combatOfToken(target);
    const { list: rs, why } = reactors(scene, attacker, target, "hit");
    if (!rs.length) { if (why.length) await ctx.addEvent({ type: "pc-reaction-offer", trigger: "impacto", attacker: attacker.name, target: target.name, offered: [], why: why.slice(0, 8), execId }); return state; }
    for (const r of rs) {
      if (!state.hit) break;
      const isTarget = r.token.id === target.id;
      const html = `<p><b>${esc(attacker.name)}</b> ${isTarget ? "te acierta" : `acierta a <b>${esc(target.name)}</b>`} con un ataque${crit ? " <b>crítico</b>" : ""} (<b>${state.total}</b> contra CA ${state.ac}).</p><p>¿Usas tu reacción?</p>`
        + r.options.map((o) => { const c = V1121.critNote(o.rule.id, { crit, auto: autoCrit }); return `<p>· <b>${esc(labelOf(o))}</b>: ${esc(describe(o, r.actor))}${c ? ` <i>${esc(c)}</i>` : ""}</p>`; }).join(""); // v1.1.21 (#2)
      await ctx.addEvent({ type: "pc-reaction-offer", trigger: "impacto", ...(crit ? { crit: true } : {}), pc: r.actor.name, attacker: attacker.name, target: target.name, offered: r.options.map((o) => o.rule.id), execId });
      const ans = await ask(r, { title: "Reacción", html, combat });
      const opt = ans.answered ? r.options.find((o) => o.rule.id === ans.button) : null;
      if (!opt) { await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, used: false, decision: ans.answered ? (ans.closed ? "no (cierra la ventana)" : "no") : ans.timedOut ? "sin respuesta" : ans.why ?? "sin jugador", shown: ans.shown ?? null, ms: ans.ms ?? null, trigger: "impacto", execId }); continue; }
      // Autoridad: reacción y recurso siguen libres.
      const res = resourceFor(r.actor, opt.item, opt.rule);
      if (!reactionFree(r.token) || !res.ok) { await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, feature: opt.rule.id, used: false, decision: "reacción o recurso ya gastados", execId }); continue; }
      await spendResource(r.actor, res);
      await spendReaction(r.token, labelOf(opt));
      const before = state.total;
      let detail = "";
      if (opt.rule.id === "shield") {
        await shieldEffect(r.actor, opt.item);
        state.ac += 5;
        detail = `CA ${state.ac - 5} → ${state.ac}`;
      } else if (opt.rule.id === "cutting-words") {
        const die = r.actor.system?.scale?.bard?.inspiration?.formula ?? r.actor.system?.scale?.bard?.inspiration ?? "1d6";
        const roll = await rollAs(r.actor, String(die?.formula ?? die), `${opt.item.name}: resta a la tirada de ${attacker.name}`);
        const missNow = !V1111.stillHits({ total: state.total - roll.total, ac: state.ac, natural });
        if (missNow) { state.total -= roll.total; detail = `−${roll.total} al ataque`; }
        else { pendingDamage.set(execId, { subtract: roll.total, by: r.actor.name }); detail = `−${roll.total} al daño (el ataque sigue impactando)`; }
      } else if (opt.rule.id === "silvery-barbs") {
        const reroll = (await rollAs(r.actor, "1d20", `${opt.item.name}: ${attacker.name} repite el d20`)).total;
        const sb = V1111.silveryBarbs({ total: state.total, d20: Number(natural) || 10, reroll });
        state.total = sb.total;
        natural = sb.d20;
        state.natural = sb.d20; // v1.1.19 (#19): el d20 final decide si sigue siendo crítico
        detail = `d20 ${sb.changed ? `→ ${sb.d20}` : "sin cambio"}`;
        await silveryBarbsAdvantage(scene, r, combat).catch((err) => ctx.addEvent({ type: "error", where: "v1111-barbs-adv", msg: err.message }));
      }
      state.hit = V1111.stillHits({ total: state.total, ac: state.ac, natural });
      state.used.push(opt.rule.id);
      // v1.1.21 (#2): si el ataque era crítico, se dice siempre en qué queda.
      const wasCrit = crit, critNow = wasCrit && state.hit && (autoCrit || opt.rule.id !== "silvery-barbs" || natural === 20);
      const critText = V1121.critOutcome({ wasCrit, hit: state.hit, crit: critNow, natural, auto: autoCrit });
      await ctx.addEvent({ type: "pc-reaction", ...(wasCrit ? { critBefore: true, critAfter: critNow } : {}), pc: r.actor.name, feature: opt.rule.id, item: opt.item.name, used: true, trigger: "impacto", attacker: attacker.name, target: target.name,
        totalBefore: before, total: state.total, ac: state.ac, hit: state.hit, detail, resource: res.kind === "slot" ? `espacio ${res.key}` : res.kind === "none" ? null : `${res.item?.name ?? "usos"}`, via, execId });
      await ctx.say(scene, `<p><i>${esc(r.actor.name)} usa ${esc(labelOf(opt))} (${esc(detail)}): el ataque de ${esc(attacker.name)} ${state.hit ? "sigue impactando" : "<b>falla</b>"}${critText ? ` y ${esc(critText)}` : ""}.</i></p>`);
      if (wasCrit) crit = critNow;
    }
    return state;
  }

  function describe(o, actor) {
    switch (o.rule.id) {
      case "shield": return "+5 a la CA hasta el inicio de tu turno (también contra este ataque)" + costText(o);
      case "cutting-words": return `resta tu dado de inspiración bárdica a la tirada (si no basta para fallar, se resta del daño). Gasta 1 uso (te quedan ${usesLeft(o.res.item)})`;
      case "silvery-barbs": return "repite el d20 del atacante y se queda con el menor; das ventaja en su siguiente tirada a quien elijas" + costText(o);
      case "uncanny-dodge": return "recibes la mitad del daño de este ataque";
      case "absorb-elements": return "resistencia a ese daño y +1d6 de ese tipo en tu siguiente golpe cuerpo a cuerpo" + costText(o);
      case "hellish-rebuke": return "el atacante hace una salvación de Destreza o recibe daño de fuego" + costText(o);
      default: return o.rule.potion ? `recuperas ${V1119.partFormula(healOf(o.item)?.healing)} PG. Gasta la poción` : "";
    }
  }
  function costText(o) {
    if (o.res.kind === "uses") return `. Gasta 1 uso de ${o.item.name} (te quedan ${usesLeft(o.item)})`;
    if (o.res.kind === "slot") return `. Gasta un espacio de nivel ${o.res.level}${o.res.key === "pact" ? " (pacto)" : ""}`;
    return "";
  }

  async function shieldEffect(actor, item) {
    const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: item?.name ?? "Escudo", img: item?.img ?? "icons/svg/shield.svg", origin: item?.uuid ?? null, transfer: false, disabled: false,
      changes: [{ key: "system.attributes.ac.bonus", mode: ADD, value: "+5" }],
      duration: { rounds: 1, startRound: game.combat?.round ?? null, startTurn: game.combat?.turn ?? null },
      flags: { [MOD]: { v1111: "shield" }, dae: { specialDuration: ["turnStart"] } }
    }]);
  }

  async function silveryBarbsAdvantage(scene, r, combat) {
    const allies = scene.tokens.filter((t) => t.actor && ctx.isPC(t) && (Number(ctx.hpOf(t).value) || 0) > 0 && ctx.tokenDistFt(scene, r.token, t) <= 60);
    if (!allies.length) return;
    const p = prompts();
    const ans = p ? await p.ask({ userId: r.user.id, kind: "reaction11-ally", title: "Púas plateadas: ventaja", timeoutMs: 15000,
      html: "<p>¿A quién das ventaja en su siguiente tirada de ataque, prueba o salvación (1 minuto)?</p>",
      buttons: [...allies.slice(0, 8).map((t) => ({ id: t.id, label: t.name })), { id: "no", label: "A nadie" }], data: {} }) : { answered: false };
    const t = ans.answered ? allies.find((x) => x.id === ans.button) : null;
    if (!t) return;
    await t.actor.createEmbeddedDocuments("ActiveEffect", [{
      name: "Púas plateadas: ventaja", img: "icons/svg/upgrade.svg", transfer: false, disabled: false,
      changes: [{ key: "flags.midi-qol.advantage.all", mode: CONST.ACTIVE_EFFECT_MODES?.CUSTOM ?? 0, value: "1" }],
      duration: { seconds: 60 }, flags: { [MOD]: { v1111: "silvery-barbs" }, dae: { specialDuration: ["1Attack", "isSave", "isCheck"] } }
    }]);
    await ctx.addEvent({ type: "pc-reaction-effect", feature: "silvery-barbs", by: r.actor.name, to: t.name, effect: "ventaja en la siguiente tirada (1 min)" });
  }

  /* ----------------------- 2) con el daño tirado ----------------------- */

  /**
   * Uncanny Dodge, Absorb Elements y el resto de Cutting Words, antes de aplicar el daño a un PJ.
   * @param {{ parts: { type: string|null, value: number }[] }} o
   * @returns {Promise<{ parts: { type: string|null, value: number }[], changed: boolean, used: string[] }>}
   */
  async function onDamageRoll({ scene, attacker, target, parts, execId, via = "midi" }) {
    attacker ??= { id: null, name: "el atacante", actor: null, noToken: true }; // v1.1.12 (#3): sin token del atacante, las reacciones del objetivo siguen ofreciéndose
    const pend = pendingDamage.get(execId) ?? null;
    pendingDamage.delete(execId);
    let mods = { halveAll: false, resistTypes: [], subtract: pend?.subtract ?? 0 };
    const used = [];
    if (isExec() && inDungeon(scene) && ctx.isPC(target) && S("pcReactions", true) !== false) {
      const damage = parts.reduce((s, p) => s + (Number(p.value) || 0), 0);
      const types = [...new Set(parts.map((p) => p.type).filter(Boolean))];
      const { list: rs } = reactors(scene, attacker, target, "damage-roll", { damage, damageTypes: types });
      const r = rs.find((x) => x.token.id === target.id);
      if (r) {
        const elem = types.filter((t) => V1111.ELEMENTAL.includes(t));
        const html = `<p><b>${esc(attacker.name)}</b> te va a hacer <b>${damage}</b> de daño (${types.map((t) => esc(DMG_ES[t] ?? t)).join(", ")}).</p><p>¿Usas tu reacción?</p>`
          + r.options.map((o) => `<p>· <b>${esc(labelOf(o))}</b>: ${esc(describe(o, r.actor))}</p>`).join("");
        await ctx.addEvent({ type: "pc-reaction-offer", trigger: "daño", pc: r.actor.name, attacker: attacker.name, offered: r.options.map((o) => o.rule.id), damage, execId });
        const ans = await ask(r, { title: "Reacción", html, combat: ctx.combatOfToken(target) });
        const opt = ans.answered ? r.options.find((o) => o.rule.id === ans.button) : null;
        if (opt) {
          const res = resourceFor(r.actor, opt.item, opt.rule);
          if (reactionFree(r.token) && res.ok) {
            await spendResource(r.actor, res);
            await spendReaction(r.token, labelOf(opt));
            if (opt.rule.id === "uncanny-dodge") mods.halveAll = true;
            if (opt.rule.id === "absorb-elements") { mods.resistTypes = elem; await absorbEffect(r.actor, opt.item, elem[0]); }
            used.push(opt.rule.id);
          } else await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, feature: opt.rule.id, used: false, decision: "reacción o recurso ya gastados", execId });
        } else await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, used: false, decision: ans.answered ? (ans.closed ? "no (cierra la ventana)" : "no") : ans.timedOut ? "sin respuesta" : ans.why ?? "sin jugador", shown: ans.shown ?? null, ms: ans.ms ?? null, trigger: "daño", execId });
      }
    }
    if (!mods.halveAll && !mods.resistTypes.length && !mods.subtract) return { parts, changed: false, used };
    const out = V1111.reactionDamage(parts, mods);
    await ctx.addEvent({ type: "pc-reaction", pc: target.name, feature: used.join("+") || "cutting-words", used: true, trigger: "daño", damageBefore: out.before, damageAfter: out.after,
      ...(mods.subtract ? { cuttingWords: `−${mods.subtract} (${pend?.by})` } : {}), ...(mods.resistTypes.length ? { resist: mods.resistTypes } : {}), ...(mods.halveAll ? { halved: true } : {}), via, execId });
    await ctx.say(scene, `<p><i>Reacción contra el daño de ${esc(attacker.name)} a ${esc(target.name)}: ${out.before} → <b>${out.after}</b>.</i></p>`);
    return { parts: out.parts, changed: true, used };
  }

  async function absorbEffect(actor, item, type) {
    if (!type) return;
    const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: `${item?.name ?? "Absorber elementos"} (${DMG_ES[type] ?? type})`, img: item?.img ?? "icons/svg/fire-shield.svg", origin: item?.uuid ?? null, transfer: false, disabled: false,
      changes: [{ key: "system.bonuses.mwak.damage", mode: ADD, value: `+1d6[${type}]` }],
      duration: { rounds: 1, startRound: game.combat?.round ?? null, startTurn: game.combat?.turn ?? null },
      flags: { [MOD]: { v1111: "absorb-elements" }, dae: { specialDuration: ["1Hit:mwak", "turnEnd"] } }
    }]);
  }

  /* ----------------------- 3) después del daño ----------------------- */

  /** Hellish Rebuke y pociones de reacción, tras recibir daño. */
  async function afterDamaged({ scene, attacker, target, before, after, lost = null, execId = null, via = "midi" }) {
    attacker ??= { id: null, name: "el atacante", actor: null, noToken: true }; // v1.1.12 (#3): sin token del atacante, las reacciones del objetivo siguen ofreciéndose
    if (!isExec() || !inDungeon(scene) || !ctx.isPC(target) || S("pcReactions", true) === false) return null;
    const damage = Number(lost) || Math.max(0, (Number(before) || 0) - (Number(after) || 0)); // v1.1.18 (#12): también lo que absorben los PG temporales
    if (damage <= 0 || (Number(after) || 0) <= 0) return null;
    const { list: rs } = reactors(scene, attacker, target, "damaged", { damage });
    const r = rs.find((x) => x.token.id === target.id);
    if (!r) return null;
    await ctx.addEvent({ type: "pc-reaction-offer", trigger: "dañado", pc: r.actor.name, attacker: attacker.name, offered: r.options.map((o) => o.rule.id), damage, execId });
    const ans = await ask(r, { title: "Reacción", combat: ctx.combatOfToken(target),
      html: `<p><b>${esc(attacker.name)}</b> te ha hecho ${damage} de daño.</p><p>¿Usas tu reacción?</p>` + r.options.map((o) => `<p>· <b>${esc(labelOf(o))}</b>: ${esc(describe(o, r.actor))}</p>`).join("") });
    const opt = ans.answered ? r.options.find((o) => o.rule.id === ans.button) : null;
    if (!opt) { await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, used: false, decision: ans.answered ? (ans.closed ? "no (cierra la ventana)" : "no") : ans.timedOut ? "sin respuesta" : ans.why ?? "sin jugador", shown: ans.shown ?? null, ms: ans.ms ?? null, trigger: "dañado", execId }); return null; }
    const res = resourceFor(r.actor, opt.item, opt.rule);
    if (!reactionFree(r.token) || !res.ok) { await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, feature: opt.rule.id, used: false, decision: "reacción o recurso ya gastados", execId }); return null; }
    await spendResource(r.actor, res);
    await spendReaction(r.token, labelOf(opt));
    if (opt.rule.potion) return drink(r, opt, { attacker, execId, via });
    // Hellish Rebuke: salvación de Destreza del atacante contra la CD de conjuros; 2d10 de fuego (+1d10 por nivel), mitad si salva.
    const dc = Number(r.actor.system?.attributes?.spell?.dc) || (8 + (Number(r.actor.system?.attributes?.prof) || 2) + (Number(r.actor.system?.abilities?.[r.actor.system?.attributes?.spellcasting ?? "cha"]?.mod) || 0));
    // v1.1.12 (#5): la salvación del PNJ, visible para todos (antes la tiraba el GM y el jugador no la veía).
    const sv = await attacker.actor.rollSavingThrow({ ability: "dex", target: dc }, { configure: false }, { create: true, rollMode: globalThis.CONST?.DICE_ROLL_MODES?.PUBLIC ?? "publicroll" }).then((x) => (Array.isArray(x) ? x[0] : x)).catch(() => null);
    const saved = (sv?.total ?? -1) >= dc;
    const roll = await rollAs(r.actor, V1111.hellishRebukeFormula(res.level ?? 1), `${opt.item.name}: fuego contra ${attacker.name}`);
    const dmg = saved ? Math.floor(roll.total / 2) : roll.total;
    const hp0 = ctx.hpOf(attacker).value;
    if (dmg > 0) await attacker.actor.applyDamage([{ value: dmg, type: "fire", properties: new Set() }]);
    if ((Number(ctx.hpOf(attacker).value) || 0) <= 0) await ctx.markDefeated?.(attacker)?.catch?.(() => {});
    await ctx.addEvent({ type: "pc-reaction", pc: r.actor.name, feature: opt.rule.id, item: opt.item.name, used: true, trigger: "dañado", attacker: attacker.name, dc, save: sv?.total ?? null, saved, damage: dmg,
      hp: `${hp0} → ${ctx.hpOf(attacker).value}`, resource: res.kind === "slot" ? `espacio ${res.key}` : res.item?.name ?? null, via, execId });
    await ctx.say(scene, `<p><i>${esc(r.actor.name)} usa ${esc(labelOf(opt))} contra ${esc(attacker.name)} (DES ${sv?.total ?? "?"} contra CD ${dc}): ${saved ? "salva a medias" : "falla"}, <b>${dmg}</b> de fuego.</i></p>`);
    // v1.1.12 (#5): el resultado, también como aviso al jugador que reaccionó.
    notifyUser(r.user?.id, `${labelOf(opt)}: ${attacker.name} ${saved ? "supera" : "falla"} la salvación de Destreza (${sv?.total ?? "?"} contra CD ${dc}) y recibe ${dmg} de fuego${saved ? " (la mitad)" : ""}.`);
    return { used: opt.rule.id, damage: dmg };
  }

  /* ----------------------- hooks ----------------------- */

  function registerMidiHooks() {
    // Antes que Desviar ataques (v112): si la reacción convierte el impacto en fallo, el objetivo sale de los impactos.
    Hooks.on("midi-qol.AttackRollComplete", async (wf) => {
      try {
        if (!isExec() || !wf || wf.activity?.type !== "attack" || wf.actor?.type === "character") return;
        for (const tDoc of docsOf(wf.hitTargets)) {
          if (!tDoc?.actor || !ctx.isPC(tDoc) || !inDungeon(tDoc.parent)) continue;
          const attacker = attackerOf(wf, tDoc.parent); // v1.1.12 (#3)
          const natural = (() => { try { return wf.attackRoll?.d20?.total ?? wf.attackRoll?.dice?.[0]?.total ?? null; } catch (err) { return null; } })();
          const ac = Number(tDoc.actor.system?.attributes?.ac?.value) || 10;
          const res = await onHit({ scene: tDoc.parent, attacker, target: tDoc, total: wf.attackTotal ?? wf.attackRoll?.total, ac, natural, crit: !!wf.isCritical, execId: `${wf.id}|${tDoc.id}`, via: "midi" });
          // v1.1.21 (#2): si resuelve Midi, Púas plateadas también quita el crítico (un solo objetivo: el crítico es de toda la tirada).
          if (res.hit && wf.isCritical && res.used.includes("silvery-barbs") && Number(res.natural) < (Number(wf.activity?.attack?.critical?.threshold) || 20) && docsOf(wf.hitTargets).length === 1) {
            wf.isCritical = false;
            await ctx.addEvent({ type: "crit-cancelled", npc: attacker?.name ?? null, target: tDoc.name, why: `Púas plateadas: d20 ${res.natural}`, via: "midi" });
          }
          if (!res.hit) {
            for (const set of [wf.hitTargets, wf.hitTargetsEC]) {
              if (!set) continue;
              for (const x of [...set]) if ((x?.document ?? x)?.id === tDoc.id) set.delete(x);
            }
            if (res.total !== (wf.attackTotal ?? null)) wf.attackTotal = res.total;
          }
        }
      } catch (err) { ctx.addEvent({ type: "error", where: "v1111-hit", msg: err.message }).catch?.(() => {}); }
    });
    Hooks.on("midi-qol.DamageRollComplete", async (wf) => {
      try {
        if (!isExec() || !wf || wf.actor?.type === "character") return;
        const tDoc = docsOf(wf.hitTargets).find((t) => t?.actor && ctx.isPC(t) && inDungeon(t.parent));
        if (!tDoc) return;
        const attacker = attackerOf(wf, tDoc.parent); // v1.1.12 (#3)
        const rolls = list(wf.damageRolls);
        const parts = rolls.map((r) => ({ type: r.options?.type ?? null, value: Number(r.total) || 0 }));
        const res = await onDamageRoll({ scene: tDoc.parent, attacker, target: tDoc, parts, execId: `${wf.id}|${tDoc.id}`, via: "midi" });
        if (!res.changed) return;
        const R = CONFIG.Dice?.DamageRoll ?? Roll;
        const out = [];
        for (let i = 0; i < rolls.length; i++) {
          if (res.parts[i].value === parts[i].value) { out.push(rolls[i]); continue; }
          const nr = new R(String(res.parts[i].value), {}, { ...(rolls[i].options ?? {}) });
          await nr.evaluate();
          out.push(nr);
        }
        if (typeof wf.setDamageRolls === "function") await wf.setDamageRolls(out);
        else await ctx.addEvent({ type: "error", where: "v1111-damage", msg: "Midi sin setDamageRolls: la reacción no cambió el daño" });
      } catch (err) { ctx.addEvent({ type: "error", where: "v1111-damage", msg: err.message }).catch?.(() => {}); }
    });
  }

  function executorHooks() {
    registerMidiHooks();
    // Shield dura hasta el inicio del turno del PJ (además de la duración especial de DAE, por si no está).
    Hooks.on("combatTurnChange", async (combat, prior, current) => {
      try {
        if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
        const tok = current?.tokenId ? combat.scene?.tokens?.get(current.tokenId) : null;
        const old = list(tok?.actor?.effects).filter((e) => e.getFlag?.(MOD, "v1111") === "shield").map((e) => e.id);
        if (old.length) await tok.actor.deleteEmbeddedDocuments("ActiveEffect", old).catch(() => {});
      } catch (err) { /* nada */ }
    });
  }

  /* ----------------------- cliente ----------------------- */

  /** Estas reacciones solo se usan desde la ventana del módulo durante un combate de la mazmorra. */
  function clientInit() {
    // #14: traza de la ventana de confirmación de objetivos de Midi (no se veía en el registro).
    const seenConfirm = new WeakSet();
    const onRender = (app) => {
      try {
        if (game.user.isGM || !app || seenConfirm.has(app) || !/TargetConfirm/i.test(app.constructor?.name ?? "")) return;
        seenConfirm.add(app);
        const wf = app.workflow ?? app.options?.workflow ?? null;
        const item = wf?.item ?? app.item ?? app.options?.item ?? null;
        const tok = item?.actor?.getActiveTokens?.(false, true)?.[0] ?? null;
        if (tok && !inDungeon(tok.parent)) return;
        ctx.net?.()?.request?.("dg.trace", { step: "pc-target-confirm", pc: item?.actor?.name ?? null, item: item?.name ?? null, activity: wf?.activity?.name ?? null,
          targets: [...(game.user.targets ?? [])].map((t) => t.name).slice(0, 6), dialog: app.constructor?.name ?? null }).catch?.(() => {});
      } catch (err) { /* nada */ }
    };
    Hooks.on("renderApplicationV2", onRender);
    Hooks.on("renderApplication", onRender);
    Hooks.on("dnd5e.preUseActivity", (activity) => {
      try {
        const item = activity?.item ?? activity?.parent?.parent;
        const actor = item?.actor;
        if (!actor || game.user.isGM) return true;
        // #9: conjuro de nivel ≥ 1 con los usos agotados que la actividad no gasta ni pide espacio (Shield of Faith de Darian).
        if (item.type === "spell") {
          const tok0 = actor.getActiveTokens?.(false, true)?.[0] ?? null;
          if (tok0 && inDungeon(tok0.parent)) {
            // v1.1.12 (#2, Darian 14/12): con los usos agotados solo se lanza si se va a gastar un espacio que el PJ tiene.
            const lv = Number(item.system?.level) || 0;
            const method = item.system?.method ?? item.system?.preparation?.mode ?? "spell";
            const sp = actor.system?.spells ?? {};
            const slotAvailable = Array.from({ length: 10 - Math.max(1, lv) }, (_, i) => Math.max(1, lv) + i).some((n) => Number(sp[`spell${n}`]?.value) > 0)
              || (Number(sp.pact?.value) > 0 && Number(sp.pact?.level) >= lv);
            const fc = V1112.freeCastBlocked2({ level: lv, usesMax: hasOwnUses(item) ? Number(item.system.uses.max) : 0, usesLeft: usesLeft(item),
              consumesSlot: !!activity?.consumption?.spellSlot && ["spell", "prepared", "always", "pact"].includes(method), slotAvailable, atWill: ["atwill", "ritual"].includes(method) });
            if (fc.blocked && !freeFeat(actor, item)) { // v1.1.19 (#4): Enemigo predilecto paga Marca del cazador sin espacios
              ui.notifications?.warn?.(`${item.name}: ${fc.why} (se recupera con el descanso). No se lanza.`);
              ctx.net?.()?.request?.("dg.trace", { step: "pc-reaction-denied", pc: actor.name, item: item.name, feature: "free-cast", why: fc.why }).catch?.(() => {});
              return false;
            }
          }
        }
        const rule = V1111.reactionOf({ type: item.type, identifier: item.system?.identifier ?? "", name: item.name, originalName: item.flags?.babele?.originalName ?? "" });
        if (!rule) return true;
        const tok = actor.getActiveTokens?.(false, true)?.[0] ?? null;
        if (!tok || !inDungeon(tok.parent)) return true;
        const inCombat = game.combats?.some?.((c) => c.started && c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tok.id));
        if (!inCombat) return true;
        ui.notifications?.info?.(`${item.name}: en la mazmorra se usa desde la ventana de reacción que sale cuando toca (${LABEL[rule.id]}).`);
        ctx.net?.()?.request?.("dg.trace", { step: "pc-reaction-denied", pc: actor.name, item: item.name, feature: rule.id, why: "fuera de su desencadenante" }).catch?.(() => {});
        return false;
      } catch (err) { return true; }
    });
    if (game.modules.get("midi-qol")?.active) {
      // #7: resultado de Empujar / Agarrar para el jugador (la salvación del PNJ la tira Midi en el GM y no se veía).
      Hooks.on("midi-qol.RollComplete", (wf) => {
        try {
          const item = wf?.item ?? wf?.activity?.item;
          const actor = wf?.actor;
          if (!actor?.isOwner || game.user.isGM || !item) return;
          const option = V1111.unarmedOption({ itemIdentifier: item.system?.identifier ?? "", itemName: `${item.name ?? ""} ${item.flags?.babele?.originalName ?? ""}`,
            activityName: wf.activity?.name, activityIdentifier: wf.activity?.identifier });
          if (!option) return;
          const tok = actor.getActiveTokens?.(false, true)?.[0] ?? null;
          if (!tok || !inDungeon(tok.parent)) return;
          const saved = new Set(docsOf(wf.saves).map((t) => t.id));
          const failed = new Set(docsOf(wf.failedSaves).map((t) => t.id));
          const dc = saveDcOf(wf.activity?.save ? wf.activity : wf.saveActivity).dc; // v1.1.13
          const display = Array.isArray(wf.saveDisplayData) ? wf.saveDisplayData : [];
          for (const t of docsOf(wf.targets)) {
            const d = display.find((x) => (x?.target?.document ?? x?.target)?.id === t.id || x?.name === t.name) ?? null;
            const total = Number(d?.rollTotal ?? d?.total);
            const isSaved = saved.has(t.id) ? true : failed.has(t.id) ? false : null;
            const text = V1111.unarmedResultText({ option, target: t.name, ability: d?.ability ?? null, total: Number.isFinite(total) ? total : null, dc, saved: isSaved });
            ui.notifications?.info?.(text);
            ctx.net?.()?.request?.("dg.trace", { step: "pc-shove", pc: actor.name, option, target: t.name, total: Number.isFinite(total) ? total : null, dc, saved: isSaved, text }).catch?.(() => {});
          }
        } catch (err) { /* nada */ }
      });
      // Midi no las ofrece por su cuenta (las ofrece el módulo).
      Hooks.on("midi-qol.ReactionFilter", (reactions, options, triggerType, uuids) => {
        try {
          for (let i = (reactions?.length ?? 0) - 1; i >= 0; i--) {
            const a = reactions[i];
            const item = a?.item ?? a?.parent?.parent ?? null;
            if (!item?.actor) continue;
            const rule = V1111.reactionOf({ type: item.type, identifier: item.system?.identifier ?? "", name: item.name, originalName: item.flags?.babele?.originalName ?? "" });
            if (!rule) continue;
            if (Array.isArray(uuids)) { const k = uuids.indexOf(a.uuid); if (k >= 0) uuids.splice(k, 1); }
            reactions.splice(i, 1);
          }
        } catch (err) { /* nada */ }
        return true;
      });
    }
  }

  return { onHit, onDamageRoll, afterDamaged, executorHooks, clientInit, reactors };
}
