// v1.1.7 (backlog 1.1.7 #34): sección de registro en la configuración del módulo.
// Un desplegable de nivel (fatal, error, warn, info, debug) marca automáticamente las categorías que se guardan;
// "personalizado" deja elegirlas a mano. Integridad y errores se guardan siempre.

import * as V117 from "../../rules/v117.mjs";

const LEVEL_LABEL = {
  fatal: "Fatal: solo fallos graves (y la integridad)",
  error: "Error: fallos",
  warn: "Warn: fallos y avisos",
  info: "Info: la partida completa (recomendado)",
  debug: "Debug: todo, también el detalle interno (archivos grandes)",
  custom: "Personalizado: elijo las categorías"
};
const CAT_LABEL = {
  partida: "Partida (entrada, salida, recompensas, descansos)",
  combate: "Combate (iniciativa, turnos, ataques, daño)",
  ia: "IA de los enemigos (decisiones, movimiento, LLM)",
  pj: "Acciones de los jugadores",
  efectos: "Efectos y zonas (concentración, auras, estados)",
  integridad: "Integridad (trampas y reversiones) — siempre",
  diagnostico: "Diagnóstico (salud del navegador, tiempos)",
  errores: "Errores — siempre"
};

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

/**
 * Crea la clase de la ventana de configuración del registro.
 * @param {{ MOD: string, store: import("../logstore.mjs").LogStore, addEvent: Function }} ctx
 * @returns {typeof foundry.applications.api.ApplicationV2}
 */
