// Ventana de selección de mazmorra (v0.6.0): unirse a una sala, crear una o gestionar la propia.
// Lo que muestra sale del ajuste de mundo (solo lectura); las acciones son peticiones al ejecutor. La comprobación de
// requisitos del cliente es solo para la interfaz: la que decide es la del ejecutor.

import { PHASE, MEMBER, todayUtc, membershipOf, playedToday, dailyCfg } from "../state.mjs";
import { CODES } from "../net.mjs";
import { STEP_LABELS, stepOfCode } from "../../rules/v111.mjs"; // v1.1.20 (#12)
import { roomDifficulty } from "../../rules/v1120.mjs";

const { ApplicationV2 } = foundry.applications.api;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// v0.6.0.2: la dificultad de la sala desplaza la de cada región del mapa.
const NUM_ES = { 1: "un", 2: "dos", 3: "tres" };
const offsetEs = (o) => (o === 0 ? "como el mapa" : `${NUM_ES[Math.abs(o)] ?? Math.abs(o)} nivel${Math.abs(o) > 1 ? "es" : ""} ${o > 0 ? "más" : "menos"} que el mapa${o <= -2 ? ", criaturas de CR bajo" : ""}`);

const PHASE_ES = {
  [PHASE.LOBBY]: "sala abierta", [PHASE.CREATING]: "creando la mazmorra", [PHASE.STARTING]: "entrando",
  [PHASE.RUNNING]: "en juego", [PHASE.REWARDING]: "terminando", [PHASE.CLEANING]: "cerrando"
};

export class DungeonSelectApp extends ApplicationV2 {
  static ctx = null; // { core, store, net } (lo fija index.mjs)
  static flee = null; // v0.6.2: flujo de huida del cliente (lo fija index.mjs)
  static #instance = null;

  static DEFAULT_OPTIONS = {
    id: "mazmorra-dg-select",
    classes: ["mazmorra-dg"],
    tag: "div",
    window: { title: "Mazmorra diaria", icon: "fa-solid fa-dungeon", resizable: false },
    position: { width: 540, height: "auto" },
    actions: {
      create: DungeonSelectApp.#onCreate,
      join: DungeonSelectApp.#onJoin,
      leave: DungeonSelectApp.#onLeave,
      cancel: DungeonSelectApp.#onCancel,
      start: DungeonSelectApp.#onStart,
      flee: DungeonSelectApp.#onFlee,
      kick: DungeonSelectApp.#onKick,
      spectate: DungeonSelectApp.#onSpectate, // v1.1.9 (#17)
      unspectate: DungeonSelectApp.#onUnspectate, // v1.1.9 (#17)
      refresh: DungeonSelectApp.#onRefresh
    }
  };

  static open() {
    this.#instance ??= new DungeonSelectApp();
    this.#instance.serverProblems = null;
    this.#instance.message = null;
    this.#instance.render({ force: true });
    this.#instance.check();
    return this.#instance;
  }

  /** Repinta si está abierta (cambio del estado). */
  static refresh() {
    const app = this.#instance;
    if (!app?.rendered) return;
    // v0.6.0.5: si la sala del jugador pasa a la mazmorra (deja de estar en LOBBY), la ventana se cierra sola.
    const { core, store } = this.ctx;
    const phase = membershipOf(store.get(), core.game().user.id)?.run.phase ?? null;
    if (app.lastPhase === PHASE.LOBBY && phase && phase !== PHASE.LOBBY) { app.close(); return; }
    app.render();
  }

