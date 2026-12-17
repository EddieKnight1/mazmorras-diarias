// v1.1.12 (backlog 1.1.12 #11) – Habilidades de los monstruos: inventario y veredicto por DATOS, en Foundry.
//
// Decisión del usuario (16/12): el módulo tiene que usar TODAS las habilidades de las criaturas que pone. Antes de colocar
// una criatura se evalúan sus habilidades; si hay alguna de combate que el módulo no sabe jugar, se anota en el registro con
// el motivo (para hacerla en otra versión) y se busca otra criatura. Así, hasta encontrar una que se pueda usar entera.
//
// Las reglas son puras (../rules/v1112.mjs: auditActor) y se prueban en Node con los 380 monstruos del SRD 5.2
// (tests/fixtures/actors24-srd52.json; tools/audit-creatures.mjs). Aquí solo se leen las fichas de Foundry: la CD ya
// calculada por dnd5e (`save.dc.value`) y la CD de conjuros del actor se pasan a la auditoría.

// v1.1.14: la auditoría es TOTAL (../rules/v1114.mjs): cada rasgo, actividad y frase de la ficha tiene su veredicto, y lo que
// no se reconoce es «falta». Una criatura incompleta, o que no se puede auditar, no entra en combate. Sin excepciones.

import { auditCreature, creatureSummary, AUDIT_VERSION } from "../rules/v1114.mjs";
import { srdText, srdName } from "../data/srd-creature-text.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);

/**
 * @param {object} ctx  { MOD, addEvent }
 */
