// Combate (v0.7.0): reglas puras, sin Foundry (se prueban en Node).
//
// - Economía de acciones de los PJ en combate (reglas 2024): una acción, una acción adicional y una reacción.
//   La acción de Atacar permite tantos ataques con arma como dé el rasgo Ataque adicional; Oleada de acción da otra
//   acción; Ligera / Mella (Nick) y Hender (Cleave) dan un ataque más.
// - Daño extra ligado a un ataque (Hex, Marca del cazador, Castigo… tirados aparte): se aplica solo si el ataque
//   impactó, y si fue crítico se duplican sus dados.
// - Maestrías de arma (2024): qué hacer con cada una al impactar o fallar.
// - Luces: activación por nivel de oscuridad, fuentes de oscuridad y luces en cono.
// - Fórmulas de daño directo.

/* ======================= Economía de acciones ======================= */

/** Rasgos que dan ataques adicionales con la acción de Atacar (identificador de dnd5e 2024 → ataques totales). */
export const EXTRA_ATTACK_FEATURES = { "extra-attack": 2, "two-extra-attacks": 3, "three-extra-attacks": 4 };
export const ACTION_SURGE = "action-surge";

/** Ataques por acción de Atacar a partir de los identificadores de los rasgos del actor. */
export function attacksPerAction(identifiers = []) {
  let n = 1;
  for (const id of identifiers) n = Math.max(n, EXTRA_ATTACK_FEATURES[String(id ?? "").toLowerCase()] ?? 1);
  return n;
}

/** Registro vacío de un turno. */
// v1.0.0: TODAS las claves del registro están aquí. El registro se guarda con setFlag, que fusiona con lo guardado: una
// clave que faltase aquí (en la 0.7.0, lightExtraUsed) se quedaba pegada del turno anterior y bloqueaba Mella.
export const freshEconomy = (turnKey) => ({ turnKey, actions: 0, attackAction: false, attacks: 0, bonus: 0, reaction: 0, extraActions: 0,
  extraAttacks: 0, lightAttack: false, lightExtraUsed: false, cleaveTurn: null, overrides: 0, moveFt: 0, dash: 0, stood: false,
  // v1.1.21: faltaban. Destrabarse, un teletransporte sin gastar o una Ráfaga a medias pasaban al turno siguiente.
  disengaged: false, grants: [], freeStepPending: false, freeStepAt: null, hidePaid: null, hideAt: null,
  teleportFt: 0, teleport: null, mistyCast: false, stepRiderUsed: false, speedBonusFt: 0, bonusDash: 0 });

/**
 * Registro efectivo para el uso que se va a hacer: si el guardado es de otro turno y ahora es el turno del PJ, empieza
 * de cero (la reacción también se recupera al empezar su turno).
 */
export function currentEconomy(saved, { turnKey, isTurn }) {
  if (!saved) return freshEconomy(isTurn ? turnKey : null);
  if (isTurn && saved.turnKey !== turnKey) return freshEconomy(turnKey);
  return { ...freshEconomy(saved.turnKey), ...saved };
}

/**
 * Clasifica un uso. use = { activation: "action"|"bonus"|"reaction"|..., isWeaponAttack, isLight, identifier }.
 * Devuelve el tipo de coste: "action" | "attack" | "bonus" | "reaction" | "free".
 */
export function useKind(use) {
  const a = String(use?.activation ?? "").toLowerCase();
  if (a === "reaction") return "reaction";
  if (a === "bonus") return "bonus";
  if (a === "action") return use?.isWeaponAttack ? "attack" : "action";
  return "free";
}

/**
 * ¿Puede hacer este uso? Pura.
 * eco: registro actual (currentEconomy). use: ver useKind. opts: { isTurn, attacksPerAction, nick }.
 * Devuelve { ok, kind, code?, why?, next } (next = registro tras el uso, si se hace).
 */
