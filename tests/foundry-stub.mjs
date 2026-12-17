// Foundry simulado mínimo para cargar el módulo en Node y probar funciones con documentos falsos.
export class Coll extends Map {
  constructor(items = []) { super(items.map((x) => [x.id, x])); }
  get contents() { return [...this.values()]; }
  get size() { return super.size; }
  filter(f) { return this.contents.filter(f); }
  find(f) { return this.contents.find(f); }
  some(f) { return this.contents.some(f); }
  map(f) { return this.contents.map(f); }
  getName(n) { return this.contents.find((x) => x.name === n); }
  [Symbol.iterator]() { return this.values(); }
}

/**
 * v1.1.2 (punto 28): combates del simulador con la API de documentos que usa el módulo (Combat#createEmbeddedDocuments,
 * getFlag/setFlag). Las pruebas montan combates como objetos sueltos; al guardarlos en game.combats se completan.
 */
export function mkCombatant(data = {}) {
  const cb = { id: data.id ?? `cbt${Math.random().toString(36).slice(2, 8)}`, flags: {}, ...data };
  cb.getFlag ??= function (m, k) { return this.flags?.[m]?.[k]; };
  cb.setFlag ??= async function (m, k, v) { ((this.flags ??= {})[m] ??= {})[k] = v; return this; };
  cb.unsetFlag ??= async function (m, k) { delete this.flags?.[m]?.[k]; return this; };
  cb.update ??= async function (d) { Object.assign(this, d); return this; };
  return cb;
}
export class CombatColl extends Coll {
  set(id, c) {
    if (c && typeof c === "object") {
      c.flags ??= {};
      c.getFlag ??= function (m, k) { return this.flags?.[m]?.[k]; };
      c.setFlag ??= async function (m, k, v) { ((this.flags ??= {})[m] ??= {})[k] = v; return this; };
      c.update ??= async function (d) { Object.assign(this, d); return this; };
      c.createEmbeddedDocuments ??= async function (type, list) {
        if (type !== "Combatant") throw new Error(`stub: tipo incrustado ${type} no simulado en Combat`);
        const out = (list ?? []).map((d) => mkCombatant(d));
        for (const x of out) this.combatants.set(x.id, x);
        return out;
      };
      c.deleteEmbeddedDocuments ??= async function (type, ids) { for (const i of ids ?? []) this.combatants.delete(i); return ids; };
    }
    return super.set(id, c);
  }
}

/**
 * v1.1.2 (punto 28): un error inesperado del módulo durante la integración hace fallar la suite (antes solo se veía en la
 * salida, que `npm test` manda a /dev/null). Las pruebas que provocan un error a propósito lo declaran con `expectError`.
 */
export const consoleErrors = [];
const expected = [];
export const expectError = (re) => { expected.push(re); };
const origError = console.error.bind(console);
console.error = (...a) => {
  const text = a.map((x) => (x instanceof Error ? `${x.message}` : String(x))).join(" ");
  const i = expected.findIndex((re) => re.test(text));
  if (i >= 0) expected.splice(i, 1); else consoleErrors.push(text);
  origError(...a);
};
export function assertNoUnexpectedErrors() {
  if (consoleErrors.length) {
    process.stderr.write(`errores inesperados en la integración (${consoleErrors.length}):\n  ${consoleErrors.join("\n  ")}\n`);
    return false;
  }
  return true;
}

const hooks = new Map();
let hid = 0;
globalThis.Hooks = {
  on(n, f) { const id = ++hid; if (!hooks.has(n)) hooks.set(n, []); hooks.get(n).push({ id, f, once: false }); return id; },
  once(n, f) { const id = ++hid; if (!hooks.has(n)) hooks.set(n, []); hooks.get(n).push({ id, f, once: true }); return id; },
  off(n, id) { const l = hooks.get(n); if (l) hooks.set(n, l.filter((h) => h.id !== id && h.f !== id)); },
  call(n, ...a) { for (const h of [...(hooks.get(n) ?? [])]) { if (h.once) this.off(n, h.id); if (h.f(...a) === false) return false; } return true; },
  callAll(n, ...a) { for (const h of [...(hooks.get(n) ?? [])]) { if (h.once) this.off(n, h.id); h.f(...a); } return true; },
  _hooks: hooks
};

