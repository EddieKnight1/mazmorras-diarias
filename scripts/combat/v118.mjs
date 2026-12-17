// v1.1.8 (backlog 1.1.8) – resolución en Foundry de los puntos con estado o hooks. Reglas puras en ../rules/v118.mjs
// (probadas en Node: tests/v118.test.mjs).
//
//   7  reloj de la instancia: sin Times-Up, Foundry no caduca nada. El módulo lleva un reloj por escena de la mazmorra
//      (+6 s por ronda de combate, +1 h por descanso corto) y caduca los efectos temporales de PJ y PNJ.
//  13  Hex y Marca del cazador con las reglas 2024 (decisión del usuario 09/12 20:48): la concentración dura según el nivel
//      del espacio (1 h, 4 h, 8 h o 24 h) y caduca con ese reloj. Se retira la regla de casa del 02/12.
//  14  Capa de desplazamiento (texto 2024, decisión del usuario 09/12 20:48): desventaja en los ataques contra el portador;
//      se apaga al recibir daño hasta el inicio de su siguiente turno; se suprime con velocidad 0.
//
// Quién decide: las reglas puras. Quién aplica: el ejecutor (GM-Auto). El reloj vive en memoria del ejecutor: si se recarga,
// empieza de cero y los efectos que ya existían cuentan desde ese momento (nunca caducan antes de tiempo).
//
// ctx: { MOD, addEvent, say, isPC, isAlive, tokensOfActor, isExecutor, castLevelOf(actorId) }

import * as V118 from "../rules/v118.mjs";
import { inDungeon } from "../dungeon/scope.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const originalName = (item) => item?.flags?.babele?.originalName ?? item?.flags?.babele?.originalPayload?.name ?? "";

/**
 * @param {object} ctx  ver la cabecera
 * @returns {{ executorHooks: Function, displacementMods: Function, clockOf: Function, advance: Function, sweep: Function, report: Function }}
 */
