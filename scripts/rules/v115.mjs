// Reglas puras de la v1.1.5 (sin Foundry): se prueban en Node (tests/v115.test.mjs).
// Cada función dice su punto del backlog 1.1.5 (claude/backlog-1.1.5.md) y el origen de la regla (D&D 2024, decisión del
// usuario o comportamiento observado en un log).

const lc = (v) => String(v ?? "").toLowerCase();
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/* ======================= 1: un intento de Sigilo fuera de combate ======================= */

/** Tirada mínima para quedar Escondido (regla 2024 de *Hide*: CD 15). */
export const HIDE_DC = 15;

/**
 * ¿Puede el PJ tirar Sigilo ahora? Decisión del usuario (04/12/2026, 14:28 y 14:38):
 *  - fuera de combate, un solo intento: si sale bien sigue escondido con esa CD; si falla, no puede repetirlo. El intento
 *    se recupera al empezar un combate y vuelve a estar libre al terminarlo (el ejecutor borra la marca en los dos casos);
 *  - en un combate empezado no hay contador: cada intento es la acción de Esconderse (la cuenta la economía);
 *  - en un combate que espera la iniciativa no se puede (evita repetir la tirada antes de empezar).
 * La marca `used` vale solo para la escena (instancia de la mazmorra) en la que se tiró.
 * @param {{ combat: "none"|"waiting"|"started", used?: { scene?: string, ok?: boolean, total?: number }|null, sceneId?: string, hidden?: boolean }} s
 * @returns {{ allow: boolean, code: string, why?: string }}
 */
export function stealthAttemptDecision({ combat = "none", used = null, sceneId = null, hidden = false } = {}) {
  if (combat === "started") return { allow: true, code: "combate" };
  if (combat === "waiting") return { allow: false, code: "iniciativa", why: "el combate está empezando: espera a tu turno para esconderte (gasta tu acción)" };
  const mine = !!used && (!used.scene || !sceneId || used.scene === sceneId);
  if (!mine) return { allow: true, code: "primero" };
  if (used.ok && hidden) return { allow: false, code: "escondido", why: `ya estás escondido (CD ${num(used.total, HIDE_DC)})` };
  return { allow: false, code: "fallado", why: "ya intentaste esconderte y no lo conseguiste: podrás volver a intentarlo después del próximo combate" };
}

/**
 * Resultado de una tirada de Sigilo. → { hidden, endsHiding, why }. Un fallo quita el Escondido si el PJ lo tenía (antes
 * los fallos no lo quitaban: log del 04/12, 11:35:33–11:35:48).
 * @param {{ total: number|null, watchers?: string[], wasHidden?: boolean, dc?: number }} r
 */
export function stealthRollOutcome({ total = null, watchers = [], wasHidden = false, dc = HIDE_DC } = {}) {
  if (!Number.isFinite(Number(total)) || total === null) return { hidden: false, endsHiding: false, why: "tirada sin total" };
  if (Number(total) < dc) return { hidden: false, endsHiding: !!wasHidden, why: `tirada ${total} < ${dc}` };
  if (watchers.length) return { hidden: false, endsHiding: !!wasHidden, why: `lo ve ${watchers.join(", ")}` };
  return { hidden: true, endsHiding: false, why: "ok" };
}

/* ======================= 3: encontrar a un PJ escondido ======================= */

/** Regla 2024 (decisión del usuario 14:38): la Percepción encuentra al PJ si iguala o supera la CD de su Sigilo. */
export const perceptionFinds = (value, dc) => Number.isFinite(Number(value)) && Number.isFinite(Number(dc)) && Number(value) >= Number(dc);

/**
 * Qué prueba hace una criatura que tiene línea de visión con un PJ escondido (decisión del usuario, 04/12):
 *  - fuera de combate: la primera vez que lo ve, la pasiva (una vez por Escondido); después, solo cuando el PJ se mueve a
 *    su vista, una tirada de Percepción;
 *  - en combate: no hay pasiva; tira Percepción cuando lo ve por primera vez en ese Escondido y cada vez que el PJ se mueve.
 * @param {{ inCombat: boolean, moved: boolean, checkedBefore: boolean }} s
 * @returns {"pasiva"|"activa"|null}
 */
