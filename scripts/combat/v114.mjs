// v1.1.4 – resolución en Foundry de los puntos del backlog 1.1.4 que tienen estado o hooks (claude/backlog-1.1.4.md).
// Las reglas puras están en ../rules/v114.mjs (probadas en Node: tests/v114.test.mjs). Aquí: hooks, peticiones y escrituras.
//
//   1  zonas de conjuro de los PJ (Telaraña y familia): salvación al empezar el turno o al entrar, Apresado, liberarse
//   3  curaciones de los PJ: la poción cura a quien la bebe; curar a un hostil pregunta; red de seguridad en el ejecutor
//   4  atacar a un hostil fuera de combate empieza el combate (op "start-by-attack"); atacar a un muerto se cancela
//   5  atacar termina el Escondido en el ejecutor (con Midi y sin Midi) y el atacado recuerda desde dónde le atacaron
//   6  daños sueltos que acompañan a un impacto (Ataque furtivo, Marca del cazador, Hex…): solo tras un impacto del turno
//   7  Tácticas de manada (ventaja de la IA)          8  estados "hasta el final de su siguiente turno" los caduca el módulo
//  11  efectos duplicados (maestrías no apilables)    14  efectos condicionados ("si queda a 0 PG")
//  18  salvación de concentración de los PJ con el daño de la IA (una sola fuente: el módulo)
//  19  marcas borradas por otra fuente: se restauran
//  22  armas con cargador: disparar no gasta la munición del inventario; recargar (macro) sí
//  25  trucos de hoja: el ataque con el arma forma parte del lanzamiento
//  27  maniobras (Feinting Attack, Goading Attack, Demoralizing Shout…)
//  28  integridad de la partida: registrar y anunciar cambios sospechosos (sin bloquear); descansos cortos
//  29  mover la marca (Hex, Marca del cazador) solo con su concentración viva
//  30  Curse Magic (Shadowmoor Hexer)
//
// Autoridad (regla de trabajo 6): el cliente del jugador decide antes del uso (cancelar, retargetear, avisar) y pide al
// ejecutor lo que escribe en documentos ajenos (dg.combat). El ejecutor escribe en los tokens y actores de la instancia.
//
// ctx: { MOD, addEvent, say, isPC, hpOf, isAlive, isExecutor, tokensOfActor, tokenDistFt, combatOfToken, combatApi(),
//        v111(), turnKey(c), canSee(sc,a,b), markDefeated(t), checkCombatEnd(c, via), endStealth(t, why, extra),
//        rememberAttacker(npc, pc), startByAttack(scene, pcTok, targets, user), tokenInRegion(t, region), notice(userIds, text) }

import { lostEdgeText } from "./v1120.mjs"; // v1.1.20 (#9)
import * as V1121 from "../rules/v1121.mjs"; // v1.1.21
import * as V1113 from "../rules/v1113.mjs"; // v1.1.13
import { saveDcOf } from "../rules/v1113.mjs";
import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "../dungeon/scope.mjs"; // v1.1.6 (#1)
import * as V114 from "../rules/v114.mjs";
import * as V115 from "../rules/v115.mjs"; // v1.1.5 (#4): requisitos del Ataque furtivo
import * as V116 from "../rules/v116.mjs"; // v1.1.6 (#17, #20)
import * as V117 from "../rules/v117.mjs"; // v1.1.7
import * as V118 from "../rules/v118.mjs"; // v1.1.8 (#12, #13, #16)
import * as V119 from "../rules/v119.mjs"; // v1.1.9
import * as V1110 from "../rules/v1110.mjs"; // v1.1.10 (#6, #14)
import * as Refunds from "./refunds.mjs"; // v1.1.9 (#1)
import * as V1117 from "../rules/v1117.mjs";
import * as V1119 from "../rules/v1119.mjs"; // v1.1.19 (#2)
import { classLevel, hasAssassinate } from "./v1117.mjs";
import { isSpiritGuardians } from "./v117.mjs"; // v1.1.7 (#22)
import { ownerUserOf } from "./prompt.mjs";

const list = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const itemOf = (activity) => activity?.item ?? activity?.parent?.parent ?? null;
const textOf = (item) => {
  const bp = item?.flags?.babele?.originalPayload ?? {};
  return `${typeof bp.description === "string" ? bp.description : bp.system?.description?.value ?? ""} ${item?.system?.description?.value ?? ""}`;
};
const originalName = (item) => item?.flags?.babele?.originalName ?? item?.flags?.babele?.originalPayload?.name ?? "";
const docsOf = (set) => (set ? (set.documents ? [...set.documents] : [...set]).map((t) => t?.document ?? t).filter(Boolean) : []);
const INCAP = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];
const DAMAGE_ES = { thunder: "de trueno", fire: "de fuego", psychic: "psíquico", force: "de fuerza", necrotic: "necrótico", radiant: "radiante", piercing: "perforante", slashing: "cortante", bludgeoning: "contundente" };
const HEX_IDS = ["maleficio", "hex", "hunters-mark", "hunter-s-mark", "favored-enemy"];

/** Objeto de origen de un efecto ("Actor.x.Item.y[.ActiveEffect.z]" o con Scene/Token delante). */
function originItemOf(effect) {
  const o = String(effect?.origin ?? "");
  const m = o.match(/Item\.([^.]+)/);
  if (!m) return null;
  try {
    const doc = fromUuidSync(o.replace(/\.(ActiveEffect|Activity)\..*$/, ""));
    if (doc?.documentName === "Item") return doc;
    return doc?.items?.get?.(m[1]) ?? null;
  } catch (err) { return null; }
}
const originActorIdOf = (effect) => String(effect?.origin ?? "").match(/Actor\.([^.]+)/)?.[1] ?? null;

