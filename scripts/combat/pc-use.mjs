// v1.1.15 (lote 0): lo que hace el ejecutor cuando un PJ usa una actividad que no es una tirada de ataque: salvaciones sin
// daño, áreas que alcanzan a otros PJ y efectos sobre aliados, enemigos o uno mismo. Antes solo lo hacía Midi-QOL (el motor
// propio se limitaba a las salvaciones de los hostiles marcados).

import * as V1115 from "../rules/v1115.mjs";
import { saveDcOf } from "../rules/v1113.mjs";
import { interposeShieldOn } from "./v1119.mjs"; // v1.1.19 (#9)

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * @param {object} ctx  { MOD, addEvent, say, isPC, isAlive, hpOf, npcSave, onPcDamaged, tokensOfActor, inEncounter(tok), combatApi(), v111(), sceneOfActor(actor), S(key, def) }
 */
export function initPcUse(ctx) {
  const seen = new Set(); // mensajes de uso ya resueltos
  const first = (id) => { if (!id) return true; if (seen.has(id)) return false; seen.add(id); if (seen.size > 500) seen.delete(seen.values().next().value); return true; };

  /** Documento de un objetivo de tarjeta (token o actor) → { actor, token }. */
  async function resolveTarget(uuid) {
    const doc = await fromUuid(uuid ?? "").catch(() => null);
    const token = doc?.documentName === "Token" || (doc?.actor && doc?.parent?.tokens) ? doc : null;
    const actor = token ? token.actor : doc?.actor ?? (doc instanceof Actor ? doc : null);
    return { actor: actor ?? null, token: token ?? actor?.token ?? (actor ? ctx.tokensOfActor(actor)[0] ?? null : null) };
  }

  /** La concentración que mantiene un efecto: los efectos que pone se quitan con ella. */
  const linkOf = (act) => { const c = ctx.v111?.()?.concentrationOf?.(act?.actor ?? act?.item?.actor, act?.item); return c ? { concOf: c.uuid } : null; };
  const effectsOn = (act, target, o) => ctx.combatApi().activityEffects(act, target, { ...o, extraFlags: linkOf(act) }).catch((err) => { ctx.addEvent({ type: "error", where: "pc-effects", msg: err.message }); return []; });

  /** Salvación de un objetivo (hostil o PJ) contra la actividad de un PJ. */
  async function saveOf(act, actor, t) {
    if (!ctx.isPC(t.token)) return ctx.npcSave(t.actor, t.token, act);
    const ability = [...(act.save?.ability ?? [])][0] ?? "dex";
    const { dc } = saveDcOf(act);
    const r = await ctx.combatApi().rollPcSave(t.actor, t.token, { ability, dc, what: act.item?.name ?? "conjuro", source: actor });
    return { ability, dc, total: r.total, success: dc !== null && r.total !== null && r.total >= dc };
  }
  const saveText = (sv) => `salvación de ${CONFIG.DND5E?.abilities?.[sv.ability]?.abbreviation ?? sv.ability}, ${sv.auto ? sv.auto : `${sv.total} vs CD ${sv.dc ?? "?"}: ${sv.success ? "salva" : "falla"}`}`;

  /** Actividad de salvación sin daño contra sus objetivos: cada uno salva y recibe los efectos si falla. */
  async function saveNoDamage(act, actor, uuids) {
    const spell = act.item?.name ?? "conjuro";
    if (!list(act.effects).length) await ctx.addEvent({ type: "pc-save-no-effects", pc: actor.name, spell, note: "la actividad no tiene efectos en sus datos: solo se tiran las salvaciones" });
    const out = [], pushes = [];
    for (const uuid of uuids) {
      const t = await resolveTarget(uuid);
      if (!t.actor || !t.token || !ctx.isAlive(t.token)) continue;
      if (!ctx.isPC(t.token) && !ctx.inEncounter(t.token)) continue;
      const sv = await saveOf(act, actor, t);
      const effects = await effectsOn(act, t.actor, { success: sv.success, why: `${actor.name}: ${spell}` });
      await ctx.addEvent({ type: "pc-save-effects", pc: actor.name, target: t.token.name, spell, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success, legendary: !!sv.legendary, effects });
      await ctx.say(t.token.parent, `<p><b>${esc(t.token.name)}</b> (${esc(saveText(sv))}) contra ${esc(spell)}${effects.length ? `: ${esc(effects.join(", "))}` : sv.success ? "" : " (sin efectos en los datos de la actividad)"}.</p>`);
      out.push({ target: t.token.name, success: sv.success, effects });
      if (!sv.success) pushes.push({ act, token: t.token });
    }
    if (pushes.length) await ctx.pushAll(actor, pushes); // v1.1.17 (#7)
    return out;
  }

  /** Daño de un área de un PJ sobre otro PJ (o él mismo): también salvan y lo reciben. */
  async function saveDamageOnPc(act, actor, t, damages, formulas) {
    const spell = act.item?.name ?? "conjuro";
    const sv = await saveOf(act, actor, t);
    const onSave = act.damage?.onSave ?? "half";
    let mult = !sv.success || onSave === "full" ? 1 : onSave === "none" ? 0 : 0.5;
    // v1.1.19 (#9): Shield Master (Interpose Shield).
    mult = await interposeShieldOn({ token: t.token, ability: sv.ability, success: sv.success, onSave, mult, damage: damages.reduce((s, d) => s + d.value, 0), what: spell });
    const before = Number(ctx.hpOf(t.token).value) || 0;
    if (mult) await t.actor.applyDamage(damages, { multiplier: mult });
    const after = Number(ctx.hpOf(t.token).value) || 0;
    const raw = damages.reduce((s, d) => s + d.value, 0);
    if (mult) await ctx.onPcDamaged(t.actor, before, after, Math.floor(raw * mult), false).catch(() => {});
    const effects = await effectsOn(act, t.actor, { success: sv.success, why: `${actor.name}: ${spell}` });
    await ctx.addEvent({ type: "pc-save-damage", pc: actor.name, target: t.token.name, ally: true, spell, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success, multiplier: mult, raw, formulas, hpBefore: before, hpAfter: after, effects });
    await ctx.say(t.token.parent, `<p><b>${esc(t.token.name)}</b> (${esc(saveText(sv))}) ${mult ? `recibe ${mult === 1 ? "todo el daño" : "la mitad del daño"} de ${esc(spell)}: ${before} → ${after} PG` : `no recibe daño de ${esc(spell)}`}.</p>`);
    return sv.success;
  }

  /** Efectos de una actividad sin tirada (Bendición, Escudo de la fe, Furia…): a los marcados o, si no hay o es propia, a uno mismo. */
  async function applyEffects(act, actor, uuids) {
    const self = act.target?.affects?.type === "self" || !uuids.length;
    const targets = self ? [{ actor, token: ctx.tokensOfActor(actor)[0] ?? null }] : await Promise.all(uuids.map(resolveTarget));
    const out = [];
    for (const t of targets) {
      if (!t.actor || (t.token && !ctx.isPC(t.token) && (!ctx.isAlive(t.token) || !ctx.inEncounter(t.token)))) continue;
      const effects = await effectsOn(act, t.actor, { why: `${actor.name}: ${act.item?.name ?? act.name}` });
      if (effects.length) out.push({ target: t.token?.name ?? t.actor.name, effects });
    }
    if (out.length) {
      await ctx.addEvent({ type: "pc-effects", pc: actor.name, item: act.item?.name ?? null, results: out.map((x) => `${x.target}: ${x.effects.join(", ")}`) });
      await ctx.say(ctx.sceneOfActor(actor), `<p><i>${esc(actor.name)} usa ${esc(act.item?.name ?? act.name)}: ${out.map((x) => `<b>${esc(x.target)}</b> (${esc(x.effects.join(", "))})`).join("; ")}.</i></p>`);
    }
    return out;
  }

  /** Petición `pc-use` del navegador del jugador (tras colocar el área). Solo su dueño, dentro de la mazmorra y una vez por uso. */
  async function handle(user, data) {
    const act = await fromUuid(data.activityUuid ?? "").catch(() => null);
    const actor = act?.actor ?? act?.item?.actor ?? null;
    if (!act || actor?.type !== "character" || !actor.testUserPermission?.(user, "OWNER") || !ctx.sceneOfActor(actor)) return { ok: false };
    if (ctx.combatApi().useMidi() || !first(data.messageId)) return { ok: true, dup: true };
    const uuids = list(data.targets).filter((u) => typeof u === "string").slice(0, 60);
    if (act.type === "save") return { ok: true, results: list(act.damage?.parts).length || !ctx.S("pcSaveEffects", true) ? [] : await saveNoDamage(act, actor, uuids) };
    return { ok: true, results: await applyEffects(act, actor, uuids) };
  }

  /** Petición `pc-area-end`: borra las áreas instantáneas que puso un PJ de ese jugador. */
  async function endAreas(user, data) {
    let n = 0;
    for (const uuid of list(data.areas).filter((u) => typeof u === "string").slice(0, 10)) {
      const doc = await fromUuid(uuid).catch(() => null);
      if (!doc || !["Region", "MeasuredTemplate"].includes(doc.documentName) || !ctx.isDungeon(doc.parent)) continue;
      const act = await fromUuid(doc.flags?.dnd5e?.activity ?? doc.flags?.dnd5e?.origin ?? "").catch(() => null);
      const actor = act?.actor ?? act?.item?.actor ?? null;
      if (!actor?.testUserPermission?.(user, "OWNER")) continue;
      await doc.delete().then(() => { n++; }).catch(() => {});
    }
    if (n) await ctx.addEvent({ type: "template-removed", user: user?.name ?? null, removed: n });
    return { ok: true, removed: n };
  }

  return { handle, endAreas, first, saveNoDamage, saveDamageOnPc, applyEffects, resolveTarget, effectsOn, healTargets: V1115.healTargets };
}
