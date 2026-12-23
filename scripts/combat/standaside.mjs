// v1.1.21 (#9, usuario 22/12): dentro de la mazmorra resuelve siempre el motor del módulo. Los módulos del entorno Midi siguen encendidos,
// pero no actúan sobre quien está dentro. Midi-QOL ya se aparta en combat/engine.mjs; aquí, los demás:
//
//   CAT, y con él las macros de Cauldron y de MISC   sus eventos no se ejecutan para un actor que está en una instancia
//   Gambit's Premades                                no pone sus regiones de ataque de oportunidad en nuestros combates
//   aviso de acciones legendarias de CAT             no detiene el cambio de turno de nuestros combates
//
// Criterio: por actor y por escena, nunca por usuario ni tocando sus ajustes, que son del mundo y afectan a la campaña. No se copia
// código de ellos: se envuelven sus funciones públicas. Si una no existe en la versión instalada, se avisa al GM y todo sigue.

import { dungeonSceneOfActor, inInstance, isDungeonCombat } from "../dungeon/scope.mjs";

const WRAPPED = Symbol.for("mazmorras-diarias.standaside");
const NAMES = { cat: "CAT", "chris-premades": "Cauldron", "gambits-premades": "Gambit's Premades", "midi-item-showcase-community": "MISC" };
const list = (c) => (c ? (Array.isArray(c) ? c : c.contents ?? [...c]) : []);
const active = (id) => { const m = game.modules?.get?.(id); return m?.active ? m : null; };
const setting = (ns, key) => { try { return game.settings.get(ns, key); } catch (err) { return undefined; } };

/** Eventos parados, por módulo. */
export const stood = { cat: 0, gambits: 0, legendary: 0 };

/** ¿Este evento de CAT es de alguien que está dentro? Por el actor; si no hay, por el token, las regiones o la escena. */
function eventInside(ev) {
  const actor = ev?.actor ?? ev?.token?.actor ?? null;
  if (actor) return !!dungeonSceneOfActor(actor, game.scenes);
  const doc = ev?.token ?? list(ev?.regions)[0] ?? list(ev?.tokens)[0] ?? null;
  return inInstance(doc?.parent ?? ev?.scene ?? null);
}
/** Sustituye proto[name]: dentro devuelve lo mismo que sin macros (un valor verdadero en un evento previo cancelaría la acción). */
function wrapRun(proto, name, isAsync) {
  if (!proto || !Object.hasOwn(proto, name) || typeof proto[name] !== "function") return false;
  if (proto[name][WRAPPED]) return true;
  const original = proto[name];
  const fn = function (...args) {
    let inside = false;
    try { inside = eventInside(this); } catch (err) { inside = false; }
    if (!inside) return original.apply(this, args);
    stood.cat += 1;
    const out = args[0]?.multiResult ? [] : undefined;
    return isAsync ? Promise.resolve(out) : out;
  };
  fn[WRAPPED] = true;
  proto[name] = fn;
  return true;
}

/**
 * El aviso de legendarias de CAT detiene el cambio de turno y pregunta al GM; GM-Auto no contesta y el combate se pararía. En nuestros
 * combates se le hace ver que ya ha preguntado (en memoria, sin guardar nada). Se registra en `init`, antes que CAT.
 */
export function standasideEarly() {
  Hooks.on("preUpdateCombat", (combat, changes) => {
    try {
      if (!active("cat") || !setting("cat", "legendaryActionsPrompt") || !("turn" in (changes ?? {}) || "round" in (changes ?? {})) || !isDungeonCombat(combat, game.scenes)) return;
      const cur = combat.current ?? {}, own = combat.flags?.cat?.legendaryActions;
      const same = own?.round === cur.round && own?.turn === cur.turn;
      if (same && own.prompted) return;
      combat.flags ??= {};
      combat.flags.cat = { ...(combat.flags.cat ?? {}), legendaryActions: { round: cur.round, turn: cur.turn, used: same ? list(own.used) : [], prompted: true } };
      stood.legendary += 1;
    } catch (err) { console.warn("mazmorras-diarias | aviso de legendarias de CAT", err); }
  });
}

/**
 * En `ready` de todos los navegadores.
 * @returns {{ modules: object, aside: string[], missing: string[], summary: Function }}
 */
export function installStandaside({ MOD, addEvent = () => null } = {}) {
  const modules = {}, aside = [], missing = [], notes = [];
  for (const id of Object.keys(NAMES)) { const m = active(id); if (m) modules[id] = m.version ?? "?"; }
  const attempt = () => {
    aside.length = 0; missing.length = 0;
    if (modules.cat) {
      const E = globalThis.cat?.lib?.Events ?? null, base = E?.CatEvent?.prototype ?? null;
      const okRun = wrapRun(base, "run", true), okSync = wrapRun(base, "runSync", false), okRegion = wrapRun(E?.RegionEvent?.prototype, "run", true);
      (okRun ? aside : missing).push("cat:run"); (okSync ? aside : missing).push("cat:runSync"); (okRegion ? aside : missing).push("cat:regiones");
    }
    if (modules["gambits-premades"]) {
      const g = globalThis.game?.gps ?? null, f = g?.enableOpportunityAttack;
      if (typeof f !== "function") missing.push("gambits:oportunidad");
      else {
        if (!f[WRAPPED]) {
          const fn = async function (doc, ...rest) {
            const combat = doc?.documentName === "Combatant" || (doc?.parent && !doc?.combatants) ? doc.parent ?? doc.combat : doc;
            if (isDungeonCombat(combat, game.scenes)) { stood.gambits += 1; return undefined; }
            return f.call(this, doc, ...rest);
          };
          fn[WRAPPED] = true;
          try { g.enableOpportunityAttack = fn; } catch (err) { /* solo lectura */ }
        }
        (g.enableOpportunityAttack[WRAPPED] ? aside : missing).push("gambits:oportunidad");
      }
    }
  };
  const summary = () => ({ modules, aside: [...aside], missing: [...missing], stood: { ...stood } });
  const report = () => {
    if (!Object.keys(modules).length) return;
    if (missing.length) notes.push(`no se ha podido apartar ${missing.join(", ")} en la versión instalada (${Object.entries(modules).map(([k, v]) => `${NAMES[k]} ${v}`).join(", ")}). Dentro de la mazmorra puede haber daños o ventanas dobles`);
    if (modules.cat && setting("cat", "legendaryActionsPrompt")) notes.push("el aviso de acciones legendarias de CAT está encendido. En los combates de la mazmorra no se usa: las legendarias las juega el módulo");
    const add = modules["chris-premades"] ? Number(setting("chris-premades", "addActions")) || 0 : 0;
    if (add) notes.push("«addActions» de Cauldron está encendido y añade un objeto a los tokens nuevos. El módulo no lo usa en la mazmorra");
    addEvent({ type: "standaside", ...summary(), notes });
    if (game.user?.isGM && notes.length) ui.notifications?.warn?.(`Mazmorras diarias: ${notes.join(". Además, ")}.`);
    if (missing.length) console.warn(`${MOD} | módulos que no se han podido apartar`, summary());
  };
  attempt();
  // Gambit's crea sus funciones en su propio `ready`, que puede ir después del nuestro: si falta algo, se mira otra vez.
  if (missing.length && !globalThis.__MAZMORRA_TEST__) setTimeout(() => { attempt(); report(); }, 3000); else report();
  return { modules, aside, missing, summary, attempt };
}