export function economyCheck(eco, use, { isTurn, attacksPerAction: apa = 1, nick = false } = {}) {
  const kind = useKind(use);
  const next = { ...eco };
  const actionsAvail = 1 + (eco.extraActions || 0);
  const deny = (code, why) => ({ ok: false, kind, code, why, next: null });
  if (kind === "free") {
    if (String(use?.identifier ?? "").toLowerCase() === ACTION_SURGE && isTurn) next.extraActions = (eco.extraActions || 0) + 1;
    return { ok: true, kind, next };
  }
  if (kind === "reaction") {
    if (eco.reaction >= 1) return deny("reaction-used", "ya has usado tu reacción desde el inicio de tu último turno");
    next.reaction = eco.reaction + 1;
    return { ok: true, kind, next };
  }
  if (!isTurn) return deny("not-turn", "no es tu turno (fuera de tu turno solo puedes usar reacciones)");
  if (kind === "bonus") {
    if (eco.bonus >= 1) return deny("bonus-used", "ya has usado tu acción adicional en este turno");
    next.bonus = eco.bonus + 1;
    return { ok: true, kind, next };
  }
  if (kind === "attack") {
    const allowed = apa + (eco.extraAttacks || 0);
    // Dentro de una acción de Atacar ya empezada: ataques hasta el máximo.
    if (eco.attackAction && eco.attacks < allowed) {
      next.attacks = eco.attacks + 1;
      if (use?.isLight) next.lightAttack = true;
      return { ok: true, kind, next };
    }
    // Ataque extra de un arma Ligera tras atacar con otra Ligera: acción adicional (o gratis con Mella, Nick).
    if (eco.attackAction && use?.isLight && eco.lightAttack && !eco.lightExtraUsed) {
      if (nick) { next.lightExtraUsed = true; next.attacks = eco.attacks + 1; return { ok: true, kind, next, note: "Mella (Nick): ataque de arma ligera dentro de la acción de Atacar" }; }
      if (eco.bonus < 1) { next.lightExtraUsed = true; next.bonus = eco.bonus + 1; next.attacks = eco.attacks + 1; return { ok: true, kind, next, note: "ataque con arma ligera: gasta tu acción adicional" }; }
    }
    // Nueva acción de Atacar (si queda una acción: la normal u Oleada de acción).
    if (eco.actions < actionsAvail) {
      next.actions = eco.actions + 1;
      next.attackAction = true;
      // Cada acción de Atacar (la normal y la de Oleada de acción) cuenta sus ataques desde 1.
      next.attacks = 1;
      if (use?.isLight) next.lightAttack = true;
      return { ok: true, kind, next };
    }
    const total = allowed + (eco.lightExtraUsed ? 1 : 0);
    return deny(eco.attackAction ? "attacks-used" : "action-used",
      eco.attackAction ? `ya has hecho tus ${total} ataque(s) de este turno (${allowed} de la acción de Atacar${eco.lightExtraUsed ? " + 1 de arma ligera" : ""})` : "ya has usado tu acción en este turno");
  }
  // kind === "action"
  if (eco.actions >= actionsAvail) return deny("action-used", "ya has usado tu acción en este turno");
  next.actions = eco.actions + 1;
  // Una acción que no es Atacar cierra la acción de Atacar en curso (si la había): los ataques que quedaran se pierden.
  next.attackAction = false;
  return { ok: true, kind, next };
}

/** Texto corto del registro (para el jugador). */
export function economyText(eco, { attacksPerAction: apa = 1 } = {}) {
  const acts = 1 + (eco.extraActions || 0);
  const parts = [`acción ${Math.min(eco.actions, acts)}/${acts}`];
  if (eco.attackAction) {
    const extra = eco.lightExtraUsed ? 1 : 0;
    parts.push(`ataques ${eco.attacks}/${apa + (eco.extraAttacks || 0) + extra}${extra ? " (con el de arma ligera)" : ""}`);
  }
  parts.push(`adicional ${eco.bonus}/1`, `reacción ${eco.reaction}/1`);
  return parts.join(" · ");
}

/* ======================= Daño extra ligado a un ataque ======================= */

/** Ventana (ms) en la que un daño sin ataque se considera parte del último ataque del PJ contra ese objetivo. */
export const BONUS_WINDOW_MS = 60000;

/**
 * Decide qué hacer con un daño que no tiene su propia tirada de ataque.
 * last = { hit, crit, at, id } del último ataque del PJ a ese objetivo (o null); activityType = tipo de la actividad
 * del daño ("damage", "utility", "attack", "save", ...). Devuelve { action: "apply"|"ignore"|"direct", crit, why }.
 */
export function bonusDamageDecision(last, { now = Date.now(), activityType = null, used = false, windowMs = BONUS_WINDOW_MS } = {}) {
  if (last && now - last.at <= windowMs) {
    if (used) return { action: "ignore", why: "ese daño extra ya se aplicó a ese ataque" };
    if (!last.hit) return { action: "ignore", why: "el ataque al que acompaña falló" };
    return { action: "apply", crit: !!last.crit, why: `daño extra del ataque ${last.crit ? "crítico " : ""}que impactó` };
  }
  if (activityType === "damage") return { action: "direct", crit: false, why: "daño directo (actividad de daño sin ataque reciente)" };
  return { action: "ignore", why: "sin tirada de ataque previa" };
}

/** Fórmula de los dados extra de un crítico (los mismos dados otra vez, sin modificadores). dice = [{ number, faces }]. */
export function critExtraFormula(dice = []) {
  const parts = dice.filter((d) => Number(d?.number) > 0 && Number(d?.faces) > 0).map((d) => `${Number(d.number)}d${Number(d.faces)}`);
  return parts.length ? parts.join(" + ") : null;
}

/* ======================= Daño directo ======================= */