  /** v0.6.0.5: cierra la ventana (al llevar al jugador a la instancia). */
  static closeIfOpen() {
    if (this.#instance?.rendered) this.#instance.close();
  }

  lastPhase = null; // fase de la partida del jugador en el último pintado

  serverProblems = null; // null = sin respuesta aún; [] = cumple
  message = null; // { level, text }
  pending = false;

  get ctx() { return DungeonSelectApp.ctx; }

  async check() {
    try {
      const r = await this.ctx.net.request("dg.check");
      this.serverProblems = r.problems ?? [];
    } catch (err) {
      this.serverProblems = null;
      this.message = { level: "error", text: err.message };
    }
    if (this.rendered) this.render();
  }

  /** Petición al ejecutor desde la ventana. v1.1.10: devuelve la respuesta (o null si falla). */
  async #send(type, data, okText) {
    if (this.pending) return null;
    let out = null;
    this.pending = true;
    this.message = null;
    this.render();
    try {
      const res = await this.ctx.net.request(type, data);
      // v1.1.2 (punto 20): modo alternativo: se pregunta a cada jugador antes de crear nada.
      if (res?.altMode?.length) this.message = { level: "warn", text: `Modo alternativo (${res.altMode.join("; ")}): cada jugador confirma si entra. Quien no entre no gasta la partida.` };
      else if (okText) this.message = { level: "info", text: okText };
      out = res ?? {};
    } catch (err) {
      this.message = { level: "error", text: err.message };
      if (err.code === "room-started" || err.code === "room-full") this.message.text += " Elige otra sala.";
    } finally {
      this.pending = false;
      this.render();
    }
    return out;
  }

