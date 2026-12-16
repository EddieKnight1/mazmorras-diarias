// v1.1.0 – Bloque A: decisiones tácticas de los hostiles. Funciones puras (sin Foundry), probadas en Node.
//
// Sin ajustes por token (decisión del usuario, 29/11): el comportamiento sale de la ficha (Inteligencia, tipo, ataques,
// conjuros, velocidad) y, si lo hay, del plan del LLM. Referencia funcional: Smart Combat NPC (solo su descripción
// pública); la implementación es propia.

/* ----------------------- Inteligencia ----------------------- */

/** Nivel táctico según la Inteligencia: "instinto" (≤ 3), "astuto" (4–9) o "tactico" (≥ 10). */
export function tacticTier(int) {
  const v = Number(int);
  if (!Number.isFinite(v)) return "astuto";
  return v <= 3 ? "instinto" : v <= 9 ? "astuto" : "tactico";
}

/* ----------------------- Punto 6: objetivo ----------------------- */

/**
 * Elige objetivo entre los alcanzables. c = { pc, pathFt, hp, hpMax, ac, edge, caster, concentrating, saveMod,
 * killable }. pref: preferencia del LLM ("cercano" | "herido" | "ca_baja" | "lanzador") o null.
 * Sin preferencia, según la Inteligencia:
 *  - instinto: el más cercano;
 *  - astuto: el más cercano y, a igual distancia (±5 ft), el más dañado;
 *  - táctico: puntuación (rematar al que cae este turno, concentrado, lanzador, CA baja para ataques, salvación baja
 *    para conjuros) menos la distancia.
 * Siempre antes los objetivos contra los que tiene ventaja (edge +1) que los normales y los de desventaja (v0.5.0).
 * Devuelve { target, criterion, scores }.
 */
export function pickTarget(cands = [], { pref = null, int = 10, kind = "attack", rnd = Math.random } = {}) {
  if (!cands.length) return { target: null, criterion: null, scores: [] };
  const dmgPct = (c) => (Number(c.hpMax) > 0 ? 1 - (Number(c.hp) || 0) / Number(c.hpMax) : 0);
  const edgeFirst = (f) => [...cands].sort((a, b) => ((b.edge ?? 0) - (a.edge ?? 0)) || f(a, b) || ((a.pathFt ?? 999) - (b.pathFt ?? 999)));
  if (pref && pref !== "cercano") {
    const f = { herido: (a, b) => (a.hp ?? 0) - (b.hp ?? 0), ca_baja: (a, b) => (a.ac ?? 99) - (b.ac ?? 99),
      lanzador: (a, b) => Number(!!b.caster) - Number(!!a.caster), azar: () => rnd() - 0.5 }[pref];
    if (f) return { target: edgeFirst(f)[0], criterion: `llm:${pref}`, scores: [] };
  }
  const tier = tacticTier(int);
  if (pref === "cercano" || tier === "instinto") return { target: edgeFirst(() => 0)[0], criterion: pref ? "llm:cercano" : "cercano (instinto)", scores: [] };
  if (tier === "astuto") {
    const t = edgeFirst((a, b) => {
      const d = (a.pathFt ?? 999) - (b.pathFt ?? 999);
      if (Math.abs(d) > 5) return d;
      return dmgPct(b) - dmgPct(a);
    })[0];
    return { target: t, criterion: "cercano y más dañado (astuto)", scores: [] };
  }
  const scores = cands.map((c) => {
    let s = 0;
    if (c.killable) s += 40;
    s += dmgPct(c) * 20;
    if (c.concentrating) s += 15;
    if (c.caster) s += 8;
    if (kind === "save") s -= (Number(c.saveMod) || 0) * 3;
    else s -= ((Number(c.ac) || 12) - 12) * 3;
    s += (c.edge ?? 0) * 12;
    s -= (Number(c.pathFt) || 0) / 5;
    return { pc: c.pc, score: Math.round(s * 10) / 10 };
  });
  const best = cands[scores.reduce((bi, x, i, arr) => (x.score > arr[bi].score ? i : bi), 0)];
  return { target: best, criterion: "puntuación (táctico)", scores };
}

/* ----------------------- Punto 7: frustración ----------------------- */