/** Fórmula válida para el daño directo: hasta 4 términos de dados (máx. 20d12) y modificadores enteros. */
export function validDirectFormula(f) {
  const s = String(f ?? "").replace(/\s+/g, "").toLowerCase();
  if (!s || s.length > 40) return null;
  if (!/^[+-]?(\d{1,2}d\d{1,3}|\d{1,3})([+-](\d{1,2}d\d{1,3}|\d{1,3}))*$/.test(s)) return null;
  const terms = s.match(/[+-]?[^+-]+/g) ?? [];
  if (terms.length > 6) return null;
  let dice = 0;
  for (const t of terms) {
    const m = t.match(/(\d{1,2})d(\d{1,3})/);
    if (!m) continue;
    const n = Number(m[1]), f2 = Number(m[2]);
    if (n < 1 || n > 20 || ![4, 6, 8, 10, 12, 20, 100].includes(f2)) return null;
    dice += 1;
  }
  if (dice > 4) return null;
  return s.replace(/^\+/, "");
}

/* ======================= Maestrías de arma (2024) ======================= */

export const MASTERIES = ["cleave", "graze", "nick", "push", "sap", "slow", "topple", "vex"];
export const MASTERY_ES = { cleave: "Hender", graze: "Rozar", nick: "Mella", push: "Empujar", sap: "Debilitar", slow: "Ralentizar", topple: "Derribar", vex: "Hostigar" };

/**
 * Qué hace una maestría en este ataque. info = { mastery, hit, melee, targetSize (tiny..grg), abilityMod }.
 * Devuelve { do: "topple"|"sap"|"vex"|"slow"|"push"|"graze"|"cleave"|"nick"|null, why }.
 */
export function masteryAction({ mastery, hit, melee = true, targetSize = "med", abilityMod = 0 }) {
  const m = String(mastery ?? "").toLowerCase();
  if (!MASTERIES.includes(m)) return { do: null, why: "sin maestría" };
  if (m === "graze") return hit ? { do: null, why: "Rozar solo al fallar" } : abilityMod > 0 ? { do: "graze", why: `Rozar: ${abilityMod} de daño al fallar` } : { do: null, why: "Rozar: modificador 0" };
  if (!hit) return { do: null, why: `${MASTERY_ES[m]} solo al impactar` };
  if (m === "push") {
    const big = ["huge", "grg"].includes(String(targetSize));
    return big ? { do: null, why: "Empujar: el objetivo es más grande que Grande" } : { do: "push", why: "Empujar 10 ft" };
  }
  if (m === "cleave" && !melee) return { do: null, why: "Hender solo cuerpo a cuerpo" };
  return { do: m, why: MASTERY_ES[m] };
}

/** CD de Derribar: 8 + modificador de la característica del ataque + bonificador de competencia. */
export const toppleDc = (abilityMod, prof) => 8 + (Number(abilityMod) || 0) + (Number(prof) || 0);

/**
 * Casillas de un empujón de 10 ft (2 casillas) alejándose del atacante: dirección de las 8 posibles más cercana a la
 * recta atacante → objetivo. from/to = centros en píxeles. Devuelve [{dc, dr}, {dc, dr}] (pasos acumulados).
 */
export function pushSteps(from, to, cells = 2) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!dx && !dy) return [];
  const ang = Math.atan2(dy, dx);
  const oct = Math.round(ang / (Math.PI / 4));
  const DIRS = { 0: [1, 0], 1: [1, 1], 2: [0, 1], 3: [-1, 1], 4: [-1, 0], [-4]: [-1, 0], [-3]: [-1, -1], [-2]: [0, -1], [-1]: [1, -1] };
  const [sc, sr] = DIRS[oct] ?? [Math.sign(dx), Math.sign(dy)];
  return Array.from({ length: cells }, (_, i) => ({ dc: sc * (i + 1), dr: sr * (i + 1) }));
}

/* ======================= Luces ======================= */

/** ¿Está encendida una luz con este nivel de oscuridad de la escena? (config.darkness = { min, max }) */
export function lightActive(cfg, darkness = 0) {
  const d = Number(darkness) || 0;
  const min = Number(cfg?.darkness?.min ?? 0), max = Number(cfg?.darkness?.max ?? 1);
  return d >= min - 1e-9 && d <= max + 1e-9;
}

/** ¿Está el punto dentro del cono de una luz? angle (grados, 360 = círculo), rotation (grados, 0 = abajo en Foundry). */
export function inLightCone(src, point, angle = 360, rotation = 0) {
  const a = Number(angle);
  if (!Number.isFinite(a) || a >= 360 || a <= 0) return true;
  const dx = point.x - src.x, dy = point.y - src.y;
  if (!dx && !dy) return true;
  // Foundry: rotación 0 apunta hacia abajo (+y). Ángulo del punto medido igual.
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI - 90 + 360) % 360;
  const rot = ((Number(rotation) || 0) % 360 + 360) % 360;
  let diff = Math.abs(deg - rot);
  if (diff > 180) diff = 360 - diff;
  return diff <= a / 2 + 1e-6;
}

/* ======================= Puertas (IA) ======================= */

/**
 * ¿Abre puertas esta criatura? mode: "all" | "smart" | "none". smart: Inteligencia ≥ 5 y no es bestia, cieno ni
 * planta (las bestias, los cienos y las plantas no manipulan picaportes).
 */
export function opensDoors({ int = 10, type = "humanoid" } = {}, mode = "smart") {
  if (mode === "none") return false;
  if (mode === "all") return true;
  return Number(int) >= 5 && !["beast", "ooze", "plant"].includes(String(type ?? "").toLowerCase());
}