export function stealthWatchMode({ inCombat = false, moved = false, checkedBefore = false } = {}) {
  if (!checkedBefore) return inCombat ? "activa" : "pasiva";
  return moved ? "activa" : null;
}

/**
 * ¿Gasta la criatura su acción en Buscar? (en su turno, sin ningún PJ visible ni localizado, con algún PJ escondido que
 * vería si no estuviera escondido). → { search, targets }
 * @param {{ visibleTargets: number, hiddenInSight: string[] }} s
 */
export function searchDecision({ visibleTargets = 0, hiddenInSight = [] } = {}) {
  if (visibleTargets > 0 || !hiddenInSight.length) return { search: false, targets: [] };
  return { search: true, targets: [...hiddenInSight] };
}

/* ======================= 2: acción gastada sin tirada ======================= */

/** Plazo para que llegue la tirada de ataque de un uso (ms). Si llega más tarde, se vuelve a anotar. */
export const ROLL_WAIT_MS = 10000;

/** Claves de la economía que cuentan para saber si alguien la ha tocado (setFlag fusiona y deja claves viejas). */
export const ECO_KEYS = ["turnKey", "actions", "attackAction", "attacks", "bonus", "reaction", "extraActions", "extraAttacks", "lightExtraUsed", "moveFt", "dash", "overrides"];
/** Vista comparable de un registro de economía (null si no hay registro). */
export const ecoKey = (e) => (e && typeof e === "object" ? Object.fromEntries(ECO_KEYS.map((k) => [k, e[k] ?? null])) : null);
const same = (a, b) => JSON.stringify(ecoKey(a)) === JSON.stringify(ecoKey(b));

/**
 * Qué hacer con un uso de ataque anotado en la economía (contrato de la fundación §3: el coste se compromete al tirar).
 *  - sin tirada al vencer el plazo: se devuelve si nadie ha tocado la economía desde entonces;
 *  - tirada que llega después de devolverla: se vuelve a anotar si la economía sigue como se dejó.
 * @param {{ phase: "timeout"|"late-roll", rolled?: boolean, reverted?: boolean, current: object|null, committed: object|null, previous: object|null }} s
 * @returns {{ action: "revert"|"reapply"|"keep"|"skip", why: string }}
 */
export function economyRollDecision({ phase, rolled = false, reverted = false, current = null, committed = null, previous = null } = {}) {
  if (phase === "timeout") {
    if (rolled) return { action: "keep", why: "hubo tirada" };
    if (!same(current, committed)) return { action: "skip", why: "la economía cambió después (otro uso o movimiento): no se toca" };
    return { action: "revert", why: "sin tirada de ataque" };
  }
  if (phase === "late-roll") {
    if (!reverted) return { action: "keep", why: "no se había devuelto" };
    if (!same(current, previous)) return { action: "skip", why: "la economía cambió después de devolverla" };
    return { action: "reapply", why: "la tirada llegó tarde" };
  }
  return { action: "keep", why: "fase desconocida" };
}

/* ======================= 4: Ataque furtivo ======================= */

/**
 * Regla 2024 (*Sneak Attack*): una vez por turno, con un arma Sutil o a distancia, si tienes ventaja en la tirada, o si un
 * aliado no Incapacitado está a 5 ft del objetivo y no tienes desventaja. Ventaja y desventaja juntas se anulan (`normal`).
 * @param {{ advMode: "ventaja"|"normal"|"desventaja"|null, allyNear: boolean, weaponOk: boolean }} s
 * @returns {{ ok: boolean, why: string }}
 */
export function sneakAttackDecision({ advMode = null, allyNear = false, weaponOk = true } = {}) {
  if (!weaponOk) return { ok: false, why: "el arma no es Sutil ni a distancia" };
  const m = lc(advMode);
  if (m === "ventaja") return { ok: true, why: "ventaja en la tirada" };
  if (m === "desventaja") return { ok: false, why: allyNear ? "tenías desventaja en la tirada" : "tenías desventaja y ningún aliado a 5 ft del objetivo" };
  if (allyNear) return { ok: true, why: "un aliado a 5 ft del objetivo" };
  return { ok: false, why: "sin ventaja y sin ningún aliado a 5 ft del objetivo" };
}

