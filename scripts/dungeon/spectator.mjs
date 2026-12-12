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
  async function load(sceneId, userId) {
    const cls = fogClass();
    if (!cls) return null;
    const q = { scene: sceneId, user: userId };
    try { if (typeof cls.getDocuments === "function") { const r = await cls.getDocuments(q); if (r?.length) return r[0]; } } catch (err) { /* sigue */ }
    try { if (typeof cls.load === "function") { const r = await cls.load(q); if (r) return r; } } catch (err) { /* sigue */ }
    try { if (typeof cls.get === "function") { const r = await cls.get(q); if (r) return r; } } catch (err) { /* sigue */ }
    return null;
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
          if (!src?.explored) out = { ok: false, why: "el creador aún no ha explorado nada" };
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