/* ======================= Ajustes de Midi-QOL ======================= */

/**
 * Valores recomendados de Midi-QOL para este módulo. key: candidatos (rutas dentro de MidiQOL.configSettings()).
 * ok(v): ¿el valor encaja? Devuelve filas para el informe. Si no se encuentra la clave, estado "desconocido".
 */
export const MIDI_RECOMMENDED = [
  { label: "Comprobar si el ataque impacta (Auto check hits)", keys: ["autoCheckHit"], want: "Check (all see result)", ok: (v) => !!v && v !== "none", need: "Necesario para que Midi pida las reacciones (Escudo, Silvery Barbs) al ser atacado." },
  { label: "Tirar el daño (Auto roll damage)", keys: ["autoRollDamage"], want: "Attack Hits", ok: (v) => v === "onHit" || v === "always", need: "El daño se tira solo si impacta." },
  { label: "Aplicar el daño (Auto apply damage)", keys: ["autoApplyDamage"], want: "Yes / Yes + damage card", ok: (v) => !!v && v !== "none" && v !== "no", need: "Si no, el módulo aplica el daño de los hostiles por su cuenta (plan B)." },
  { label: "Comprobar salvaciones (Auto check saves)", keys: ["autoCheckSaves"], want: "Save - all see result", ok: (v) => !!v && v !== "none", need: "Conjuros de salvación de los PJ y efectos (Expulsar muertos vivientes)." },
  { label: "Aplicar efectos (Auto apply item effects)", keys: ["autoItemEffects"], want: "Apply effects", ok: (v) => !!v && v !== "off" && v !== "none", need: "Efectos de los ataques (Sombra, Espectro) y de los conjuros." },
  { label: "Reacciones de los jugadores (Check PLAYER reactions)", keys: ["doReactions"], want: "On", ok: (v) => !!v && v !== "none" && v !== "off", need: "Escudo, Silvery Barbs y demás reacciones al ser atacado." },
  { label: "Reacciones de los NPC/GM (Check NPC/GM reactions)", keys: ["gmDoReactions"], want: "Off", ok: (v) => !v || v === "none" || v === "off", need: "GM-Servidor está desatendido: un aviso de reacción para el GM bloquearía el turno hasta el plazo." },
  { label: "Plazo de las reacciones (Reaction check timeout)", keys: ["reactionTimeout"], want: "20–30 s", ok: (v) => Number(v) >= 5 && Number(v) <= 60, need: "El vigilante de la IA se alarga lo que dure este plazo." },
  { label: "Objetivos que no ves (Targets you can see)", keys: ["optionalRules.targetsYouCanSee", "targetsYouCanSee", "optionalRules.checkVision"], want: "Do not check", ok: (v) => !v || v === "none" || v === false, need: "Decisión 21: un PJ que no se ve está localizado y se le ataca con desventaja; Midi no debe rechazar el ataque." },
  { label: "Atacantes no vistos/invisibles (Unseen/Invisible attackers)", keys: ["optionalRules.invisAdvantage"], want: "Do not apply", ok: (v) => !v || v === "none", need: "El módulo ya aplica la regla 2024 con los sentidos del actor; los tokens NPC no suelen tener visión configurada y Midi daría ventaja siempre." },
  { label: "Atacantes escondidos (Hidden attackers)", keys: ["optionalRules.hiddenAdvantage"], want: "Do not apply", ok: (v) => !v || v === "none", need: "El Escondido lo gestiona el módulo (Sigilo, Percepción pasiva)." },
  { label: "Imponer reacciones (Enforce Reactions)", keys: ["enforceReactions"], want: "Off", ok: (v) => !v || v === "none", need: "La economía de acciones la lleva el módulo; con las dos se pregunta dos veces." },
  { label: "Imponer acciones adicionales (Enforce Bonus Actions)", keys: ["enforceBonusActions"], want: "Off", ok: (v) => !v || v === "none", need: "La economía de acciones la lleva el módulo." }
];

const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Filas del informe: { ajuste, recomendado, actual, estado: "ok"|"revisar"|"desconocido", motivo }. */
export function midiSettingsRows(cfg) {
  return MIDI_RECOMMENDED.map((r) => {
    let found = false, v;
    for (const k of r.keys) { const x = getPath(cfg ?? {}, k); if (x !== undefined) { found = true; v = x; break; } }
    const estado = !found ? "desconocido" : r.ok(v) ? "ok" : "revisar";
    return { ajuste: r.label, recomendado: r.want, actual: found ? (typeof v === "object" ? JSON.stringify(v) : String(v)) : "—", estado, motivo: r.need };
  });
}

/* ======================= Modo de ataque automático (v1.0.0) ======================= */

const MELEE_MODES = ["oneHanded", "twoHanded", "offhand"];
const THROWN_MODES = ["thrown", "thrown-offhand"];