/**
 * Contador de frustración por par hostil → objetivo. state: Map. Tras un turno sin poder atacar al objetivo elegido
 * (no llega, sin camino) suma 1; si le ataca, vuelve a 0. Con `limit` (2) turnos seguidos, ese objetivo se descarta
 * mientras haya otro alcanzable. Devuelve el contador nuevo.
 */
export function noteFrustration(state, npcId, targetId, attacked) {
  const k = `${npcId}|${targetId}`;
  const n = attacked ? 0 : (state.get(k) ?? 0) + 1;
  if (n) state.set(k, n); else state.delete(k);
  return n;
}
export const isFrustrated = (state, npcId, targetId, limit = 2) => (state.get(`${npcId}|${targetId}`) ?? 0) >= limit;

/* ----------------------- Punto 4: huida ----------------------- */

/**
 * ¿Huye? hpPct (0–1), threshold (0.25), int, type ("undead", "construct"…), boss, canMove, alone (no quedan aliados en
 * pie). No huyen: los jefes, los constructos, los cienos, los muertos vivientes y criaturas con Int ≤ 3 (sin mente), ni
 * los que no pueden moverse. Devuelve { flee, why }.
 */
export function fleeDecision({ hpPct = 1, threshold = 0.25, int = 10, type = "", boss = false, canMove = true, fearless = false } = {}) {
  if (boss) return { flee: false, why: "jefe" };
  if (fearless) return { flee: false, why: "inmune al miedo" };
  if (!canMove) return { flee: false, why: "no puede moverse" };
  const ty = String(type ?? "").toLowerCase();
  if (["construct", "ooze", "undead"].includes(ty)) return { flee: false, why: `${ty}: no huye` };
  if (Number(int) <= 3) return { flee: false, why: "sin mente (Int ≤ 3)" };
  if (!(Number(hpPct) <= Number(threshold))) return { flee: false, why: "PG suficientes" };
  return { flee: true, why: `PG ${Math.round(hpPct * 100)} % ≤ ${Math.round(threshold * 100)} %` };
}

/**
 * Casilla a la que huir. cands: [{ c, r, costFt, minPcFt, seenByPc, nearAllyFt }]. Prefiere salir de la vista de los PJ,
 * luego la mayor distancia al PJ más cercano y, a igualdad, cerca de un aliado. null si ninguna mejora la actual.
 */
export function pickFleeCell(cands = [], currentMinPcFt = 0) {
  const ok = cands.filter((x) => Number.isFinite(x.minPcFt) && (x.minPcFt > currentMinPcFt || !x.seenByPc));
  if (!ok.length) return null;
  return ok.sort((a, b) => (Number(!!a.seenByPc) - Number(!!b.seenByPc)) || (b.minPcFt - a.minPcFt) || ((a.nearAllyFt ?? 999) - (b.nearAllyFt ?? 999)) || (a.costFt - b.costFt))[0];
}

/* ----------------------- Punto 3: curación ----------------------- */

/**
 * ¿A quién curar? self = { id, hpPct }, allies = [{ id, hpPct, reachable }], heals = número de curaciones disponibles.
 * Umbrales: selfPct (0.5) y allyPct (0.35). Primero uno mismo si está por debajo de su umbral, luego el aliado más
 * herido alcanzable. Devuelve { target: id | null, why }.
 */
export function healDecision({ self = null, allies = [], heals = 0, selfPct = 0.5, allyPct = 0.35 } = {}) {
  if (!heals) return { target: null, why: "sin curaciones" };
  if (self && Number(self.hpPct) <= selfPct && Number(self.hpPct) > 0) return { target: self.id, why: `propio ${Math.round(self.hpPct * 100)} %` };
  const hurt = allies.filter((a) => a.reachable && Number(a.hpPct) > 0 && Number(a.hpPct) <= allyPct).sort((a, b) => a.hpPct - b.hpPct);
  if (hurt.length) return { target: hurt[0].id, why: `aliado ${Math.round(hurt[0].hpPct * 100)} %` };
  return { target: null, why: "nadie por debajo del umbral" };
}

/* ----------------------- Punto 5: rol de movimiento ----------------------- */

/**
 * Rol del turno. best = { mode: "melee" | "ranged", reachFt, rangeFt, kind }, speedFt, guard (flag del mapa).
 * "quieto" (velocidad 0 o guardián), "distancia" (su mejor opción es a distancia o un conjuro a distancia),
 * "cuerpo" (cuerpo a cuerpo). El flanqueo es un matiz del rol cuerpo a cuerpo (casilla opuesta a un aliado).
 */
