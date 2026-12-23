// v1.1.15: actividades de dnd5e 6.1.2 y las clases con las que Midi-QOL 14.7.1 las sustituye, reducidas a lo que decide quién
// resuelve. Copian la ESTRUCTURA real: dnd5e `module/documents/activity/{mixin,attack,save,heal}.mjs` (orden de hooks y
// mensajes con los datos en `system`) y Midi `src/module/activities/*.ts` (clase mixin con `isMidiActivity` sobre la de dnd5e
// y otra por tipo encima, puestas en CONFIG.DND5E.activityTypes). Si Midi llega a resolver algo, aplica su propio daño y lo
// cuenta en `midiRuns`: así se ve un daño doble.
import * as F from "./foundry-stub.mjs";

export const midiRuns = [];
export const scaledAsked = [];
export const messages = new F.Coll();

async function post(type, act, rolls, data = {}) {
  const tok = [...game.scenes].flatMap((s) => [...s.tokens]).find((t) => t.actor === act.actor);
  const msg = { id: F.nid("msg"), type, author: game.user, flags: {}, rolls, speaker: { scene: tok?.parent.id, token: tok?.id, actor: act.actor.id }, speakerActor: act.actor,
    system: { activity: { id: act.id, type: act.type, uuid: act.uuid, name: act.name }, item: { uuid: act.item.uuid, type: act.item.type, name: act.item.name }, targets: [...game.user.targets].map((t) => ({ actor: t.document.actor.uuid, token: t.document.uuid, name: t.document.name, ac: t.document.actor.system.attributes.ac.value })), ...data, ...(data.origin ? { origin: messages.get(data.origin) } : {}) }, // ForeignDocumentField: documento
    getAssociatedActivity: ({ scaled = false } = {}) => { scaledAsked.push(scaled); return act; }, async setFlag(m, k, v) { (this.flags[m] ??= {})[k] = v; } };
  // v1.1.21: antes de crear la tarjeta, como Foundry (preCreateChatMessage con updateSource).
  msg.updateSource = (u) => { for (const [k, v] of Object.entries(u)) { const ks = k.split("."); let o = msg; for (const x of ks.slice(0, -1)) o = o[x] ??= {}; o[ks.at(-1)] = v; } };
  if (type !== "usage") Hooks.call("preCreateChatMessage", msg, {}, {}, game.user.id);
  messages.set(msg.id, msg);
  Hooks.callAll("createChatMessage", msg);
  return msg;
}

/** Lo que tira cada prueba: { attack: [d20+bono…], damage: [n…] }. */
export const dice = { attack: [], damage: [], crit: false };

class BaseActivity {
  static metadata = { type: "base", usage: { actions: { who: () => "dnd5e" } } };
  constructor(d) { Object.assign(this, d); }
  get metadata() { return this.constructor.metadata; }
  get canUse() { return true; }
  async use(usage = {}, dialog = {}, message = {}) {
    if (Hooks.call("dnd5e.preUseActivity", this, usage, dialog, message) === false) return;
    const results = { effects: [], templates: [], updates: {} };
    results.message = await post("usage", this, []);
    results.templates = this.placed ?? [];
    if (Hooks.call("dnd5e.postUseActivity", this, usage, results) === false) return results;
    if (usage.subsequentActions !== false) this._triggerSubsequentActions(usage, results);
    return results;
  }
  async _triggerSubsequentActions() {}
  async rollDamage(config = {}, dialog = {}, message = {}) {
    Hooks.call("dnd5e.preRollDamage", { ...config, subject: this, rolls: [] }, dialog);
    this.lastDamageDialog = dialog;
    const heal = this.type === "heal";
    const roll = { total: dice.damage.shift() ?? 8, formula: "1d8", isCritical: !!config.isCritical, options: { type: heal ? "healing" : this.damageType ?? "slashing", isCritical: !!config.isCritical }, dice: [{ number: 1, faces: 8 }] };
    const msg = await post(heal ? "healing" : "damage", this, [roll], message.data?.system ?? {});
    this.damageMessages = [...(this.damageMessages ?? []), msg];
    Hooks.callAll("dnd5e.rollDamage", [roll], { subject: this });
    return [roll];
  }
}
class AttackActivity extends BaseActivity {
  static metadata = { type: "attack", usage: { actions: { who: () => "dnd5e" } } };
  getActionType() { return "mwak"; }
  async _triggerSubsequentActions(config, results) { this.rollAttack({}, {}, { data: { system: { origin: results.message?.id } } }); }
  async rollAttack(config = {}, dialog = {}, message = {}) {
    const cfg = { ...config, subject: this, rolls: [{ options: {} }] };
    Hooks.call("dnd5e.preRollAttack", cfg, dialog);
    this.lastAttackConfig = cfg;
    this.attacksRolled = (this.attacksRolled ?? 0) + 1;
    const roll = { total: dice.attack.shift() ?? 15, isCritical: dice.crit, isFumble: false, formula: "1d20 + 5", options: {} };
    await post("attack", this, [roll], message.data?.system ?? {});
    await new Promise((r) => setTimeout(r, 5)); // dnd5e guarda la última elección del arma antes de avisar
    Hooks.callAll("dnd5e.rollAttack", [roll], { subject: this });
    return [roll];
  }
}
class SaveActivity extends BaseActivity { static metadata = { type: "save", usage: { actions: {} } }; }
class HealActivity extends BaseActivity { static metadata = { type: "heal", usage: { actions: {} } }; async _triggerSubsequentActions() { this.rollDamage({}, {}, {}); } }
class DamageActivity extends BaseActivity { static metadata = { type: "damage", usage: { actions: {} } }; async _triggerSubsequentActions() { this.rollDamage({}, {}, {}); } }
class UtilityActivity extends BaseActivity { static metadata = { type: "utility", usage: { actions: {} } }; }
const NATIVE = { attack: AttackActivity, save: SaveActivity, heal: HealActivity, damage: DamageActivity, utility: UtilityActivity };

