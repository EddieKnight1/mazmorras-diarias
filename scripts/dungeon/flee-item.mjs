// Acción FLEE (PoC 6, v0.6.2).
// - Ejecutor: al entrar en una mazmorra, el actor tiene exactamente una acción FLEE, identificada por el flag
//   `flags.<mod>.flee` (nunca por el nombre). Si falta, se crea; si hay copias (decisión 27), se borran las sobrantes.
//   Se queda en la ficha entre partidas y la restauración no la toca (excludeFlag "flee").
// - Cliente: al usar la acción (hook dnd5e.preUseActivity) se cancela el uso normal (sin tarjeta en el chat) y se
//   pide la huida al ejecutor tras confirmar (decisión 23). Fuera de una mazmorra solo avisa.

import { PHASE, MEMBER } from "./state.mjs";

export const FLEE_FLAG = "flee";
export const FLEE_NAME = "Huir de la mazmorra";
export const FLEE_IMG = "icons/svg/door-exit.svg";
const FLEE_DESC = "<p><b>Acción.</b> Sales de la mazmorra diaria por tu cuenta. Fuera de combate, en cualquier momento; en combate, solo en tu turno. Necesitas al menos 1 PG y poder moverte.</p><p>Huir <b>gasta la partida de hoy</b> y no recibes recompensas. Tu personaje se restaura al salir.</p>";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);

export const isFleeItem = (item, mod) => !!(item?.flags?.[mod]?.[FLEE_FLAG] ?? item?.getFlag?.(mod, FLEE_FLAG));

/** Datos del objeto (rasgo con una actividad de utilidad que se activa con una acción). */
export function fleeItemData(mod, activityId) {
  return {
    name: FLEE_NAME, type: "feat", img: FLEE_IMG,
    system: {
      description: { value: FLEE_DESC },
      activities: {
        [activityId]: {
          _id: activityId, type: "utility", name: "Huir",
          activation: { type: "action", value: 1, condition: "Dentro de una mazmorra diaria" },
          roll: { prompt: false, visible: false }
        }
      }
    },
    flags: { [mod]: { [FLEE_FLAG]: true } }
  };
}

/** Plan puro: { create: bool, remove: [ids] }. Se queda la más antigua (la primera de la lista). */
export function planFlee(items, mod) {
  const flee = list(items).filter((i) => isFleeItem(i, mod));
  return { create: !flee.length, keep: flee[0]?.id ?? null, remove: flee.slice(1).map((i) => i.id) };
}

/** Ejecutor: deja una sola acción FLEE en el actor. Devuelve { action: "ok"|"created"|"deduped", removed }. */
export async function ensureFleeItem(core, actor) {
  const plan = planFlee(actor.items, core.MOD);
  if (plan.remove.length) await actor.deleteEmbeddedDocuments("Item", plan.remove);
  if (plan.create) {
    const id = globalThis.foundry?.utils?.randomID?.() ?? Math.random().toString(36).slice(2, 18).padEnd(16, "0");
    await actor.createEmbeddedDocuments("Item", [fleeItemData(core.MOD, id)]);
    return { action: "created", removed: plan.remove.length };
  }
  return { action: plan.remove.length ? "deduped" : "ok", removed: plan.remove.length };
}

/** ¿Dónde puede huir este usuario? Para el cliente (la decisión final es del ejecutor). */
export function myFleeRun(state, userId) {
  for (const run of Object.values(state.runs ?? {})) {
    const m = run.members?.find((x) => x.userId === userId && x.status !== MEMBER.EXITED);
    if (!m) continue;
    if (m.status === MEMBER.ARRIVED && (run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING)) return { run, member: m };
    return { run, member: m, notYet: true };
  }
  return null;
}

/**
 * Cliente: flujo de huida (acción de la ficha, botón de la ventana o macro).
 * ctx: { core, store, net, confirm(title, html) → Promise<bool>, notify(level, text) }
 */
export async function fleeFlow(ctx, source = "ficha") {
  const g = ctx.core.game();
  const mine = myFleeRun(ctx.store.get(), g.user.id);
  if (!mine) { ctx.notify("warn", "Solo puedes huir desde dentro de una mazmorra diaria."); return "fuera"; }
  if (mine.notYet) { ctx.notify("warn", "Todavía no estás dentro de la mazmorra."); return "fuera"; }
  const ok = await ctx.confirm("Huir de la mazmorra",
    "<p>Huir <b>gasta la partida de hoy</b> y <b>no recibes recompensas</b>. Tu personaje se restaura al salir.</p><p>¿Huir?</p>");
  if (!ok) return "cancelado";
  try {
    await ctx.net.request("dg.flee", { runId: mine.run.id, source });
    return "pedido";
  } catch (err) {
    ctx.notify("warn", err.message);
    return `rechazado: ${err.code ?? err.message}`;
  }
}

/** Cliente: hook dnd5e.preUseActivity. Devuelve false (cancela el uso) si es la acción FLEE. */
export function onPreUseActivity(ctx, activity) {
  const item = activity?.item ?? activity?.parent?.parent ?? null;
  if (!isFleeItem(item, ctx.core.MOD)) return undefined;
  fleeFlow(ctx, "ficha");
  return false;
}