export function movementRole({ best = null, speedFt = 30, guard = false, llmRole = null } = {}) {
  if (!(Number(speedFt) > 0) || guard) return "quieto";
  if (["acercarse", "distancia", "quieto", "flanquear", "huir"].includes(llmRole)) return { acercarse: "cuerpo", flanquear: "cuerpo" }[llmRole] ?? llmRole;
  if (!best) return "cuerpo";
  return best.mode === "ranged" && (Number(best.rangeFt) || 0) > 10 ? "distancia" : "cuerpo";
}

/** Casilla de flanqueo: la opuesta al aliado respecto al objetivo (casillas). null si no hay aliado adyacente. */
export function flankCell(target, ally) {
  if (!target || !ally) return null;
  const dc = ally.c - target.c, dr = ally.r - target.r;
  if (Math.max(Math.abs(dc), Math.abs(dr)) !== 1) return null;
  return { c: target.c - dc, r: target.r - dr };
}

/* ----------------------- Punto 1: conjuros por distancia ----------------------- */

/** Categoría de distancia: "adyacente" (≤ 5), "cerca" (≤ nearFt, 30) o "lejos". */
export function distanceBand(ft, nearFt = 30) {
  const d = Number(ft) || 0;
  return d <= 5 ? "adyacente" : d <= nearFt ? "cerca" : "lejos";
}

/**
 * Valor esperado de una opción (para ordenar ataques y conjuros). o = { avg, kind: "attack" | "save" | "heal",
 * slotLevel (0 = truco o sin espacio), slotsLeft, maxSlot, recharge, uses }. Los conjuros con espacio se guardan un poco
 * (×0,85, o ×0,6 si es el último espacio de ese nivel o superior); los de recarga y los usos limitados, igual que un
 * ataque (se usan en cuanto convienen).
 */
export function optionValue(o = {}) {
  const hit = o.kind === "save" ? 0.6 : 0.65;
  let v = (Number(o.avg) || 0) * hit * Math.max(1, Number(o.targets) || 1);
  if (Number(o.slotLevel) > 0) v *= Number(o.slotsLeft) <= 1 ? 0.6 : 0.85;
  return Math.round(v * 100) / 100;
}

/**
 * Nivel al que lanzar un conjuro que escala. base (nivel del conjuro), slots { 1: n, 2: n… } disponibles, scales (si
 * escala), targetHp (PG del objetivo; si un nivel más alto no hace falta, no se gasta). avgAt(level) → daño medio.
 * Devuelve el nivel o null si no hay espacio.
 */
export function castLevel({ base = 1, slots = {}, scales = false, targetHp = null, avgAt = null } = {}) {
  const free = Object.entries(slots).map(([k, v]) => [Number(k), Number(v) || 0]).filter(([k, v]) => k >= base && v > 0).map(([k]) => k).sort((a, b) => a - b);
  if (!free.length) return null;
  if (!scales || free.length === 1) return free[0];
  // El nivel más bajo cuyo daño medio ya basta para el objetivo; si ninguno basta, el más alto que no sea el último espacio
  // de ese nivel (para no quedarse sin nada).
  if (avgAt && Number.isFinite(Number(targetHp))) {
    for (const lv of free) if (avgAt(lv) >= Number(targetHp)) return lv;
  }
  const high = [...free].reverse().find((lv) => (Number(slots[lv]) || 0) > 1) ?? free[0];
  return Math.max(free[0], high);
}

/* ----------------------- Punto 2: área ----------------------- */

/**
 * ¿Qué casillas cubre un área? shape: "sphere" | "radius" | "cylinder" | "cube" | "square" | "cone" | "line";
 * sizeFt (radio, lado, longitud), widthFt (línea, 5). origin: punto del lanzador (cono y línea); center: punto de la
 * plantilla. Puntos en pies. cell = centro de la casilla en pies. Pura.
 */
