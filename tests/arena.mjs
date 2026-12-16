// v1.1.15: arranque y banco de combate (un PJ, una aliada y una criatura viva del SRD) para las pruebas jugadas de la 1.1.15. El mismo
// proceso hace de ejecutor y de navegador del jugador.
import * as F from "./foundry-stub.mjs";
import * as L from "./live-creatures.mjs";
import * as Mi from "./midi-fake.mjs";

const MOD = "mazmorras-diarias";
export async function arena(root) {
globalThis.__MAZMORRA_TEST__ = true;
const E = await import(`${root}/scripts/combat/engine.mjs`);
Mi.installSystem("14.7");
game.user.targets = new Set();
await import(`${root}/scripts/main.mjs`);
Hooks.callAll("init");
F.setSetting("executorUser", "gm1");
Hooks.callAll("ready");
const M = globalThis.__mazmorra;
for (const k of ["pcSavesInBrowser", "npcFlee", "oaPcToNpc"]) F.setSetting(k, false);
const ALL = L.loadCreatures(root).filter((a) => a.system.details.cr != null);
const get = (name) => ALL.find((a) => a.name === name);
const PLAYER = F.gmUser; // el mismo proceso hace de los dos navegadores (los hooks de uso y tirada solo saltan en quien tira)

/** Escena con un PJ, un aliado y una criatura en combate. El navegador es el del jugador; el ejecutor, el mismo proceso. */
function fight(creature, mode, { hp = 100, ac = null } = {}) {
  Mi.installSystem(mode); E.resetEngine(); const engine = E.installEngine();
  const s = F.mkScene({ global: true });
  const pcA = F.mkActor({ name: "Héroe", type: "character", owner: true, hp: 50, max: 60 }), allyA = F.mkActor({ name: "Aliada", type: "character", owner: true, hp: 10, max: 40 });
  const npcA = creature ? L.liveCreature(get(creature)) : F.mkActor({ name: "Orco", hp, max: hp, ac: 13 });
  Object.assign(npcA.system.attributes.hp, { value: hp, max: hp }); if (ac) npcA.system.attributes.ac.value = ac;
  const pc = F.mkToken(s, pcA, { c: 5, r: 5, disposition: 1 }), ally = F.mkToken(s, allyA, { c: 5, r: 6, disposition: 1 }), npc = F.mkToken(s, npcA, { c: 6, r: 5 });
  for (const k of [pc, ally, npc]) k.documentName = "Token";
  pc.actorLink = ally.actorLink = true;
  const cb = (id, tk) => ({ id, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name, getFlag() {}, async setFlag() {}, async update(u) { Object.assign(this, u); } });
  const combat = { id: F.nid("c"), started: true, round: 1, turn: 0, combatants: new F.Coll([cb("a", pc), cb("b", ally), cb("n", npc)]), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s, async delete() { game.combats.delete(this.id); }, async nextTurn() {} };
  combat.combatant = combat.combatants.get("a");
  game.combats.set(combat.id, combat);
  globalThis.canvas = { scene: s, tokens: { setTargets: (ids) => Mi.target(...ids.map((i) => s.tokens.get(i))) } };
  Mi.midiRuns.length = 0; Mi.dice.attack = []; Mi.dice.damage = []; Mi.dice.crit = false;
  game.user = PLAYER; Mi.target(npc);
  const from = M.allEvents().length;
  return { engine, s, pcA, allyA, npcA, pc, ally, npc, combat, hp: () => npcA.system.attributes.hp.value, events: (type) => M.allEvents().slice(from).filter((e) => !type || e.type === type),
    done() { game.user = F.gmUser; globalThis.canvas = null; game.combats.delete(combat.id); game.scenes.delete(s.id); } };
}
await Mi.settle(60); // la limpieza de arranque borra los combates que encuentra
return { M, E, ALL, get, PLAYER, fight };
}
