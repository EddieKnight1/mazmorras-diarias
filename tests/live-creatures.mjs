// v1.1.13: criaturas del SRD 5.2 «vivas» para JUGAR turnos en Node (no solo auditarlas). Convierte los datos del compendio
// (tests/fixtures/actors24-srd52.json) en actores del Foundry simulado con la forma de dnd5e 6.1.2: actividades en
// colección, CD preparada como en `BaseSaveActivityData.prepareFinalData`, usos y recarga en el OBJETO.
import fs from "node:fs";
import * as F from "./foundry-stub.mjs";

const MOD = "mazmorras-diarias";
const AB = ["str", "dex", "con", "int", "wis", "cha"];
const mod = (v) => Math.floor(((Number(v) || 10) - 10) / 2);
export const loadCreatures = (root) => JSON.parse(fs.readFileSync(`${root}/tests/fixtures/actors24-srd52.json`, "utf8"));
export const profOf = (cr) => Math.max(2, 1 + Math.ceil((Number(cr) || 0) / 4));

/**
 * CD como la prepara dnd5e 6.1.2 (module/data/activity/save-data.mjs, release-6.1.2): con cálculo manda la característica
 * (la fórmula se ignora); sin cálculo, la fórmula. Referencia INDEPENDIENTE de la del módulo, para compararlas.
 */
export function dnd5eDc(act, itemType, { mods, prof, spellAb }) {
  let calc = act.save.dc.calculation;
  if (calc === "initial") calc = itemType === "spell" ? "spellcasting" : "";
  const dcOf = (k) => 8 + prof + (mods[k] ?? 0);
  if (calc) return dcOf(AB.includes(calc) ? calc : spellAb);
  const f = String(act.save.dc.formula ?? "");
  const x = f.replace(/@attributes\.spell\.dc/g, dcOf(spellAb)).replace(/@mod/g, mods[act.save.ability?.[0]] ?? 0).replace(/@prof/g, prof);
  return x.trim() ? Function(`"use strict";return (${x})`)() : 0;
}

/** Actor simulado a partir de los datos. `dc: "missing"` deja `save.dc.value` vacío (peor caso: la CD no llega preparada). */
export function liveCreature(data, { dc = "ready", translate = false } = {}) {
  const mods = Object.fromEntries(AB.map((k) => [k, mod(data.system.abilities?.[k]?.value)]));
  const prof = profOf(data.system.details.cr);
  const spellAb = data.system.attributes?.spellcasting || "int";
  const a = F.mkActor({ name: data.name, hp: 200, max: 200, int: Number(data.system.abilities?.int?.value) || 10, ctype: data.folder });
  a.system.abilities = Object.fromEntries(AB.map((k) => [k, { value: Number(data.system.abilities?.[k]?.value) || 10, mod: mods[k], dc: 8 + prof + mods[k] }]));
  a.system.attributes.prof = prof;
  a.system.attributes.spellcasting = spellAb;
  a.system.attributes.spell = { dc: 8 + prof + (mods[spellAb] ?? 0) };
  a.system.details.cr = data.system.details.cr;
  a.system.spells = {};
  // v1.1.14: velocidades, sentidos, tamaño y defensas de la ficha.
  if (data.system.attributes?.movement) a.system.attributes.movement = { ...data.system.attributes.movement };
  if (data.system.attributes?.senses) a.system.attributes.senses = { ranges: { ...data.system.attributes.senses } };
  if (data.system.traits) a.system.traits = { ...a.system.traits, ...data.system.traits };
  if (translate) a.flags.babele = { originalPayload: { items: Object.fromEntries(data.items.map((d) => [d.name, { description: d.system.description.value }])) } };
  for (const d of data.items) {
    const it = { id: d._id, _id: d._id, name: d.name, type: d.type, uuid: `${a.uuid}.Item.${d._id}`, documentName: "Item", flags: structuredClone(d.flags ?? {}), img: "x.png", parent: a, actor: a };
    it.effects = new F.Coll((d.effects ?? []).map((e) => ({ ...e, id: e._id, name: e.name ?? (e.statuses ?? []).join("+"), statuses: new Set(e.statuses ?? []), transfer: false,
      toObject() { return { name: this.name, statuses: [...this.statuses], changes: e.changes ?? [] }; } })));
    const u = d.system.uses ?? { max: "", spent: 0, recovery: [] };
    const s = { ...d.system, description: { value: translate ? d.system.description.value.replace(/\[\[[^\]]*\]\]/g, "") : d.system.description.value }, properties: new Set(d.system.properties ?? []),
      uses: { max: Number(u.max) || (u.max ? 1 : 0), spent: 0, recovery: u.recovery ?? [], get value() { return Math.max(0, this.max - this.spent); } } };
    if (translate) it.flags.babele = { originalPayload: { description: d.system.description.value }, originalName: d.name };
    s.activities = new F.Coll((d.system.activities ?? []).map((x) => {
      const avg = Number(x.avg) || 0;
      const act = { ...x, id: x._id, item: it, actor: a, parent: { parent: it }, _source: { attack: { type: { value: x.attack?.type?.value || (d.system.type?.value?.endsWith("R") ? "ranged" : "melee") } }, save: structuredClone(x.save) },
        attack: { type: { value: x.attack?.type?.value || "melee" } }, uses: { max: Number(x.uses?.max) || 0, spent: 0, recovery: x.uses?.recovery ?? [] },
        effects: (x.effects ?? []).map((r) => ({ ...r, effect: it.effects.get(r._id) })), damage: { ...x.damage, parts: (x.damage?.parts ?? []).map(() => ({ types: new Set(["fire"]) })) },
        getDamageConfig: () => ({ rolls: avg ? [{ parts: [String(avg)] }] : [] }),
        rollAttack: async () => [{ total: 25, isCritical: false, isFumble: false, formula: "1d20" }], rollDamage: async () => [{ total: Math.round(avg) || 1, options: { type: x.type === "heal" ? "healing" : "fire" } }] };
      // dnd5e rellena el alcance y el área de la actividad con los del conjuro si no los cambia (_setOverride).
      if (d.type === "spell" && !x.target?.override && d.system.target) act.target = d.system.target;
      if (d.type === "spell" && !x.range?.override && d.system.range) act.range = { ...d.system.range };
      if (x.save) act.save = { ability: new Set(x.save.ability ?? []), dc: { ...x.save.dc, value: dc === "ready" ? dnd5eDc(x, d.type, { mods, prof, spellAb }) : undefined } };
      return act;
    }));
    it.system = s;
    it.update = async (ch) => { for (const [k, v] of Object.entries(ch)) { const p = k.split("."); if (p[1] === "activities") s.activities.get(p[2]).uses.spent = v; else if (k === "system.uses.spent") s.uses.spent = v; } };
    it.delete = async () => a.items.delete(it.id);
    it.getFlag = (m, k) => it.flags?.[m]?.[k];
    a.items.set(it.id, it);
    F.uuids.set(it.uuid, it);
  }
  return a;
}

