// v1.0.0: migración desde el módulo de pruebas `mazmorra-poc-vision` (0.x) a `mazmorras-diarias`.
//
// - Ajustes de mundo: los copia un GM si el ajuste nuevo aún no tiene valor guardado (el ejecutor espera a terminarla). El registro de
//   eventos (`events`) no se copia: empieza vacío.
// - Ajustes de cliente (servidores de LLM): cada navegador copia los suyos de localStorage.
// - Flags: escenas que no son instancias (plantillas y demás) y sus tokens, actores del mundo y sus objetos (la acción
//   FLEE), y objetos del mundo. Se copian `flags["mazmorra-poc-vision"]` → `flags["mazmorras-diarias"]` si no existen.
//   Los antiguos se dejan como están (no molestan y permiten volver atrás).
// - Una sola vez: queda marcado en el ajuste oculto `migratedFrom`. `game.modules.get("mazmorras-diarias").api.migrate(true)`
//   la repite.

export const OLD_ID = "mazmorra-poc-vision";
const SKIP = new Set(["events"]);
const all = (c) => (c?.contents ? [...c.contents] : Array.isArray(c) ? c : c ? Array.from(c) : []);

const parse = (v) => {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch (err) { return v; }
};

export function registerMigrationSetting(MOD) {
  game.settings.register(MOD, "migratedFrom", { scope: "world", config: false, type: Object, default: {} });
}

/** Ajustes de cliente: en cada navegador. Devuelve las claves copiadas. */
export function migrateClientSettings(MOD) {
  const copied = [];
  try {
    const ls = globalThis.localStorage;
    if (!ls) return copied;
    for (const k of Object.keys(ls)) {
      if (!k.startsWith(`${OLD_ID}.`)) continue;
      const key = k.slice(OLD_ID.length + 1);
      const nk = `${MOD}.${key}`;
      if (!game.settings.settings.has(nk) || ls.getItem(nk) !== null) continue;
      ls.setItem(nk, ls.getItem(k));
      copied.push(key);
    }
  } catch (err) { console.warn(`${MOD} | migración (cliente)`, err); }
  return copied;
}

function oldWorldSettings() {
  const store = game.settings.storage?.get?.("world");
  const docs = all(store);
  return docs.filter((d) => String(d.key ?? "").startsWith(`${OLD_ID}.`));
}

function hasWorldValue(nk) {
  const store = game.settings.storage?.get?.("world");
  return !!(store?.getSetting?.(nk) ?? store?.find?.((d) => d.key === nk));
}

const copyFlags = (doc) => {
  const old = doc?.flags?.[OLD_ID];
  if (!old || typeof old !== "object" || doc.flags?.[MODREF.id]) return null;
  return foundry.utils.deepClone(old);
};
const MODREF = { id: null };

// El ejecutor espera a la migración de su navegador antes de arrancar (si no, escribiría el estado de la mazmorra
// vacío y la copia del antiguo, con el registro diario, se saltaría porque "ya tiene valor").
let resolveDone;
export const migrationDone = new Promise((r) => { resolveDone = r; });

/** Ajustes de mundo y flags. En cada GM (lo que ya existe no se copia dos veces). Devuelve un informe o null. */
export async function migrateWorld(MOD, opts = {}) {
  try { return await migrateWorldInner(MOD, opts); } finally { resolveDone?.(); }
}

async function migrateWorldInner(MOD, { force = false } = {}) {
  MODREF.id = MOD;
  const report = { settings: [], scenes: 0, tokens: 0, actors: 0, items: 0, skipped: [] };
  if (!game.user.isGM) return null;
  const done = game.settings.get(MOD, "migratedFrom") ?? {};
  if (done[OLD_ID] && !force) return null;

  const olds = oldWorldSettings();
  const anyFlags = all(game.scenes).some((s) => s.flags?.[OLD_ID] || all(s.tokens).some((t) => t.flags?.[OLD_ID]))
    || all(game.actors).some((a) => a.flags?.[OLD_ID] || all(a.items).some((i) => i.flags?.[OLD_ID]))
    || all(game.items).some((i) => i.flags?.[OLD_ID]);
  if (!olds.length && !anyFlags) {
    await game.settings.set(MOD, "migratedFrom", { ...done, [OLD_ID]: { at: Date.now(), nothing: true } });
    return null;
  }

  for (const d of olds) {
    const key = d.key.slice(OLD_ID.length + 1);
    const nk = `${MOD}.${key}`;
    if (SKIP.has(key)) { report.skipped.push(key); continue; }
    if (!game.settings.settings.has(nk)) { report.skipped.push(`${key} (ya no existe)`); continue; }
    if (hasWorldValue(nk) && !force) { report.skipped.push(`${key} (ya tenía valor)`); continue; }
    try {
      await game.settings.set(MOD, key, parse(d.value));
      report.settings.push(key);
    } catch (err) { report.skipped.push(`${key} (${err.message})`); }
  }

  const opt = { [MOD]: { setup: true }, diff: false, render: false };
  for (const scene of all(game.scenes)) {
    if (scene.flags?.[OLD_ID]?.instance) continue; // instancias de partidas antiguas: se borran al limpiarse
    const f = copyFlags(scene);
    if (f) { await scene.update({ [`flags.${MOD}`]: f }, opt); report.scenes++; }
    const toks = all(scene.tokens).map((t) => ({ t, f: copyFlags(t) })).filter((x) => x.f);
    if (toks.length) {
      await scene.updateEmbeddedDocuments("Token", toks.map((x) => ({ _id: x.t.id, [`flags.${MOD}`]: x.f })), opt);
      report.tokens += toks.length;
    }
  }
  for (const actor of all(game.actors)) {
    const f = copyFlags(actor);
    if (f) { await actor.update({ [`flags.${MOD}`]: f }, opt); report.actors++; }
    const its = all(actor.items).map((i) => ({ i, f: copyFlags(i) })).filter((x) => x.f);
    if (its.length) {
      await actor.updateEmbeddedDocuments("Item", its.map((x) => ({ _id: x.i.id, [`flags.${MOD}`]: x.f })), opt);
      report.items += its.length;
    }
  }
  for (const item of all(game.items)) {
    const f = copyFlags(item);
    if (f) { await item.update({ [`flags.${MOD}`]: f }, opt); report.items++; }
  }

  await game.settings.set(MOD, "migratedFrom", { ...done, [OLD_ID]: { at: Date.now(), ...report } });
  return report;
}

/** Aviso si el módulo antiguo sigue activo (los dos harían de ejecutor a la vez). */
export function legacyActiveWarning(MOD) {
  if (!game.modules.get(OLD_ID)?.active) return false;
  if (game.user.isGM) ui.notifications.error(`${MOD}: el módulo antiguo "${OLD_ID}" sigue activo. Desactívalo en Gestionar módulos: los dos a la vez se pisan.`, { permanent: true });
  return true;
}
