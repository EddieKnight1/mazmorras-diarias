// v1.1.19 (claude/backlog-1.1.19.md): lo que necesita Foundry de las reglas de rules/v1119.mjs.
//
//   Marca del cazador     un uso de Enemigo predilecto o un espacio: nunca gratis (#4); una sola criatura (#5)
//   daño de las marcas    lo suma el ejecutor en cada impacto; la actividad suelta ya no hace falta (decisión H)
//   Enjambre reunido      daño sin salvación, mover al objetivo o moverse (ficha de Nacht)
//   conjuros «de persona» se paran antes de gastar si el objetivo no es un humanoide (#8)
//   Látigo de espinas     pregunta si se acerca al objetivo (#8)

import * as V from "../rules/v1119.mjs";
import { saveDcOf } from "../rules/v1113.mjs";
import { dungeonSceneOfActor, inDungeon } from "../dungeon/scope.mjs";
import { describe } from "./v1117.mjs";

const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const itemOf = (a) => a?.item ?? a?.parent?.parent ?? null;

const left = (i) => Math.max(0, (Number(i?.system?.uses?.max) || 0) - (Number(i?.system?.uses?.spent) || 0));
/** Rasgo con usos libres que paga ese conjuro sin gastar espacio (Enemigo predilecto → Marca del cazador), o null. */
export const freeFeat = (actor, item) => (V.isHuntersMark(describe(item)) ? list(actor?.items).find((i) => i.type === "feat" && V.isFavoredEnemy(describe(i)) && left(i) > 0) ?? null : null);

/** Instancia activa (para los caminos de daño que no reciben el ctx: ai/actions, combat/index, combat/pc-use). */
let current = null;
/**
 * #9 (Shield Master 2024, decisión J): tras superar una salvación de Destreza de «mitad de daño», el PJ con escudo puede usar
 * su reacción para no recibir nada. Se le pregunta cada vez. Devuelve el multiplicador que queda (0 si la usa).
 * @param {{ token: object, ability: string, success: boolean, onSave: string, mult: number, damage: number, what: string }} a
 */
export async function interposeShieldOn(a) {
  try { return current ? await current.interpose(a) : a.mult; } catch (err) { return a.mult; }
}

/**
 * @param {object} ctx  MOD, S, addEvent, say, net, isPC, isAlive, isExecutor, combatOfToken, tokensOfActor, pullToken, ownerOf, prompts, v114
 */