const settings = new Map();
const registered = new Map();
export const chat = [];
export const notes = [];
export const sockets = [];

globalThis.CONST = {
  WALL_SENSE_TYPES: { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 },
  WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 }, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 },
  WALL_DIRECTIONS: { BOTH: 0, LEFT: 1, RIGHT: 2 }, GRID_DIAGONALS: { EQUIDISTANT: 0, EXACT: 1, APPROXIMATE: 2, RECTILINEAR: 3, ALTERNATING_1: 4, ALTERNATING_2: 5, ILLEGAL: 6 },
  TOKEN_DISPOSITIONS: { HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 }, ACTIVE_EFFECT_MODES: { ADD: 2 }, GRID_TYPES: { SQUARE: 1 },
  DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 }
};
globalThis.CONFIG = { DND5E: { abilities: { str: { abbreviation: "Fue" }, dex: { abbreviation: "Des" }, con: { abbreviation: "Con" }, wis: { abbreviation: "Sab" } } }, Canvas: {} };
class App { constructor() {} render() { return this; } close() {} }
globalThis.foundry = {
  applications: { api: { ApplicationV2: App, DialogV2: { confirm: async () => globalThis.__confirm ?? false, prompt: async () => null, wait: async () => null } } },
  utils: { randomID: () => Math.random().toString(36).slice(2, 18), deepClone: (x) => structuredClone(x), hasProperty: (o, p) => p.split(".").reduce((a, k) => (a && k in a ? a[k] : undefined), o) !== undefined }
};
globalThis.ui = { notifications: { info: (t) => notes.push(["info", t]), warn: (t) => notes.push(["warn", t]), error: (t) => notes.push(["error", t]) } };
globalThis.ChatMessage = { implementation: { create: async (d) => { chat.push(d); return d; } }, getSpeakerActor: () => null };
globalThis.Actor = class Actor {};
globalThis.canvas = null;
globalThis.document = { visibilityState: "visible", createElement: () => ({ style: {}, appendChild() {}, addEventListener() {}, querySelector: () => null }), body: { appendChild() {} }, getElementById: () => null };
globalThis.window = globalThis;
let rollQueue = [];
export const queueRolls = (...v) => { rollQueue.push(...v); };
globalThis.Roll = class Roll {
  constructor(f) { this.formula = f; }
  async evaluate() { this.total = rollQueue.length ? rollQueue.shift() : 3; return this; }
  async toMessage(d) { chat.push({ roll: this.formula, total: this.total, ...d }); }
};
export const uuids = new Map();
globalThis.fromUuid = async (u) => uuids.get(u) ?? null;
globalThis.fromUuidSync = (u) => uuids.get(u) ?? null;
globalThis.Folder = { implementation: { create: async (d) => ({ id: "f1", ...d }) } };

export const gmUser = { id: "gm1", name: "GM-Servidor", isGM: true, active: true, role: 4 };
export const players = [{ id: "u1", name: "Eddie", isGM: false, active: true, role: 1 }];

globalThis.game = {
  user: gmUser,
  users: new Coll([gmUser, ...players]),
  data: { users: [{ _id: "gm1", name: "GM-Servidor", role: 4 }], scenes: [] },
  system: { version: "6.1.0" },
  modules: new Coll([{ id: "mazmorras-diarias", active: true, version: "1.0.0" }]),
  settings: {
    register(m, k, d) { registered.set(`${m}.${k}`, d); if (!settings.has(`${m}.${k}`)) settings.set(`${m}.${k}`, /PauseSec$/.test(k) ? 0 : structuredClone(d.default)); }, // v1.1.18: las pruebas juegan sin pausas
    registerMenu() {},
    get settings() { return registered; },
    get(m, k) { const key = `${m}.${k}`; if (!registered.has(key) && !settings.has(key)) throw new Error(`setting ${key} no registrado`); return settings.get(key); },
    async set(m, k, v) { settings.set(`${m}.${k}`, v); registered.get(`${m}.${k}`)?.onChange?.(v); return v; }
  },
  socket: { on() {}, emit(ch, msg) { sockets.push(msg); } },
  actors: new Coll(), scenes: new Coll(), combats: new CombatColl(), folders: new Coll(), tables: new Coll(), macros: new Coll(), packs: new Coll()
};
game.users.activeGM = gmUser;
export const setSetting = (k, v) => settings.set(`mazmorras-diarias.${k}`, v);

