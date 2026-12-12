// v1.1.7 (backlog 1.1.7 #30, #33 y #34): registro de eventos fuera del ajuste del mundo.
//
// Hasta la 1.1.6 todo el registro (hasta 4000 eventos, ~5 MB) vivía en un ajuste del mundo que el ejecutor reescribía
// entero cada 4 s y Foundry reenviaba a todos los navegadores: tráfico y memoria crecientes con las horas, y los eventos
// más antiguos se perdían sin aviso (log del 08/12: empezaba a mitad de una partida).
//
// Ahora:
//  - el ejecutor escribe lotes en archivos JSON en la carpeta de datos del mundo
//    (`worlds/<mundo>/mazmorras-diarias-logs/<AAAA-MM-DD>/<HHMMSS>-<n>.json`, un array con un evento por línea). Ningún
//    otro navegador los recibe. v1.1.8 (#10): la 1.1.7 usaba `.jsonl`, que Foundry 14 no deja subir;
//  - el ajuste del mundo `events` solo guarda un resumen pequeño (avisos y errores, los últimos 300);
//  - si los archivos no se pueden escribir (permisos, sin FilePicker), se vuelve al ajuste (modo antiguo, con aviso);
//  - qué se guarda lo decide la configuración (nivel y categorías, rules/v117.mjs `shouldLog`).
// Foundry no permite borrar archivos desde un módulo: la retención es el rango que se lee al exportar; las carpetas
// viejas las borra el GM a mano (lo dice el informe).

import * as V117 from "../rules/v117.mjs";
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#11)

const SUMMARY_CAP = 300;
const SETTING_CAP = 4000;
const RETRY_PENDING_CAP = 2000; // v1.1.10 (#11): con más pendientes no se espera: modo antiguo
const RECENT_CAP = 5000;

/**
 * @typedef {object} LogStoreDeps
 * @property {string} MOD
 * @property {() => boolean} isExecutor
 * @property {(key: string) => any} get   lee un ajuste del módulo
 * @property {(key: string, v: any) => Promise<any>} set   escribe un ajuste del módulo
 * @property {() => string|null} worldId
 * @property {() => any} filePicker   clase FilePicker de Foundry (o null en Node)
 * @property {() => (Record<string,string>|string[]|null)} [allowedExtensions]   `CONST.UPLOADABLE_FILE_EXTENSIONS`
 * @property {(text: string) => void} [notifyGM]   aviso al GM (una vez por sesión)
 */

export class LogStore {
  /** @param {LogStoreDeps} deps */
  constructor(deps) {
    this.d = deps;
    this.pending = [];
    this.recent = [];
    this.seq = 0;
    this.dirs = new Set();
    this.queue = Promise.resolve();
    this.mode = null; // "files" | "setting" (se decide al primer volcado)
    this.fallbackWhy = null; // v1.1.8 (#10): motivo del modo antiguo (se avisa una vez por sesión)
    this.fallbackNotified = false;
    // v1.1.10 (#11, log del 11/12 16:08: un solo «subida rechazada» dejó toda la sesión en el ajuste del mundo): reintentos
    // antes del modo antiguo y, desde el modo antiguo por fallo, una prueba de vuelta a archivos cada 10 min.
    this.uploadFails = 0;
    this.retryAt = 0;
    this.fallbackBy = null; // "config" | "fallo"
    this.fallbackAt = 0;
    this.stats = { written: 0, filtered: 0, chunks: 0, failures: 0, lastFlushMs: null, flushMs: [] };
  }

  config() {
    const c = this.d.get("logConfig") ?? {};
    const preset = V117.logPreset(c.level ?? "info", c);
    return { ...preset, minLevel: c.minLevel ?? "info", retentionDays: Number(c.retentionDays) || 14, storage: c.storage ?? "files" };
  }

  base() { return `worlds/${this.d.worldId() ?? "mundo"}/${this.d.MOD}-logs`; }

  /**
   * Añade un evento (si la configuración lo guarda). Devuelve true si se guarda.
   * @param {object} entry
   */
  add(entry) {
    if (!V117.shouldLog(entry, this.config())) { this.stats.filtered++; return false; }
    this.pending.push(entry);
    this.recent.push(entry);
    if (this.recent.length > RECENT_CAP) this.recent.splice(0, this.recent.length - RECENT_CAP);
    return true;
  }