/**
 * Modo de ataque de un arma de PJ sin la ventana de tirada. Pura.
 * modes: modos que ofrece la actividad (dnd5e: oneHanded, twoHanded, offhand, thrown, thrown-offhand, ranged…).
 * current: el que traería la tirada (el último usado). distFt: distancia al objetivo (null si no hay objetivo).
 * reachFt: alcance cuerpo a cuerpo. rangeFt/longFt: alcance normal/largo al lanzar. lightExtra: es el ataque extra de
 * arma Ligera (2024: sin modificador de característica al daño → modo "offhand" de dnd5e).
 * Devuelve { mode, thrown, long, block?, why }.
 */
export function attackModeDecision({ modes = [], current = null, distFt = null, reachFt = 5, rangeFt = null, longFt = null, lightExtra = false } = {}) {
  const has = (m) => modes.includes(m);
  const melee = modes.filter((m) => MELEE_MODES.includes(m));
  const thrownModes = modes.filter((m) => THROWN_MODES.includes(m));
  // Armas sin modos cuerpo a cuerpo/arrojadizo (arcos, ballestas): lo que traiga la tirada.
  if (!melee.length && !thrownModes.length) return { mode: current, thrown: false, long: false, why: "sin modos que elegir" };
  const far = distFt !== null && distFt > reachFt + 0.01;
  if (far && thrownModes.length) {
    const normal = Number(rangeFt) || 20, long = Number(longFt) || normal;
    if (distFt > long + 0.01) return { mode: null, thrown: true, long: true, block: true, why: `el objetivo está a ${Math.round(distFt)} ft y el arma se lanza hasta ${long} ft` };
    const mode = lightExtra && has("thrown-offhand") ? "thrown-offhand" : has("thrown") ? "thrown" : thrownModes[0];
    return { mode, thrown: true, long: distFt > normal + 0.01, why: distFt > normal + 0.01 ? `lanzada a larga distancia (${Math.round(distFt)} ft > ${normal} ft)` : "lanzada" };
  }
  if (far && !thrownModes.length) {
    // Cuerpo a cuerpo fuera de alcance: se deja (Midi o el GM lo resolverán); el modo, el habitual.
  }
  if (lightExtra && has("offhand")) return { mode: "offhand", thrown: false, long: false, why: "ataque extra de arma ligera" };
  const mode = melee.includes(current) && current !== "offhand" ? current : has("oneHanded") ? "oneHanded" : melee[0] ?? current;
  return { mode, thrown: false, long: false, why: far ? "fuera de alcance cuerpo a cuerpo" : "cuerpo a cuerpo" };
}

/**
 * v1.0.2: modo de ataque de un NPC de la IA. Como attackModeDecision, pero cuerpo a cuerpo con un arma versátil usa las
 * dos manos si no lleva escudo (con escudo, Midi aborta el ataque a dos manos). Arcos y ballestas: "ranged" si existe.
 * Fuera del alcance de lanzamiento: el modo lanzado igualmente (la IA ya eligió el arma; desventaja a larga distancia).
 */
export function npcAttackModeDecision({ modes = [], distFt = null, reachFt = 5, rangeFt = null, longFt = null, shield = false } = {}) {
  if (!modes.length) return null;
  const d = attackModeDecision({ modes, distFt, reachFt, rangeFt, longFt });
  if (d.block) return { mode: modes.includes("thrown") ? "thrown" : modes.find((m) => THROWN_MODES.includes(m)) ?? null, thrown: true, long: true, why: d.why };
  if (!d.mode) return { ...d, mode: modes.includes("ranged") ? "ranged" : modes[0] };
  if (!d.thrown && d.mode === "oneHanded" && modes.includes("twoHanded") && !shield) return { ...d, mode: "twoHanded", why: "cuerpo a cuerpo a dos manos" };
  return d;
}

/** Distancia en pies entre dos fichas (borde a borde, en casillas; 5-5-5 en diagonal). Pura. */
export function tokenGapFt(a, b, gridSize, gridDistance) {
  const ax2 = a.x + a.w, ay2 = a.y + a.h, bx2 = b.x + b.w, by2 = b.y + b.h;
  const gx = Math.max(0, Math.max(b.x - ax2, a.x - bx2)), gy = Math.max(0, Math.max(b.y - ay2, a.y - by2));
  const cells = Math.round(Math.max(gx, gy) / gridSize);
  return (cells + 1) * gridDistance;
}

/* ======================= Desempate de iniciativa (v1.0.0) ======================= */

