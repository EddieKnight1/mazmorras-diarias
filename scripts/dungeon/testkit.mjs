// Kit de pruebas de la PoC 6 (v0.6.0.2): plantilla de prueba, macros para jugadores y GM, y una ventana de resultados
// para usar las herramientas sin abrir la consola.
// v0.6.1: macros de recompensas y loot (vista previa, matar o tumbar a un PJ, tablas, pesos, simulación, tirada).
// v0.7.0: macros de combate (Midi-QOL, daño directo, usos, arte de las criaturas).

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const TEST_TEMPLATE = "PoC Plantilla";

/** Ventana con un resultado (tabla de filas, objeto o texto). */
export async function show(title, data) {
  let html;
  if (Array.isArray(data) && data.length && typeof data[0] === "object") {
    const cols = [...new Set(data.flatMap((r) => Object.keys(r)))];
    html = `<table class="dg-table"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${
      data.map((r) => `<tr>${cols.map((c) => `<td>${esc(typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  } else if (Array.isArray(data)) {
    html = data.length ? `<ul>${data.map((x) => `<li>${esc(typeof x === "object" ? JSON.stringify(x) : x)}</li>`).join("")}</ul>` : "<p>(vacío)</p>";
  } else if (data && typeof data === "object") {
    html = `<pre style="white-space:pre-wrap;max-height:60vh;overflow:auto">${esc(JSON.stringify(data, null, 2))}</pre>`;
  } else html = `<p>${esc(data)}</p>`;
  const { DialogV2 } = foundry.applications.api;
  await DialogV2.prompt({ window: { title }, content: `<div class="mazmorra-dg">${html}</div>`, position: { width: 720 }, rejectClose: false });
  return data;
}

/** v0.6.1: pide un texto o número en una ventana (para las macros). null si se cancela. */
export async function ask(title, label, value = "") {
  const { DialogV2 } = foundry.applications.api;
  const r = await DialogV2.prompt({
    window: { title },
    content: `<div class="mazmorra-dg"><div class="form-group"><label>${esc(label)}</label><input type="text" name="v" value="${esc(value)}" autofocus></div></div>`,
    ok: { label: "Aceptar", callback: (event, button) => button.form.elements.v.value },
    rejectClose: false
  });
  return r ?? null;
}

/** Carpetas de escena por ruta "A/B" (las crea si faltan). */
async function ensureSceneFolderPath(path) {
  let parent = null;
  for (const name of String(path).split("/").map((x) => x.trim()).filter(Boolean)) {
    let f = game.folders.find((x) => x.type === "Scene" && x.name === name && (x.folder?.id ?? null) === (parent?.id ?? null));
    f ??= await Folder.implementation.create({ name, type: "Scene", folder: parent?.id ?? null });
    parent = f;
  }
  return parent;
}

// v1.1.6 (#2): la plantilla de prueba (dg.buildTemplate, "PoC Plantilla") se retiró con el resto del contenido de prueba.

const API = 'game.modules.get("mazmorras-diarias").api';

/** Macros del módulo. Se recrean en cada llamada (carpetas "Mazmorras diarias" y "Mazmorras diarias · pruebas"). */
export const MACROS = [
  // Jugadores (y GM-Humano jugando)
  { name: "Mazmorra: abrir", who: "jugador", img: "icons/svg/door-exit.svg",
    command: `${API}.dungeon.open();` },
  { name: "Mazmorra: mi estado", who: "jugador", img: "icons/svg/hazard.svg",
    command: `const r = ${API}.dungeon.whoAmI(); ui.notifications.info(\`\${r.user}: \${r.membership ?? "sin sala ni mazmorra"}\${r.playedToday ? " · no le quedan partidas hoy" : r.perDay ? \` · \${r.played}/\${r.perDay} partidas hoy\` : ""}\`);` },
  // v0.6.2: huir (igual que la acción FLEE de la ficha)
  { name: "Mazmorra: huir", who: "jugador", img: "icons/svg/door-exit.svg",
    command: `await ${API}.dungeon.flee();` },
  // v1.1.7 (#20, #21): el daño directo se retiró (bloqueado por seguridad). Si el combate se atasca, el ejecutor lo revisa.
  { name: "Mazmorra: combate atascado", who: "jugador", img: "icons/svg/clockwork.svg",
    command: `await ${API}.combat.unstuck();` },
  // v0.7.0: mi economía de acciones en este turno
  { name: "Mazmorra: mis acciones", who: "jugador", img: "icons/svg/clockwork.svg",
    command: `${API}.combat.myEconomy();` },
  // v1.1.0: volver a abrir la ventana del reparto del botín
  { name: "Mazmorra: reparto del botín", who: "jugador", img: "icons/svg/chest.svg",
    command: `${API}.dungeon.lootVote();` },
  // v1.0.0: correr (duplica el movimiento del turno)
  { name: "Mazmorra: correr (acción)", who: "jugador", img: "icons/svg/wingfoot.svg",
    command: `await ${API}.combat.dash("action");` },
  { name: "Mazmorra: correr (acción adicional)", who: "jugador", img: "icons/svg/wingfoot.svg",
    command: `await ${API}.combat.dash("bonus");` },
  // v1.1.18 (#13)
  { name: "Mazmorra: esquivar (acción)", who: "jugador", img: "icons/svg/shield.svg",
    command: `await ${API}.combat.defend("dodge");` },
  // v1.1.20 (#3)
  { name: "Mazmorra: destrabarse (acción)", who: "jugador", img: "icons/svg/wing.svg",
    command: `await ${API}.combat.defend("disengage");` },
  { name: "Mazmorra: destrabarse (acción adicional)", who: "jugador", img: "icons/svg/wing.svg",
    command: `await ${API}.combat.defend("disengage-bonus");` },
  // v1.1.3: soltar una criatura adherida (Estirge) de tu PJ o de otro a 5 ft (acción)
  { name: "Mazmorra: soltar criatura adherida", who: "jugador", img: "icons/svg/net.svg",
    command: `await ${API}.combat.detach();` },
  // v1.1.4: recargar un arma con cargador (una acción en combate), reportar un fallo del módulo y descanso corto
  { name: "Mazmorra: recargar", who: "jugador", img: "icons/svg/sword.svg",
    command: `await ${API}.reload();` },
  { name: "Mazmorra: reportar un fallo", who: "jugador", img: "icons/svg/hazard.svg",
    command: `await ${API}.reportIssue();` },
  { name: "Mazmorra: descanso corto", who: "jugador", img: "icons/svg/sleep.svg",
    command: `await ${API}.shortRest();` },
  // v1.1.5 (#5): levantarse de Derribado (gasta la mitad de la velocidad en tu turno)
  { name: "Mazmorra: levantarse", who: "jugador", img: "icons/svg/up.svg",
    command: `await ${API}.standUp();` },
  // GM-Servidor
  { name: "Mazmorras GM · Borrar registro", who: "gm", img: "icons/svg/trash.svg",
    command: `await ${API}.reset(); ui.notifications.info("Registro borrado");` },
  { name: "Mazmorras GM · Exportar registro", who: "gm", img: "icons/svg/book.svg",
    command: `const f = await ${API}.exportLog(); ui.notifications.info(\`Registro exportado: \${f}\`);` },
  { name: "Mazmorras GM · Liberar partidas de hoy", who: "gm", img: "icons/svg/clockwork.svg",
    command: `ui.notifications.info(await ${API}.dungeon.resetDaily());` },
  { name: "Mazmorras GM · Validar plantillas", who: "gm", img: "icons/svg/aura.svg",
    command: `const d = ${API}.dungeon; d.show("Plantillas", (await d.templates()).map((x) => ({ plantilla: x.name, valida: x.valid ? "sí" : "NO", regiones: (x.regions ?? []).join(" · "), problemas: x.problems.join("; "), avisos: (x.warnings ?? []).join("; ") })));` },
  { name: "Mazmorras GM · Listar partidas", who: "gm", img: "icons/svg/statue.svg",
    command: `const d = ${API}.dungeon; d.show("Partidas", d.list());` },
  // v1.1.12 (#11): auditoría de las habilidades de las criaturas (cuáles juega el módulo al 100 % y por qué no las demás).
  { name: "Mazmorras GM · Auditar criaturas", who: "gm", img: "icons/svg/book.svg",
    command: `const r = await ${API}.auditCreatures(); ${API}.dungeon.show(\`Criaturas jugables: \${r.playable}/\${r.creatures} (\${r.playablePct} %)\`, r.unplayable.length ? r.unplayable : [{ resultado: "todas jugables" }]);` },
  { name: "Mazmorras GM · Estado del fin", who: "gm", img: "icons/svg/target.svg",
    command: `const d = ${API}.dungeon; d.show("Estado del fin", await d.status());` },
  { name: "Mazmorras prueba · Plazo de llegada 10 s", who: "gm", test: true, img: "icons/svg/clockwork.svg",
    command: `ui.notifications.info(await ${API}.dungeon.arrivalIn(10));` },
  { name: "Mazmorras GM · Completar partida", who: "gm", img: "icons/svg/upgrade.svg",
    command: `ui.notifications.info(await ${API}.dungeon.complete());` },
  { name: "Mazmorras GM · Abortar partida", who: "gm", img: "icons/svg/cancel.svg",
    command: `ui.notifications.info(await ${API}.dungeon.abort());` },
  { name: "Mazmorras prueba · Simular recarga", who: "gm", test: true, img: "icons/svg/regen.svg",
    command: `ui.notifications.info(await ${API}.dungeon.recover());` },
  { name: "Mazmorras GM · Borrar instancias huérfanas", who: "gm", img: "icons/svg/skull.svg",
    command: `const d = ${API}.dungeon; d.show("Huérfanas borradas", await d.orphans());` },
  { name: "Mazmorras prueba · Matar hostiles de la instancia", who: "gm", test: true, img: "icons/svg/skull.svg",
    command: `ui.notifications.info(await ${API}.dungeon.killHostiles());` },
  { name: "Mazmorras prueba · Tumbar al grupo (0 PG)", who: "gm", test: true, img: "icons/svg/falling.svg",
    command: `ui.notifications.info(await ${API}.dungeon.downParty());` },
  // v0.6.2: salidas
  { name: "Mazmorras GM · Expulsar jugador", who: "gm", img: "icons/svg/door-exit.svg",
    command: `const d = ${API}.dungeon; const n = await d.ask("Expulsar jugador", "Nombre del usuario (añade ' devolver' para no gastar)", "EddieKnight"); if (n) { const refund = / devolver$/.test(n); ui.notifications.info(await d.kick(n.replace(/ devolver$/, ""), { refund })); }` },
  { name: "Mazmorras prueba · Acortar gracia (10 s)", who: "gm", test: true, img: "icons/svg/clockwork.svg",
    command: `ui.notifications.info(await ${API}.dungeon.graceIn(10));` },
  { name: "Mazmorras GM · Presencia", who: "gm", img: "icons/svg/eye.svg",
    command: `const d = ${API}.dungeon; d.show("Presencia y gracias", d.presence());` },
  // v0.6.1: recompensas y loot
  { name: "Mazmorras GM · Recompensas (vista previa)", who: "gm", img: "icons/svg/coins.svg",
    command: `const d = ${API}.dungeon; d.show("Recompensas (vista previa)", await d.rewardsPreview());` },
  { name: "Mazmorras prueba · Matar a un PJ (Muerto)", who: "gm", test: true, img: "icons/svg/skull.svg",
    command: `const d = ${API}.dungeon; const n = await d.ask("Matar a un PJ", "Nombre del actor", "PoC3 PJ2"); if (n) ui.notifications.info(await d.killPc(n));` },
  { name: "Mazmorras prueba · Tumbar a un PJ (0 PG)", who: "gm", test: true, img: "icons/svg/falling.svg",
    command: `const d = ${API}.dungeon; const n = await d.ask("Tumbar a un PJ", "Nombre del actor", "PoC3 PJ2"); if (n) ui.notifications.info(await d.downPc(n));` },
  { name: "Mazmorras GM · Ajustes de recompensas", who: "gm", img: "icons/svg/chest.svg",
    command: `${API}.dungeon.openRewards();` },
  { name: "Mazmorras GM · Tablas de loot (crear las que falten)", who: "gm", img: "icons/svg/d20-grey.svg",
    command: `const d = ${API}.dungeon; d.show("Tablas de loot", await d.lootTables());` },
  { name: "Mazmorras GM · Pesos de loot por nivel", who: "gm", img: "icons/svg/book.svg",
    command: `const d = ${API}.dungeon; d.show("Probabilidades por nivel (%)", d.lootWeights());` },
  { name: "Mazmorras GM · Simular loot", who: "gm", img: "icons/svg/dice-target.svg",
    command: `const d = ${API}.dungeon; const lv = await d.ask("Simular loot", "Nivel (1-20)", "1"); if (lv) d.show(\`Loot nivel \${lv}: 10.000 tiradas\`, d.simulateLoot(Number(lv), 10000));` },
  { name: "Mazmorras GM · Tirar loot (sin entregar)", who: "gm", img: "icons/svg/d20-highlight.svg",
    command: `const d = ${API}.dungeon; const lv = await d.ask("Tirar loot", "Nivel (1-20)", "1"); if (lv) d.show(\`Tirada de loot, nivel \${lv}\`, await d.drawLoot(Number(lv)));` },
  // v0.7.0: combate
  { name: "Mazmorras GM · Midi-QOL: comprobar", who: "gm", img: "icons/svg/aura.svg",
    command: `const c = ${API}.combat; ${API}.dungeon.show("Midi-QOL: integración y ajustes", c.midiReport());` },
  { name: "Mazmorras GM · Usos que no se gastan", who: "gm", img: "icons/svg/hazard.svg",
    command: `const c = ${API}.combat; const n = await ${API}.dungeon.ask("Usos que no se gastan", "Nombre del actor (vacío = PJ de los jugadores)", ""); ${API}.dungeon.show("Usos sin consumo configurado", c.usesAudit(n || null));` },
  { name: "Mazmorras GM · Usos: arreglar", who: "gm", img: "icons/svg/upgrade.svg",
    command: `const c = ${API}.combat; const n = await ${API}.dungeon.ask("Arreglar usos", "Nombre del actor (vacío = PJ de los jugadores)", ""); ${API}.dungeon.show("Usos arreglados", await c.usesFix(n || null));` },
  { name: "Mazmorras GM · Criaturas sin imagen", who: "gm", img: "icons/svg/mystery-man.svg",
    command: `const c = ${API}.combat; ${API}.dungeon.show("Criaturas sin imagen", await c.artAudit());` },
  // v1.1.0 (bloque C): jefe fijo de una región Jefe-<ID>-<tipo> (vacío = lo elige el módulo)
  { name: "Mazmorras GM · Jefe de la región", who: "gm", img: "icons/svg/crown.svg",
    command: `const d = ${API}.dungeon; const sc = await d.ask("Jefe de la región", "Plantilla (escena)", canvas.scene?.name ?? ""); if (sc) { const rg = await d.ask("Jefe de la región", "Región (Jefe-<ID>-<tipo>)", "Jefe-1-1"); if (rg) { const ac = await d.ask("Jefe de la región", "Actor del mundo (nombre o UUID; vacío = automático)", ""); ui.notifications.info(await ${API}.enc.boss(sc, rg, ac || null)); } }` },
  // v1.1.0 (bloque D): loot de la plantilla y de sus regiones
  { name: "Mazmorras GM · Loot de la plantilla", who: "gm", img: "icons/svg/chest.svg",
    command: `${API}.dungeon.openSceneLoot(canvas.scene);` }
];

/** v1.1.6 (#2): macros retiradas (se borran al volver a instalar). */
export const RETIRED_MACROS = ["Mazmorras prueba · Crear plantilla de prueba", "Mazmorra: daño directo", "Mazmorra: retirarse (acción)"]; // v1.1.7 (#21): daño directo

export async function installMacros() {
  const L = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const ensureFolder = async (name) => game.folders.find((f) => f.type === "Macro" && f.name === name)
    ?? await Folder.implementation.create({ name, type: "Macro" });
  const main = await ensureFolder("Mazmorras diarias");
  const tests = await ensureFolder("Mazmorras diarias · pruebas");
  // v1.0.0: se borran las macros de este módulo con el mismo nombre y las del módulo antiguo (mazmorra-poc-vision),
  // que ya no funcionan. Las de los usuarios no se tocan.
  const names = new Set([...MACROS.map((x) => x.name), ...RETIRED_MACROS]); // v1.1.6 (#2): también las retiradas
  const mine = (m) => [main.id, tests.id].includes(m.folder?.id) && names.has(m.name);
  const legacy = (m) => String(m.command ?? "").includes('"mazmorra-poc-vision"');
  const old = game.macros.filter((m) => mine(m) || legacy(m)).map((m) => m.id);
  if (old.length) await Macro.implementation.deleteDocuments(old);
  const legacyFolder = game.folders.find((f) => f.type === "Macro" && f.name === "Mazmorra PoC 6");
  if (legacyFolder && !game.macros.some((m) => m.folder?.id === legacyFolder.id)) await legacyFolder.delete();
  await Macro.implementation.createDocuments(MACROS.map((m) => ({
    // v0.6.0.7: los errores de las macros se muestran en pantalla (antes solo en la consola).
    name: m.name, type: "script", img: m.img, folder: m.test ? tests.id : main.id,
    command: `try {\n  ${m.command}\n} catch (err) {\n  ui.notifications.error(\`${m.name}: \${err.message}\`);\n  console.error(err);\n}`,
    ownership: { default: m.who === "jugador" ? L.OBSERVER : L.NONE }
  })));
  ui.notifications.info(`${MACROS.length} macros en "Mazmorras diarias" (las de jugador las ven todos)${old.length ? `; ${old.length} antiguas borradas` : ""}.`);
  return MACROS.map((m) => `${m.who === "jugador" ? "Jugador" : m.test ? "Pruebas" : "GM"}: ${m.name}`);
}
