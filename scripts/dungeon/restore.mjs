// Motor de restauración (v0.6.0): aplica las reglas de scripts/rules/restore-rules.js.
// `snapshotActor` y `planRestore` son puros (se prueban en Node con actores simulados); `applyRestore` escribe.

const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Lo que se guarda al crear el token del PJ en INICIO. */
export function snapshotActor(actor) {
  return {
    effectIds: list(actor.effects).map((e) => e.id),
    hitDice: Object.fromEntries(list(actor.items).filter((i) => i.type === "class").map((i) => [i.id, num(i.system?.hd?.spent)])),
    exhaustion: num(get(actor, "system.attributes.exhaustion")),
    at: Date.now()
  };
}

/** Periodos de recuperación de un bloque `uses` de dnd5e 5.x. */
function periodsOf(uses) {
  return list(uses?.recovery).map((r) => r?.period).filter(Boolean);
}

/**
 * Plan de restauración: qué efectos borrar, qué estados quitar y qué actualizar en el actor y en sus objetos.
 * No toca nada.
 */
export function planRestore(actor, snapshot, rules, { mod = "mazmorras-diarias" } = {}) {
  const plan = { deleteEffects: [], statusesOff: [], actorUpdate: {}, itemUpdates: new Map(), unsetFlags: [], applied: [], skipped: [] };
  const itemUpdate = (id) => {
    if (!plan.itemUpdates.has(id)) plan.itemUpdates.set(id, { _id: id });
    return plan.itemUpdates.get(id);
  };
  for (const rule of rules ?? []) {
    if (!rule || rule.enabled === false) { if (rule) plan.skipped.push(rule.id); continue; }
    switch (rule.kind) {
      case "effects": {
        const keep = new Set(snapshot?.effectIds ?? []);
        if (!snapshot) { plan.skipped.push(`${rule.id} (sin snapshot)`); break; }
        for (const e of list(actor.effects)) if (!keep.has(e.id)) plan.deleteEffects.push(e.id);
        break;
      }
      case "statuses": {
        // Los estados puestos por efectos que ya se van a borrar desaparecen con ellos.
        const removed = new Set(plan.deleteEffects);
        const still = new Set();
        for (const e of list(actor.effects)) if (!removed.has(e.id)) for (const st of e.statuses ?? []) still.add(st);
        for (const st of rule.remove ?? []) if (still.has(st)) plan.statusesOff.push(st);
        break;
      }
      case "set":
        plan.actorUpdate[rule.path] = structuredClone(rule.value);
        break;
      case "hp": {
        const hp = get(actor, "system.attributes.hp") ?? {};
        // v1.1.9 (#16): el máximo vuelve sin los drenajes de vida (sus efectos se borran con la regla de efectos).
        const drained = list(actor.effects).filter((e) => plan.deleteEffects.includes(e.id)).reduce((a, e) => a + num(e.flags?.[mod]?.lifeDrain), 0);
        if (rule.value === "max") plan.actorUpdate["system.attributes.hp.value"] = num(hp.max) + drained;
        if (rule.temp !== undefined) plan.actorUpdate["system.attributes.hp.temp"] = rule.temp;
        break;
      }
      case "spellSlots": {
        const spells = get(actor, "system.spells") ?? {};
        for (const lv of rule.levels ?? []) {
          const s = spells[`spell${lv}`];
          if (s && num(s.max) > 0) plan.actorUpdate[`system.spells.spell${lv}.value`] = num(s.max);
        }
        if (rule.pact && spells.pact && num(spells.pact.max) > 0) plan.actorUpdate["system.spells.pact.value"] = num(spells.pact.max);
        break;
      }
      case "itemUses": {
        const types = new Set(rule.itemTypes ?? []);
        const periods = new Set(rule.periods ?? []);
        const recovers = (uses) => num(uses?.max) > 0 && num(uses?.spent) > 0 && periodsOf(uses).some((p) => periods.has(p));
        for (const item of list(actor.items)) {
          if (!types.has(item.type)) continue;
          if (rule.excludeFlag && item.flags?.[mod]?.[rule.excludeFlag]) continue;
          if (recovers(item.system?.uses)) itemUpdate(item.id)["system.uses.spent"] = 0;
          for (const act of list(item.system?.activities)) {
            if (recovers(act?.uses)) itemUpdate(item.id)[`system.activities.${act.id}.uses.spent`] = 0;
          }
        }
        break;
      }
      case "snapshot": {
        if (!snapshot) { plan.skipped.push(`${rule.id} (sin snapshot)`); break; }
        if (rule.what === "hitDice") {
          for (const item of list(actor.items)) {
            if (item.type !== "class" || !(item.id in (snapshot.hitDice ?? {}))) continue;
            if (num(item.system?.hd?.spent) !== snapshot.hitDice[item.id]) itemUpdate(item.id)["system.hd.spent"] = snapshot.hitDice[item.id];
          }
        } else if (rule.path) {
          const key = rule.path.split(".").pop();
          if (key in snapshot) plan.actorUpdate[rule.path] = snapshot[key];
        }
        break;
      }
      case "moduleFlags":
        for (const k of rule.unset ?? []) if (actor.flags?.[mod]?.[k] !== undefined) plan.unsetFlags.push(k);
        break;
      default:
        plan.skipped.push(`${rule.id} (tipo desconocido: ${rule.kind})`);
        continue;
    }
    plan.applied.push(rule.id);
  }
  return plan;
}

/** Aplica el plan. Devuelve un resumen para el registro. */
export async function applyRestore(actor, plan, { mod = "mazmorras-diarias" } = {}) {
  const ids = plan.deleteEffects.filter((id) => actor.effects.has?.(id) ?? true);
  if (ids.length) {
    // v1.1.10 (#10, log del 11/12 14:53:28): el fin de una zona (Espíritus guardianes al salir el clérigo) puede borrar el
    // mismo efecto a la vez: «ActiveEffect … does not exist!» cortaba la fase. Se reintenta con los que quedan.
    try { await actor.deleteEmbeddedDocuments("ActiveEffect", ids); }
    catch (err) {
      if (!/does not exist/i.test(String(err?.message ?? err))) throw err;
      const still = ids.filter((id) => actor.effects.has?.(id));
      if (still.length) await actor.deleteEmbeddedDocuments("ActiveEffect", still).catch(() => {});
    }
  }
  const offDone = [];
  for (const st of plan.statusesOff) {
    if (!actor.statuses?.has?.(st)) continue;
    await actor.toggleStatusEffect(st, { active: false });
    offDone.push(st);
  }
  if (Object.keys(plan.actorUpdate).length) await actor.update(plan.actorUpdate);
  for (const k of plan.unsetFlags ?? []) await actor.unsetFlag(mod, k);
  const items = [...plan.itemUpdates.values()].filter((u) => actor.items.has?.(u._id) ?? true);
  if (items.length) await actor.updateEmbeddedDocuments("Item", items);
  return {
    effectsDeleted: ids.length, statusesOff: offDone, actorFields: Object.keys(plan.actorUpdate),
    itemsUpdated: items.length, flagsUnset: plan.unsetFlags ?? [], rules: plan.applied, skipped: plan.skipped
  };
}