/* ---------- documentos falsos ---------- */
let idn = 0;
export const nid = (p = "x") => `${p}${++idn}`;

/** v1.1.14: datos en bruto de un actor simulado, como `toObject()` en Foundry (la auditoría total los lee). */
export function rawActor(a) {
  const plain = (v, seen = new Set()) => {
    if (v === null || typeof v !== "object") return typeof v === "function" ? undefined : v;
    if (seen.has(v)) return undefined;
    const s2 = new Set(seen).add(v);
    if (v instanceof Map) return [...v.values()].map((x) => plain(x, s2));
    if (v instanceof Set || Array.isArray(v)) return [...v].map((x) => plain(x, s2));
    const out = {};
    for (const k of Object.keys(v)) { if (["actor", "item", "parent", "token", "_source"].includes(k)) continue; const x = plain(v[k], s2); if (x !== undefined) out[k] = x; }
    return out;
  };
  return { _id: a.id, name: a.name, type: a.type, flags: plain(a.flags), system: plain(a.system), items: [...(a.items ?? [])].map((i) => ({ _id: i.id, type: i.type ?? "feat", name: i.name, flags: plain(i.flags ?? {}), effects: plain(i.effects ?? []), system: plain(i.system ?? {}) })) };
}

export function mkActor({ name, type = "npc", hp = 10, max = 10, ac = 12, owner = false, statuses = [], abilities = {}, int = 10, ctype = "humanoid", items = [] } = {}) {
  const a = new globalThis.Actor();
  Object.assign(a, {
    toObject() { return rawActor(this); },
    id: nid("a"), name, type, hasPlayerOwner: owner, isOwner: true, statuses: new Set(statuses), flags: {}, img: "x.png",
    prototypeToken: { texture: { src: "x.png" } },
    system: { attributes: { hp: { value: hp, max, temp: 0 }, ac: { value: ac }, movement: { walk: 30 }, prof: 2, death: { success: 0, failure: 0 } },
      abilities: { str: { mod: 3, value: 16 }, dex: { mod: 2, value: 14 }, con: { mod: 1, value: 12 }, int: { mod: 0, value: int }, wis: { mod: 0, value: 10 }, ...abilities },
      details: { type: { value: ctype }, cr: 1 }, traits: { size: "med" }, currency: {} },
    effects: new Coll(), items: new Coll(items),
    applied: [],
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async unsetFlag(m, k) { delete this.flags?.[m]?.[k]; },
    testUserPermission(u) { return owner ? u.id === "u1" || u.isGM : u.isGM; },
    // Como dnd5e 6.1.2 (module/documents/actor/actor.mjs): calcula, avisa con sus tres hooks y escribe lo que digan en `updates`.
    async applyDamage(input, opts = {}) {
      this.applied.push({ parts: input, opts });
      const parts = input.map((p) => ({ ...p }));
      if (globalThis.Hooks.call("dnd5e.preCalculateDamage", this, parts, opts) === false) return this;
      const mult = opts.multiplier ?? 1;
      let amount = 0, temp = 0;
      for (const p of parts) { if (p.type === "temphp") temp += p.value; else { p.value = p.type === "healing" ? -Math.floor(p.value * (p.dgAbsorbed ? mult : 1)) : Math.floor(p.value * mult); amount += p.value; } }
      if (globalThis.Hooks.call("dnd5e.calculateDamage", this, parts, opts) === false) return this;
      const hp = this.system.attributes.hp;
      const updates = { "system.attributes.hp.value": Math.max(0, Math.min(hp.max, hp.value - amount)) };
      if (globalThis.Hooks.call("dnd5e.preApplyDamage", this, amount, updates, opts) === false) return this;
      hp.value = updates["system.attributes.hp.value"]; hp.temp += temp;
      return this;
    },
    async update(u) { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = this; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } },
    async toggleStatusEffect(s, { active }) { if (active) this.statuses.add(s); else this.statuses.delete(s); },
    async createEmbeddedDocuments(type, list) { const out = list.map((d) => ({ id: nid("e"), ...d, statuses: new Set(d.statuses ?? []) })); for (const e of out) this.effects.set(e.id, e); return out; },
    async deleteEmbeddedDocuments(type, ids) { for (const id of ids) this.effects.delete(id); },
    async rollSavingThrow(cfg = {}) {
      const config = { ...cfg, subject: this, rolls: [{ parts: [] }] };
      globalThis.Hooks.call("dnd5e.preRollSavingThrow", config, {}, {});
      const extra = config.rolls[0].parts.reduce((s, p) => s + (parseInt(p) || 0), 0), adv = !!config.advantage && !config.disadvantage, dis = !!config.disadvantage && !config.advantage;
      (globalThis.__saves ??= []).push({ actor: this.name, ability: config.ability, advantage: adv, disadvantage: dis, auto: extra > 0 });
      return [{ total: (globalThis.__saveTotal ?? 5) + extra, hasAdvantage: adv, hasDisadvantage: dis }];
    }
  });
  game.actors.set(a.id, a);
  uuids.set(`Actor.${a.id}`, a);
  a.uuid = `Actor.${a.id}`;
  return a;
}