  /** Eventos de esta sesión (memoria) más los pendientes: para el informe. */
  sessionEvents() { return this.recent; }

  async resolveMode() {
    if (this.mode) return this.mode;
    const want = this.config().storage;
    this.mode = want === "files" && this.d.filePicker() ? "files" : "setting";
    // v1.1.8 (#10): si Foundry no admite la extensión, al modo antiguo sin intentar la subida (sin el error rojo).
    if (this.mode === "files") {
      const name = V117.logChunkPath({ base: this.base(), at: Date.now(), seq: 0 }).name;
      if (!V117.uploadExtensionAllowed(name, this.d.allowedExtensions?.() ?? null)) this.toFallback(`Foundry no admite la extensión de ${name}`);
    }
    return this.mode;
  }

  /** v1.1.8 (#10): pasa al modo antiguo y lo anota (y avisa al GM) una sola vez por sesión. */
  toFallback(why, by = "config") {
    this.mode = "setting";
    this.fallbackBy = by;
    this.fallbackAt = Date.now();
    const first = !this.fallbackWhy;
    this.fallbackWhy = why;
    if (first) {
      const note = { t: Date.now(), iso: new Date().toISOString(), type: "log-fallback", why: String(why).slice(0, 200), note: "no se pudieron escribir los archivos del registro: se guarda en el ajuste del mundo (modo antiguo)" };
      this.recent.push(note);
      this.pending.push(note);
    }
    if (!this.fallbackNotified) {
      this.fallbackNotified = true;
      try { this.d.notifyGM?.(`Registro: no se pueden escribir archivos (${why}). Se guarda en el ajuste del mundo (máx. ${SETTING_CAP} eventos).`); } catch (err) { /* nada */ }
    }
  }

  async ensureDir(path) {
    if (this.dirs.has(path)) return;
    const FP = this.d.filePicker();
    try { await FP.createDirectory("data", path, {}); } catch (err) { if (!/exist/i.test(String(err?.message ?? err))) throw err; }
    this.dirs.add(path);
  }

  async writeChunk(batch) {
    const FP = this.d.filePicker();
    const at = Date.now();
    const p = V117.logChunkPath({ base: this.base(), at, seq: this.seq++ });
    await this.ensureDir(p.dir.split("/").slice(0, -1).join("/"));
    await this.ensureDir(p.dir);
    await this.ensureDir(p.dayDir);
    const file = new File([V117.toJsonArray(batch)], p.name, { type: "application/json" });
    const res = await FP.upload("data", p.dayDir, file, {}, { notify: false });
    if (res === false || res?.status === "error") throw new Error(`${res?.message ?? "subida rechazada"}${res?.status ? ` (estado ${res.status})` : ""}`);
    this.stats.chunks++;
  }

  async appendSetting(batch, cap) {
    const arr = [...(this.d.get("events") ?? []), ...batch];
    if (arr.length > cap) arr.splice(0, arr.length - cap);
    await this.d.set("events", arr);
  }

