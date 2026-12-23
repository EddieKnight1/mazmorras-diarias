// Plantillas e instancias (v0.6.0): buscar y validar plantillas, clonar con reescritura de UUID, colocar los PJ en
// INICIO, borrar la instancia y encontrar huérfanas. `rewriteSceneUuids` y `buildInstanceData` son puras.

export const START_REGION = "INICIO";

/** Flags del módulo que no deben pasar de la plantilla a la instancia. */
const DROP_SCENE_FLAGS = ["encounters", "xpPool", "xpShown", "watch", "testScene", "instance", "template", "runId"];

/** "Encuentros/Plantillas diarias" de una carpeta (nombres de sus antepasados). */
export function folderPath(folder) {
  const names = [];
  for (let f = folder, guard = 0; f && guard < 20; f = f.folder, guard++) names.unshift(String(f.name ?? "").trim());
  return names.join("/");
}

const normPath = (p) => String(p ?? "").split("/").map((x) => x.trim().toLowerCase()).filter(Boolean).join("/");

/** Escenas de la carpeta de plantillas (hijas directas), sin instancias. */
export function templateScenes(core) {
  const g = core.game();
  const want = normPath(g.settings.get(core.MOD, "dgTemplateFolder"));
  return g.scenes.filter((s) => s.folder && normPath(folderPath(s.folder)) === want && !s.getFlag(core.MOD, "instance"));
}

export const startRegion = (scene) => [...(scene.regions ?? [])].find((r) => String(r.name ?? "").trim().toUpperCase() === START_REGION) ?? null;

/** Casillas libres de INICIO (1×1), al azar. */
export function startCells(core, scene) {
  const reg = startRegion(scene);
  if (!reg) return [];
  return core.freeCellsInRegion(scene, reg, 1, core.occupiedCells(scene));
}

/**
 * Problemas de una plantilla: { problems (la invalidan), warnings (avisos) }.
 * v0.6.0.2: las plantillas no traen criaturas: el módulo puebla cada región según su tipo. Toda región que empiece por
 * el prefijo de encuentro debe llamarse Encuentro-<ID>-<dificultad 0–3>-<tipo>, con un tipo conocido; si no, inválida.
 * v0.7.0: avisos de lo que la IA y la visión del módulo no manejan (varios niveles de v14, luces que dependen de la
 * oscuridad, regiones de cambio de nivel o de elevación).
 */
export function validateTemplate(core, scene, maxPlayers) {
  const problems = [];
  const warnings = [];
  if (!startRegion(scene)) problems.push(`sin región ${START_REGION}`);
  const pcs = scene.tokens.filter((t) => core.isPC(t));
  if (pcs.length) problems.push(`tokens de PJ dentro: ${pcs.map((t) => t.name).join(", ")}`);
  if (startRegion(scene)) {
    const free = startCells(core, scene).length;
    if (free < maxPlayers) problems.push(`${START_REGION} solo tiene ${free} casillas libres (hacen falta ${maxPlayers})`);
  }
  const regions = core.encounterRegions(scene);
  if (!regions.length) problems.push("sin regiones de encuentro Encuentro-<ID>-<dificultad 0–3>-<tipo>");
  const types = Object.entries(core.MAP_TYPES).map(([n, k]) => `${n} ${core.MAP_STYLES[k].label}`).join(", ");
  for (const r of regions) {
    if (r.complete) continue;
    const name = r.region.name;
    const nums = name.match(/-(\d+)-(\d+)$/);
    if (nums && Number(nums[1]) > 3) problems.push(`región "${name}": dificultad ${nums[1]} fuera de 0–3`);
    else if (r.typeNum !== null && r.typeNum !== undefined) problems.push(`región "${name}": tipo ${r.typeNum} desconocido (tipos: ${types})`);
    else problems.push(`región "${name}": nombre incompleto; formato Encuentro-<ID>-<dificultad 0–3>-<tipo> (tipos: ${types})`);
  }
  const ids = regions.map((r) => r.id);
  const dup = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (dup.length) warnings.push(`IDs de encuentro repetidos: ${dup.join(", ")}`);
  const hostiles = scene.tokens.filter((t) => !core.isPC(t) && t.disposition === core.C().HOSTILE && t.actor);
  if (hostiles.length) warnings.push(`${hostiles.length} hostil(es) puestos a mano: se conservan y entran en el sorteo de su región`);
  // v0.7.0: lo que el módulo no maneja (fuera del MVP: elevación y niveles).
  try {
    for (const w of core.mapWarnings?.(scene) ?? []) warnings.push(w);
  } catch (err) { warnings.push(`no se pudo revisar el mapa: ${err.message}`); }
  return { problems, warnings };
}