export function initV114(ctx) {
  const MOD = ctx.MOD;
  const isExec = () => !!ctx.isExecutor();
  const S = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
  let netRef = null;
  const request = (op, data, ms = 15000) => { try { return netRef?.request?.("dg.combat", { op, ...data }, ms) ?? Promise.resolve(null); } catch (err) { return Promise.resolve(null); } };
  const note = (kind, data) => request("pc-note", { kind, ...data }, 10000).catch(() => {});
  const report = (ev) => { if (isExec()) ctx.addEvent(ev).catch?.(() => {}); else netRef?.request?.("dg.trace", { step: ev.type, ...ev }).catch?.(() => {}); };
  const sceneOfCombat = (c) => game.scenes.get(c?._source?.scene ?? c?.scene?.id);
  const tokenOfActor = (actor, scene = canvas?.scene) => (actor?.isToken ? actor.token : null) ?? scene?.tokens?.find?.((t) => t.actor?.id === actor?.id) ?? null;
  const hostileTok = (t) => !!t && !ctx.isPC(t) && t.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE;
  const inModuleCombat = (t) => game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id));
  const turnKeyOf = (tok) => { const c = tok ? ctx.combatOfToken(tok) : null; return c ? ctx.turnKey(c) : null; };
  const charLevel = (actor) => Number(actor?.system?.details?.level) || Object.values(actor?.classes ?? {}).reduce((s, c) => s + (Number(c?.system?.levels) || 0), 0) || 1;

  /* ======================= Ajustes ======================= */
  function registerSettings() {
    const reg = (key, data) => game.settings.register(MOD, key, { scope: "world", config: true, ...data });
    reg("attackStartsCombat", { name: "Atacar inicia el combate", hint: "v1.1.4: si un PJ ataca (o lanza un conjuro) contra un hostil que no está en combate, el uso se cancela y empieza el combate (el hostil que no le detectaba tira la iniciativa con desventaja). El límite de distancia de los avistamientos no lo impide.", type: Boolean, default: true });
    reg("riderDamageNeedsHit", { name: "Daños acompañantes solo tras un impacto", hint: "v1.1.4: Ataque furtivo, Marca del cazador, Hex, Castigo divino, maniobras… solo se pueden usar contra un objetivo al que el PJ ha impactado este turno (y los de una vez por turno, una vez).", type: Boolean, default: true });
    reg("integrityAnnounce", { name: "Integridad: anunciar en el chat", hint: "v1.1.4 (decisión del usuario 04/12): ante un cambio sospechoso de un jugador en su PJ dentro de la mazmorra no se bloquea nada; se guarda en el registro y se anuncia «Se ha guardado la actividad de X para un análisis posterior».", type: Boolean, default: true });
    reg("spellZones", { name: "Zonas de conjuro de los PJ (Telaraña…)", hint: "v1.1.4: salvación al empezar el turno o al entrar, Apresado mientras siga dentro y liberarse con una acción.", type: Boolean, default: true });
  }

  /* =================================================================================================================
   *                                                  CLIENTE
   * ================================================================================================================= */

  const bypass = new Set(); // activity.uuid relanzadas por este módulo
  // v1.1.19 (#2): TODOS los ataques del turno, no solo el último: acertar y después fallar perdía el daño extra.
  const turnHits = new Map(); // `${actorId}|${targetTokenId}` → [{ id, hit, crit, turnKey, at, damageType, activityUuid, total, used… }]
  const pendingRider = new Map(); // activity.uuid → { entry, rule }: daño extra que se está usando
  const riderUsed = new Set(); // `${turnKey}|${actorId}|${ruleId}`
  const zeroDamage = new Set(); // activity.uuid cuyo daño no se aplica (maniobras con el dado en el siguiente impacto)
  const bladePending = new Map(); // actorId → { blade, cantrip, targetId, turnKey, at, spellMod }
  const magazineShots = new Map(); // actorId → { itemId, ammo: [{ id, qty }], at }
  const recentUse = new Map(); // actorId → ms (integridad: cambios por un uso legítimo)
  // v1.1.10 (#6): último uso de cada actor con lo que consume (para reconocer que un objeto recupera los usos de otro).
  const recentActivity = new Map(); // actorId → { itemId, itemName, identifier, targets: [{ type, target, value }], at }
  const recentCast = new Map(); // v1.1.6 (#17): actorId → ms del último lanzamiento (espacios gastados por Midi más tarde)
  const restWindow = new Map(); // actorId → { long, until }
  let reportedAt = 0;

  function weaponDamageType(item) {
    const t = item?.system?.damage?.base?.types;
    return (t?.first?.() ?? [...(t ?? [])][0]) ?? null;
  }

  function concentrationsOf(actor) {
    return list(actor?.effects).filter((e) => e.statuses?.has?.("concentrating")).map((e) => {
      const it = originItemOf(e) ?? (e.flags?.dnd5e?.item?.id ? actor.items.get(e.flags.dnd5e.item.id) : null);
      return { effect: e, identifier: it?.system?.identifier ?? "", originItemId: it?.id ?? null, item: it };
    });
  }
  const familyOf = (item) => (item ? V1121.markFamily({ identifier: item.system?.identifier, name: item.name, originalName: originalName(item) }) : null);
  const copiesOf = (actor, item) => { const f = familyOf(item); return f ? list(actor?.items).filter((i) => i.type === item.type && familyOf(i) === f) : []; };
  /** v1.1.21 (#5): el objetivo lleva una marca de este PJ que no cuenta: el motivo, para el registro y para el jugador. */
  function deadMark(actor, target) {
    for (const e of list(target?.actor?.effects)) {
      const o = V117.parseOrigin(e.origin);
      if (o.actorId !== actor?.id) continue;
      const item = o.itemId ? actor.items?.get?.(o.itemId) : null;
      if (item && isMarkSpell(item) && !markActiveOn(actor, target, item)) return { spell: item.name, why: concentrationsOf(actor).some((c) => familyOf(c.item) === familyOf(item)) ? "la marca no es de la concentración actual" : "ya no te concentras en el conjuro" };
    }
    return null;
  }
  const isMarkSpell = (item) => HEX_IDS.includes(String(item?.system?.identifier ?? "").toLowerCase()) || /\b(hex|maleficio|hunter'?s mark|marca del cazador)\b/i.test(`${item?.name ?? ""} ${originalName(item)}`);

  /**
   * ¿El objetivo lleva una marca viva (Hex, Marca del cazador) de este actor?
   * v1.1.7 (backlog 1.1.7 #10): con dnd5e 6 la marca del objetivo tiene como origen el efecto de concentración del
   * lanzador (`Actor.<id>.ActiveEffect.<id>`), no el objeto. La 1.1.6 solo entendía el objeto y descartaba siempre el daño
   * de la marca (log del 05/12: 16 descartes con la concentración viva). Ahora vale el objeto, el efecto de concentración
   * o las dependencias de esa concentración (`V117.markOnTarget`).
   */
  function markActiveOn(actor, targetTok, item) {
    // v1.1.21 (#5): todas las copias del conjuro en la ficha (la gratuita y la de espacios) son la misma marca.
    const fam = familyOf(item);
    const conc = concentrationsOf(actor).filter((c) => (c.originItemId && c.originItemId === item?.id) || (fam ? familyOf(c.item) === fam : isMarkSpell(c.item) && isMarkSpell(item)));
    if (!conc.length) return false;
    const concentrations = conc.map((c) => ({ id: c.effect.id, uuid: c.effect.uuid, itemId: c.originItemId, dependents: list(c.effect.getFlag?.("dnd5e", "dependents") ?? c.effect.flags?.dnd5e?.dependents).map((d) => d?.uuid ?? d) }));
    const itemIds = [...new Set(conc.map((c) => c.originItemId).filter(Boolean).concat(item?.id ? [item.id] : [], copiesOf(actor, item).map((i) => i.id)))];
    const targetEffects = list(targetTok?.actor?.effects).map((e) => ({ id: e.id, uuid: e.uuid, origin: e.origin, concOf: e.flags?.[MOD]?.concOf ?? null }));
    return V117.markOnTarget({ targetEffects, casterId: actor.id, itemIds, concentrations: concentrations.map((c) => ({ ...c, itemId: c.itemId ?? item?.id ?? null })) });
  }


  /**
   * v1.1.8 (#13): criaturas de la escena que aún llevan la marca de esas concentraciones (origen = el efecto de
   * concentración, una de sus dependencias o el objeto del conjuro). → [{ name, hp, alive }]
   */
  function markBearers(actor, concs, scene) {
    const concIds = new Set(concs.map((c) => c.effect.id));
    const itemUuids = new Set(concs.flatMap((c) => [c.item?.uuid, ...copiesOf(actor, c.item).map((i) => i.uuid)]).filter(Boolean)), concUuids = new Set(concs.map((c) => c.effect.uuid));
    const deps = new Set(concs.flatMap((c) => list(c.effect.getFlag?.("dnd5e", "dependents") ?? c.effect.flags?.dnd5e?.dependents).map((d) => d?.uuid ?? d)));
    const out = [];
    for (const t of scene?.tokens ?? []) {
      if (!t.actor || t.actor.id === actor.id) continue;
      const marked = list(t.actor.effects).some((e) => {
        if (deps.has(e.uuid) || concUuids.has(e.flags?.[MOD]?.concOf)) return true;
        const o = V117.parseOrigin(e.origin);
        return (o.actorId === actor.id && o.effectId && concIds.has(o.effectId)) || [...itemUuids].some((u) => String(e.origin ?? "").startsWith(u));
      });
      if (marked) out.push({ name: t.name, hp: Number(t.actor.system?.attributes?.hp?.value ?? 0), alive: ctx.isAlive(t) });
    }
    return out;
  }

  /* ---------- v1.1.19 (#2): a qué ataque del turno se suma un daño extra ---------- */
  const sneakOf = (e) => V115.sneakAttackDecision({ advMode: e.advMode ?? null, allyNear: !!e.allyNear, weaponOk: e.weaponOk !== false });
  /** Ataque del turno que lo recibe (rules/v1119.mjs, pickHit), o el motivo para no aplicarlo. rule: { id, oncePerTurn, needsMark } */
  function pickFor(actor, target, rule, item = null) {
    const tk = turnKeyOf(tokenOfActor(actor)), ruleId = rule.id ?? item?.id;
    if (rule.needsMark && !markActiveOn(actor, target, item)) return { entry: null, code: "mark", why: "sin marca activa (el conjuro terminó)" };
    if (rule.oncePerTurn && riderUsed.has(`${tk}|${actor.id}|${ruleId}`)) return { entry: null, code: "used", why: "ya usado este turno" };
    const pick = V1119.pickHit(turnHits.get(`${actor.id}|${target.id}`) ?? [], { ruleId, turnKey: tk, ok: rule.id === "sneak-attack" ? (e) => sneakOf(e).ok : undefined });
    return pick.code === "unfit" ? { ...pick, why: sneakOf(pick.best).why } : pick;
  }
  function spendRider(actor, entry, rule) {
    entry.used.add(rule.id);
    if (rule.oncePerTurn) riderUsed.add(`${entry.turnKey}|${actor.id}|${rule.id}`);
  }
  /** Ataques del turno contra ese objetivo, para el registro. */
  const attacksText = (actor, target) => (turnHits.get(`${actor.id}|${target.id}`) ?? []).map((e) => `${e.total ?? "?"} ${e.hit ? (e.crit ? "crítico" : "impacta") : "falla"}${e.used.size ? ` (${[...e.used].join(", ")})` : ""}`);
  /** ¿Va con un crítico el daño extra que se está usando? null si esa actividad no es un daño extra (combat/index.mjs). */
  const riderCrit = (activity) => { const p = pendingRider.get(activity?.uuid); return p && Date.now() - p.at < 60000 ? !!p.entry.crit : null; };
  /** El ejecutor ha resuelto un ataque de este jugador: manda su resultado (Parada, CA real, crítico automático). */
  function onAttackConfirmed({ activityUuid, hits = [], crit = false } = {}) {
    const won = new Set(list(hits).flatMap((h) => [h?.uuid, h?.token, h?.actor]).filter(Boolean));
    for (const es of turnHits.values()) {
      const e = es.find((x) => x.activityUuid === activityUuid && !x.confirmed);
      if (!e) continue;
      e.confirmed = true;
      e.hit = won.has(e.tokenUuid) || won.has(e.actorUuid);
      e.crit = e.hit && !!crit;
    }
  }
  /** Conjuros de marca (Marca del cazador, Maleficio) de ese PJ que lleva vivos el objetivo. → [{ item, rule }] */
  function marksOn(actor, target) {
    const out = new Map();
    for (const { item } of concentrationsOf(actor)) {
      if (!item || out.has(item.id) || !isMarkSpell(item) || !markActiveOn(actor, target, item)) continue;
      const rule = V114.riderDamageRule({ identifier: item.system?.identifier ?? "", name: item.name ?? "", originalName: originalName(item), itemType: item.type ?? "" });
      if (rule?.needsMark) out.set(item.id, { item, rule });
    }
    return [...out.values()];
  }

  function warn(text) { try { ui.notifications.warn(text); } catch (err) { /* nada */ } }

  const relaunched = new Map(); // v1.1.8 (#16): `${actorId}|${itemId}` → ms del último relanzamiento
  async function relaunch(activity) {
    const item = itemOf(activity);
    const actor = activity?.actor ?? item?.actor;
    const live = actor?.items?.get?.(item?.id)?.system?.activities?.get?.(activity?.id) ?? activity;
    // v1.1.8 (#16): un solo relanzamiento por actor y objeto (log del 09/12 10:25:15: la poción de Darian se tiró tres
    // veces tras el cambio de objetivo y los PG quedaron con la última de las tres). Además se relanza cuando termina la
    // cadena de hooks del uso cancelado, no dentro de ella.
    const key = `${actor?.id}|${item?.id}`;
    if (!V118.relaunchAllowed({ last: relaunched.get(key) ?? null })) {
      note("use-cancelled", { pc: actor?.name ?? null, item: item?.name ?? null, why: "relanzamiento repetido descartado" });
      return null;
    }
    relaunched.set(key, Date.now());
    bypass.add(live.uuid);
    await new Promise((r) => setTimeout(r, 0));
    try { return await live.use(); } catch (err) { console.warn(`${MOD} | v1.1.4 relanzar`, err); return null; } finally { setTimeout(() => bypass.delete(live.uuid), 4000); }
  }

  /** Antes de usar una actividad (solo PJ del jugador en una escena de la mazmorra). false = se cancela el uso. */
  function onPreUse(activity, usage) {
    try {
      if (game.user.isGM) return undefined;
      const item = itemOf(activity);
      const actor = activity?.actor ?? item?.actor;
      if (!actor || actor.type !== "character" || !actor.isOwner) return undefined;
      const scene = canvas?.scene;
      if (!inDungeon(scene)) return undefined;
      const tok = tokenOfActor(actor, scene);
      if (!tok) return undefined;
      recentUse.set(actor.id, Date.now());
      recentActivity.set(actor.id, { itemId: item?.id ?? null, itemName: item?.name ?? null, identifier: item?.system?.identifier ?? "",
        targets: list(activity.consumption?.targets).map((t) => ({ type: t?.type ?? "", target: t?.target ?? "", value: t?.value ?? "" })), at: Date.now() });
      if (bypass.has(activity.uuid)) return undefined;
      const targets = [...(game.user?.targets ?? [])].map((t) => t.document).filter((t) => t?.parent?.id === scene.id);
      // v1.1.21 (#7): Golpe de céfiro es para uno mismo, aunque su actividad sea la del daño.
      const kind = V1121.isZephyr({ identifier: item?.system?.identifier, name: item?.name, originalName: originalName(item) }) ? "utility" : activity.type;

      // 22: arma con cargador vacía.
      const mag = magazineOfItem(item, activity);
      if (mag && kind === "attack") {
        const left = (Number(item.system?.uses?.max) || mag.size) - (Number(item.system?.uses?.spent) || 0);
        if (left <= 0) { warn(`${item.name} está vacía: recarga (macro «Mazmorra: recargar», una acción).`); note("ammo", { pc: actor.name, item: item.name, empty: true }); return false; }
        magazineShots.set(actor.id, { itemId: item.id, ammo: ammoItems(actor, mag).map((a) => ({ id: a.id, qty: Number(a.system?.quantity) || 0 })), at: Date.now(), left: left - 1, size: mag.size });
      }

      // 4: atacar a un hostil fuera de combate empieza el combate; atacar a un muerto se cancela.
      if (["attack", "save", "damage"].includes(kind) && targets.length) {
        const dec = V114.attackStartDecision({ kind, enabled: S("attackStartsCombat", true),
          targets: targets.map((t) => ({ id: t.id, hostile: hostileTok(t), inCombat: inModuleCombat(t), dead: !ctx.isAlive(t) })) });
        if (dec.action === "dead") { warn(`${targets.map((t) => t.name).join(", ")} ya está derrotado.`); note("use-cancelled", { pc: actor.name, item: item?.name ?? null, why: "objetivo muerto" }); return false; }
        if (dec.action === "start") {
          const targetUuids = targets.filter((t) => dec.ids.includes(t.id)).map((t) => t.uuid);
          // v1.1.6 (#12): con el PJ ya en un combate empezado (p. ej. contra un hostil que huyó y salió del combate), el
          // objetivo se suma al combate y el ataque SIGUE (log del 04/12, 16:37:26 y 16:38:04: se cancelaban dos disparos).
          if (ctx.combatOfToken(tok)?.started) {
            request("start-by-attack", { tokenUuid: tok.uuid, targetUuids, join: true }).catch(() => {});
            return undefined;
          }
          // v1.1.18 (#1): el ataque se guarda. El ejecutor dice, al empezar el combate, si sale (primer turno suyo) o si hay que repetirlo.
          request("start-by-attack", { tokenUuid: tok.uuid, targetUuids, activityUuid: activity.uuid, activityType: kind, itemName: item?.name ?? "" }).catch(() => {});
          ui.notifications.info("Empieza el combate: se tira la iniciativa antes de tu ataque.");
          return false;
        }
      }

      // 3: curaciones.
      if (kind === "heal") return healCheck(activity, item, actor, tok, targets);

      // 29 / v1.1.8 (#12, #13): mover la marca. Reglas 2024 (decisión del usuario 09/12 20:48; se retira la regla de casa del
      // 02/12): solo con la concentración viva de ese conjuro y con el objetivo anterior a 0 PG (la acción adicional la
      // controla la economía por turno). Lanzamiento = gasta espacio **o un uso del objeto** (el *Hex* gratuito de
      // *Shadowmoor Hexer* se bloqueaba como «mover la marca»: log del 09/12, 12:07:46).
      if (isMarkSpell(item) && kind !== "damage") {
        const leveled = item.type === "spell" && Number(item.system?.level) > 0;
        const consumesSlot = leveled && activity.consumption?.spellSlot !== false && !(usage?.consume?.spellSlot === false)
          && !["atwill", "innate"].includes(String(item.system?.method ?? item.system?.preparation?.mode ?? "")); // "always" (siempre preparado) sí gasta espacio
        const useTargets = list(activity.consumption?.targets).map((t) => String(t?.type ?? ""));
        const usesMax = Number(item.system?.uses?.max) || 0;
        const consumesUses = useTargets.some((t) => /itemUses|activityUses/.test(t)) || (usesMax > 0 && !consumesSlot && usage?.consume?.resources !== false && !/nuev|new|move|mover/i.test(activity.name ?? ""));
        const useKind = V118.markUseKind({ consumesSlot, consumesUses, activityConcentration: !!activity.duration?.concentration, activityName: activity.name ?? "" });
        if (useKind === "move") {
          const concs = concentrationsOf(actor).filter((c) => isMarkSpell(c.item) || V114.markConcentrationAlive({ concentrations: [c], identifier: item.system?.identifier ?? "", itemId: item.id }));
          const alive = concs.length > 0;
          const bearers = alive ? markBearers(actor, concs, scene) : [];
          const dec = V118.moveMarkDecision({ concentrationAlive: alive, bearers });
          if (!dec.ok) {
            warn(!alive ? `${item.name} ya no está activo (terminó por duración o perdiste la concentración). Lánzalo de nuevo.`
              : `${item.name}: la marca solo se mueve cuando su objetivo cae a 0 PG (${bearers.filter((b) => (b.hp ?? 1) > 0).map((b) => b.name).join(", ")} sigue en pie).`);
            note("mark-move-denied", { pc: actor.name, item: item.name, activity: activity.name ?? kind, why: dec.why });
            return false;
          }
        }
      }

      // 27: maniobras.
      const man = V114.maneuverRuleOf({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "", originalName: originalName(item) });
      if (man) return maneuverCheck(activity, item, actor, tok, targets, man);

      // 25: trucos de hoja (el ataque con el arma forma parte del lanzamiento).
      const blade = item?.type === "spell" && kind !== "attack" ? V114.bladeCantripOf({ identifier: item.system?.identifier ?? "", text: textOf(item), level: charLevel(actor) }) : null;
      if (blade) return bladeStart(activity, item, actor, tok, targets, blade);

      // v1.1.17 (#19): el Ataque furtivo y los demás daños «del ataque que impactó» van a quien recibió el impacto, esté marcado o no.
      if (kind === "damage" && S("riderDamageNeedsHit", true) && !activity.target?.template?.type) {
        const rule = V114.riderDamageRule({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "", originalName: originalName(item), text: textOf(item), itemType: item?.type ?? "" });
        const marked = targets.map((t) => t.id);
        const hits = !rule ? [] : [...turnHits].filter(([k, es]) => k.startsWith(`${actor.id}|`) && es.length).map(([k, es]) => {
          const t = scene.tokens.get(k.slice(actor.id.length + 1));
          const pick = t && ctx.isAlive(t) && !ctx.isPC(t) ? pickFor(actor, t, rule, item) : null;
          return { id: t?.id ?? null, name: t?.name ?? null, at: pick?.entry?.at ?? es.at(-1).at, ok: !!pick?.entry };
        });
        const to = V1117.riderTarget(hits, marked);
        if (to && !marked.includes(to)) {
          const name = hits.find((h) => h.id === to).name;
          if (targetOnly(to)) {
            ui.notifications.info(`${item.name}: se aplica a ${name}, que es quien recibió el impacto.`);
            note("rider-retarget", { pc: actor.name, item: item.name, from: targets.map((t) => t.name), to: name });
            // El relanzamiento no vuelve a pasar por aquí: se apunta ya a qué impacto va (v1.1.19).
            const p = pickFor(actor, scene.tokens.get(to), rule, item);
            if (p.entry) pendingRider.set(activity.uuid, { actorId: actor.id, entry: p.entry, rule: { ...rule, id: rule.id ?? item.id }, turnKey: turnKeyOf(tok), at: Date.now() });
            relaunch(activity);
            return false;
          }
        }
      }

      // 6 y 29: daños sueltos que acompañan a un impacto.
      if (kind === "damage" && targets.length && S("riderDamageNeedsHit", true)) {
        const rule = V114.riderDamageRule({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "", originalName: originalName(item), text: textOf(item), itemType: item?.type ?? "" });
        if (rule) {
          for (const t of targets) {
            const pick = t.id === tok.id || ctx.isPC(t) ? { entry: null, why: "objetivo propio o aliado" } : pickFor(actor, t, rule, item);
            // v1.1.5 (#4): Ataque furtivo: ventaja, o aliado a 5 ft del objetivo sin desventaja; arma Sutil o a distancia.
            const seen = pick.entry ?? pick.best;
            if (rule.id === "sneak-attack" && seen) note("sneak-check", { pc: actor.name, item: item.name, target: t.name, ok: !!pick.entry, why: pick.entry ? sneakOf(pick.entry).why ?? null : pick.why, advMode: seen.advMode ?? null, allyNear: !!seen.allyNear, weaponOk: seen.weaponOk !== false }); // v1.1.6 (#7)
            if (!pick.entry) {
              const lost = rule.id === "sneak-attack" && pick.code === "unfit" ? lostEdgeText(t.id) : ""; // v1.1.20 (#9): el motivo real
              const why = pick.code === "none" ? "tira primero el ataque: se aplica si impacta en este turno" : `${pick.why}${lost ? ` (${lost.replace(/\.$/, "")})` : ""}`;
              warn(`${item.name}: ${why}.`);
              note("damage-ignored", { pc: actor.name, item: item.name, target: t.name, why: pick.code === "unfit" ? `furtivo sin requisitos: ${pick.why}` : why, attacks: attacksText(actor, t), client: true });
              return false;
            }
            pendingRider.set(activity.uuid, { actorId: actor.id, entry: pick.entry, rule: { ...rule, id: rule.id ?? item.id }, turnKey: turnKeyOf(tok), at: Date.now() });
          }
        } else if (targets.some((t) => t.id === tok.id || ctx.isPC(t)) && !activity.target?.template?.type) {
          warn("Has marcado tu propio token o el de un aliado: el daño no se aplica.");
          note("damage-ignored", { pc: actor.name, item: item?.name ?? null, target: targets.map((t) => t.name).join(", "), why: "objetivo propio o aliado", client: true });
          return false;
        }
      }
    } catch (err) { console.warn(`${MOD} | v1.1.4 antes del uso`, err); }
    return undefined;
  }

  /* ---------- 3: curaciones ---------- */
  /**
   * v1.1.7 (backlog 1.1.7 #11): marca como único objetivo el token del PJ y lo comprueba. En el log del 04/12 (22:40:15)
   * `game.user.updateTokenTargets` no cambió nada (en un try sin registro) y la poción curó a la serpiente.
   * @returns {boolean} true si el único objetivo del usuario es ese token
   */
  const targetOnlySelf = (tok) => targetOnly(tok.id, tok);
  function targetOnly(id, tok = { id }) {
    const ids = () => [...(game.user?.targets ?? [])].map((t) => t.id ?? t.document?.id);
    const tries = [
      () => canvas?.tokens?.setTargets?.([tok.id], { mode: "replace" }),
      () => { const o = tok.object ?? canvas?.tokens?.get?.(tok.id); o?.setTarget?.(true, { releaseOthers: true, groupSelection: false }); },
      () => game.user?.updateTokenTargets?.([tok.id])
    ];
    for (const f of tries) {
      try { f(); } catch (err) { /* siguiente */ }
      if (V117.retargetOk({ targetIds: ids(), selfId: tok.id })) return true;
    }
    return V117.retargetOk({ targetIds: ids(), selfId: tok.id });
  }
  /** Relanza la curación sobre el PJ solo si el cambio de objetivo funcionó; si no, la cancela sin gastar nada. */
  function relaunchOnSelf(activity, actor, item, tok, from, why) {
    if (!targetOnlySelf(tok)) {
      ui.notifications.warn(`${item.name}: no se pudo cambiar el objetivo. Desmarca al enemigo (tecla T) y márcate a ti. No se ha gastado nada.`);
      note("heal-retarget", { pc: actor.name, item: item.name, from, why, ok: false, note: "cambio de objetivo fallido: cancelado" });
      return;
    }
    note("heal-retarget", { pc: actor.name, item: item.name, from, why, ok: true });
    relaunch(activity);
  }
  function healCheck(activity, item, actor, tok, targets) {
    const potion = item?.type === "consumable" && (item.system?.type?.value === "potion" || /poci[oó]n|potion/i.test(item.name ?? ""));
    const others = targets.filter((t) => t.id !== tok.id);
    if (!others.length) return undefined;
    const hostile = others.filter(hostileTok);
    const near = (t) => (ctx.tokenDistFt(tok.parent, tok, t) ?? 99) <= 5.01;
    // Administrar una poción a un aliado a 5 ft sigue siendo posible.
    if (potion && !hostile.length && others.every(near)) return undefined;
    const dec = V114.healTargetDecision({ potion, activityName: activity.name ?? "", targets: others.map((t) => ({ hostile: hostileTok(t), self: false })) });
    if (dec.action === "ok") return undefined;
    if (potion) {
      ui.notifications.info("La poción te cura a ti. Para dársela a otro, acércate (5 ft) y marca a un aliado.");
      relaunchOnSelf(activity, actor, item, tok, others.map((t) => t.name), dec.why);
      return false;
    }
    foundry.applications.api.DialogV2.wait({ window: { title: "Curación" }, rejectClose: false,
      content: `<p>Vas a curar a <b>${esc(hostile.map((t) => t.name).join(", "))}</b> (hostil). ¿Seguro?</p>`,
      buttons: [{ action: "heal", label: "Curar igualmente" }, { action: "self", label: "Curarme a mí" }, { action: "cancel", label: "Cancelar", default: true }] })
      .then(async (choice) => {
        if (choice === "heal") { await request("heal-confirm", { actorUuid: actor.uuid, targetUuids: hostile.map((t) => t.uuid) }).catch(() => {}); relaunch(activity); }
        else if (choice === "self") relaunchOnSelf(activity, actor, item, tok, others.map((t) => t.name), "elige curarse");
        else note("use-cancelled", { pc: actor.name, item: item.name, why: "curar a un hostil: cancelado" });
      }).catch(() => {});
    return false;
  }

  /* ---------- 27: maniobras ---------- */
  function maneuverCheck(activity, item, actor, tok, targets, man) {
    const tk = turnKeyOf(tok);
    const t = targets.find((x) => !ctx.isPC(x)) ?? null;
    if (man.trigger === "onHit") {
      if (!t) { warn(`${item.name}: marca al objetivo al que has impactado.`); return false; }
      const dec = pickFor(actor, t, { id: man.id, oncePerTurn: false }, item);
      if (dec.entry) pendingRider.set(activity.uuid, { actorId: actor.id, entry: dec.entry, rule: { id: man.id, oncePerTurn: false }, turnKey: tk, at: Date.now() });
      if (!dec.entry) { warn(`${item.name}: solo al impactar (${dec.code === "none" ? "aún no has impactado este turno" : dec.why}).`); note("damage-ignored", { pc: actor.name, item: item.name, target: t.name, why: dec.why, client: true }); return false; }
    }
    if (man.id === "feinting-attack") {
      if (!t || (ctx.tokenDistFt(tok.parent, tok, t) ?? 99) > 5.01) { warn(`${item.name}: elige una criatura a 5 ft.`); return false; }
      if (activity.type === "damage" || (activity.damage?.parts ?? []).length) zeroDamage.add(activity.uuid); // el dado va al siguiente impacto
    }
    request("maneuver", { actorUuid: actor.uuid, tokenUuid: tok.uuid, maneuver: man.id, item: item.name, targetUuids: targets.map((x) => x.uuid), turnKey: tk }).catch(() => {});
    note("maneuver", { pc: actor.name, item: item.name, maneuver: man.id, targets: targets.map((x) => x.name) });
    return undefined;
  }

  /* ---------- 25: trucos de hoja ---------- */
  function bladeStart(activity, item, actor, tok, targets, blade) {
    const t = targets.find((x) => hostileTok(x));
    if (!t || targets.length !== 1) { warn(`${item.name}: marca a una criatura hostil a tu alcance.`); return false; }
    const melee = list(actor.items).filter((i) => i.type === "weapon" && i.system?.equipped && list(i.system?.activities).some((a) => a.type === "attack" && (a.attack?.type?.value ?? "melee") === "melee"));
    if (!melee.length) { warn(`${item.name}: necesitas un arma cuerpo a cuerpo equipada.`); return false; }
    (async () => {
      // La acción la gasta el truco (Magia): se anota en la economía como el uso del truco.
      try { await ctx.combatApi()?.commitUse?.(activity); } catch (err) { /* sin economía */ }
      let weapon = melee[0];
      if (melee.length > 1) {
        const pact = melee.find((w) => /\b(pact|pacto)\b/i.test(w.name) || w.system?.properties?.has?.("pac"));
        const pick = await foundry.applications.api.DialogV2.wait({ window: { title: item.name }, rejectClose: false, content: `<p>¿Con qué arma haces el ataque de ${esc(item.name)}?</p>`,
          buttons: melee.slice(0, 4).map((w) => ({ action: w.id, label: w.name, default: w.id === (pact ?? melee[0]).id })) }).catch(() => null);
        weapon = melee.find((w) => w.id === pick) ?? pact ?? melee[0];
      }
      const act = list(weapon.system?.activities).find((a) => a.type === "attack");
      if (!act) return;
      const mod = Number(actor.system?.abilities?.[actor.system?.attributes?.spellcasting || "cha"]?.mod) || 0;
      bladePending.set(actor.id, { blade, cantrip: item.name, cantripId: item.id, targetId: t.id, turnKey: turnKeyOf(tok), at: Date.now(), spellMod: mod, weapon: weapon.name, damageType: weaponDamageType(weapon) });
      note("blade-cantrip", { pc: actor.name, item: item.name, weapon: weapon.name, target: t.name, dice: blade.onHitDice, moveDice: blade.moveDice ?? 0 });
      ctx.combatApi()?.economyBypass?.(act.uuid); // no gasta otra acción ni cuenta como la acción de Atacar
      bypass.add(act.uuid);
      try { await act.use(); } catch (err) { console.warn(`${MOD} | truco de hoja`, err); } finally { setTimeout(() => bypass.delete(act.uuid), 2000); }
    })();
    return false;
  }

  /* ---------- v1.1.7 (#23): truco de hoja como ataque de oportunidad (War Caster) ---------- */
  /** Datos del truco de hoja si el conjuro lo es (null si no). */
  function bladeForOa(actor, spell) {
    if (spell?.type !== "spell" || Number(spell.system?.level) !== 0) return null;
    return V114.bladeCantripOf({ identifier: spell.system?.identifier ?? "", text: textOf(spell), level: charLevel(actor) });
  }
  /**
   * Prepara el ataque con arma del truco de hoja lanzado como reacción: elige el arma (diálogo si hay varias), deja el
   * truco pendiente para el impacto (igual que en el turno) y devuelve la actividad de ataque del arma. No gasta la acción:
   * el ataque de oportunidad ya cuenta como reacción.
   * @returns {Promise<{ act: object|null, weapon?: string, why?: string }>}
   */
  async function bladeForOaStart(actor, spell, target, blade) {
    const tok = tokenOfActor(actor);
    const melee = list(actor.items).filter((i) => i.type === "weapon" && i.system?.equipped && list(i.system?.activities).some((a) => a.type === "attack" && (a.attack?.type?.value ?? "melee") === "melee"));
    if (!melee.length) return { act: null, why: "necesitas un arma cuerpo a cuerpo equipada" };
    let weapon = melee[0];
    if (melee.length > 1) {
      const pact = melee.find((w) => /\b(pact|pacto)\b/i.test(w.name) || w.system?.properties?.has?.("pac"));
      const pick = await foundry.applications.api.DialogV2.wait({ window: { title: spell.name }, rejectClose: false, content: `<p>¿Con qué arma haces el ataque de ${esc(spell.name)}?</p>`,
        buttons: melee.slice(0, 4).map((w) => ({ action: w.id, label: w.name, default: w.id === (pact ?? melee[0]).id })) }).catch(() => null);
      weapon = melee.find((w) => w.id === pick) ?? pact ?? melee[0];
    }
    const act = list(weapon.system?.activities).find((a) => a.type === "attack");
    if (!act) return { act: null, why: "el arma no tiene ataque" };
    const mod = Number(actor.system?.abilities?.[actor.system?.attributes?.spellcasting || "cha"]?.mod) || 0;
    bladePending.set(actor.id, { blade, cantrip: spell.name, cantripId: spell.id, targetId: target.id, turnKey: turnKeyOf(tok), at: Date.now(), spellMod: mod, weapon: weapon.name, damageType: weaponDamageType(weapon) });
    note("blade-cantrip", { pc: actor.name, item: spell.name, weapon: weapon.name, target: target.name, dice: blade.onHitDice, moveDice: blade.moveDice ?? 0, via: "War Caster" });
    return { act, weapon: weapon.name };
  }

  /** Resultado de un ataque del PJ en su cliente: impactos del turno, truco de hoja pendiente y munición. */
  async function onClientAttack({ actor, item, targets, hit, crit, advMode = null, rangeType = null, attackMode = null, activityUuid = null, total = null }) {
    const tok = tokenOfActor(actor);
    const tk = turnKeyOf(tok);
    // v1.1.5 (#4): modo final de la tirada, aliado a 5 ft del objetivo y arma (Sutil o a distancia), para el Ataque furtivo.
    const weaponOk = V115.sneakWeaponOk({ properties: [...(item?.system?.properties ?? [])], rangeType, attackMode, itemType: item?.type ?? "" });
    const allyNearOf = (t) => !!t?.parent && t.parent.tokens.some((x) => x.id !== tok?.id && x.id !== t.id && x.actor && !x.hidden && ctx.isAlive(x)
      && (ctx.isPC(x) || x.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY) && !INCAP.some((st) => x.actor?.statuses?.has?.(st))
      && (ctx.tokenDistFt(t.parent, x, t) ?? 99) <= 5.01);
    for (const t of targets) {
      const key = `${actor.id}|${t.id}`;
      turnHits.set(key, V1119.rememberHit(turnHits.get(key), { id: foundry.utils.randomID(), hit: !!hit.get(t.id), crit: !!crit && !!hit.get(t.id), turnKey: tk, at: Date.now(), damageType: weaponDamageType(item),
        advMode, allyNear: allyNearOf(t), weaponOk, activityUuid, total, tokenUuid: t.uuid, actorUuid: t.actor?.uuid ?? null }));
    }
    const bp = bladePending.get(actor.id);
    if (bp && item?.type === "weapon" && Date.now() - bp.at < 120000) {
      bladePending.delete(actor.id);
      const t = targets.find((x) => x.id === bp.targetId) ?? targets[0];
      if (!t || !hit.get(t.id)) { note("blade-cantrip", { pc: actor.name, item: bp.cantrip, result: "falla: el truco se gasta" }); return; }
      let splashUuid = null;
      if (bp.blade.splash) {
        const cands = t.parent.tokens.filter((x) => x.id !== t.id && x.id !== tok?.id && x.actor && ctx.isAlive(x) && !x.hidden && (ctx.tokenDistFt(t.parent, t, x) ?? 99) <= 5.01);
        if (cands.length) {
          const pick = await foundry.applications.api.DialogV2.wait({ window: { title: bp.cantrip }, rejectClose: false, content: `<p>¿A qué otra criatura a 5 ft de ${esc(t.name)} salta el fuego?</p>`,
            buttons: [...cands.slice(0, 5).map((x) => ({ action: x.id, label: x.name })), { action: "none", label: "A ninguna" }] }).catch(() => null);
          splashUuid = cands.find((x) => x.id === pick)?.uuid ?? null;
        }
      }
      request("blade-hit", { actorUuid: actor.uuid, targetUuid: t.uuid, splashUuid, cantrip: bp.cantrip, id: bp.blade.id, crit: !!crit, onHitDice: bp.blade.onHitDice, moveDice: bp.blade.moveDice ?? 0,
        splashDice: bp.blade.splashDice ?? 0, spellMod: bp.spellMod, damageType: bp.blade.damageType ?? null, tokenUuid: tok?.uuid ?? null }).catch(() => {});
    }
  }

  /* ---------- 22: armas con cargador ---------- */
  function magazineOfItem(item, activity = null) {
    if (item?.type !== "weapon") return null;
    const props = [...(item.system?.properties ?? [])];
    const acts = activity ? [activity] : list(item.system?.activities).filter((a) => a.type === "attack");
    const consumesUses = acts.some((a) => list(a.consumption?.targets).some((c) => c?.type === "itemUses" && (!c.target || c.target === item.id)));
    return V114.magazineOf({ properties: props, usesMax: Number(item.system?.uses?.max) || 0, attackConsumesUses: consumesUses, ammoType: item.system?.ammunition?.type ?? null, text: textOf(item) });
  }
  function ammoItems(actor, mag) {
    return list(actor?.items).filter((i) => i.type === "consumable" && i.system?.type?.value === "ammo" && (!mag?.ammoType || i.system?.type?.subtype === mag.ammoType));
  }
  /** Tras disparar: la bala sale del tambor (usos del arma), no del inventario. Se deja la munición como estaba. */
  function keepAmmo(actor, data) {
    const shot = magazineShots.get(actor?.id);
    if (!shot || Date.now() - shot.at > 15000) return;
    magazineShots.delete(actor.id);
    if (data?.ammoUpdate) {
      const it = actor.items.get(data.ammoUpdate.id);
      if (it) { data.ammoUpdate.quantity = Number(it.system?.quantity) || 0; data.ammoUpdate.destroy = false; }
    }
    setTimeout(async () => {
      const fixed = [];
      for (const a of shot.ammo) {
        const it = actor.items.get(a.id);
        const now = Number(it?.system?.quantity) || 0;
        if (it && now < a.qty) { await it.update({ "system.quantity": a.qty }, { [MOD]: { v114: "magazine" } }).catch(() => {}); fixed.push(it.name); }
      }
      const inv = ammoItems(actor, null).reduce((s, i) => s + (Number(i.system?.quantity) || 0), 0);
      note("ammo", { pc: actor.name, item: actor.items.get(shot.itemId)?.name ?? null, magazine: `${shot.left}/${shot.size}`, inventory: inv, restored: fixed });
    }, 1500);
  }

  /** Macro «Mazmorra: recargar»: llena el tambor con las balas del inventario (una acción en combate). */
  async function reload(itemName = null) {
    const actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
    if (!actor) { warn("Selecciona tu token."); return null; }
    const weapons = list(actor.items).filter((i) => magazineOfItem(i) && (!itemName || i.name === itemName));
    const w = weapons.find((i) => (Number(i.system?.uses?.spent) || 0) > 0) ?? weapons[0];
    if (!w) { warn("No tienes ningún arma con cargador."); return null; }
    const mag = magazineOfItem(w);
    const ammo = ammoItems(actor, mag);
    const have = ammo.reduce((s, i) => s + (Number(i.system?.quantity) || 0), 0);
    const plan = V114.reloadPlan({ size: mag.size, spent: Number(w.system?.uses?.spent) || 0, ammo: have });
    if (!plan.load) { ui.notifications.info(`${w.name}: ${have ? "ya está cargada" : "no te quedan balas"}.`); return null; }
    const res = await request("reload", { actorUuid: actor.uuid, item: w.name, activation: mag.reloadActivation }).catch((err) => ({ ok: false, error: err.message }));
    if (res && res.ok === false) { warn(`${w.name}: ${res.error ?? "no se pudo recargar"}.`); return null; }
    let left = plan.load;
    for (const a of ammo) {
      if (!left) break;
      const q = Number(a.system?.quantity) || 0;
      const take = Math.min(q, left);
      await a.update({ "system.quantity": q - take }, { [MOD]: { v114: "reload" } });
      left -= take;
    }
    await w.update({ "system.uses.spent": plan.spentAfter }, { [MOD]: { v114: "reload" } });
    ui.notifications.info(`${w.name} recargada: ${mag.size - plan.spentAfter}/${mag.size} (te quedan ${plan.ammoAfter} balas).`);
    note("ammo", { pc: actor.name, item: w.name, reload: true, loaded: plan.load, magazine: `${mag.size - plan.spentAfter}/${mag.size}`, inventory: plan.ammoAfter });
    return plan;
  }

  /** Macro «Mazmorra: reportar»: el jugador avisa de un fallo del módulo antes de corregirlo a mano. */
  async function reportIssue(text = "") {
    const actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
    let msg = String(text ?? "").trim();
    if (!msg) {
      msg = await foundry.applications.api.DialogV2.prompt({ window: { title: "Reportar un fallo del módulo" }, rejectClose: false,
        content: `<p>¿Qué ha pasado? (por ejemplo: «me han paralizado sin motivo»). Después puedes corregirlo a mano.</p><input type="text" name="txt" style="width:100%" autofocus>`,
        ok: { callback: (ev, btn) => btn.form?.elements?.txt?.value ?? "" } }).catch(() => "");
    }
    if (!msg) return null;
    reportedAt = Date.now();
    await request("report", { actorUuid: actor?.uuid ?? null, text: String(msg).slice(0, 300), statuses: [...(actor?.statuses ?? [])], hp: actor?.system?.attributes?.hp?.value ?? null }).catch(() => {});
    ui.notifications.info("Gracias: queda en el registro. Ya puedes corregirlo a mano.");
    return true;
  }

  /** Macro «Mazmorra: descanso corto»: abre el descanso corto de dnd5e a tu PJ. */
  async function shortRest() {
    const actor = game.user.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? null;
    if (!actor) { warn("Selecciona tu token."); return null; }
    if (inDungeon(canvas?.scene) && game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.actor?.id === actor.id))) { warn("No puedes descansar en combate."); return null; }
    if (inDungeon(canvas?.scene)) {
      const v = V117.restAllowed({ inInstance: true, long: false, inCombat: false, shortDone: shortRestsHere(actor) });
      if (!v.ok) { warn(v.why); return null; }
      const left = 2 - shortRestsHere(actor);
      ui.notifications.info(`Descanso corto: te queda${left > 1 ? "n" : ""} ${left} en esta mazmorra (contando este).`);
    }
    return actor.shortRest?.();
  }

  /** v1.1.7 (#35): descansos cortos hechos en la escena (instancia) actual del PJ. Lo anota el ejecutor en el actor. */
  function shortRestsHere(actor) {
    const f = actor?.getFlag?.(MOD, "shortRests");
    const sceneId = tokenOfActor(actor)?.parent?.id ?? null;
    return f && sceneId && f.scene === sceneId ? Number(f.n) || 0 : 0;
  }

  /* ---------- 28: integridad (cliente: los hooks pre* solo se llaman en quien hace el cambio) ---------- */
  function pcInDungeon(actor) {
    if (!actor || actor.type !== "character" || game.user.isGM) return false;
    return inDungeon(tokenOfActor(actor)?.parent);
  }
  const inRest = (actor) => { const r = restWindow.get(actor?.id); return !!r && Date.now() < r.until; };
  const pcInCombat = (actor) => game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.actor?.id === actor?.id));
  const viaActivity = (actor) => Date.now() - (recentUse.get(actor?.id) ?? 0) < 6000;
  const SLOT_PATH = /^system\.spells\.(spell\d|pact)\.value$/;
  function integritySend(actor, ch, detail = {}) {
    try {
      if (ch?.[MOD] || detail.options?.[MOD]) return;
      // v1.1.7 (#13): un espacio gastado sin lanzamiento previo suele ser un lanzamiento cuya nota llega después (Midi
      // gasta antes). Se espera 5 s y se vuelve a mirar.
      const slotDown = ch?.doc === "actor" && ch.paths?.length && ch.paths.every((p) => SLOT_PATH.test(p))
        && ch.paths.every((p) => Number(detail.after?.[p]) < Number(detail.before?.[p]));
      if (slotDown && !ch.graceDone) {
        const spentAt = Date.now();
        // v1.1.17 (#17): con una actividad en marcha, el espacio se gasta antes de colocar el área; la nota llega al soltarla.
        const graceMs = viaActivity(actor) ? 60000 : 5000;
        const castBefore = recentCast.get(actor.id) ?? null;
        if (V117.slotChangeVerdict({ spentAt, castAt: castBefore, direction: "down", now: spentAt }) === "auto") return;
        setTimeout(() => {
          const castAt = recentCast.get(actor.id) ?? null;
          if (V117.slotChangeVerdict({ spentAt, castAt, graceMs, direction: "down", now: Date.now() }) === "auto") return;
          integritySend(actor, { ...ch, graceDone: true }, detail);
        }, graceMs + 200);
        return;
      }
      const lc = recentCast.get(actor.id);
      request("integrity", { actorUuid: actor.uuid, change: { ...ch, inRest: inRest(actor), inCombat: pcInCombat(actor), viaActivity: viaActivity(actor), recentCastMs: lc ? Date.now() - lc : null, reported: Date.now() - reportedAt < 120000 }, detail: { ...detail, options: undefined } }, 10000).catch(() => {});
    } catch (err) { /* sin red */ }
  }
  function registerIntegrityClient() {
    Hooks.on("preUpdateActor", (actor, changes, options, userId) => {
      try {
        if (userId !== game.user.id || options?.[MOD] || !pcInDungeon(actor)) return;
        const flat = foundry.utils.flattenObject(changes ?? {});
        const paths = Object.keys(flat).filter((k) => !k.startsWith("flags.") && k !== "_id" && !k.startsWith("_stats"));
        if (!paths.length) return;
        // PG: solo las subidas (bajar los propios PG no da ventaja).
        const hpPaths = paths.filter((p) => /^system\.attributes\.hp\.(value|temp|max|tempmax)$/.test(p));
        const up = hpPaths.filter((p) => Number(flat[p]) > (Number(foundry.utils.getProperty(actor, p)) || 0));
        const rest = paths.filter((p) => !hpPaths.includes(p) && !/^system\.attributes\.(death|exhaustion|inspiration|movement)/.test(p));
        const use = [...up, ...rest];
        if (!use.length) return;
        integritySend(actor, { doc: "actor", op: "update", paths: use }, { before: Object.fromEntries(use.map((p) => [p, foundry.utils.getProperty(actor, p)])), after: Object.fromEntries(use.map((p) => [p, flat[p]])) });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preUpdateItem", (item, changes, options, userId) => {
      try {
        const actor = item?.parent;
        if (userId !== game.user.id || options?.[MOD] || !pcInDungeon(actor)) return;
        const flat = foundry.utils.flattenObject(changes ?? {});
        const paths = Object.keys(flat).filter((k) => !k.startsWith("_stats") && k !== "_id");
        if (!paths.length) return;
        const spentNow = Number(item.system?.uses?.spent) || 0;
        const usesUp = "system.uses.spent" in flat && Number(flat["system.uses.spent"]) >= spentNow;
        const quantityDown = "system.quantity" in flat && Number(flat["system.quantity"]) <= (Number(item.system?.quantity) || 0);
        // Las clases (dados de golpe gastados) cuentan como descanso.
        const hdPaths = item.type === "class" && paths.some((p) => /hd\.spent|hitDiceUsed/.test(p));
        // v1.1.6 (#17): dnd5e devuelve solo los usos «por turno» (log del 04/12 18:44:47, Ataque furtivo 1→0).
        const periods = list(item.system?.uses?.recovery).map((r) => String(r?.period ?? ""));
        const turnRecovery = paths.length === 1 && "system.uses.spent" in flat && Number(flat["system.uses.spent"]) < spentNow && periods.some((x) => /^turn/i.test(x));
        // v1.1.9 (#1): gasto y devolución de usos por la propia actividad (Midi aborta el lanzamiento y devuelve el uso).
        let refund = false;
        if ("system.uses.spent" in flat) {
          const next = Number(flat["system.uses.spent"]);
          if (next > spentNow && viaActivity(actor)) Refunds.noteSpend(item.id);
          const last = Refunds.lastSpendAt(item.id);
          refund = V119.isActivityRefund({ before: spentNow, after: next, viaActivity: viaActivity(actor), sinceSpendMs: last == null ? null : Date.now() - last });
          if (refund) {
            Refunds.noteRefund(item.id);
            Hooks.callAll(`${MOD}.useRefund`, item);
          }
        }
        // v1.1.10 (#6, log del 11/12 11:09:25): un objeto que recupera los usos de otro (Uncanny Metabolism → Focus Point).
        let crossRecovery = null;
        if ("system.uses.spent" in flat && Number(flat["system.uses.spent"]) < spentNow && viaActivity(actor)) {
          const ra = recentActivity.get(actor.id);
          const v = V1110.crossItemRecovery({ itemId: item.id, identifier: item.system?.identifier ?? "", name: item.name,
            recent: ra && ra.itemId !== item.id ? ra : null, sinceMs: ra ? Date.now() - ra.at : null });
          if (v.ok) crossRecovery = v.by;
        }
        integritySend(actor, hdPaths ? { doc: "actor", op: "update", paths: ["system.attributes.hd.spent"] } : { doc: "item", op: "update", paths, usesUp, quantityDown, nameHint: item.name, turnRecovery, itemId: item.id, periods, refund, crossRecovery,
            ...("system.quantity" in flat ? { qtyBefore: Number(item.system?.quantity) || 0, qtyAfter: Number(flat["system.quantity"]) || 0 } : {}) },
          { item: item.name, before: Object.fromEntries(paths.slice(0, 6).map((p) => [p, foundry.utils.getProperty(item, p)])), after: Object.fromEntries(paths.slice(0, 6).map((p) => [p, flat[p]])) });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preCreateItem", (item, data, options, userId) => {
      try { const actor = item?.parent; if (userId === game.user.id && !options?.[MOD] && pcInDungeon(actor)) integritySend(actor, { doc: "item", op: "create", nameHint: data?.name ?? item.name }, { item: data?.name ?? item.name }); } catch (err) { /* nada */ }
    });
    // v1.1.10 (#14): objeto creado por el jugador dentro de la mazmorra (arrastrado del compendio o de otra ficha): se
    // manda con su id para que el ejecutor pueda borrarlo. Lo que crea una actividad (viaActivity) o el módulo, no.
    Hooks.on("createItem", (item, options, userId) => {
      try {
        const actor = item?.parent;
        if (userId !== game.user.id || options?.[MOD] || !pcInDungeon(actor)) return;
        integritySend(actor, { doc: "item", op: "created", itemId: item.id, nameHint: item.name, qty: Number(item.system?.quantity) || 1 }, { item: item.name });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preDeleteItem", (item, options, userId) => {
      try {
        const actor = item?.parent;
        if (userId !== game.user.id || options?.[MOD] || !pcInDungeon(actor)) return;
        const consumed = item.type === "consumable" && (Number(item.system?.quantity) || 0) <= 1 && viaActivity(actor);
        integritySend(actor, { doc: "item", op: "delete", consumed }, { item: item.name });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preDeleteActiveEffect", (effect, options, userId) => {
      try {
        const actor = effect?.parent;
        if (userId !== game.user.id || options?.[MOD] || actor?.documentName !== "Actor" || !pcInDungeon(actor)) return;
        const st = [...(effect.statuses ?? [])];
        const ownConc = st.includes("concentrating");
        const hostileOrigin = !!effect.origin && originActorIdOf(effect) !== actor.id;
        if (!st.length && !hostileOrigin) return;
        integritySend(actor, { doc: "effect", op: "delete", statuses: st, hostileOrigin, ownConcentration: ownConc }, { effect: effect.name });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preCreateActiveEffect", (effect, data, options, userId) => {
      try {
        const actor = effect?.parent;
        if (userId !== game.user.id || options?.[MOD] || actor?.documentName !== "Actor" || !pcInDungeon(actor)) return;
        const changes = list(data?.changes ?? data?.system?.changes ?? effect.changes);
        if (!changes.length || viaActivity(actor)) return;
        // v1.1.6 (#17): Escudo de fe creado por Midi (origen = un objeto del propio PJ) no es sospechoso.
        const ownOrigin = !!effect.origin && (originActorIdOf(effect) === actor.id || String(effect.origin).startsWith(actor.uuid));
        integritySend(actor, { doc: "effect", op: "create", fromActivity: false, ownOrigin, statuses: [...(effect.statuses ?? data?.statuses ?? [])] }, { effect: data?.name ?? effect.name, changes: changes.slice(0, 4).map((c) => `${c.key} ${c.value}`) });
      } catch (err) { /* nada */ }
    });
    Hooks.on("preUpdateCombatant", (cbt, changes, options, userId) => {
      try {
        if (userId !== game.user.id || game.user.isGM || !("initiative" in (changes ?? {})) || cbt.initiative === null || cbt.initiative === undefined) return;
        if (!cbt.parent?.getFlag?.(MOD, "encounter") || !cbt.actor || cbt.actor.type !== "character") return;
        request("integrity", { actorUuid: cbt.actor.uuid, change: { doc: "initiative" }, detail: { before: cbt.initiative, after: changes.initiative } }, 10000).catch(() => {});
      } catch (err) { /* nada */ }
    });
    // Descansos (dnd5e 6). v1.1.7 (#35, decisión del 08/12): en la mazmorra, como mucho 2 cortos y ningún largo; fuera,
    // sin límite. Se cancela el descanso (los hooks pre* de dnd5e aceptan false), se avisa y se registra.
    const restStart = (actor, long) => {
      if (!pcInDungeon(actor) || !actor.isOwner) return;
      const verdict = V117.restAllowed({ inInstance: true, long, inCombat: pcInCombat(actor), shortDone: shortRestsHere(actor) });
      if (!verdict.ok) {
        warn(verdict.why);
        request("rest", { actorUuid: actor.uuid, phase: "denied", long, why: verdict.why }).catch(() => {});
        return false;
      }
      restWindow.set(actor.id, { long, until: Date.now() + 10 * 60 * 1000 });
      request("rest", { actorUuid: actor.uuid, phase: "start", long, hp: actor.system?.attributes?.hp?.value ?? null }).catch(() => {});
    };
    Hooks.on("dnd5e.preShortRest", (actor) => restStart(actor, false));
    Hooks.on("dnd5e.preLongRest", (actor) => restStart(actor, true));
    Hooks.on("dnd5e.restCompleted", (actor, result, config) => {
      try {
        if (!pcInDungeon(actor) || !actor.isOwner) return;
        const long = !!(result?.longRest ?? config?.type === "long");
        const r = restWindow.get(actor.id);
        if (r) r.until = Date.now() + 5000;
        request("rest", { actorUuid: actor.uuid, phase: "end", long, dhp: result?.dhp ?? null, dhd: result?.dhd ?? null, hp: actor.system?.attributes?.hp?.value ?? null }).catch(() => {});
      } catch (err) { /* nada */ }
    });
    const onHitDie = (roll, data) => {
      try {
        const actor = data?.subject ?? data?.actor ?? null;
        if (!pcInDungeon(actor) || !actor.isOwner) return;
        request("rest", { actorUuid: actor.uuid, phase: "hit-die", inRest: inRest(actor), total: Number(roll?.total ?? roll?.[0]?.total) || null }).catch(() => {});
      } catch (err) { /* nada */ }
    };
    Hooks.on("dnd5e.rollHitDieV2", onHitDie);
  }

  /* ---------- 11 y 14: efectos (en el cliente que los crea: el ejecutor con Midi y el plan B) ---------- */
  const condBlocked = new Map(); // targetActorId → { data, at, item }
  function onPreCreateEffect(effect, data, options) {
    try {
      if (options?.[MOD]) return undefined;
      const actor = effect?.parent;
      if (actor?.documentName !== "Actor" || effect.transfer) return undefined;
      const tok = tokenOfActor(actor, null) ?? ctx.tokensOfActor(actor)?.[0];
      if (!inDungeon(tok?.parent)) return undefined;
      const name = data?.name ?? effect.name ?? "";
      const origin = data?.origin ?? effect.origin ?? null;
      const statuses = [...(data?.statuses ?? effect.statuses ?? [])];
      // 14: efecto con condición en el texto del ataque de una criatura (solo si el objetivo queda a 0 PG…).
      const src = origin ? originItemOf({ origin }) : null;
      if (src && src.parent?.type !== "character") {
        const cond = V114.riderConditionOf(textOf(src));
        if (cond) {
          const hp = Number(actor.system?.attributes?.hp?.value);
          if (!V114.riderConditionMet(cond, { hp, size: actor.system?.traits?.size ?? null })) {
            const copy = foundry.utils.deepClone(data ?? effect.toObject());
            delete copy._id;
            condBlocked.set(actor.id, { data: copy, at: Date.now(), item: src.name, cond });
            report({ type: "ai-riders", target: actor.name, item: src.name, effect: name, skipped: `condición no cumplida (${cond.kind === "zeroHp" ? `objetivo a ${hp} PG` : `tamaño ${actor.system?.traits?.size ?? "?"}`})`, via: "efecto" });
            return false;
          }
        }
      }
      // 11: el mismo efecto (nombre y origen) dos veces en menos de 2 s, o una maestría no apilable (Debilitar).
      if (!statuses.includes("concentrating") && origin && !V114.looksAlternative(name)) {
        const mastery = /\b(sap|sapped|debilitad[oa]?|debilitar|vex|hostigad[oa]?|slow|ralentizad[oa]?)\b/i.test(name);
        const existing = list(actor.effects).map((e) => ({ id: e.id, name: e.name, origin: e.origin, createdAt: e._stats?.createdTime ?? 0 }));
        const d = V114.effectDuplicate({ name, origin, existing, mastery });
        if (d.duplicate) {
          report({ type: mastery ? "mastery-refresh" : "effect-dedup", actor: actor.name, effect: name, origin, why: d.why, by: game.user?.name ?? null });
          return false;
        }
      }
    } catch (err) { console.warn(`${MOD} | v1.1.4 preCreateActiveEffect`, err); }
    return undefined;
  }

  /* ---------- registro del cliente ---------- */
  function clientInit(net) {
    netRef = net ?? netRef;
    Hooks.on("preCreateActiveEffect", (effect, data, options) => onPreCreateEffect(effect, data, options));
    if (game.user.isGM) return; // el resto es del navegador de los jugadores
    Hooks.on("dnd5e.preUseActivity", (activity, usage) => onPreUse(activity, usage));
    // v1.1.16 (#6, log del 16/12 18:40:00): entre usar un rasgo y que gaste o recupere puede haber una ventana abierta. El
    // plazo cuenta desde aquí: Uncanny Metabolism tardó más de 1,5 s y se revirtió el punto que devolvía.
    Hooks.on("dnd5e.preActivityConsumption", (activity) => {
      const id = (activity?.actor ?? itemOf(activity)?.actor)?.id, ra = recentActivity.get(id);
      if (!ra || ra.itemId !== (itemOf(activity)?.id ?? null)) return;
      ra.at = Date.now();
      recentUse.set(id, ra.at);
    });
    const midi = !!ctx.combatApi?.()?.useMidi?.(); // v1.1.15: solo si Midi resuelve (no desviado)
    // Resultado del ataque (sin Midi: contra la CA; con Midi: los objetivos impactados del workflow).
    Hooks.on("dnd5e.rollAttackV2", (rolls, data) => {
      try {
        const act = data?.subject;
        const item = itemOf(act);
        const actor = act?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character") return;
        keepAmmo(actor, data);
        if (midi) return;
        const r = rolls?.[0];
        const targets = [...(game.user.targets ?? [])].map((t) => t.document).filter(Boolean);
        const hit = new Map(targets.map((t) => [t.id, !!r && !r.isFumble && (!!r.isCritical || r.total >= (Number(t.actor?.system?.attributes?.ac?.value) || 99))]));
        const am = Number(r?.options?.advantageMode ?? 0);
        onClientAttack({ actor, item, targets, hit, crit: !!r?.isCritical, advMode: V116.rollAdvMode({ formula: r?.formula ?? "", advantageMode: am }) ?? "normal",
          rangeType: act?.attack?.type?.value ?? null, attackMode: r?.options?.attackMode ?? data?.attackMode ?? null, activityUuid: act?.uuid ?? null, total: r?.total ?? null }).catch?.(() => {});
      } catch (err) { /* nada */ }
    });
    // v1.1.19 (#2): el daño extra se da por sumado cuando el uso sigue adelante, no al pedirlo.
    Hooks.on("dnd5e.postUseActivity", (activity) => {
      const p = pendingRider.get(activity?.uuid), actor = p ? game.actors.get(p.actorId) ?? activity.actor ?? itemOf(activity)?.actor : null;
      if (actor && !p.spent) { p.spent = true; spendRider(actor, p.entry, p.rule); }
    });
    if (midi) {
      Hooks.on("midi-qol.AttackRollComplete", (wf) => {
        try {
          const actor = wf?.actor;
          if (!actor?.isOwner || actor.type !== "character") return;
          const targets = docsOf(wf.targets);
          const hits = new Set(docsOf(wf.hitTargets).map((t) => t.id));
          // v1.1.5 (#4): modo de la tirada de Midi (2d20kh / 2d20kl); si no está, las marcas del workflow.
          // v1.1.6 (#7): primero la fórmula real (Midi pone 2d20kh sin tocar advantageMode); luego advantageMode; luego el workflow.
          const am = Number(wf.attackRoll?.options?.advantageMode ?? NaN);
          const advMode = V116.rollAdvMode({ formula: wf.attackRoll?.formula ?? "", d20: null, advantageMode: Number.isFinite(am) && am !== 0 ? am : null })
            ?? (wf.advantage && !wf.disadvantage ? "ventaja" : wf.disadvantage && !wf.advantage ? "desventaja" : Number.isFinite(am) ? "normal" : "normal");
          onClientAttack({ actor, item: itemOf(wf.activity) ?? wf.item, targets, hit: new Map(targets.map((t) => [t.id, hits.has(t.id)])), crit: !!wf.isCritical,
            advMode, rangeType: wf.activity?.attack?.type?.value ?? null, attackMode: wf.attackRoll?.options?.attackMode ?? wf.attackMode ?? null }).catch?.(() => {});
        } catch (err) { /* nada */ }
      });
      Hooks.on("midi-qol.DamageRollComplete", async (wf) => {
        try {
          if (!wf?.activity?.uuid || !zeroDamage.has(wf.activity.uuid)) return;
          zeroDamage.delete(wf.activity.uuid);
          const R = CONFIG.Dice?.DamageRoll ?? Roll;
          const out = [];
          for (const r of list(wf.damageRolls)) { const nr = new R("0", {}, { ...(r.options ?? {}) }); await nr.evaluate(); out.push(nr); }
          if (typeof wf.setDamageRolls === "function" && out.length) await wf.setDamageRolls(out);
        } catch (err) { console.warn(`${MOD} | v1.1.4 dado de la maniobra`, err); }
      });
    }
    // v1.1.5 (#4): el daño acompañante "del tipo del arma" (Ataque furtivo, Asesino de colosos, maniobras) usa el tipo del
    // arma del último ataque al objetivo (log del 04/12, 11:39:40: el furtivo de una daga salió contundente).
    Hooks.on("dnd5e.preRollDamageV2", (config, dialog) => {
      try {
        const act = config?.subject;
        const item = itemOf(act);
        const actor = act?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character" || !inDungeon(canvas?.scene)) return;
        const rule = V114.riderDamageRule({ identifier: item?.system?.identifier ?? "", name: item?.name ?? "", originalName: originalName(item), text: textOf(item), itemType: item?.type ?? "" });
        if (rule?.damageType !== "weapon") return;
        // v1.1.17 (#10): Assassinate: en la primera ronda, el furtivo suma el nivel de pícaro (no se dobla con un crítico).
        const combat = rule.id === "sneak-attack" && hasAssassinate(actor) ? ctx.combatOfToken(tokenOfActor(actor)) : null;
        const extra = V1117.assassinDamage({ has: !!combat?.started, round: combat?.round, rogueLevel: classLevel(actor, "rogue") });
        if (extra && config.rolls?.[0] && !config.rolls[0].options?.dgAssassin) {
          config.rolls[0].parts = [...(config.rolls[0].parts ?? []), String(extra)];
          config.rolls[0].options = { ...(config.rolls[0].options ?? {}), dgAssassin: true };
        }
        const t = [...(game.user?.targets ?? [])][0]?.document;
        const es = t ? turnHits.get(`${actor.id}|${t.id}`) ?? [] : [];
        const type = (pendingRider.get(act?.uuid)?.entry ?? es.findLast((e) => e.hit) ?? es.at(-1))?.damageType ?? null;
        if (!type) return;
        for (const r of config.rolls ?? []) {
          r.options ??= {};
          if (Array.isArray(r.options.types) && !r.options.types.includes(type)) r.options.types = [...r.options.types, type];
          r.options.type = type;
        }
        if (dialog && typeof dialog === "object") dialog.configure = false; // v1.1.16 (#2): el tipo ya se sabe: nada que elegir
      } catch (err) { /* nada */ }
    });
    // 13: lanzamientos de los PJ (también los que no tienen ataque ni salvación) y conjuros desde objetos (varitas).
    Hooks.on("dnd5e.postUseActivity", (activity, usage) => {
      try {
        const item = itemOf(activity);
        const actor = activity?.actor ?? item?.actor;
        if (!actor?.isOwner || actor.type !== "character" || item?.type !== "spell" || !inDungeon(canvas?.scene)) return;
        recentCast.set(actor.id, Date.now());
        const from = item.flags?.dnd5e?.cachedFor ? actor.items.get(String(item.flags.dnd5e.cachedFor).match(/Item\.([^.]+)/)?.[1])?.name ?? "objeto" : null;
        // v1.1.6 (#20): nivel real (el del espacio gastado al subir de nivel).
        const slotKey = String(usage?.spell?.slot ?? "");
        const slotLvl = /^spell(\d)$/.exec(slotKey)?.[1] ?? (slotKey === "pact" ? actor.system?.spells?.pact?.level : null) ?? item.system?.castLevel ?? null;
        const base = Number(item.system?.level) || 0;
        // v1.1.7 (#7): `slot` solo si gasta un espacio de conjuro; desde una varita u objeto, `charges` con el objeto.
        const consumesSlot = !from && base >= 1 && !!slotKey && usage?.consume?.spellSlot !== false && activity?.consumption?.spellSlot !== false;
        const lab = V117.castSlotLabel({ itemType: "spell", level: base, consumesSlot, slotKey: slotKey || null, fromItem: from });
        note("pc-cast", { pc: actor.name, spell: item.name, level: V116.castLevel({ base, slot: slotLvl }), baseLevel: base, slot: lab.slot, charges: lab.charges, activity: activity.name ?? activity.type, from,
          targets: [...(game.user.targets ?? [])].map((t) => t.name), concentration: !!(activity.duration?.concentration ?? item.system?.duration?.concentration) });
        if (lab.slot) Hooks.callAll(`${MOD}.pcCastSlot`, { activity, actorId: actor.id, slot: lab.slot, at: Date.now() }); // v1.1.10 (#8)
      } catch (err) { /* nada */ }
    });
    registerIntegrityClient();
  }

  /* =================================================================================================================
   *                                                  EJECUTOR
   * ================================================================================================================= */

  const execHits = new Map(); // `${attackerId}|${targetId}` → { hit, crit, turnKey, at }
  const feints = new Map(); // `${attackerTokId}|${targetTokId}` → { formula, turnKey, item, pc }
  const curseUsed = new Set(); // `${turnKey}|${attackerId}`
  const healConfirm = new Map(); // actorId → { at, targets }
  const concGuard = new Map(); // actorId → ms hasta el que la concentración la decide el módulo
  const zones = new Map(); // regionId → zona
  const zoneSaved = new Set(); // `${turnKey}|${regionId}|${tokenId}`
  const concStarts = new Map(); // actorId → { itemId, at }
  const restored = new Set();
  const announced = new Map();
  const restState = new Map(); // actorId → { long, at }

  /* ---------- 5, 6, 25, 27: un ataque de un PJ (op pc-roll, con y sin Midi) ---------- */
  async function onPcAttack({ attacker, target, hit, crit, data }) {
    if (!isExec() || !attacker || !target) return;
    if (hit && await ctx.wasParried?.(attacker, target)) hit = crit = false; // v1.1.15: Parada cuenta también para las maniobras
    const tk = turnKeyOf(attacker);
    execHits.set(`${attacker.id}|${target.id}`, { hit, crit, turnKey: tk, at: Date.now() });
    // 5: atacar termina el Escondido (después de usar su ventaja) y desvela la posición al atacado y a su combate.
    const wasHidden = !!attacker.actor?.statuses?.has?.("hiding");
    if (wasHidden) await ctx.endStealth(attacker, "ataca", { execId: data?.execId ?? null }).catch(() => {});
    if (!ctx.isPC(target) && (wasHidden || !ctx.canSee(target.parent, target, attacker)?.seen)) {
      const c = ctx.combatOfToken(target);
      const npcs = c ? c.combatants.map((x) => target.parent.tokens.get(x.tokenId)).filter((t) => t && !ctx.isPC(t)) : [target];
      for (const n of npcs) ctx.rememberAttacker?.(n, attacker);
      await ctx.addEvent({ type: "ai-seek-memory", pc: attacker.name, npcs: npcs.map((n) => n.name), note: "posición recordada: casilla desde la que atacó" });
    }
    // 27: Feinting Attack: el dado va al daño de este ataque si impacta (una vez).
    const fk = `${attacker.id}|${target.id}`;
    const f = feints.get(fk);
    if (f && f.turnKey === tk) {
      feints.delete(fk);
      if (hit) {
        const roll = await new Roll(crit ? `${f.formula}+${f.formula}` : f.formula).evaluate();
        const item = attacker.actor?.items?.get?.(data?.itemId ?? "");
        const type = (item?.system?.damage?.base?.types?.first?.() ?? [...(item?.system?.damage?.base?.types ?? [])][0]) ?? "slashing";
        const before = ctx.hpOf(target).value;
        await target.actor.applyDamage([{ value: roll.total, type, properties: new Set() }]);
        await ctx.addEvent({ type: "pc-maneuver", pc: attacker.name, maneuver: "feinting-attack", target: target.name, die: `${roll.formula} = ${roll.total}`, damageType: type, hp: `${before} → ${ctx.hpOf(target).value}`, linked: data?.execId ?? null });
        await ctx.say(target.parent, `<p><i>${esc(attacker.name)}: Finta → +${roll.total} de daño a ${esc(target.name)}.</i></p>`);
        if (!ctx.isAlive(target)) { await ctx.markDefeated(target); const c = ctx.combatOfToken(target); if (c) await ctx.checkCombatEnd(c, "maniobra"); }
      } else await ctx.addEvent({ type: "pc-maneuver", pc: attacker.name, maneuver: "feinting-attack", target: target.name, result: "el ataque falla: el dado se pierde" });
    }
  }

  /* ---------- 3: curaciones de un PJ (red de seguridad) ---------- */
  async function onPcHeal({ attacker, targets, before }) {
    if (!isExec()) return;
    const conf = healConfirm.get(attacker?.actor?.id);
    for (const { t, hp } of before ?? []) {
      if (!hostileTok(t) || !inModuleCombat(t)) continue;
      if (conf && Date.now() - conf.at < 60000 && conf.targets.includes(t.uuid)) continue;
      // v1.1.7 (#11): Midi puede aplicar la curación más tarde que 3 s (log del 04/12: la serpiente pasó de 6 a 11 después
      // de la comprobación). Se mira a los 3, 8 y 15 s; se deshace una sola vez.
      let done = false;
      const check = async () => {
        if (done) return;
        const now = ctx.hpOf(t).value;
        if (now === null || hp === null || now <= hp) return;
        done = true;
        await t.actor.update({ "system.attributes.hp.value": hp }, { [MOD]: { v114: "heal-revert" } }).catch(() => {});
        await ctx.addEvent({ type: "pc-heal-reverted", pc: attacker.name, target: t.name, hp: `${now} → ${hp}`, why: "curación a un hostil sin confirmar" });
        await ctx.say(t.parent, `<p><i>${esc(attacker.name)} no puede curar a ${esc(t.name)} (hostil): se deshace la curación.</i></p>`);
      };
      for (const ms of [3000, 8000, 15000]) setTimeout(() => { check().catch(() => {}); }, ms);
    }
  }

  /* ---------- 18, 30, 14: tras un impacto de la IA a un PJ ---------- */
  async function afterNpcHit({ scene, attacker, target, activity, before, after, raw, lost = null, melee, via }) {
    if (!isExec() || !ctx.isPC(target) || !target.actor) return;
    const actor = target.actor;
    // 14 (Midi): el efecto condicionado bloqueado al crearse se aplica si ahora sí se cumple la condición.
    const cb = condBlocked.get(actor.id);
    if (cb && Date.now() - cb.at < 15000 && V114.riderConditionMet(cb.cond, { hp: Number(actor.system?.attributes?.hp?.value), size: actor.system?.traits?.size ?? null })) {
      condBlocked.delete(actor.id);
      await actor.createEmbeddedDocuments("ActiveEffect", [cb.data], { [MOD]: { v114: "condition-met" } }).catch(() => {});
      if (cb.cond.kind === "zeroHp") await actor.setFlag(MOD, "stable", true).catch(() => {});
      await ctx.addEvent({ type: "ai-riders", npc: attacker.name, target: target.name, item: cb.item, notes: [`condición cumplida (0 PG): ${cb.data.name}`, "estable"], via });
    }
    // 30: Curse Magic.
    await curseMagic({ attacker, target }).catch((err) => ctx.addEvent({ type: "error", where: "curse-magic", msg: err.message }));
    // 18: concentración.
    const loss = Number(lost) || Math.max(0, (Number(before) || 0) - (Number(after) || 0)) || Number(raw) || 0; // v1.1.18 (#11): con lo absorbido por los PG temporales
    concHeld.delete(actor.id);
    await askConcentration({ scene, attacker, target, loss, after, via });
  }

  /* v1.1.15: un solo sitio pide la salvación de concentración de un PJ, venga de donde venga el daño (ataque, aliento, conjuro, área de
   * otro PJ, veneno, reacción…). `silenceConcentration` (combat/engine.mjs) calla a dnd5e y a Midi. Los ataques de la IA la piden al
   * terminar el ataque (afterNpcHit) y la esperan; mientras tanto el actor está «retenido» para no pedirla dos veces. */
  const concHeld = new Set();
  const holdConcentration = (actor) => { if (actor?.id) concHeld.add(actor.id); };
  const releaseConcentration = (actor) => concHeld.delete(actor?.id);
  async function onHpLoss(actor, options) {
    const prev = options?.[MOD]?.hpBefore;
    if (!isExec() || !prev || actor?.type !== "character" || concHeld.has(actor.id) || ctx.combatApi()?.useMidi?.()) return;
    const hp = actor.system?.attributes?.hp ?? {};
    const loss = (prev.value - (Number(hp.value) || 0)) + (prev.temp - (Number(hp.temp) || 0));
    const target = ctx.tokensOfActor(actor)?.[0];
    if (loss > 0 && target) await askConcentration({ scene: target.parent, attacker: null, target, loss, after: hp.value, via: "daño" });
  }

  /** v1.1.18 (#11): dos golpes seguidos → dos ventanas, una detrás de otra. */
  const concQueue = new Map(); // actorId → promesa de la última
  function askConcentration(o) {
    const id = o.target.actor?.id, next = (concQueue.get(id) ?? Promise.resolve()).catch(() => {}).then(() => askConcentrationNow(o));
    concQueue.set(id, next);
    return next.finally(() => { if (concQueue.get(id) === next) concQueue.delete(id); });
  }
  async function askConcentrationNow({ scene, attacker, target, loss, after, via }) {
    const actor = target.actor;
    if (!(loss > 0)) return;
    const conc = concentrationsOf(actor);
    if (!conc.length) return;
    const spell = conc[0].item?.name ?? conc[0].effect.name;
    if ((Number(after) || 0) <= 0) {
      for (const c of conc) await actor.deleteEmbeddedDocuments("ActiveEffect", [c.effect.id], { [MOD]: { v114: "concentration", why: "0 PG" } }).catch(() => {}); // v1.1.15: si dnd5e ya la quitó, no pasa nada
      await ctx.addEvent({ type: "concentration-lost", pc: target.name, spell, why: "0 PG (sin salvación)" });
      return;
    }
    const dc = V114.concentrationDc(loss);
    // v1.1.7 (backlog 1.1.7 #17, decisión del usuario 08/12): primero Midi. Si el daño es de un flujo de Midi y Midi (o
    // dnd5e) pide la salvación de concentración, el módulo no la pide: solo anota el resultado. Si en unos segundos no hay
    // rastro de la de Midi, la pide el módulo (feedback del 05/12: salían dos salvaciones por golpe).
    const midiActive = !!ctx.combatApi?.()?.useMidi?.(); // v1.1.15
    // v1.1.12 (#4, decisión del usuario 16/12): con Midi activo y el daño de un flujo de Midi, la salvación es SIEMPRE de
    // Midi; el módulo no pregunta (log del 14/12: con el ejecutor congelado, la tirada de Midi llegó tarde y el módulo
    // abrió otra ventana: dos salvaciones por el mismo daño). Solo anota el resultado.
    if (via === "midi" && midiActive) {
      const seen = await waitConcentrationMessage(actor.id, 1500);
      await ctx.addEvent({ type: "concentration-delegated", pc: target.name, spell, dc, via: "midi", why: seen ? "Midi ya tiró la salvación" : "el daño es de Midi: la salvación es suya (no se pregunta)" });
      watchConcentrationOutcome({ actor, target, spell, dc, scene });
      return;
    }
    const timeoutMs = (Number(S("pcSaveTimeoutSec", 30)) || 30) * 1000;
    concGuard.set(actor.id, Date.now() + timeoutMs + 10000);
    const api = ctx.combatApi();
    const res = api?.rollPcSave ? await api.rollPcSave(actor, target, { ability: "con", dc, what: `concentración en ${spell} (${loss} de daño)`, source: attacker, concentration: true }) : null;
    const total = res?.total ?? null;
    if (total !== null && total < dc) {
      for (const c of concentrationsOf(actor)) await actor.deleteEmbeddedDocuments("ActiveEffect", [c.effect.id], { [MOD]: { v114: "concentration", why: "salvación de concentración fallada" } }).catch(() => {});
      await ctx.addEvent({ type: "concentration-lost", pc: target.name, spell, dc, total, by: res?.by ?? null, timedOut: res?.by === "plazo", via });
      await ctx.say(scene, `<p><i>${esc(target.name)} pierde la concentración en ${esc(spell)} (Con ${total} vs CD ${dc}).</i></p>`);
    } else {
      await ctx.addEvent({ type: "concentration-kept", pc: target.name, spell, dc, total, by: res?.by ?? null, timedOut: res?.by === "plazo", via });
      if (total !== null) await ctx.say(scene, `<p><i>${esc(target.name)} mantiene la concentración en ${esc(spell)} (Con ${total} vs CD ${dc}).</i></p>`);
    }
    concGuard.delete(actor.id);
  }

  /* ---------- v1.1.7 (#17): rastro de la salvación de concentración de Midi o dnd5e ---------- */
  const concMsgAt = new Map(); // actorId → ms del último mensaje de salvación de concentración
  const concRollTotal = new Map(); // actorId → { total, at }
  function noteConcentrationMessage(msg) {
    try {
      const actorId = msg?.speaker?.actor ?? null;
      const roll = msg?.flags?.dnd5e?.roll ?? {};
      const text = `${msg?.flavor ?? ""} ${msg?.content ?? ""} ${roll.type ?? ""}`;
      const isConc = roll.type === "concentration" || /concentra/i.test(text);
      if (!isConc) return;
      const ids = new Set([actorId].filter(Boolean));
      for (const t of list(msg?.flags?.["midi-qol"]?.targetUuids ?? [])) { const m = String(t).match(/Actor\.([^.]+)/); if (m) ids.add(m[1]); }
      for (const id of ids) {
        concMsgAt.set(id, Date.now());
        const total = msg?.rolls?.[0]?.total;
        if (Number.isFinite(Number(total))) concRollTotal.set(id, { total: Number(total), at: Date.now() });
      }
    } catch (err) { /* nada */ }
  }
  async function waitConcentrationMessage(actorId, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const at = concMsgAt.get(actorId);
      if (at && at >= t0 - 1500) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    const at = concMsgAt.get(actorId);
    return !!(at && at >= t0 - 1500);
  }
  /** La salvación la lleva Midi: se anota si la concentración se pierde (el efecto desaparece) o se mantiene. */
  function watchConcentrationOutcome({ actor, target, spell, dc, scene }) {
    const t0 = Date.now();
    const limit = ((Number(S("pcSaveTimeoutSec", 30)) || 30) + 15) * 1000;
    const tick = async () => {
      try {
        const alive = concentrationsOf(actor).length > 0;
        const r = concRollTotal.get(actor.id);
        const total = r && r.at >= t0 - 1500 ? r.total : null;
        if (!alive) return void await ctx.addEvent({ type: "concentration-lost", pc: target.name, spell, dc, total, by: "midi", via: "midi" });
        if (total !== null && total >= dc) return void await ctx.addEvent({ type: "concentration-kept", pc: target.name, spell, dc, total, by: "midi", via: "midi" });
        if (Date.now() - t0 > limit) return void await ctx.addEvent({ type: "concentration-kept", pc: target.name, spell, dc, total, by: "midi", via: "midi", note: "sin tirada vista: la concentración sigue" });
        setTimeout(tick, 1000);
      } catch (err) { /* nada */ }
    };
    setTimeout(tick, 1000);
  }

  async function curseMagic({ attacker, target }) {
    const pc = target.actor;
    const items = list(pc.items).map((i) => ({ identifier: i.system?.identifier ?? "", name: `${i.name} ${originalName(i)}`, text: textOf(i) }));
    if (!V114.hasCurseMagic(items)) return;
    // v1.1.7 (backlog 1.1.7 #25): la marca de Hex en el hostil tiene como origen la concentración del PJ, no el objeto
    // (dnd5e 6). Con la comprobación de la 1.1.4 Curse Magic no se aplicaba nunca. Se usa la de las marcas (#10).
    const hexItems = list(pc.items).filter((i) => i.type === "spell" && isMarkSpell(i) && /\bhex\b|maleficio/i.test(`${i.name} ${i.system?.identifier ?? ""} ${originalName(i)}`));
    const cursed = hexItems.some((it) => markActiveOn(pc, attacker, it));
    const tk = turnKeyOf(attacker);
    const k = `${tk}|${attacker.id}`;
    const prof = Number(pc.system?.attributes?.prof) || 2;
    const dmg = V114.curseMagicDamage({ prof, cursed, hit: true, usedThisTurn: curseUsed.has(k) });
    if (!dmg) return;
    curseUsed.add(k);
    const before = ctx.hpOf(attacker).value;
    await attacker.actor.applyDamage([{ value: dmg, type: "psychic", properties: new Set() }]);
    await ctx.addEvent({ type: "pc-passive-damage", pc: target.name, feature: "Curse Magic", target: attacker.name, damage: dmg, damageType: "psychic", hp: `${before} → ${ctx.hpOf(attacker).value}` });
    await ctx.say(target.parent, `<p><i>Curse Magic: ${esc(attacker.name)} (maldito por ${esc(target.name)}) recibe ${dmg} de daño psíquico.</i></p>`);
    if (!ctx.isAlive(attacker)) { await ctx.markDefeated(attacker); const c = ctx.combatOfToken(attacker); if (c) await ctx.checkCombatEnd(c, "curse-magic"); }
  }

  /* ---------- 27: Desmoralizado (daño de la IA) ---------- */
  async function npcDamageMods({ attacker, target, melee, damages }) {
    const d = attacker?.getFlag?.(MOD, "demoralized");
    if (!d) return { mods: [] };
    const total = damages.reduce((s, x) => s + (Number(x.value) || 0), 0);
    const r = V114.demoralizedDamage({ damage: total, reduce: Number(d.n) || 0, melee, targetIsSource: target?.id === d.sourceId });
    if (!r.spend) return { mods: [] };
    let cut = total - r.damage;
    for (const x of damages) { const c = Math.min(cut, Number(x.value) || 0); x.value -= c; cut -= c; if (!cut) break; }
    await attacker.unsetFlag(MOD, "demoralized").catch(() => {});
    await ctx.addEvent({ type: "ai-demoralized", npc: attacker.name, target: target.name, reduce: d.n, from: total, to: r.damage, source: d.source });
    return { mods: [`Desmoralizado −${d.n}`] };
  }

  /* ---------- 7 y 27: ventaja y desventaja de la IA ---------- */
  const packCache = new Map();
  function edgeMods(attacker, target) {
    const out = { advantage: false, disadvantage: false, why: [] };
    try {
      if (!attacker?.actor || ctx.isPC(attacker)) return out;
      let pack = packCache.get(attacker.actor.id);
      if (pack === undefined) {
        const midiAdv = !!attacker.actor.flags?.["midi-qol"]?.advantage?.attack?.all;
        pack = !midiAdv && V114.hasPackTactics(list(attacker.actor.items).map((i) => ({ identifier: i.system?.identifier ?? "", name: `${i.name} ${originalName(i)}`, text: textOf(i) })));
        packCache.set(attacker.actor.id, pack);
      }
      if (pack && target) {
        const sc = target.parent;
        const allies = sc.tokens.filter((t) => t.id !== attacker.id && t.actor && !ctx.isPC(t) && t.disposition === attacker.disposition && ctx.isAlive(t) && !t.hidden)
          .map((t) => ({ name: t.name, distToTargetFt: ctx.tokenDistFt(sc, t, target), incapacitated: INCAP.some((s) => t.actor?.statuses?.has?.(s)) }));
        const e = V114.packTacticsEdge(allies);
        if (e.advantage) { out.advantage = true; out.why.push(e.why); }
      }
      const g = attacker.getFlag?.(MOD, "goaded");
      if (g && target && target.id !== g.sourceId) { out.disadvantage = true; out.why.push(`provocado por ${g.source}`); }
    } catch (err) { /* nada */ }
    return out;
  }

  /* ---------- 1: zonas de conjuro ---------- */
  function zoneOfRegion(region) {
    // Datos: un uuid de actor/objeto en los flags de la región (dnd5e guarda el origen de la plantilla).
    let actorId = null, itemId = null;
    const walk = (o, depth = 0) => {
      if (!o || depth > 4 || itemId) return;
      for (const v of Object.values(o)) {
        if (typeof v === "string") { const m = v.match(/Actor\.([^.]+)\.Item\.([^.]+)/); if (m) { actorId = m[1]; itemId = m[2]; return; } }
        else if (typeof v === "object") walk(v, depth + 1);
      }
    };
    walk(region.flags ?? {});
    let actor = actorId ? game.actors.get(actorId) : null;
    // Si no: la concentración que acaba de empezar un PJ de la escena (log 1: Web desde una varita, el mismo segundo).
    if (!itemId) {
      for (const [aid, c] of concStarts) if (Date.now() - c.at < 5000 && region.parent?.tokens?.some?.((t) => t.actor?.id === aid)) { actorId = aid; itemId = c.itemId; actor = game.actors.get(aid) ?? region.parent.tokens.find((t) => t.actor?.id === aid)?.actor; }
    }
    const item = actor?.items?.get?.(itemId) ?? null;
    if (!item || actor?.type !== "character") return null;
    if (isSpiritGuardians(item)) return null; // v1.1.7 (#22): emanación que sigue al clérigo (combat/v117.mjs), no la región
    const rule = V114.zoneRuleOf({ identifier: item.system?.identifier ?? "", name: originalName(item) || item.name, text: textOf(item) });
    if (!rule) {
      const conc = !!(item.system?.properties?.has?.("concentration") || item.system?.duration?.concentration);
      if (conc) ctx.addEvent({ type: "zone-unsupported", pc: actor.name, spell: item.name, why: "zona de concentración sin regla (ni tabla ni texto)" }).catch?.(() => {});
      return null;
    }
    const sav = list(item.system?.activities).find((a) => a.type === "save");
    const dc = (sav ? saveDcOf(sav, { actor, item }).dc : null) || Number(actor.system?.attributes?.spell?.dc) || 13; // v1.1.13
    return { regionId: region.id, sceneId: region.parent?.id, rule, dc, ability: rule.save?.ability ?? null, sourceActorId: actor.id, source: actor.name, spell: item.name, itemId: item.id };
  }
  const zoneTokens = (zone) => { const sc = game.scenes.get(zone.sceneId); const r = sc?.regions?.get(zone.regionId); return r ? sc.tokens.filter((t) => t.actor && ctx.tokenInRegion(t, r)) : []; };
  const zoneEffectOf = (tok, zone) => list(tok.actor?.effects).find((e) => e.flags?.[MOD]?.zone === zone.regionId) ?? null;

  async function zoneSave(tok, zone, trigger) {
    const tk = turnKeyOf(tok) ?? `fuera|${Date.now()}`;
    const k = `${tk}|${zone.regionId}|${tok.id}`;
    const has = !!zoneEffectOf(tok, zone);
    if (!V114.zoneSaveDue(zone.rule, trigger, { alreadyThisTurn: zoneSaved.has(k), hasStatus: has })) return null;
    zoneSaved.add(k);
    const ab = zone.ability;
    let total = null, by = "ejecutor";
    if (ctx.isPC(tok)) { const r = await ctx.combatApi()?.rollPcSave?.(tok.actor, tok, { ability: ab, dc: zone.dc, what: `${zone.spell} (${trigger === "enter" ? "entra en la zona" : "empieza su turno en la zona"})` }); total = r?.total ?? null; by = r?.by ?? by; }
    else { const res = await tok.actor.rollSavingThrow({ ability: ab, target: zone.dc, dgMagic: true }, { configure: false }, { create: true }); total = (Array.isArray(res) ? res[0] : res)?.total ?? null; }
    const ok = total !== null && total >= zone.dc;
    await ctx.addEvent({ type: "zone-save", token: tok.name, spell: zone.spell, trigger, ability: ab, total, dc: zone.dc, ok, by });
    if (!ok) {
      const st = zone.rule.save?.onFail ?? [];
      await tok.actor.createEmbeddedDocuments("ActiveEffect", [{ name: `${zone.spell}: ${st.map((s) => ({ restrained: "Apresado", prone: "Derribado", poisoned: "Envenenado" })[s] ?? s).join(", ")}`, img: "icons/svg/net.svg",
        statuses: st, origin: game.actors.get(zone.sourceActorId)?.items?.get(zone.itemId)?.uuid ?? null, duration: { value: null, expiry: null }, flags: { [MOD]: { zone: zone.regionId, escapeDc: zone.dc } } }], { [MOD]: { v114: "zone" } }).catch(() => {});
      await ctx.say(tok.parent, `<p><i>${esc(tok.name)} queda atrapado por ${esc(zone.spell)} (${ab?.toUpperCase?.() ?? ""} ${total ?? "?"} vs CD ${zone.dc}).</i></p>`);
    } else await ctx.say(tok.parent, `<p><i>${esc(tok.name)} evita ${esc(zone.spell)} (${ab?.toUpperCase?.() ?? ""} ${total} vs CD ${zone.dc}).</i></p>`);
    return ok;
  }

  /** Al empezar el turno de una criatura de la IA: salvaciones de zona y, si está Apresada sin nadie a quien atacar, liberarse. */
  async function npcTurnStart({ scene, token, tell }) {
    if (!isExec() || !S("spellZones", true)) return null;
    for (const z of zones.values()) if (z.sceneId === scene.id && zoneTokens(z).some((t) => t.id === token.id)) await zoneSave(token, z, "startTurn");
    const eff = list(token.actor?.effects).find((e) => e.flags?.[MOD]?.zone);
    if (!eff) return null;
    const pcsNear = scene.tokens.some((t) => ctx.isPC(t) && ctx.isAlive(t) && !t.hidden && (ctx.tokenDistFt(scene, token, t) ?? 99) <= 5.01);
    if (pcsNear) { await ctx.addEvent({ type: "ai-escape", npc: token.name, skip: "ataca desde donde está (con desventaja por Apresado)" }); return null; }
    const dc = Number(eff.flags[MOD].escapeDc) || 13;
    const res = await token.actor.rollSkill?.({ skill: "ath", target: dc }, { configure: false }, { create: true }).catch(() => null);
    const total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
    const ok = total !== null && total >= dc;
    if (ok) await token.actor.deleteEmbeddedDocuments("ActiveEffect", [eff.id], { [MOD]: { v114: "zone-escape" } }).catch(() => {});
    await ctx.addEvent({ type: "ai-escape", npc: token.name, effect: eff.name, total, dc, ok });
    await tell(`<p><i>${esc(token.name)} ${ok ? "se libera" : "intenta liberarse y no lo consigue"} (Atletismo ${total ?? "?"} vs CD ${dc}).</i></p>`);
    return ok ? "se-libera" : "intenta-liberarse";
  }

  async function endZone(regionId, why) {
    const z = zones.get(regionId);
    if (!z) return;
    zones.delete(regionId);
    const sc = game.scenes.get(z.sceneId);
    const freed = [];
    for (const t of sc?.tokens ?? []) {
      const ids = list(t.actor?.effects).filter((e) => e.flags?.[MOD]?.zone === regionId).map((e) => e.id);
      if (ids.length) { await t.actor.deleteEmbeddedDocuments("ActiveEffect", ids, { [MOD]: { v114: "zone-end" } }).catch(() => {}); freed.push(t.name); }
    }
    await ctx.addEvent({ type: "zone-end", spell: z.spell, why, freed });
  }

  /* ---------- 15: salvación de seguimiento ---------- */
  async function followUpSave(tok, effect, f) {
    const item = await fromUuid(f.itemUuid).catch(() => null);
    const act = item?.system?.activities?.get?.(f.activityId) ?? null;
    const ability = [...(act?.save?.ability ?? [])][0] ?? f.ability ?? "con";
    const dc = saveDcOf(act, { item }).dc || Number(f.dc) || 12; // v1.1.13: si la criatura ya no está, la CD guardada
    let total = null, by = "ejecutor";
    if (ctx.isPC(tok)) { const r = await ctx.combatApi()?.rollPcSave?.(tok.actor, tok, { ability, dc, what: `${item?.name ?? effect.name}: segunda salvación` }); total = r?.total ?? null; by = r?.by ?? by; }
    else { const res = await tok.actor.rollSavingThrow({ ability, target: dc, dgMagic: item?.type === "spell" }, { configure: false }, { create: true }); total = (Array.isArray(res) ? res[0] : res)?.total ?? null; }
    const ok = total !== null && total >= dc;
    await tok.actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id], { [MOD]: { v114: "follow-up" } }).catch(() => {});
    let made = [];
    if (!ok) {
      made = act ? await ctx.combatApi()?.activityEffects?.(act, tok.actor, { why: `${item?.name}: segunda salvación fallada`, extraFlags: { followUpFinal: true } }).catch(() => []) ?? [] : [];
      if (!made.length && /petrif/i.test(`${act?.name ?? ""} ${item?.name ?? ""} ${textOf(item)}`)) { await tok.actor.toggleStatusEffect("petrified", { active: true }).catch(() => {}); made = ["Petrificado"]; }
    }
    await ctx.addEvent({ type: "follow-up-save", actor: tok.name, item: item?.name ?? null, ability, dc, total, ok, by, applied: made });
    await ctx.say(tok.parent, `<p><i>${esc(tok.name)}: ${esc(item?.name ?? effect.name)}, segunda salvación (${ability.toUpperCase()} ${total ?? "?"} vs CD ${dc}): ${ok ? "se libra" : `falla${made.length ? ` (${esc(made.join(", "))})` : ""}`}.</i></p>`);
  }

  /* ---------- turnos (ejecutor) ---------- */
  async function onTurnChange(combat, changed) {
    if (!isExec() || !combat?.getFlag?.(MOD, "encounter") || !("turn" in changed || "round" in changed)) return;
    const scene = sceneOfCombat(combat);
    if (!scene) return;
    const prev = combat.previous ?? {};
    const prevTok = prev.tokenId ?? null;
    const cur = combat.combatant?.tokenId ?? null;
    if (prevTok) {
      // 8: estados "hasta el final de su siguiente turno".
      for (const t of scene.tokens) for (const e of list(t.actor?.effects)) {
        const x = e.flags?.[MOD]?.v114Expiry;
        // v1.1.19 (#22): con el combate. En otro combate termina en el primer final de turno del portador (antes comparaba la
        // ronda con la del combate viejo: Laker siguió envenenada en la ronda 4 del siguiente).
        if (!x || !V1119.shortEffectEnds(x, { kind: "turnEnd", combatId: combat.id, endedTokenId: prevTok, round: prev.round, turn: prev.turn })) continue;
        await t.actor.deleteEmbeddedDocuments("ActiveEffect", [e.id], { [MOD]: { v114: "expiry", why: `fin del turno de ${t.name}` } }).catch(() => {});
        await ctx.addEvent({ type: "effect-expired", actor: t.name, effect: e.name, why: `fin del turno de ${t.name}` });
      }
      // 15: salvación de seguimiento al final del siguiente turno del portador.
      for (const t of scene.tokens) for (const e of list(t.actor?.effects)) {
        const f = e.flags?.[MOD]?.followUp;
        if (!f || !V1119.shortEffectEnds(f, { kind: "turnEnd", combatId: combat.id, endedTokenId: prevTok, round: prev.round, turn: prev.turn })) continue;
        await followUpSave(t, e, f).catch((err) => ctx.addEvent({ type: "error", where: "follow-up", msg: err.message }));
      }
      // 27: Provocado y Desmoralizado: hasta el final del siguiente turno de quien los puso.
      for (const t of scene.tokens) for (const k of ["goaded", "demoralized"]) {
        const f = t.getFlag?.(MOD, k);
        if (f && f.sourceId === prevTok && (Number(prev.round) || 0) > (Number(f.round) || 0)) { await t.unsetFlag(MOD, k).catch(() => {}); await ctx.addEvent({ type: "effect-expired", actor: t.name, effect: k === "goaded" ? "Provocado" : "Desmoralizado", why: `fin del turno de ${f.source}` }); }
      }
      for (const [k, f] of feints) if (k.startsWith(`${prevTok}|`)) { feints.delete(k); await ctx.addEvent({ type: "pc-maneuver", maneuver: "feinting-attack", pc: f.pc, result: "sin ataque este turno: el dado se pierde" }); }
    }
    if (cur) {
      // 25: Booming Blade termina al empezar el turno de quien lo lanzó.
      for (const t of scene.tokens) { const bb = t.getFlag?.(MOD, "boomingBlade"); if (bb && bb.sourceId === cur) await t.unsetFlag(MOD, "boomingBlade").catch(() => {}); }
      // 1: PJ que empieza su turno dentro de una zona (las criaturas, en su turno: npcTurnStart).
      const tok = scene.tokens.get(cur);
      if (tok && ctx.isPC(tok) && S("spellZones", true)) for (const z of zones.values()) if (z.sceneId === scene.id && zoneTokens(z).some((t) => t.id === tok.id)) await zoneSave(tok, z, "startTurn").catch(() => {});
    }
  }

  /* ---------- peticiones (dg.combat) ---------- */
  const OPS = new Set(["start-by-attack", "maneuver", "blade-hit", "heal-confirm", "rest", "report", "reload", "integrity"]);
  async function handleRequest(userId, data) {
    const user = game.users.get(userId);
    const own = (a) => !!a?.testUserPermission?.(user, "OWNER");
    const tokOf = async (u) => { const d = u ? await fromUuid(u).catch(() => null) : null; return d?.documentName === "Token" ? d : d?.token ?? null; };
    switch (data?.op) {
      case "start-by-attack": {
        const pc = await tokOf(data.tokenUuid);
        if (!pc || !own(pc.actor)) return { ok: false };
        const targets = [];
        for (const u of (data.targetUuids ?? []).slice(0, 6)) { const t = await tokOf(u); if (t && hostileTok(t) && t.parent?.id === pc.parent?.id) targets.push(t); }
        if (!targets.length) return { ok: false };
        await ctx.startByAttack(pc.parent, pc, targets, user?.name ?? null, { join: !!data.join, held: data.activityUuid ? { userId, uuid: String(data.activityUuid), type: String(data.activityType ?? ""), name: String(data.itemName ?? "").slice(0, 80) } : null });
        return { ok: true };
      }
      case "heal-confirm": {
        const actor = await fromUuid(data.actorUuid).catch(() => null);
        if (own(actor)) healConfirm.set(actor.id, { at: Date.now(), targets: (data.targetUuids ?? []).slice(0, 6) });
        await ctx.addEvent({ type: "pc-heal-confirm", pc: actor?.name ?? null, targets: (data.targetUuids ?? []).length });
        return { ok: true };
      }
      case "maneuver": return maneuverExec(user, data);
      case "blade-hit": return bladeHitExec(user, data);
      case "rest": return restExec(user, data);
      case "report": {
        const actor = data.actorUuid ? await fromUuid(data.actorUuid).catch(() => null) : null;
        await ctx.addEvent({ type: "pc-report", user: user?.name ?? null, pc: actor?.name ?? null, text: String(data.text ?? "").slice(0, 300), statuses: (data.statuses ?? []).slice(0, 12), hp: data.hp ?? null });
        if (actor) reportedActors.set(actor.id, Date.now());
        return { ok: true };
      }
      case "reload": {
        const actor = await fromUuid(data.actorUuid).catch(() => null);
        if (!own(actor)) return { ok: false, error: "no es tu personaje" };
        const tok = ctx.tokensOfActor(actor)?.[0];
        const c = tok ? ctx.combatOfToken(tok) : null;
        let spent = null;
        if (c) {
          const cbt = c.combatants.find((x) => x.tokenId === tok.id);
          const isTurn = c.combatant?.id === cbt?.id;
          if (!isTurn) return { ok: false, error: "solo en tu turno" };
          const P = ctx.combatApi()?.P;
          const eco = P?.currentEconomy ? P.currentEconomy(cbt.getFlag(MOD, "economy"), { turnKey: ctx.turnKey(c), isTurn }) : (cbt.getFlag(MOD, "economy") ?? {});
          const key = data.activation === "bonus" ? "bonus" : "actions";
          const used = Number(eco[key]) || 0;
          if (key === "bonus" && used >= 1) return { ok: false, error: "ya has usado tu acción adicional" };
          if (key === "actions" && (used >= 1 + (Number(eco.extraActions) || 0) || eco.attackAction)) return { ok: false, error: "ya has usado tu acción" };
          await cbt.setFlag(MOD, "economy", { ...eco, [key]: used + 1 }).catch(() => {});
          spent = key === "bonus" ? "acción adicional" : "acción";
        }
        await ctx.addEvent({ type: "pc-reload", pc: actor.name, item: String(data.item ?? "").slice(0, 60), spent: spent ?? "fuera de combate (no gasta acción)" });
        return { ok: true };
      }
      case "integrity": return integrityExec(user, data);
    }
    return { ok: false };
  }

  async function maneuverExec(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    const tok = await fromUuid(data.tokenUuid).catch(() => null);
    if (!actor?.testUserPermission?.(user, "OWNER") || !tok) return { ok: false };
    const rule = V114.maneuverRuleOf({ identifier: data.maneuver });
    const targets = [];
    for (const u of (data.targetUuids ?? []).slice(0, 6)) { const d = await fromUuid(u).catch(() => null); const t = d?.documentName === "Token" ? d : d?.token; if (t?.actor) targets.push(t); }
    const scale = actor.system?.scale ?? {};
    const die = scale["battle-master"]?.["superiority-die"]?.formula ?? scale["battle-master"]?.superiority?.die?.formula ?? scale["battle-master"]?.["superiority-die"]?.die ?? "1d8";
    const dc = V114.maneuverDc({ prof: Number(actor.system?.attributes?.prof) || 2, str: Number(actor.system?.abilities?.str?.mod) || 0, dex: Number(actor.system?.abilities?.dex?.mod) || 0 });
    const c = ctx.combatOfToken(tok);
    const round = c?.round ?? 0;
    if (!rule) { await ctx.addEvent({ type: "maneuver-unsupported", pc: actor.name, item: data.item ?? data.maneuver, why: "maniobra sin regla en la tabla" }); return { ok: true }; }
    if (rule.id === "feinting-attack") {
      const t = targets.find((x) => !ctx.isPC(x));
      if (!t) return { ok: false };
      feints.set(`${tok.id}|${t.id}`, { formula: String(die), turnKey: data.turnKey ?? turnKeyOf(tok), item: data.item, pc: actor.name });
      await ctx.v111?.()?.addMark?.(t, tok, { mode: "advantage", on: "attacked", by: "source", uses: 1, until: { event: "turnEnd", of: "source" } }, "Finta", "icons/svg/target.svg");
      await ctx.addEvent({ type: "pc-maneuver", pc: actor.name, maneuver: rule.id, target: t.name, die, note: "ventaja en el siguiente ataque contra él este turno; el dado se suma si impacta" });
      return { ok: true };
    }
    if (rule.id === "demoralizing-shout") {
      const roll = await new Roll(String(die)).evaluate();
      const sc = tok.parent;
      const affected = sc.tokens.filter((t) => t.actor && hostileTok(t) && ctx.isAlive(t) && !t.hidden && inModuleCombat(t) && (ctx.tokenDistFt(sc, tok, t) ?? 99) <= (rule.radiusFt ?? 30) + 0.01 && !t.actor.statuses?.has?.("deafened"));
      for (const t of affected) await t.setFlag(MOD, "demoralized", { sourceId: tok.id, source: tok.name, n: roll.total, round }).catch(() => {});
      await ctx.addEvent({ type: "pc-maneuver", pc: actor.name, maneuver: rule.id, die: `${roll.formula} = ${roll.total}`, affected: affected.map((t) => t.name) });
      await ctx.say(sc, `<p><i>${esc(actor.name)}: Grito desmoralizador (−${roll.total} al siguiente impacto cuerpo a cuerpo contra otro): ${esc(affected.map((t) => t.name).join(", ") || "nadie")}.</i></p>`);
      return { ok: true };
    }
    if (rule.save) {
      for (const t of targets.filter((x) => !ctx.isPC(x))) {
        const res = await t.actor.rollSavingThrow({ ability: rule.save, target: dc }, { configure: false }, { create: true }).catch(() => null);
        const total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
        const ok = total !== null && total >= dc;
        if (!ok && rule.mark === "goaded") await t.setFlag(MOD, "goaded", { sourceId: tok.id, source: tok.name, round }).catch(() => {});
        if (!ok && rule.onFail?.length) for (const s of rule.onFail) await t.actor.toggleStatusEffect(s, { active: true }).catch(() => {});
        await ctx.addEvent({ type: "pc-maneuver", pc: actor.name, maneuver: rule.id, target: t.name, save: { ability: rule.save, total, dc, ok } });
        await ctx.say(t.parent, `<p><i>${esc(data.item ?? rule.id)}: ${esc(t.name)} ${ok ? "resiste" : rule.mark === "goaded" ? `queda provocado por ${esc(actor.name)} (desventaja contra otros)` : "falla"} (${rule.save.toUpperCase()} ${total ?? "?"} vs CD ${dc}).</i></p>`);
      }
      return { ok: true };
    }
    await ctx.addEvent({ type: "pc-maneuver", pc: actor.name, maneuver: rule.id, targets: targets.map((t) => t.name), note: "sin automatización extra (el dado lo aplica la actividad)" });
    return { ok: true };
  }

  async function bladeHitExec(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    if (!actor?.testUserPermission?.(user, "OWNER")) return { ok: false };
    const td = await fromUuid(data.targetUuid).catch(() => null);
    const t = td?.documentName === "Token" ? td : td?.token;
    const pcTok = data.tokenUuid ? await fromUuid(data.tokenUuid).catch(() => null) : null;
    if (!t?.actor || !ctx.isAlive(t)) return { ok: false };
    if (pcTok && await ctx.wasParried?.(pcTok, t)) return { ok: false, why: "el ataque falló por una reacción" }; // v1.1.15
    const n = Math.max(0, Number(data.onHitDice) || 0);
    const type = data.damageType ?? (data.id === "green-flame-blade" ? "fire" : "thunder");
    const parts = [];
    if (n > 0) {
      const roll = await new Roll(`${data.crit ? 2 * n : n}d8`).evaluate();
      const before = ctx.hpOf(t).value;
      await t.actor.applyDamage([{ value: roll.total, type, properties: new Set() }]);
      parts.push(`${roll.formula} ${type} = ${roll.total}`);
      ctx.noteBlade?.(actor.id, t.id, data.cantrip, roll.total); // v1.1.20
      await ctx.addEvent({ type: "pc-damage", pc: actor.name, target: t.name, parts, linked: `${data.cantrip}: impacto con el arma`, hp: `${before} → ${ctx.hpOf(t).value}` });
    }
    if (data.id === "booming-blade" && Number(data.moveDice) > 0 && ctx.isAlive(t)) {
      await t.setFlag(MOD, "boomingBlade", { sourceId: pcTok?.id ?? null, source: actor.name, dice: Number(data.moveDice), at: Date.now() }).catch(() => {});
    }
    if (data.splashUuid) {
      const sd = await fromUuid(data.splashUuid).catch(() => null);
      const s2 = sd?.documentName === "Token" ? sd : sd?.token;
      if (s2?.actor && ctx.isAlive(s2)) {
        const sn = Math.max(0, Number(data.splashDice) || 0);
        const roll = await new Roll(`${sn ? `${sn}d8 + ` : ""}${Number(data.spellMod) || 0}`).evaluate();
        const before = ctx.hpOf(s2).value;
        if (roll.total > 0) await s2.actor.applyDamage([{ value: roll.total, type: "fire", properties: new Set() }]);
        await ctx.addEvent({ type: "pc-damage", pc: actor.name, target: s2.name, parts: [`${roll.formula} fire = ${roll.total}`], linked: `${data.cantrip}: salpicadura`, hp: `${before} → ${ctx.hpOf(s2).value}` });
        if (!ctx.isAlive(s2)) await ctx.markDefeated(s2);
      }
    }
    await ctx.say(t.parent, `<p><i>${esc(actor.name)}: ${esc(data.cantrip)} → ${esc(parts.join(", ") || "sin daño extra a este nivel")}${data.id === "booming-blade" ? `; si ${esc(t.name)} se mueve voluntariamente antes del siguiente turno de ${esc(actor.name)}: ${Number(data.moveDice)}d8 de trueno` : ""}.</i></p>`);
    if (!ctx.isAlive(t)) { await ctx.markDefeated(t); const c = ctx.combatOfToken(t); if (c) await ctx.checkCombatEnd(c, "truco de hoja"); }
    return { ok: true };
  }

  async function restExec(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    if (!actor?.testUserPermission?.(user, "OWNER")) return { ok: false };
    const tok = ctx.tokensOfActor(actor)?.[0];
    const inCombat = !!(tok && ctx.combatOfToken(tok));
    if (data.phase === "start") {
      restState.set(actor.id, { long: !!data.long, at: Date.now() });
      // v1.1.7 (#35): el cliente ya cancela los no permitidos; si llega uno (cliente antiguo), es sospechoso.
      const f = actor.getFlag(MOD, "shortRests");
      const done = f?.scene === tok?.parent?.id ? Number(f?.n) || 0 : 0;
      const v = V117.restAllowed({ inInstance: true, long: !!data.long, inCombat, shortDone: done });
      if (!v.ok) await suspicious(actor, user, { category: "descanso", why: v.why }, { hp: data.hp });
      return { ok: true };
    }
    if (data.phase === "denied") {
      await ctx.addEvent({ type: "pc-rest-denied", pc: actor.name, user: user?.name ?? null, kind: data.long ? "largo" : "corto", why: data.why ?? null, inCombat });
      return { ok: true };
    }
    if (data.phase === "end") {
      restState.delete(actor.id);
      // v1.1.7 (#35): cuenta de descansos cortos de esta instancia.
      if (!data.long && tok?.parent?.id) {
        const f = actor.getFlag(MOD, "shortRests");
        const n = (f?.scene === tok.parent.id ? Number(f.n) || 0 : 0) + 1;
        await actor.setFlag(MOD, "shortRests", { scene: tok.parent.id, n }).catch(() => {});
      }
      await ctx.addEvent({ type: "pc-rest", pc: actor.name, user: user?.name ?? null, kind: data.long ? "largo" : "corto", dhp: data.dhp ?? null, dhd: data.dhd ?? null, hp: data.hp ?? null, inCombat });
      // v1.1.8 (#7, #13): el descanso corto avanza 1 hora el reloj de la instancia (caducan los efectos y las marcas de 1 h).
      if (!data.long && tok?.parent) Hooks.callAll(`${MOD}.instanceTime`, { scene: tok.parent, seconds: 3600, why: "descanso corto", actor: actor.name });
      return { ok: true };
    }
    if (data.phase === "hit-die") {
      if (!data.inRest) await suspicious(actor, user, { category: "descanso", why: "dados de golpe fuera de un descanso corto" }, { total: data.total ?? null });
      return { ok: true };
    }
    return { ok: false };
  }

  const reportedActors = new Map();
  async function integrityExec(user, data) {
    const actor = await fromUuid(data.actorUuid).catch(() => null);
    if (!actor || user?.isGM) return { ok: false };
    if (data.change?.doc === "initiative") { await suspicious(actor, user, { category: "iniciativa", why: "iniciativa cambiada a mano" }, data.detail ?? {}); return { ok: true }; }
    const ch = { ...(data.change ?? {}) };
    if (restState.has(actor.id) && !restState.get(actor.id).long) ch.inRest = true;
    if (Date.now() - (reportedActors.get(actor.id) ?? 0) < 120000) ch.reported = true;
    // v1.1.6 (#17): cambios automáticos (dnd5e, Midi, el propio módulo) no se atribuyen al jugador.
    const auto = V116.integrityAutoOrigin({ doc: ch.doc, op: ch.op, statuses: ch.statuses ?? [], paths: ch.paths ?? [], moduleOption: !!ch.moduleOption, recentCastMs: ch.recentCastMs ?? null, ownOrigin: !!ch.ownOrigin, viaActivity: ch.doc === "effect" && ch.op === "create" && !!ch.viaActivity, turnRecovery: !!ch.turnRecovery });
    if (auto) { await ctx.addEvent({ type: "integrity-auto", pc: actor.name, doc: ch.doc, op: ch.op, why: auto }); return { ok: true }; }
    // v1.1.9 (#1): el sistema devuelve el uso de un lanzamiento que no se aplicó (log del 10/12 09:45:17: Shield of Faith sin
    // objetivo). No es una recuperación a mano: no se revierte.
    if (ch.refund && ch.viaActivity && ch.doc === "item") {
      await ctx.addEvent({ type: "integrity-auto", pc: actor.name, doc: ch.doc, op: ch.op, item: ch.nameHint ?? null, why: "uso devuelto por un lanzamiento que no se aplicó" });
      return { ok: true };
    }
    // v1.1.10 (#14, decisión del usuario 12/12 07:16: se revierten): cantidades subidas a mano y objetos añadidos a mano.
    if (await revertManualItems(actor, user, ch)) return { ok: true };
    if (ch.doc === "item" && ch.op === "created") return { ok: true }; // creado por una actividad: lo anota el `create` previo
    // v1.1.10 (#6): un objeto que recupera los usos de otro con su actividad (Uncanny Metabolism → Focus Point).
    if (ch.crossRecovery && ch.viaActivity && ch.doc === "item") {
      await ctx.addEvent({ type: "integrity-auto", pc: actor.name, doc: ch.doc, op: ch.op, item: ch.nameHint ?? null, why: `recuperación por ${ch.crossRecovery}` });
      return { ok: true };
    }
    // v1.1.7 (#14, decisión del 08/12 18:57): usos o espacios recuperados a mano se revierten, se avisa y se registran.
    if (await revertRecovery(actor, user, ch, data.detail ?? {})) return { ok: true };
    const c = V114.integrityClassify(ch);
    if (!c.suspicious) return { ok: true };
    // v1.1.8 (#18): solo las rutas que cambian de verdad (08/12 17:52:30: «monedas editadas» con antes = después). Una
    // actualización de la ficha entera (p. ej. una resincronización con un importador) se anota con lo que cambió.
    const d = data.detail ?? {};
    if (d.before && d.after && typeof d.before === "object" && typeof d.after === "object" && !Array.isArray(d.before)) {
      const changed = V118.realChanges(d.before, d.after);
      if (!changed.length) { await ctx.addEvent({ type: "integrity-auto", pc: actor.name, doc: ch.doc, op: ch.op, why: "sin cambios reales (mismos valores)" }); return { ok: true }; }
      const pick = (o) => Object.fromEntries(changed.map((k) => [k, o?.[k]]));
      const bulk = Object.keys(d.before).length >= 20;
      await suspicious(actor, user, bulk ? { ...c, why: `${c.why} (ficha completa reescrita: ${changed.length} cambio${changed.length === 1 ? "" : "s"})` } : c,
        { ...d, before: pick(d.before), after: pick(d.after), ...(bulk ? { bulkPaths: Object.keys(d.before).length } : {}) });
      return { ok: true };
    }
    await suspicious(actor, user, c, d);
    return { ok: true };
  }

  /**
   * v1.1.7 (#14): revierte usos de un objeto o espacios de conjuro recuperados a mano (fuera de un descanso permitido, de
   * una recuperación por turno o del propio módulo). Espera a que el cambio llegue y solo revierte si sigue igual.
   * @returns {Promise<boolean>} true si se ha revertido
   */
  async function revertRecovery(actor, user, ch, detail) {
    const changes = [];
    if (ch.doc === "item" && ch.op === "update" && ch.itemId && (ch.paths ?? []).includes("system.uses.spent")) {
      const before = Number(detail.before?.["system.uses.spent"]), after = Number(detail.after?.["system.uses.spent"]);
      const v = V117.manualRecovery({ kind: "uses", before, after, inRest: !!ch.inRest, viaModule: !!ch.moduleOption, turnRecovery: !!ch.turnRecovery, recovery: ch.periods ?? [] });
      if (v.revert) changes.push({ kind: "uses", item: ch.itemId, path: "system.uses.spent", before, after, why: v.why, label: ch.nameHint ?? "objeto" });
    }
    if (ch.doc === "actor" && ch.op === "update") {
      for (const p of (ch.paths ?? []).filter((x) => SLOT_PATH.test(x))) {
        const before = Number(detail.before?.[p]), after = Number(detail.after?.[p]);
        const v = V117.manualRecovery({ kind: "slots", before, after, inRest: !!ch.inRest, viaModule: !!ch.moduleOption, viaActivity: !!ch.viaActivity });
        if (v.revert) changes.push({ kind: "slots", path: p, before, after, why: v.why, label: p.split(".")[2] });
      }
    }
    if (!changes.length) return false;
    await new Promise((r) => setTimeout(r, 1500));
    const done = [];
    for (const c of changes) {
      try {
        if (c.kind === "uses") {
          const it = actor.items.get(c.item);
          if (!it || Number(foundry.utils.getProperty(it, c.path)) !== c.after) continue;
          await it.update({ [c.path]: c.before }, { [MOD]: { v117: "revert" } });
        } else {
          if (Number(foundry.utils.getProperty(actor, c.path)) !== c.after) continue;
          await actor.update({ [c.path]: c.before }, { [MOD]: { v117: "revert" } });
        }
        done.push(c);
      } catch (err) { await ctx.addEvent({ type: "error", where: "integrity-revert", pc: actor.name, msg: err.message }); }
    }
    if (!done.length) return false;
    const tok = ctx.tokensOfActor(actor)?.[0] ?? null;
    await ctx.addEvent({ type: "integrity-reverted", pc: actor.name, user: user?.name ?? null, changes: done.map((c) => `${c.label}: ${c.kind === "uses" ? "gastados" : "disponibles"} ${c.before} → ${c.after} → ${c.before} (${c.why})`), scene: tok?.parent?.name ?? null });
    await ctx.say(tok?.parent ?? null, `<p><i>${esc(actor.name)}: los usos y espacios no se recuperan a mano en la mazmorra; se ha deshecho el cambio (${done.map((c) => esc(c.label)).join(", ")}).</i></p>`);
    return true;
  }

  /**
   * v1.1.10 (#14): deshace una subida de cantidad hecha a mano (fuera de una actividad y del módulo) o borra un objeto
   * creado a mano dentro de la mazmorra. Log del 11/12 11:19:59: Darian puso sus jabalinas de 0 a 3 en pleno combate.
   * @returns {Promise<boolean>} true si se ha revertido algo
   */
  async function revertManualItems(actor, user, ch) {
    const v = V1110.manualItemVerdict({ doc: ch.doc, op: ch.op, qtyBefore: ch.qtyBefore ?? null, qtyAfter: ch.qtyAfter ?? null, viaActivity: !!ch.viaActivity, moduleOption: !!ch.moduleOption });
    if (!v.revert) return false;
    await new Promise((r) => setTimeout(r, 1500));
    const it = actor.items.get(ch.itemId);
    if (!it) return false;
    let what;
    try {
      if (v.action === "quantity") {
        if ((Number(it.system?.quantity) || 0) !== Number(ch.qtyAfter)) return false;
        await it.update({ "system.quantity": Number(ch.qtyBefore) || 0 }, { [MOD]: { v1110: "revert-quantity" } });
        what = `${it.name}: cantidad ${ch.qtyBefore} → ${ch.qtyAfter} → ${ch.qtyBefore}`;
      } else {
        await it.delete({ [MOD]: { v1110: "revert-create" } });
        what = `${it.name}: objeto añadido a mano, borrado`;
      }
    } catch (err) { await ctx.addEvent({ type: "error", where: "integrity-revert-item", pc: actor.name, msg: err.message }); return false; }
    const tok = ctx.tokensOfActor(actor)?.[0] ?? null;
    await ctx.addEvent({ type: "integrity-reverted", pc: actor.name, user: user?.name ?? null, changes: [`${what} (${v.why})`], scene: tok?.parent?.name ?? null });
    await ctx.say(tok?.parent ?? null, `<p><i>${esc(actor.name)}: en la mazmorra no se añaden objetos ni cantidades a mano; se ha deshecho (${esc(it.name)}).</i></p>`);
    return true;
  }

  async function suspicious(actor, user, c, detail = {}) {
    const tok = ctx.tokensOfActor(actor)?.[0] ?? null;
    const combat = tok ? ctx.combatOfToken(tok) : null;
    const clean = JSON.parse(JSON.stringify(detail ?? {}, (k, v) => (typeof v === "string" ? v.slice(0, 120) : v)));
    await ctx.addEvent({ type: "integrity", pc: actor.name, user: user?.name ?? null, category: c.category, why: c.why, detail: clean, scene: tok?.parent?.name ?? null, combat: combat?.id ?? null, round: combat?.round ?? null, turn: combat?.combatant?.name ?? null });
    if (S("integrityAnnounce", true) && V114.integrityShouldAnnounce(announced, `${actor.id}|${c.category}`)) {
      await ctx.say(tok?.parent ?? null, `<p><i>${esc(V114.integrityAnnounceText(actor.name))}</i></p>`);
    }
  }

  /* ---------- hooks del ejecutor ---------- */
  /**
   * v1.1.19 (#22, Laker 18/12): lo que dura «hasta el final de su siguiente turno» no sobrevive al combate ni a un descanso
   * corto. Al acabar el combate (o al descansar) se quita; la segunda salvación pendiente se tira, no se perdona.
   * @param {Scene} scene  escena de la mazmorra
   * @param {{ kind: "combatEnd"|"shortRest", combatId?: string }} ev
   */
  async function endShortEffects(scene, ev) {
    if (!scene || !inDungeon(scene)) return;
    for (const t of scene.tokens ?? []) for (const e of list(t.actor?.effects)) {
      const x = e.flags?.[MOD]?.v114Expiry, f = e.flags?.[MOD]?.followUp;
      const mine = (info) => info && (ev.kind === "shortRest" || !info.combatId || info.combatId === ev.combatId);
      if (mine(x) && V1119.shortEffectEnds(x, ev)) {
        await t.actor.deleteEmbeddedDocuments("ActiveEffect", [e.id], { [MOD]: { v114: "expiry", why: ev.kind } }).catch(() => {});
        await ctx.addEvent({ type: "effect-expired", actor: t.name, effect: e.name, why: ev.kind === "shortRest" ? "descanso corto" : "fin del combate" });
      } else if (mine(f) && V1119.shortEffectEnds(f, ev) && ctx.isAlive(t)) {
        await followUpSave(t, e, f).catch((err) => ctx.addEvent({ type: "error", where: "follow-up-end", msg: err.message }));
      }
    }
  }

  function executorHooks() {
    Hooks.on("deleteCombat", (combat) => {
      if (!isExec() || !combat?.getFlag?.(MOD, "encounter")) return;
      endShortEffects(sceneOfCombat(combat), { kind: "combatEnd", combatId: combat.id }).catch((err) => ctx.addEvent({ type: "error", where: "v114-short-end", msg: err.message }));
    });
    Hooks.on(`${MOD}.instanceTime`, ({ scene, why } = {}) => {
      if (!isExec() || why !== "descanso corto") return;
      endShortEffects(scene, { kind: "shortRest" }).catch((err) => ctx.addEvent({ type: "error", where: "v114-short-rest", msg: err.message }));
    });
    Hooks.on("createChatMessage", (msg) => { if (isExec()) noteConcentrationMessage(msg); }); // v1.1.7 (#17)
    Hooks.on("updateActor", (actor, changes, options) => { onHpLoss(actor, options).catch((err) => ctx.addEvent({ type: "error", where: "v114-concentration", msg: err.message })); }); // v1.1.15
    Hooks.on("updateCombat", (combat, changed) => { onTurnChange(combat, changed ?? {}).catch((err) => ctx.addEvent({ type: "error", where: "v114-turn", msg: err.message })); });
    // 1: zonas.
    Hooks.on("createRegion", (region) => {
      if (!isExec() || !S("spellZones", true) || !inDungeon(region?.parent)) return;
      setTimeout(async () => {
        try {
          const z = zoneOfRegion(region);
          if (!z) return;
          zones.set(region.id, z);
          await ctx.addEvent({ type: "pc-cast-zone", pc: z.source, spell: z.spell, dc: z.dc, ability: z.ability, rule: z.rule.id ?? "texto", inside: zoneTokens(z).map((t) => t.name) });
          for (const t of zoneTokens(z)) if (z.rule.id === "entangle" || z.rule.triggers?.includes("enter")) { if (!ctx.isPC(t) || t.actor?.id !== z.sourceActorId) await zoneSave(t, z, "enter").catch(() => {}); }
        } catch (err) { ctx.addEvent({ type: "error", where: "zone-create", msg: err.message }); }
      }, 1500);
    });
    Hooks.on("deleteRegion", (region) => { if (isExec() && zones.has(region.id)) endZone(region.id, "la zona desaparece").catch(() => {}); });
    // Entrar en una zona (cualquier token de la instancia) y Booming Blade al moverse.
    Hooks.on("updateToken", (doc, changes, options) => {
      if (!isExec() || !("x" in changes || "y" in changes) || options?.[MOD]?.setup || !inDungeon(doc.parent)) return;
      (async () => {
        const bb = doc.getFlag?.(MOD, "boomingBlade");
        const forced = !!(options?.[MOD]?.push || options?.[MOD]?.forced);
        if (bb && !forced && ctx.isAlive(doc)) {
          await doc.unsetFlag(MOD, "boomingBlade").catch(() => {});
          const roll = await new Roll(`${bb.dice}d8`).evaluate();
          const before = ctx.hpOf(doc).value;
          await doc.actor.applyDamage([{ value: roll.total, type: "thunder", properties: new Set() }]);
          await ctx.addEvent({ type: "pc-damage", pc: bb.source, target: doc.name, parts: [`${roll.formula} thunder = ${roll.total}`], linked: "Booming Blade: se mueve", hp: `${before} → ${ctx.hpOf(doc).value}` });
          await ctx.say(doc.parent, `<p><i>${esc(doc.name)} se mueve envuelto en energía atronadora: ${roll.total} de daño de trueno (Booming Blade de ${esc(bb.source)}).</i></p>`);
          if (!ctx.isAlive(doc)) { await ctx.markDefeated(doc); const c = ctx.combatOfToken(doc); if (c) await ctx.checkCombatEnd(c, "booming-blade"); }
        }
        if (!S("spellZones", true)) return;
        for (const z of zones.values()) {
          if (z.sceneId !== doc.parent.id) continue;
          if (!zoneTokens(z).some((t) => t.id === doc.id)) continue;
          const c = ctx.combatOfToken(doc);
          if (c && c.combatant?.tokenId !== doc.id) continue; // solo el que se mueve en su turno
          await zoneSave(doc, z, "enter").catch(() => {});
        }
      })().catch((err) => ctx.addEvent({ type: "error", where: "v114-move", msg: err.message }));
    });
    // Concentraciones: inicio (enlace con la zona) y fin (la zona termina).
    Hooks.on("createActiveEffect", (effect) => {
      if (!isExec()) return;
      const actor = effect.parent;
      if (actor?.documentName !== "Actor") return;
      if (effect.statuses?.has?.("concentrating")) { const it = originItemOf(effect) ?? (effect.flags?.dnd5e?.item?.id ? actor.items.get(effect.flags.dnd5e.item.id) : null); if (it) concStarts.set(actor.id, { itemId: it.id, at: Date.now() }); }
      const src = originItemOf(effect);
      // 15: estado de una actividad con seguimiento (Mirada petrificante: Apresado y repite la salvación al final de su
      // siguiente turno; si falla otra vez, la segunda fase). Lo programa el módulo.
      if (src && src.parent?.type !== "character" && effect.statuses?.size && !effect.flags?.[MOD]?.followUp
        && !effect.flags?.[MOD]?.followUpFinal && !effect.flags?.[MOD]?.sleep) { // v1.1.13: la segunda fase (Petrificado) no se vuelve a programar
        const acts = list(src.system?.activities);
        const fu = acts.find((a, i) => V114.isFollowUpActivity({ name: a.name ?? "", activationType: a.activation?.type ?? "", siblings: acts.length, isFirst: i === 0, type: a.type }))
          // v1.1.13: las dos fases en la misma actividad (Gorgona, Dragón de plata): repite esa misma salvación.
          ?? acts.find((a) => a.id === effect.flags?.[MOD]?.activityId && a.type === "save"
            && V1113.failurePhases(list(a.effects).map((r) => [...((r?.effect ?? src.effects?.get?.(r?._id ?? r?.id))?.statuses ?? [])]), textOf(src)));
        const tok = fu ? ctx.tokensOfActor(actor)?.[0] : null;
        const c = tok ? ctx.combatOfToken(tok) : null;
        if (fu && c) {
          actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: effect.id, ...V114.noCoreExpiry(), [`flags.${MOD}.followUp`]: { itemUuid: src.uuid, activityId: fu.id, dc: saveDcOf(fu, { item: src }).dc, ability: [...(fu.save?.ability ?? [])][0] ?? "con", bearerId: tok.id, createdRound: c.round, createdTurn: c.turn, combatId: c.id } }], { [MOD]: { v114: "follow-up" } })
            .then(() => ctx.addEvent({ type: "follow-up-scheduled", actor: actor.name, effect: effect.name, item: src.name, activity: fu.name ?? fu.id, rule: "repite la salvación al final de su siguiente turno" })).catch(() => {});
          return;
        }
      }
      // 8: estado impuesto por el ataque de una criatura "hasta el final de su siguiente turno": lo caduca el módulo.
      if (src && src.parent?.type !== "character" && V114.untilTargetNextTurnEnd(textOf(src)) && effect.statuses?.size) {
        const tok = ctx.tokensOfActor(actor)?.[0];
        const c = tok ? ctx.combatOfToken(tok) : null;
        if (!c) return;
        actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: effect.id, ...V114.noCoreExpiry(), [`flags.${MOD}.v114Expiry`]: { bearerId: tok.id, createdRound: c.round, createdTurn: c.turn, combatId: c.id } }], { [MOD]: { v114: "expiry" } })
          .then(() => ctx.addEvent({ type: "effect-duration", actor: actor.name, effect: effect.name, rule: "hasta el final de su siguiente turno (lo caduca el módulo)" })).catch(() => {});
      }
    });
    Hooks.on("deleteActiveEffect", (effect, options) => {
      if (!isExec()) return;
      const actor = effect.parent;
      if (actor?.documentName !== "Actor") return;
      if (effect.statuses?.has?.("concentrating")) {
        const it = originItemOf(effect);
        for (const [rid, z] of zones) if (z.sourceActorId === actor.id && (!it || z.itemId === it.id)) endZone(rid, "termina la concentración").catch(() => {});
      }
      // 19: una marca del módulo borrada por otra fuente (núcleo, DAE…) se restaura una vez.
      const ed = effect.flags?.[MOD]?.edge;
      if (ed && !options?.[MOD]) {
        const tok = ctx.tokensOfActor(actor)?.[0];
        const key = `${actor.id}|${effect.name}`;
        if (!tok || !ctx.combatOfToken(tok) || !ctx.isAlive(tok) || restored.has(key)) return;
        restored.add(key);
        const data = effect.toObject();
        delete data._id;
        data.duration = { value: null, expiry: null };
        actor.createEmbeddedDocuments("ActiveEffect", [data], { [MOD]: { v114: "restore" } })
          .then(() => ctx.addEvent({ type: "effect-restored", actor: actor.name, effect: effect.name, why: "borrada por otra fuente antes de tiempo", opts: Object.keys(options ?? {}) })).catch(() => {});
      }
    });
    // 18: mientras el módulo pide la salvación de concentración, no la quita otra fuente (Midi o dnd5e en este navegador).
    Hooks.on("preDeleteActiveEffect", (effect, options) => {
      try {
        if (!isExec() || options?.[MOD] || !effect.statuses?.has?.("concentrating")) return undefined;
        const actor = effect.parent;
        const until = concGuard.get(actor?.id);
        if (!until || Date.now() > until) return undefined;
        ctx.addEvent({ type: "concentration-auto-blocked", pc: actor.name, effect: effect.name, note: "la salvación la pide el módulo" }).catch?.(() => {});
        return false;
      } catch (err) { return undefined; }
    });
    // 27: Desmoralizado con Midi (ataques de la IA en este navegador).
    if (game.modules.get("midi-qol")?.active) {
      Hooks.on("midi-qol.DamageRollComplete", async (wf) => {
        try {
          if (!isExec() || wf?.actor?.type === "character") return;
          const atk = wf.token?.document ?? wf.token;
          const d = atk?.getFlag?.(MOD, "demoralized");
          if (!d) return;
          const tgt = docsOf(wf.hitTargets)[0];
          const melee = (wf.activity?.attack?.type?.value ?? "melee") === "melee";
          const rolls = list(wf.damageRolls);
          const damages = rolls.map((r) => ({ value: Number(r.total) || 0, type: r.options?.type }));
          const res = await npcDamageMods({ attacker: atk, target: tgt, melee, damages });
          if (!res.mods.length) return;
          const R = CONFIG.Dice?.DamageRoll ?? Roll;
          const out = [];
          for (let i = 0; i < rolls.length; i++) { if (damages[i].value === (Number(rolls[i].total) || 0)) { out.push(rolls[i]); continue; } const nr = new R(String(damages[i].value), {}, { ...(rolls[i].options ?? {}) }); await nr.evaluate(); out.push(nr); }
          if (typeof wf.setDamageRolls === "function") await wf.setDamageRolls(out);
        } catch (err) { ctx.addEvent({ type: "error", where: "v114-demoralized-midi", msg: err.message }).catch?.(() => {}); }
      });
    }
  }

  /** 18: antes de un ataque de la IA resuelto por Midi, la concentración del objetivo la decide el módulo. */
  function guardConcentration(tok, ms = 60000) { if (tok?.actor && ctx.isPC(tok)) concGuard.set(tok.actor.id, Date.now() + ms); }

  return { registerSettings, clientInit, guardConcentration, executorHooks, handleRequest, OPS, onPcAttack, onPcHeal, afterNpcHit, holdConcentration, releaseConcentration, npcDamageMods, edgeMods, npcTurnStart,
    reload, report: reportIssue, shortRest, zones, markActiveOn, isMarkSpell, pickFor, spendRider, riderCrit, onAttackConfirmed, marksOn, deadMark, familyOf, copiesOf, concentrationsOf, markBearers, targetOnly, attacksText, bladeForOa, bladeForOaStart };
}
