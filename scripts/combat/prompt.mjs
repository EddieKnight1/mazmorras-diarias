// v1.1.0: preguntas del ejecutor a un jugador, con plazo (salvaciones en su navegador, ataques de oportunidad, reparto).
//
// Ejecutor → jugador:  socket `dg.ask` { userIds, ask: { id, kind, title, html, buttons, deadline, data } }
//                      socket `dg.ask-close` { userIds, id } (plazo vencido o pregunta resuelta)
// Jugador → ejecutor:  petición `dg.combat` { op: "answer", id, button, payload }
//
// Plazos: cada pregunta guarda su hora límite (Date.now() + ms). La comprueba un temporizador y, además, cada evento que
// ve el ejecutor (checkDeadlines), porque Chrome frena los temporizadores de una pestaña en segundo plano (log del 30/11:
// el vigilante de 30 s saltó a los 77 s).

import { closeAnswer } from "../rules/v1120.mjs";

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Jugador al que preguntar por un actor: el que lo tiene como personaje; si no, otro dueño conectado. Nunca un GM. */
export function ownerUserOf(actor, users) {
  const list = [...(users ?? [])].filter((u) => u && !u.isGM && u.active);
  const owns = (u) => {
    try { return actor?.testUserPermission?.(u, "OWNER") ?? false; } catch (err) { return false; }
  };
  return list.find((u) => (u.character?.id ?? u.character) === actor?.id && owns(u)) ?? list.find(owns) ?? null;
}

/** Texto de la cuenta atrás. */
export const secondsLeft = (deadline, now = Date.now()) => Math.max(0, Math.ceil((deadline - now) / 1000));

export class Prompts {
  /** core: { MOD, game(), net(), addEvent(e), isExecutor() } */
  constructor(core) {
    this.core = core;
    this.open = new Map(); // id → { userId, kind, deadline, resolve, timer, at }
    this.dialogs = new Map(); // (cliente) id → DialogV2
    this.clientActions = {}; // (cliente) kind → async (ask, buttonId) => payload
  }

  /**
   * Pregunta a un jugador. Resuelve con { answered, button, payload, ms, timedOut, userId } y nunca lanza.
   * Sin jugador conectado (o sin red) resuelve al momento con answered = false.
   */
  ask({ userId, kind, title, html, buttons = [], timeoutMs = 30000, data = {} }) {
    const g = this.core.game();
    const net = this.core.net?.();
    const at = Date.now();
    if (!userId || !net || !g.users.get(userId)?.active) return Promise.resolve({ answered: false, timedOut: false, ms: 0, userId: userId ?? null, why: "sin jugador conectado" });
    const id = newId();
    const deadline = at + Math.max(1000, Number(timeoutMs) || 30000);
    return new Promise((resolve) => {
      const done = (r) => {
        const p = this.open.get(id);
        if (!p) return;
        clearTimeout(p.timer);
        this.open.delete(id);
        try { net.push("dg.ask-close", { userIds: [userId], id }); } catch (err) { /* sin red */ }
        resolve({ ...r, shown: p.shown ?? null, ms: Date.now() - at, userId, id }); // v1.1.1: id (resultado del AO)
      };
      const timer = setTimeout(() => this.checkDeadlines("temporizador"), deadline - at + 50);
      this.open.set(id, { userId, kind, deadline, done, timer, at });
      try {
        net.push("dg.ask", { userIds: [userId], ask: { id, kind, title, html, buttons, deadline, leftMs: deadline - at, data } }); // v1.1.20: lo que queda, no la hora de GM-Auto
      } catch (err) {
        done({ answered: false, timedOut: false, why: `sin red (${err.message})` });
      }
    });
  }

  /** v1.1.20 (#10): el navegador dice que la ventana ya está en pantalla (y si la pestaña estaba oculta). */
  seen(userId, { id, hidden = false } = {}) {
    const p = this.open.get(id);
    if (!p || p.userId !== userId) return { ok: false };
    p.shown = { ms: Date.now() - p.at, hidden: !!hidden };
    return { ok: true };
  }

  /** Respuesta de un jugador (petición dg.combat op "answer"). Solo cuenta la del jugador preguntado y dentro del plazo. */
  answer(userId, { id, button = null, payload = null, closed = false } = {}) {
    const p = this.open.get(id);
    if (!p) return { ok: false, why: "pregunta cerrada" };
    if (p.userId !== userId) return { ok: false, why: "no es tu pregunta" };
    if (Date.now() > p.deadline + 1500) { p.done({ answered: false, timedOut: true, lateMs: Date.now() - p.deadline }); return { ok: false, why: "fuera de plazo" }; }
    p.done({ answered: true, timedOut: false, button, payload, ...(closed ? { closed: true } : {}) });
    return { ok: true };
  }

  /** Cierra las preguntas vencidas. Se llama con el temporizador y con cada evento del ejecutor. */
  checkDeadlines(via = "evento") {
    const now = Date.now();
    for (const [, p] of this.open) {
      if (now < p.deadline) continue;
      p.done({ answered: false, timedOut: true, lateMs: now - p.deadline, via });
    }
  }

  /** ¿Hay una pregunta abierta a este jugador? */
  pendingFor(userId) {
    return [...this.open.values()].filter((p) => p.userId === userId).map((p) => ({ kind: p.kind, left: secondsLeft(p.deadline) }));
  }

