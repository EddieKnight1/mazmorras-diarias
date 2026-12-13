// v1.1.10 (backlog claude/backlog-1.1.10.md #1): niebla de guerra del espectador.
//
// Foundry guarda la exploración por usuario y escena (documento FogExploration). Decisión del usuario (12/12 07:16): el
// espectador ve la niebla de los jugadores; si no hay niebla compartida, la del jugador que creó la sala. El ejecutor (GM)
// copia la exploración del creador al espectador al empezar a mirar y, mientras mira, cada vez que la del creador cambia
// (reloj de 20 s, `tick`). El navegador del espectador recarga la niebla al recibir `dg.fog-reload`.
//
// Quién hace qué: ejecutor → lee y escribe FogExploration (solo un GM puede escribir la de otro usuario); cliente del
// espectador → `canvas.fog.load()`. Correlación: escena de la instancia + usuario espectador. Si algo falla, se registra
// (`spectate-fog`) y el espectador ve solo lo que ven ahora los PJ.

import * as V1110 from "../rules/v1110.mjs";
import { MEMBER, PHASE } from "./state.mjs";

/**
 * @param {{ addEvent: (e: object) => any, push: (type: string, payload: object) => void, state: () => object }} ctx
 *   push: aviso del ejecutor a los jugadores (net.push); state: estado del ciclo de partida (store.get()).
 * @returns {{ copy: (run: object, userId: string, why: string) => Promise<object>, tick: () => Promise<void> }}
 */
export function initSpectatorFog(ctx) {
  const lastTs = new Map(); // `${sceneId}|${userId}` → timestamp de la exploración del creador ya copiada
  const fogClass = () => globalThis.CONFIG?.FogExploration?.documentClass ?? globalThis.FogExploration ?? null;

  /** Exploración guardada de un usuario en una escena (o null). Prueba las tres formas de consulta de v11–v14. */
  // v1.1.11 (#2b, log del 12/12 10:28–10:34: 19 «el creador aún no ha explorado nada»): se anota qué consulta respondió
  // y qué devolvió, para saber si falla la consulta o es que el jugador aún no ha guardado su exploración.
  const lookups = new Map(); // `${sceneId}|${userId}` → resumen de la última consulta
  async function load(sceneId, userId) {
    const cls = fogClass();
    const info = { cls: !!cls, tried: [] };
    lookups.set(`${sceneId}|${userId}`, info);
    if (!cls) return null;
    const q = { scene: sceneId, user: userId };
    const attempt = async (name, fn) => {
      try { const r = await fn(); const doc = Array.isArray(r) ? r[0] ?? null : r ?? null; info.tried.push(`${name}:${Array.isArray(r) ? r.length : doc ? 1 : 0}`); return doc; }
      catch (err) { info.tried.push(`${name}:error ${String(err?.message ?? err).slice(0, 60)}`); return null; }
    };
    let doc = null;
    if (typeof cls.getDocuments === "function") doc = await attempt("getDocuments", () => cls.getDocuments(q));
    if (!doc && typeof cls.getDocuments === "function") doc = await attempt("getDocuments(query)", () => cls.getDocuments({ query: q }));
    if (!doc && typeof cls.load === "function") doc = await attempt("load", () => cls.load(q));
    if (!doc && typeof cls.get === "function") doc = await attempt("get", () => cls.get(q));
    info.found = !!doc;
    info.explored = doc ? (typeof doc.explored === "string" ? doc.explored.length : doc.explored ? 1 : 0) : 0;
    return doc;
  }

  /**
   * Copia la exploración del creador de la sala (o del primer miembro dentro) al espectador.
   * @returns {Promise<{ ok: boolean, why: string }>}
   */
  async function copy(run, userId, why) {
    const from = V1110.fogSourceUser(run, MEMBER);
    let out;
    try {
      if (!run?.sceneId || !from) out = { ok: false, why: "sin escena o sin jugador dentro" };
      else {
        const scene = globalThis.game?.scenes?.get(run.sceneId);
        if (scene?.fog?.exploration === false) out = { ok: false, why: "la escena no guarda la exploración" };
        else {
          const src = await load(run.sceneId, from);
          if (!src?.explored) {
            // v1.1.11 (#2b): se pide al navegador del creador que guarde su exploración; el reloj vuelve a intentarlo.
            ctx.push("dg.fog-save", { userIds: [from], sceneId: run.sceneId });
            out = { ok: false, why: src ? "la exploración del creador está vacía" : "no se encuentra la exploración del creador (se le pide que la guarde)", lookup: lookups.get(`${run.sceneId}|${from}`) ?? null };
          }
          else {
            const key = `${run.sceneId}|${userId}`;
            const ts = src.timestamp ?? src._source?.timestamp ?? null;
            if (why === "reloj" && ts != null && lastTs.get(key) === ts) return { ok: true, why: "sin cambios" };
            const data = { explored: src.explored, positions: src.positions ?? src._source?.positions ?? {}, timestamp: Date.now() };
            const dst = await load(run.sceneId, userId);
            if (dst) await dst.update(data);
            else await fogClass().create({ scene: run.sceneId, user: userId, ...data });
            lastTs.set(key, ts);
            ctx.push("dg.fog-reload", { userIds: [userId], sceneId: run.sceneId });
            out = { ok: true, why: dst ? "actualizada" : "creada" };
          }
        }
      }
    } catch (err) { out = { ok: false, why: `error: ${err.message}` }; }
    if (why !== "reloj" || !out.ok) ctx.addEvent({ type: "spectate-fog", run: run?.id ?? null, user: globalThis.game?.users?.get(userId)?.name ?? userId, from: globalThis.game?.users?.get(from)?.name ?? from, why, ...out });
    return out;
  }

  /** Reloj del ejecutor: vuelve a copiar a todos los espectadores de las partidas en juego si la del creador cambió. */
  async function tick() {
    const s = ctx.state();
    for (const run of Object.values(s?.runs ?? {})) {
      if (!(run.phase === PHASE.STARTING || run.phase === PHASE.RUNNING) || !(run.spectators ?? []).length) continue;
      for (const uid of run.spectators) if (globalThis.game?.users?.get(uid)?.active) await copy(run, uid, "reloj");
    }
  }

  return { copy, tick };
}