export function inArea(shape, { sizeFt = 20, widthFt = 5, origin = null, center }, cell) {
  const dx = cell.x - center.x, dy = cell.y - center.y;
  switch (shape) {
    case "sphere": case "radius": case "cylinder": case "emanation":
      return Math.hypot(dx, dy) <= sizeFt + 0.01;
    case "cube": case "square":
      return Math.abs(dx) <= sizeFt / 2 + 0.01 && Math.abs(dy) <= sizeFt / 2 + 0.01;
    case "cone": {
      if (!origin) return false;
      const ax = center.x - origin.x, ay = center.y - origin.y;
      const vx = cell.x - origin.x, vy = cell.y - origin.y;
      const d = Math.hypot(vx, vy);
      if (d < 0.01 || d > sizeFt + 0.01) return false;
      const la = Math.hypot(ax, ay) || 1;
      const cos = (ax * vx + ay * vy) / (la * d);
      return cos >= Math.cos(Math.atan(0.5)) - 0.01; // cono 2024: tan ancho = largo → semiángulo atan(1/2)
    }
    case "line": {
      if (!origin) return false;
      const ax = center.x - origin.x, ay = center.y - origin.y;
      const la = Math.hypot(ax, ay) || 1;
      const ux = ax / la, uy = ay / la;
      const vx = cell.x - origin.x, vy = cell.y - origin.y;
      const along = vx * ux + vy * uy;
      const across = Math.abs(-vx * uy + vy * ux);
      return along >= 0 && along <= sizeFt + 0.01 && across <= widthFt / 2 + 0.01;
    }
    default:
      return Math.hypot(dx, dy) <= sizeFt + 0.01;
  }
}

/**
 * Mejor sitio para un área. enemies/allies: [{ id, x, y }] (pies), caster { x, y }, rangeFt (alcance del conjuro; 0 =
 * desde uno mismo: cono, línea, emanación), shape, sizeFt, widthFt, int, selfHit (si el área incluye al lanzador),
 * canHit(point) opcional (cobertura total: muro). Candidatos: posiciones de los enemigos y puntos medios entre pares.
 * Peso de los aliados: táctico (Int ≥ 10) descarta cualquier sitio con aliados; astuto 0,5; instinto 0.
 * Devuelve { center, enemies: [ids], allies: [ids], score } o null si no alcanza a minEnemies.
 */
export function bestAreaPlacement({ enemies = [], allies = [], caster, rangeFt = 0, shape = "sphere", sizeFt = 20, widthFt = 5, int = 10, minEnemies = 2, canHit = null, avoidAllies = false } = {}) {
  if (!caster || !enemies.length) return null;
  const tier = tacticTier(int);
  const allyW = avoidAllies || tier === "tactico" ? Infinity : tier === "astuto" ? 0.5 : 0;
  const selfOrigin = ["cone", "line"].includes(shape) || !(Number(rangeFt) > 0);
  const pts = [];
  for (const e of enemies) pts.push({ x: e.x, y: e.y });
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) pts.push({ x: (enemies[i].x + enemies[j].x) / 2, y: (enemies[i].y + enemies[j].y) / 2 });
  // v1.1.13: un cono o una línea también se puede apuntar un poco al lado del objetivo para no pillar a un aliado.
  if (["cone", "line"].includes(shape) && allies.length) {
    for (const e of enemies) for (const deg of shape === "cone" ? [-24, -16, -8, 8, 16, 24] : [-6, -3, 3, 6]) {
      const r = (deg * Math.PI) / 180, dx = e.x - caster.x, dy = e.y - caster.y;
      pts.push({ x: caster.x + dx * Math.cos(r) - dy * Math.sin(r), y: caster.y + dx * Math.sin(r) + dy * Math.cos(r) });
    }
  }
  // v1.1.15: un área con alcance se puede centrar detrás del objetivo para no pillarse a sí mismo ni a un aliado pegado (Dragón
  // azul anciano con un PJ a 5 ft: nunca lanzaba Añicos).
  if (!selfOrigin && allies.length) {
    const off = (shape === "cube" ? 0.45 : 0.9) * sizeFt;
    for (const e of enemies) {
      const base = Math.atan2(e.y - caster.y, e.x - caster.x);
      for (const deg of [0, 45, -45, 90, -90]) { const r = base + (deg * Math.PI) / 180; pts.push({ x: e.x + off * Math.cos(r), y: e.y + off * Math.sin(r) }); }
    }
  }
  let best = null;
  for (const p of pts) {
    let center = p;
    if (selfOrigin && ["cone", "line"].includes(shape)) {
      // Cono y línea salen del lanzador hacia el punto.
      const d = Math.hypot(p.x - caster.x, p.y - caster.y);
      if (d < 0.01 || d > sizeFt + 0.01) continue;
    } else if (selfOrigin) {
      center = { x: caster.x, y: caster.y };
    } else if (Math.hypot(p.x - caster.x, p.y - caster.y) > rangeFt + 0.01) continue;
    const geo = { sizeFt, widthFt, origin: caster, center };
    // v1.1.13: el origen de un cono o una línea es el lanzador: el muro que protege es el que hay entre él y la víctima (se
    // miraba entre el objetivo y sí mismo, así que el aliento cruzaba paredes).
    const origin = ["cone", "line"].includes(shape) ? caster : center;
    const hitE = enemies.filter((e) => inArea(shape, geo, e) && (!canHit || canHit(origin, e)));
    const hitA = allies.filter((a) => inArea(shape, geo, a) && (!canHit || canHit(origin, a)));
    if (hitE.length < minEnemies) continue;
    if (hitA.length && allyW === Infinity) continue;
    const score = hitE.length - hitA.length * allyW;
    if (score <= 0) continue;
    if (!best || score > best.score || (score === best.score && hitA.length < best.allies.length)) {
      best = { center, enemies: hitE.map((e) => e.id), allies: hitA.map((a) => a.id), score };
    }
  }
  return best;
}