/**
 * Juega `rounds` turnos de la criatura contra un PJ solo. `between(round, ctx)` permite preparar el estado del PJ.
 * Devuelve { events, pcA, npcA, results }.
 */
export async function duel(M, data, { rounds = 10, distFt = 40, saveTotal = 1, between = null, creature = {}, rotation = null, walls = [] } = {}) {
  const s = F.mkScene({ global: true, walls });
  const pcA = F.mkActor({ name: "Héroe", type: "character", owner: true, hp: 9e6, max: 9e6, ac: 10 });
  const npcA = liveCreature(data, creature);
  const pc = F.mkToken(s, pcA, { c: 4, r: 10, disposition: 1 });
  const npc = F.mkToken(s, npcA, { c: 4 + Math.round(distFt / 5), r: 10 });
  pc.documentName = npc.documentName = "Token";
  pc.actorLink = true;
  // Como Foundry: las claves con puntos de update() van anidadas (el contador de turnos del token vive en un flag).
  for (const tk of [pc, npc]) {
    const base = tk.update;
    tk.update = async function (u) { const flat = {}; for (const [k, v] of Object.entries(u)) { if (!k.includes(".")) { flat[k] = v; continue; } const ks = k.split("."); let o = this; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } return base.call(this, flat); };
  }
  if (rotation) npc.flags[MOD] = { rotation };
  const mk = (id, tk) => ({ id, tokenId: tk.id, token: tk, actor: tk.actor, name: tk.name, hasPlayerOwner: tk.actor.type === "character", hidden: false, defeated: false, getFlag() { return null; }, async setFlag() {}, async update(u) { Object.assign(this, u); } });
  const combat = { id: F.nid("c"), started: true, round: 1, turn: 1, combatants: new F.Coll([mk("pc", pc), mk("npc", npc)]), flags: { [MOD]: { encounter: true } }, _source: { scene: s.id }, scene: s,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async nextTurn() {}, async delete() { game.combats.delete(this.id); } };
  combat.combatant = combat.combatants.get("npc");
  game.combats.set(combat.id, combat);
  globalThis.__saveTotal = saveTotal;
  const label = `${data.name} ${npc.id}`; // nombre único: los eventos de este duelo se filtran por él
  npc.name = npcA.name = label;
  const results = [];
  for (let r = 1; r <= rounds; r++) {
    combat.round = r;
    if (between) await between(r, { pcA, npcA, pc, npc, combat, scene: s });
    await M.npcTurnStartRecover?.(combat, combat.combatant);
    results.push(await M.npcTurn(combat, combat.combatant, `${combat.id}:${r}:npc`));
  }
  const events = M.allEvents().filter((e) => e.npc === label);
  game.combats.delete(combat.id);
  game.scenes.delete(s.id);
  return { events, pcA, npcA, pc, npc, results, combat, scene: s };
}