export function initAbilities(ctx) {
  /** ¿Resuelve Midi-QOL las tiradas? Lo que el módulo solo hace sin él cuenta como falta. */
  const midiOn = () => { try { return !!ctx.useMidi?.(); } catch (err) { return false; } };
  const keyOf = (k) => `${k}|${AUDIT_VERSION}|${midiOn() ? "midi" : "propio"}`;
  /** Id de la criatura en el compendio SRD (el propio documento, o de dónde se importó). */
  const srdIdOf = (actor) => String(actor?._stats?.compendiumSource ?? actor?.flags?.[ctx.MOD]?.source ?? actor?.flags?.core?.sourceId ?? actor?.uuid ?? "").split(".").at(-1);
  const cache = new Map(); // uuid o id del actor → auditoría

  /** Datos del actor para la auditoría: toObject() con la CD calculada de cada salvación (dnd5e la prepara en la ficha). */
  function auditData(actor) {
    const obj = actor.toObject();
    for (const it of obj.items ?? []) {
      const live = actor.items.get(it._id);
      if (!live) continue;
      const acts = it.system?.activities;
      if (!acts || typeof acts !== "object") continue;
      for (const [id, a] of Object.entries(acts)) {
        const la = live.system?.activities?.get?.(id) ?? list(live.system?.activities).find((x) => x.id === id);
        const v = Number(la?.save?.dc?.value);
        if (a?.save && Number.isFinite(v) && v > 0) a.save = { ...a.save, dc: { ...(a.save.dc ?? {}), value: v } };
        if (la?.roll?.formula && !a.roll?.formula) a.roll = { ...(a.roll ?? {}), formula: la.roll.formula };
      }
    }
    // dnd5e 5/6 guarda las actividades como objeto { id: datos }; auditActor acepta objeto o array.
    obj.system = obj.system ?? {};
    obj.system.attributes = { ...(obj.system.attributes ?? {}), prof: Number(actor.system?.attributes?.prof) || obj.system.attributes?.prof };
    for (const k of ["str", "dex", "con", "int", "wis", "cha"]) {
      const mod = Number(actor.system?.abilities?.[k]?.mod);
      if (Number.isFinite(mod)) obj.system.abilities = { ...(obj.system.abilities ?? {}), [k]: { ...(obj.system.abilities?.[k] ?? {}), mod } };
    }
    return obj;
  }

  /** Auditoría de un actor de Foundry (en caché por actor y versión de la auditoría). */
  function auditOf(actor, { key = null } = {}) {
    if (!actor) return null;
    const k = keyOf(key ?? actor.uuid);
    if (cache.has(k)) return cache.get(k);
    const spellDc = Number(actor.system?.attributes?.spell?.dc) || null;
    let a;
    try {
      // Ficha traducida sin el original de Babele: el texto inglés sale de la tabla del SRD.
      const id = srdIdOf(actor);
      const data = auditData(actor);
      if (!data.flags?.babele?.originalName && srdName(id)) data.originalName = srdName(id);
      a = auditCreature(data, { spellDc, midi: midiOn(), fallback: (it) => srdText(id, it._id ?? it.id) });
    } catch (err) {
      const why = `no se puede auditar: ${err.message}`;
      a = { name: actor.name, cr: Number(actor.system?.details?.cr) || 0, playable: false, abilities: [], elements: [], missing: [why], unsupported: [why], counts: {}, totals: {}, version: AUDIT_VERSION };
    }
    // v1.1.17 (#20): las plantillas no tienen agua. Un pez (0 o 5 ft fuera de ella) no puede combatir.
    const mv = actor.system?.attributes?.movement ?? {}, ft = (x) => Number(mv[x]) || 0;
    if (ft("swim") > 5 && ft("walk") <= 5 && ft("fly") <= 5 && a.playable) {
      const why = "solo se mueve nadando, y las mazmorras no tienen agua";
      a = { ...a, playable: false, missing: [...(a.missing ?? []), why], unsupported: [...(a.unsupported ?? []), why] };
    }
    a.uuid = actor.uuid;
    cache.set(k, a);
    return a;
  }

  /** Auditoría de una entrada del catálogo (índice del compendio): carga el documento una vez por sesión. */
  async function auditEntry(pack, entry) {
    const k = keyOf(entry.uuid);
    if (cache.has(k)) return cache.get(k);
    const doc = await pack.getDocument(entry.id).catch(() => null);
    if (!doc) return null;
    const a = auditOf(doc, { key: entry.uuid });
    return a;
  }

  /**
   * Filtra un catálogo: devuelve { playable: [entradas], excluded: [{ name, cr, motivos }] }. v1.1.14 (#5): las criaturas que
   * no se pueden auditar (sin documento) quedan FUERA (antes se dejaban pasar).
   */
  async function filterPlayable(pack, entries) {
    const playable = [], excluded = [], unknown = [];
    for (const e of entries) {
      const a = await auditEntry(pack, e);
      if (!a) { unknown.push(e.name); excluded.push({ name: e.name, original: e.original ?? null, cr: e.cr, motivos: ["no se puede auditar: el compendio no da la ficha"] }); continue; }
      if (a.playable) playable.push(e);
      else excluded.push({ name: e.name, original: e.original ?? null, cr: e.cr, motivos: a.unsupported });
    }
    return { playable, excluded, unknown };
  }

  /**
   * Auditoría de todo el compendio de criaturas (macro «Mazmorra: auditar criaturas»): resumen, motivos y la lista de las
   * que no se pueden jugar. Se guarda en el registro (`creature-audit`).
   */
  async function auditPack(pack, { entries = null } = {}) {
    const idx = entries ?? [...(await pack.getIndex({ fields: ["type", "system.details.cr"] }))].filter((e) => e.type === "npc").map((e) => ({ id: e._id, name: e.name, uuid: e.uuid ?? pack.getUuid(e._id), cr: Number(e.system?.details?.cr) || 0 }));
    const audits = [];
    for (const e of idx) { const a = await auditEntry(pack, e); if (a) audits.push({ ...a, name: e.name, cr: e.cr }); }
    const sum = creatureSummary(audits);
    const unplayable = audits.filter((a) => !a.playable).map((a) => ({ criatura: a.name, VD: a.cr, motivos: a.unsupported.join(" | ") }));
    await ctx.addEvent({ type: "creature-audit", pack: pack.collection, version: AUDIT_VERSION, midi: midiOn(), ...sum, reasons: sum.reasons.slice(0, 25), unplayable: unplayable.slice(0, 200) });
    return { ...sum, unplayable };
  }

  /** ¿Tiene la criatura habilidades que no son tiradas de ataque? (preferencia contra una CA alta, backlog #14). */
  function hasNonAttack(actor) {
    const a = auditOf(actor);
    return !!a?.abilities?.some((x) => x.status === "ok" && ["save", "damage", "cast"].includes(x.type));
  }

  return { auditOf, auditEntry, filterPlayable, auditPack, hasNonAttack, clear: () => cache.clear() };
}