/** Daño de una salvación: entero, mitad (hacia abajo) o nada. Pura. */
export function saveDamage(total, success, onSave = "half") {
  const t = Math.max(0, Number(total) || 0);
  if (!success) return t;
  return onSave === "none" ? 0 : onSave === "full" ? t : Math.floor(t / 2);
}

/* ======================= v1.1.0 – Bloque B: reglas de combate (puras) ======================= */

/**
 * Bonificador a la CA de una reacción defensiva (Parada, Escudo…), por la característica: el efecto de la actividad
 * suma a `system.attributes.ac.bonus` o la descripción dice "+N to its AC" / "+N a su CA" / "adds N to its AC".
 * changes: [{ key, mode, value }]; text: descripción. Devuelve { bonus, meleeOnly } o null.
 */
export function acReactionBonus({ changes = [], text = "" } = {}) {
  let bonus = 0;
  for (const c of changes ?? []) {
    if (/^system\.attributes\.ac\.(bonus|value|flat)$/.test(String(c?.key ?? "")) && Number(c?.mode) === 2) bonus = Math.max(bonus, Number(String(c.value).replace(/[^\d-]/g, "")) || 0);
  }
  const t = String(text ?? "").replace(/<[^>]+>/g, " ").replace(/\[\[[^\]]*\]\]/g, " ");
  if (!bonus) {
    const m = t.match(/\+\s*(\d+)\s*(?:bonus\s+)?(?:to\s+(?:its|their|the)\s+AC|a\s+(?:su\s+|la\s+)?CA|(?:de\s+)?bonificador\s+a\s+(?:su\s+|la\s+)?CA)/i)
      ?? t.match(/(?:adds?|añade|suma)\s+(\d+)\s+(?:to\s+(?:its|their)\s+AC|a\s+su\s+CA)/i);
    if (m) bonus = Number(m[1]) || 0;
  }
  if (!(bonus > 0)) return null;
  return { bonus, meleeOnly: /\bmelee\b|cuerpo a cuerpo/i.test(t) };
}

/**
 * ¿Usa el hostil una reacción defensiva contra un impacto? hit (sin el bono), crit (un crítico no se puede parar), total,
 * ac, melee, options: [{ id, bonus, meleeOnly }] disponibles. Elige la de menor bono que convierte el impacto en fallo.
 * Devuelve { use: id, bonus } o null.
 */
export function defenseDecision({ hit = false, crit = false, total = 0, ac = 10, melee = true, options = [] } = {}) {
  if (!hit || crit) return null;
  const ok = options.filter((o) => (!o.meleeOnly || melee) && Number(total) < Number(ac) + Number(o.bonus)).sort((a, b) => a.bonus - b.bonus);
  return ok.length ? { use: ok[0].id, bonus: ok[0].bonus } : null;
}