/** ¿Vale el arma para el Ataque furtivo? Sutil (`fin`) o ataque a distancia (también arrojada). */
export function sneakWeaponOk({ properties = [], rangeType = null, attackMode = null, itemType = "weapon" } = {}) {
  if (itemType !== "weapon") return false;
  const props = new Set([...(properties ?? [])].map(lc));
  return props.has("fin") || lc(rangeType) === "ranged" || /thrown/.test(lc(attackMode));
}

/* ======================= 5: levantarse ======================= */

/**
 * Regla 2024 (Derribado): levantarse cuesta la mitad de la velocidad; no se puede con velocidad 0 ni si queda menos de la
 * mitad del movimiento. Fuera de combate no cuesta nada que haya que anotar.
 * @param {{ prone: boolean, speedFt: number, movedFt?: number, dash?: number, inCombat?: boolean, isTurn?: boolean, down?: boolean }} s
 * @returns {{ offer: boolean, costFt: number, leftFt: number, why: string }}
 */
export function standUpDecision({ prone = false, speedFt = 0, movedFt = 0, dash = 0, inCombat = true, isTurn = true, down = false } = {}) {
  const speed = Math.max(0, num(speedFt));
  const cost = Math.floor(speed / 2);
  if (!prone) return { offer: false, costFt: 0, leftFt: 0, why: "no está derribado" };
  if (down) return { offer: false, costFt: 0, leftFt: 0, why: "está inconsciente" };
  if (!inCombat) return { offer: true, costFt: 0, leftFt: speed, why: "fuera de combate" };
  if (!isTurn) return { offer: false, costFt: cost, leftFt: 0, why: "no es tu turno" };
  if (speed <= 0) return { offer: false, costFt: 0, leftFt: 0, why: "tu velocidad es 0" };
  const left = speed * (1 + Math.max(0, num(dash))) - Math.max(0, num(movedFt));
  if (left < cost) return { offer: false, costFt: cost, leftFt: Math.max(0, left), why: `te quedan ${Math.max(0, left)} ft y levantarte cuesta ${cost} ft` };
  return { offer: true, costFt: cost, leftFt: left - cost, why: "ok" };
}

/* ======================= 6: motivo de la ventaja o la desventaja de un PJ ======================= */

const ATTACKER_DIS = { prone: "derribado", poisoned: "envenenado", blinded: "cegado", restrained: "apresado", frightened: "asustado" };
const TARGET_ADV = { blinded: "objetivo cegado", restrained: "objetivo apresado", paralyzed: "objetivo paralizado", stunned: "objetivo aturdido", unconscious: "objetivo inconsciente", petrified: "objetivo petrificado" };

/**
 * Motivos visibles de ventaja y desventaja en un ataque de un PJ (reglas 2024). No decide la tirada (la decide dnd5e o
 * Midi): explica en el log por qué salió así. → { adv: string[], dis: string[] }
 * @param {{ ranged: boolean, attackerStatuses?: string[], targetStatuses?: string[], distFt?: number, hostileWithin5?: string[], attackerHidden?: boolean, targetUnseen?: boolean, attackerUnseen?: boolean }} s
 */
export function advReasons({ ranged = false, attackerStatuses = [], targetStatuses = [], distFt = null, hostileWithin5 = [], attackerHidden = false, targetUnseen = false, attackerUnseen = false } = {}) {
  const adv = [], dis = [];
  const a = new Set([...(attackerStatuses ?? [])].map(lc)), t = new Set([...(targetStatuses ?? [])].map(lc));
  for (const [k, txt] of Object.entries(ATTACKER_DIS)) if (a.has(k)) dis.push(txt);
  for (const [k, txt] of Object.entries(TARGET_ADV)) if (t.has(k)) adv.push(txt);
  if (t.has("prone")) {
    if (ranged || (Number.isFinite(Number(distFt)) && Number(distFt) > 5.01)) dis.push("objetivo derribado (a más de 5 ft)");
    else adv.push("objetivo derribado (a 5 ft)");
  }
  if (ranged && hostileWithin5.length) dis.push(`a distancia con ${hostileWithin5.join(", ")} a 5 ft`);
  if (attackerHidden) adv.push("atacante escondido");
  else if (attackerUnseen) adv.push("el objetivo no le ve");
  if (targetUnseen) dis.push("no ve al objetivo");
  return { adv, dis };
}
