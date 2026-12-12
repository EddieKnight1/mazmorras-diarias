// Protocolo de socket del ciclo de partida (v0.6.0). Canal `module.mazmorras-diarias`, tipos con prefijo "dg.".
//
// Jugador → ejecutor (petición, con reqId):  dg.check, dg.create, dg.join, dg.leave, dg.cancel, dg.start, dg.arrived,
//                                            dg.trace (v0.6.1.1: trazas del cliente para el registro)
//                                            v0.6.2: dg.flee { runId }, dg.kick { runId, userId, refund? }, dg.mailbox
//                                            v0.7.0: dg.combat { op, ... } (combate: daño directo, maestrías,
//                                            economía de acciones; lo atiende scripts/combat/ a través de core.ext)
// Ejecutor → jugador (respuesta):            dg.reply { reqId, to, ok, code?, text?, data? }
// Ejecutor → jugadores (aviso):              dg.view { userIds, sceneId }, dg.notice { userIds, level, text },
//                                            dg.open-ui { userIds }
//
// Identidad: si Foundry entrega el id del remitente como segundo argumento del listener, manda ese. Si no lo entrega,
// se usa el userId del mensaje (se registra cuál se usó en `dg-request`). Si ambos existen y no coinciden, se rechaza.

// v1.1.10 (#1): faltaban dg.spectate y dg.unspectate (v1.1.9): el ejecutor ignoraba en silencio el «Mirar» de los jugadores
// (solo funcionaba desde la cuenta ejecutora, que no pasa por el socket). tests/v1110.test.mjs comprueba que cada petición
// que atiende `executor.handle` está aquí.
export const REQUESTS = new Set(["dg.check", "dg.create", "dg.join", "dg.leave", "dg.cancel", "dg.start", "dg.arrived", "dg.trace",
  "dg.flee", "dg.kick", "dg.mailbox", "dg.combat", "dg.loot", "dg.spectate", "dg.unspectate"]); // v1.1.0: dg.loot (voto del reparto)
export const REPLY_TIMEOUT_MS = 8000;

export const CODES = {
  "executor-offline": "GM-Servidor no está conectado. Inténtalo más tarde.",
  timeout: "GM-Servidor no responde. Inténtalo de nuevo en unos segundos.",
  "no-user": "Usuario desconocido.",
  "no-actor": "No tienes un personaje asignado en Foundry (Configurar jugador → Personaje).",
  "bad-actor": "Tu personaje asignado no es un PJ (tipo character).",
  "played-today": "Ya has gastado tus partidas de mazmorra de hoy. Vuelve mañana.",
  busy: "Ya estás en una sala o en una mazmorra.",
  "room-full": "La sala está llena.",
  "room-started": "La sala ya se ha iniciado o ya no existe.",
  "room-private": "Esa sala es de un solo jugador.",
  "max-running": "Se ha alcanzado el máximo de mazmorras simultáneas. Inténtalo en unos minutos.",
  "not-creator": "Solo el creador de la sala puede hacer eso.",
  "not-member": "No estás en esa sala.",
  "no-templates": "No hay plantillas de mazmorra válidas. Avisa a un GM.",
  "bad-template": "Ese mapa ya no está disponible.",
  "bad-request": "Petición no válida.",
  // v0.6.2: salidas
  "not-inside": "No estás dentro de una mazmorra.",
  "flee-phase": "Ahora no se puede huir (la mazmorra está terminando).",
  "flee-not-turn": "En combate solo puedes huir en tu turno.",
  "flee-down": "No puedes huir: necesitas al menos 1 PG y poder moverte.",
  "kick-self": "No puedes expulsarte a ti mismo: usa Salir o Cancelar sala.",
  "not-allowed": "No tienes permiso para hacer eso ahora.",
  // v0.7.0: combate
  "combat-off": "El combate del módulo no está disponible en GM-Servidor.",
  "bad-target": "Marca (tecla T) un hostil del combate en tu mazmorra.",
  "bad-formula": "Fórmula de daño no válida (ejemplo: 2d8 o 1d6+3).",
  spoof: "Petición rechazada: el remitente no coincide.",
  internal: "Error interno de GM-Servidor (queda en el registro).",
  // v1.1.6 (#14)
  "client-version": "Tu navegador tiene otra versión del módulo que el servidor: recarga la página (Ctrl+F5).",
  // v1.1.9 (#17): espectadores
  "not-running": "Esa mazmorra ya no está en juego.",
  "spectate-member": "Estás dentro de una sala o mazmorra: no puedes mirar otra a la vez."
};

export class DgError extends Error {
  constructor(code, text, data) {
    super(text ?? CODES[code] ?? code);
    this.code = code;
    this.data = data;
  }
}

const reqId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Red: `request` (cliente), `serve` (ejecutor), `push` (ejecutor → jugadores) y los avisos que recibe el cliente.
 * core: { MOD, game(), isExecutor(), designatedExecutor(), addEvent }
 */