/** Midi: flujo propio que tira, comprueba y APLICA el daño en cuanto se usa la actividad. */
const MidiActivityMixin = (Base) => class extends Base {
  get isMidiActivity() { return true; }
  get canUse() { return super.canUse; }
  async use(usage, dialog, message) { const r = await super.use({ ...usage, subsequentActions: false }, dialog, message); await this._midiWorkflow(); return r; }
  async _midiWorkflow() {
    midiRuns.push(`${this.type}:${this.item.name}`);
    for (const t of game.user.targets) await t.document.actor.applyDamage([{ value: 99, type: "slashing" }]);
  }
  async rollDamage(...a) { midiRuns.push(`rollDamage:${this.item.name}`); return super.rollDamage(...a); }
  prepareData() { this.preparedByMidi = true; }
};
const midiClass = (Base) => class extends MidiActivityMixin(Base) {
  static metadata = { ...Base.metadata, usage: { actions: { who: () => "midi" } } };
  async rollAttack(...a) { midiRuns.push(`rollAttack:${this.item.name}`); return super.rollAttack(...a); }
  async _triggerSubsequentActions() {}
};

/** Pone las clases en CONFIG. midi: null (no instalado) | "14.7" | "futura" (envuelve sin clases hijas: no se puede desviar). */
export function installSystem(midi = null) {
  const types = {};
  for (const [k, C] of Object.entries(NATIVE)) {
    // Clases nuevas cada vez: un desvío anterior no debe quedarse.
    const Native = class extends C {};
    Object.defineProperty(Native, "metadata", { value: C.metadata, configurable: true });
    types[k] = { documentClass: midi === "14.7" ? midiClass(Native) : Native };
  }
  CONFIG.DND5E.activityTypes = types;
  if (midi) { game.modules.set("midi-qol", { id: "midi-qol", active: true, version: midi === "14.7" ? "14.7.1" : "99.0.0" }); globalThis.MidiQOL = { completeActivityUse: async () => undefined }; }
  else { game.modules.delete("midi-qol"); delete globalThis.MidiQOL; }
  game.messages = messages;
}

/** Actividad de un PJ, de la clase que esté puesta en CONFIG. */
export function activity(actor, { type = "attack", name = "Espada", itemType = "weapon", ...rest } = {}) {
  const item = { id: F.nid("i"), name, type: itemType, actor, flags: {}, effects: new F.Coll(), system: { identifier: "", properties: new Set(), uses: { max: 0, spent: 0 }, description: { value: "" }, ...(rest.system ?? {}) }, getFlag() {}, updateSource() {}, async update() {} };
  item.uuid = `${actor.uuid}.Item.${item.id}`;
  const a = new CONFIG.DND5E.activityTypes[type].documentClass({ id: F.nid("a"), name, type, item, actor, damage: { parts: type === "utility" || type === "heal" ? [] : [{ types: new Set(["slashing"]) }] }, effects: [], target: {}, attack: { type: { value: "melee" } }, activation: { type: "action" }, consumption: { targets: [] }, ...rest });
  a.uuid = `${item.uuid}.Activity.${a.id}`;
  item.system.activities = new F.Coll([a]);
  actor.items.set(item.id, item);
  F.uuids.set(item.uuid, item); F.uuids.set(a.uuid, a);
  return a;
}
export const target = (...toks) => { game.user.targets = new Set(toks.map((t) => ({ document: t, name: t.name, id: t.id }))); };
export const settle = async (ms = 30) => { await new Promise((r) => setTimeout(r, ms)); };