export function mkScene({ name = "S", walls = [], lights = [], darkness = 0, global = false, instance = "run-test" } = {}) {
  const s = {
    id: nid("s"), name, grid: { size: 100, distance: 5, units: "ft", diagonals: 0, type: 1 }, width: 2000, height: 2000,
    environment: { darknessLevel: darkness, globalLight: { enabled: global } },
    walls: new Coll(walls.map((w) => ({ id: nid("w"), move: 20, sight: 20, light: 20, door: 0, ds: 0, dir: 0, ...w, async update(u) { Object.assign(this, u); } }))),
    lights: new Coll(lights.map((l) => ({ id: nid("l"), hidden: false, walls: true, rotation: 0, ...l }))),
    tokens: new Coll(), regions: new Coll(), levels: new Coll(), flags: { "mazmorras-diarias": { watch: true, instance: instance ?? undefined } },
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; },
    async updateEmbeddedDocuments(type, list) { for (const { _id, ...u } of list) { const d = this.tokens.get(_id); for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = d; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } } return list; }
  };
  game.scenes.set(s.id, s);
  return s;
}

export function mkToken(scene, actor, { c, r, disposition = -1, w = 1, h = 1, light = null } = {}) {
  const t = {
    id: nid("t"), name: actor.name, actor, actorId: actor.id, parent: scene, x: c * 100, y: r * 100, _source: { x: c * 100, y: r * 100 },
    width: w, height: h, disposition, hidden: false, level: null, sight: { enabled: true, range: 0 }, detectionModes: [], light: light ?? { dim: 0, bright: 0 },
    flags: {}, rotation: 0,
    getFlag(m, k) { return this.flags?.[m]?.[k]; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; }, async unsetFlag(m, k) { delete this.flags?.[m]?.[k]; },
    async update(u) { Object.assign(this, u); if ("x" in u || "y" in u) this._source = { x: this.x, y: this.y }; },
    hasStatusEffect(s) { return actor.statuses.has(s); },
    async move(wps) { const last = wps.at(-1); this.x = last.x; this.y = last.y; this._source = { x: this.x, y: this.y }; globalThis.Hooks.callAll("updateToken", this, { x: this.x, y: this.y }); return true; }
  };
  t.uuid = `Scene.${scene.id}.Token.${t.id}`;
  uuids.set(t.uuid, t);
  actor.token = actor.type === "npc" ? t : null;
  actor.isToken = actor.type === "npc";
  scene.tokens.set(t.id, t);
  return t;
}