export class Net {
  constructor(core) {
    this.core = core;
    this.channel = `module.${core.MOD}`;
    this.pending = new Map(); // reqId → { resolve, reject, timer }
    this.handler = null; // ejecutor: (type, senderId, data) => Promise<data>
    this.clientHandlers = {}; // tipo → fn(msg) en el cliente
  }

  /** Engancha el listener del socket (todas las cuentas). */
  listen() {
    const g = this.core.game();
    g.socket.on(this.channel, (msg, senderId) => this.#onMessage(msg, typeof senderId === "string" ? senderId : null));
  }

  /** El ejecutor registra aquí cómo atender las peticiones. */
  serve(handler) {
    this.handler = handler;
  }

  /** Avisos que atiende el cliente: dg.view, dg.notice, dg.open-ui. */
  on(type, fn) {
    this.clientHandlers[type] = fn;
  }

  /** Petición al ejecutor. Resuelve con `data` o lanza DgError. v0.7.0: plazo opcional (ms). */
  async request(type, data = {}, timeoutMs = REPLY_TIMEOUT_MS) {
    const g = this.core.game();
    if (this.core.isExecutor()) return this.#handle(type, g.user.id, data, "local", this.core.CODE_VERSION ?? this.core.VERSION ?? null);
    const ex = this.core.designatedExecutor();
    if (!ex?.active) throw new DgError("executor-offline");
    const id = reqId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DgError("timeout"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      g.socket.emit(this.channel, { type, reqId: id, userId: g.user.id, data, v: this.core.CODE_VERSION ?? this.core.VERSION ?? null });
    });
  }

  /** Ejecutor → jugadores. Si el propio ejecutor es destinatario (pruebas con un GM), lo atiende en local. */
  push(type, payload) {
    const g = this.core.game();
    const msg = { type, ...payload };
    g.socket.emit(this.channel, msg);
    if ((payload.userIds ?? []).includes(g.user.id)) this.clientHandlers[type]?.(msg);
  }

  /**
   * v1.0.2: el registro del 28/11 se jugó con la 1.0.0 aunque la 1.0.1 ya estaba publicada. Si un cliente pide algo con
   * otra versión del módulo, se avisa al GM una vez por usuario y versión (evento version-mismatch).
   */
  #checkVersion(userId, v) {
    const mine = this.core.CODE_VERSION ?? this.core.VERSION ?? null;
    if (!mine || (v ?? null) === mine) return;
    this.versionSeen ??= new Set();
    const key = `${userId}:${v ?? "?"}`;
    if (this.versionSeen.has(key)) return;
    this.versionSeen.add(key);
    const g = this.core.game();
    const name = g.users.get(userId)?.name ?? userId;
    this.core.addEvent({ type: "version-mismatch", user: name, client: v ?? "antigua (sin versión)", executor: mine });
    try {
      globalThis.ChatMessage?.implementation?.create({ speaker: { alias: "Mazmorra" }, whisper: g.users.filter((u) => u.isGM).map((u) => u.id),
        content: `<p><b>Mazmorras diarias:</b> ${name} usa la versión ${v ?? "antigua"} del módulo y el ejecutor la ${mine}. Que recargue la página (F5).</p>` });
    } catch (err) { /* sin chat */ }
  }

  async #handle(type, senderId, data, via, v = null) {
    if (!this.handler) throw new DgError("executor-offline");
    return this.handler(type, senderId, data ?? {}, via, v);
  }

  async #onMessage(msg, senderId) {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("dg.")) return;
    const g = this.core.game();
    if (REQUESTS.has(msg.type)) {
      if (!this.core.isExecutor()) return;
      let sender = senderId ?? msg.userId ?? null;
      const via = senderId ? "socket" : "mensaje";
      let reply;
      try {
        if (senderId && msg.userId && senderId !== msg.userId) throw new DgError("spoof");
        if (!sender || !g.users.get(sender)) throw new DgError("no-user");
        this.#checkVersion(sender, msg.v);
        const data = await this.#handle(msg.type, sender, msg.data, via, msg.v ?? null);
        reply = { ok: true, data: data ?? null };
      } catch (err) {
        reply = { ok: false, code: err.code ?? "internal", text: err.code ? err.message : CODES.internal, data: err.data ?? null };
        if (!err.code) this.core.addEvent({ type: "error", where: `dg:${msg.type}`, msg: err.message });
      }
      g.socket.emit(this.channel, { type: "dg.reply", reqId: msg.reqId, to: sender ?? msg.userId, ...reply });
      return;
    }
    if (msg.type === "dg.reply") {
      if (msg.to !== g.user.id) return;
      const p = this.pending.get(msg.reqId);
      if (!p) return;
      clearTimeout(p.timer);
      this.pending.delete(msg.reqId);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new DgError(msg.code, msg.text, msg.data));
      return;
    }
    if ((msg.userIds ?? []).includes(g.user.id)) this.clientHandlers[msg.type]?.(msg);
  }
}