/**
 * Ataque de oportunidad: índice de la última casilla del camino que sigue al alcance (la de salida es i + 1), o -1 si
 * el camino no sale del alcance. distFt(cell): distancia en pies del que se mueve al que puede atacar. reachFt (5 o 10).
 */
export function oaExitIndex(cells = [], distFt, reachFt = 5) {
  for (let i = 1; i < cells.length; i++) {
    if (distFt(cells[i - 1]) <= reachFt + 1e-6 && distFt(cells[i]) > reachFt + 1e-6) return i - 1;
  }
  return -1;
}

/** Casillas de una línea recta entre dos casillas (incluidas), paso a paso (para el movimiento de un PJ). */
export function straightCells(a, b) {
  const out = [{ c: a.c, r: a.r }];
  const n = Math.max(Math.abs(b.c - a.c), Math.abs(b.r - a.r));
  for (let i = 1; i <= n; i++) out.push({ c: Math.round(a.c + ((b.c - a.c) * i) / n), r: Math.round(a.r + ((b.r - a.r) * i) / n) });
  return out;
}

/** Coste de una acción legendaria (activation.value, 1 por defecto). */
export const legendaryCost = (activity) => Math.max(1, Number(activity?.activation?.value) || 1);

/**
 * Acción legendaria a usar tras el turno de otra criatura. options: [{ id, cost, value, ready }] (ready = tiene objetivo
 * sin moverse). left: acciones legendarias que le quedan. La de más valor que se pueda pagar. null si ninguna.
 */
export function pickLegendary(options = [], left = 0) {
  const ok = options.filter((o) => o.ready && o.cost <= left).sort((a, b) => (b.value - a.value) || (a.cost - b.cost));
  return ok[0] ?? null;
}

/** Resistencia legendaria: ¿la gasta en esta salvación fallida? No en trucos (nivel 0) ni sin usos. */
export function useLegendaryResistance({ failed = false, left = 0, spellLevel = null, effects = 0, dmgFrac = 0 } = {}) {
  if (!failed || !(Number(left) > 0)) return false;
  if (spellLevel === 0 && !effects) return false;
  return effects > 0 || Number(spellLevel) > 0 || Number(dmgFrac) >= 0.2;
}

/**
 * Validación de una acción de un PJ (punto 13): alcance, objetivo aliado para daño y número de objetivos.
 * Devuelve { ok, why }.
 */
export function validateUse({ kind = "attack", melee = false, reachFt = 5, rangeFt = null, longFt = null, distFt = null, targets = 1, maxTargets = null, friendlyTarget = false, heals = false } = {}) {
  if (maxTargets && targets > maxTargets) return { ok: false, why: `has marcado ${targets} objetivos y solo admite ${maxTargets}` };
  if (friendlyTarget && !heals && ["attack", "save", "damage"].includes(kind)) return { ok: false, why: "el objetivo marcado es un aliado" };
  if (distFt === null || distFt === undefined) return { ok: true, why: null };
  if (melee && kind === "attack" && distFt > reachFt + 0.01) return { ok: false, why: `el objetivo está a ${Math.round(distFt)} ft y tu alcance es de ${reachFt} ft` };
  const max = Number(longFt) || Number(rangeFt) || null;
  if (!melee && max && distFt > max + 0.01) return { ok: false, why: `llega a ${max} ft y el objetivo está a ${Math.round(distFt)} ft` };
  return { ok: true, why: null };
}

/* ======================= v1.1.0 – Bloque C: jefe (pura) ======================= */

/**
 * Jefe de una región de jefe. cands: [{ id, xp, legendary }], budget: XP de la región. Entre los que caben en el
 * presupuesto, primero los que tienen acciones legendarias y al menos la mitad del presupuesto; si no, el de más XP que
 * cabe; si no cabe ninguno, el de menos XP (siempre hay jefe si hay reserva). null sin candidatos.
 */
export function pickBoss(cands = [], budget = 0) {
  if (!cands.length) return null;
  const fit = cands.filter((c) => c.xp <= budget);
  const legend = fit.filter((c) => c.legendary && c.xp >= budget / 2).sort((a, b) => b.xp - a.xp);
  if (legend.length) return legend[0];
  if (fit.length) return [...fit].sort((a, b) => b.xp - a.xp)[0];
  return [...cands].sort((a, b) => a.xp - b.xp)[0];
}
