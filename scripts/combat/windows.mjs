// v1.1.16 (backlog 1.1.16): qué ventanas salen al usar o tirar algo en la mazmorra.
//
// Desde la 1.1.15 las tiradas de los PJ son las de dnd5e, que abre sus propias ventanas si nadie las quita (antes se las
// saltaba Midi). Regla: si no hay nada que elegir, no hay ventana. Las de ataque están en combat/index.mjs (onPreRollMode) y la
// de daño «del tipo del arma», en combat/v114.mjs.
//
// Navegador del jugador: quita la ventana de uso sin opciones; para un ataque sin objetivo o contra quien le hechizó.
// Ejecutor: anota las ventanas ajenas que se abren durante un combate (evento `executor-dialog`).

import * as V1116 from "../rules/v1116.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);

/**
 * @param {{ MOD: string, addEvent: Function, isExecutor: () => boolean, net: () => object|null, charmersOf: (actor: object) => string[] }} ctx
 *   charmersOf: UUID de los tokens que tienen hechizado al actor (combat/v111.mjs)
 */
export function initWindows(ctx) {
  const { MOD } = ctx;
  const note = (kind, data) => { try { ctx.net?.()?.request?.("dg.combat", { ...data, op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const itemOf = (a) => a?.item ?? a?.parent?.parent ?? null;

  /** { actor, item } si es la actividad de un PJ de este jugador que está en la mazmorra; si no, null. */
  function mine(activity) {
    if (game.user.isGM || !activity) return null;
    const item = itemOf(activity);
    const actor = activity.actor ?? item?.actor;
    if (actor?.type !== "character" || !actor.isOwner || item?.flags?.[MOD]?.flee) return null;
    return inDungeon(globalThis.canvas?.scene) && dungeonSceneOfActor(actor, game.scenes) ? { actor, item } : null;
  }
  const targetsNow = () => [...(game.user?.targets ?? [])].map((t) => t.document ?? t);

  /** Motivo para no dejar usar o tirar la actividad, o null. Avisa y lo anota. */
  function stop(activity) {
    const m = mine(activity);
    if (!m) return null;
    const targets = targetsNow();
    let why = null, kind = null, text = null;
    if (V1116.attackNeedsTarget({ type: activity.type, targets: targets.length, template: activity.target?.template?.type ?? "" })) {
      kind = "no-target"; why = "ataque sin objetivo marcado";
      text = `${m.item?.name ?? "Ataque"}: marca antes un objetivo (tecla T). No se ha gastado nada.`;
    } else {
      const uuid = V1116.charmBlocks({ type: activity.type, hasDamage: list(activity.damage?.parts).length > 0 && activity.type !== "heal", charmers: ctx.charmersOf(m.actor), targets: targets.map((t) => t.uuid) });
      if (uuid) {
        const name = targets.find((t) => t.uuid === uuid)?.name ?? "esa criatura";
        kind = "charmed-denied"; why = `hechizado por ${name}`;
        text = `${m.item?.name ?? "Ataque"}: ${name} te ha hechizado y no puedes atacarle. No se ha gastado nada.`;
      }
    }
    if (!why) return null;
    ui.notifications.warn(text);
    note(kind, { pc: m.actor.name, item: m.item?.name ?? null, activity: activity.name ?? activity.type ?? null, why });
    return why;
  }

  function onPreUse(activity, usage, dialog) {
    try {
      const m = mine(activity);
      if (!m || !dialog || typeof dialog !== "object") return;
      const concentrating = list(m.actor.concentration?.effects).length > 0 || !!m.actor.statuses?.has?.("concentrating");
      if (!V1116.usageHasChoice({ type: activity.type, usage, concentrating })) dialog.configure = false;
    } catch (err) { console.warn(`${MOD} | ventana de uso`, err); }
  }

  /** Antes que los demás hooks del módulo: si se para aquí, ni la munición ni la economía llegan a verlo. */
  function clientInitFirst() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preUseActivity", (activity) => { try { return stop(activity) ? false : undefined; } catch (err) { console.warn(`${MOD} | antes de usar`, err); return undefined; } });
    // También desde el botón de la tarjeta, que no pasa por el uso.
    Hooks.on("dnd5e.preRollAttack", (config) => { try { return stop(config?.subject) ? false : undefined; } catch (err) { return undefined; } });
    Hooks.on("renderActivityUsageDialog", (app) => {
      try {
        const m = mine(app?.activity);
        if (m) note("usage-dialog", { pc: m.actor.name, item: m.item?.name ?? null, activity: app.activity.name ?? app.activity.type ?? null, dialog: app.constructor?.name ?? "?" });
      } catch (err) { /* nada */ }
    });
  }
  /** Después de los demás: la economía puede haber cambiado lo que se gasta. */
  function clientInitLast() {
    if (!game.user.isGM) Hooks.on("dnd5e.preUseActivity", (activity, usage, dialog) => { onPreUse(activity, usage, dialog); });
  }

  /** Ejecutor: GM-Auto está desatendido, así que una ventana que espera respuesta ahí es un fallo de alguien. */
  const seen = new WeakSet();
  function onRender(app) {
    try {
      if (!app || typeof app !== "object" || seen.has(app) || !ctx.isExecutor()) return;
      const className = app.constructor?.name ?? "", title = String(app.title ?? app.options?.window?.title ?? "");
      if (!V1116.looksLikePrompt({ className, title })) return;
      const combat = game.combats.find((c) => c.started && c.getFlag?.(MOD, "encounter"));
      if (!combat) return;
      seen.add(app);
      const subject = app.actor ?? app.options?.actor ?? app.config?.subject?.actor ?? app.workflow?.actor ?? null;
      ctx.addEvent({ type: "executor-dialog", dialog: className, title: title.slice(0, 120), actor: subject?.name ?? null, scene: combat.scene?.name ?? null, turn: combat.combatant?.name ?? null });
    } catch (err) { /* nada */ }
  }
  function executorInit() {
    for (const h of ["renderApplicationV2", "renderApplication"]) Hooks.on(h, (app) => onRender(app));
  }

  return { clientInitFirst, clientInitLast, executorInit, stop, onPreUse, onRender };
}