export function initV118(ctx) {
  const { MOD } = ctx;
  const isExec = () => !!ctx.isExecutor();
  const clocks = new Map(); // sceneId → segundos de la instancia
  const starts = new Map(); // effect.uuid → segundos de la instancia al crearse (o al verlo por primera vez)
  const overrides = new Map(); // effect.uuid (concentración de una marca) → { seconds, level, spell }
  const lastRest = new Map(); // sceneId → ms del último descanso que avanzó el reloj (un descanso del grupo = 1 h)
  const lastRound = new Map(); // combatId → ronda vista
  const cloakOff = new Map(); // actorId → { combatId, at } capa apagada por daño hasta el inicio de su turno

  const clockOf = (scene) => clocks.get(scene?.id) ?? 0;

  /* ---------------- 7 y 13: reloj y caducidad ---------------- */

  function itemOfEffect(actor, effect) {
    const id = effect?.flags?.dnd5e?.item?.id ?? String(effect?.origin ?? "").match(/Item\.([^.]+)/)?.[1] ?? null;
    return id ? actor?.items?.get?.(id) ?? null : null;
  }
  function markKindOf(item) {
    return item ? V118.markSpellKind({ identifier: item.system?.identifier ?? "", name: item.name ?? "", originalName: originalName(item) }) : null;
  }

  /** ¿El efecto depende de una concentración viva? (la marca en el objetivo muere con la concentración, no por su duración) */
  function dependsOnLiveConcentration(effect) {
    const o = String(effect?.origin ?? "");
    const m = o.match(/Actor\.([^.]+)(?:\..*)?\.ActiveEffect\.([^.]+)/);
    if (m) {
      const conc = game.actors?.get(m[1])?.effects?.get?.(m[2]);
      if (conc?.statuses?.has?.("concentrating")) return true;
    }
    // Origen en el objeto (Midi a veces pone el conjuro): depende si el lanzador se concentra en ese objeto.
    const mi = o.match(/Actor\.([^.]+)(?:\..*)?\.Item\.([^.]+)/);
    if (mi) {
      const src = game.actors?.get(mi[1]);
      if (src?.id === effect?.parent?.id) return false; // un efecto propio de su conjuro no es una marca en otro
      return list(src?.effects).some((e) => e.statuses?.has?.("concentrating") && (e.flags?.dnd5e?.item?.id === mi[2] || String(e.origin ?? "").includes(`Item.${mi[2]}`)));
    }
    return false;
  }

  /** Duración de una concentración de marca según el espacio (2024). Se decide 2 s después de crearse (llega la nota pc-cast). */
  async function onMarkConcentration(actor, effect, item) {
    await new Promise((r) => setTimeout(r, 2000));
    const live = actor.effects?.get?.(effect.id);
    if (!live) return;
    const kind = markKindOf(item);
    const cast = ctx.castLevelOf?.(actor.id);
    const level = cast && Date.now() - cast.at < 20000 ? Number(cast.level) || Number(item.system?.level) || 1 : Number(item.system?.level) || 1;
    const seconds = V118.markDurationSeconds({ kind, level });
    if (!seconds) return;
    overrides.set(live.uuid, { seconds, level, spell: item.name });
    await live.update({ "duration.seconds": seconds }, { [MOD]: { v118: true } }).catch(() => {});
    await ctx.addEvent({ type: "mark-duration", pc: actor.name, spell: item.name, level, seconds, hours: seconds / 3600, rule: "D&D 2024: la concentración dura según el nivel del espacio" });
  }

  function onCreateEffect(effect, options) {
    if (!isExec() || options?.[MOD]?.v118) return;
    const actor = effect?.parent;
    if (!actor || (actor.documentName && actor.documentName !== "Actor") || !actor.items) return;
    const tok = ctx.tokensOfActor(actor)?.find((t) => inDungeon(t.parent));
    if (!tok) return;
    starts.set(effect.uuid, clockOf(tok.parent));
    if (effect.statuses?.has?.("concentrating") && ctx.isPC(tok)) {
      const item = itemOfEffect(actor, effect);
      if (markKindOf(item)) onMarkConcentration(actor, effect, item).catch((err) => ctx.addEvent({ type: "error", where: "v118-mark-duration", msg: err.message }));
    }
  }

  /**
   * Caduca los efectos de la escena según el reloj de la instancia. Rondas y turnos de un combate en marcha: los cuenta el
   * combate (6 s por ronda en el reloj); el resto, segundos.
   */
  async function sweep(scene, why) {
    if (!scene || !inDungeon(scene)) return [];
    const now = clockOf(scene);
    const expired = [];
    for (const t of scene.tokens ?? []) {
      const actor = t.actor;
      if (!actor) continue;
      for (const e of list(actor.effects)) {
        const dur = V118.effectDurationSeconds(e.duration ?? {});
        if (!dur && !overrides.has(e.uuid)) continue;
        if (!starts.has(e.uuid)) { starts.set(e.uuid, now); continue; } // visto por primera vez: cuenta desde ahora
        const moduleManaged = !!e.flags?.[MOD] && !e.flags?.[MOD]?.v118;
        const ov = overrides.get(e.uuid)?.seconds ?? null;
        const elapsed = now - starts.get(e.uuid);
        if (!V118.effectExpires({ durationSeconds: dur, overrideSeconds: ov, elapsed, transfer: !!e.transfer, moduleManaged, dependsOnLiveConcentration: dependsOnLiveConcentration(e) })) continue;
        const conc = e.statuses?.has?.("concentrating");
        await e.delete({ [MOD]: { v118: true } }).catch(() => {});
        starts.delete(e.uuid);
        expired.push(`${t.name}: ${e.name}`);
        await ctx.addEvent(conc
          ? { type: "concentration-expired", pc: actor.name, effect: e.name, seconds: ov ?? dur, level: overrides.get(e.uuid)?.level ?? null, clock: now, why }
          : { type: "effect-expired", actor: actor.name, effect: e.name, why: "tiempo", seconds: dur, clock: now, cause: why });
        overrides.delete(e.uuid);
      }
    }
    if (expired.length) await ctx.say(scene, `<p><i>Terminan por el tiempo: ${esc(expired.join(", "))}.</i></p>`).catch(() => {});
    return expired;
  }

  /** Avanza el reloj de la instancia y caduca lo que toque. */
  async function advance(scene, seconds, why) {
    if (!scene || !(Number(seconds) > 0)) return;
    clocks.set(scene.id, clockOf(scene) + Number(seconds));
    await sweep(scene, why);
  }

  /* ---------------- 14: Capa de desplazamiento ---------------- */

  function cloakOf(actor) {
    return list(actor?.items).find((i) => V118.isDisplacementCloak({ identifier: i.system?.identifier ?? "", originalName: originalName(i), name: i.name ?? "" })) ?? null;
  }
  function speedOf(actor) {
    const m = actor?.system?.attributes?.movement ?? {};
    const vals = ["walk", "fly", "swim", "climb", "burrow"].map((k) => Number(m[k]) || 0);
    if (actor?.statuses?.has?.("grappled") || actor?.statuses?.has?.("restrained") || actor?.statuses?.has?.("paralyzed") || actor?.statuses?.has?.("petrified")
      || actor?.statuses?.has?.("stunned") || actor?.statuses?.has?.("unconscious")) return 0;
    return Math.max(...vals);
  }

  /**
   * Para `conditionMods` de la IA (con Midi y con el plan B): ¿el objetivo lleva la Capa de desplazamiento activa?
   * @returns {{ disadvantage: boolean, why: string[], state: string|null }}
   */
  function displacementMods(target) {
    const actor = target?.actor;
    const cloak = cloakOf(actor);
    if (!cloak) return { disadvantage: false, why: [], state: null };
    // Sintonía: la regla 2024 la exige. Si la ficha tiene el dato roto (`attunement: "NaN"`), se exige igualmente.
    const st = V118.displacementState({ equipped: !!cloak.system?.equipped, attuned: !!cloak.system?.attuned, off: cloakOff.has(actor.id), speed: speedOf(actor) });
    return st.active ? { disadvantage: true, why: [`${target.name}: Capa de desplazamiento`], state: st.state } : { disadvantage: false, why: [`${target.name}: Capa de desplazamiento ${st.state}`], state: st.state };
  }

  async function onHpChange(actor, changed, options) {
    const hp = changed?.system?.attributes?.hp;
    if (!hp || !("value" in hp || "temp" in hp)) return;
    const b = options?.[MOD]?.hpBefore ?? null;
    if (!b) return;
    const valueDown = "value" in hp && Number(hp.value) < b.value;
    const tempDown = "temp" in hp && (Number(hp.temp) || 0) < b.temp;
    // Recibir daño: bajan los PG o los PG temporales (un golpe absorbido por PG temporales también es daño).
    if (!valueDown && !tempDown) return;
    const cloak = cloakOf(actor);
    if (!cloak || cloakOff.has(actor.id)) return;
    const tok = ctx.tokensOfActor(actor)?.find((t) => inDungeon(t.parent));
    if (!tok) return;
    cloakOff.set(actor.id, { at: Date.now() });
    await ctx.addEvent({ type: "item-passive-off", pc: actor.name, item: cloak.name, why: "recibe daño", until: "inicio de su siguiente turno" });
  }

  /* ---------------- hooks ---------------- */

  function executorHooks() {
    Hooks.on("createActiveEffect", (effect, options) => { try { onCreateEffect(effect, options); } catch (err) { /* nada */ } });
    Hooks.on("deleteActiveEffect", (effect) => { starts.delete(effect.uuid); overrides.delete(effect.uuid); });
        // Cualquier navegador puede aplicar el daño (Midi en el del jugador): todos anotan los PG de antes en las opciones,
    // que viajan con la actualización hasta el ejecutor.
    Hooks.on("preUpdateActor", (actor, changed, options) => {
      try {
        const hp = changed?.system?.attributes?.hp;
        if (hp && ("value" in hp || "temp" in hp) && cloakOf(actor)) {
          options[MOD] ??= {};
          options[MOD].hpBefore = { value: Number(actor.system?.attributes?.hp?.value) || 0, temp: Number(actor.system?.attributes?.hp?.temp) || 0 };
        }
      } catch (err) { /* nada */ }
    });
    Hooks.on("updateActor", (actor, changed, options) => { if (isExec()) onHpChange(actor, changed, options).catch(() => {}); });
    Hooks.on("updateCombat", (combat, changed) => {
      if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
      const scene = combat.scene ?? game.scenes.get(combat._source?.scene);
      if (!scene) return;
      // 14: empieza el turno del portador → la capa vuelve.
      const cur = combat.combatant?.actor;
      if (cur && cloakOff.has(cur.id) && ("turn" in (changed ?? {}) || "round" in (changed ?? {}))) {
        cloakOff.delete(cur.id);
        ctx.addEvent({ type: "item-passive-on", pc: cur.name, item: cloakOf(cur)?.name ?? "Capa de desplazamiento", why: "inicio de su turno" }).catch(() => {});
      }
      // 7 y 13: cada ronda nueva avanza 6 s el reloj de la instancia.
      if ("round" in (changed ?? {})) {
        const prev = lastRound.get(combat.id) ?? Math.max(0, (Number(combat.round) || 0) - 1);
        const delta = Math.max(0, (Number(combat.round) || 0) - prev);
        lastRound.set(combat.id, Number(combat.round) || 0);
        if (delta > 0) advance(scene, delta * V118.INSTANCE_TIME.round, "ronda de combate").catch((err) => ctx.addEvent({ type: "error", where: "v118-clock", msg: err.message }));
      }
    });
    Hooks.on("deleteCombat", (combat) => {
      lastRound.delete(combat.id);
      for (const c of combat.combatants ?? []) if (c.actor) cloakOff.delete(c.actor.id);
    });
    Hooks.on(`${MOD}.instanceTime`, ({ scene, seconds, why }) => {
      if (!isExec() || !scene) return;
      // Un descanso del grupo cuenta una vez (cada PJ manda el suyo).
      if (why === "descanso corto") {
        const last = lastRest.get(scene.id) ?? 0;
        if (Date.now() - last < 120000) return;
        lastRest.set(scene.id, Date.now());
      }
      advance(scene, seconds, why).catch((err) => ctx.addEvent({ type: "error", where: "v118-clock", msg: err.message }));
    });
  }

  /** Diagnóstico: relojes y marcas con duración. */
  function report() {
    return { clocks: Object.fromEntries([...clocks].map(([k, v]) => [game.scenes?.get(k)?.name ?? k, v])), marks: [...overrides.values()], cloakOff: [...cloakOff.keys()] };
  }

  /** v1.1.17 (#6): segundo de la instancia en que empezó un efecto, o null. */
  const effectStart = (effect) => starts.get(effect?.uuid) ?? null;

  return { executorHooks, effectStart, displacementMods, clockOf, advance, sweep, report };
}