/** Plan de desempate entre criaturas del mismo actor base y disposición (ver main.mjs, untieSameActor). Pura. */
export function untiePlan(combatants, rnd = Math.random) {
  const groups = new Map();
  for (const c of combatants) {
    if (c.initiative === null || c.initiative === undefined || c.hasPlayerOwner) continue;
    const k = `${c.actorId}|${c.disposition}|${c.initiative}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const taken = new Set(combatants.filter((c) => c.initiative !== null && c.initiative !== undefined).map((c) => `${c.actorId}|${c.disposition}|${c.initiative}`));
  const out = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const order = g.map((c) => ({ c, r: rnd() })).sort((a, b) => (b.c.dex ?? 0) - (a.c.dex ?? 0) || a.r - b.r).map((x) => x.c);
    let step = 0;
    for (const c of order.slice(1)) {
      let v;
      do { step++; v = Math.round((Number(c.initiative) - step * 0.01) * 100) / 100; } while (taken.has(`${c.actorId}|${c.disposition}|${v}`));
      taken.add(`${c.actorId}|${c.disposition}|${v}`);
      out.push({ _id: c.id, initiative: v, from: c.initiative, name: c.name });
    }
  }
  return out;
}


/* ======================= v1.0.1 ======================= */

/**
 * Velocidad de movimiento de la IA: la mayor entre andar y volar (si empatan, andar).
 * Antes solo se leía `walk`, y el Manto oscuro o la Avispa gigante (andar 10 ft, volar 30–50 ft) avanzaban 10 ft.
 * Agarrado o apresado = 0. `action` es la acción de movimiento de Foundry v14 que corresponde ("walk", "fly"…). Pura.
 */
export function bestSpeed(movement = {}, statuses = new Set()) {
  const has = (s) => (statuses?.has ? statuses.has(s) : Array.isArray(statuses) && statuses.includes(s));
  if (has("grappled") || has("restrained")) return { ft: 0, action: "walk", hover: false };
  const n = (k) => { const v = Number(movement?.[k]); return Number.isFinite(v) && v > 0 ? v : 0; };
  const walkRaw = Number(movement?.walk);
  const walk = Number.isFinite(walkRaw) ? Math.max(0, walkRaw) : (n("fly") || n("climb") || n("swim") ? 0 : 30);
  // v1.1.17 (#20): nadar y trepar no sirven en suelo firme (los sahuagin corrían 40 ft en vez de 30). Solo volar.
  let best = { ft: walk, action: "walk" };
  if (n("fly") > best.ft) best = { ft: n("fly"), action: "fly" };
  return { ...best, hover: !!movement?.hover };
}

/** Letra del n-ésimo ejemplar (1 → A … 26 → Z, 27 → AA…). Pura. */
export function letterOf(n) {
  let k = Math.max(1, Math.floor(Number(n) || 1)), s = "";
  while (k > 0) { k -= 1; s = String.fromCharCode(65 + (k % 26)) + s; k = Math.floor(k / 26); }
  return s;
}

/**
 * Empates de iniciativa entre un PJ y un hostil (v1.0.1): actúa primero el PJ; el hostil baja 0,005 (no choca con las
 * centésimas del desempate entre criaturas del mismo actor). Recibe la lista ya desempatada. Pura.
 */
export function pcTiePlan(combatants) {
  const valid = (c) => c.initiative !== null && c.initiative !== undefined && Number.isFinite(Number(c.initiative));
  const pcVals = new Set(combatants.filter((c) => valid(c) && c.hasPlayerOwner).map((c) => Number(c.initiative)));
  const taken = new Set(combatants.filter(valid).map((c) => Number(c.initiative)));
  const out = [];
  for (const c of combatants) {
    if (!valid(c) || c.hasPlayerOwner || !pcVals.has(Number(c.initiative))) continue;
    let v = Number(c.initiative), i = 0;
    do { i += 1; v = Math.round((Number(c.initiative) - i * 0.005) * 1000) / 1000; } while (taken.has(v) && i < 50);
    taken.add(v);
    out.push({ _id: c.id, initiative: v, from: c.initiative, name: c.name });
  }
  return out;
}

/**
 * Cuerpo de una petición `openai_compat` (v1.0.1). Con `noThink` (por defecto) se añade `reasoning_effort: "none"`: en
 * Ollama desactiva el razonamiento de Qwen3/3.5 (24 s y 2.051 tokens → 0,8 s y 13 tokens en la prueba del 28/11). Pura.
 */
export function openAiBody(b, system, user, { noThink = b?.noThink !== false, jsonFormat = false } = {}) {
  const body = { model: b.model, messages: [{ role: "system", content: system }, { role: "user", content: user }] };
  if (noThink) body.reasoning_effort = "none";
  // v1.1.0 (punto 26): salida JSON forzada (Ollama y la mayoría de servidores compatibles con OpenAI).
  if (jsonFormat) body.response_format = { type: "json_object" };
  return body;
}

/** v1.1.0: ¿el error HTTP rechaza response_format? Pura. */
export const rejectsJsonFormat = (status, text) => [400, 422].includes(Number(status)) && /response_format|json_object|json mode/i.test(String(text ?? ""));

/**
 * v1.1.0 (punto 26, log del 30/11: "Expected ',' or ']' after array element" en 3 de 19 planes): lee el JSON de la
 * respuesta del LLM y lo repara si hace falta: bloques ```json, comas que faltan entre objetos, comas finales y respuestas
 * cortadas (se cierran los corchetes y llaves abiertos tras el último elemento completo). Devuelve el objeto; si se
 * reparó, con la propiedad no enumerable __repaired (lista de arreglos). Lanza si no hay JSON. Pura.
 */
export function repairJson(text) {
  let s = String(text ?? "").replace(/```(?:json)?/gi, "");
  const i = s.indexOf("{");
  if (i < 0) throw new Error("la respuesta no contiene JSON");
  s = s.slice(i);
  const tryParse = (x) => { try { return { ok: true, v: JSON.parse(x) }; } catch (err) { return { ok: false, err }; } };
  const mark = (v, fixes) => { if (fixes.length && v && typeof v === "object") Object.defineProperty(v, "__repaired", { value: fixes, enumerable: false }); return v; };
  const j = s.lastIndexOf("}");
  let first = j > 0 ? tryParse(s.slice(0, j + 1)) : { ok: false };
  if (first.ok) return first.v;
  const fixes = [];
  let t = j > 0 ? s.slice(0, j + 1) : s;
  const commas = t.replace(/}\s*{/g, "},{").replace(/]\s*\[/g, "],[").replace(/"\s*\n\s*"/g, "\",\n\"").replace(/(\d|true|false|null|")\s*\n\s*"/g, "$1,\n\"");
  if (commas !== t) { fixes.push("comas que faltaban"); t = commas; }
  const trailing = t.replace(/,\s*([}\]])/g, "$1");
  if (trailing !== t) { fixes.push("comas finales"); t = trailing; }
  let r = tryParse(t);
  if (r.ok) return mark(r.v, fixes);
  // Cortado: se recorta tras el último objeto completo y se cierran los abiertos.
  const src = s;
  const stack = [];
  let inStr = false, esc = false, lastGood = -1, lastStack = [];
  for (let k = 0; k < src.length; k++) {
    const ch = src[k];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === "\"") inStr = false; continue; }
    if (ch === "\"") inStr = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") { stack.pop(); lastGood = k; lastStack = [...stack]; }
  }
  if (lastGood > 0) {
    let cut = src.slice(0, lastGood + 1).replace(/,\s*$/, "");
    for (const open of [...lastStack].reverse()) cut += open === "{" ? "}" : "]";
    cut = cut.replace(/,\s*([}\]])/g, "$1");
    r = tryParse(cut);
    if (r.ok) return mark(r.v, [...fixes, "respuesta cortada: cerrada tras el último elemento completo"]);
  }
  throw first.err ?? new Error("JSON no válido");
}

/** ¿El error HTTP del proveedor rechaza el parámetro de razonamiento? (para reintentar sin él). Pura. */
export const rejectsReasoningParam = (status, text) => Number(status) === 400 && /reasoning/i.test(String(text ?? ""));

/**
 * Avisos de la configuración de un backend LLM (v1.0.1). `pageHttps`: la página de Foundry va por https. Pura.
 */
export function llmConfigWarnings(b, { pageHttps = false } = {}) {
  const out = [];
  const url = String(b?.url ?? "").trim(), model = String(b?.model ?? "").trim();
  if (/^https?:\/\//i.test(model)) out.push("el campo Modelo contiene una URL: ahí va el nombre del modelo (p. ej. qwen2.5:7b) y la URL en su campo");
  if (pageHttps && /^http:\/\//i.test(url)) out.push("Foundry va por https y esta URL es http://: el navegador la bloquea (contenido mixto). Usa https");
  if (url && !/^https?:\/\//i.test(url)) out.push("la URL debe empezar por http:// o https://");
  return out;
}

/** Explicación de un fallo de la prueba de un backend (v1.0.1): "Failed to fetch" no dice nada por sí solo. Pura. */
export function llmErrorHint(message, { url = "", pageHttps = false } = {}) {
  const m = String(message ?? "");
  if (/failed to fetch|networkerror|load failed/i.test(m)) {
    if (pageHttps && /^http:\/\//i.test(url)) return "contenido mixto: Foundry va por https y el backend por http; el navegador lo bloquea";
    return "el navegador bloqueó o no pudo hacer la petición: CORS (en Ollama, OLLAMA_ORIGINS), servidor apagado o inaccesible desde este navegador, o IP privada desde una página pública. El motivo exacto está en la consola (F12)";
  }
  if (/tiempo agotado/i.test(m)) return "el servidor no respondió a tiempo: modelo cargándose en frío, modelo que razona (activa \"Sin razonamiento\") o GPU sin memoria suficiente";
  if (/HTTP 403/.test(m)) return "403: el servidor rechaza el origen (en Ollama, OLLAMA_ORIGINS) o el proxy no deja pasar la petición";
  if (/HTTP 404/.test(m) && /model/i.test(m)) return "404: el modelo no existe en ese servidor (revisa el nombre del campo Modelo)";
  if (/HTTP 401/.test(m)) return "401: falta la API key o no es válida";
  return null;
}

/** ¿Es una ventana de "repartir experiencia" de otro módulo o del sistema? (por título o nombre de clase). Pura. */
export function looksLikeXpAward({ title = "", className = "", id = "" } = {}) {
  const s = `${title} ${className} ${id}`;
  // v1.1.0 (punto 20): también la ventana de recompensas de Looter ("Looter Rewards", looter-encounter-rewards).
  return /\baward\b|award\s*xp|experiencia|experience|\bxp\b|\bpx\b|looter[-\s]*(encounter[-\s]*)?rewards|LooterEncounterApp/i.test(s);
}

/* ======================= v1.0.2: velocidad, correr y teletransporte ======================= */

/**
 * Por qué la velocidad es menor que la de la ficha. sb = { base, now, encumbered, heavilyEncumbered, exceeding, armor,
 * armorStr, str, ignoreArmor, statuses }. Devuelve un texto ("Velocidad 20 ft: 30 − 10 por sobrecarga.") o null si no
 * hay reducción. Reglas de dnd5e: armadura sin la Fuerza mínima −10; sobrecargado −10; muy sobrecargado −20; por encima de
 * la capacidad de carga, como mucho 5 ft.
 */
export function speedExplain(sb = {}) {
  const now = Number(sb.now) || 0, base = Number(sb.base) || null;
  const parts = [];
  if (sb.armor && sb.armorStr > 0 && sb.str !== null && sb.str < sb.armorStr && !sb.ignoreArmor) parts.push(`−10 por ${sb.armor} (Fuerza ${sb.str}, pide ${sb.armorStr})`);
  if (sb.exceeding) parts.push("máximo 5 ft por llevar más peso que tu capacidad de carga");
  else if (sb.heavilyEncumbered) parts.push("−20 por ir muy sobrecargado");
  else if (sb.encumbered) parts.push("−10 por ir sobrecargado");
  const st = (sb.statuses ?? []).filter((x) => ["grappled", "restrained", "slowed", "exhaustion", "paralyzed", "petrified", "stunned", "unconscious"].includes(x));
  if (st.length) parts.push(`estados: ${st.join(", ")}`);
  // v1.1.0 (log del 30/11: Pulga con 0 ft y solo Envenenado): efectos activos que cambian la velocidad.
  for (const e of sb.effects ?? []) parts.push(`efecto «${e.name}»${e.text ? ` (${e.text})` : ""}`);
  // v1.1.4 (#10): agotamiento (2024: −5 ft por nivel) y la parte que no explica ninguna causa conocida.
  const exh = Number(sb.exhaustion) || 0;
  if (exh > 0) parts.push(`Agotamiento ${exh}: −${5 * exh} ft`);
  if (base && now < base) {
    const known = (sb.armor && sb.armorStr > 0 && sb.str !== null && sb.str < sb.armorStr && !sb.ignoreArmor ? 10 : 0) + (sb.exceeding ? base : sb.heavilyEncumbered ? 20 : sb.encumbered ? 10 : 0)
      + 5 * exh + (st.length || (sb.effects ?? []).length ? base : 0);
    const left = base - now - known;
    return `Tu velocidad es ${now} ft (ficha: ${base} ft${parts.length ? `; ${parts.join("; ")}` : ""}).${left > 0 ? ` −${left} ft sin causa conocida: revisa la ficha.` : ""}`;
  }
  if (parts.length) return `Tu velocidad es ${now} ft (${parts.join("; ")}).`;
  return null;
}

/** Ayuda del mensaje de movimiento bloqueado. */
export function moveHelpText({ dashed = false, teleportLabel = null } = {}) {
  const tp = teleportLabel ? `elige «${teleportLabel}» en las acciones de movimiento del token` : "usa la acción de movimiento de teletransporte del token";
  return `${dashed ? "" : "Para correr: macro «Mazmorra: correr» (gasta la acción). "}Paso brumoso y otros teletransportes: lanza el conjuro y mueve el token (o ${tp}); no gasta movimiento.`;
}

/** ¿Es un uso de Correr (Dash)? */
export function isDashUse({ name = "", itemName = "", identifier = "" } = {}) {
  return /\b(dash|correr|carrera|esprint(?:ar)?|sprint)\b/i.test(`${name ?? ""} ${itemName ?? ""} ${identifier ?? ""}`);
}

const TELEPORT_RE = /\b(paso brumoso|misty step|puerta dimensional|dimension door|zancada nebulosa|paso feérico|fey step|paso de sombra|shadow step|teleport(?:e|ación|ar|arse)?|teletransporte?)\b/i;

/**
 * Alcance (ft) de un teletransporte para no contarlo como movimiento, o 0. Actividades de tipo "teleport" de dnd5e o
 * nombres conocidos (Paso brumoso 30 ft). Sin alcance numérico: 30 ft.
 */
export function teleportRangeFt({ type = null, name = "", itemName = "", identifier = "", rangeFt = null, units = null } = {}) {
  const byType = type === "teleport";
  const byName = TELEPORT_RE.test(`${name ?? ""} ${itemName ?? ""} ${String(identifier ?? "").replace(/-/g, " ")}`);
  if (!byType && !byName) return 0;
  let ft = Number(rangeFt) || 0;
  if (ft > 0 && units === "m") ft = Math.round(ft / 0.3);
  if (ft > 0 && units === "mi") ft = ft * 5280;
  if (!(ft > 0) || units === "self" || units === "touch") ft = 30;
  return Math.min(ft, 500);
}