export function initV1119(ctx) {
  const { MOD } = ctx;
  const note = (kind, data) => { try { ctx.net?.()?.request?.("dg.combat", { ...data, op: "pc-note", kind }, 10000)?.catch?.(() => {}); } catch (err) { /* sin red */ } };
  const targetsNow = () => [...(game.user?.targets ?? [])].map((t) => t.document ?? t);

  /* ---------------- #18: duraciones «inicio o final del turno» con su combate ---------------- */

  /**
   * dnd5e 6.1.2 (`ActiveEffect#isExpiryEvent`) espera al turno de quien lanza o de quien lo sufre solo si el efecto sabe en
   * qué combate nació (`start.combat`). Foundry lo toma de `game.combat`, que en GM-Auto es el combate de la escena que mira
   * (la Sala Principal), no el de la mazmorra: el efecto nacía sin combate y terminaba en el primer cambio de turno
   * (Ray of Frost y Chill Touch de Kael, Shield borrado 1 s después, 18/12). Aquí se le pone el combate de la mazmorra.
   */
  function fixEffectStart(effect, data) {
    const expiry = data?.duration?.expiry ?? effect?.duration?.expiry ?? null;
    if (!["turnStart", "turnEnd", "sourceStart", "sourceEnd", "targetStart", "targetEnd"].includes(expiry)) return;
    const actor = effect?.parent;
    if (actor?.documentName !== "Actor") return;
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent));
    const c = tok ? ctx.combatOfToken(tok) : null;
    if (!c?.started) return;
    const now = effect.start?.combat?.id ?? effect.start?.combat ?? data?.start?.combat ?? null;
    if (now === c.id) return;
    effect.updateSource?.({ start: { ...(effect.start ?? {}), combat: c.id, round: c.round, turn: c.turn, combatant: c.combatant?.id ?? null } });
  }
  Hooks.on("preCreateActiveEffect", (effect, data) => { try { fixEffectStart(effect, data); } catch (err) { /* nada */ } });

  /* ---------------- #10: Heavy Armor Master ---------------- */

  const PHYS = ["bludgeoning", "piercing", "slashing"];
  const hamLast = new Map(); // actorId → { raw, reduced, why, at }
  /**
   * La ficha de 2024 resta la competencia con `system.traits.dm.amount` a todo daño físico, lleve o no armadura pesada y una
   * vez por cada tipo. Aquí se anula esa reducción y se aplica la de la regla: solo a los ataques (el módulo lo marca con
   * `options[MOD].attack`), con armadura pesada equipada y una sola vez por golpe.
   */
  function heavyArmor(actor, damages, options = {}) {
    if (actor?.type !== "character" || !V.hasFeat(list(actor.items), "heavy-armor-master") || !Array.isArray(damages)) return null;
    if (!dungeonSceneOfActor(actor, game.scenes)) return null;
    const ign = options.ignore === true ? null : (options.ignore ??= {});
    if (ign) { const cur = ign.modification; ign.modification = cur === true ? true : new Set([...(cur?.has ? cur : []), ...PHYS]); }
    const heavy = list(actor.items).some((i) => i.type === "equipment" && i.system?.equipped && i.system?.type?.value === "heavy");
    const attack = !!options[MOD]?.attack;
    const raw = damages.reduce((s, d) => s + (Number(d.value) || 0), 0);
    const r = V.heavyArmorReduction({ feat: true, heavy, attack, prof: Number(actor.system?.attributes?.prof) || 2, parts: damages.map((d) => ({ type: d.type, value: d.value })) });
    r.parts.forEach((p, i) => { damages[i].value = p.value; });
    const why = !attack ? "no es un ataque" : !heavy ? "sin armadura pesada" : r.reduced ? "ataque con armadura pesada" : "sin daño físico";
    const out = { raw, reduced: r.reduced, why, at: Date.now() };
    hamLast.set(actor.id, out);
    return out;
  }
  Hooks.on("dnd5e.preCalculateDamage", (actor, damages, options) => { try { heavyArmor(actor, damages, options); } catch (err) { console.warn(`${MOD} | Heavy Armor Master`, err); } });
  /** Lo que hizo Heavy Armor Master en el último daño de ese actor (para `ai-damage`), si fue hace menos de 5 s. */
  const heavyArmorLast = (actor) => { const h = hamLast.get(actor?.id); return h && Date.now() - h.at < 5000 ? h : null; };

  /** { actor, item, tok } si la actividad es de un PJ de este jugador que está en la mazmorra; si no, null. */
  function mine(activity) {
    if (game.user.isGM || !activity) return null;
    const item = itemOf(activity), actor = activity.actor ?? item?.actor;
    if (!item || actor?.type !== "character" || !actor.isOwner || !dungeonSceneOfActor(actor, game.scenes)) return null;
    const tok = ctx.tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;
    return tok ? { actor, item, tok } : null;
  }

  /* ---------------- navegador del jugador: antes de gastar ---------------- */

  const swarming = new Set(); // uuid de la actividad de Enjambre reunido ya elegida
  /** Motivo para parar el uso, o null. */
  function stop(activity, m) {
    const d = describe(m.item), targets = targetsNow();
    // #9 (decisión L): el golpe de escudo lo ofrece el módulo tras el impacto (empujar o derribar); la actividad de la ficha solo derriba.
    if (m.item.type === "feat" && m.item.system?.identifier === "shield-master" && ["save", "utility"].includes(activity.type)) return "el golpe de escudo te lo ofrece el módulo justo después de impactar cuerpo a cuerpo en tu turno (empujar 5 ft o derribar). No hace falta usarlo";
    const mark = !!ctx.v114()?.isMarkSpell(m.item);
    // Con el modo «si impacta», el daño de la marca lo suma el ejecutor en cada impacto (decisión del usuario, 18/12).
    // v1.1.21 (#5): si el marcado no lleva la marca, se dice eso (a Xandor le decía «se suma solo» cuando no se sumaba).
    if (activity.type === "damage" && mark && ctx.S("playerDamageMode", "hit") !== "off" && targets.length === 1 && !ctx.isPC(targets[0]) && !ctx.v114()?.markActiveOn(m.actor, targets[0], m.item)) {
      const dead = ctx.v114()?.deadMark?.(m.actor, targets[0]);
      return `${targets[0].name} no lleva tu marca${dead ? ` (${dead.why})` : ""}: lánzala o muévela a esa criatura`;
    }
    if (activity.type === "damage" && mark && ctx.S("playerDamageMode", "hit") !== "off") return "su daño se suma solo en cada impacto contra la criatura marcada. No hace falta usarlo";
    if (activity.type === "utility" && !activity.target?.template?.type) {
      const cap = V.targetCap({ count: activity.target?.affects?.count ?? m.item.system?.target?.affects?.count, targets: targets.length, text: d.text, level: m.item.system?.level, mark });
      if (!cap.ok) return `solo puede afectar a ${cap.max === 1 ? "una criatura" : `${cap.max} criaturas`}, y has marcado ${targets.length}. Deja marcada solo la que quieras`;
    }
    return null;
  }

  /**
   * #20: lo que gasta el uso de cargas o usos (de ese objeto, de otro o de la actividad), si no es un conjuro (los conjuros los
   * llevan los espacios: #4 y la 1.1.12 #2). → { ok, why, item } o null si no gasta nada.
   */
  function chargesOf(activity, m) {
    if (m.item.type === "spell") return null;
    for (const t of list(activity?.consumption?.targets)) {
      const cost = Number(t?.value) || 1;
      if (t?.type === "itemUses") {
        const it = t.target ? m.actor.items.get(t.target) ?? null : m.item;
        if (!it || !(Number(it.system?.uses?.max) > 0)) continue;
        const v = V.canPay({ usesMax: it.system.uses.max, usesSpent: it.system.uses.spent, cost });
        if (!v.ok) return { ...v, item: it };
      } else if (t?.type === "activityUses" && Number(activity.uses?.max) > 0) {
        const v = V.canPay({ usesMax: activity.uses.max, usesSpent: activity.uses.spent, cost });
        if (!v.ok) return { ...v, item: m.item };
      }
    }
    return list(activity?.consumption?.targets).some((t) => ["itemUses", "activityUses"].includes(t?.type)) ? { ok: true, item: m.item } : null;
  }
  /** #20: después de la ventana, el gasto de cargas no se puede quitar en combate. */
  function forceCharges(activity, usage) {
    const m = mine(activity);
    if (!m || typeof usage !== "object" || !ctx.combatOfToken(m.tok)?.started) return;
    const idx = list(activity?.consumption?.targets).map((t, i) => (["itemUses", "activityUses"].includes(t?.type) ? i : null)).filter((i) => i !== null);
    if (!idx.length || m.item.type === "spell") return;
    const res = usage.consume?.resources;
    const have = res === true || (Array.isArray(res) && idx.every((i) => res.includes(i)));
    if (usage.consume === false || !have) {
      usage.consume = { ...(typeof usage.consume === "object" && usage.consume ? usage.consume : {}), resources: [...new Set([...(Array.isArray(res) ? res : []), ...idx])] };
      note("cast-cost", { pc: m.actor.name, item: m.item.name, paid: "cargas", why: "se desmarcó el gasto en la ventana" });
    }
  }

  /** Enjambre reunido: se elige una de sus tres opciones tras un impacto. */
  async function useSwarm(activity, m) {
    const target = targetsNow().find((t) => !ctx.isPC(t)) ?? null;
    const pick = target ? ctx.v114().pickFor(m.actor, target, { id: "gathered-swarm", oncePerTurn: true }) : null;
    const why = !target ? "marca al objetivo al que has impactado" : pick.entry ? null : pick.why;
    if (why) { ui.notifications.warn(`${m.item.name}: ${why}.`); note("damage-ignored", { pc: m.actor.name, item: m.item.name, target: target?.name ?? null, why, client: true }); return; }
    const dice = V.partFormula(list(activity.damage?.parts)[0]) || "1d6";
    const choice = await foundry.applications.api.DialogV2.wait({ window: { title: m.item.name }, rejectClose: false, content: `<p>Has impactado a <b>${esc(target.name)}</b>. ¿Qué hace el enjambre? (una vez por turno)</p>`,
      buttons: [{ action: "damage", label: `Daño (${dice})`, default: true }, { action: "push", label: "Mover al objetivo 15 ft (salvación)" }, { action: "step", label: "Moverte 5 ft" }, { action: "none", label: "Nada" }] }).catch(() => null);
    if (!choice || choice === "none") return;
    if (choice === "damage") {
      swarming.add(activity.uuid);
      try { await (m.actor.items.get(m.item.id)?.system?.activities?.get?.(activity.id) ?? activity).use({}, { configure: false }, {}); } finally { swarming.delete(activity.uuid); }
      return;
    }
    ctx.v114().spendRider(m.actor, pick.entry, { id: "gathered-swarm", oncePerTurn: true });
    await ctx.net()?.request?.("dg.combat", { op: "on-hit-move", kind: choice, actorUuid: m.actor.uuid, targetUuid: target.uuid, feature: m.item.name, dc: saveDcOf(activity).dc, ability: "str", feet: 15 }, 30000)
      .catch((err) => ui.notifications.warn(`${m.item.name}: ${err.message}`));
  }

  function clientInitFirst() {
    if (game.user.isGM) return;
    Hooks.on("dnd5e.preUseActivity", (activity) => {
      try {
        const m = mine(activity);
        if (!m) return undefined;
        // #8 (decisión del usuario): Hold Person a quien no es humanoide se avisa, pero se deja lanzar.
        const others = V.notHumanoids(describe(m.item), targetsNow().map((t) => ({ name: t.name, type: t.actor?.type === "character" ? "humanoid" : t.actor?.system?.details?.type?.value ?? "" })));
        if (others.length) {
          ui.notifications.warn(`${m.item.name}: solo afecta a humanoides, y ${others.join(", ")} no lo es. Se lanza igualmente.`);
          note("use-warning", { pc: m.actor.name, item: m.item.name, why: `no humanoide: ${others.join(", ")}` });
        }
        const why = stop(activity, m);
        if (why) {
          ui.notifications.warn(`${m.item.name}: ${why}. No se ha gastado nada.`);
          note("use-cancelled", { pc: m.actor.name, item: m.item.name, why });
          return false;
        }
        // #20 (Anillo del carnero, 18/12): sin cargas no se usa. Antes de la ventana, que es donde se podía desmarcar el gasto.
        const pay = chargesOf(activity, m);
        if (pay && !pay.ok) {
          ui.notifications.warn(`${pay.item.name}: ${pay.why}. No se ha usado y no gastas la acción.`);
          note("use-no-charges", { pc: m.actor.name, item: pay.item.name, why: pay.why });
          return false;
        }
        if (activity.type === "save" && V.isGatheredSwarm(describe(m.item)) && !swarming.has(activity.uuid) && ctx.combatOfToken(m.tok)?.started) {
          useSwarm(activity, m).catch((err) => console.error(`${MOD} | Enjambre reunido`, err));
          return false;
        }
      } catch (err) { console.warn(`${MOD} | v1.1.19 antes de usar`, err); }
      return undefined;
    });
  }

  /* ---------------- navegador del jugador: lo que se gasta (#4) ---------------- */

  const paying = new Map(); // uuid de la actividad → { slot: pedía un espacio, feat: Enemigo predilecto con usos, at }
  /** Antes de la ventana de uso. Después de la economía y de la concentración, que aún tienen que verlo como un lanzamiento con espacio. */
  function onPreUse(activity, usage) {
    const m = mine(activity);
    paying.delete(activity?.uuid);
    if (!m || m.item.type !== "spell" || !(Number(m.item.system?.level) > 0) || !usage?.consume?.spellSlot) return;
    // v1.1.20 (#6): un conjuro con usos propios lo cobra combat/v1120.mjs.
    if (Number(m.item.system.uses?.max) > 0 && list(activity.consumption?.targets).some((t) => t?.type === "itemUses" && !t.target)) return;
    const feat = freeFeat(m.actor, m.item);
    // El espacio se quita después de la ventana (onPreConsume): antes, la economía y las marcas (combat/v114.mjs) aún
    // tienen que verlo como un lanzamiento, no como mover la marca.
    paying.set(activity.uuid, { slot: true, feat, at: Date.now() });
  }
  /** Después de la ventana: un conjuro de nivel 1 o más no sale gratis porque se desmarque el espacio. */
  function onPreConsume(activity, usage) {
    const p = paying.get(activity?.uuid), m = p ? mine(activity) : null;
    if (!m || typeof usage !== "object") return;
    if (p.feat && left(m.actor.items.get(p.feat.id)) > 0) { usage.consume = { ...(typeof usage.consume === "object" && usage.consume ? usage.consume : {}), spellSlot: false }; return; }
    const consumes = !!usage.consume && !!usage.consume.spellSlot;
    const paidOtherwise = !!p.feat || list(usage.consume?.resources).length > 0;
    if (!V.slotOwed({ wanted: p.slot, consumes, paidOtherwise, level: m.item.system.level, ritual: !!m.item.system?.properties?.has?.("ritual"), inCombat: !!ctx.combatOfToken(m.tok)?.started })) return;
    usage.consume = { ...(typeof usage.consume === "object" && usage.consume ? usage.consume : {}), spellSlot: true };
    ui.notifications.info(`${m.item.name}: gasta un espacio de conjuro.`);
    note("cast-cost", { pc: m.actor.name, item: m.item.name, paid: "espacio", why: "se desmarcó el espacio en la ventana" });
  }
  /** Enemigo predilecto paga Marca del cazador: va con los demás gastos del uso, así que se devuelve si el uso se anula. */
  function onConsumption(activity, usage, message, updates) {
    const p = paying.get(activity?.uuid), m = p?.feat ? mine(activity) : null;
    if (!m || usage?.consume?.spellSlot || !Array.isArray(updates?.item)) return;
    const feat = m.actor.items.get(p.feat.id);
    if (!(left(feat) > 0)) return;
    updates.item.push({ _id: feat.id, "system.uses.spent": (Number(feat.system.uses.spent) || 0) + 1 });
    ui.notifications.info(`${m.item.name}: gasta un uso de ${feat.name} (te quedan ${left(feat) - 1}).`);
    note("cast-cost", { pc: m.actor.name, item: m.item.name, paid: feat.name, left: left(feat) - 1 });
  }
  function clientInit() {
    if (game.user.isGM) return;
    const safe = (fn) => (...a) => { try { fn(...a); } catch (err) { console.warn(`${MOD} | v1.1.19 coste`, err); } };
    Hooks.on("dnd5e.preUseActivity", safe(onPreUse));
    Hooks.on("dnd5e.preActivityConsumption", safe(onPreConsume));
    Hooks.on("dnd5e.preActivityConsumption", safe(forceCharges)); // #20
    Hooks.on("dnd5e.activityConsumption", safe(onConsumption));
    // #14 (decisión M): tipo de daño de las armas de varios tipos.
    Hooks.on("dnd5e.preRollDamage", safe(onPreDamageType));
    Hooks.on("renderDamageRollConfigurationDialog", safe(onDamageDialog));
    Hooks.on("dnd5e.rollDamage", safe(onDamageTypeRolled));
  }

  /* ---------------- #14: tipo de daño elegido una vez, con cuenta atrás ---------------- */

  const typeKey = (actor, item) => `${MOD}.dmgType.${actor?.id}.${item?.id}`;
  const typeGet = (actor, item) => { try { return globalThis.localStorage?.getItem(typeKey(actor, item)) ?? null; } catch (err) { return null; } };
  const typeSet = (actor, item, v) => { try { globalThis.localStorage?.setItem(typeKey(actor, item), v); } catch (err) { /* sin almacenamiento */ } };
  let typePending = null; // { actor, item, wait, base, remember, at, timedOut }
  /**
   * Antes de tirar el daño de un arma de varios tipos: se pone el último tipo elegido y se apunta la cuenta atrás de la
   * ventana (5 s con un tipo recordado; 10 s la primera vez en una reacción; sin límite la primera vez en su turno).
   */
  function onPreDamageType(config, dialog) {
    const act = config?.subject, m = act ? mine(act) : null;
    if (!m || m.item.type !== "weapon") return;
    const roll = list(config.rolls).find((r) => (r?.options?.types?.length ?? 0) > 1);
    if (!roll) return;
    const c = ctx.combatOfToken(m.tok), reaction = !!c?.started && c.combatant?.tokenId !== m.tok.id;
    const ch = V.damageTypeChoice({ types: roll.options.types, last: typeGet(m.actor, m.item), reaction });
    if (ch.remember) roll.options.type = ch.type;
    typePending = dialog?.configure === false ? null : { actor: m.actor, item: m.item, wait: ch.wait, base: roll.options.types[0], remember: ch.remember, at: Date.now(), timedOut: false };
  }
  /** La ventana de daño de dnd5e: cuenta atrás que tira con el tipo marcado (o el base del arma, la primera vez). */
  const counting = new WeakSet();
  function onDamageDialog(app, element) {
    const p = typePending;
    if (!p || Date.now() - p.at > 5000 || !(p.wait > 0) || counting.has(app)) return;
    const root = element instanceof HTMLElement ? element : element?.[0];
    const select = root?.querySelector?.('select[name$=".damageType"]');
    if (!select) return;
    counting.add(app);
    const info = document.createElement("p");
    info.className = "hint";
    select.closest(".form-group, li, div")?.after?.(info);
    let left = p.wait;
    const tick = () => { info.textContent = `Tipo de daño: ${left} s para cambiarlo.`; };
    tick();
    const timer = setInterval(() => {
      left -= 1;
      if (!app.rendered) { clearInterval(timer); return; }
      if (left > 0) { tick(); return; }
      clearInterval(timer);
      const sel = app.element?.querySelector?.('select[name$=".damageType"]');
      if (sel && !p.remember) { sel.value = p.base; p.timedOut = true; sel.dispatchEvent(new Event("change", { bubbles: true })); }
      const btn = app.element?.querySelector?.('button[data-action="normal"], button[data-action="critical"], footer button[type="submit"]');
      setTimeout(() => btn?.click(), 50);
    }, 1000);
  }
  /** Tras tirar: se recuerda el tipo elegido, salvo si la primera vez se agotó la cuenta atrás. */
  function onDamageTypeRolled(rolls, data) {
    const act = data?.subject, m = act ? mine(act) : null;
    if (!m || m.item.type !== "weapon") return;
    const r = list(rolls).find((x) => (x?.options?.types?.length ?? 0) > 1 || x?.options?.type);
    const p = typePending;
    typePending = null;
    if (!r?.options?.type || (r.options.types?.length ?? 0) < 2) return;
    if (p?.timedOut && !p.remember) { note("damage-type", { pc: m.actor.name, item: m.item.name, type: r.options.type, why: "se agotó el tiempo: tipo base, sin recordar" }); return; }
    if (typeGet(m.actor, m.item) !== r.options.type) note("damage-type", { pc: m.actor.name, item: m.item.name, type: r.options.type, why: "elegido: queda por defecto" });
    typeSet(m.actor, m.item, r.options.type);
  }

  /* ---------------- ejecutor ---------------- */

  /**
   * Daño de las marcas que llevaba el objetivo cuando se le impactó.
   * @param {{ name: string, formula: string, type: string }[]} marks
   * @returns {Promise<{ value: number, type: string, properties: Set<string>, text: string }[]>}
   */
  async function rollMarks(actor, marks, crit) {
    const out = [];
    for (const k of list(marks)) {
      const formula = crit ? V.doubleDice(k.formula) : k.formula;
      const roll = await new Roll(formula, actor.getRollData?.() ?? {}).evaluate();
      out.push({ value: Math.max(0, Number(roll.total) || 0), type: k.type, properties: new Set(["mgc"]), text: `${k.name} ${formula} = ${roll.total}` });
    }
    return out;
  }
  /** Marcas vivas de ese PJ sobre el objetivo, con el daño de su ficha. Se mira al atacar: una marca puesta después no cuenta. */
  const marksOn = (actor, tok) => list(ctx.v114()?.marksOn(actor, tok)).map(({ item, rule }) => ({ name: item.name, ...V.markDamage(item.system?.activities, rule.damageType) }));

  /** Látigo de espinas: el jugador decide si acerca al objetivo. No detiene nada: si no contesta, se queda donde está. */
  async function offerPull({ actor, item, target }) {
    const ft = V.pullFeet(describe(item).text), from = ctx.tokensOfActor(actor)[0] ?? null;
    if (!ft || !from || !ctx.isAlive(target) || !V.pullable(target.actor?.system?.traits?.size ?? "med")) return null;
    const user = ctx.ownerOf(actor);
    if (!user) return null;
    const ans = await ctx.prompts()?.ask({ userId: user.id, kind: "pull", title: item.name, timeoutMs: 15000, html: `<p>Has impactado a <b>${esc(target.name)}</b>. ¿Lo acercas hasta ${ft} ft hacia ti?</p>`,
      buttons: [{ id: "si", label: "Acercarlo" }, { id: "no", label: "No" }], data: {} });
    if (!ans?.answered || ans.button !== "si" || !ctx.isAlive(target)) return null;
    const r = await ctx.pullToken(target.parent, from, target, Math.max(1, Math.round(ft / (Number(target.parent.grid?.distance) || 5))));
    const moved = r.cells * (Number(target.parent.grid?.distance) || 5);
    await ctx.addEvent({ type: "pc-push", pc: actor.name, target: target.name, spell: item.name, ft: -ft, moved: -moved, why: r.why });
    await ctx.say(target.parent, `<p><i>${esc(item.name)} acerca a ${esc(target.name)}: ${moved ? `${moved} ft` : `no se mueve (${esc(r.why)})`}.</i></p>`);
    return r;
  }

  /* ---------------- #9: Shield Master — Interpose Shield ---------------- */

  const hasShield = (actor) => list(actor?.items).some((i) => i.type === "equipment" && i.system?.equipped && i.system?.type?.value === "shield");
  async function interpose({ token, ability, success, onSave, mult, damage, what }) {
    const actor = token?.actor;
    if (!actor || actor.type !== "character" || !(mult > 0)) return mult;
    const feat = list(actor.items).find((i) => i.type === "feat" && i.system?.identifier === "shield-master");
    const inc = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"].some((st) => actor.statuses?.has?.(st));
    if (!V.interposeShield({ feat: !!feat, ability, success, onSave, shield: hasShield(actor), reactionFree: !!ctx.reactionFree?.(token), incapacitated: inc, damage })) return mult;
    const user = ctx.ownerOf(actor);
    if (!user) return mult;
    const half = Math.floor(damage * mult);
    const ans = await ctx.prompts()?.ask({ userId: user.id, kind: "interpose-shield", title: feat.name, timeoutMs: 15000,
      html: `<p>Has superado la salvación de Destreza contra <b>${esc(what)}</b>: recibirías ${half} de daño. ¿Usas tu reacción para interponer el escudo y no recibir nada?</p>`,
      buttons: [{ id: "si", label: "Sí, sin daño (gasta la reacción)" }, { id: "no", label: "No" }], data: {} });
    const used = !!ans?.answered && ans.button === "si" && !!ctx.reactionFree?.(token);
    await ctx.addEvent({ type: "pc-interpose-shield", pc: actor.name, what, damage: half, answer: ans?.answered ? ans.button : "sin respuesta", used });
    if (!used) return mult;
    ctx.spendReaction?.(token);
    await ctx.say(token.parent, `<p><i>${esc(token.name)} interpone el escudo (${esc(feat.name)}): no recibe daño de ${esc(what)}.</i></p>`);
    return 0;
  }

  /* ---------------- #9: Shield Master — golpe de escudo (decisión L) ---------------- */

  const bashUsed = new Set();
  /** Tras un impacto cuerpo a cuerpo con arma a 5 ft en su turno: empujar 5 ft o derribar (salvación de Fuerza). */
  async function offerShieldBash({ actor, item, target }) {
    const feat = list(actor?.items).find((i) => i.type === "feat" && i.system?.identifier === "shield-master");
    const from = ctx.tokensOfActor(actor)[0] ?? null, c = from ? ctx.combatOfToken(from) : null;
    if (!feat || !from || !c?.started || !ctx.isAlive(target)) return null;
    const key = `${c.id}|${c.round}|${c.turn}|${actor.id}`;
    const melee = /M$/.test(String(item?.system?.type?.value ?? "")); // simpleM / martialM
    const ok = V.shieldBash({ feat: true, hit: true, melee, weapon: item?.type === "weapon", distanceFt: ctx.distFt?.(from, target) ?? 5, attackAction: true,
      ownTurn: c.combatant?.tokenId === from.id, shield: hasShield(actor), usedThisTurn: bashUsed.has(key) });
    if (!ok) return null;
    const user = ctx.ownerOf(actor);
    if (!user) return null;
    const str = Number(actor.system?.abilities?.str?.mod) || 0, prof = Number(actor.system?.attributes?.prof) || 2, dc = V.shieldBashDc({ str, prof });
    const ans = await ctx.prompts()?.ask({ userId: user.id, kind: "shield-bash", title: `${feat.name}: golpe de escudo`, timeoutMs: 15000,
      html: `<p>Has impactado a <b>${esc(target.name)}</b>. ¿Le golpeas con el escudo? Salvación de Fuerza CD ${dc}; si la falla, eliges el efecto (una vez por turno).</p>`,
      buttons: [{ id: "push", label: "Empujar 5 ft" }, { id: "prone", label: "Derribar" }, { id: "no", label: "No" }], data: {} });
    if (!ans?.answered || !["push", "prone"].includes(ans.button) || !ctx.isAlive(target)) return null;
    bashUsed.add(key);
    const sv = (await target.actor.rollSavingThrow({ ability: "str", target: dc }, { configure: false }, { create: true }).catch(() => null))?.[0] ?? null;
    const saved = !!sv && Number(sv.total) >= dc;
    let result = saved ? "salva" : ans.button;
    if (!saved && ans.button === "prone") await target.actor.toggleStatusEffect?.("prone", { active: true }).catch(() => {});
    if (!saved && ans.button === "push") {
      const r = await ctx.pushToken(target.parent, from, target, Math.max(1, Math.round(5 / (Number(target.parent.grid?.distance) || 5)))).catch(() => ({ cells: 0, why: "error" }));
      if (!r.cells) result = `no se mueve (${r.why})`;
    }
    await ctx.addEvent({ type: "pc-shield-bash", pc: actor.name, target: target.name, dc, total: sv?.total ?? null, saved, option: ans.button, result });
    await ctx.say(target.parent, `<p><i>${esc(actor.name)} golpea con el escudo a ${esc(target.name)} (Fuerza ${sv?.total ?? "?"} vs CD ${dc}): ${saved ? "resiste" : ans.button === "prone" ? "queda derribado" : result === "push" ? "retrocede 5 ft" : esc(result)}.</i></p>`);
    return result;
  }

  current = { interpose };
  return { interpose, offerShieldBash, fixEffectStart, heavyArmor, heavyArmorLast, chargesOf, forceCharges, clientInitFirst, clientInit, onPreUse, onPreConsume, onConsumption, rollMarks, marksOn, offerPull, useSwarm };
}
