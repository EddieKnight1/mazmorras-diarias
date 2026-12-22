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
import * as V1112 from "../rules/v1112.mjs"; // v1.1.12 (#9)
import * as V1111 from "../rules/v1111.mjs"; // v1.1.11 (#3)
import * as V1119 from "../rules/v1119.mjs"; // v1.1.19 (#21)
import { withTimeout } from "../rules/v1120.mjs"; // v1.1.20 (#11)

const SUMMARY_CAP = 300;
const SETTING_CAP = 4000;
const RETRY_PENDING_CAP = 2000; // v1.1.10 (#11): con más pendientes no se espera: modo antiguo
const RECENT_CAP = 5000;
export const UPLOAD_TIMEOUT_MS = 20000; // v1.1.20 (#11): una subida colgada bloqueaba las siguientes

/**
 * v1.1.20 (#11): copia de lo pendiente en el navegador (IndexedDB), para no perderlo si la pestaña muere (21/12, 21:44–21:46).
 * @returns {{ put: (e: object) => number|null, drop: (keys: number[]) => Promise<void>, takeOld: () => Promise<object[]> }|null}
 *   put: guarda un evento y devuelve su clave; takeOld: los que dejó una sesión anterior (y los quita)
 */
export function idbJournal(name) {
  if (!globalThis.indexedDB) return null;
  let next = Date.now() * 1000;
  const first = next;
  const db = new Promise((ok, no) => {
    const r = indexedDB.open(`${name}-registro`, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("eventos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  db.catch(() => {});
  const store = async (mode) => (await db).transaction("eventos", mode).objectStore("eventos");
  const done = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
  return {
    put(e) { const k = next++; store("readwrite").then((s) => { s.put(e, k); }).catch(() => {}); return k; },
    async drop(keys) { const s = await store("readwrite"); for (const k of keys) s.delete(k); },
    async takeOld() {
      const range = IDBKeyRange.upperBound(first, true);
      const old = await done((await store("readonly")).getAll(range));
      if (old.length) await done((await store("readwrite")).delete(range));
      return old;
    }
  };
}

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
 * @property {(o: { dir: string, name: string, text: string, keepalive?: boolean }) => Promise<{ ok: boolean, status: number|null, message: string|null }>} [rawUpload]
 *   v1.1.11 (#3): subida directa a la ruta `upload` de Foundry (para saber el estado HTTP de un fallo y para el último lote
 *   al cerrar la pestaña). Sin ella (Node), no se usa.
 * @property {ReturnType<typeof idbJournal>} [journal]  v1.1.20 (#11): copia de lo pendiente en el navegador
 */

export class LogStore {
  /** @param {LogStoreDeps} deps */
  constructor(deps) {
    this.d = deps;
    this.pending = [];
    this.recent = [];
    this.keys = new Map(); // v1.1.20 (#11): evento → clave de su copia
    this.recovered = false;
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
    this.keep(entry);
    this.recent.push(entry);
    if (this.recent.length > RECENT_CAP) this.recent.splice(0, this.recent.length - RECENT_CAP);
    return true;
  }

  /** v1.1.20 (#11): copia en el navegador hasta que el evento esté guardado en el servidor. */
  keep(entry) { try { const k = this.d.journal?.put(entry); if (k != null) this.keys.set(entry, k); } catch (err) { /* sin copia */ } }
  /** Guardados en el servidor: se quita su copia. */
  saved(batch) {
    const ks = batch.map((e) => this.keys.get(e)).filter((k) => k != null);
    for (const e of batch) this.keys.delete(e);
    if (ks.length) this.d.journal?.drop(ks)?.catch?.(() => {});
  }
  /** Lo que una sesión anterior no llegó a guardar vuelve a la cola, una vez por sesión. @returns {Promise<number>} */
  async recover() {
    if (this.recovered || !this.d.journal) return 0;
    this.recovered = true;
    let old = [];
    try { old = await withTimeout(this.d.journal.takeOld(), 10000, "IndexedDB"); } catch (err) { return 0; }
    if (!old.length) return 0;
    const e = { t: Date.now(), iso: new Date().toISOString(), type: "log-recovered", events: old.length, from: old[0]?.iso ?? null, to: old.at(-1)?.iso ?? null, note: "eventos que la sesión anterior de GM-Auto no llegó a guardar" };
    for (const x of [...old, e]) this.keep(x);
    this.recent.push(e);
    this.pending.unshift(...old, e);
    return old.length;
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
      const note = { t: Date.now(), iso: new Date().toISOString(), type: "log-fallback", why: String(why).slice(0, 200), status: this.lastFailure?.status ?? null, bytes: this.lastFailure?.bytes ?? null, path: this.lastFailure?.path ?? null, note: "no se pudieron escribir los archivos del registro: se guarda en el ajuste del mundo (modo antiguo)" };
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
    const text = V117.toJsonArray(batch);
    const file = new File([text], p.name, { type: "application/json" });
    let res;
    try { res = await withTimeout(FP.upload("data", p.dayDir, file, {}, { notify: false }), this.d.uploadTimeoutMs ?? UPLOAD_TIMEOUT_MS, "la subida no responde"); } catch (err) { res = { status: "error", message: String(err?.message ?? err) }; }
    if (res === false || res?.status === "error") {
      // v1.1.11 (#3): FilePicker solo devuelve `false`; una subida directa del mismo lote dice el estado HTTP. Si esa
      // funciona, el lote queda guardado igualmente.
      let http = null;
      if (this.d.rawUpload) {
        try {
          http = await withTimeout(this.d.rawUpload({ dir: p.dayDir, name: p.name, text }), this.d.uploadTimeoutMs ?? UPLOAD_TIMEOUT_MS, "la subida no responde");
          if (http?.ok) { this.stats.chunks++; this.stats.rawSaves = (this.stats.rawSaves ?? 0) + 1; return; }
        } catch (err) { http = { ok: false, status: null, message: String(err?.message ?? err) }; }
      }
      const f = V1111.uploadFailure({ result: res, http, bytes: text.length, path: `${p.dayDir}/${p.name}`, online: globalThis.navigator?.onLine ?? null });
      this.lastFailure = { ...f, at: new Date().toISOString() };
      // v1.1.12 (#9, log del 15/12 20:41): «HTTP 403: User [] does not have permission» = GM-Auto ha perdido la sesión del
      // servidor. Se anota una vez y se avisa al GM: hay que recargar la pestaña.
      if (V1112.lostSession({ status: http?.status ?? f.status, message: `${http?.message ?? ""} ${f.why ?? ""}` }) && !this.sessionLostNoted) {
        this.sessionLostNoted = true;
        const e = { t: Date.now(), iso: new Date().toISOString(), type: "log-session-lost", status: 403, note: "GM-Auto ha perdido la sesión del servidor (User []): recarga la pestaña de GM-Auto" };
        this.recent.push(e);
        this.pending.push(e);
        try { this.d.onSessionLost?.(); } catch (err) { /* nada */ }
        try { this.d.notifyGM?.("Registro: GM-Auto ha perdido la sesión del servidor (HTTP 403, «User []»). Recarga la pestaña de GM-Auto para que el registro vuelva a los archivos."); } catch (err) { /* nada */ }
      }
      throw new Error(f.why);
    }
    this.stats.chunks++;
  }

  /**
   * v1.1.19 (#21): pasa a archivos los eventos guardados en el ajuste desde el último `log-fallback` y los quita del ajuste
   * solo si se han escrito todos. Si falla, no se borra nada y se reintenta en el siguiente volcado.
   * @returns {Promise<number>} eventos movidos
   */
  async moveFallbackToFiles() {
    const { keep, move } = V1119.fallbackSplit(this.d.get("events") ?? []);
    if (!move.length) { this.settingChecked = true; return 0; }
    try {
      for (const part of V1119.chunks(move, 500)) await this.writeChunk(part);
    } catch (err) {
      this.recent.push({ t: Date.now(), iso: new Date().toISOString(), type: "log-move-failed", events: move.length, why: String(err?.message ?? err).slice(0, 200) });
      return 0;
    }
    await this.d.set("events", keep);
    this.settingChecked = true;
    const e = { t: Date.now(), iso: new Date().toISOString(), type: "log-moved", events: move.length, from: move[0]?.iso ?? null, to: move.at(-1)?.iso ?? null, note: "registro guardado en el ajuste durante la caída, pasado a archivos" };
    this.recent.push(e);
    this.pending.push(e);
    return move.length;
  }

  async appendSetting(batch, cap) {
    const arr = [...(this.d.get("events") ?? []), ...batch];
    if (arr.length > cap) arr.splice(0, arr.length - cap);
    await this.d.set("events", arr);
  }

  /** Vuelca lo pendiente. Se encadena: nunca dos escrituras a la vez. */
  flush() {
    this.queue = this.queue.then(async () => {
      if (this.d.isExecutor()) await this.recover(); // v1.1.20 (#11)
      if (!this.pending.length || !this.d.isExecutor()) return;
      const t0 = Date.now();
      let mode = await this.resolveMode();
      const batchExtra = [];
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
          this.settingChecked = false; // v1.1.19 (#21): lo guardado en el ajuste durante la caída pasa a archivos
        } catch (err) {
          // v1.1.11 (#3, log del 13/12: 3 h en el ajuste sin saber por qué): cada intento fallido se anota.
          const e = { t: Date.now(), iso: new Date().toISOString(), type: "log-restore-failed", why: String(err?.message ?? err).slice(0, 200), status: this.lastFailure?.status ?? null };
          this.recent.push(e);
          batchExtra.push(e);
        }
      }
      // v1.1.19 (#21, log del 19/12): al volver a los archivos (o al arrancar con archivos), lo que se guardó en el ajuste
      // durante una caída se escribe primero en archivos. Antes, el resumen de 300 avisos lo recortaba y se perdía.
      if (mode === "files" && !this.settingChecked) await this.moveFallbackToFiles();
      const batch = [...this.pending.splice(0), ...batchExtra];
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
        this.saved(batch); // v1.1.20 (#11)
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
   * Eventos guardados de los últimos `days` días (UTC): **archivos + ajuste del mundo + memoria**, sin duplicados y en
   * orden. v1.1.11 (#3): hasta la 1.1.10 se leían los archivos o el ajuste según el modo de este momento, nunca los dos
   * (la descarga del 13/12, en modo antiguo, no traía ningún archivo; la del 12/12, nada del ajuste).
   * @param {{ days?: number, since?: number|null, until?: number|null }} o
   * @returns {Promise<{ events: object[], sources: { files: number, setting: number, memory: number, duplicates: number, filesRead: number, filesBad: number, days: string[] } }>}
   */
  async collectAll({ days = 3, since = null, until = null } = {}) {
    try { await this.flush(); } catch (err) { /* lo que no se pudo guardar sigue en memoria */ }
    const now = until ?? Date.now();
    const from = Math.max(since ?? 0, now - Math.max(1, Math.floor(days)) * 86400000);
    const FP = this.d.filePicker();
    const fromFiles = [];
    let filesRead = 0;
    let filesBad = 0;
    const dayList = V1111.logDaysBetween({ fromMs: from, toMs: now });
    if (FP && this.config().storage === "files") {
      for (const day of dayList) {
        let files = [];
        try { files = (await FP.browse("data", `${this.base()}/${day}`))?.files ?? []; } catch (err) { continue; }
        for (const f of [...files].sort()) {
          if (!/\.jsonl?$/.test(f)) continue; // v1.1.8: `.json` (y `.jsonl` por compatibilidad)
          try { const txt = await (await fetch(f, { cache: "no-store" })).text(); fromFiles.push(...V117.fromJsonArray(txt)); filesRead++; } catch (err) { filesBad++; }
        }
      }
    }
    const setting = [...(this.d.get("events") ?? [])];
    const memory = [...this.recent, ...this.pending];
    const m = V1111.mergeLogEvents(fromFiles, setting, memory);
    const events = m.events.filter((e) => (e.t ?? 0) >= from && (e.t ?? 0) <= now + 60000);
    return { events, sources: { files: m.counts[0], setting: m.counts[1], memory: m.counts[2], duplicates: m.duplicates, filesRead, filesBad, days: dayList } };
  }

  /** Compatibilidad (1.1.7–1.1.10): solo la lista de eventos. */
  async collect(o = {}) { return (await this.collectAll(o)).events; }

  /**
   * v1.1.11 (#3): al cerrar o recargar la pestaña, se intenta guardar lo pendiente sin esperar (subida directa con
   * `keepalive`). Si no cabe o no hay subida directa, va al ajuste del mundo (sin esperar la respuesta).
   * @returns {"files"|"setting"|"nothing"}
   */
  flushOnUnload() {
    if (!this.pending.length || !this.d.isExecutor()) return "nothing";
    const batch = this.pending.splice(0);
    const text = V117.toJsonArray(batch);
    if (this.mode === "files" && this.d.rawUpload && V1111.fitsKeepalive(text.length)) {
      const p = V117.logChunkPath({ base: this.base(), at: Date.now(), seq: this.seq++ });
      try { this.d.rawUpload({ dir: p.dayDir, name: p.name, text, keepalive: true }); return "files"; } catch (err) { /* al ajuste */ }
    }
    try { this.appendSetting(batch, SETTING_CAP); } catch (err) { /* nada */ }
    return "setting";
  }

  status() {
    const avg = this.stats.flushMs.length ? Math.round(this.stats.flushMs.reduce((s, x) => s + x, 0) / this.stats.flushMs.length) : null;
    return { mode: this.mode ?? this.config().storage, fallbackWhy: this.fallbackWhy, lastFailure: this.lastFailure ?? null, folder: this.base(), level: this.config().level, ...this.stats, flushMs: undefined, avgFlushMs: avg, recent: this.recent.length, pending: this.pending.length };
  }

  async clear() {
    this.pending.length = 0;
    this.recent.length = 0;
    await this.queue;
    await this.d.set("events", []);
  }
}