/** Valida todas las plantillas: [{ id, name, valid, problems, warnings, regions }]. */
export function validateAll(core, maxPlayers) {
  return templateScenes(core).map((s) => {
    const { problems, warnings } = validateTemplate(core, s, maxPlayers);
    const regions = core.encounterRegions(s).map((r) => `${r.region.name}${r.complete ? ` → ${core.MAP_STYLES[r.style].label}` : ""}`);
    const diffs = core.encounterRegions(s).map((r) => Number(r.diff)).filter(Number.isFinite); // v1.1.20 (#12)
    return { id: s.id, name: s.name, valid: !problems.length, problems, warnings, regions, diffs };
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/**
 * Reescribe las referencias por UUID internas: "Scene.<plantilla>" → "Scene.<instancia>" (regiones, comportamientos,
 * teletransportes, notas…). Los ids embebidos se conservan al crear con keepId, así que el resto del UUID vale tal cual.
 * Devuelve { data, count }.
 */
export function rewriteSceneUuids(data, oldId, newId) {
  const re = new RegExp(`Scene\\.${oldId}(?![A-Za-z0-9])`, "g");
  let count = 0;
  const json = JSON.stringify(data).replace(re, () => { count += 1; return `Scene.${newId}`; });
  return { data: JSON.parse(json), count };
}

/** Datos de la escena instancia a partir de `template.toObject()`. Puro. */
export function buildInstanceData(src, { mod, newId, name, folderId, runId, templateId, catAuras = false }) {
  const data = structuredClone(src);
  delete data._stats;
  data._id = newId;
  data.name = name;
  data.active = false; // la instancia nunca se activa
  data.navigation = false;
  data.folder = folderId ?? null;
  data.flags ??= {};
  const f = { ...(data.flags[mod] ?? {}) };
  for (const k of DROP_SCENE_FLAGS) delete f[k];
  // La visión se activa al empezar los encuentros (RUNNING): así nada dispara un combate mientras llegan los PJ.
  data.flags[mod] = { ...f, instance: runId, template: templateId, watch: false };
  // v1.1.21 (#9): sin auras de CAT en la instancia. La plantilla no se toca y la marca se borra con la escena.
  if (catAuras) data.flags.cat = { ...(data.flags.cat ?? {}), disableAuras: true };
  const { data: out, count } = rewriteSceneUuids(data, templateId, newId);
  return { data: out, uuidRefs: count };
}

/** Carpeta de escenas para las instancias (se crea si falta). */
export async function ensureInstanceFolder(core) {
  const g = core.game();
  const name = String(g.settings.get(core.MOD, "dgInstanceFolder") || "Instancias de mazmorra").trim();
  const found = g.folders.find((f) => f.type === "Scene" && f.name === name && !f.folder);
  if (found) return found;
  return g.folders.documentClass.create({ name, type: "Scene", color: "#5a2a2a" });
}

/** Clona la plantilla con el id ya decidido (guardado antes en el estado). */
export async function cloneTemplate(core, template, { sceneId, runId, name }) {
  const folder = await ensureInstanceFolder(core);
  const { data, uuidRefs } = buildInstanceData(template.toObject(), {
    mod: core.MOD, newId: sceneId, name, folderId: folder?.id ?? null, runId, templateId: template.id, catAuras: !!core.game().modules?.get?.("cat")?.active
  });
  const scene = await core.game().scenes.documentClass.create(data, { keepId: true });
  return { scene, uuidRefs };
}

/** Token del PJ en INICIO, vinculado al actor (actorLink forzado). */
export async function placePcToken(core, scene, actor, cell, { runId, userId }) {
  const size = scene.grid?.size ?? 100;
  const proto = await actor.getTokenDocument({ x: cell.c * size, y: cell.r * size, actorLink: true, hidden: false });
  const data = proto.toObject();
  data.actorLink = true;
  data.x = cell.c * size;
  data.y = cell.r * size;
  data.hidden = false;
  data.flags ??= {};
  data.flags[core.MOD] = { ...(data.flags[core.MOD] ?? {}), runPc: runId, runUser: userId };
  const [tok] = await scene.createEmbeddedDocuments("Token", [data], { [core.MOD]: { setup: true }, animate: false });
  return tok;
}

/** Combates de una escena (los combates son de mundo, no hijos de la escena). */
export function sceneCombats(core, sceneId) {
  return core.game().combats.filter((c) => (c._source?.scene ?? c.scene?.id ?? null) === sceneId);
}

/**
 * v0.6.2: saca a un PJ de los combates de la instancia antes de borrar su token (salida individual). Si es su turno,
 * primero se pasa el turno (así el siguiente combatiente —p. ej. un NPC— recibe su turno y la IA arranca); después se
 * borra su combatiente. Devuelve [{ combat, removed, passedTurn }].
 */
export async function removePcFromCombats(core, sceneId, tokenId) {
  const out = [];
  if (!tokenId) return out;
  for (const c of sceneCombats(core, sceneId)) {
    const mine = c.combatants.filter((x) => x.tokenId === tokenId);
    if (!mine.length) continue;
    let passedTurn = false;
    if (c.started && c.combatant?.tokenId === tokenId && c.combatants.size > 1) {
      await c.nextTurn();
      passedTurn = true;
    }
    await c.deleteEmbeddedDocuments("Combatant", mine.map((x) => x.id));
    out.push({ combat: c.id, removed: mine.length, passedTurn });
  }
  return out;
}

/**
 * v0.6.2.1: termina los combates de la instancia (cierre de la mazmorra para todos: abortar, derrota, completar, cierre).
 * Primero corta el turno de la IA en curso (core.state.aiAbort: `stillMyTurn` deja de mover y atacar) y después borra el
 * combate. Así ningún NPC empieza ni sigue un turno sobre tokens que se van a borrar. Devuelve [{ combat, aiAborted }].
 */
export async function deleteCombats(core, sceneId) {
  const g = core.game();
  const out = [];
  for (const c of sceneCombats(core, sceneId)) {
    const key = core.state?.aiBusy?.get?.(c.id) ?? null;
    if (key) core.state.aiAbort?.add?.(key);
    // v1.0.2: marcado antes de borrar: el turno que pasa en ese momento al siguiente NPC ya no empieza.
    core.state?.closingCombats?.add?.(c.id);
    if (g.combats.has(c.id)) await c.delete();
    out.push({ combat: c.id, aiAborted: key });
  }
  return out;
}

/** Borra los combates de la instancia y la escena. Devuelve lo que borró. */
export async function deleteInstance(core, sceneId) {
  const g = core.game();
  const combats = await deleteCombats(core, sceneId);
  const scene = g.scenes.get(sceneId);
  if (scene) {
    if (scene.active) throw new Error("la instancia está activa: no se borra (todos los clientes perderían la escena)");
    await scene.delete();
  }
  return { combats: combats.length, scene: !!scene };
}

/** ¿Queda algo de la instancia? */
export function instanceLeftovers(core, sceneId) {
  return { scene: !!core.game().scenes.get(sceneId), combats: sceneCombats(core, sceneId).length };
}

/** Escenas con flag de instancia que no figuran en el estado. */
export function findOrphans(core, s) {
  const known = new Set(Object.values(s.runs).map((r) => r.sceneId).filter(Boolean));
  return core.game().scenes.filter((sc) => sc.getFlag(core.MOD, "instance") && !known.has(sc.id));
}