  /* ----------------------- Cliente ----------------------- */

  /** Registra en el cliente cómo se resuelve cada tipo de pregunta (p. ej. "save": tirar la salvación en este navegador). */
  onKind(kind, fn) { this.clientActions[kind] = fn; }

  /** Engancha los avisos del socket en el cliente. net: instancia de Net (scripts/dungeon/net.mjs). */
  clientListen(net) {
    net.on("dg.ask", (msg) => this.#show(net, msg.ask).catch((err) => console.error(`${this.core.MOD} | pregunta`, err)));
    net.on("dg.ask-close", (msg) => this.#close(msg.id));
  }

  /** Sonido, ventana arriba y al frente, y título de la pestaña si está mirando otra cosa. */
  #callAttention(ask, dlg) {
    try { dlg.setPosition?.({ top: 90 }); dlg.bringToFront?.(); } catch (err) { /* nada */ }
    try {
      const src = globalThis.CONFIG?.sounds?.notification ?? "sounds/notify.wav";
      const volume = Number(globalThis.game?.settings?.get?.("core", "globalInterfaceVolume")) || 0.5;
      if (game.settings.get(this.core.MOD, "askSound") !== false) globalThis.foundry?.audio?.AudioHelper?.play?.({ src, volume, autoplay: true, loop: false }, false);
    } catch (err) { /* sin sonido */ }
    const doc = globalThis.document;
    if (!doc || doc.visibilityState !== "hidden") return;
    const title = doc.title;
    let on = false;
    const blink = setInterval(() => {
      if (doc.visibilityState !== "hidden" || !this.dialogs.has(ask.id)) { clearInterval(blink); doc.title = title; return; }
      on = !on;
      doc.title = on ? `⚔ ${ask.title ?? "Te toca decidir"}` : title;
    }, 1000);
  }

  #close(id) {
    const d = this.dialogs.get(id);
    this.dialogs.delete(id);
    try { d?.close?.({ force: true }); } catch (err) { /* ya cerrada */ }
  }

  async #show(net, ask) {
    if (!ask?.id || this.dialogs.has(ask.id)) return;
    // v1.1.20 (#10): la hora límite, con el reloj de este navegador. Con el reloj adelantado, la ventana se cerraba antes de tiempo.
    if (Number(ask.leftMs) > 0) ask = { ...ask, deadline: Date.now() + Number(ask.leftMs) };
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    const send = async (button, closed = false) => {
      let payload = null;
      try { payload = (await this.clientActions[ask.kind]?.(ask, button)) ?? null; } catch (err) { payload = { error: err.message }; }
      try { await net.request("dg.combat", { op: "answer", id: ask.id, button, payload, ...(closed ? { closed: true } : {}) }, 15000); } catch (err) {
        globalThis.ui?.notifications?.warn(`No se pudo enviar la respuesta: ${err.message}`);
      }
    };
    if (!DialogV2) { // sin interfaz (pruebas): primer botón
      if (ask.buttons?.[0]) await send(ask.buttons[0].id);
      return;
    }
    const counter = `<p class="dg-ask-left">Te quedan <b data-dg-left>${secondsLeft(ask.deadline)}</b> s.</p>`;
    let answered = false;
    // v1.1.2 (punto 26): `preselectFrom` (lista de ids): por defecto, el objetivo marcado por el jugador SOLO si está en la
    // lista; si no, el último botón ("No"), para que tenga que elegir.
    let defId = ask.buttons?.[0]?.id ?? null;
    if (Array.isArray(ask.data?.preselectFrom)) {
      const mine = [...(globalThis.game?.user?.targets ?? [])].map((t) => t.document?.id ?? t.id);
      defId = ask.data.preselectFrom.find((id) => mine.includes(id)) ?? ask.buttons?.at?.(-1)?.id ?? null;
    }
    const dlg = new DialogV2({
      classes: ["dg-ask-window"],
      window: { title: ask.title ?? "Mazmorra" },
      content: `<div class="dg-ask">${ask.html ?? ""}${counter}</div>`,
      buttons: (ask.buttons ?? []).map((b, i) => ({ action: b.id, label: b.label, default: b.id === defId,
        callback: () => { answered = true; send(b.id); return b.id; } })),
      rejectClose: false
    });
    this.dialogs.set(ask.id, dlg);
    // v1.1.20 (#10): cerrarla con la X o con Esc no mandaba nada y el grupo esperaba el plazo entero (Gumersindo, 21/12: 7 de 14).
    const no = closeAnswer(ask.buttons);
    if (no !== null) dlg.addEventListener?.("close", () => { if (!answered && this.dialogs.has(ask.id)) { answered = true; this.dialogs.delete(ask.id); send(no, true); } });
    await dlg.render({ force: true });
    this.#callAttention(ask, dlg);
    net.request("dg.combat", { op: "ask-seen", id: ask.id, hidden: globalThis.document?.visibilityState === "hidden" }, 10000)?.catch?.(() => {});
    const tick = setInterval(() => {
      const el = dlg.element?.querySelector?.("[data-dg-left]");
      const left = secondsLeft(ask.deadline);
      if (el) el.textContent = String(left);
      if (left <= 0 || !this.dialogs.has(ask.id)) { clearInterval(tick); if (!answered) this.#close(ask.id); }
    }, 500);
  }
}