export function makeLogConfigApp({ MOD, store, addEvent }) {
  return class LogConfigApp extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${MOD}-log-config`,
      tag: "div",
      window: { title: "Mazmorra: registro de eventos", resizable: true, icon: "fas fa-scroll" },
      position: { width: 560, height: "auto" },
      actions: { save: LogConfigApp.#onSave }
    };

    cfg = null;

    async _prepareContext() {
      this.cfg ??= foundry.utils.deepClone(game.settings.get(MOD, "logConfig") ?? {});
      return {};
    }

    async _renderHTML() {
      const c = this.cfg;
      const level = c.level ?? "info";
      // v1.1.8 (#9): las casillas muestran lo que se guarda de verdad con el nivel (antes, todas marcadas siempre).
      const preset = V117.logPreset(level, c);
      const st = store.status();
      const el = document.createElement("div");
      el.style.padding = "0.5rem";
      el.innerHTML = `
        <p style="margin:.25rem 0 .5rem">El registro se guarda en archivos de la carpeta del mundo
          (<code>${esc(st.folder)}</code>), por días. No se envía a los demás navegadores ni tiene límite de 4000 eventos.
          Foundry no deja a un módulo borrar archivos: las carpetas de días viejos las puedes borrar tú desde el gestor de archivos.</p>
        <div class="form-group"><label>Nivel</label>
          <select data-f="level">${Object.entries(LEVEL_LABEL).map(([k, l]) => `<option value="${k}" ${level === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
        <div class="form-group" ${level === "custom" ? "" : "style=\"display:none\""} data-custom>
          <label>Nivel mínimo</label>
          <select data-f="minLevel">${V117.LOG_LEVELS.map((k) => `<option value="${k}" ${(c.minLevel ?? "info") === k ? "selected" : ""}>${k}</option>`).join("")}</select></div>
        <fieldset style="margin:.5rem 0"><legend>Categorías que se guardan</legend>
          ${level === "custom" ? "" : `<p style="font-size:90%;margin:0 0 .25rem">Las marca el nivel. Para elegirlas a mano, nivel <i>Personalizado</i>.</p>`}
          ${V117.LOG_CATEGORIES.map((k) => `<label style="display:block"><input type="checkbox" data-cat="${k}" ${preset.categories[k] ? "checked" : ""}
            ${level !== "custom" || V117.LOG_ALWAYS.has(k) ? "disabled" : ""}> ${esc(CAT_LABEL[k] ?? k)}</label>`).join("")}
        </fieldset>
        <div class="form-group"><label>Días que se exportan</label>
          <input type="number" data-f="retentionDays" min="1" max="30" value="${esc(c.retentionDays ?? 14)}"></div>
        <div class="form-group"><label>Dónde se guarda</label>
          <select data-f="storage">
            <option value="files" ${(c.storage ?? "files") === "files" ? "selected" : ""}>Archivos en la carpeta del mundo (recomendado)</option>
            <option value="setting" ${c.storage === "setting" ? "selected" : ""}>Ajuste del mundo (antiguo, máx. 4000 eventos)</option>
          </select></div>
        ${st.fallbackWhy ? `<p style="font-size:90%;margin:.5rem 0;color:#b00">No se pueden escribir los archivos: ${esc(st.fallbackWhy)}.</p>` : ""}
        <p style="font-size:90%;margin:.5rem 0">Ahora: modo <b>${esc(st.mode)}</b>, ${st.written} eventos guardados en esta sesión,
          ${st.filtered} descartados por el filtro, ${st.chunks} archivos, ${st.failures} fallos${st.avgFlushMs !== null ? `, ${st.avgFlushMs} ms por volcado` : ""}.</p>
        <button type="button" data-action="save"><i class="fas fa-save"></i> Guardar</button>`;
      el.querySelector("[data-f=level]").addEventListener("change", (ev) => {
        this.#read();
        const prev = this.cfg.level ?? "info";
        this.cfg.level = ev.target.value;
        if (ev.target.value !== "custom") this.cfg.categories = V117.logPreset(ev.target.value).categories;
        else {
          // v1.1.8 (#9): al pasar a personalizado, se parte del nivel que había (mínimo y casillas de ese nivel).
          if (V117.LOG_LEVELS.includes(prev)) this.cfg.minLevel = prev;
          this.cfg.categories = V117.logPreset(this.cfg.minLevel ?? "info").categories;
        }
        this.render();
      });
      // v1.1.8 (#9): en personalizado, cambiar el nivel mínimo vuelve a marcar las casillas con la tabla de ese nivel.
      el.querySelector("[data-f=minLevel]")?.addEventListener("change", (ev) => {
        this.#read();
        this.cfg.minLevel = ev.target.value;
        this.cfg.categories = V117.logPreset(ev.target.value).categories;
        this.render();
      });
      return el;
    }

    _replaceHTML(result, content) { content.replaceChildren(result); }

    #read() {
      const root = this.element;
      if (!root) return;
      for (const inp of root.querySelectorAll("[data-f]")) this.cfg[inp.dataset.f] = inp.value;
      if ((this.cfg.level ?? "info") === "custom") {
        const cats = {};
        for (const inp of root.querySelectorAll("[data-cat]")) cats[inp.dataset.cat] = inp.checked;
        this.cfg.categories = cats;
      }
    }

    static async #onSave() {
      this.#read();
      const c = this.cfg;
      const level = [...V117.LOG_LEVELS, "custom"].includes(c.level) ? c.level : "info";
      const clean = {
        level,
        minLevel: V117.LOG_LEVELS.includes(c.minLevel) ? c.minLevel : "info",
        categories: V117.logPreset(level, c).categories,
        retentionDays: Math.min(30, Math.max(1, Number(c.retentionDays) || 14)),
        storage: c.storage === "setting" ? "setting" : "files"
      };
      const before = game.settings.get(MOD, "logConfig") ?? {};
      await game.settings.set(MOD, "logConfig", clean);
      // v1.1.8 (#10): solo se vuelve a decidir el modo si cambia «Dónde se guarda» (antes se reintentaba la subida en cada
      // guardado y el error rojo salía otra vez: log del 08/12, un `log-fallback` tras cada `log-config`).
      if ((before.storage ?? "files") !== clean.storage) { store.mode = null; store.fallbackWhy = null; }
      await addEvent({ type: "log-config", ...clean });
      ui.notifications.info(`${MOD}: configuración del registro guardada (nivel ${level}).`);
    }
  };
}