  static #onCreate() {
    const root = this.element;
    const data = {
      difficulty: root.querySelector("[name=difficulty]")?.value ?? "auto",
      template: root.querySelector("[name=template]")?.value ?? "random",
      mode: root.querySelector("[name=mode]")?.value ?? "solo"
    };
    return this.#send("dg.create", data, "Sala creada.");
  }
  static #onJoin(event, target) { return this.#send("dg.join", { runId: target.dataset.run }, "Te has unido a la sala."); }
  static #onLeave(event, target) { return this.#send("dg.leave", { runId: target.dataset.run }, "Has salido de la sala."); }
  static #onCancel(event, target) { return this.#send("dg.cancel", { runId: target.dataset.run }, "Sala cancelada."); }
  static #onStart(event, target) { return this.#send("dg.start", { runId: target.dataset.run }, "Iniciando…"); }
  // v0.6.2: huir (confirmación y petición en fleeFlow) y expulsar de la sala (creador, solo en LOBBY).
  static async #onFlee() { await DungeonSelectApp.flee?.(); this.render(); }
  static #onKick(event, target) { return this.#send("dg.kick", { runId: target.dataset.run, userId: target.dataset.user }, "Jugador fuera de la sala."); }
  /**
   * v1.1.9 (#17) / v1.1.10 (#1): mirar una partida. Un GM no cuenta como espectador: se le abre la escena. En la cuenta
   * ejecutora, antes un aviso (decisión del usuario 12/12: no se rechaza, pero cambiar su escena puede frenar las partidas).
   */
  static async #onSpectate(event, target) {
    const { core } = this.ctx;
    const g = core.game();
    const runId = target.dataset.run;
    if (core.isExecutor?.()) {
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Mirar una partida" }, rejectClose: false,
        content: "<p>Eres la <b>cuenta ejecutora</b>: cambiar de escena en este navegador puede ralentizar las partidas en curso.</p><p>¿Abrir la escena igualmente?</p>" }).catch(() => false);
      if (!ok) return null;
    }
    const res = await this.#send("dg.spectate", { runId }, "Entrando como espectador…");
    if (res?.gm && res.sceneId) {
      const sc = g.scenes.get(res.sceneId);
      this.message = { level: "info", text: sc ? "Escena abierta. Como GM no cuentas como espectador." : "La escena de la partida no está en tu navegador." };
      this.render();
      if (sc) await Promise.resolve(sc.view()).catch(() => {});
    }
    return res;
  }
  static #onUnspectate() { return this.#send("dg.unspectate", {}, "Has dejado de mirar la partida."); }
  static #onRefresh() { this.message = null; this.check(); this.render(); }

  /** v1.1.20 (#12): dificultad final (mapa más sala) y aviso si es de las más altas. Vacío si aún no se sabe (automático o mapa al azar). */
  static finalDifficulty(templates, core, difficulty, template) {
    const offset = difficulty === "auto" ? null : (core.SELECTOR ?? []).find((o) => String(o.value) === String(difficulty))?.offset ?? null;
    const t = templates.find((x) => x.id === template);
    if (offset === null) return `<p class="dg-hint">Dificultad automática: se ajusta al nivel del grupo y se suma a la del mapa.</p>`;
    if (!t?.diffs?.length) return template === "random" ? `<p class="dg-hint">Con un mapa al azar, la dificultad final depende del mapa: la de la sala se suma a la suya.</p>` : "";
    const d = roomDifficulty({ regions: t.diffs, offset, labels: STEP_LABELS, stepOf: stepOfCode });
    return `<p class="dg-hint">Dificultad final (mapa + sala): <b>${esc(d.text)}</b>.</p>${d.warn ? `<p class="dg-msg dg-error"><b>Muy peligrosa:</b> los encuentros llegan al doble o más de lo que las reglas consideran difícil para vuestro nivel.</p>` : ""}`;
  }
  _onRender(...a) {
    super._onRender?.(...a);
    const root = this.element, box = root?.querySelector?.("[data-dg-final]");
    if (!box) return;
    const show = () => { box.innerHTML = DungeonSelectApp.finalDifficulty(this.ctx.store.get().templates, this.ctx.core, root.querySelector("[name=difficulty]")?.value, root.querySelector("[name=template]")?.value); };
    for (const n of ["difficulty", "template"]) root.querySelector(`[name=${n}]`)?.addEventListener("change", show);
    show();
  }

  async _renderHTML() {
    return this.#html();
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  #html() {
    const { core, store } = this.ctx;
    const g = core.game();
    const s = store.get();
    const me = g.user;
    const ex = core.designatedExecutor();
    const parts = [];
    parts.push(`<p class="dg-status">GM-Servidor: ${ex?.active ? `<span class="ok">conectado</span>` : `<span class="bad">no conectado</span>`} · Día ${todayUtc()} (${dailyCfg.tz})${dailyCfg.perDay ? ` · ${dailyCfg.perDay} partida(s) por ${dailyCfg.by === "actor" ? "personaje" : "jugador"}` : " · sin límite diario"}</p>`);
    if (this.message) parts.push(`<p class="dg-msg dg-${esc(this.message.level)}">${esc(this.message.text)}</p>`);

    const mine = membershipOf(s, me.id);
    this.lastPhase = mine?.run.phase ?? null;
    if (mine?.run.phase === PHASE.LOBBY) parts.push(this.#roomHtml(mine.run, s));
    else if (mine) {
      const canFlee = mine.member.status === MEMBER.ARRIVED && (mine.run.phase === PHASE.STARTING || mine.run.phase === PHASE.RUNNING);
      const flee = canFlee ? `<p class="dg-hint">Huir gasta la partida de hoy y no recibes recompensas. En combate, solo en tu turno; necesitas al menos 1 PG y poder moverte.</p>
        <div class="dg-buttons"><button type="button" data-action="flee"${this.pending ? " disabled" : ""}><i class="fa-solid fa-person-running"></i> Huir de la mazmorra</button></div>` : "";
      parts.push(`<section><h3>Tienes una mazmorra en curso</h3><p>Estado: <b>${esc(PHASE_ES[mine.run.phase] ?? mine.run.phase)}</b>.</p>${flee}</section>`);
    } else {
      const problems = this.#clientProblems(s);
      const server = this.serverProblems ?? [];
      const all = [...new Set([...problems, ...server])];
      if (all.length) {
        parts.push(`<section><h3>No puedes entrar ahora</h3><ul>${all.map((c) => `<li>${esc(CODES[c] ?? c)}</li>`).join("")}</ul></section>`);
      } else {
        parts.push(this.#joinHtml(s));
        parts.push(this.#createHtml(s));
      }
      // v1.1.9 (#17): mirar una partida en juego (siempre permitido; no gasta nada ni influye).
      parts.push(this.#spectateHtml(s));
    }
    parts.push(`<footer class="dg-footer"><button type="button" data-action="refresh"><i class="fa-solid fa-rotate"></i> Actualizar</button></footer>`);
    return `<div class="dg-body${this.pending ? " dg-pending" : ""}">${parts.join("")}</div>`;
  }

  #lobbyGraceMs() {
    const { core } = this.ctx;
    try { return Math.max(5, Number(core.game().settings.get(core.MOD, "dgGraceLobbySec")) || 120) * 1000; } catch (err) { return 120000; }
  }

  #clientProblems(s) {
    const me = this.ctx.core.game().user;
    const out = [];
    if (!me.character) out.push("no-actor");
    else if (me.character.type !== "character") out.push("bad-actor");
    if (playedToday(s, me.id, todayUtc(), me.character?.id ?? null)) out.push("played-today");
    return out;
  }

  #templateName(s, run) {
    if (run.template === "random") return "Aleatorio";
    return s.templates.find((t) => t.id === run.template)?.name ?? "(no disponible)";
  }

  #diffName(run) {
    return run.difficulty === "auto" ? "Automático" : this.ctx.core.selectorOf?.(run.difficulty)?.label ?? this.ctx.core.DIFF_LABELS[run.difficulty] ?? run.difficulty;
  }

  #roomHtml(run, s) {
    const g = this.ctx.core.game();
    const isCreator = run.creatorId === g.user.id;
    const rows = [...run.members].sort((a, b) => a.order - b.order).map((m) => {
      const u = g.users.get(m.userId);
      const a = g.actors.get(m.actorId);
      // v0.6.2: desconectado con la gracia que le queda; el creador puede sacar a los demás de la sala.
      const left = m.offlineSince ? Math.max(0, Math.ceil((m.offlineSince + this.#lobbyGraceMs() - Date.now()) / 1000)) : null;
      const off = u?.active ? "" : ` <i>(desconectado${left !== null ? `: sale en ${left} s` : ""})</i>`;
      const kick = isCreator && m.userId !== run.creatorId
        ? ` <button type="button" class="dg-kick" data-action="kick" data-run="${esc(run.id)}" data-user="${esc(m.userId)}"${this.pending ? " disabled" : ""}>Expulsar</button>` : "";
      return `<li>${m.order}. <b>${esc(u?.name ?? "?")}</b> – ${esc(a?.name ?? "?")}${m.userId === run.creatorId ? " (creador)" : ""}${off}${kick}</li>`;
    }).join("");
    const btns = isCreator
      ? `<button type="button" class="dg-primary" data-action="start" data-run="${esc(run.id)}"${this.pending ? " disabled" : ""}><i class="fa-solid fa-play"></i> INICIAR</button>
         <button type="button" data-action="cancel" data-run="${esc(run.id)}"${this.pending ? " disabled" : ""}>Cancelar sala</button>`
      : `<button type="button" data-action="leave" data-run="${esc(run.id)}"${this.pending ? " disabled" : ""}>Salir de la sala</button>`;
    return `<section><h3>Tu sala</h3>
      <p>Dificultad: <b>${esc(this.#diffName(run))}</b> · Mapa: <b>${esc(this.#templateName(s, run))}</b> · Modo: <b>${run.mode === "solo" ? "SOLO" : `con amigos (${run.members.length}/${run.maxPlayers})`}</b></p>
      ${DungeonSelectApp.finalDifficulty(s.templates, this.ctx.core, run.difficulty, run.template)}
      <ul class="dg-members">${rows}</ul>
      <p class="dg-hint">${isCreator ? "Pulsa INICIAR cuando quieras (funciona aunque no se haya unido nadie)." : "Espera a que el creador pulse INICIAR. Puedes salir sin gastar la partida."} Puedes cerrar esta ventana: la sala sigue abierta.</p>
      <div class="dg-buttons">${btns}</div></section>`;
  }

  #joinHtml(s) {
    const g = this.ctx.core.game();
    const rooms = Object.values(s.runs).filter((r) => r.phase === PHASE.LOBBY && r.mode === "group")
      .sort((a, b) => (a.at?.created ?? 0) - (b.at?.created ?? 0));
    const body = rooms.length ? rooms.map((r) => {
      const full = r.members.length >= r.maxPlayers;
      return `<tr><td>${esc(g.users.get(r.creatorId)?.name ?? "?")}</td><td>${esc(this.#diffName(r))}</td><td>${esc(this.#templateName(s, r))}</td>
        <td>${r.members.length}/${r.maxPlayers}</td>
        <td><button type="button" data-action="join" data-run="${esc(r.id)}"${full || this.pending ? " disabled" : ""}>${full ? "Llena" : "Unirse"}</button></td></tr>`;
    }).join("") : `<tr><td colspan="5" class="dg-empty">No hay salas abiertas.</td></tr>`;
    return `<section><h3>A. Unirse</h3><table class="dg-table"><thead><tr><th>Creador</th><th>Dificultad</th><th>Mapa</th><th>Plazas</th><th></th></tr></thead><tbody>${body}</tbody></table></section>`;
  }

  /** v1.1.9 (#17): partidas en juego que se pueden mirar, o la que ya se está mirando. */
  #spectateHtml(s) {
    const g = this.ctx.core.game();
    const runs = Object.values(s.runs).filter((r) => r.sceneId && (r.phase === PHASE.STARTING || r.phase === PHASE.RUNNING))
      .sort((a, b) => (a.at?.started ?? 0) - (b.at?.started ?? 0));
    const watching = runs.find((r) => (r.spectators ?? []).includes(g.user.id)) ?? null;
    const who = (r) => r.members.filter((m) => m.status !== MEMBER.EXITED).map((m) => `${g.users.get(m.userId)?.name ?? "?"} (${g.actors.get(m.actorId)?.name ?? "?"})`).join(", ");
    if (watching) {
      return `<section><h3>C. Mirando una partida</h3><p>Estás mirando la partida de <b>${esc(who(watching))}</b> en <b>${esc(this.#templateName(s, watching))}</b>.</p>
        <div class="dg-buttons"><button type="button" data-action="unspectate"${this.pending ? " disabled" : ""}><i class="fa-solid fa-eye-slash"></i> Dejar de mirar</button></div></section>`;
    }
    const body = runs.length ? runs.map((r) => `<tr><td>${esc(who(r))}</td><td>${esc(this.#templateName(s, r))}</td><td>${esc(this.#diffName(r))}</td><td>${(r.spectators ?? []).length}</td>
        <td><button type="button" data-action="spectate" data-run="${esc(r.id)}"${this.pending ? " disabled" : ""}><i class="fa-solid fa-eye"></i> Mirar</button></td></tr>`).join("")
      : `<tr><td colspan="5" class="dg-empty">No hay mazmorras en juego.</td></tr>`;
    return `<section><h3>C. Mirar una partida en juego</h3><p class="dg-hint">Como espectador ves lo que ve el grupo y sus tiradas; no puedes mover ni tirar, y no cuenta para nada.</p>
      <table class="dg-table"><thead><tr><th>Jugadores</th><th>Mapa</th><th>Dificultad</th><th>Mirando</th><th></th></tr></thead><tbody>${body}</tbody></table></section>`;
  }

  #createHtml(s) {
    const { core } = this.ctx;
    const valid = s.templates.filter((t) => t.valid);
    if (!valid.length) return `<section><h3>B. Crear</h3><p>${esc(CODES["no-templates"])}</p></section>`;
    const max = Math.max(2, Number(core.game().settings.get(core.MOD, "dgMaxPlayers")) || 5);
    const diffs = [`<option value="auto">Automático (según el nivel del grupo)</option>`,
      // v1.1.1 (punto 25): 6 opciones (Aprendiz y Extremo nuevas); el desplazamiento ya no se recorta en 3.
      ...(core.SELECTOR ?? core.DIFF_LABELS.map((label, i) => ({ value: i, label, offset: i - 1 }))).map((o) => `<option value="${o.value}">${esc(o.label)} (${offsetEs(o.offset)})</option>`)].join("");
    const maps = [`<option value="random">Aleatorio</option>`, ...valid.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`)].join("");
    return `<section><h3>B. Crear</h3>
      <div class="form-group"><label>Dificultad</label><select name="difficulty">${diffs}</select></div>
      <div class="form-group"><label>Mapa</label><select name="template">${maps}</select></div>
      <div class="form-group"><label>Modo</label><select name="mode"><option value="solo">SOLO</option><option value="group">Con amigos (hasta ${max})</option></select></div>
      <div data-dg-final></div>
      <div class="dg-buttons"><button type="button" class="dg-primary" data-action="create"${this.pending ? " disabled" : ""}><i class="fa-solid fa-door-open"></i> Crear sala</button></div></section>`;
  }
}

export { MEMBER };
