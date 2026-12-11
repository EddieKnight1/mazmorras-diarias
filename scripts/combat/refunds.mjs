// v1.1.9 (backlog 1.1.9 #1 y #5): usos devueltos por el propio sistema (un lanzamiento que Midi aborta, p. ej. sin
// objetivo) y usos cancelados desde una ventana del módulo (cobertura). Memoria compartida del cliente entre la
// integridad (combat/v114.mjs: ve la devolución de usos) y la economía (combat/index.mjs y combat/v115.mjs: cobra o
// devuelve la acción). Solo vive en el navegador del jugador.
//
// Correlación: por id del objeto. Midi devuelve los usos ~20 ms después de gastarlos (log del 10/12 09:45:16–17), antes
// o después de que la economía cobre el hueco; se cubren los dos órdenes:
//  - devolución antes del cobro: `onPostUse` mira `refundedRecently(itemId)` y no cobra;
//  - devolución después del cobro: `rememberCommit` guardó el registro anterior y `takeCommit` lo devuelve.

const REFUND_WINDOW_MS = 3000;
const spentAt = new Map();    // itemId → hora del último gasto de usos por una actividad
const refunds = new Map();    // itemId → hora de la devolución
const commits = new Map();    // itemId → { at, combatId, cbtId, previous, committed, pc, item }

/** El jugador gasta usos de un objeto con una actividad (preUpdateItem con `uses.spent` que sube). */
export function noteSpend(itemId, now = Date.now()) { if (itemId) spentAt.set(itemId, now); }

/** Hora del último gasto (o null). */
export const lastSpendAt = (itemId) => spentAt.get(itemId) ?? null;

/** Anota una devolución del sistema. */
export function noteRefund(itemId, now = Date.now()) { if (itemId) refunds.set(itemId, now); }

/** ¿Se devolvieron los usos de este objeto hace poco? (para no cobrar la acción de un uso abortado) */
export function refundedRecently(itemId, now = Date.now()) {
  const t = refunds.get(itemId);
  return t != null && now - t <= REFUND_WINDOW_MS;
}

/** La economía cobró un uso de este objeto: se guarda el registro anterior por si llega la devolución. */
export function rememberCommit(itemId, data, now = Date.now()) { if (itemId) commits.set(itemId, { ...data, at: now }); }

/** Saca el cobro reciente de este objeto (o null si no hay o es viejo). */
export function takeCommit(itemId, now = Date.now()) {
  const c = commits.get(itemId);
  commits.delete(itemId);
  return c && now - c.at <= REFUND_WINDOW_MS ? c : null;
}

export { REFUND_WINDOW_MS };