  /** Vuelca lo pendiente. Se encadena: nunca dos escrituras a la vez. */
  flush() {
    this.queue = this.queue.then(async () => {
      if (!this.pending.length || !this.d.isExecutor()) return;
      const t0 = Date.now();
      let mode = await this.resolveMode();
      if (mode === "files" && t0 < this.retryAt && this.pending.length < RETRY_PENDING_CAP) return; // v1.1.10 (#11): esperando para reintentar
      // v1.1.10 (#11): en el modo antiguo por un fallo, cada 10 min se prueba a volver a los archivos.
      if (mode === "setting" && V1110.logTryFilesAgain({ by: this.fallbackBy, sinceMs: t0 - this.fallbackAt, wantFiles: this.config().storage === "files" })) {
        this.fallbackAt = t0;
        try {
          await this.writeChunk([{ t: t0, iso: new Date(t0).toISOString(), type: "log-restored", note: "se vuelve a guardar en archivos", failures: this.stats.failures }]);
          this.mode = mode = "files";
          this.fallbackBy = null;
          this.fallbackWhy = null;
          this.uploadFails = 0;
          this.recent.push({ t: t0, iso: new Date(t0).toISOString(), type: "log-restored", note: "se vuelve a guardar en archivos" });
        } catch (err) { /* sigue en el ajuste */ }
      }
      const batch = this.pending.splice(0);
      try {
        if (mode === "files") {
          try {
            await this.writeChunk(batch);
            this.uploadFails = 0;
            this.retryAt = 0;
            // Resumen pequeño en el ajuste: solo avisos y errores (para ver el estado sin abrir archivos).
            const important = batch.filter((e) => ["warn", "error", "fatal"].includes(V117.classifyEvent(e.type, e).level));
            if (important.length) await this.appendSetting(important, SUMMARY_CAP);
          } catch (err) {
            this.stats.failures++;
            this.uploadFails++;
            const delay = V1110.logRetryDelayMs(this.uploadFails);
            if (delay != null && this.pending.length + batch.length < RETRY_PENDING_CAP) {
              this.pending.unshift(...batch);
              this.retryAt = Date.now() + delay;
              this.recent.push({ t: Date.now(), iso: new Date().toISOString(), type: "log-retry", attempt: this.uploadFails, inSec: Math.round(delay / 1000), why: String(err?.message ?? err).slice(0, 200) });
              return;
            }
            this.toFallback(`${String(err?.message ?? err)} (tras ${this.uploadFails} intentos)`, "fallo");
            await this.appendSetting([...batch, ...this.pending.splice(0)], SETTING_CAP);
          }
        } else {
          const before = (this.d.get("events") ?? []).length;
          await this.appendSetting(batch, SETTING_CAP);
          const lost = Math.max(0, before + batch.length - SETTING_CAP);
          if (lost) this.recent.push({ t: Date.now(), iso: new Date().toISOString(), type: "log-trimmed", lost, note: "registro en el ajuste del mundo lleno: se pierden los más antiguos" });
        }
        this.stats.written += batch.length;
      } catch (err) {
        this.stats.failures++;
        console.error(`${this.d.MOD} | no se pudo guardar el registro`, err);
      }
      const ms = Date.now() - t0;
      this.stats.lastFlushMs = ms;
      this.stats.flushMs.push(ms);
      if (this.stats.flushMs.length > 100) this.stats.flushMs.shift();
    });
    return this.queue;
  }

  /**
   * Eventos guardados en archivos de los últimos `days` días (UTC), más los de la sesión que aún no estén en archivo.
   * @param {{ days?: number, since?: number|null }} o
   * @returns {Promise<object[]>}
   */
  async collect({ days = 3, since = null } = {}) {
    await this.flush();
    const mode = await this.resolveMode();
    if (mode !== "files") return [...(this.d.get("events") ?? []), ...this.pending].filter((e) => !since || (e.t ?? 0) >= since);
    const FP = this.d.filePicker();
    const out = [];
    const today = Date.now();
    for (let i = Math.max(1, Math.floor(days)) - 1; i >= 0; i--) {
      const dayDir = V117.logChunkPath({ base: this.base(), at: today - i * 86400000 }).dayDir;
      let files = [];
      try { files = (await FP.browse("data", dayDir))?.files ?? []; } catch (err) { continue; }
      for (const f of [...files].sort()) {
        if (!/\.jsonl?$/.test(f)) continue; // v1.1.8: `.json` (y `.jsonl` por compatibilidad)
        try { const txt = await (await fetch(f, { cache: "no-store" })).text(); out.push(...V117.fromJsonArray(txt)); } catch (err) { /* archivo ilegible */ }
      }
    }
    out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
    return out.filter((e) => !since || (e.t ?? 0) >= since);
  }

  status() {
    const avg = this.stats.flushMs.length ? Math.round(this.stats.flushMs.reduce((s, x) => s + x, 0) / this.stats.flushMs.length) : null;
    return { mode: this.mode ?? this.config().storage, fallbackWhy: this.fallbackWhy, folder: this.base(), level: this.config().level, ...this.stats, flushMs: undefined, avgFlushMs: avg, recent: this.recent.length, pending: this.pending.length };
  }

  async clear() {
    this.pending.length = 0;
    this.recent.length = 0;
    await this.queue;
    await this.d.set("events", []);
  }
}
