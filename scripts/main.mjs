// Mazmorras diarias (mazmorras-diarias) v1.0.1 — antes "mazmorra-poc-vision" (PoC 2 a 6 y v0.7.0).
// v1.0.1: arreglos de las primeras partidas (registro del 28/11/2026). IA: vuela si vuela más rápido de lo que anda;
//         escenas sin cuadrícula cuadrada con una cuadrícula virtual; ataques de Midi con la pestaña del ejecutor oculta
//         por el plan B, y los que no terminan ya no cuentan como fallo; hostil sin camino varios turnos (ai-stuck).
//         Combate: sin combatientes nulos al sacar a un PJ, no se cierra con hostiles vivos en el combate, empates PJ–hostil
//         (primero el PJ), distancia máxima para empezar un encuentro, letras únicas por escena y cierre de las ventanas
//         de "repartir XP" al terminar nuestros combates. LLM: sin razonamiento (reasoning_effort), plazo por backend,
//         pausa tras fallos, calentamiento y mensajes claros en Probar. Registro: escritura agrupada (antes cada evento
//         reescribía todo el registro y frenaba los turnos).
// v1.0.0: nuevo id del módulo y migración de los datos del antiguo (scripts/migrate.mjs); Mella en todos los turnos
//         (registro de la economía completo); hostil vivo marcado como derrotado → juega; desempate de iniciativa entre
//         criaturas del mismo actor (no se agrupan); modo de ataque automático sin ventana (cuerpo a cuerpo / lanzada /
//         mano torpe); movimiento del turno; partidas diarias configurables; derrota tras las salvaciones (opcional).
// v0.7.0: integración con Midi-QOL con el plan B del módulo (scripts/combat/): la IA ataca con
//         MidiQOL.completeActivityUse (reacciones de los jugadores, crítico, daño, efectos) y el módulo no aplica el
//         daño que ya resuelve Midi; sin Midi, todo como antes. Además, en los dos modos: economía de acciones de los
//         PJ, maestrías de arma, daño directo, puertas que abren los hostiles, acercarse cuando no hay camino hasta el
//         objetivo, luces (activación por oscuridad, oscuridad mágica, conos), efectos secundarios de los ataques de los
//         hostiles y avisos de mapa (niveles). Plan B: daño extra ligado al ataque (Hex), curación a aliados y efectos
//         de los conjuros de salvación sin daño (Expulsar muertos vivientes).
// v0.6.2: clave del turno sin el índice (salidas de PJ en combate sin repetir el turno de la IA). Las salidas viven en
//         scripts/dungeon/ (exits.mjs, flee-item.mjs, executor.mjs).
// v0.6.0.7: herramientas de GM con varias partidas: ventana para elegir sobre cuál actuar (antes fallaban sin avisar);
//         los errores de las macros se muestran en pantalla.
// v0.6.0.6 (decisiones del 17/10/2026): al recuperar la consciencia se quita también Derribado y el chat avisa de que
//         levantarse cuesta la mitad de la velocidad; abortar (GM) no gasta la partida; dg-exit anota la escena de retorno.
// v0.6.0.5: PJ a 0 PG = Inconsciente (estado puesto y quitado por el módulo) y no puede moverse; un PJ caído no dispara
//         encuentros (tras una derrota no se volvía a crear el combate); la ventana de la mazmorra se cierra al empezar.
// v0.6.0.4: muerte de todo el grupo (adelantada de la v0.6.2): ningún PJ en pie con hostiles vivos → mazmorra perdida,
//         salida de todos (gasta), restauración, vuelta a la escena de retorno y borrado de la instancia.
// v0.6.0.3: salvaciones contra la muerte automáticas (PJ a 0 PG en su turno; fallos por daño a 0 PG; muerte con 3
//         fallos o daño masivo; estable con 3 éxitos); el Escondido termina con cualquier conjuro (también los de
//         salvación, como Llama sagrada) y se quita al entrar en una instancia.
// v0.6.0.2 (decisiones del 15/10/2026): las regiones se llaman Encuentro-<ID>-<dificultad 0–3>-<tipo de mapa 1–5> y
//         se pueblan siempre por su tipo (1 Mazmorra, 2 Cueva, 3 Edificio, 4 Ciudad, 5 Campo abierto); la dificultad de
//         la sala desplaza la de cada región (Moderada = como el mapa); plantillas con regiones mal nombradas = inválidas.
// v0.6.0.1: plantillas sin criaturas ni estilo = inválidas; mazmorra sin criaturas elegidas = se cierra sin gastar;
//         escena de retorno al salir (ajuste: la escena desde la que entró, una escena fija o no mover).
// v0.6.0 (PoC 6, primera parte): sala e instancia. El ciclo de partida vive en scripts/dungeon/ (ventana unirse/crear,
//         sala virtual, bloqueo por usuario y límite diario, clonado con reescritura de UUID, tokens en INICIO con
//         bloqueo y plazo de llegada, N mazmorras simultáneas, fin por encuentros resueltos, restauración con el archivo
//         scripts/rules/restore-rules.js, limpieza y recuperación tras recarga). Aquí solo: objeto `core` para el ciclo,
//         dificultad forzada en startEncounters, aviso de fin de combate, aviso de cambio de ejecutor y tokensOfActor
//         limitado a la instancia mientras el PJ está dentro.
// v0.5.1 (PoC 5, segunda parte): criaturas de varias casillas (camino y alcance con todas sus casillas) y apretarse
//         (reglas 2024); Sigilo (Escondido: tirada del jugador, Percepción pasiva de los hostiles, fin al atacar, lanzar un
//         conjuro, ser encontrado o moverse a la vista); crítico automático del jugador también en el diálogo de daño;
//         sin combatientes duplicados (carrera visión / npc.start); C8 corregida; nota de M1.
// v0.5.0 (PoC 5, decisiones del 13/10/2026): Hidden en combate = se retira su combatiente; move-false con reintento y
//         diagnóstico; NPC sin objetivo visible va a la última posición donde vio a un PJ; hostiles de la región nunca
//         vistos entran al combate (combatiente oculto) y acuden; ventaja/desventaja por estados 2024 (IA y jugadores,
//         crítico automático a 5 ft, derribado se levanta, asustado no se acerca, la IA prefiere objetivos con ventaja);
//         conjuros de salvación de los jugadores: el ejecutor tira la salvación y aplica el daño.
//         Terminología: Hidden = token oculto por el GM (no participa); Escondido (Sigilo, v0.5.1); Invisible = estado.
// v0.4.10: hostil oculto por el GM dentro de un combate: pasa sus turnos sin actuar y no cuenta para la victoria ni la XP.
// v0.4.9: poblado: 3 huecos reservados y reparación de cobertura en un solo bucle con un tipo nuevo si hace falta.
// v0.4.8: carrera al crear el combate (empezaba sin iniciativas); repetición de tipos solo entre regiones de distinta
//         dificultad; tipo extra si la cobertura queda < 65 %; repoblar borra toda la reserva; llm.plan sin muertos.
// v0.4.7: sorteo al azar entre las combinaciones válidas; composición por actor base; nueva reserva en cada partida;
//         historial de tipos entre mazmorras y repetición máxima entre salas; cuerpo a cuerpo con un PJ adyacente;
//         ventaja/desventaja del jugador en pc-attack.
// v0.4.6: compendios traducidos (Babele): el catálogo identifica las criaturas por su nombre original en inglés y el
//         multiataque se lee de la descripción original (flags.babele) o del texto traducido al español.
// v0.4.5: estado Invisible 2024 en los ataques (ventaja del invisible, desventaja contra él, salvo que el otro lo vea),
//         para la IA y para las tiradas de los jugadores (hook dnd5e.preRollAttack). npc.invisible no dispara combate.
// v0.4.4: fin del combate (victoria: hostiles de la región a 0 PG; derrota: todos los PJ a 0 PG), XP acumulada en la escena,
//         Invisible termina al atacar, dañar o lanzar un conjuro, y los jugadores pasan a la escena del combate.
// v0.4.3: las preparaciones teletransportan (en v14 cambiar x/y es un movimiento y se para en los muros), daño ≤ 0
//         ignorado, sin daño a hostiles ya derrotados, turnsTaken a 0 en la preparación y al entrar en combate.
// v0.4.2: npc.setup arreglado (opciones reutilizadas), objetivos de varias casillas, posición real (_source), aviso si
//         faltan los tokens de la PoC 3.
// v0.4.1: correcciones de camino (límites del mapa, tokens ocultos, posiciones caducadas), diagnóstico de caminos,
//         atajos de consola (poc, npc, enc, llm) y botones de exportar/borrar registro en los ajustes.
// v0.4.0: reserva oculta por región, inicio al activar la escena, dificultad en el nombre, variedad, poblado por estilo,
//         plan del LLM por región (rotación) y ataques a distancia + multiataque.
// v0.3.0: presupuesto de encuentros por regiones "Encuentro-x" (reglas 2024) y LLM opcional con respaldo al motor básico.
// - Solo ejecuta la cuenta GM fijada en el ajuste `executorUser` (patrón de la PoC 1).
// - Visión con geometría propia sobre scene.walls / scene.lights / scene.tokens, sin canvas (PoC 2).
//   v0.2.0: también dispara el encuentro un hostil que ve a un PJ sin ser visto (iniciativa con ventaja).
// - IA de NPC (PoC 3): turno por eventos, objetivo = PJ visible más cercano (por camino), A* propio sobre la
//   cuadrícula con los muros de movimiento, TokenDocument#move, ataque cuerpo a cuerpo con la actividad de dnd5e,
//   daño aplicado con Actor#applyDamage. Vigilante: si un turno se cuelga o falla, se registra y se pasa el turno.
// - Daño de los jugadores a los NPC: el ejecutor lo aplica si la última tirada de ataque contra ese objetivo impactó.
// - Una cola por escena serializa las evaluaciones de visión; un turno de IA a la vez por combate.

import { inDungeon, inInstance, dungeonSceneOfActor, isDungeonCombat, scopeSkips } from "./dungeon/scope.mjs"; // v1.1.6 (#1)
import { initDungeon } from "./dungeon/index.mjs";
import { initAiActions } from "./ai/actions.mjs"; // v1.1.0
import { initAbilities } from "./ai/abilities.mjs"; // v1.1.12 (#11)
import * as V1114 from "./rules/v1114.mjs"; // v1.1.14
import { initV1112 } from "./combat/v1112.mjs"; // v1.1.12
import { makeDifficultyConfigApp } from "./dungeon/ui/difficulty-config.mjs"; // v1.1.12 (#14)
import { tacticTier, pickTarget, noteFrustration, isFrustrated, fleeDecision, pickFleeCell, healDecision, movementRole, flankCell, bestAreaPlacement, optionValue,
  defenseDecision, oaExitIndex, straightCells, legendaryCost, pickLegendary, useLegendaryResistance, pickBoss } from "./ai/tactics.mjs"; // v1.1.0
import { pcIsOut } from "./dungeon/state.mjs";
import { SETTING_REWARDS, regionStepOf } from "./dungeon/rewards.mjs"; // v1.1.15
import { xpByDifficulty } from "./rules/v1115.mjs";
import { initCombat } from "./combat/index.mjs";
import { initV111 } from "./combat/v111.mjs"; // v1.1.1
import { initV112 } from "./combat/v112.mjs"; // v1.1.2
import { midiStatus, trackTokenMoves } from "./combat/midi.mjs"; // v1.1.2 (punto 20), v1.1.9 (#16)
import * as V111 from "./rules/v111.mjs"; // v1.1.1
import * as V112 from "./rules/v112.mjs"; // v1.1.2
import * as V113 from "./rules/v113.mjs"; // v1.1.3
import { initV113 } from "./combat/v113.mjs"; // v1.1.3
import { initCreature } from "./combat/creature.mjs"; // v1.1.15
import * as CR from "./rules/creature-rules.mjs"; // v1.1.15
import * as V114 from "./rules/v114.mjs"; // v1.1.4
import { initV114 } from "./combat/v114.mjs"; // v1.1.4
import * as V115 from "./rules/v115.mjs"; // v1.1.5
import * as V116 from "./rules/v116.mjs"; // v1.1.6
import * as V117 from "./rules/v117.mjs"; // v1.1.7
import { initV115 } from "./combat/v115.mjs"; // v1.1.5
import * as V1115 from "./rules/v1115.mjs"; // v1.1.15
import * as V1116 from "./rules/v1116.mjs"; // v1.1.16
import { initWindows } from "./combat/windows.mjs"; // v1.1.16
import * as V1117 from "./rules/v1117.mjs"; // v1.1.17
import { initV1117, hasAssassinate, classLevel, describe as describeItem } from "./combat/v1117.mjs"; // v1.1.17
import { damageTaken } from "./rules/v1118.mjs"; // v1.1.18
import { initV1118 } from "./combat/v1118.mjs"; // v1.1.18
import * as V1119 from "./rules/v1119.mjs"; // v1.1.19
import { initV1119 } from "./combat/v1119.mjs"; // v1.1.19
import * as V1120 from "./rules/v1120.mjs"; // v1.1.20
import { initV1120, lostEdges } from "./combat/v1120.mjs"; // v1.1.20
import * as V1121 from "./rules/v1121.mjs"; // v1.1.21
import { initV1121 } from "./combat/v1121.mjs"; // v1.1.21
import { installStandaside, standasideEarly } from "./combat/standaside.mjs"; // v1.1.21 (#9)
import { installEngine, setTargets, silenceConcentration, setOwner } from "./combat/engine.mjs"; // v1.1.15: motor propio
import { initPcUse } from "./combat/pc-use.mjs"; // v1.1.15
import { initV117 } from "./combat/v117.mjs"; // v1.1.7 (#22)
import { initV118 } from "./combat/v118.mjs"; // v1.1.8 (#7, #13, #14)
import * as V118 from "./rules/v118.mjs"; // v1.1.8
import * as V119 from "./rules/v119.mjs"; // v1.1.9
import * as V1110 from "./rules/v1110.mjs"; // v1.1.10
import * as V1111 from "./rules/v1111.mjs"; // v1.1.11
import * as V1112 from "./rules/v1112.mjs"; // v1.1.12
import * as V1113 from "./rules/v1113.mjs"; // v1.1.13
import { installGmAuthority } from "./dungeon/gm-authority.mjs"; // v1.1.9 (#11)
import { initV119 } from "./combat/v119.mjs";
import { initV1111 } from "./combat/v1111.mjs"; // v1.1.11 (#4)
import { initV1110 } from "./combat/v1110.mjs"; // v1.1.10 (#6, #16, #19) // v1.1.9 (#4, #8, #13, #17)
import { initSpectatorFog } from "./dungeon/spectator.mjs"; // v1.1.10 (#1)
import { LogStore, idbJournal } from "./dungeon/logstore.mjs"; // v1.1.7 (#30, #33, #34)
import { makeLogConfigApp } from "./dungeon/ui/log-config.mjs"; // v1.1.7 (#34)
import { registerMigrationSetting, migrateClientSettings, migrateWorld, legacyActiveWarning, OLD_ID } from "./migrate.mjs";
import { lightActive, inLightCone, opensDoors, bonusDamageDecision, critExtraFormula, pushSteps, untiePlan, bestSpeed, letterOf, pcTiePlan, openAiBody, rejectsReasoningParam, rejectsJsonFormat, repairJson, llmConfigWarnings, llmErrorHint, looksLikeXpAward } from "./combat/pure.mjs";

const MOD = "mazmorras-diarias";
const MAX_EVENTS = 4000;
const VERSION = "1.1.21";

const state = {
  startedAt: Date.now(),
  executor: false,
  hud: null,
  queues: new Map(),            // sceneId → { busy, pending }
  lastPos: new Map(),           // tokenId → { x, y } último destino conocido (de updateToken.changes)
  aiBusy: new Map(),            // combatId → clave del turno en curso
  closingCombats: new Set(),    // v1.0.2: combates que se están borrando (cierre de la mazmorra)
  aiDone: new Set(),            // claves de turno ya jugadas
  aiAbort: new Set(),           // claves de turno abortadas por el vigilante
  aiDeadline: new Map(),        // combatId → { key, deadline }
  pcAttacks: new Map(),         // `${activityUuid}|${targetUuid}` → { hit, crit, at, used, total, ac }
  pcResolving: new Map(),       // v1.1.15: actorId → promesa del ataque que se está resolviendo
  parried: new Map(),           // v1.1.15: `${actorId}|${tokenId}` → ms en que una reacción convirtió el impacto en fallo
  pcLastAttack: new Map(),      // v0.7.0: `${actorId}|${targetUuid}` → { id, hit, crit, at, actUuid } (daño extra ligado)
  bonusUsed: new Set(),         // v0.7.0: `${activityUuid}|${idDelAtaque}` daños extra ya aplicados
  usageSeen: new Set(),         // v0.7.0: mensajes de uso de salvaciones sin daño ya procesados
  forceError: false,
  forceHang: false,
  forceMoveFail: 0,             // v0.5.0: nº de movimientos que se fuerzan a fallar (prueba del reintento)
  saveSeen: new Set(),          // v0.5.0: mensajes de daño de conjuros de salvación ya procesados
  lastSeen: new Map(),
  stealthMoved: new Set(),      // v0.5.1: PJ Escondidos que se han movido (pierden el Escondido si un hostil los ve)
  stealthChecked: new Set(),    // v0.5.1: `${pj}|${hostil}|${escondite}` ya comprobados con la Percepción pasiva
  combatBusy: new Set(),        // v0.5.1: escenas con un combate creándose (evita combatientes duplicados)          // v0.5.0: tokenId del NPC → { c, r, pc, combat } última casilla donde vio a un PJ
  counters: { evals: 0, combats: 0, adds: 0, mismatches: 0, canvasChecks: 0, errors: 0, coalesced: 0,
    aiTurns: 0, aiAttacks: 0, aiHits: 0, aiWatchdog: 0, pcDamage: 0 },
  last: null,
  lastAi: null
};

const log = (...a) => console.log(`${MOD} |`, ...a);

/* ======================= Constantes ======================= */

const C = () => ({
  // v1.1.2 (punto 1): EDGE_* desde Foundry 14 (WALL_* avisa de obsoleto y se quita en la v16).
  SENSE: { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40, ...(V112.edgeConst(CONST, "SENSE_TYPES") ?? {}) },
  DOOR: { NONE: 0, DOOR: 1, SECRET: 2, ...(CONST.WALL_DOOR_TYPES ?? {}) },
  DOOR_STATE: { CLOSED: 0, OPEN: 1, LOCKED: 2, ...(CONST.WALL_DOOR_STATES ?? {}) },
  DIR: { BOTH: 0, LEFT: 1, RIGHT: 2, ...(V112.edgeConst(CONST, "DIRECTIONS") ?? {}) },
  DIAG: { EQUIDISTANT: 0, EXACT: 1, APPROXIMATE: 2, RECTILINEAR: 3, ALTERNATING_1: 4, ALTERNATING_2: 5, ILLEGAL: 6, ...(CONST.GRID_DIAGONALS ?? {}) },
  HOSTILE: CONST.TOKEN_DISPOSITIONS?.HOSTILE ?? -1,
  FRIENDLY: CONST.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1
});

/* ======================= Ejecutor ======================= */

function designatedExecutor() {
  const id = game.settings.get(MOD, "executorUser");
  if (!id) return game.users.activeGM ?? null;
  const u = game.users.get(id);
  if (u?.active && u.isGM) return u;
  return game.settings.get(MOD, "fallbackToActiveGM") ? game.users.activeGM ?? null : null;
}

function configuredExecutorName() {
  const id = game.settings.get(MOD, "executorUser");
  return id ? game.users.get(id)?.name ?? "(usuario borrado)" : null;
}

function isExecutor() {
  return !!game.user?.isGM && designatedExecutor()?.id === game.user.id;
}

/* v1.1.9 (#11): quién hace el trabajo de GM de los demás módulos. */

/** Estado del GM activo (regla de rules/v119.mjs) y del «Preferred GM» de Midi-QOL, para el registro y la consola. */
function gmAuthorityStatus() {
  const base = state.gmAuthority?.explain?.() ?? { mode: "no instalado" };
  const entries = [];
  try {
    for (const [k, def] of game.settings.settings ?? []) {
      if (def?.namespace !== "midi-qol" && !String(k).startsWith("midi-qol.")) continue;
      const key = def?.key ?? String(k).slice("midi-qol.".length);
      try { entries.push([key, game.settings.get("midi-qol", key)]); } catch (err) { /* ajuste sin valor */ }
    }
  } catch (err) { /* sin ajustes */ }
  const pref = V119.findMidiPreferredGM(entries);
  const prefUser = pref ? game.users.get(pref.value) ?? game.users.getName?.(pref.value) ?? null : null;
  const executor = designatedExecutor();
  return {
    ...base, executor: executor?.name ?? null,
    otherGMs: game.users.filter((u) => u.isGM && u.active && u.id !== executor?.id).map((u) => u.name),
    midiPreferredGM: pref ? { key: pref.key, user: prefUser?.name ?? pref.value } : null,
    midiPreferredConflict: !!(pref && executor && prefUser?.id !== executor.id)
  };
}

/** En el ejecutor: registra el estado al arrancar o cuando se conecta o desconecta otro GM, y avisa de un conflicto. */
function noteGmAuthority(why, user = null, connected = null) {
  if (!isExecutor()) return;
  const st = gmAuthorityStatus();
  addEvent({ type: why === "arranque" ? "gm-authority" : "gm-other-active", why, user: user?.name ?? null, connected, ...st });
  if (st.midiPreferredConflict) ui.notifications?.warn?.(`${MOD}: Midi-QOL tiene «Preferred GM» = ${st.midiPreferredGM.user}. Ponlo en «none» o en la cuenta ejecutora (${st.executor}) para que las tiradas y reacciones vayan al mismo GM.`);
}

/** En el ejecutor: un GM que no es el ejecutor cambia un actor o un efecto de una mazmorra (uno por GM cada 30 s). */
const gmDelegateLast = new Map();
function noteGmDelegate(kind, actor, doc, userId, changes = null) {
  if (!state.executor || !userId) return;
  const author = game.users.get(userId);
  if (!author?.isGM || userId === game.user.id) return; // lo normal: cambios de jugadores o del propio ejecutor
  const scene = actor ? dungeonSceneOfActor(actor, game.scenes) : null;
  const now = Date.now();
  // v1.1.10 (#12): qué cambió (log del 11/12: xajmar-dm tocaba cada PNJ recién colocado y no se sabía qué).
  const keys = changes ? V1110.changedKeys(changes, { max: 12 }) : [];
  // v1.1.11 (#10): dnd5e (`lastMovedToken`) y BG3 HUD (`selectedPassives`) en la cuenta Gamemaster: sin efecto, no se anota.
  if (V1111.harmlessGmChange(keys)) return;
  if (!V119.shouldLogGmDelegate({ authorId: userId, authorIsGM: !!author?.isGM, executorId: game.user.id, inDungeon: !!scene, lastAt: gmDelegateLast.get(userId) ?? null, now })) return;
  gmDelegateLast.set(userId, now);
  const hp = changes?.system?.attributes?.hp ? { value: changes.system.attributes.hp.value ?? null, max: changes.system.attributes.hp.max ?? null } : null;
  addEvent({ type: "gm-delegate", user: author?.name ?? userId, kind, actor: actor?.name ?? null, doc: doc ?? null, scene: scene?.name ?? null, activeGM: game.users.activeGM?.name ?? null,
    ...(keys.length ? { keys } : {}), ...(hp ? { hp } : {}),
    note: "otro GM ha hecho un cambio en una mazmorra (Midi, DAE o dnd5e lo mandan al GM activo); con «Tareas de GM… en la cuenta ejecutora» activado no debería pasar" });
}

function refreshExecutor(initial = false) {
  const now = isExecutor();
  if (game.user.isGM && (initial || now !== state.executor)) {
    log(`ejecutor: ${now ? "SÍ" : "no"} (designado = ${configuredExecutorName() ?? "auto"})`);
    if (now) addEvent({ type: initial ? "executor-start" : "executor-acquired", user: game.user.name, versions: moduleVersions() });
    if (now && initial) { const gap = v1120?.gapSinceLast(); if (gap) addEvent({ type: "executor-gap", sec: gap.sec, clean: gap.clean, note: gap.clean ? "la pestaña se cerró o se recargó" : "la pestaña murió sin cerrarse: cuelgue, o contenedor parado o reiniciado" }); } // v1.1.20 (#11)
    if (now) v1120?.beat();
    else if (state.executor) addEvent({ type: "executor-lost", user: game.user.name, newExecutor: designatedExecutor()?.name ?? null });
  }
  const became = now && !state.executor;
  const lost = !now && state.executor;
  state.executor = now;
  renderHud();
  if (became || lost) Hooks.callAll(`${MOD}.executor`, now); // v0.6.0: el ciclo de partida retoma o suelta lo pendiente
  if (became) {
    for (const c of game.combats) {
      if (!c.getFlag(MOD, "encounter")) continue;
      if (!c.started) armTimer(c.id, c.getFlag(MOD, "initDeadline") ?? Date.now());
      else driveTurn(c, "executor-start");
    }
    for (const s of watchedScenes()) schedule(s, { kind: "executor-start" });
    scopeStartupCheck().catch((err) => addEvent({ type: "error", where: "scope-startup", msg: err.message })); // v1.1.6 (#1, #2)
    ensureExecutorView("arranque").catch(() => {}); // v1.1.6 (#16)
    const active = game.scenes.active;
    if (active?.getFlag(MOD, "encounters")?.pending || (active && !active.getFlag(MOD, "encounters"))) maybeStartEncounters(active, "arranque-ejecutor");
  }
}

/**
 * v1.1.6 (#1, #2): al arrancar el ejecutor, la marca `watch` solo puede quedar en instancias de mazmorra (hasta la 1.1.5
 * la ponían poc.watch, poblar una escena cualquiera y las escenas de prueba). Se avisa al GM de las escenas y actores de
 * prueba de las PoC que sigan en el mundo: no se borran solos.
 */
async function scopeStartupCheck() {
  const cleared = [];
  for (const sc of game.scenes) {
    if (sc.getFlag?.(MOD, "watch") && !sc.getFlag?.(MOD, "instance")) {
      await sc.unsetFlag(MOD, "watch").catch(() => {});
      cleared.push(sc.name);
    }
  }
  const TEST_SCENES = ["PoC Visión", "PoC NPC", "PoC Encuentros", "PoC Plantilla"];
  const tests = game.scenes.filter((sc) => sc.getFlag?.(MOD, "testScene") || sc.getFlag?.(MOD, "npcTestScene") || TEST_SCENES.includes(sc.name)).map((sc) => sc.name);
  const actors = game.actors.filter((a) => /^PoC\d? /.test(String(a.name ?? ""))).map((a) => a.name);
  if (cleared.length || tests.length || actors.length) await addEvent({ type: "scope-startup", watchCleared: cleared, testScenes: tests, testActors: actors.slice(0, 20) });
  if (tests.length || actors.length) {
    ui.notifications?.warn?.(`Mazmorras diarias: el contenido de prueba de las PoC se retiró en la 1.1.6. Puedes borrar ${[...tests.map((n) => `la escena «${n}»`), ...(actors.length ? [`${actors.length} actor(es) «PoC …»`] : [])].join(", ")}.`, { permanent: true });
  }
  return { cleared, tests, actors };
}

/**
 * v1.1.6 (#16): el ejecutor necesita una escena en pantalla para que Midi resuelva los ataques de la IA (log del 04/12,
 * 16:53: 14 ataques en plan B porque la instancia que miraba se había borrado). Abre una solo en su cliente.
 */
async function ensureExecutorView(why = "") {
  if (!state.executor || !globalThis.canvas) return null;
  const viewing = globalThis.canvas?.scene?.id ?? null;
  const running = game.scenes.filter((sc) => sc.getFlag?.(MOD, "instance")).map((sc) => sc.id);
  const pick = V116.executorViewPick({ viewing, viewingExists: !!(viewing && game.scenes.get(viewing)), running, active: game.scenes.active?.id ?? null });
  if (!pick) return null;
  const sc = game.scenes.get(pick);
  try { await sc?.view?.(); } catch (err) { return null; }
  await addEvent({ type: "executor-view", scene: sc?.name ?? pick, why });
  return sc?.name ?? null;
}

/* ======================= Registro persistido ======================= */

// v1.0.1: escritura agrupada (los eventos se acumulan y se guardan cada pocos segundos).
// v1.1.7 (backlog 1.1.7 #30, #33, #34): el almacenamiento vive en dungeon/logstore.mjs: archivos JSON Lines en la
// carpeta del mundo (sin límite de 4000 ni reenvío a todos los navegadores), filtro por nivel y categorías, y vuelta
// al ajuste del mundo si no se pueden escribir archivos.
const EVENT_FLUSH_MS = 4000;
/** v1.1.17 (#22): GM-Auto está desatendido, así que el aviso va a los demás GM: a los conectados y a cada uno que entre. */
const toldSession = new Set();
function noteLostSession(user = null) {
  if (!state.sessionLost || !isExecutor()) return;
  const to = (user ? [user] : game.users.filter((u) => u.isGM && u.active)).filter((u) => u.id !== game.user.id && !toldSession.has(u.id)).map((u) => u.id);
  if (!to.length) return;
  for (const id of to) toldSession.add(id);
  ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, whisper: to, content: `<p><b>${game.user.name} ha perdido la sesión del servidor.</b> Las partidas siguen, pero el registro no se guarda en archivos. Recarga su pestaña cuando no haya nadie jugando.</p>` })?.catch?.(() => {});
}
let flushTimer = null;
const logStore = new LogStore({
  MOD,
  isExecutor: () => isExecutor(),
  get: (k) => { try { return game.settings.get(MOD, k); } catch (err) { return undefined; } },
  set: (k, v) => game.settings.set(MOD, k, v),
  worldId: () => game.world?.id ?? null,
  filePicker: () => (globalThis.__MAZMORRA_TEST__ ? null : (foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker ?? null)),
  // v1.1.8 (#10): extensiones que Foundry deja subir y aviso único al GM si el registro vuelve al ajuste del mundo.
  allowedExtensions: () => globalThis.CONST?.UPLOADABLE_FILE_EXTENSIONS ?? null,
  notifyGM: (text) => { try { if (game.user?.isGM) ui.notifications?.warn?.(`${MOD}: ${text}`); } catch (err) { /* nada */ } },
  onSessionLost: () => { state.sessionLost = true; noteLostSession(); }, // v1.1.17 (#22)
  rawUpload: globalThis.__MAZMORRA_TEST__ ? null : rawUpload, // v1.1.11 (#3)
  journal: globalThis.__MAZMORRA_TEST__ ? null : idbJournal(MOD) // v1.1.20 (#11)
});

/**
 * v1.1.11 (#3): sube un archivo de texto directamente a la ruta `upload` de Foundry (como hace FilePicker), para conocer el
 * estado HTTP cuando FilePicker solo devuelve `false`, y para enviar el último lote al cerrar la pestaña (`keepalive`).
 * @param {{ dir: string, name: string, text: string, keepalive?: boolean }} o
 * @returns {Promise<{ ok: boolean, status: number|null, message: string|null }>}
 */
async function rawUpload({ dir, name, text, keepalive = false }) {
  const route = foundry.utils?.getRoute?.("upload") ?? "upload";
  const fd = new FormData();
  fd.set("source", "data");
  fd.set("target", dir);
  fd.set("upload", new File([text], name, { type: "application/json" }));
  const res = await fetch(route, { method: "POST", body: fd, keepalive, credentials: "same-origin" });
  let message = null;
  try { const j = await res.json(); message = j?.message ?? j?.error ?? null; if (j?.error) return { ok: false, status: res.status, message }; } catch (err) { /* sin JSON */ }
  return { ok: res.ok, status: res.status, message };
}

function addEvent(e) {
  const entry = { t: Date.now(), iso: new Date().toISOString(), vis: globalThis.document?.visibilityState ?? null, ...e };
  if (!isExecutor()) { log("(no ejecutor, no se guarda)", entry); return Promise.resolve(); }
  if (!logStore.add(entry)) return Promise.resolve();
  if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; flushEvents(); }, EVENT_FLUSH_MS);
  return Promise.resolve();
}

function flushEvents() {
  clearTimeout(flushTimer);
  flushTimer = null;
  return logStore.flush();
}

/** v1.1.7 (#33): foto de la salud del navegador ejecutor (memoria JS, tamaños de mapas internos, tiempos). */
function healthSnapshot() {
  const mem = globalThis.performance?.memory;
  const sizes = {};
  for (const [k, v] of Object.entries(state)) if (v instanceof Map || v instanceof Set) sizes[k] = v.size;
  return {
    heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null, heapLimitMB: mem ? Math.round(mem.jsHeapSizeLimit / 1048576) : null,
    uptimeMin: Math.round((globalThis.performance?.now?.() ?? 0) / 60000), sizes, log: logStore.status(),
    scenes: game.scenes?.size ?? null, messages: game.messages?.size ?? null, combats: game.combats?.size ?? null,
    // v1.1.9 (#14): el mayor retraso del bucle de eventos desde el último informe (pestaña bloqueada).
    maxLoopLagMs: takeMaxLag(), hidden: globalThis.document?.visibilityState === "hidden"
  };
}

/* v1.1.9 (#14): vigilante del bucle de eventos del ejecutor. Un reloj de 1 s; si llega ≥ 5 s tarde, la pestaña estuvo
   bloqueada (log del 11/12: 38 s y 78 s sin hacer nada): se anota `executor-stall` con lo que había en marcha. */
let lagMax = 0;
function takeMaxLag() { const v = Math.round(lagMax); lagMax = 0; return v; }
function startLagWatch() {
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const late = now - last - 1000;
    last = now;
    if (late > lagMax) lagMax = late;
    if (isExecutor() && V119.isStall({ lateMs: late })) {
      addEvent({ type: "executor-stall", lateMs: Math.round(late), hidden: globalThis.document?.visibilityState === "hidden",
        combats: game.combats?.filter?.((c) => c.started && c.getFlag(MOD, "encounter")).map((c) => `${c.scene?.name ?? "?"} r${c.round}`) ?? [],
        heapMB: globalThis.performance?.memory ? Math.round(globalThis.performance.memory.usedJSHeapSize / 1048576) : null });
    }
  }, 1000);
}

/** Registro de esta sesión (memoria) más lo guardado en el ajuste: para el informe. La exportación lee los archivos. */
function allEvents() {
  const saved = game.settings.get(MOD, "events") ?? [];
  const mem = logStore.sessionEvents();
  if (!mem.length) return saved;
  const seen = new Set(mem.map((e) => `${e.t}|${e.type}`));
  return [...saved.filter((e) => !seen.has(`${e.t}|${e.type}`)), ...mem].sort((a, b) => (a.t ?? 0) - (b.t ?? 0)).slice(-MAX_EVENTS);
}

/* ======================= Geometría (sin canvas) ======================= */

function gridOf(scene) {
  const size = scene.grid?.size ?? 100;
  const distance = scene.grid?.distance ?? 5;
  return { size, distance, pxPerUnit: size / distance };
}

// Posición del token. En updateToken el documento aún tiene la posición anterior: se usa la de `changes` durante
// 3 s; después manda el documento (evita posiciones caducadas si un movimiento se detuvo o se corrigió).
const POS_TTL_MS = 3000;
function posOf(t) {
  const p = state.lastPos.get(t.id);
  if (p && Date.now() - (p.at ?? 0) < POS_TTL_MS) return { x: p.x, y: p.y };
  // v0.4.2: en v14 los x/y preparados se animan durante el movimiento; la posición real está en _source.
  return { x: t._source?.x ?? t.x, y: t._source?.y ?? t.y };
}
const rememberPos = (id, x, y) => state.lastPos.set(id, { x, y, at: Date.now() });

function tokenCenter(t, scene) {
  const { size } = gridOf(scene);
  const p = posOf(t);
  return { x: p.x + (t.width * size) / 2, y: p.y + (t.height * size) / 2 };
}

function targetPoints(t, scene) {
  const { size } = gridOf(scene);
  const c = tokenCenter(t, scene);
  const dx = (t.width * size) / 4, dy = (t.height * size) / 4;
  return [c, { x: c.x - dx, y: c.y - dy }, { x: c.x + dx, y: c.y - dy }, { x: c.x - dx, y: c.y + dy }, { x: c.x + dx, y: c.y + dy }];
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const orient = (a, b, c) => (a.y - c.y) * (b.x - c.x) - (a.x - c.x) * (b.y - c.y);

// Intersección del segmento p→q con el muro a→b. Devuelve t en (0, 1] o null. Tocar un extremo del muro cuenta.
function segT(p, q, a, b) {
  const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qpx = a.x - p.x, qpy = a.y - p.y;
  const t = (qpx * sy - qpy * sx) / den;
  const u = (qpx * ry - qpy * rx) / den;
  const EPS = 1e-6;
  if (t <= EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return t;
}

function distToSegment(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy || 1;
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2));
  return Math.hypot(p.x - (a.x + k * vx), p.y - (a.y + k * vy));
}

function levelExcludes(w, levelId) {
  const lv = w.levels;
  return levelId && lv && (lv.size ?? lv.length ?? 0) > 0 && !(lv.has?.(levelId) ?? lv.includes?.(levelId));
}

/**
 * ¿Hay muros (sense: "sight" | "light" | "move") entre origin y dest? Reglas de Foundry: NORMAL bloquea; LIMITED a
 * partir del segundo; puertas abiertas no bloquean; un sentido; PROXIMITY / DISTANCE con umbral.
 */
function wallsBlock(scene, sense, origin, dest, levelId = null, walls = null) {
  const K = C();
  const { pxPerUnit } = gridOf(scene);
  let limited = 0;
  const hits = [];
  for (const w of walls ?? scene.walls) {
    const type = w[sense] ?? K.SENSE.NORMAL;
    if (type === K.SENSE.NONE) continue;
    if (w.door !== K.DOOR.NONE && w.ds === K.DOOR_STATE.OPEN) continue;
    if (levelExcludes(w, levelId)) continue;
    const [x1, y1, x2, y2] = w.c;
    // Descarte rápido por caja
    if (Math.max(origin.x, dest.x) < Math.min(x1, x2) - 1 || Math.min(origin.x, dest.x) > Math.max(x1, x2) + 1
      || Math.max(origin.y, dest.y) < Math.min(y1, y2) - 1 || Math.min(origin.y, dest.y) > Math.max(y1, y2) + 1) continue;
    const a = { x: x1, y: y1 }, b = { x: x2, y: y2 };
    const t = segT(origin, dest, a, b);
    if (t === null) continue;
    if (w.dir && w.dir !== K.DIR.BOTH) {
      const o = orient(a, b, origin);
      const side = o > 0 ? K.DIR.LEFT : o < 0 ? K.DIR.RIGHT : K.DIR.BOTH;
      if (side === K.DIR.BOTH || side === w.dir) continue;
    }
    if (type === K.SENSE.PROXIMITY || type === K.SENSE.DISTANCE) {
      const th = (w.threshold?.[sense] ?? 0) * pxPerUnit;
      const within = th > 0 && distToSegment(origin, a, b) <= th;
      if (type === K.SENSE.PROXIMITY && within) continue;
      if (type === K.SENSE.DISTANCE && !within) continue;
    }
    if (type === K.SENSE.LIMITED) {
      limited += 1;
      hits.push({ id: w.id, t: +t.toFixed(3), limited: true });
      if (limited >= 2) return { blocked: true, hits };
      continue;
    }
    hits.push({ id: w.id, t: +t.toFixed(3) });
    return { blocked: true, hits };
  }
  return { blocked: false, hits };
}

function globalLightActive(scene) {
  const env = scene.environment ?? {};
  const gl = env.globalLight ?? {};
  if (!gl.enabled) return false;
  const d = env.darknessLevel ?? 0;
  const min = gl.darkness?.min ?? 0, max = gl.darkness?.max ?? 1;
  return d >= min && d <= max;
}

// v0.7.0: las luces respetan su rango de activación por oscuridad (config.darkness: una antorcha de pared "solo de
// noche" estaba siempre encendida para el módulo), su cono (angle + rotation) y las fuentes de oscuridad (negative):
// un punto dentro de una oscuridad mágica no está iluminado por luces ni por la luz global.
function darknessAt(scene, point) {
  const { pxPerUnit } = gridOf(scene);
  const d = scene.environment?.darknessLevel ?? 0;
  const neg = [];
  for (const l of scene.lights) {
    if (l.hidden || !l.config?.negative || !lightActive(l.config, d)) continue;
    const r = Math.max(l.config?.dim ?? 0, l.config?.bright ?? 0) * pxPerUnit;
    if (r > 0) neg.push({ id: l.id, x: l.x, y: l.y, r, walls: l.walls !== false, angle: l.config?.angle, rotation: l.rotation });
  }
  for (const t of scene.tokens) {
    if (t.hidden || !t.light?.negative) continue;
    const r = Math.max(t.light?.dim ?? 0, t.light?.bright ?? 0) * pxPerUnit;
    if (r > 0) neg.push({ id: t.id, ...tokenCenter(t, scene), r, walls: true, angle: t.light?.angle, rotation: t.rotation });
  }
  for (const s of neg) {
    if (dist(s, point) > s.r || !inLightCone(s, point, s.angle, s.rotation)) continue;
    if (s.walls && wallsBlock(scene, "light", s, point).blocked) continue;
    return s.id;
  }
  return null;
}

function isLit(scene, point, { bright = false } = {}) {
  const dark = darknessAt(scene, point);
  if (dark) return { lit: false, by: null, darkness: dark };
  if (globalLightActive(scene) && (!bright || scene.environment?.globalLight?.bright || (scene.environment?.darknessLevel ?? 0) < 0.25)) return { lit: true, by: "global" };
  const { pxPerUnit } = gridOf(scene);
  const d = scene.environment?.darknessLevel ?? 0;
  const sources = [];
  for (const l of scene.lights) {
    if (l.hidden || l.config?.negative || !lightActive(l.config, d)) continue;
    const r = (bright ? l.config?.bright ?? 0 : Math.max(l.config?.dim ?? 0, l.config?.bright ?? 0)) * pxPerUnit;
    if (r > 0) sources.push({ id: l.id, x: l.x, y: l.y, r, walls: l.walls !== false, angle: l.config?.angle, rotation: l.rotation });
  }
  for (const t of scene.tokens) {
    if (t.hidden || t.light?.negative) continue;
    const r = (bright ? t.light?.bright ?? 0 : Math.max(t.light?.dim ?? 0, t.light?.bright ?? 0)) * pxPerUnit;
    if (r > 0) sources.push({ id: t.id, token: t.name, ...tokenCenter(t, scene), r, walls: true, angle: t.light?.angle, rotation: t.rotation });
  }
  for (const s of sources) {
    if (dist(s, point) > s.r) continue;
    if (!inLightCone(s, point, s.angle, s.rotation)) continue;
    if (s.walls && wallsBlock(scene, "light", s, point).blocked) continue;
    return { lit: true, by: s.token ? `token:${s.token}` : `luz:${s.id}` };
  }
  return { lit: false, by: null };
}

function envSnapshot(scene) {
  const env = scene.environment ?? {};
  const gl = env.globalLight ?? {};
  return {
    darkness: env.darknessLevel ?? null,
    globalLight: !!gl.enabled,
    glRange: [gl.darkness?.min ?? 0, gl.darkness?.max ?? 1],
    globalActive: globalLightActive(scene),
    lights: scene.lights.filter((l) => !l.hidden).length
  };
}

/* ======================= Sentidos ======================= */

const INVIS_MODES = ["seeAll", "seeInvisibility"];

function darkRange(viewer) {
  let r = viewer.sight?.range ?? 0;
  const dm = viewer.detectionModes;
  const basic = Array.isArray(dm) ? dm.find((m) => m.id === "basicSight") : dm?.basicSight;
  if (basic && basic.enabled !== false && Number.isFinite(basic.range)) r = Math.max(r, basic.range);
  return r || 0;
}

function senseRange(t, ids) {
  const dm = t.detectionModes ?? {};
  let r = 0;
  for (const id of ids) {
    const m = Array.isArray(dm) ? dm.find((x) => x.id === id) : dm[id];
    if (m && m.enabled !== false && Number.isFinite(m.range)) r = Math.max(r, m.range);
  }
  return r;
}

// Sentidos del actor de dnd5e (5.x: system.attributes.senses.ranges.*; se acepta también el formato antiguo).
function actorSenses(actor) {
  const s = actor?.system?.attributes?.senses ?? {};
  const r = s.ranges ?? s;
  const n = (k) => Number(r?.[k]) || 0;
  return { darkvision: n("darkvision"), blindsight: n("blindsight"), truesight: n("truesight"), tremorsense: n("tremorsense") };
}

/**
 * Perfil de visión. PJ: lo que diga su token (como en la PoC 2). Hostil: su token y los sentidos del actor
 * (aunque el token del NPC no tenga la visión activada, el NPC percibe).
 */
function viewerSenses(t) {
  // v1.1.1 (punto 30.5): los PJ también con los sentidos de su ficha (no solo los del token).
  if (isPC(t)) {
    const a = actorSenses(t.actor);
    return { enabled: !(t.sight && t.sight.enabled === false), darkFt: Math.max(darkRange(t), a.darkvision, a.blindsight, a.truesight),
      invisFt: Math.max(senseRange(t, INVIS_MODES), a.blindsight, a.truesight), tremorFt: a.tremorsense };
  }
  const a = actorSenses(t.actor);
  return {
    enabled: true,
    darkFt: Math.max(darkRange(t), a.darkvision, a.blindsight, a.truesight),
    invisFt: Math.max(senseRange(t, INVIS_MODES), a.blindsight, a.truesight), tremorFt: a.tremorsense
  };
}
const isFlyingTok = (t) => (Number(t?.elevation) || 0) > 0 || ["fly", "flying", "hover"].some((s) => t?.actor?.statuses?.has?.(s));

/**
 * ¿Ve `viewer` a `target`? Sin canvas. reason: ok | muro | oscuridad | distancia | nivel | sin-vision | invisible
 */
function canSee(scene, viewer, target, { ignoreStealth = false } = {}) {
  const S = viewerSenses(viewer);
  // v1.1.1 (punto 30.5): sensibilidad a vibraciones: localiza (no ve) a quien toca el suelo dentro de su alcance, sin
  // luz ni línea de visión (también a un Escondido o invisible).
  if (S.tremorFt > 0 && (viewer.level ?? null) === (target.level ?? null)) {
    const d = dist(tokenCenter(viewer, scene), tokenCenter(target, scene)) / gridOf(scene).pxPerUnit;
    if (V111.tremorsenseLocates({ rangeFt: S.tremorFt, distFt: d, viewerFlying: isFlyingTok(viewer), targetFlying: isFlyingTok(target) })) {
      const v0 = S.enabled ? canSeeInner(scene, viewer, target, S, { ignoreStealth }) : { seen: false, reason: "sin-vision" };
      return v0.seen ? v0 : { seen: false, reason: "vibraciones", located: true };
    }
  }
  if (!S.enabled) return { seen: false, reason: "sin-vision" };
  return canSeeInner(scene, viewer, target, S, { ignoreStealth });
}

function canSeeInner(scene, viewer, target, S, { ignoreStealth = false } = {}) {
  const { pxPerUnit } = gridOf(scene);
  // v0.5.1: un PJ Escondido (Sigilo) no lo ve ningún hostil mientras no lo encuentre (al encontrarlo deja de estarlo).
  if (!ignoreStealth && isEscondido(target) && !isPC(viewer)) return { seen: false, reason: "escondido" };
  if ((viewer.level ?? null) !== (target.level ?? null)) return { seen: false, reason: "nivel" };
  const origin = tokenCenter(viewer, scene);
  const maxFt = game.settings.get(MOD, "maxDistanceFt") || 0;
  const rangePx = S.darkFt * pxPerUnit;
  const invisible = isInvisible(target) && !target.getFlag(MOD, "revealed");
  const invRangePx = invisible ? S.invisFt * pxPerUnit : 0;
  let reason = "muro";
  let wallFreePoints = 0;
  for (const p of targetPoints(target, scene)) {
    if (wallsBlock(scene, "sight", origin, p, viewer.level ?? null).blocked) continue;
    wallFreePoints += 1;
    const d = dist(origin, p);
    if (invisible) {
      if (d <= invRangePx) return { seen: true, reason: "ok", via: "ver-invisible", distFt: +(d / pxPerUnit).toFixed(1), wallFreePoints };
      reason = "invisible";
      continue;
    }
    if (maxFt > 0 && d > maxFt * pxPerUnit) { reason = "distancia"; continue; }
    if (d <= rangePx) return { seen: true, reason: "ok", via: "vision-oscuridad", distFt: +(d / pxPerUnit).toFixed(1), wallFreePoints };
    const L = isLit(scene, p);
    if (L.lit) return { seen: true, reason: "ok", via: L.by, distFt: +(d / pxPerUnit).toFixed(1), wallFreePoints };
    if (reason !== "distancia") reason = "oscuridad";
  }
  return { seen: false, reason, wallFreePoints, distFt: +(dist(origin, tokenCenter(target, scene)) / pxPerUnit).toFixed(1) };
}

function canvasWallsBlocked(scene, viewer, target) {
  try {
    if (!game.settings.get(MOD, "crossCheckCanvas")) return null;
    if (!canvas?.ready || canvas.scene?.id !== scene.id) return null;
    const backend = CONFIG.Canvas.polygonBackends?.sight;
    if (!backend?.testCollision) return null;
    const o = { ...tokenCenter(viewer, scene), elevation: viewer.elevation ?? 0 };
    return targetPoints(target, scene).every((p) =>
      backend.testCollision(o, { ...p, elevation: o.elevation }, { type: "sight", mode: "any" })
    );
  } catch (err) {
    return `error: ${err.message}`;
  }
}

/* ======================= Clasificación de tokens ======================= */

// v0.5.1: Escondido = estado "hiding" de dnd5e (sin efectos propios en el sistema) puesto por el módulo tras una
// tirada de Sigilo válida; el total queda en flags.<módulo>.stealth.
const isEscondido = (t) => !!(t?.actor?.statuses?.has?.("hiding") || t?.hasStatusEffect?.("hiding"));

function isInvisible(t) {
  return !!(t.actor?.statuses?.has?.("invisible") || t.hasStatusEffect?.("invisible"));
}

function exclusionReason(t) {
  const K = C();
  if (isPC(t)) return null;
  if (t.disposition !== K.HOSTILE) return "no-hostil";
  if (t.getFlag(MOD, "ignore")) return "ignorado";
  if (t.getFlag(MOD, "fled")) return "huido"; // v1.1.0
  if (t.hidden && !game.settings.get(MOD, "hiddenTrigger")) return "oculto-gm";
  if (!isAlive(t)) return "muerto";
  return null;
}

const isPC = (t) => t.actor?.type === "character" && !!t.actor?.hasPlayerOwner;

function hpOf(t) {
  const hp = t.actor?.system?.attributes?.hp;
  return { value: hp?.value ?? null, max: hp?.max ?? null };
}

function isAlive(t) {
  const hp = t.actor?.system?.attributes?.hp;
  if (t.actor?.statuses?.has?.("dead")) return false;
  return !hp || hp.max === 0 || (hp.value ?? 1) > 0;
}

function isHostileCandidate(t) {
  const K = C();
  if (t.disposition !== K.HOSTILE || isPC(t)) return false;
  if (t.getFlag(MOD, "ignore") || t.getFlag(MOD, "fled")) return false;
  if (t.hidden && !game.settings.get(MOD, "hiddenTrigger")) return false;
  return isAlive(t);
}

const watchedScenes = () => game.scenes.filter((s) => inDungeon(s)); // v1.1.6 (#1): solo instancias de mazmorra

/* ======================= Encuentros: presupuesto, regiones, reserva y variedad (v0.4.0) ======================= */
// Reglas 2024 (tabla de CONFIG.DND5E.ENCOUNTER_DIFFICULTY de dnd5e 5.3.3): presupuesto de XP por PJ según el nivel
// medio del grupo (media redondeada). Sin multiplicadores por número de monstruos.
// Dificultad por región, en el nombre: "Encuentro-<ID>-<d>", d = 0 Baja, 1 Moderada, 2 Difícil (Alta), 3 Muy difícil
// (Alta × factor). Sin d → dificultad por defecto del ajuste.
// Reserva: todas las criaturas de una región empiezan ocultas. Al activar la escena se eligen al azar, por región, las
// que caben en el presupuesto del grupo; esas se muestran y el resto sigue oculto e ignorado (no dispara ni combate).
// Variedad: dos regiones con la misma dificultad nunca repiten composición y, si se puede, ni siquiera tipo de criatura.

const XP_BUDGET_2024 = [
  [0, 0, 0], [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100],
  [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
  [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800],
  [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000]
];
const CR_XP_TABLE = [10, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900, 7200, 8400, 10000, 11500, 13000, 15000,
  18000, 20000, 22000, 25000, 33000, 41000, 50000, 62000, 75000, 90000, 105000, 120000, 135000, 155000];
const CR_LIST = [0, 0.125, 0.25, 0.5, ...Array.from({ length: 30 }, (_, i) => i + 1)];
const MAX_PARTY = 5;
const DIFF_LABELS = ["Baja", "Moderada", "Difícil", "Muy difícil"];

const budgetTable = () => globalThis.CONFIG?.DND5E?.ENCOUNTER_DIFFICULTY ?? XP_BUDGET_2024;

function crToXp(cr) {
  cr = Number(cr);
  if (!Number.isFinite(cr) || cr < 0) return 0;
  if (cr < 1) return Math.max(Math.round(200 * cr), 10);
  const t = globalThis.CONFIG?.DND5E?.CR_EXP_LEVELS ?? CR_XP_TABLE;
  return t[Math.min(Math.floor(cr), t.length - 1)];
}

const crLabel = (cr) => (cr === null || cr === undefined ? "—" : cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr));

function xpToCr(xp) {
  let best = null;
  for (const cr of CR_LIST) if (crToXp(cr) <= xp) best = cr;
  return best;
}

function creatureXp(t) {
  const a = t.actor;
  const v = Number(a?.system?.details?.xp?.value);
  if (Number.isFinite(v) && v > 0) return v;
  return crToXp(a?.system?.details?.cr ?? 0);
}

// Acepta 0–3 o los nombres antiguos ("hard" / "veryHard"). v1.1.1 (punto 25): también códigos desplazados −1…6 (E0–E7).
function diffIndex(d) {
  if (d === "hard") return 2;
  if (d === "veryHard") return 3;
  const n = Number(d);
  return Number.isInteger(n) && n >= -1 && n <= 6 ? n : 2;
}
/** v1.1.1 (punto 25): etiqueta del escalón de un código de región (desplazado). */
const diffLabel = (code) => V111.STEP_LABELS[V111.stepOfCode(code)];

/** Presupuesto del grupo: { level, size, diff, perPc, total, crEquivalente }. */
function encounterBudget(level, size, difficulty = 2) {
  const lv = Math.min(20, Math.max(1, Math.round(level)));
  const n = Math.min(MAX_PARTY, Math.max(1, Math.round(size)));
  const diff = diffIndex(difficulty);
  const row = budgetTable()[lv];
  // v1.1.1 (punto 25): escala de 8 escalones (E0 Baja × 0,5 … E7 Alta × 3). El código de región 0–3 da E1–E4 (como antes).
  const step = V111.stepOfCode(diff);
  const pf = V111.partyFactor(S1("partyBudgetFactors", "1,1,1,1,1"), n);
  const perPc = Math.round(V111.stepBudget(row, step, Number(game.settings.get(MOD, "veryHardFactor")) || 1.5) * pf);
  return { level: lv, size: n, diff, step, label: V111.STEP_LABELS[step], perPc, total: perPc * n, crEquivalente: crLabel(xpToCr(perPc * n)), ...(pf !== 1 ? { partyFactor: pf } : {}) };
}

/** Grupo de héroes de la escena: PJ con jugador. Nivel medio redondeado (mínimo 1). Se puede forzar para pruebas. */
function partyOf(scene, override = {}) {
  const pcs = scene.tokens.filter(isPC);
  const levels = pcs.map((t) => Math.max(1, Number(t.actor?.system?.details?.level) || 0));
  const size = override.size ?? Math.max(1, pcs.length);
  const level = override.level ?? (levels.length ? Math.round(levels.reduce((s, l) => s + l, 0) / levels.length) : 1);
  return { pcs: pcs.map((t) => t.name), levels, size, level, overridden: "size" in override || "level" in override, tooMany: size > MAX_PARTY };
}

/** "Encuentro-<ID>-<d>" → { id, diff, explicit } o null. */
function parseEncounterRegion(name) {
  const prefix = (game.settings.get(MOD, "encounterRegionPrefix") || "Encuentro-").toLowerCase();
  const n = String(name ?? "").trim();
  // v1.1.0 (bloque C, punto 15): región de jefe "Jefe-<ID>-<tipo 1–5>": un encuentro Muy difícil con un jefe.
  let bprefix = "jefe-";
  try { bprefix = (game.settings.get(MOD, "bossRegionPrefix") || "Jefe-").toLowerCase(); } catch (err) { /* sin ajuste */ }
  if (n.toLowerCase().startsWith(bprefix)) {
    const rest = n.slice(bprefix.length);
    const m = rest.match(/^(.+)-(\d+)$/);
    const typeNum = m ? Number(m[2]) : null;
    return { id: m ? m[1] : rest || "?", diff: 3, explicit: true, typeNum, style: MAP_TYPES[typeNum] ?? null, complete: !!MAP_TYPES[typeNum], boss: true };
  }
  if (!n.toLowerCase().startsWith(prefix)) return null;
  const rest = n.slice(prefix.length);
  // v0.6.0.2: formato completo Encuentro-<ID>-<dificultad 0–3>-<tipo>. Tipo desconocido → typeNum sin style.
  const full = rest.match(/^(.+)-([0-3])-(\d+)$/);
  if (full) {
    const typeNum = Number(full[3]);
    return { id: full[1], diff: Number(full[2]), explicit: true, typeNum, style: MAP_TYPES[typeNum] ?? null, complete: !!MAP_TYPES[typeNum] };
  }
  // Formato anterior (escenas de prueba de las PoC 4–5): sin tipo; el estilo sale del flag de la escena.
  const m = rest.match(/^(.+?)-([0-3])$/);
  if (m) return { id: m[1], diff: Number(m[2]), explicit: true, typeNum: null, style: null, complete: false };
  return { id: rest || "?", diff: diffIndex(game.settings.get(MOD, "encounterDefaultDifficulty")), explicit: false, typeNum: null, style: null, complete: false };
}

const encounterRegions = (scene) => [...(scene.regions ?? [])]
  .map((r) => { const p = parseEncounterRegion(r.name); return p ? { region: r, ...p } : null; })
  .filter(Boolean)
  .sort((a, b) => a.region.name.localeCompare(b.region.name, undefined, { numeric: true }));

function regionElevation(region) {
  const b = Number(region.elevation?.bottom);
  return Number.isFinite(b) ? b : 0;
}

function pointInRegion(region, p) {
  try {
    return !!region.testPoint?.({ x: p.x, y: p.y, elevation: regionElevation(region) });
  } catch (err) {
    return false;
  }
}

function tokenInRegion(t, region) {
  try {
    if (typeof t.testInsideRegion === "function") return !!t.testInsideRegion(region);
  } catch (err) { /* sigue con el respaldo */ }
  if (region.tokens?.has?.(t)) return true;
  return pointInRegion(region, tokenCenter(t, region.parent ?? t.parent));
}

// v0.4.7: nombre del actor base (en v14 el actor de un token sin vincular se llama como el token: "Cuásit B").
const baseActorName = (t) => game.actors.get(t.actorId)?.name ?? t.baseActor?.name ?? t.name.replace(/\s+[A-Z]{1,2}$/, "");

// Tipo de criatura para la variedad: el actor base (todas las fichas de "Esqueleto" cuentan como el mismo tipo).
const kindOf = (t) => t.actorId ?? t.baseActor?.id ?? t.actor?.name ?? t.name;

/** Máxima XP alcanzable sin pasarse (suma de subconjuntos en pasos de 5 XP). */
function bestFill(cands, budget) {
  const cap = Math.floor(budget / 5);
  const ok = new Uint8Array(cap + 1);
  ok[0] = 1;
  for (const c of cands) {
    const w = Math.max(1, Math.round(c.xp / 5));
    for (let s = cap; s >= w; s--) if (!ok[s] && ok[s - w]) ok[s] = 1;
  }
  let s = cap;
  while (s > 0 && !ok[s]) s--;
  return s * 5;
}

/**
 * Selección aleatoria dentro del presupuesto, con variedad respecto a otras regiones de la misma dificultad.
 * Intentos aleatorios voraces (sin pasarse) → válidas las combinaciones que llegan a `minFill` × óptimo.
 * v0.4.7: entre las válidas se elige AL AZAR (antes ganaba siempre la de más XP). Solo se filtra antes por variedad:
 * composición no usada en otra región de la misma dificultad → menos tipos repetidos con ellas. Cada composición distinta
 * cuenta una vez (no pesa más la que el muestreo voraz encuentra más a menudo).
 * usedKinds: Map tipo → veces usado en regiones de la misma dificultad. usedSigs: Set de composiciones ya usadas.
 */
function selectVaried(cands, budget, { usedKinds = new Map(), usedSigs = new Set(), minFill = 0.8, attempts = 400, mix = null, preferNonAttack = false } = {}) {
  const best = bestFill(cands, budget);
  if (!best) return { chosen: [], xp: 0, best: 0, sig: "", repeatedKinds: 0, sigRepeated: false, options: 0 };
  const floor = Math.max(1, Math.floor(best * minFill));
  // v1.1.12 (#13): con mezcla obligatoria también se guardan las combinaciones algo más vacías (hasta el 60 % del óptimo),
  // por si ninguna llena llega al mínimo de criaturas y tipos.
  const floorLow = mix ? Math.max(1, Math.floor(best * Math.min(minFill, 0.6))) : floor;
  const bySig = new Map();
  for (let k = 0; k < attempts; k++) {
    const order = cands.map((c) => ({ c, r: Math.random() + (usedKinds.has(c.kind) ? 1 : 0) * (k % 3 === 0 ? 0 : 1) }))
      .sort((a, b) => a.r - b.r).map((x) => x.c);
    const chosen = [];
    let xp = 0;
    for (const c of order) {
      if (xp + c.xp > budget) continue;
      if (k % 2 && Math.random() < 0.3) continue; // salto aleatorio para explorar otras combinaciones
      chosen.push(c);
      xp += c.xp;
    }
    if (xp < floorLow) continue;
    const counts = {};
    chosen.forEach((c) => { counts[c.kindName ?? c.kind] = (counts[c.kindName ?? c.kind] ?? 0) + 1; });
    const sig = Object.entries(counts).sort().map(([n, q]) => `${q}×${n}`).join(" + ");
    if (bySig.has(sig)) continue;
    const repeatedKinds = new Set(chosen.filter((c) => usedKinds.has(c.kind)).map((c) => c.kind)).size;
    bySig.set(sig, { chosen, xp, sig, repeatedKinds, sigRepeated: usedSigs.has(sig), full: xp >= floor });
  }
  let valid = [...bySig.values()];
  // v1.1.12 (#13 y #14): primero las que cumplen la mezcla (mínimo de criaturas y de tipos) y llenan el presupuesto; si no
  // hay, las que la cumplen algo más vacías; si tampoco, sin mezcla (se anota). Contra una CA alta, las que llevan alguna
  // criatura con salvaciones o conjuros.
  let mixRelaxed = null;
  if (mix) {
    const full = valid.filter((v) => v.full);
    const mixFull = full.filter((v) => V1112.mixOk(v.chosen, mix));
    const mixLow = valid.filter((v) => !v.full && V1112.mixOk(v.chosen, mix));
    if (mixFull.length) valid = mixFull;
    else if (mixLow.length) { valid = mixLow; mixRelaxed = "mezcla con menos llenado del presupuesto"; }
    else { valid = full.length ? full : valid; mixRelaxed = `ninguna combinación de la reserva llega a ${mix.minN} criaturas de ${mix.minKinds} tipos`; }
  } else valid = valid.filter((v) => v.full);
  let nonAttackPreferred = false;
  if (preferNonAttack && valid.some((v) => v.chosen.some((c) => c.nonAttack))) { valid = valid.filter((v) => v.chosen.some((c) => c.nonAttack)); nonAttackPreferred = true; }
  if (!valid.length) { // no debería pasar (el óptimo existe); respaldo: voraz de mayor a menor
    const chosen = []; let xp = 0;
    for (const c of [...cands].sort((a, b) => b.xp - a.xp)) if (xp + c.xp <= budget) { chosen.push(c); xp += c.xp; }
    return { chosen, xp, best, sig: chosen.map((c) => c.kindName).join(" + "), repeatedKinds: 0, sigRepeated: false, options: 0 };
  }
  const options = valid.length;
  if (valid.some((v) => !v.sigRepeated)) valid = valid.filter((v) => !v.sigRepeated);
  const minRep = Math.min(...valid.map((v) => v.repeatedKinds));
  valid = valid.filter((v) => v.repeatedKinds === minRep);
  const pick = valid[Math.floor(Math.random() * valid.length)];
  return { ...pick, best, options, mixRelaxed, nonAttackPreferred };
}

/**
 * Inicia los encuentros de la escena (al activarla): elige y muestra criaturas por región.
 * options: { level, size (pruebas), force (repetir aunque ya se iniciara), dryRun, reason }
 */
async function startEncounters(sceneOrName, options = {}) {
  requireExecutor();
  const scene = typeof sceneOrName === "string" ? game.scenes.getName(sceneOrName) : sceneOrName ?? canvas.scene;
  if (!scene) throw new Error("Escena no encontrada.");
  // v1.1.6 (#1): solo se puebla una instancia de mazmorra (antes cualquier escena, que además quedaba vigilada).
  if (!inInstance(scene)) throw new Error(`"${scene.name}" no es una instancia de mazmorra: el módulo solo puebla las escenas de sus partidas.`);
  const regions = encounterRegions(scene);
  if (!regions.length) return { skipped: "sin regiones de encuentro" };
  const prev = scene.getFlag(MOD, "encounters");
  if (prev?.startedAt && !options.force && !options.dryRun) return { skipped: "ya iniciada", startedAt: prev.startedAt };
  const forced = { ...(options.level ? { level: options.level } : {}), ...(options.size ? { size: options.size } : {}) };
  const party = partyOf(scene, forced);
  if (!party.pcs.length && !party.overridden) {
    if (!options.dryRun) {
      await scene.setFlag(MOD, "encounters", { pending: true, at: new Date().toISOString() });
      await addEvent({ type: "encounter-pending", scene: scene.name, reason: options.reason ?? null, note: "sin PJ en la escena: se esperará al primero" });
    }
    return { pending: true };
  }
  const K = C();
  // v1.1.14 (#5): las incompletas (puestas a mano en la plantilla, o de una reserva de otra versión) no se eligen.
  const allHostiles = scene.tokens.filter((t) => !isPC(t) && t.disposition === K.HOSTILE && isAlive(t));
  const incomplete = new Map(allHostiles.map((t) => [t.id, lacksOf(t.actor)]).filter(([, l]) => l));
  if (!options.dryRun) for (const t of allHostiles.filter((x) => incomplete.has(x.id))) await addEvent({ type: "creature-blocked", scene: scene.name, npc: t.name, region: t.getFlag(MOD, "encounter") ?? null, where: "inicio", motivos: incomplete.get(t.id) });
  const hostiles = allHostiles;
  const assigned = new Set();
  const keep = new Map();
  const byDiff = new Map(); // diff → { kinds: Map, sigs: Set }
  const report = [];
  const bossIds = new Set(); // v1.1.0
  const minFill = Number(game.settings.get(MOD, "encounterMinFill")) || 0.8;
  // Orden aleatorio de regiones: así la que "elige primero" cambia cada vez.
  // v1.1.1 (punto 25.5): options.regions = solo esas regiones (recalcular las que nadie ha tocado).
  const order = [...regions].filter((r) => !options.regions?.length || options.regions.includes(r.region.name)).sort(() => Math.random() - 0.5);
  // v1.1.1 (punto 25): tope de CR por criatura (solo en Aprendiz) y número máximo de criaturas (ajuste opcional).
  const crCap = Number.isFinite(options.crCap) ? options.crCap : null;
  const maxCreatures = Number(S1("maxCreaturesPerEncounter", 0)) || 0;
  // v0.6.0: la dificultad de la sala sustituye a la de todas las regiones (options.difficulty 0–3).
  const forcedDiff = Number.isInteger(options.difficulty) && options.difficulty >= 0 && options.difficulty <= 3 ? options.difficulty : null;
  // v0.6.0.2: la dificultad de la sala desplaza la de cada región (options.difficultyOffset), entre 0 y 3.
  const diffOffset = Number.isInteger(options.difficultyOffset) ? options.difficultyOffset : 0;
  // v1.1.0 (punto 27, pendiente de decidir): tope de dificultad en SOLO (por defecto, sin tope: como en la 1.0.2).
  const soloCap = party.size === 1 ? Number(S1("soloMaxDifficulty", 3)) : 3;
  // v1.1.12 (#13): mínimo de criaturas y de tipos por región (Ajustes de dificultad).
  const mix = V1112.mixRequirement({ partySize: party.size, minCreatures: Number(S1("mixMinCreatures", 2)), minKinds: Number(S1("mixMinKinds", 2)), minCreaturesBig: Number(S1("mixMinCreaturesBig", 3)) });
  // v1.1.12 (#14): ajuste por la CA del grupo (interruptor, desactivado por defecto).
  const acAdj = S1("acAdjust", false) ? V1112.acBudgetFactor({ acs: scene.tokens.filter(isPC).map((t) => Number(t.actor?.system?.attributes?.ac?.value)), level: party.level,
    pctPerPoint: Number(S1("acAdjustPct", 5)), maxPct: Number(S1("acAdjustMax", 40)) }) : null;
  for (const reg of order) {
    let r = forcedDiff !== null ? { ...reg, diff: forcedDiff, explicit: true, forced: true }
      : diffOffset ? { ...reg, diff: clampDiff(reg.diff + diffOffset), shifted: reg.diff } : reg;
    if (Number.isInteger(soloCap) && soloCap < 3 && r.diff > soloCap) r = { ...r, diff: soloCap, capped: r.diff };
    const budget0 = encounterBudget(party.level, party.size, r.diff);
    const budget = acAdj && acAdj.factor > 1 ? { ...budget0, total: Math.round(budget0.total * acAdj.factor), acFactor: acAdj.factor } : budget0;
    const inside = hostiles.filter((t) => !assigned.has(t.id) && tokenInRegion(t, r.region));
    inside.forEach((t) => assigned.add(t.id));
    const cands = inside.filter((t) => !incomplete.has(t.id)).map((t) => ({ id: t.id, name: t.name, xp: creatureXp(t), cr: t.actor?.system?.details?.cr ?? null, kind: kindOf(t), kindName: baseActorName(t),
      legendary: Number(t.actor?.system?.resources?.legact?.max) > 0, fixed: !!t.getFlag(MOD, "bossFixed"),
      nonAttack: acAdj?.preferNonAttack ? !!abilities?.hasNonAttack(t.actor) : false })) // v1.1.12 (#14)
      .filter((c) => crCap === null || c.fixed || (Number(c.cr) || 0) <= crCap);
    const used = byDiff.get(r.diff) ?? { kinds: new Map(), sigs: new Set() };
    // v1.1.0 (punto 15): en una región de jefe, primero el jefe (el fijo de la región o el mejor que cabe) y después las
    // escoltas con el presupuesto que sobre.
    let bossPick = null;
    if (r.boss && cands.length) bossPick = cands.find((c) => c.fixed) ?? pickBoss(cands, budget.total);
    const sel = bossPick
      ? (() => {
        const rest = selectVaried(cands.filter((c) => c.id !== bossPick.id && !c.fixed), Math.max(0, budget.total - bossPick.xp), { usedKinds: used.kinds, usedSigs: used.sigs, minFill,
          mix: { minN: Math.max(1, mix.minN - 1), minKinds: Math.max(1, mix.minKinds - 1) }, preferNonAttack: !!acAdj?.preferNonAttack });
        return { ...rest, chosen: [bossPick, ...rest.chosen], xp: rest.xp + bossPick.xp, sig: [`jefe: ${bossPick.kindName}`, rest.sig].filter(Boolean).join(" + "), best: Math.max(rest.best ?? 0, bossPick.xp) };
      })()
      : selectVaried(cands, budget.total, { usedKinds: used.kinds, usedSigs: used.sigs, minFill, mix, preferNonAttack: !!acAdj?.preferNonAttack });
    if (bossPick) bossIds.add(bossPick.id);
    if (maxCreatures > 0 && sel.chosen.length > maxCreatures) {
      const keepIds = new Set([...sel.chosen].sort((a, b) => (b.id === bossPick?.id) - (a.id === bossPick?.id) || b.xp - a.xp).slice(0, maxCreatures).map((c) => c.id));
      sel.chosen = sel.chosen.filter((c) => keepIds.has(c.id));
      sel.xp = sel.chosen.reduce((s0, c) => s0 + c.xp, 0);
      sel.capped = maxCreatures;
    }
    sel.chosen.forEach((c) => { keep.set(c.id, r.region.name); used.kinds.set(c.kind, (used.kinds.get(c.kind) ?? 0) + 1); });
    if (sel.sig) used.sigs.add(sel.sig);
    byDiff.set(r.diff, used);
    report.push({
      ...(bossPick ? { jefe: `${bossPick.name} (${bossPick.xp} XP${bossPick.legendary ? ", legendario" : ""}${bossPick.fixed ? ", fijo" : ""})` } : {}),
      region: r.region.name, diff: r.diff, dificultad: `${r.diff} ${diffLabel(r.diff)}${r.forced ? " (sala)" : r.shifted !== undefined ? ` (mapa ${r.shifted}, sala ${diffOffset > 0 ? "+" : ""}${diffOffset})` : r.explicit ? "" : " (por defecto)"}${r.capped !== undefined ? ` (SOLO: tope, era ${r.capped})` : ""}`, reserva: cands.length,
      presupuesto: budget.total, xp: sel.xp, optimo: sel.best, uso: budget.total ? `${Math.round((sel.xp / budget.total) * 100)} %` : "—",
      composicion: sel.sig || "—", opciones: sel.options ?? 0, crConjunto: crLabel(xpToCr(sel.xp)),
      ...(sel.mixRelaxed ? { mezcla: sel.mixRelaxed } : {}), ...(budget.acFactor ? { ajusteCA: `×${budget.acFactor} (CA ${acAdj.partyAc} contra ${acAdj.refAc})${sel.nonAttackPreferred ? ", con salvaciones o conjuros" : ""}` } : {}),
      aviso: !sel.chosen.length ? V1116.emptyRegionWhy({ inside: inside.length, incomplete: inside.filter((t) => incomplete.has(t.id)).length, crCap, cands: cands.length })
        : sel.sigRepeated ? "composición repetida (reserva demasiado parecida)" : sel.repeatedKinds ? `${sel.repeatedKinds} tipo(s) repetido(s) con otra región de la misma dificultad` : null
    });
  }
  report.sort((a, b) => a.region.localeCompare(b.region, undefined, { numeric: true }));
  const outside = hostiles.filter((t) => !assigned.has(t.id)).map((t) => t.name);
  const summary = { scene: scene.name, party, regions: report, fueraDeRegion: outside, reason: options.reason ?? null };
  console.log(`${MOD} | encuentros de "${scene.name}": ${party.size} PJ nivel ${party.level}${party.overridden ? " (forzado)" : ""}`);
  console.table(report);
  if (outside.length) console.log(`${MOD} | hostiles fuera de regiones (ocultos e ignorados):`, outside);
  if (party.tooMany) console.warn(`${MOD} | más de ${MAX_PARTY} PJ en la escena: se calcula con ${MAX_PARTY}.`);
  if (options.dryRun) return summary;

  // v1.1.1 (punto 25.5): con options.regions solo se tocan las criaturas de esas regiones.
  const inScope = (t) => !options.regions?.length || order.some((r) => tokenInRegion(t, r.region) || t.getFlag(MOD, "encounter") === r.region.name);
  const updates = hostiles.filter(inScope).map((t) => keep.has(t.id)
    ? { _id: t.id, hidden: false, [`flags.${MOD}.ignore`]: false, [`flags.${MOD}.encounter`]: keep.get(t.id), [`flags.${MOD}.selected`]: true, [`flags.${MOD}.rotation`]: null, [`flags.${MOD}.turnsTaken`]: 0, [`flags.${MOD}.boss`]: bossIds.has(t.id) }
    : { _id: t.id, hidden: true, [`flags.${MOD}.ignore`]: true, [`flags.${MOD}.selected`]: false, [`flags.${MOD}.rotation`]: null });
  state.setupInProgress = true;
  try {
    await scene.updateEmbeddedDocuments("Token", updates, { [MOD]: { setup: true }, animate: false });
    const prevRegions = options.regions?.length ? (prev?.regions ?? []).filter((x) => !options.regions.includes(x.region)) : [];
    await scene.setFlag(MOD, "encounters", {
      startedAt: new Date().toISOString(), pending: false, party: { level: party.level, size: party.size },
      regions: [...prevRegions, ...report.map(({ region, diff, xp, composicion }) => ({ region, diff, xp, composicion }))]
    });
  } finally {
    state.setupInProgress = false;
  }
  await addEvent({ type: "encounter-start", ...summary, ...(acAdj ? { ac: acAdj } : {}), mix });
  // v1.1.12 (#13): regiones que no pudieron cumplir la mezcla.
  for (const r of report.filter((x) => x.mezcla)) await addEvent({ type: "encounter-mix-relaxed", scene: scene.name, region: r.region, why: r.mezcla, composicion: r.composicion, reserva: r.reserva });
  schedule(scene, { kind: "encounter-start" });
  // Plan del LLM: una petición por región, sin bloquear (si llega tarde, la IA usa el motor básico hasta entonces).
  if (llmActive()) {
    for (const r of order) {
      const toks = scene.tokens.filter((t) => keep.get(t.id) === r.region.name);
      if (toks.length) planRegion(scene, r.region.name, toks).catch((err) => addEvent({ type: "error", where: "planRegion", region: r.region.name, msg: err.message }));
    }
  }
  return summary;
}

/** v1.1.12 (#11): auditoría de las habilidades de todas las criaturas del compendio (o solo las de la lista SRD con `srd`). */
async function auditCreatures({ srd = true } = {}) {
  if (!abilities) throw new Error("motor de habilidades sin iniciar");
  const { pack, entries } = await loadCatalog();
  const list = srd ? entries.map((e) => ({ id: e.id, name: e.name, uuid: e.uuid, cr: e.cr, original: e.original })) : null;
  return abilities.auditPack(pack, { entries: list });
}

/**
 * v1.1.1 (punto 25.6): matriz de cobertura de una plantilla. Por región: niveles 1–20 × 6 selectores × {1 PJ, 4 PJ} con
 * el catálogo de su tipo de mapa (cada criatura puede repetirse). Marca las celdas que no llegan al llenado mínimo o que
 * quedan vacías. Uso: game.modules.get("mazmorras-diarias").api.coverage("Nombre de la escena").
 */
async function coverageMatrix(sceneOrName) {
  const scene = typeof sceneOrName === "string" ? game.scenes.getName(sceneOrName) : sceneOrName ?? canvas?.scene;
  if (!scene) throw new Error("Escena no encontrada.");
  const minFill = Number(game.settings.get(MOD, "encounterMinFill")) || 0.8;
  const sceneStyle = scene.getFlag(MOD, "style") ?? null;
  const out = [];
  for (const r of encounterRegions(scene)) {
    const style = r.style ?? sceneStyle;
    if (!style) { out.push({ region: r.region.name, aviso: "sin tipo de mapa" }); continue; }
    const cat = (await playableHere((await styleCatalog(style)).filter((c) => c.xp > 0))).playable; // v1.1.14: solo completas
    const fill = (budget, cap) => {
      const items = cat.filter((c) => cap === null || c.cr <= cap).map((c) => Math.max(1, Math.round(c.xp / 25)));
      const B = Math.floor(budget / 25);
      if (!items.length || B <= 0) return 0;
      const ok = new Uint8Array(B + 1); ok[0] = 1;
      for (let x = 1; x <= B; x++) for (const w of items) if (w <= x && ok[x - w]) { ok[x] = 1; break; }
      let x = B; while (x > 0 && !ok[x]) x--;
      return x * 25;
    };
    const bad = [];
    for (let lv = 1; lv <= 20; lv++) for (const sel of V111.SELECTOR) for (const size of [1, 4]) {
      const code = r.diff + sel.offset;
      const b = encounterBudget(lv, size, clampDiff(code));
      const cap = sel.offset <= -2 ? V111.apprenticeCrCap(lv, size) : null;
      const f = fill(b.total, cap);
      if (!f || f < b.total * minFill) bad.push(`nv${lv} ${sel.label} ${size}PJ: ${f ? `${Math.round((f / b.total) * 100)} %` : "vacía"}`);
    }
    out.push({ region: r.region.name, tipo: style, celdas: 240, malas: bad.length, ejemplos: bad.slice(0, 8).join(" · ") });
  }
  console.table(out);
  await addEvent({ type: "coverage-matrix", scene: scene.name, regions: out });
  return out;
}

/** Vuelve a ocultar todas las criaturas de las regiones y borra el inicio (la próxima activación vuelve a sortear). */
async function resetEncounters(sceneOrName) {
  requireExecutor();
  const scene = typeof sceneOrName === "string" ? game.scenes.getName(sceneOrName) : sceneOrName ?? canvas.scene;
  const regions = encounterRegions(scene);
  const K = C();
  const updates = scene.tokens.filter((t) => !isPC(t) && t.disposition === K.HOSTILE && regions.some((r) => tokenInRegion(t, r.region)))
    .map((t) => ({ _id: t.id, hidden: true, [`flags.${MOD}.ignore`]: true, [`flags.${MOD}.selected`]: false, [`flags.${MOD}.rotation`]: null, [`flags.${MOD}.turnsTaken`]: 0 }));
  state.setupInProgress = true;
  try {
    await scene.updateEmbeddedDocuments("Token", updates, { [MOD]: { setup: true }, animate: false });
    await scene.unsetFlag(MOD, "encounters");
  } finally {
    state.setupInProgress = false;
  }
  await addEvent({ type: "encounter-reset", scene: scene.name, hidden: updates.length });
  return `${updates.length} criaturas ocultas; la próxima activación vuelve a sortear.`;
}

/** Tabla nivel 1–20 → XP por PJ y CR equivalente para 1–5 PJ, por dificultad 0–3. */
function crTable(diffs = [2, 3]) {
  const rows = [];
  for (let lv = 1; lv <= 20; lv++) {
    const row = { nivel: lv };
    for (const d of diffs) {
      const b1 = encounterBudget(lv, 1, d);
      row[`XP/PJ d${d}`] = b1.perPc;
      for (let n = 1; n <= MAX_PARTY; n++) row[`d${d} ${n}PJ`] = crLabel(xpToCr(b1.perPc * n));
    }
    rows.push(row);
  }
  console.table(rows);
  return rows;
}

/* ----------------------- Catálogo de criaturas por estilo de mapa ----------------------- */
// Lista del usuario (SRD 5.2.1) por CR. Todas existen en el compendio de dnd5e 5.3.3 "Actors" (dnd5e.actors24).
const SRD_CREATURES = {
  "0": "Awakened Shrub, Baboon, Badger, Bat, Cat, Commoner, Crab, Deer, Eagle, Frog, Giant Fire Beetle, Goat, Hawk, Homunculus, Hyena, Jackal, Lemure, Lizard, Octopus, Owl, Piranha, Rat, Raven, Scorpion, Seahorse, Shrieker Fungus, Spider, Vulture, Weasel",
  "0.125": "Bandit, Blood Hawk, Camel, Cultist, Flying Snake, Giant Crab, Giant Rat, Giant Weasel, Goblin Minion, Guard, Kobold Warrior, Mastiff, Merfolk Skirmisher, Mule, Noble, Pony, Stirge, Venomous Snake, Warrior Infantry",
  "0.25": "Animated Flying Sword, Axe Beak, Blink Dog, Boar, Constrictor Snake, Draft Horse, Dretch, Elk, Giant Badger, Giant Bat, Giant Centipede, Giant Frog, Giant Lizard, Giant Owl, Giant Venomous Snake, Giant Wolf Spider, Goblin Warrior, Grimlock, Panther, Priest Acolyte, Pseudodragon, Pteranodon, Riding Horse, Skeleton, Sprite, Steam Mephit, Swarm of Bats, Swarm of Rats, Swarm of Ravens, Violet Fungus, Wolf, Zombie",
  "0.5": "Ape, Black Bear, Cockatrice, Crocodile, Darkmantle, Dust Mephit, Giant Goat, Giant Seahorse, Giant Wasp, Gnoll Warrior, Gray Ooze, Hobgoblin Warrior, Ice Mephit, Magma Mephit, Magmin, Reef Shark, Rust Monster, Sahuagin Warrior, Satyr, Scout, Shadow, Swarm of Insects, Tough, Troll Limb, Warhorse, Warhorse Skeleton, Worg",
  "1": "Animated Armor, Brass Dragon Wyrmling, Brown Bear, Bugbear Warrior, Copper Dragon Wyrmling, Death Dog, Dire Wolf, Dryad, Ghoul, Giant Eagle, Giant Hyena, Giant Octopus, Giant Spider, Giant Toad, Giant Vulture, Goblin Boss, Harpy, Hippogriff, Imp, Lion, Pirate, Quasit, Specter, Sphinx of Wonder, Spy, Swarm of Piranhas, Tiger",
  "2": "Allosaurus, Animated Rug of Smothering, Ankheg, Awakened Tree, Azer Sentinel, Bandit Captain, Berserker, Black Dragon Wyrmling, Bronze Dragon Wyrmling, Centaur Trooper, Cultist Fanatic, Druid, Ettercap, Gargoyle, Gelatinous Cube, Ghast, Giant Boar, Giant Constrictor Snake, Giant Elk, Gibbering Mouther, White Dragon Wyrmling, Will-o'-Wisp",
  "3": "Ankylosaurus, Basilisk, Bearded Devil, Blue Dragon Wyrmling, Bugbear Stalker, Doppelganger, Giant Scorpion, Gold Dragon Wyrmling, Green Hag, Hell Hound, Hobgoblin Captain, Killer Whale, Knight, Manticore, Minotaur of Baphomet, Mummy, Nightmare, Owlbear, Phase Spider, Swarm of Crawling Claws, Vampire Familiar, Warrior Veteran, Werewolf, Wight, Winter Wolf",
  "4": "Archelon, Black Pudding, Chuul, Couatl, Elephant, Ettin, Ghost, Guard Captain, Hippopotamus, Incubus, Lamia, Red Dragon Wyrmling, Succubus, Tough Boss, Wereboar, Weretiger",
  "5": "Air Elemental, Barbed Devil, Bulette, Earth Elemental, Fire Elemental, Flesh Golem, Giant Crocodile, Giant Shark, Gladiator, Gorgon, Half-Dragon, Hill Giant, Night Hag, Otyugh, Roper, Salamander, Shambling Mound, Triceratops, Troll, Unicorn, Vampire Spawn, Water Elemental, Werebear, Wraith, Xorn",
  "6": "Chimera, Drider, Invisible Stalker, Mage, Mammoth, Medusa, Pirate Captain, Vrock, Wyvern, Young Brass Dragon, Young White Dragon",
  "7": "Giant Ape, Oni, Shield Guardian, Stone Giant, Young Black Dragon, Young Copper Dragon",
  "8": "Assassin, Chain Devil, Cloaker, Frost Giant, Hezrou, Hydra, Spirit Naga, Tyrannosaurus Rex, Young Bronze Dragon, Young Green Dragon",
  "9": "Bone Devil, Clay Golem, Cloud Giant, Fire Giant, Glabrezu, Treant, Young Blue Dragon, Young Silver Dragon",
  "10": "Aboleth, Deva, Guardian Naga, Stone Golem, Young Gold Dragon, Young Red Dragon",
  "11": "Behir, Djinni, Efreeti, Horned Devil, Remorhaz, Roc, Sphinx of Lore",
  "12": "Archmage, Erinyes",
  "13": "Adult Brass Dragon, Adult White Dragon, Nalfeshnee, Rakshasa, Storm Giant, Vampire",
  "14": "Adult Black Dragon, Adult Copper Dragon, Ice Devil",
  "15": "Adult Bronze Dragon, Adult Green Dragon, Mummy Lord, Purple Worm",
  "16": "Adult Blue Dragon, Adult Silver Dragon, Iron Golem, Marilith, Planetar",
  "17": "Adult Gold Dragon, Adult Red Dragon, Dragon Turtle, Sphinx of Valor",
  "19": "Balor",
  "20": "Ancient Brass Dragon, Ancient White Dragon, Pit Fiend",
  "21": "Ancient Black Dragon, Ancient Copper Dragon, Lich, Solar",
  "22": "Ancient Bronze Dragon, Ancient Green Dragon",
  "23": "Ancient Blue Dragon, Ancient Silver Dragon, Kraken",
  "24": "Ancient Gold Dragon, Ancient Red Dragon"
};
const SRD_ALLOWED = new Set(Object.values(SRD_CREATURES).flatMap((s) => s.split(",").map((n) => n.trim().toLowerCase()))
  .filter((k) => !V1114.DISCARDED.has(k))); // v1.1.15: descartadas por el usuario

// Nunca como hostiles de relleno: animales domésticos o inofensivos, PNJ civiles y criaturas buenas.
const NEVER_HOSTILE = new Set(["commoner", "noble", "mule", "pony", "camel", "draft horse", "riding horse", "deer", "goat", "cat",
  "owl", "hawk", "eagle", "raven", "lizard", "frog", "crab", "badger", "weasel", "baboon", "homunculus", "seahorse",
  "couatl", "unicorn", "sphinx of wonder", "sphinx of lore", "sphinx of valor", "deva", "planetar", "solar", "giant owl",
  "giant eagle", "pegasus", "shrieker fungus", "violet fungus"]);

const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];
const SIZE_CELLS = { tiny: 1, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };

// Estilos: hábitats (2024) compatibles y tipos de criatura. "any" encaja en todos.
const MAP_STYLES = {
  mazmorra: { label: "Mazmorra", hab: ["underdark", "urban", "planar", "any"], types: ["undead", "construct", "ooze", "humanoid", "aberration", "monstrosity", "fiend", "beast", "elemental"], beastMax: "med" },
  cueva: { label: "Cueva", hab: ["underdark", "mountain", "hill", "any"], types: ["beast", "monstrosity", "ooze", "aberration", "humanoid", "giant", "dragon", "plant", "elemental", "undead"] },
  edificio: { label: "Edificio", hab: ["urban", "any"], types: ["humanoid", "undead", "construct", "beast", "fiend", "monstrosity", "aberration", "fey"], beastMax: "med" },
  ciudad: { label: "Ciudad", hab: ["urban", "any"], types: ["humanoid", "beast", "construct", "undead", "monstrosity", "fiend", "celestial", "fey"], beastMax: "lg" },
  campo: { label: "Campo abierto", hab: ["grassland", "forest", "hill", "desert", "mountain", "swamp", "arctic", "coastal", "any"], types: null }
};
const STYLE_ALIASES = { "campo abierto": "campo", "campo-abierto": "campo", dungeon: "mazmorra", cave: "cueva", building: "edificio", city: "ciudad", open: "campo" };
const styleKey = (s) => { const k = String(s ?? "").trim().toLowerCase(); return MAP_STYLES[k] ? k : STYLE_ALIASES[k] ?? null; };
// v0.6.0.2: tipo de mapa en el nombre de la región (Encuentro-<ID>-<dificultad>-<tipo>).
const MAP_TYPES = { 1: "mazmorra", 2: "cueva", 3: "edificio", 4: "ciudad", 5: "campo" };
// v1.1.1 (punto 25): el desplazamiento de la sala ya no se recorta a 0–3, solo a E0–E7 (códigos −1…6).
const clampDiff = (d) => Math.min(6, Math.max(-1, d));

let catalogCache = null;

/** Índice del compendio con los datos necesarios, filtrado a la lista SRD del usuario. */
async function loadCatalog() {
  if (catalogCache) return catalogCache;
  const packId = game.settings.get(MOD, "creaturePack") || "dnd5e.actors24";
  const pack = game.packs.get(packId);
  if (!pack) throw new Error(`No encuentro el compendio "${packId}".`);
  const idx = await pack.getIndex({ fields: ["type", "system.details.cr", "system.details.type.value", "system.details.habitat", "system.traits.size", "system.attributes.movement"] });
  const seen = new Set();
  const out = [];
  let translated = 0;
  for (const e of idx) {
    // v0.4.6: con Babele (compendio traducido) el nombre del índice está traducido; la lista SRD y las exclusiones van por
    // el nombre original en inglés (`originalName`, también en flags.babele). `name` queda traducido para mostrarlo.
    const name = String(e.name ?? "");
    const original = String(e.originalName ?? e.flags?.babele?.originalName ?? name);
    const key = original.toLowerCase();
    if (e.type !== "npc" || !SRD_ALLOWED.has(key) || seen.has(key)) continue;
    // v1.1.14: las versiones «invocadas por un conjuro» (Araña, Avispa y Ciempiés gigantes) se llaman igual y no tienen VD.
    if (e.system?.details && e.system.details.cr === null) continue;
    seen.add(key);
    if (original !== name) translated += 1;
    const d = e.system?.details ?? {};
    const mv = e.system?.attributes?.movement ?? {};
    const hab = (d.habitat?.value ?? []).map((h) => h.type).filter(Boolean);
    out.push({ name, original, key, uuid: e.uuid ?? pack.getUuid(e._id), id: e._id, cr: Number(d.cr) || 0, xp: crToXp(d.cr), type: d.type?.value ?? null,
      size: e.system?.traits?.size ?? "med", hab, walk: Number(mv.walk) || 0, fly: Number(mv.fly) || 0 });
  }
  const missing = [...SRD_ALLOWED].filter((k) => !seen.has(k));
  if (missing.length) console.warn(`${MOD} | ${missing.length} criaturas de la lista no están en ${packId}:`, missing);
  console.log(`${MOD} | catálogo: ${out.length} criaturas de la lista en ${packId} (${translated} con nombre traducido).`);
  catalogCache = { pack, entries: out, missing, translated };
  return catalogCache;
}

function fitsStyle(c, st) {
  if (NEVER_HOSTILE.has(c.key)) return false;
  if (c.walk <= 5 && c.fly === 0) return false; // acuáticas o inmóviles
  if (c.hab.length && c.hab.every((h) => h === "underwater")) return false;
  if (!c.hab.some((h) => st.hab.includes(h))) return false;
  if (st.types && !st.types.includes(c.type)) return false;
  if (c.type === "beast" && st.beastMax && SIZES.indexOf(c.size) > SIZES.indexOf(st.beastMax)) return false;
  return true;
}

/** Criaturas posibles para un estilo (opcional: incluir / excluir nombres). */
async function styleCatalog(style, { include = [], exclude = [] } = {}) {
  const k = styleKey(style);
  if (!k) throw new Error(`Estilo desconocido "${style}". Opciones: ${Object.keys(MAP_STYLES).join(", ")}`);
  const { entries } = await loadCatalog();
  const inc = new Set(include.map((n) => n.toLowerCase())), exc = new Set(exclude.map((n) => n.toLowerCase()));
  const has = (set, c) => set.has(c.key) || set.has(c.name.toLowerCase()); // inglés o traducido
  return entries.filter((c) => !has(exc, c) && (has(inc, c) || fitsStyle(c, MAP_STYLES[k])));
}

async function listStyles() {
  const rows = [];
  for (const k of Object.keys(MAP_STYLES)) {
    const list = await styleCatalog(k);
    const byCr = {};
    for (const c of list) (byCr[crLabel(c.cr)] ??= []).push(c.name);
    rows.push({ estilo: k, total: list.length, ...Object.fromEntries(Object.entries(byCr).map(([cr, n]) => [`CR ${cr}`, n.length])) });
  }
  console.table(rows);
  return rows;
}

// Casillas libres dentro de la región para una criatura de `n`×`n` casillas.
function freeCellsInRegion(scene, region, n, occupied) {
  const g = gridOf(scene);
  const d = scene.dimensions;
  const rect = d?.sceneRect ?? { x: 0, y: 0, width: scene.width, height: scene.height };
  // Caja de las formas (rectángulos, elipses, círculos, anillos, polígonos); si no se puede, toda la escena.
  let box = null, unknownShape = false;
  for (const s of region.shapes ?? []) {
    let b = null;
    if (Number.isFinite(s.width) && Number.isFinite(s.x)) b = { x0: s.x, y0: s.y, x1: s.x + s.width, y1: s.y + s.height };
    else if (s.type === "ellipse") b = { x0: s.x - s.radiusX, y0: s.y - s.radiusY, x1: s.x + s.radiusX, y1: s.y + s.radiusY };
    else if (Array.isArray(s.points) && s.points.length >= 2) {
      const xs = s.points.filter((_, i) => i % 2 === 0), ys = s.points.filter((_, i) => i % 2 === 1);
      b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    }
    // v1.1.2 (punto 24): círculos y anillos de Foundry 14 (radius / outerRadius). Antes se ignoraban y solo se poblaban
    // los rectángulos de una región con varias formas.
    else if (Number.isFinite(s.radius) || Number.isFinite(s.outerRadius)) { const rr = Number(s.outerRadius ?? s.radius); b = { x0: s.x - rr, y0: s.y - rr, x1: s.x + rr, y1: s.y + rr }; }
    if (s.hole) continue;
    if (!b) { unknownShape = true; continue; }
    box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
  }
  // Una forma desconocida: toda la escena (la prueba de punto de la región decide; respeta los huecos).
  if (unknownShape) box = null;
  box ??= { x0: rect.x, y0: rect.y, x1: rect.x + rect.width, y1: rect.y + rect.height };
  const out = [];
  for (let c = Math.floor(box.x0 / g.size); c <= Math.ceil(box.x1 / g.size) - n; c++) {
    for (let r = Math.floor(box.y0 / g.size); r <= Math.ceil(box.y1 / g.size) - n; r++) {
      let ok = true;
      for (let dc = 0; dc < n && ok; dc++) {
        for (let dr = 0; dr < n && ok; dr++) {
          if (occupied.has(ckey(c + dc, r + dr))) ok = false;
          else if (!pointInRegion(region, { x: (c + dc) * g.size + g.size / 2, y: (r + dr) * g.size + g.size / 2 })) ok = false;
        }
      }
      // Sin muro de movimiento dentro de una criatura grande
      if (ok && n > 1) {
        const a = { x: c * g.size + 2, y: r * g.size + 2 }, b = { x: (c + n) * g.size - 2, y: (r + n) * g.size - 2 };
        if (wallsBlock(scene, "move", a, b).blocked || wallsBlock(scene, "move", { x: a.x, y: b.y }, { x: b.x, y: a.y }).blocked) ok = false;
      }
      if (ok) out.push({ c, r });
    }
  }
  return out.sort(() => Math.random() - 0.5);
}

/**
 * v1.1.2 (punto 24): zonas de una región: casillas cuyo centro está en la región (unión de formas menos huecos, prueba de
 * punto de Foundry), agrupadas sin cruzar muros de movimiento. { zones: [[{c,r}]], zoneOf: Map(ckey → índice), cells }
 */
function regionZoneInfo(scene, region) {
  const g = gridOf(scene);
  const cells = freeCellsInRegion(scene, region, 1, new Set());
  const zones = V112.regionZones(cells, (a, b) => wallsBlock(scene, "move", cellCenter(a, g), cellCenter(b, g)).blocked);
  const zoneOf = new Map();
  zones.forEach((z, i) => { for (const c of z) zoneOf.set(ckey(c.c, c.r), i); });
  return { zones, zoneOf, cells: cells.length };
}

function occupiedCells(scene, exceptIds = new Set()) {
  const g = gridOf(scene);
  const occ = new Set();
  for (const t of scene.tokens) {
    if (exceptIds.has(t.id)) continue;
    const p = posOf(t);
    const c0 = Math.round(p.x / g.size), r0 = Math.round(p.y / g.size);
    for (let dc = 0; dc < Math.max(1, Math.round(t.width)); dc++) for (let dr = 0; dr < Math.max(1, Math.round(t.height)); dr++) occ.add(ckey(c0 + dc, r0 + dr));
  }
  return occ;
}

const artChecked = new Set(); // v0.7.0: actores cuya imagen ya se revisó en esta sesión
const CREATURE_FOLDER = "Mazmorra – Criaturas";
/** v1.1.20 (#8): la copia del módulo. Antes valía cualquier actor hecho a partir de la misma ficha, también un PNJ de la campaña. */
const worldCopyOf = (entry) => game.actors.find((a) => V1120.isModuleCopy({ source: a.getFlag?.(MOD, "source") ?? null, compendiumSource: a._stats?.compendiumSource ?? a.getFlag?.("core", "sourceId") ?? null, name: a.name,
  inFolder: !!a.folder && [a.folder.name, ...listOf(a.folder.ancestors).map((f) => f.name)].includes(CREATURE_FOLDER) }, { uuid: entry.uuid, names: [entry.name, entry.original] })) ?? null;
/** v1.1.17 (#23): qué le falta a la copia del mundo, que es la que juega (puede ser más antigua que la del compendio), o null. */
const worldLacks = (entry) => { const a = worldCopyOf(entry); return a ? lacksOf(a) : null; };
/** Criaturas completas del catálogo, también en su copia del mundo. */
async function playableHere(entries) {
  const f = await abilities.filterPlayable(catalogCache.pack, entries), playable = [];
  for (const e of f.playable) {
    const lack = worldLacks(e);
    if (lack) f.excluded.push({ name: e.name, original: e.original ?? null, cr: e.cr, motivos: [`la copia del mundo está incompleta (bórrala para importarla otra vez): ${lack.join(" | ")}`] });
    else playable.push(e);
  }
  return { ...f, playable };
}
async function worldActorFor(entry) {
  const found = worldCopyOf(entry);
  // v0.7.0: criaturas sin imagen (p. ej. Piratas): si falta el retrato o el token, se copia el otro; si faltan los dos,
  // queda en el registro (macro "PoC7 · Criaturas sin imagen").
  if (found) {
    if (!artChecked.has(found.id)) { artChecked.add(found.id); await combatApi?.ensureArt(found).catch(() => {}); }
    return found;
  }
  let folder = game.folders.find((f) => f.type === "Actor" && f.name === CREATURE_FOLDER);
  if (!folder) folder = await Folder.implementation.create({ name: "Mazmorra – Criaturas", type: "Actor" });
  const actor = await game.actors.importFromCompendium(catalogCache.pack, entry.id, { folder: folder.id, flags: { [MOD]: { source: entry.uuid } } });
  if (actor) { artChecked.add(actor.id); await combatApi?.ensureArt(actor).catch(() => {}); }
  return actor;
}

/** v1.1.0: actor del jefe fijo (del mundo, o importado del compendio a la carpeta de criaturas). */
async function bossActorFor(uuid) {
  const doc = await fromUuid(uuid);
  if (!doc) throw new Error(`no encuentro el jefe ${uuid}`);
  if (!doc.pack) return doc;
  const found = worldCopyOf({ uuid, name: doc.name, original: doc.flags?.babele?.originalName ?? null }); // v1.1.20 (#8)
  if (found) return found;
  let folder = game.folders.find((f) => f.type === "Actor" && f.name === CREATURE_FOLDER);
  if (!folder) folder = await Folder.implementation.create({ name: "Mazmorra – Criaturas", type: "Actor" });
  return game.actors.importFromCompendium(game.packs.get(doc.pack), doc.id, { folder: folder.id, flags: { [MOD]: { source: uuid } } });
}

/** v1.1.0: jefe fijo de una región de jefe (o null para quitarlo y que lo elija el módulo). */
async function setRegionBoss(sceneName, regionName, actorRef) {
  requireExecutor();
  const scene = game.scenes.getName(sceneName) ?? game.scenes.get(sceneName);
  const region = scene?.regions?.find?.((r) => r.name === regionName) ?? [...(scene?.regions ?? [])].find((r) => r.name === regionName);
  if (!region) throw new Error(`No encuentro la región "${regionName}" en "${sceneName}".`);
  if (!parseEncounterRegion(region.name)?.boss) throw new Error(`"${regionName}" no es una región de jefe (Jefe-<ID>-<tipo>).`);
  if (!actorRef) { await region.unsetFlag(MOD, "boss"); return "jefe automático"; }
  const actor = game.actors.getName(actorRef) ?? game.actors.get(actorRef) ?? await fromUuid(actorRef).catch(() => null);
  if (!actor) throw new Error(`No encuentro el actor "${actorRef}".`);
  await region.setFlag(MOD, "boss", { actorUuid: actor.uuid, name: actor.name });
  return `jefe fijo: ${actor.name}`;
}

function pickWeighted(arr, w) {
  const total = arr.reduce((s, x) => s + w(x), 0);
  let r = Math.random() * total;
  for (const x of arr) { r -= w(x); if (r <= 0) return x; }
  return arr.at(-1);
}

/** v1.1.14 (#5): qué le falta a un actor para poder entrar en combate (lista de motivos), o null si está completo. */
function lacksOf(actor) {
  if (!abilities) return null; // sin motor de habilidades (antes de iniciar) no se decide
  const a = abilities.auditOf(actor);
  return a && !a.playable ? a.missing : null;
}

/**
 * v1.1.14 (#5): última comprobación, al entrar en combate, venga de donde venga la criatura (plantilla, GM, invocada).
 * Las incompletas se ocultan y se ignoran. Devuelve los ids que sí pueden entrar.
 */
async function blockIncomplete(scene, ids, where) {
  const ok = [], blocked = [];
  for (const id of ids) {
    const t = scene.tokens.get(id);
    const lack = t && !isPC(t) && t.actor && t.disposition === C().HOSTILE ? lacksOf(t.actor) : null;
    if (lack) blocked.push({ t, lack }); else ok.push(id);
  }
  if (blocked.length) {
    await scene.updateEmbeddedDocuments("Token", blocked.map(({ t }) => ({ _id: t.id, hidden: true, [`flags.${MOD}.ignore`]: true, [`flags.${MOD}.selected`]: false, [`flags.${MOD}.blocked`]: true })), { [MOD]: { setup: true } });
    for (const { t, lack } of blocked) await addEvent({ type: "creature-blocked", scene: scene.name, npc: t.name, region: t.getFlag(MOD, "encounter") ?? null, where, motivos: lack });
    console.warn(`${MOD} | criaturas incompletas que no entran en combate:`, blocked.map(({ t, lack }) => `${t.name}: ${lack.join(" | ")}`));
  }
  return ok;
}

/**
 * Puebla las regiones "Encuentro-x" de una escena con criaturas del estilo del mapa, ocultas (reserva).
 * options: { style, levels: [min, max], maxPerRegion, include, exclude, keepExisting, regions: [nombres] }
 * La reserva de cada región cubre del grupo más débil (1 PJ, nivel mínimo) al más fuerte (5 PJ, nivel máximo).
 */
async function populateScene(sceneOrName, options = {}) {
  requireExecutor();
  const scene = typeof sceneOrName === "string" ? game.scenes.getName(sceneOrName) : sceneOrName ?? canvas.scene;
  if (!scene) throw new Error("Escena no encontrada.");
  // v0.6.0.2: cada región se puebla con el estilo de su tipo (nombre de la región); options.style lo fuerza para todas;
  // sin tipo, el estilo de la escena (escenas de prueba anteriores).
  const forcedStyle = options.style ? styleKey(options.style) : null;
  if (options.style && !forcedStyle) throw new Error(`Estilo desconocido "${options.style}". Opciones: ${Object.keys(MAP_STYLES).join(", ")}`);
  const sceneStyle = styleKey(scene.getFlag(MOD, "style"));
  const styleOf = (r) => forcedStyle ?? r.style ?? sceneStyle;
  const offset = Number.isInteger(options.difficultyOffset) ? options.difficultyOffset : 0;
  const [lmin, lmax] = (options.levels ?? scene.getFlag(MOD, "levels") ?? [1, 4]).map((n) => Math.min(20, Math.max(1, Number(n) || 1)));
  if (lmin > lmax) throw new Error("levels: [mínimo, máximo]");
  const maxPer = Math.max(2, Number(options.maxPerRegion ?? game.settings.get(MOD, "poolMaxPerRegion")) || 14);
  let regions = encounterRegions(scene).map((r) => (offset ? { ...r, diff: clampDiff(r.diff + offset) } : r));
  if (options.regions?.length) regions = regions.filter((r) => options.regions.includes(r.region.name));
  if (!regions.length) throw new Error("La escena no tiene regiones de encuentro (Encuentro-<ID>-<dificultad>-<tipo>).");
  const noStyle = regions.filter((r) => !styleOf(r));
  if (noStyle.length === regions.length) throw new Error(`Ninguna región tiene tipo de mapa (Encuentro-<ID>-<dificultad>-<tipo 1–5>) ni la escena estilo: ${regions.map((r) => r.region.name).join(", ")}`);
  const catalogs = new Map();
  for (const st of new Set(regions.map(styleOf).filter(Boolean))) catalogs.set(st, await styleCatalog(st, options));
  const style = forcedStyle ?? sceneStyle; // lo que se guarda en la escena (puede ser null: los tipos van en las regiones)

  // Borra la reserva anterior creada por el módulo (no toca criaturas puestas a mano, salvo keepExisting=false explícito).
  if (!options.keepExisting) {
    // v0.4.8: también la reserva que salió de su región (p. ej. criaturas muertas en el pasillo).
    const regionNames = new Set(regions.map((r) => r.region.name));
    const old = scene.tokens.filter((t) => t.getFlag(MOD, "pool") && (regionNames.has(t.getFlag(MOD, "encounter")) || regions.some((r) => tokenInRegion(t, r.region)))).map((t) => t.id);
    if (old.length) {
      state.setupInProgress = true;
      try { await scene.deleteEmbeddedDocuments("Token", old, { [MOD]: { setup: true } }); } finally { state.setupInProgress = false; }
    }
  }
  const crCap = Number.isFinite(options.crCap) ? options.crCap : null, maxXp = Number.isFinite(options.maxXp) ? options.maxXp : null; // v1.1.16 (#8)
  /** Completas de los demás estilos de mapa, sin repetir. */
  const otherStyles = async (mine, fits) => {
    const all = new Map();
    for (const st of Object.keys(MAP_STYLES)) if (st !== mine) for (const c of await styleCatalog(st, options)) if (fits(c)) all.set(c.key, c);
    return (await playableHere([...all.values()])).playable;
  };
  const occ = occupiedCells(scene);
  const usedKinds = new Map(); // nombre → regiones que ya lo usan (variedad entre regiones)
  // v0.4.7 (decisiones del 13/10/2026):
  // - Entre mazmorras: se evitan los tipos usados en las últimas N mazmorras (historial del mundo; el mismo mapa en otro
  //   día cuenta como otra mazmorra). Si no queda alternativa, se usa el menos reciente.
  // - Dentro de una mazmorra: hasta un % de los tipos de las regiones puede repetir un tipo de otra región del mismo mapa
  //   (0 / 25 / 50 / 75 %). Mientras quede cupo, los tipos ya usados en el mapa pesan más (coherencia temática).
  const depth = Math.max(0, Number(game.settings.get(MOD, "historyDepth")) || 0);
  const history = depth ? (game.settings.get(MOD, "creatureHistory") ?? []).slice(-depth) : [];
  const recent = new Map(); // tipo → antigüedad (1 = la mazmorra anterior)
  history.forEach((h, i) => (h.kinds ?? []).forEach((k) => recent.set(k, Math.min(recent.get(k) ?? Infinity, history.length - i))));
  const repeatPct = Math.min(75, Math.max(0, Number(options.repeatPct ?? game.settings.get(MOD, "mapRepeatPct")) || 0));
  const repeatCap = Math.floor((repeatPct / 100) * regions.length * 3);
  let repeats = 0, forcedRepeats = 0, historyHits = 0, extraKinds = 0;
  // v0.4.8 (decisión del 13/10/2026): la repetición solo entre regiones de DISTINTA dificultad; con la misma, tipos distintos.
  const usedByDiff = new Map(); // dificultad → Set de tipos
  const report = [];
  const creates = [];
  const g = gridOf(scene);
  const K = C();
  // v1.0.1: letras únicas en toda la escena (antes por región: dos "Jefe de los bandidos B" en el mismo combate).
  const sceneNum = new Map();
  const excludedAll = new Map(); // v1.1.12 (#11): criaturas descartadas por habilidades que el módulo no sabe jugar
  const widenedRegions = []; // v1.1.14: regiones con la ventana de VD ampliada o sin poblar
  for (const r of [...regions].sort(() => Math.random() - 0.5)) {
    // v1.1.0 (punto 15): jefe fijo de la región (flag boss.actorUuid en la región; macro "Mazmorras GM · jefe de la región").
    if (r.boss) {
      const cfg = r.region.getFlag?.(MOD, "boss") ?? r.region.flags?.[MOD]?.boss ?? null;
      if (cfg?.actorUuid) {
        const fixed = await bossActorFor(cfg.actorUuid).catch((err) => { addEvent({ type: "error", where: "boss-actor", msg: err.message }); return null; });
        const bossLack = fixed ? lacksOf(fixed) : null; // v1.1.14 (#5)
        if (bossLack) {
          report.push({ region: r.region.name, aviso: `jefe fijo incompleto (${fixed.name}): lo elige el módulo` });
          await addEvent({ type: "creature-blocked", scene: scene.name, npc: fixed.name, region: r.region.name, where: "jefe-fijo", motivos: bossLack });
        } else if (fixed) {
          const n = SIZE_CELLS[fixed.system?.traits?.size] ?? 1;
          const cells = freeCellsInRegion(scene, r.region, n, occ);
          if (cells.length) {
            for (let dc = 0; dc < n; dc++) for (let dr = 0; dr < n; dr++) occ.add(ckey(cells[0].c + dc, cells[0].r + dr));
            const td = (await fixed.getTokenDocument({ x: cells[0].c * g.size, y: cells[0].r * g.size, hidden: true, disposition: K.HOSTILE, actorLink: false,
              flags: { [MOD]: { pool: true, ignore: true, encounter: r.region.name, selected: false, bossFixed: true } } })).toObject();
            creates.push(td);
          } else report.push({ region: r.region.name, aviso: "jefe fijo: no cabe en la región" });
        }
      }
    }
    const rStyle = styleOf(r);
    if (!rStyle) {
      report.push({ region: r.region.name, dificultad: `${r.diff} ${diffLabel(r.diff)}`, tipo: "—", criaturas: 0, aviso: "sin tipo de mapa: no se puebla" });
      continue;
    }
    // v1.1.16 (#8): el tope de VD de Aprendiz también al poblar (antes solo al elegir: se colocaban criaturas que no valían).
    const fits = (c) => (crCap === null || c.cr <= crCap) && (maxXp === null || c.xp <= maxXp);
    const catalog = catalogs.get(rStyle).filter(fits);
    const weakest = encounterBudget(lmin, 1, r.diff).total;
    const strongest = encounterBudget(lmax, MAX_PARTY, r.diff).total;
    const target = Math.round(strongest * 1.25);
    const lo = Math.max(10, Math.floor(weakest / 4));
    const hi = Math.max(lo, Math.floor(strongest / 2));
    const inWindow = catalog.filter((c) => c.xp >= lo && c.xp <= hi);
    // v1.1.14 (#5, decisión del usuario 16/12): una criatura con algo utilizable en combate que el módulo no sepa hacer no
    // entra. Sin excepciones (antes, si ninguna de la ventana valía, se usaban igualmente). Si faltan, se amplía la ventana
    // de VD con las completas más cercanas; si no hay ninguna, la región no se puebla y se avisa.
    let f = await playableHere(inWindow);
    for (const x of f.excluded) excludedAll.set(x.name, x);
    let win = V1114.completeWindow({ complete: f.playable, lo, hi, weakest, strongest });
    // v1.1.16 (#8, decisión del usuario 16/12 19:54): si el estilo no da para un encuentro, completas de otros estilos con un VD
    // parecido (la misma ventana). Solo si tampoco las hay se amplía el VD.
    const rest = V1116.otherStyleFill({ own: f.playable, others: [{ key: "?", xp: lo }], lo, hi, weakest }).length ? await otherStyles(rStyle, fits) : [];
    const guests = V1116.otherStyleFill({ own: f.playable, others: rest, lo, hi, weakest });
    if (guests.length) {
      win = { window: [...f.playable, ...guests], widened: 0, empty: false };
      await addEvent({ type: "encounter-fill", scene: scene.name, region: r.region.name, style: rStyle, own: f.playable.length, added: guests.map((c) => `${c.name} (${crLabel(c.cr)})`).slice(0, 20), why: "el estilo no da para un encuentro: criaturas de otros estilos con VD parecido" });
    } else if (f.playable.length < 3 || !f.playable.some((c) => c.xp <= weakest)) {
      f = await playableHere(catalog);
      win = V1114.completeWindow({ complete: f.playable, lo, hi, weakest, strongest });
      if (win.widened) widenedRegions.push({ region: r.region.name, why: "pocas criaturas completas en la ventana de VD: se amplía", añadidas: win.widened });
    }
    const window = win.window;
    if (win.empty) {
      const aviso = "ninguna criatura completa cabe en esta región: no se puebla";
      report.push({ region: r.region.name, dificultad: `${r.diff} ${diffLabel(r.diff)}`, tipo: MAP_STYLES[rStyle].label, criaturas: 0, aviso });
      widenedRegions.push({ region: r.region.name, why: aviso, excluidas: f.excluded.length });
      continue;
    }
    // Historial: fuera los tipos recientes; si no queda nada, los menos recientes.
    const notRecent = (arr) => {
      if (!recent.size) return arr;
      const f = arr.filter((c) => !recent.has(c.key));
      if (f.length) return f;
      const oldest = Math.max(...arr.map((c) => recent.get(c.key) ?? Infinity));
      return arr.filter((c) => (recent.get(c.key) ?? Infinity) === oldest);
    };
    // Relleno: cabe en el presupuesto del grupo más débil (1 PJ, nivel mínimo): garantiza que siempre haya encuentro.
    const fillers = window.filter((c) => c.xp <= weakest);
    // Tres escalones para que cualquier grupo de la banda tenga una combinación cercana a su presupuesto:
    // relleno (grupo más débil), medio (grupo típico: 3 PJ del nivel central) y grande (grupo más fuerte).
    const typical = encounterBudget(Math.round((lmin + lmax) / 2), 3, r.diff).total;
    const bigMin = Math.min(hi, Math.ceil(target / maxPer));
    const mids = window.filter((c) => c.xp > weakest && c.xp <= Math.max(weakest * 2, typical / 2));
    const bigs = window.filter((c) => c.xp >= bigMin && c.xp > weakest);
    const kinds = [];
    const take = (arr, w = () => 1) => {
      const base = notRecent(arr.filter((c) => !kinds.includes(c)));
      if (!base.length) return null;
      const sameDiff = usedByDiff.get(r.diff) ?? new Set();
      const fresh = base.filter((c) => !usedKinds.has(c.key));
      const canRepeat = repeats < repeatCap;
      const repeatable = canRepeat ? base.filter((c) => usedKinds.has(c.key) && !sameDiff.has(c.key)) : [];
      const notSameDiff = base.filter((c) => !sameDiff.has(c.key));
      const pool = [...fresh, ...repeatable].length ? [...fresh, ...repeatable] : notSameDiff.length ? notSameDiff : base;
      const k = pickWeighted(pool, (c) => w(c) * (canRepeat && usedKinds.has(c.key) ? 3 : 1));
      if (usedKinds.has(k.key)) { if (canRepeat) repeats += 1; else forcedRepeats += 1; }
      if (recent.has(k.key)) historyHits += 1;
      kinds.push(k);
      return k;
    };
    const filler = take(fillers, (c) => c.xp);
    const mid = take(mids.length ? mids : window.filter((c) => c.xp > (filler?.xp ?? 0)));
    const big = lmax > lmin || !mid ? take(bigs.length ? bigs : window.filter((c) => c.xp > (mid?.xp ?? 0))) : null;
    const placed = [];
    let poolXp = 0;
    const counts = new Map();
    // v1.1.2 (punto 24): zonas conectadas de la región (todas sus formas menos los huecos, sin cruzar muros). Cada
    // criatura va a la zona con menos carga para su tamaño: el encuentro se reparte por todas las formas.
    const zinfo = regionZoneInfo(scene, r.region);
    const zoneLoad = zinfo.zones.map(() => 0);
    const place = (k) => {
      const n = SIZE_CELLS[k.size] ?? 1;
      const cells = freeCellsInRegion(scene, r.region, n, occ);
      if (!cells.length) return false;
      let cellPos = cells[0];
      if (zinfo.zones.length > 1) {
        const byZone = zinfo.zones.map((z, i) => ({ i, cells: cells.filter((c) => zinfo.zoneOf.get(ckey(c.c, c.r)) === i) })).filter((z) => z.cells.length);
        const best = byZone.sort((a, b) => zoneLoad[a.i] / zinfo.zones[a.i].length - zoneLoad[b.i] / zinfo.zones[b.i].length)[0];
        if (best) { cellPos = best.cells[0]; zoneLoad[best.i]++; }
      }
      for (let dc = 0; dc < n; dc++) for (let dr = 0; dr < n; dr++) occ.add(ckey(cellPos.c + dc, cellPos.r + dr));
      counts.set(k.key, (counts.get(k.key) ?? 0) + 1);
      sceneNum.set(k.key, (sceneNum.get(k.key) ?? 0) + 1);
      placed.push({ k, cell: cellPos, num: sceneNum.get(k.key), zone: zinfo.zoneOf.get(ckey(cellPos.c, cellPos.r)) ?? 0 });
      poolXp += k.xp;
      return true;
    };
    // v0.4.9: se reservan 3 huecos para la reparación de cobertura (en E6/R1 la región se llenaba con relleno y no quedaba
    // sitio para el tipo que cubría a los grupos pequeños: 44 % para 4 PJ de nivel 1).
    const cap = Math.max(2, maxPer - 3);
    const fillTier = (k, goal, maxN) => { if (!k) return; let n = 0; while (n < maxN && n * k.xp < goal && placed.length < cap && place(k)) n++; };
    // 1) Relleno: hasta el presupuesto de 2 PJ del nivel mínimo (máx. 5).
    fillTier(filler, encounterBudget(lmin, 2, r.diff).total, 5);
    // 2) Medio: hasta el presupuesto del grupo típico (máx. 4).
    fillTier(mid, typical, 4);
    // 3) Resto con el tipo que permita llegar al objetivo del grupo más fuerte con los huecos que quedan.
    let live = [big, mid, filler].filter(Boolean);
    let guard = 0;
    const fillTo = (limit) => {
      while (poolXp < target && placed.length < limit && live.length && guard++ < 200) {
        const need = (target - poolXp) / Math.max(1, limit - placed.length);
        const enough = live.filter((k) => k.xp >= need);
        const k = enough.length ? enough[Math.floor(Math.random() * enough.length)] : live.reduce((a, b) => (b.xp > a.xp ? b : a));
        if (!place(k)) live = live.filter((x) => x !== k);
      }
    };
    fillTo(cap);
    // Cobertura: para cada grupo posible de la banda (nivel × 1–5 PJ), % del presupuesto que la reserva puede llenar.
    const coverage = (xps) => {
      let w = { pct: 100, grupo: null };
      for (let lv = lmin; lv <= lmax; lv++) {
        for (let size = 1; size <= MAX_PARTY; size++) {
          const b = encounterBudget(lv, size, r.diff).total;
          const pct = Math.round((bestFill(xps.map((xp) => ({ xp })), b) / b) * 100);
          if (pct < w.pct) w = { pct, grupo: `${size} PJ nv ${lv}` };
        }
      }
      return w;
    };
    // Reparación de huecos: mientras quede sitio, añade la criatura que más sube la peor cobertura. Candidatos: los tipos ya
    // elegidos y, si la peor cobertura está por debajo del 65 %, UN tipo nuevo (sin repetir tipos de la mazmorra ni del
    // historial). v0.4.9: un solo bucle (antes el relleno ocupaba los huecos y el tipo nuevo no cabía).
    let worst = coverage(placed.map((p) => p.k.xp));
    const used = [...new Set(placed.map((p) => p.k))];
    const sameDiffX = usedByDiff.get(r.diff) ?? new Set();
    const extraPool = notRecent(window.filter((c) => !kinds.includes(c) && !usedKinds.has(c.key) && !sameDiffX.has(c.key)));
    let extraDone = false;
    for (let extra = 0; worst.pct < 85 && placed.length < maxPer && extra < 8; extra++) {
      const cands = extraDone || worst.pct >= 65 ? used : [...used, ...extraPool];
      let bestK = null, bestW = worst;
      for (const k of cands) {
        const w = coverage([...placed.map((p) => p.k.xp), k.xp]);
        if (w.pct > bestW.pct) { bestW = w; bestK = k; }
      }
      if (!bestK || !place(bestK)) break;
      if (!used.includes(bestK)) { used.push(bestK); kinds.push(bestK); live.push(bestK); extraDone = true; extraKinds += 1; }
      worst = bestW;
    }
    // Completar con los huecos que queden si la reserva no llega al objetivo del grupo más fuerte.
    fillTo(maxPer);
    worst = coverage(placed.map((p) => p.k.xp));
    kinds.forEach((k) => usedKinds.set(k.key, (usedKinds.get(k.key) ?? 0) + 1));
    usedByDiff.set(r.diff, new Set([...(usedByDiff.get(r.diff) ?? []), ...kinds.map((k) => k.key)]));
    for (const p of placed) {
      const actor = await worldActorFor(p.k);
      const td = (await actor.getTokenDocument({
        x: p.cell.c * g.size, y: p.cell.r * g.size, hidden: true, disposition: K.HOSTILE, actorLink: false,
        name: `${actor.name} ${letterOf(p.num)}`,
        flags: { [MOD]: { pool: true, ignore: true, encounter: r.region.name, selected: false } }
      })).toObject();
      creates.push(td);
    }
    report.push({
      region: r.region.name, dificultad: `${r.diff} ${diffLabel(r.diff)}`, tipo: `${r.typeNum ?? "escena"} ${MAP_STYLES[rStyle].label}`, objetivoXp: target, reservaXp: poolXp, criaturas: placed.length,
      tipos: [...counts.entries()].map(([k, q]) => `${q}× ${placed.find((p) => p.k.key === k)?.k.name}`).join(", "),
      CR: `${crLabel(xpToCr(lo))}–${crLabel(xpToCr(hi))}`, coberturaMin: `${worst.pct} %${worst.grupo ? ` (${worst.grupo})` : ""}`,
      aviso: !placed.length ? "sin hueco o sin criaturas del estilo" : poolXp < strongest ? `reserva < presupuesto máximo (${strongest}); región pequeña o tope de ${maxPer}` : null,
      // v1.1.2 (punto 24): zonas de la región y criaturas de la reserva en cada una.
      formas: (r.region.shapes ?? []).map((sh) => `${sh.type ?? "?"}${sh.hole ? " (hueco)" : ""}`), zonas: zinfo.zones.map((z, i) => `${i + 1}: ${z.length} casillas, ${placed.filter((p) => p.zone === i).length} criaturas`),
      ...(zinfo.zones.length === 0 ? { avisoZonas: "ninguna casilla válida (¿forma fuera del mapa o dentro de un muro?)" } : {})
    });
  }
  state.setupInProgress = true;
  try {
    if (creates.length) await scene.createEmbeddedDocuments("Token", creates, { [MOD]: { setup: true } });
    await scene.update({ ...(style ? { [`flags.${MOD}.style`]: style } : {}), [`flags.${MOD}.levels`]: [lmin, lmax], [`flags.${MOD}.watch`]: true }, { [MOD]: { setup: true } });
    if (scene.getFlag(MOD, "encounters")) await scene.unsetFlag(MOD, "encounters");
  } finally {
    state.setupInProgress = false;
  }
  report.sort((a, b) => a.region.localeCompare(b.region, undefined, { numeric: true }));
  const kindsUsed = [...usedKinds.keys()];
  const prevHist = game.settings.get(MOD, "creatureHistory") ?? [];
  const hist = [...(options.refill ? prevHist.slice(0, -1) : prevHist), { ...(options.refill ? { refill: true } : {}), scene: scene.name, at: new Date().toISOString(), kinds: options.refill ? [...new Set([...(prevHist.at(-1)?.kinds ?? []), ...kindsUsed])] : kindsUsed }].slice(-20);
  await game.settings.set(MOD, "creatureHistory", hist);
  const variedad = { repeticionMax: `${repeatPct} %`, cupo: repeatCap, repetidos: repeats, repetidosForzados: forcedRepeats, tiposExtraCobertura: extraKinds,
    historial: depth ? `${history.length} mazmorra(s), ${recent.size} tipos evitados` : "desactivado", tiposDelHistorial: historyHits, reason: options.reason ?? null };
  await addEvent({ type: "encounter-populate", scene: scene.name, style: style ?? "por región", difficultyOffset: offset, levels: [lmin, lmax], variedad, regions: report });
  // v1.1.12 (#11): qué criaturas se descartaron y por qué (motivo por habilidad, para la siguiente versión).
  if (excludedAll.size || widenedRegions.length) {
    await addEvent({ type: "encounter-creatures-excluded", scene: scene.name, count: excludedAll.size,
      creatures: [...excludedAll.values()].sort((a, b) => a.cr - b.cr).map((x) => ({ criatura: x.name, original: x.original, VD: crLabel(x.cr), motivos: x.motivos })), widened: widenedRegions });
    // Al GM, si alguna región se queda sin criaturas.
    const empty = widenedRegions.filter((x) => x.excluidas !== undefined);
    if (empty.length) ui.notifications?.warn?.(`Mazmorra "${scene.name}": ${empty.map((x) => x.region).join(", ")} sin criaturas completas; se queda vacía.`);
  }
  console.log(`${MOD} | variedad:`, variedad);
  console.log(`${MOD} | "${scene.name}" poblada (${style ? MAP_STYLES[style].label : "tipo por región"}, niveles ${lmin}–${lmax}${offset ? `, dificultad ${offset > 0 ? "+" : ""}${offset}` : ""}): ${creates.length} criaturas ocultas.`);
  console.table(report);
  return report;
}

/* ======================= Evaluación por eventos (visión) ======================= */

function schedule(scene, trigger) {
  if (!state.executor || state.setupInProgress || !inDungeon(scene)) return;
  checkPendingStarts(`evento:${trigger.kind}`);
  checkAiWatchdogs(`evento:${trigger.kind}`);
  trigger.at ??= Date.now();
  let q = state.queues.get(scene.id);
  if (!q) state.queues.set(scene.id, (q = { busy: false, pending: null }));
  if (q.busy) {
    if (q.pending) state.counters.coalesced += 1;
    q.pending = trigger;
    return;
  }
  q.busy = true;
  (async () => {
    let t = trigger;
    while (t) {
      try {
        await evaluate(scene, t);
      } catch (err) {
        state.counters.errors += 1;
        console.error(`${MOD} | error evaluando`, err);
        await addEvent({ type: "error", where: "evaluate", scene: scene.name, msg: err.message });
      }
      t = q.pending;
      q.pending = null;
    }
    q.busy = false;
  })();
}

// v1.0.1: un PJ que está saliendo de la mazmorra (huida, expulsión, desconexión) ya no cuenta: entre sacarlo del combate
// y borrar su token, una evaluación lo veía fuera del combate y lo volvía a añadir; al llegar el alta el token ya no
// existía y quedaba un "Contendiente desconocido" (registro del 27/11, combate 1).
const isLeaving = (t) => !!t?.getFlag?.(MOD, "leaving");

function computeSightings(scene) {
  const tokens = [...scene.tokens].filter((t) => !isLeaving(t));
  const pcs = tokens.filter(isPC);
  const hostiles = tokens.filter(isHostileCandidate);
  const excluded = tokens.filter((t) => !isPC(t) && exclusionReason(t))
    .map((t) => ({ name: t.name, reason: exclusionReason(t), disposition: t.disposition, invisible: isInvisible(t) }));
  const npcSight = game.settings.get(MOD, "npcSightTriggers");
  const pairs = [];
  for (const pc of pcs) {
    // v0.6.0.5: un PJ a 0 PG (inconsciente) o muerto no ve ni dispara encuentros (tras una derrota se volvía a crear el
    // combate con los PJ caídos). Sigue entrando en el combate si lo dispara otro PJ.
    if (!isAlive(pc)) continue;
    for (const h of hostiles) {
      const r = canSee(scene, pc, h);
      const cw = canvasWallsBlocked(scene, pc, h);
      const geoWall = r.reason === "muro";
      const comparable = ["ok", "muro", "oscuridad", "distancia", "invisible"].includes(r.reason);
      const mismatch = comparable && typeof cw === "boolean" && cw !== geoWall;
      pairs.push({ dir: "pj", pc: pc.name, pcId: pc.id, h: h.name, hId: h.id, ...r, canvasWalls: cw === null ? "n/a" : cw, mismatch });
      // El hostil ve al PJ (PJ visible: no oculto por el GM, vivo)
      if (npcSight && !pc.hidden && isAlive(pc)) {
        const rn = canSee(scene, h, pc);
        pairs.push({ dir: "npc", pc: pc.name, pcId: pc.id, h: h.name, hId: h.id, ...rn, canvasWalls: "n/a", mismatch: false });
      }
    }
  }
  return { pcs, hostiles, pairs, excluded };
}

async function evaluate(scene, trigger) {
  // v0.5.1: Sigilo antes de calcular quién ve a quién.
  if (!trigger.dryRun) await checkStealth(scene);
  const t0 = performance.now();
  const { pcs, pairs, excluded } = computeSightings(scene);
  const ms = +(performance.now() - t0).toFixed(2);
  state.counters.evals += 1;
  state.counters.canvasChecks += pairs.filter((p) => p.canvasWalls !== "n/a").length;
  const mism = pairs.filter((p) => p.mismatch);
  state.counters.mismatches += mism.length;

  const seen = pairs.filter((p) => p.seen);
  state.last = { scene: scene.name, trigger: trigger.kind, ms, seen: seen.length, pairs: pairs.length, at: new Date().toLocaleTimeString() };

  await addEvent({
    type: "eval",
    scene: scene.name,
    trigger: trigger.kind,
    by: trigger.user ?? null,
    doc: trigger.doc ?? null,
    queueMs: Date.now() - trigger.at,
    calcMs: ms,
    viewing: canvas?.scene?.id === scene.id ? "esta" : canvas?.scene?.name ?? "ninguna",
    env: envSnapshot(scene),
    pcs: pcs.map((t) => ({ name: t.name, ...posOf(t), docX: t.x, docY: t.y, darkFt: darkRange(t), invisFt: senseRange(t, INVIS_MODES), sight: t.sight?.enabled !== false })),
    pairs: pairs.map(({ dir, pc, h, hId, seen, reason, via, distFt, canvasWalls, mismatch }) => {
      const ht = scene.tokens.get(hId);
      const hp = ht ? posOf(ht) : {};
      return { dir, pc, h, hx: hp.x, hy: hp.y, seen, reason, via, distFt, canvasWalls, mismatch };
    }),
    excluded
  });
  // v1.1.1 (punto 24): qué muro ve el cálculo del módulo (puerta, dirección, tipo de bloqueo de visión), una vez por par.
  state.mismatchNoted ??= new Set();
  const wallInfo = (pcName, hName) => {
    const a = scene.tokens.find((t) => t.name === pcName), b = scene.tokens.find((t) => t.name === hName);
    if (!a || !b) return null;
    const r = wallsBlock(scene, "sight", tokenCenter(a, scene), tokenCenter(b, scene), a.level ?? null);
    const w = r.hits?.[0] ? scene.walls.get(r.hits[0].id) : null;
    return w ? { id: w.id, door: w.door, ds: w.ds, dir: w.dir, sight: w.sight, move: w.move, c: w.c } : null;
  };
  if (mism.length) await addEvent({ type: "mismatch", scene: scene.name, pairs: mism.map(({ pc, h, reason, canvasWalls }) => {
    const k = `${scene.id}|${pc}|${h}`;
    const first = !state.mismatchNoted.has(k);
    state.mismatchNoted.add(k);
    return { pc, h, geo: reason, canvasWalls, ...(first ? { wall: wallInfo(pc, h) } : {}) };
  }) });

  // v0.5.0: memoria de la última posición vista por cada hostil en combate y combatientes ocultos que ya se ven.
  const current = ourCombat(scene.id);
  if (current && seen.length && !trigger.dryRun) {
    noteSightings(scene, current, seen);
    await revealSeenCombatants(scene, current, seen);
  }
  // v1.0.1: un encuentro solo empieza (o suma hostiles) si se ven a menos de la distancia máxima de detección. Antes
  // bastaba con estar iluminado: 15 de los 21 avistamientos del registro del 27–28/11 fueron a más de 150 ft (hasta
  // 273 ft); "te ven desde Pekín". Una vez en combate, la memoria y la localización siguen igual.
  const triggerFt = Number(game.settings.get(MOD, "encounterTriggerFt")) || 0;
  // v1.1.5 (#3): un PJ escondido que ve a un hostil no empieza el combate (hasta la 1.1.4 nunca llegaba a pasar: moverse
  // a la vista terminaba el Escondido). Empieza si le encuentran (stealthFound) o si ataca (startByAttack).
  const hiddenPcIds = new Set(pcs.filter((t) => isEscondido(t)).map((t) => t.id));
  const seenOpen = seen.filter((p) => !(p.dir === "pj" && hiddenPcIds.has(p.pcId)));
  if (seenOpen.length < seen.length && !trigger.dryRun) {
    state.hiddenSightNoted ??= new Set();
    const key = `${scene.id}|${seen.filter((p) => !seenOpen.includes(p)).map((p) => `${p.pcId}>${p.hId}`).sort().join(",")}`;
    if (!state.hiddenSightNoted.has(key)) {
      state.hiddenSightNoted.add(key);
      await addEvent({ type: "sighting-hidden-pc", scene: scene.name, pairs: seen.filter((p) => !seenOpen.includes(p)).map((p) => `${p.pc}→${p.h} (${p.distFt} ft)`), note: "el PJ escondido ve al hostil: no empieza el combate" });
    }
  }
  const triggering = triggerFt > 0 ? seenOpen.filter((p) => !(Number(p.distFt) > triggerFt)) : seenOpen;
  if (triggerFt > 0 && seenOpen.length && !triggering.length && !trigger.dryRun && !current) { // v1.1.18 (#6): solo los que están lejos, no los escondidos
    state.farNoted ??= new Map();
    const key = seenOpen.map((p) => `${p.pcId}|${p.hId}`).sort().join(",");
    if (state.farNoted.get(scene.id) !== key) {
      state.farNoted.set(scene.id, key);
      await addEvent({ type: "sighting-too-far", scene: scene.name, limitFt: triggerFt, pairs: seenOpen.map((p) => `${p.dir === "npc" ? `${p.h}→${p.pc}` : `${p.pc}→${p.h}`} (${p.distFt} ft)`) });
    }
  }
  if (triggering.length && !trigger.dryRun) await ensureCombat(scene, pcs, triggering, trigger);
  renderHud();
}

function noteSightings(scene, combat, seen) {
  const inCombat = new Set(combat.combatants.map((c) => c.tokenId));
  const pairs = seen.filter((p) => p.dir === "npc" && inCombat.has(p.hId));
  if (!pairs.length) return;
  const g = gridInfo(scene);
  if (!g.ok) return;
  for (const p of pairs) {
    const pc = scene.tokens.get(p.pcId);
    if (pc) rememberSighting({ id: p.hId }, { token: pc, pc: pc.name }, combat, g);
  }
}

// v0.5.0: un hostil de la región que entró al combate sin ser visto tiene el combatiente oculto; en cuanto un PJ lo ve,
// se muestra en el registro de combate.
async function revealSeenCombatants(scene, combat, seen) {
  const seenByPc = new Set(seen.filter((p) => p.dir === "pj").map((p) => p.hId));
  for (const c of combat.combatants) {
    if (!c.hidden || !seenByPc.has(c.tokenId) || scene.tokens.get(c.tokenId)?.hidden) continue;
    await revealCombatant(combat, c, "un PJ lo ve");
  }
}

// v0.5.0 (decisión del 13/10/2026): los hostiles elegidos de las regiones del combate que nadie ha visto entran también
// (lo "oyen") con el combatiente oculto, tiran iniciativa y acuden hacia el PJ más cercano. No entran los Hidden ni los
// que el GM retiró del combate (esos solo vuelven si un PJ los ve).
async function joinRegionMates(combat, scene, { quiet = false } = {}) {
  const K = C();
  const inCombat = new Set(combat.combatants.map((c) => c.tokenId));
  const regions = new Set([...(combat.getFlag(MOD, "regions") ?? []),
    ...combat.combatants.map((c) => scene.tokens.get(c.tokenId)).filter((t) => t && !isPC(t)).map((t) => t.getFlag(MOD, "encounter")).filter(Boolean)]);
  if (!regions.size) return [];
  if (regions.size !== (combat.getFlag(MOD, "regions") ?? []).length) await combat.setFlag(MOD, "regions", [...regions]);
  let mates = scene.tokens.filter((t) => !inCombat.has(t.id) && !isPC(t) && t.disposition === K.HOSTILE && !t.hidden && isAlive(t)
    && regions.has(t.getFlag(MOD, "encounter")) && t.getFlag(MOD, "selected") && !t.getFlag(MOD, "gmRemoved"));
  { const okIds = new Set(await blockIncomplete(scene, mates.map((t) => t.id), "compañeros")); mates = mates.filter((t) => okIds.has(t.id)); } // v1.1.14 (#5)
  if (!mates.length) return [];
  await scene.updateEmbeddedDocuments("Token", mates.map((t) => ({ _id: t.id, [`flags.${MOD}.heard`]: !quiet, [`flags.${MOD}.turnsTaken`]: 0 })), { [MOD]: { setup: true } });
  const created = await combat.createEmbeddedDocuments("Combatant", mates.map((t) => ({ ...combatantData(scene, t.id), hidden: true })));
  await dedupeCombatants(combat, "region-mates");
  await addEvent({ type: "combat-join-unseen", scene: scene.name, combat: combat.id, regions: [...regions], joined: mates.map((t) => t.name), quiet, note: "combatiente oculto hasta que un PJ lo vea" });
  return created;
}

// Hostiles con ventaja en la iniciativa: los que ven a un PJ sin que ningún PJ los vea a ellos.
function ambushIds(seen) {
  const seenByPc = new Set(seen.filter((p) => p.dir === "pj").map((p) => p.hId));
  return new Set(seen.filter((p) => p.dir === "npc" && !seenByPc.has(p.hId)).map((p) => p.hId));
}

// v0.4.3: el contador de turnos (índice de la rotación del LLM) empieza en 0 en cada combate.
// v0.5.0: también quita "heard" (entró por el ruido) y "gmRemoved" (retirado por el GM): ahora entra porque se ve.
async function resetTurns(scene, ids) {
  const ups = ids.map((id) => scene.tokens.get(id)).filter((t) => t && !isPC(t) && (t.getFlag(MOD, "turnsTaken") || t.getFlag(MOD, "heard") || t.getFlag(MOD, "gmRemoved")))
    .map((t) => ({ _id: t.id, [`flags.${MOD}.turnsTaken`]: 0, [`flags.${MOD}.heard`]: false, [`flags.${MOD}.gmRemoved`]: false }));
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { [MOD]: { setup: true } });
}

// v0.5.1: un tokenId solo una vez por combate (en C8 se duplicaron PJ y hostiles por una carrera con npc.start).
async function dedupeCombatants(combat, why) {
  const seenIds = new Set(), extra = [];
  const list = [...combat.combatants].sort((a, b) => (b.initiative !== null) - (a.initiative !== null));
  for (const c of list) { if (seenIds.has(c.tokenId)) extra.push(c); else seenIds.add(c.tokenId); }
  if (!extra.length) return 0;
  await combat.deleteEmbeddedDocuments("Combatant", extra.map((c) => c.id));
  await addEvent({ type: "combat-dedupe", combat: combat.id, why, removed: extra.map((c) => c.name) });
  return extra.length;
}

async function ensureCombat(scene, pcs, seen, trigger) {
  // v0.5.1: si ya se está creando un combate en esta escena (visión o npc.start), no se toca.
  if (state.combatBusy.has(scene.id)) {
    await addEvent({ type: "combat-skip", scene: scene.name, reason: "combate creándose en esta escena" });
    return;
  }
  state.combatBusy.add(scene.id);
  try {
    return await ensureCombatInner(scene, pcs, seen, trigger);
  } finally {
    state.combatBusy.delete(scene.id);
  }
}

/**
 * v1.1.4 (#4): un PJ ataca a un hostil que no está en combate: empieza el combate (o el hostil se une al del PJ). El límite
 * de distancia de los avistamientos (encounterTriggerFt) no se aplica a este par. Los hostiles que no detectaban al PJ
 * tiran la iniciativa con desventaja (sorprendidos, 2024).
 */
async function startByAttack(scene, pcTok, targets, user = null, { join = false, held = null } = {}) {
  if (!state.executor || !scene || !pcTok) return;
  const seen = targets.map((h) => ({ dir: "pj", pc: pcTok.name, pcId: pcTok.id, h: h.name, hId: h.id, via: "ataque", distFt: Math.round(tokenDistFt(scene, pcTok, h)) }));
  // v1.1.6 (#12): en un combate en marcha el objetivo solo se suma (sin sorpresa: ya hay combate).
  if (join) {
    await addEvent({ type: "pc-attack-join", pc: pcTok.name, targets: targets.map((h) => h.name), user });
    const pcs = scene.tokens.filter((t) => isPC(t) && isAlive(t) && !isLeaving(t));
    await ensureCombat(scene, pcs, seen, { kind: "pc-attack-join", at: Date.now(), user });
    return;
  }
  // v1.1.17: también los compañeros de su encuentro que no ven al atacante.
  const regions = new Set(targets.map((h) => h.getFlag?.(MOD, "encounter")).filter(Boolean));
  const mates = scene.tokens.filter((h) => !targets.includes(h) && !isPC(h) && isAlive(h) && h.getFlag?.(MOD, "selected") && regions.has(h.getFlag?.(MOD, "encounter")));
  const surprised = [...targets, ...mates].filter((h) => isEscondido(pcTok) || !canSee(scene, h, pcTok).seen);
  state.surprised ??= new Set();
  for (const h of surprised) state.surprised.add(h.id);
  // v1.1.18 (#1, decisión del 17/12 15:13): quien ataca tira la iniciativa con ventaja y su ataque queda guardado. Si está
  // escondido no ha habido ruido: los compañeros no acuden (antes «lo oían» y le encontraban antes de su turno: log 17/12, 11:40:36).
  const quiet = isEscondido(pcTok);
  (state.openers ??= new Set()).add(pcTok.id);
  v1118?.hold(pcTok, { ...(held ?? {}), targets });
  const pcs = scene.tokens.filter((t) => isPC(t) && isAlive(t) && !isLeaving(t));
  await addEvent({ type: "pc-attack-start", pc: pcTok.name, targets: targets.map((h) => h.name), surprised: surprised.map((h) => h.name), user });
  await ensureCombat(scene, pcs, seen, { kind: "pc-attack", at: Date.now(), user, quiet });
  await resolveHeldAttacks(ourCombat(scene.id));
  setTimeout(() => { for (const h of surprised) state.surprised?.delete(h.id); state.openers?.delete(pcTok.id); }, 60000);
}

async function ensureCombatInner(scene, pcs, seen, trigger) {
  const scope = game.settings.get(MOD, "combatScope");
  const pcIds = scope === "party" ? pcs.map((t) => t.id) : [...new Set(seen.map((p) => p.pcId))];
  // v1.1.8 (#11): un huido que un PJ vuelve a ver entra como hostil (pierde la marca de huido). Antes solo se quitaba al
  // sumarse a un combate existente: en uno nuevo quedaba sin hostiles y se cerraba solo (09/12 10:19–10:20, el bugbear:
  // 8 combates de ronda 1 en 54 s). Un huido que solo ve él al PJ (nadie le ve) no entra.
  const pcSees = (id) => seen.some((p) => p.hId === id && p.dir === "pj");
  const cand = [...new Set(seen.map((p) => p.hId))].map((id) => scene.tokens.get(id)).filter(Boolean);
  const gate = V118.combatWithFled(cand.map((t) => ({ fled: !!t.getFlag?.(MOD, "fled"), seen: pcSees(t.id) })));
  if (!gate.create) { await addEvent({ type: "combat-skip", scene: scene.name, reason: gate.why }); return; }
  const hIds = cand.filter((t) => !t.getFlag?.(MOD, "fled") || pcSees(t.id)).map((t) => t.id);
  const fledSeen = cand.filter((t) => t.getFlag?.(MOD, "fled") && pcSees(t.id) && isAlive(t));
  for (const t of fledSeen) {
    await t.unsetFlag(MOD, "fled").catch(() => {});
    await t.unsetFlag(MOD, "fleeing").catch(() => {});
    await addEvent({ type: "ai-flee-back", npc: t.name, why: "visto de nuevo" });
  }
  const hOk = await blockIncomplete(scene, hIds, "combate"); // v1.1.14 (#5)
  if (hIds.length && !hOk.length) { await addEvent({ type: "combat-skip", scene: scene.name, reason: "solo hay criaturas incompletas" }); return; }
  const wanted = [...pcIds, ...hOk];
  const adv = game.settings.get(MOD, "npcAmbushAdvantage") ? ambushIds(seen) : new Set();

  const existing = game.combats.find((c) => (c.scene?.id ?? c._source?.scene) === scene.id);
  const t0 = Date.now();
  // v1.0.1: solo tokens que siguen existiendo, con actor y que no están saliendo (sin combatientes nulos).
  const live = (id) => { const t = scene.tokens.get(id); return !!t?.actor && !isLeaving(t); };
  if (existing) {
    const have = new Set(existing.combatants.map((c) => c.tokenId));
    const missing = wanted.filter((id) => !have.has(id) && live(id));
    if (!missing.length) {
      await addEvent({ type: "combat-skip", scene: scene.name, combat: existing.id, reason: "ya existe con todos" });
      return;
    }
    await resetTurns(scene, missing);
    // v1.0.1: se vuelve a comprobar tras la espera (el token pudo borrarse mientras tanto).
    const still = missing.filter(live);
    if (!still.length) {
      await addEvent({ type: "combat-skip", scene: scene.name, combat: existing.id, reason: "los que faltaban ya no están (salieron o se borraron)" });
      return;
    }
    const created = await existing.createEmbeddedDocuments("Combatant", still.map((id) => combatantData(scene, id)));
    await dedupeCombatants(existing, "combat-add");
    state.counters.adds += 1;
    await addEvent({ type: "combat-add", scene: scene.name, combat: existing.id, started: existing.started, added: still.map((id) => scene.tokens.get(id)?.name ?? id) });
    // v1.1.6 (#12): un huido que vuelve al combate (por la visión o por un ataque) deja de ser huido.
    for (const id of still) {
      const tk = scene.tokens.get(id);
      if (tk?.getFlag?.(MOD, "fled")) { await tk.unsetFlag(MOD, "fled").catch(() => {}); await addEvent({ type: "ai-flee-back", npc: tk.name, why: "vuelve al combate" }); }
    }
    const npcs = (created ?? []).filter((c) => c && !c.hasPlayerOwner && c.actor && c.token);
    // v1.1.7 (#6): los PJ que se unen también tiran solos.
    const pcsJoined = (created ?? []).filter((c) => c && c.hasPlayerOwner && c.actor);
    if (pcsJoined.length) await autoInit(existing, pcsJoined, adv, "pj-joined");
    if (npcs.length) {
      await rollNpcInit(existing, npcs, adv, "npc-joined");
      await say(scene, `<p><b>${npcs.map((c) => c.name).join(", ")}</b> se une${npcs.length > 1 ? "n" : ""} al combate.</p>`);
    }
    // v0.5.0: si entra un hostil de otra región, sus compañeros no vistos también acuden.
    const mates = await joinRegionMates(existing, scene, { quiet: !!trigger.quiet });
    if (mates.length) await rollNpcInit(existing, mates, new Set(), "npc-oido");
    return;
  }
  await resetTurns(scene, wanted);
  if (!wanted.some(live)) return;
  const combat = await Combat.implementation.create({
    scene: scene.id,
    active: true,
    // v0.4.8: el plazo de iniciativa existe desde la creación (antes se fijaba después, y un evento en ese hueco empezaba
    // el combate sin iniciativas).
    flags: { [MOD]: { encounter: true, trigger: trigger.kind, createdAt: Date.now(), initDeadline: Date.now() + game.settings.get(MOD, "initiativeTimeoutSec") * 1000 } }
  });
  await combat.createEmbeddedDocuments("Combatant", wanted.filter(live).map((id) => combatantData(scene, id)));
  await dedupeCombatants(combat, "combat-create");
  // v0.5.0: hostiles de las mismas regiones que nadie ha visto: entran con el combatiente oculto (tiran iniciativa en
  // openEncounter, como el resto de hostiles).
  const mates = await joinRegionMates(combat, scene, { quiet: !!trigger.quiet });
  state.counters.combats += 1;
  await addEvent({
    type: "combat-create",
    scene: scene.name,
    combat: combat.id,
    trigger: trigger.kind,
    by: trigger.user ?? null,
    eventToCombatMs: Date.now() - trigger.at,
    createMs: Date.now() - t0,
    combatants: wanted.map((id) => scene.tokens.get(id)?.name),
    seenPairs: seen.map((p) => `${p.dir === "npc" ? `${p.h}→${p.pc}` : `${p.pc}→${p.h}`} (${p.dir}, ${p.via}, ${p.distFt} ft)`),
    ambush: [...adv].map((id) => scene.tokens.get(id)?.name),
    unseenJoined: mates.map((c) => c.name)
  });
  await openEncounter(combat, scene, seen, adv);
}

/* ======================= Inicio del combate ======================= */

const pendingTimers = new Map();

const ourCombat = (sceneId) =>
  game.combats.find((c) => c.getFlag(MOD, "encounter") && (c.scene?.id ?? c._source?.scene) === sceneId);

async function say(scene, html) {
  return ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: html, flags: { [MOD]: { notice: true, scene: scene?.id ?? null } } });
}

async function rollInit(combat, combatantIds, why) {
  state.rolling ??= new Set();
  if (!combatantIds.length) return;
  if (state.rolling.has(combat.id)) {
    await addEvent({ type: "initiative-skip", combat: combat.id, why, note: "ya había una tirada en curso" });
    return;
  }
  state.rolling.add(combat.id);
  try {
    await combat.rollInitiative(combatantIds);
    await addEvent({ type: "initiative-roll", combat: combat.id, why, names: combatantIds.map((id) => combat.combatants.get(id)?.name) });
  } catch (err) {
    state.counters.errors += 1;
    await addEvent({ type: "error", where: "rollInitiative", why, msg: err.message });
  } finally {
    state.rolling.delete(combat.id);
  }
}

// v1.1.7 (backlog 1.1.7 #6, decisión del 08/12 18:57): iniciativa automática para PJ y criaturas: ventaja si está Escondido
// (Sigilo) al tirar; las que añada dnd5e por estados se quitan. `adv` (emboscada por visión) no da ventaja: solo se anota.
// v1.1.17 (decisiones del 17/12): también da ventaja un rasgo (Assassinate), y un hostil sorprendido tira con desventaja.
// dnd5e: Combatant5e#getInitiativeRoll → Actor5e#getInitiativeRoll, que usa _cachedInitiativeRoll si existe.
function forcedInitiativeRoll(actor, { hidden = false, surprised = false, opener = false } = {}) {
  const base = actor.getInitiativeRoll?.();
  if (!base) return null;
  // La ventaja de la ficha cuenta si es de un rasgo; la de Invisible es de un estado.
  const trait = hasAssassinate(actor) || (V1117.formulaAdvantage(base.formula) && !actor.statuses?.has?.("invisible"));
  const { mode, why } = V1117.initiativeMode({ hidden, trait, surprised, opener });
  const formula = V1117.initiativeFormula(base.formula, mode);
  const done = (roll) => ({ roll, mode, why });
  try {
    const R = base.constructor;
    return done(new R(formula, base.data, { ...base.options, advantageMode: mode === "ventaja" ? 1 : mode === "desventaja" ? -1 : 0, configured: true }));
  } catch (err) {
    return done(new Roll(formula, base.data));
  }
}

async function autoInit(combat, combatants, adv, why) {
  const list = combatants.filter((c) => c?.actor && (c.initiative === null || c.initiative === undefined));
  if (!list.length) return;
  const cached = [];
  const modes = [];
  for (const c of list) {
    const hidden = isEscondido(c.token?.object ?? c.token);
    try {
      const surprised = !!state.surprised?.has?.(c.tokenId) && c.actor.type !== "character";
      const f = forcedInitiativeRoll(c.actor, { hidden, surprised, opener: !!state.openers?.delete?.(c.tokenId) }), r = f?.roll;
      if (r) { c.actor._cachedInitiativeRoll = r; cached.push(c.actor); }
      modes.push(`${c.name}: ${f?.mode ?? "normal"}${f && f.mode !== "normal" ? ` (${f.why})` : ""}${adv?.has?.(c.tokenId) ? " (emboscada, sin ventaja)" : ""} [${r?.formula ?? "?"}]`);
    } catch (err) {
      modes.push(`${c.name}: normal (sin fórmula: ${err.message})`);
    }
  }
  state.surprised?.clear?.();
  // v1.1.12 (#8, log del 14/12 12:41–12:42): con el ejecutor congelado, el jugador tiró su iniciativa (3) y después llegó la
  // tirada automática (10) y la pisó. Justo antes de tirar se vuelve a mirar: el que ya tiene iniciativa no se toca.
  const fresh = list.filter((c) => V1112.shouldAutoRollInitiative(combat.combatants.get(c.id)?.initiative));
  const skipped = list.filter((c) => !fresh.includes(c)).map((c) => `${c.name} (${combat.combatants.get(c.id)?.initiative})`);
  if (skipped.length) await addEvent({ type: "initiative-duplicate", combat: combat.id, why, kept: skipped, note: "ya tenía iniciativa: no se vuelve a tirar" });
  if (!fresh.length) { for (const a of cached) delete a._cachedInitiativeRoll; return; }
  try {
    await rollInit(combat, fresh.map((c) => c.id), why);
  } finally {
    for (const a of cached) delete a._cachedInitiativeRoll;
  }
  await addEvent({ type: "initiative-auto", combat: combat.id, why, modes });
}

// Nombre antiguo (los hostiles que se unen): misma regla para todos.
const rollNpcInit = (combat, npcCombatants, adv, why) => autoInit(combat, npcCombatants, adv, why);

// v1.0.0: Foundry (v13+) agrupa en el registro de combate a los combatientes con el mismo actor base, la misma
// disposición y la misma iniciativa. Agrupados, marcar a uno como derrotado (Midi) alcanzaba a los demás. Los empates
// entre criaturas del mismo actor se deshacen con centésimas: primero el de más Destreza, después al azar. Solo se baja
// la iniciativa de los que van detrás (N → N−0,01, N−0,02…), así que el orden respecto a los demás no cambia.
async function untieSameActor(combat, why) {
  if (!combat || !game.combats.has(combat.id)) return;
  const list = combat.combatants.map((c) => ({ id: c.id, name: c.name, actorId: c.actorId, disposition: c.token?.disposition ?? null,
    initiative: c.initiative, hasPlayerOwner: c.hasPlayerOwner, dex: Number(c.actor?.system?.abilities?.dex?.mod) || 0 }));
  const plan = untiePlan(list);
  // v1.0.1: empate entre un PJ y un hostil → primero el PJ (antes lo decidía Foundry: Avispa gigante 19 y Xandor 19).
  if (game.settings.get(MOD, "initiativeTiePc") !== false) {
    const after = list.map((c) => ({ ...c, initiative: plan.find((p) => p._id === c.id)?.initiative ?? c.initiative }));
    for (const p of pcTiePlan(after)) {
      const prev = plan.find((x) => x._id === p._id);
      if (prev) prev.initiative = p.initiative; else plan.push({ ...p, name: list.find((c) => c.id === p._id)?.name ?? p.name });
    }
  }
  if (!plan.length) return;
  try {
    await combat.updateEmbeddedDocuments("Combatant", plan.map(({ _id, initiative }) => ({ _id, initiative })));
    await addEvent({ type: "initiative-untie", combat: combat.id, why, changes: plan.map((p) => `${p.name}: ${p.from} → ${p.initiative}`) });
  } catch (err) {
    await addEvent({ type: "error", where: "initiative-untie", msg: err.message });
  }
}

async function openEncounter(combat, scene, seen, adv = new Set()) {
  const timeout = game.settings.get(MOD, "initiativeTimeoutSec");
  const deadline = Date.now() + timeout * 1000;
  await combat.setFlag(MOD, "initDeadline", deadline);
  const npcs = combat.combatants.filter((c) => !c.hasPlayerOwner);
  const pcs = combat.combatants.filter((c) => c.hasPlayerOwner);
  const quien = [...new Set(seen.map((p) => p.h))].join(", ");
  const ambush = adv.size ? `<p><b>¡Emboscada!</b> ${[...adv].map((id) => scene.tokens.get(id)?.name).join(", ")} os ha${adv.size > 1 ? "n" : ""} visto primero.</p>` : "";
  const text = `¡Combate! Os enfrentáis a ${quien}. La iniciativa se tira sola.`;
  await say(scene, `<h3>¡Combate!</h3><p>Os enfrentáis a <b>${quien}</b>.</p>${ambush}<p>La <b>iniciativa</b> se tira sola para todos (ventaja si atacas primero, si estabas escondido con Sigilo o por un rasgo).</p>`);
  game.socket.emit(`module.${MOD}`, { type: "encounter", sceneId: scene.id, combatId: combat.id, text });
  pullPlayers(scene, combat, "encuentro");
  await addEvent({ type: "encounter-open", scene: scene.name, combat: combat.id, deadline: new Date(deadline).toISOString(), pcs: pcs.map((c) => c.name), npcs: npcs.map((c) => c.name) });
  await rollNpcInit(combat, npcs, adv, "npc-auto");
  await autoInit(combat, pcs, adv, "pj-auto"); // v1.1.7 (#6)
  v1110?.offerAtInitiative(combat, pcs).catch(() => {}); // v1.1.10 (#6): Uncanny Metabolism al tirar la iniciativa (sin esperar)
  armTimer(combat.id, deadline);
  await checkStart(combat);
}

function armTimer(combatId, deadline) {
  clearTimeout(pendingTimers.get(combatId));
  pendingTimers.set(combatId, setTimeout(() => {
    const c = game.combats.get(combatId);
    if (c) checkStart(c, "timer");
  }, Math.max(0, deadline - Date.now()) + 500));
}

async function checkStart(combat, via = "event") {
  if (!state.executor || !combat?.getFlag(MOD, "encounter") || combat.started) return;
  // v0.4.8: un combate sin combatientes (aún creándose) nunca empieza.
  if (!combat.combatants.size) return;
  state.starting ??= new Set();
  if (state.starting.has(combat.id) || state.rolling?.has(combat.id)) return;
  const missing = combat.combatants.filter((c) => c.initiative === null || c.initiative === undefined);
  const deadline = combat.getFlag(MOD, "initDeadline") ?? 0;
  if (missing.length) {
    if (Date.now() < deadline) return;
    await addEvent({ type: "initiative-timeout", combat: combat.id, via, lateMs: Date.now() - deadline, names: missing.map((c) => c.name) });
    await rollInit(combat, missing.map((c) => c.id), "timeout");
    if (combat.combatants.some((c) => c.initiative === null || c.initiative === undefined)) return;
  }
  state.starting.add(combat.id);
  try {
    // v1.0.2: desempate ANTES de empezar (registro del 29/11: León B 5 y Xandor 5; el combate empezó con el León y el
    // desempate llegó 150 ms después, con el León ya actuando). El desempate retardado de updateCombatant queda sin efecto.
    clearTimeout(state.untie?.get(combat.id));
    await untieSameActor(combat, "antes de empezar");
    await combat.startCombat();
    clearTimeout(pendingTimers.get(combat.id));
    pendingTimers.delete(combat.id);
    const order = combat.turns.map((c) => `${c.name} (${c.initiative})`).join(", ");
    await addEvent({ type: "combat-start", combat: combat.id, via, order, firstTurn: combat.combatant?.name ?? null,
      pcsHp: pcHpSnapshot(combat.combatants.filter((c) => c.hasPlayerOwner).map((c) => c.actor)) });
    const scene = combat.scene ?? game.scenes.get(combat._source?.scene);
    if (scene) await say(scene, `<p><b>Empieza el combate.</b> Orden: ${order}.</p><p>Turno de <b>${combat.combatant?.name ?? "?"}</b>.</p>`);
  } catch (err) {
    state.counters.errors += 1;
    await addEvent({ type: "error", where: "startCombat", msg: err.message });
  } finally {
    state.starting.delete(combat.id);
  }
  await resolveHeldAttacks(combat);
  driveTurn(combat, "combat-start");
}

/** v1.1.18 (#1): ataques que se pidieron antes de la iniciativa. */
async function resolveHeldAttacks(combat) {
  await v1118?.resolveHeld(combat).catch((err) => addEvent({ type: "error", where: "held-attack", msg: err.message }));
}

function checkPendingStarts(via) {
  for (const c of game.combats) if (c.getFlag(MOD, "encounter") && !c.started) checkStart(c, via);
}

function movementBlock(doc, changes) {
  if (game.user.isGM || !game.settings.get(MOD, "lockMovement")) return null;
  if (!["x", "y", "elevation"].some((k) => k in changes)) return null;
  // v0.6.0.5: un PJ a 0 PG (inconsciente) o muerto no puede moverse, esté o no en combate.
  // v1.1.6 (#1): solo en las instancias de mazmorra (antes en cualquier escena).
  if (!inInstance(doc.parent, "movementBlock")) return null;
  if (isPC(doc) && doc.actor) {
    const hp = hpOf(doc).value;
    if (doc.actor.statuses?.has?.("dead")) return "Tu personaje está muerto: no puede moverse.";
    if ((hp !== null && hp <= 0) || doc.actor.statuses?.has?.("unconscious")) return "Tu personaje está a 0 PG (inconsciente): no puede moverse.";
  }
  const combat = ourCombat(doc.parent?.id);
  if (!combat || !combat.combatants.some((c) => c.tokenId === doc.id)) return null;
  if (!combat.started) return "Esperando iniciativa: no puedes moverte hasta que empiece el combate.";
  if (combat.combatant?.tokenId !== doc.id) return `No es tu turno (turno de ${combat.combatant?.name ?? "?"}).`;
  return null;
}

function combatantData(scene, tokenId) {
  const t = scene.tokens.get(tokenId);
  return { tokenId, sceneId: scene.id, actorId: t?.actorId ?? null, hidden: false };
}

/* ======================= IA de NPC: turno ======================= */

// v0.6.2: la clave del turno no lleva el índice del turno. Al borrar un combatiente anterior al actual (un PJ que sale de
// la mazmorra, un hostil Hidden, un duplicado), Foundry reajusta el índice para mantener al combatiente actual; con el
// índice en la clave, la IA de ese NPC se cortaba y volvía a empezar su turno. Un combatiente juega una vez por ronda.
const turnKey = (c) => `${c.id}:${c.round}:${c.combatant?.id ?? "-"}`;
const INCAP = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"];

function sceneOfCombat(combat) {
  return combat.scene ?? game.scenes.get(combat._source?.scene) ?? null;
}

/* ======================= Fin del combate, invisibilidad y escena de los jugadores (v0.4.4) ======================= */
// Decisiones (13/10/2026):
// - Victoria: todos los hostiles de la región del encuentro (los elegidos y visibles; si no hay región, los del combate) a 0 PG.
// - Derrota: todos los PJ del combate a 0 PG.
// - XP: se acumula en la escena (flag xpPool) y se entrega al completar la mazmorra (fase posterior). Derrota = 0.
// - Invisible: termina al hacer una tirada de ataque, causar daño o lanzar un conjuro (como el conjuro Invisibilidad 2024).
// - Al empezar un combate, los jugadores con PJ en él pasan a ver su escena.

const downed = (t) => !!t?.actor?.statuses?.has?.("dead") || (hpOf(t).value !== null && hpOf(t).value <= 0);

function combatSides(combat) {
  const scene = sceneOfCombat(combat);
  if (!scene) return null;
  const toks = combat.combatants.map((c) => scene.tokens.get(c.tokenId)).filter(Boolean);
  const pcs = toks.filter(isPC);
  // v1.0.1: cualquier no-PJ del combate que no sea amistoso cuenta como hostil (antes solo los de disposición hostil: uno
  // con otra disposición no impedía la victoria).
  const hostilesInCombat = toks.filter((t) => !isPC(t) && t.disposition !== C().FRIENDLY);
  // v0.5.0: las regiones del combate quedan en sus flags (si el GM retira al último hostil de una región, sigue contando).
  const regions = new Set([...(combat.getFlag(MOD, "regions") ?? []), ...hostilesInCombat.map((t) => t.getFlag(MOD, "encounter")).filter(Boolean)]);
  const fromRegions = scene.tokens.filter((t) => !isPC(t) && regions.has(t.getFlag(MOD, "encounter"))
    && t.getFlag(MOD, "selected") && t.actor);
  // v0.5.0: los retirados del combate por el GM (Hidden) siguen contando como Hidden para el final.
  const removed = (combat.getFlag(MOD, "gmRemoved") ?? []).map((id) => scene.tokens.get(id)).filter((t) => t?.actor);
  const all = [...new Map([...hostilesInCombat, ...fromRegions, ...removed].map((t) => [t.id, t])).values()];
  // v0.4.10: los hostiles Hidden (ocultos por el GM) no cuentan para la victoria ni para la XP.
  // Uno retirado por el GM que vuelve a mostrarse no cuenta hasta que un PJ lo vea y entre de nuevo al combate.
  const inCombat = new Set(hostilesInCombat.map((t) => t.id));
  const outByGm = (t) => !inCombat.has(t.id) && !!t.getFlag(MOD, "gmRemoved");
  // v1.1.0: los que huyeron (flag fled) no cuentan para la victoria ni dan XP.
  // v1.1.6 (#11): un muerto oculto por el módulo (deadHidden) cuenta como derrotado y da XP.
  // v1.1.6 (#12): un huido que muere (volvió y lo mataron, con la marca aún puesta) cuenta como derrotado.
  const deadHidden = (t) => !!t.getFlag(MOD, "deadHidden");
  const fledAlive = (t) => !!t.getFlag(MOD, "fled") && isAlive(t);
  const hostiles = all.filter((t) => deadHidden(t) || (!t.hidden && !outByGm(t) && !fledAlive(t)));
  const hiddenHostiles = all.filter((t) => !deadHidden(t) && (t.hidden || outByGm(t)));
  const fled = all.filter((t) => !deadHidden(t) && fledAlive(t) && !t.hidden);
  return { scene, pcs, hostiles, hiddenHostiles, fled, regions: [...regions] };
}

function rewardsXpFactors() { try { return game.settings.get(MOD, SETTING_REWARDS)?.xpFactors; } catch (err) { return null; } }

async function checkCombatEnd(combat, via) {
  if (!state.executor || !combat?.getFlag(MOD, "encounter") || !combat.started || !game.combats.has(combat.id)) return null;
  state.ending ??= new Set();
  if (state.ending.has(combat.id)) return "terminando";
  const sides = combatSides(combat);
  if (!sides || !sides.pcs.length) return null;
  // v1.1.6 (#12): sin hostiles que puedan seguir. Antes se salía sin hacer nada y el combate se quedaba colgado (log del
  // 04/12, 16:36–16:41: el único hostil huyó y, al volver y morir, seguía con la marca de huido).
  let fledEnd = false;
  if (!(sides.hostiles.length + sides.hiddenHostiles.length)) {
    const end = V116.noHostilesEnd({ pcsAlive: sides.pcs.filter((t) => isAlive(t)).length, alive: 0, hidden: 0, dead: 0, fled: sides.fled?.length ?? 0 });
    if (!end) return null;
    fledEnd = end.result === "huida";
  }
  const victory = !fledEnd && sides.hostiles.every(downed);
  // v1.0.0: con "Derrota del grupo = tras las salvaciones", un PJ a 0 PG que aún tira salvaciones no cuenta como caído.
  const defeatMode = game.settings.get(MOD, "defeatMode") === "deathSaves" ? "deathSaves" : "zero";
  const defeat = !victory && !fledEnd && sides.pcs.every((t) => pcIsOut(t.actor, defeatMode, MOD));
  if (!victory && !defeat && !fledEnd) return null;
  state.ending.add(combat.id);
  try {
    const { scene } = sides;
    const xp = victory ? sides.hostiles.reduce((s, t) => s + crToXp(t.actor?.system?.details?.cr ?? 0), 0) : 0;
    let pool = Number(scene.getFlag(MOD, "xpPool")) || 0;
    if (xp) { pool += xp; await scene.setFlag(MOD, "xpPool", pool); }
    // v1.1.15: lo que se anuncia lleva el factor de XP de cada región; xp y xpPool siguen siendo la XP sin factor.
    const shown = xpByDifficulty(victory ? sides.hostiles.map((t) => ({ xp: crToXp(t.actor?.system?.details?.cr ?? 0), ...regionStepOf(core, scene, t) })) : [], rewardsXpFactors(), scene.getFlag(MOD, "encounters")?.party?.level);
    const shownPool = (Number(scene.getFlag(MOD, "xpShown")) || 0) + shown.total;
    if (shown.total) await scene.setFlag(MOD, "xpShown", shownPool);
    // v1.0.1 (diagnóstico): hostiles vivos de la escena que no cuentan para este combate, con el motivo.
    const counted = new Set([...sides.hostiles, ...sides.hiddenHostiles].map((t) => t.id));
    const aliveOutside = scene.tokens.filter((t) => !isPC(t) && t.disposition === C().HOSTILE && isAlive(t) && t.getFlag(MOD, "selected") && !counted.has(t.id))
      .map((t) => `${t.name} (${t.getFlag(MOD, "fled") ? "huido" : t.hidden ? "oculto" : "otra región"}: ${t.getFlag(MOD, "encounter") ?? "sin región"})`); // v1.1.1 (punto 11)
    await addEvent({ type: "combat-end", combat: combat.id, scene: scene.name, result: victory ? "victoria" : fledEnd ? "huida" : "derrota", via, round: combat.round,
      xp, xpPool: pool, xpFactored: shown.total, regions: sides.regions, hostiles: sides.hostiles.map((t) => `${t.name} ${hpOf(t).value}`), ignoredHidden: sides.hiddenHostiles.map((t) => t.name), pcs: sides.pcs.map((t) => `${t.name} ${hpOf(t).value}`), aliveOutside });
    Hooks.callAll(`${MOD}.combatEnd`, { scene, combat, xp, victory }); // v0.6.0: XP acumulada en la partida
    if (fledEnd) await say(scene, `<h3>Huyen</h3><p>Los enemigos que quedaban han huido (${sides.fled.map((t) => t.name).join(", ")}). El combate termina sin su XP; si vuelven, empieza otro.</p>`);
    else if (victory) await say(scene, `<h3>¡Victoria!</h3><p>No quedan enemigos en pie${sides.regions.length ? ` en ${sides.regions.join(", ")}` : ""}. XP del combate: <b>${shown.total}</b> (acumulada: ${shownPool}; se entrega al completar la mazmorra).</p>`);
    else await say(scene, `<h3>Derrota</h3><p>Todo el grupo ha caído. El combate termina.</p>`);
    clearTimeout(pendingTimers.get(combat.id));
    // v1.1.0 (log del 30/11, 20:39:50): el combate puede cerrarse durante un turno de la IA (el último golpe deja al
    // grupo a 0 PG); se marca antes de borrarlo para que el final del turno no intente pasarlo ("reading '_id'").
    // v1.1.4 (#12): se marca antes de quitar el plazo para que el vigilante no lo cierre como "vigilante".
    state.closingCombats.add(combat.id);
    state.aiDeadline.delete(combat.id);
    await combat.delete();
    return victory ? "victoria" : fledEnd ? "huida" : "derrota";
  } catch (err) {
    state.counters.errors += 1;
    await addEvent({ type: "error", where: "checkCombatEnd", msg: err.message });
    return null;
  } finally {
    state.ending.delete(combat.id);
  }
}

// v0.5.0: retira del combate a un hostil que el GM ha pasado a Hidden. Queda anotado en el combate (flag gmRemoved) para
// el final del combate y para que no vuelva a entrar "por el ruido".
async function removeHiddenCombatant(combat, cbt, tokenDoc) {
  state.removing ??= new Set();
  if (state.removing.has(cbt.id)) return;
  state.removing.add(cbt.id);
  try {
    const wasCurrent = combat.started && combat.combatant?.id === cbt.id;
    const removed = [...new Set([...(combat.getFlag(MOD, "gmRemoved") ?? []), tokenDoc.id])];
    await combat.setFlag(MOD, "gmRemoved", removed);
    await tokenDoc.update({ [`flags.${MOD}.gmRemoved`]: true, [`flags.${MOD}.heard`]: false }, { [MOD]: { setup: true } });
    await cbt.delete();
    state.lastSeen.delete(tokenDoc.id);
    await addEvent({ type: "gm-hide", npc: tokenDoc.name, hidden: true, combat: combat.id, action: "retirado del combate", wasCurrent, started: combat.started, now: combat.combatant?.name ?? null });
    if (!game.combats.has(combat.id)) return;
    if (combat.started) {
      if (await checkCombatEnd(combat, "hidden-gm")) return;
      // Si era su turno, el turno pasa al siguiente: que la IA lo juegue si es un hostil.
      if (wasCurrent) driveTurn(combat, "hidden-gm");
    }
  } catch (err) {
    state.counters.errors += 1;
    await addEvent({ type: "error", where: "removeHiddenCombatant", npc: tokenDoc.name, msg: err.message });
  } finally {
    state.removing.delete(cbt.id);
  }
}

function checkEndForActor(actor, via) {
  for (const c of game.combats) {
    if (!c.getFlag(MOD, "encounter") || !c.started) continue;
    if (c.combatants.some((x) => x.actor?.id === actor.id || x.actorId === actor.id) || combatSides(c)?.hostiles.some((t) => t.actor?.id === actor.id)) {
      checkCombatEnd(c, via);
    }
  }
}

async function endInvisibility(tokenDoc, why) {
  const actor = tokenDoc?.actor;
  if (!actor || !isInvisible(tokenDoc)) return false;
  state.unhiding ??= new Set();
  if (state.unhiding.has(tokenDoc.id)) return false;
  state.unhiding.add(tokenDoc.id);
  try {
    // Efectos del propio actor (estado o conjuro). Los de objetos (rasgo permanente) no se tocan.
    const own = actor.effects.filter((e) => e.statuses?.has?.("invisible"));
    for (const e of own) await e.delete();
    if (actor.statuses?.has?.("invisible")) await actor.toggleStatusEffect("invisible", { active: false }).catch(() => {});
    const still = isInvisible(tokenDoc);
    await tokenDoc.setFlag(MOD, "revealed", true).catch(() => {});
    await addEvent({ type: "invisible-ended", token: tokenDoc.name, why, removed: own.length, still });
    if (!still) await say(tokenDoc.parent, `<p><b>${tokenDoc.name}</b> deja de ser invisible (${why}).</p>`);
    return !still;
  } catch (err) {
    await addEvent({ type: "error", where: "endInvisibility", msg: err.message });
    return false;
  } finally {
    state.unhiding.delete(tokenDoc.id);
  }
}

// Reglas 2024, estado Invisible – "Ataques afectados": las tiradas de ataque contra el invisible tienen desventaja y
// las suyas, ventaja; no contra (ni de) una criatura que pueda verlo de alguna forma (vista ciega, visión verdadera,
// ver invisibilidad dentro de su alcance). "Sorpresa" (ventaja en iniciativa) ya la aplica dnd5e 5.3.3
// (CONFIG.DND5E.conditionEffects.initiativeAdvantage). "Oculto": sin efecto aún (la IA no lanza conjuros).
// v0.6.1.2 (decisión 21): motivos de "no lo ve" que no ocultan la posición. Solo Escondido (Sigilo) la oculta; Invisible
// tiene sus propias reglas (arriba); otro nivel de la escena no cuenta.
const UNSEEN_REASONS = new Set(["oscuridad", "muro", "sin-vision", "distancia"]);
// v0.7.0: motivo legible para el jugador ("no ve a … (oscuridad)" se entendía como que no había línea de visión).
const UNSEEN_ES = {
  oscuridad: "hay línea de visión, pero está a oscuras y no tiene visión en la oscuridad que llegue",
  muro: "un muro o una puerta cerrada tapa la vista",
  "sin-vision": "su token no tiene la visión activada",
  distancia: "está más lejos que la distancia máxima de visión configurada"
};
const whyEs = (w) => String(w).replace(/\((oscuridad|muro|sin-vision|distancia)\)$/, (m, r) => `(${UNSEEN_ES[r]})`);
/** ¿Sabe `viewer` dónde está `target`? v = resultado de canSee. Lo ve, o no está Escondido ni en otro nivel. */
const locates = (v) => !!v?.seen || (v?.reason !== "escondido" && v?.reason !== "nivel");

function invisibilityMods(scene, attacker, target) {
  const out = { advantage: false, disadvantage: false, why: [] };
  if (!scene || !attacker || !target) return out;
  try {
    if (isInvisible(attacker) && !canSee(scene, target, attacker).seen) { out.advantage = true; out.why.push(`${attacker.name} invisible`); }
    if (isInvisible(target) && !canSee(scene, attacker, target).seen) { out.disadvantage = true; out.why.push(`${target.name} invisible`); }
    // v0.5.1: Escondido (Sigilo) funciona como Invisible frente a quien no lo ha encontrado.
    if (!isInvisible(attacker) && isEscondido(attacker) && !canSee(scene, target, attacker).seen) { out.advantage = true; out.why.push(`${attacker.name} escondido`); }
    if (!isInvisible(target) && isEscondido(target) && !canSee(scene, attacker, target).seen) { out.disadvantage = true; out.why.push(`${target.name} escondido`); }
    // v0.6.1.2 (decisión 21, reglas 2024 "atacantes y objetivos que no se ven"): sin ver al otro por oscuridad, muro,
    // distancia o falta de visión → ventaja si el objetivo no ve al atacante, desventaja si el atacante no ve al objetivo.
    if (!out.advantage) {
      const ts = canSee(scene, target, attacker);
      if (!ts.seen && UNSEEN_REASONS.has(ts.reason)) { out.advantage = true; out.why.push(`${target.name} no ve a ${attacker.name} (${ts.reason})`); }
    }
    if (!out.disadvantage) {
      const as = canSee(scene, attacker, target);
      if (!as.seen && UNSEEN_REASONS.has(as.reason)) { out.disadvantage = true; out.why.push(`${attacker.name} no ve a ${target.name} (${as.reason})`); }
    }
  } catch (err) {
    console.warn(`${MOD} | invisibilityMods`, err);
  }
  return out;
}

/* ----------------------- Estados 2024: ventaja, desventaja y crítico automático (v0.5.0) ----------------------- */
// Decisión del 13/10/2026: para la IA y para las tiradas de los jugadores.
// - Del atacante: Derribado, Cegado, Apresado, Envenenado → desventaja; Asustado → desventaja si ve la fuente de su miedo
//   (si no se conoce la fuente, se aplica); Agarrado → desventaja contra quien no sea su agarrador (si se conoce).
// - Del objetivo: Derribado → ventaja a 5 ft o menos, desventaja más lejos; Cegado, Apresado, Paralizado, Aturdido,
//   Inconsciente, Petrificado → ventaja. Paralizado o Inconsciente: un impacto a 5 ft o menos es crítico.
// - Salvaciones: Paralizado, Aturdido, Inconsciente y Petrificado fallan solas las de Fue y Des. La desventaja de Des por
//   Apresado y la de los ataques por Envenenado ya las aplica dnd5e 5.3.3 en las salvaciones (no se duplica).
// La ventaja y la desventaja no se acumulan: con una de cada, tirada normal.
const ADV_AGAINST = ["blinded", "restrained", "paralyzed", "stunned", "unconscious", "petrified"];
const AUTO_CRIT_5FT = ["paralyzed", "unconscious"];
const SAVE_AUTOFAIL_STR_DEX = ["paralyzed", "stunned", "unconscious", "petrified"];
const STATUS_ES = { prone: "derribado", blinded: "cegado", restrained: "apresado", poisoned: "envenenado", frightened: "asustado",
  grappled: "agarrado", paralyzed: "paralizado", stunned: "aturdido", unconscious: "inconsciente", petrified: "petrificado", invisible: "invisible" };
const COMBAT_STATUSES = ["prone", "blinded", "restrained", "poisoned", "frightened", "grappled", "paralyzed", "stunned", "unconscious", "petrified"];
const hasStatus = (t, s) => !!(t?.actor?.statuses?.has?.(s) || t?.hasStatusEffect?.(s));
const statusList = (t) => COMBAT_STATUSES.filter((s) => hasStatus(t, s)).map((s) => STATUS_ES[s]);

// Fuente de un estado (asustado: quién le da miedo; agarrado: quién lo agarra). Primero la marcada con npc.condition; si
// no, el origen del efecto (conjuro o rasgo de otra criatura). null = desconocida.
function statusSource(t, status) {
  const scene = t?.parent;
  if (!scene) return null;
  const flagged = t.getFlag?.(MOD, `source.${status}`);
  if (flagged) {
    const s = scene.tokens.get(flagged) ?? scene.tokens.find((x) => x.name === flagged);
    if (s) return s;
  }
  const eff = t.actor?.effects?.find?.((e) => e.statuses?.has?.(status) && e.origin);
  if (!eff) return null;
  try {
    const o = fromUuidSync(eff.origin, { strict: false });
    const a = o instanceof Actor ? o : o?.actor ?? (o?.parent instanceof Actor ? o.parent : null);
    if (!a || a.id === t.actor?.id) return null;
    return (a.isToken ? a.token : null) ?? scene.tokens.find((x) => x.actor?.id === a.id) ?? null;
  } catch (err) {
    return null;
  }
}

// Distancia en pies entre dos tokens (casillas más cercanas de sus huellas, regla de diagonales de la escena).
function tokenDistFt(scene, a, b) {
  const g = gridInfo(scene);
  if (!g.ok) return dist(tokenCenter(a, scene), tokenCenter(b, scene)) / gridOf(scene).pxPerUnit;
  const fa = bodyCells(a, g), fb = bodyCells(b, g);
  return Math.min(...fa.map((c) => distToCells(c, fb, g)));
}

// v1.1.1 (punto 7): cobertura con las reglas del SRD 5.2.1 en rejilla: desde una esquina del atacante, líneas a las 4
// esquinas de una casilla del objetivo; el atacante elige la esquina y la casilla más favorables. Muros (de visión) →
// media (1–2 líneas), tres cuartos (3–4) o total (todas, desde todas las esquinas); otra criatura en medio → media.
function segHitsRect(a, b, r) {
  const inside = (p) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
  if (inside(a) || inside(b)) return true;
  const edges = [[{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }], [{ x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }], [{ x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }], [{ x: r.x0, y: r.y1 }, { x: r.x0, y: r.y0 }]];
  return edges.some(([p, q]) => segT(a, b, p, q) !== null);
}
function coverOf(scene, attacker, target) {
  try {
    const g = gridInfo(scene);
    if (!g.ok || !attacker || !target) return { level: "none", ac: 0 };
    const size = g.size, ins = size * 0.04, lvl = attacker.level ?? null;
    const corners = (cell) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: (cell.c + dx) * size + (dx ? -ins : ins), y: (cell.r + dy) * size + (dy ? -ins : ins) }));
    const aCorners = bodyCells(attacker, g).flatMap(corners);
    const tCells = bodyCells(target, g);
    const others = scene.tokens.filter((t) => t.id !== attacker.id && t.id !== target.id && !t.hidden && t.actor && isAlive(t))
      .map((t) => { const p = posOf(t); return { name: t.name, x0: p.x + 1, y0: p.y + 1, x1: p.x + t.width * size - 1, y1: p.y + t.height * size - 1 }; });
    const rows = [];
    const hits = new Map(); // v1.1.7 (#28): quién tapa (nombre → veces)
    let wallHits = 0;
    for (const a of aCorners) {
      for (const cell of tCells) {
        let wall = 0, creature = 0;
        for (const q of corners(cell)) {
          if (wallsBlock(scene, "sight", a, q, lvl).blocked) { wall += 1; wallHits += 1; }
          else {
            const r = others.find((o) => segHitsRect(a, q, o));
            if (r) { creature += 1; hits.set(r.name, (hits.get(r.name) ?? 0) + 1); }
          }
        }
        rows.push({ wall, creature, total: 4 });
      }
    }
    const res = V111.coverFromCorners(rows);
    const blockers = [...[...hits.keys()].map((name) => ({ kind: "token", name })), ...(wallHits ? [{ kind: "wall" }] : [])];
    return { ...res, cause: V117.coverCause({ level: res.level, blockers }) };
  } catch (err) {
    console.warn(`${MOD} | cobertura`, err);
    return { level: "none", ac: 0 };
  }
}

/** v1.1.15: ¿le da el sol? Iluminación global de día en un mapa exterior (ciudad o campo abierto) y sin oscuridad mágica encima. */
function inSun(scene, t) {
  if (!globalLightActive(scene) || (scene.environment?.darknessLevel ?? 0) >= 0.5) return false;
  const p = tokenCenter(t, scene);
  const regs = encounterRegions(scene), own = t.getFlag?.(MOD, "encounter");
  const here = regs.find((r) => r.region.name === own) ?? regs.find((r) => pointInRegion(r.region, p));
  return ["ciudad", "campo"].includes(here?.style ?? null) && !darknessAt(scene, p);
}
/** v1.1.15: ¿está en luz brillante? De día con iluminación global, o dentro del radio brillante de una luz. */
const inBright = (scene, t) => isLit(scene, tokenCenter(t, scene), { bright: true }).lit;

/** v1.1.17 (#10): ¿ha tenido ya turno en esta ronda? (el que está jugando cuenta). */
function hasActed(combat, tokenId) {
  const order = combat?.turns?.length ? [...combat.turns] : listOf(combat?.combatants).sort((a, b) => (Number(b.initiative) || 0) - (Number(a.initiative) || 0));
  const i = order.findIndex((c) => c.tokenId === tokenId), now = order.findIndex((c) => c.id === combat?.combatant?.id);
  return i < 0 || now < 0 || i <= now;
}

/**
 * v1.1.17 (#15): desventaja de un ataque a distancia de un PJ (enemigo pegado o alcance largo). Antes la ponía Midi; con el motor
 * propio nadie. Modifica `m` (advantage, disadvantage, why, advMode).
 */
function applyRangedEdge(m, scene, attacker, target, activity, mode = null) {
  if (!isPC(attacker) || activity?.type !== "attack" || combatApi?.useMidi?.()) return m;
  const item = activity.item ?? activity.parent?.parent ?? null, props = new Set(item?.system?.properties ?? []), range = item?.system?.range ?? {};
  const distFt = tokenDistFt(scene, attacker, target), reach = Number(range.reach) || (props.has("rch") ? 10 : 5);
  const thrown = /thrown/.test(String(mode ?? "")) || (props.has("thr") && distFt > reach + 0.01);
  const ranged = activity.attack?.type?.value === "ranged" || thrown;
  if (!ranged) return m;
  const near = scene.tokens.filter((h) => h.actor && !isPC(h) && !h.hidden && h.disposition === C().HOSTILE && isAlive(h) && !INCAP.some((st) => h.actor.statuses?.has?.(st))
    && tokenDistFt(scene, attacker, h) <= 5 + 1e-6 && canSee(scene, h, attacker).seen).map((h) => h.name);
  const spell = item?.type === "spell" || activity.attack?.type?.classification === "spell", base = String(item?.system?.type?.baseItem ?? "");
  const why = V1117.rangedDisadvantage({ ranged, near, distFt, rangeFt: range.value, longFt: range.long, spell, crossbow: /crossbow/.test(base), firearm: props.has("fir") || /pistol|musket/.test(base),
    feats: listOf(attacker.actor.items).filter((i) => i.type === "feat").map((i) => `${i.system?.identifier ?? ""} ${i.name ?? ""} ${i.flags?.babele?.originalName ?? ""}`).join("|") });
  if (why.length) { m.disadvantage = true; m.why.push(...why); }
  if ("advMode" in m) m.advMode = m.advantage && m.disadvantage ? "normal" : m.advantage ? "ventaja" : m.disadvantage ? "desventaja" : "normal";
  return m;
}

function conditionMods(scene, attacker, target, distFt = null, { ability = "" } = {}) {
  const out = { advantage: false, disadvantage: false, why: [], autoCrit: false };
  if (!scene || !attacker || !target) return out;
  try {
    const d = distFt ?? tokenDistFt(scene, attacker, target);
    const near = d <= 5 + 1e-6;
    const A = (s) => hasStatus(attacker, s), T = (s) => hasStatus(target, s);
    for (const s of ["prone", "blinded", "restrained", "poisoned"]) if (A(s)) { out.disadvantage = true; out.why.push(`${attacker.name} ${STATUS_ES[s]}`); }
    if (A("frightened")) {
      const src = statusSource(attacker, "frightened");
      if (!src || canSee(scene, attacker, src).seen) { out.disadvantage = true; out.why.push(`${attacker.name} asustado${src ? ` (ve a ${src.name})` : ""}`); }
    }
    if (A("grappled")) {
      const src = statusSource(attacker, "grappled");
      if (src && src.id !== target.id) { out.disadvantage = true; out.why.push(`${attacker.name} agarrado por ${src.name}`); }
    }
    if (T("prone")) {
      if (near) { out.advantage = true; out.why.push(`${target.name} derribado (a 5 ft)`); }
      else { out.disadvantage = true; out.why.push(`${target.name} derribado (a más de 5 ft)`); }
    }
    for (const s of ADV_AGAINST) if (T(s)) { out.advantage = true; out.why.push(`${target.name} ${STATUS_ES[s]}`); }
    // v1.1.17 (#10): Assassinate.
    if (isPC(attacker) && hasAssassinate(attacker.actor)) {
      const cb = ourCombat(scene.id);
      if (V1117.assassinAdvantage({ has: !!cb?.started, round: cb?.round, targetActed: hasActed(cb, target.id) })) { out.advantage = true; out.why.push(`${target.name} aún no ha actuado (Assassinate)`); }
    }
    // v1.1.11 (#5): Esquivar / Patient Defense (estado `dodging`): desventaja si el objetivo ve al atacante y puede moverse.
    if (T("dodging")) {
      const statuses = [...(target.actor?.statuses ?? [])];
      const mv = target.actor?.system?.attributes?.movement ?? {};
      const speedFt = Math.max(0, ...["walk", "fly", "swim", "climb", "burrow"].map((k) => Number(mv[k]) || 0));
      const dg = V1111.dodgeDisadvantage({ statuses, speedFt, seesAttacker: canSee(scene, target, attacker).seen });
      if (dg.applies) { out.disadvantage = true; out.why.push(`${target.name} esquivando`); }
      else if (dg.why) out.why.push(`${target.name}: ${dg.why}`);
    }
    if (near && AUTO_CRIT_5FT.some(T)) out.autoCrit = true;
    // v1.1.3 (backlog 1.1.3 #4): Armadura adamantina (o efecto sin críticos): tampoco hay crítico automático.
    if (out.autoCrit) { const imm = v113?.critImmunityOf(target.actor); if (imm) { out.autoCrit = false; out.critImmune = imm; } }
    // v0.5.1: apretándose (espacio de un tamaño menor).
    if (isSqueezing(attacker)) { out.disadvantage = true; out.why.push(`${attacker.name} apretándose`); }
    if (isSqueezing(target)) { out.advantage = true; out.why.push(`${target.name} apretándose`); }
    // v1.1.4 (#7, #27): Tácticas de manada y Provocado (Goading Attack).
    const e4 = v114?.edgeMods(attacker, target);
    if (e4?.advantage) out.advantage = true;
    if (e4?.disadvantage) out.disadvantage = true;
    if (e4?.why?.length) out.why.push(...e4.why);
    // v1.1.15 (lote 1): rasgos de criatura (sol, ensangrentado, aura de autoridad, forma borrosa…) y penalizadores.
    const ce = creature?.attackEdge(scene, attacker, target, ability);
    if (ce?.advantage) out.advantage = true;
    if (ce?.disadvantage) out.disadvantage = true;
    if (ce?.why?.length) out.why.push(...ce.why);
    // v1.1.8 (#14): Capa de desplazamiento del objetivo (texto 2024): desventaja si está activa.
    const dp = v118?.displacementMods(target);
    if (dp?.disadvantage) out.disadvantage = true;
    if (dp?.why?.length) out.why.push(...dp.why);
    // v1.1.1 (punto 1): marcas de ventaja/desventaja (Saeta guiada, Debilitar, Hostigar…).
    const mk = v111?.marksFor(attacker, target);
    if (mk?.advantage) out.advantage = true;
    if (mk?.disadvantage) out.disadvantage = true;
    if (mk?.why?.length) out.why.push(...mk.why);
  } catch (err) {
    console.warn(`${MOD} | conditionMods`, err);
  }
  return out;
}

// Invisible + estados. advMode: ventaja | desventaja | normal (las dos se anulan).
function combinedMods(scene, attacker, target, distFt = null, opts = {}) {
  const i = invisibilityMods(scene, attacker, target);
  const c = conditionMods(scene, attacker, target, distFt, opts);
  const advantage = i.advantage || c.advantage, disadvantage = i.disadvantage || c.disadvantage;
  return { advantage, disadvantage, why: [...i.why, ...c.why], autoCrit: c.autoCrit,
    advMode: advantage && disadvantage ? "normal" : advantage ? "ventaja" : disadvantage ? "desventaja" : "normal" };
}

function rollerContext(actor) {
  const scene = canvas?.scene;
  if (!actor || !inDungeon(scene)) return null;
  const attacker = (actor.isToken ? actor.token : null) ?? scene.tokens.find((t) => t.actor?.id === actor.id);
  if (!attacker || attacker.parent?.id !== scene.id) return null;
  const targets = [...(game.user.targets ?? [])].map((t) => t.document).filter((d) => d?.parent?.id === scene.id);
  if (targets.length !== 1) return null;
  return { scene, attacker, target: targets[0] };
}

// En el cliente de quien tira (jugador o GM): fija ventaja/desventaja por defecto en el diálogo de ataque.
// v0.5.0: Invisible + estados 2024.
/** v1.1.15: con el motor propio, ventaja y desventaja de los efectos que usan las claves de Midi. Modifica `m` (advantage, disadvantage, why). */
function applyFlagEdge(m, attacker, target, activity) {
  if (combatApi?.useMidi?.()) return m; // las lee Midi
  const e = V1115.midiFlagEdge({ attacker: attacker?.actor?.flags?.["midi-qol"], target: target?.actor?.flags?.["midi-qol"], actionType: activity?.getActionType?.() ?? activity?.actionType ?? "", ability: activity?.ability ?? "" });
  if (e.advantage) m.advantage = true;
  if (e.disadvantage) m.disadvantage = true;
  for (const w of e.why) if (!m.why.includes(w)) m.why.push(w);
  return m;
}

/**
 * v1.1.20 (#9): ventaja que el PJ perdería con este ataque por el alcance largo o por un enemigo pegado (y, con `blind`, por no ver al
 * objetivo). En el navegador del jugador. → { lost, why, text } o null
 */
function lostEdgeFor(attacker, target, activity, mode = null, { blind = false } = {}) {
  const scene = attacker?.parent;
  if (!scene || !target || activity?.type !== "attack") return null;
  const m = combinedMods(scene, attacker, target, null, { ability: activity.ability ?? "" });
  if (attacker.getFlag?.(MOD, "vex")?.target === target.id) m.advantage = true;
  applyFlagEdge(m, attacker, target, activity);
  const r = applyRangedEdge({ advantage: false, disadvantage: false, why: [] }, scene, attacker, target, activity, mode);
  const noSight = blind && !canSee(scene, attacker, target).seen ? `no ves a ${target.name}` : null;
  const item = activity.item ?? activity.parent?.parent ?? null;
  return V1120.lostAdvantage({ advantage: m.advantage, disadvantage: m.disadvantage || r.disadvantage, ranged: r.why, blind: noSight, rangeFt: item?.system?.range?.value ?? null });
}

function onPreRollAttack(config) {
  try {
    const ctx = rollerContext(config?.subject?.actor);
    if (!ctx) return;
    const m = combinedMods(ctx.scene, ctx.attacker, ctx.target, null, { ability: config?.subject?.ability ?? "" });
    // v0.7.0: maestría Hostigar (Vex): ventaja en el siguiente ataque contra ese objetivo.
    const vex = ctx.attacker.getFlag?.(MOD, "vex");
    if (vex?.target === ctx.target.id) { m.advantage = true; m.why.push(`Hostigar (maestría) contra ${ctx.target.name}`); }
    applyFlagEdge(m, ctx.attacker, ctx.target, config?.subject); // v1.1.15
    applyRangedEdge(m, ctx.scene, ctx.attacker, ctx.target, config?.subject, config?.attackMode); // v1.1.17
    if (v1121?.isArmed(config?.subject)) { m.advantage = true; m.why.push("Golpe de céfiro"); } // v1.1.21 (#7)
    { const lost = lostEdgeFor(ctx.attacker, ctx.target, config?.subject, config?.attackMode, { blind: true }); // v1.1.20 (#9)
      if (lost?.lost) lostEdges.set(ctx.target.id, { text: lost.text, at: Date.now() }); else lostEdges.delete(ctx.target.id); }
    if (!m.why.length) return;
    if (m.advantage) config.advantage = true;
    if (m.disadvantage) config.disadvantage = true;
    const mode = m.advantage && m.disadvantage ? "se anulan (tirada normal)" : m.advantage ? "ventaja" : "desventaja";
    // v0.7.0: texto más claro (antes "X no ve a Y (oscuridad)" se leía como un fallo de la línea de visión).
    ui.notifications.info(`${mode[0].toUpperCase()}${mode.slice(1)}: ${m.why.map(whyEs).join("; ")}.`);
  } catch (err) {
    console.warn(`${MOD} | preRollAttack`, err);
  }
}

function onPostDamageConfig(rolls, config) {
  try {
    if (!autoCritConfigs.has(config)) return;
    let forced = 0;
    for (const roll of rolls ?? []) {
      if (roll.options?.isCritical) continue;
      roll.options.isCritical = true;
      roll.configureDamage?.({ critical: config.critical ?? {} });
      forced += 1;
    }
    if (forced) { config.isCritical = true; ui.notifications.info("Crítico automático: se mantiene aunque se eligiera Normal."); }
  } catch (err) {
    console.warn(`${MOD} | postDamageRollConfiguration`, err);
  }
}

// v0.5.0: crítico automático en el daño del jugador contra un objetivo paralizado o inconsciente a 5 ft o menos.
// (El daño solo se aplica si el ataque impactó, así que marcarlo crítico aquí es seguro.)
// v0.5.1: en dnd5e 5.3.3 el botón resaltado del diálogo de daño sale de dialog.options.defaultButton y, al pulsar un
// botón, el diálogo fija config.isCritical. Se resalta "Crítico" y, como es automático por regla, se fuerza después en
// dnd5e.postDamageRollConfiguration aunque el jugador pulse "Normal".
const autoCritConfigs = new WeakSet();
function onPreRollDamage(config, dialog) {
  try {
    const act = config?.subject;
    if (act?.type === "save") return;
    const ctx = rollerContext(act?.actor ?? act?.item?.actor);
    if (!ctx) return;
    const c = conditionMods(ctx.scene, ctx.attacker, ctx.target);
    if (!c.autoCrit || config.isCritical) return;
    config.isCritical = true;
    for (const r of config.rolls ?? []) { r.options ??= {}; r.options.isCritical = true; }
    autoCritConfigs.add(config);
    if (dialog) dialog.options = { ...(dialog.options ?? {}), defaultButton: "critical" };
    ui.notifications.info(`${ctx.target.name} ${statusList(ctx.target).join(", ")} a 5 ft: crítico automático.`);
  } catch (err) {
    console.warn(`${MOD} | preRollDamage`, err);
  }
}

function pullPlayers(scene, combat, why) {
  const owners = new Set();
  for (const c of combat.combatants) {
    const t = scene.tokens.get(c.tokenId);
    if (!t || !isPC(t)) continue;
    for (const u of game.users) if (!u.isGM && u.active && t.actor.testUserPermission(u, "OWNER")) owners.add(u);
  }
  const away = [...owners].filter((u) => u.viewedScene !== scene.id);
  if (!away.length) return;
  game.socket.emit(`module.${MOD}`, { type: "pull", sceneId: scene.id, userIds: away.map((u) => u.id) });
  addEvent({ type: "players-pulled", scene: scene.name, why, users: away.map((u) => u.name) });
}

// Punto de entrada: cada cambio de turno/ronda, inicio de combate, recarga del ejecutor.
async function driveTurn(combat, via) {
  if (!state.executor || !combat?.getFlag(MOD, "encounter") || !combat.started) return;
  // v1.0.2: combate que se está borrando (cierre de la mazmorra): ningún turno nuevo (registros del 28 y 29/11: el turno
  // del siguiente NPC fallaba en el servidor con "reading '_id'").
  if (combatClosing(combat)) return;
  if (await checkCombatEnd(combat, `turno:${via}`)) return;
  const cbt = combat.combatant;
  if (!cbt) return;
  // v1.1.0 (punto 10): acciones legendarias justo después del turno de otra criatura.
  {
    state.prevTurn ??= new Map();
    const k0 = turnKey(combat);
    const prev = state.prevTurn.get(combat.id);
    if (!prev || prev.key !== k0) {
      state.prevTurn.set(combat.id, { key: k0, cbtId: cbt.id });
      if (prev && prev.cbtId !== cbt.id) await legendaryAfterTurn(combat, prev.cbtId).catch((err) => addEvent({ type: "error", where: "legendaryAfterTurn", msg: err.message }));
      if (combatClosing(combat) || turnKey(combat) !== k0) return;
    }
  }
  // v0.6.0.3: turno de un PJ a 0 PG → salvación contra la muerte automática.
  if (cbt.hasPlayerOwner) {
    // v0.7.0: caducan Debilitar y Ralentizar que puso este PJ, y su Hostigar de hace más de un turno.
    const k = turnKey(combat);
    if (combatApi && state.pcTurnStarted !== k) {
      state.pcTurnStarted = k;
      await combatApi.turnStart(combat, cbt).catch((err) => addEvent({ type: "error", where: "turnStart", msg: err.message }));
      v119?.pcTurnStart(combat, cbt).catch((err) => addEvent({ type: "error", where: "v119-turnStart", msg: err.message })); // v1.1.9 (#4): sin esperar
    }
    await pcDownedTurn(combat, cbt).catch((err) => addEvent({ type: "error", where: "pcDownedTurn", msg: err.message }));
    armPcTurn(combat, cbt);
    // v1.1.13: un PJ Petrificado no puede hacer nada ni salir del estado por sí solo: su turno pasa (antes, hasta 3 min cada vez).
    {
      const pt = cbt.token?.actor ?? cbt.actor, kp = turnKey(combat);
      if (pt?.statuses?.has?.("petrified") && state.petrifiedTurn !== kp) {
        state.petrifiedTurn = kp;
        await addEvent({ type: "pc-turn-skip", pc: cbt.name, why: "petrificado" });
        await say(sceneOfCombat(combat), `<p><i>${esc(cbt.name)} está petrificado: su turno pasa.</i></p>`).catch(() => {});
        setTimeout(() => { passPcTurn(combat, kp); }, 2500);
      }
    }
    state.reactionUsed?.delete(reactionKey(combat.id, cbt.tokenId)); // v1.1.0: el PJ recupera la reacción
    return;
  }
  const key = turnKey(combat);
  if (state.aiBusy.get(combat.id) === key || state.aiDone.has(key)) return;
  await npcTurnStartRecover(combat, cbt).catch(() => {}); // v1.1.0: reacción y acciones legendarias

  const aiOn = game.settings.get(MOD, "aiEnabled");
  if (!aiOn && !game.settings.get(MOD, "autoSkipNpcTurns")) return; // el GM juega a mano

  // Tras recargar: si el flag dice que este turno ya empezó, no lo repetimos (pudo haber movido o atacado).
  const prev = combat.getFlag(MOD, "aiTurn");
  if (prev?.key === key && !state.aiBusy.has(combat.id) && !state.aiReplay?.has(key)) {
    state.aiDone.add(key);
    await addEvent({ type: "ai-turn-resumed", combat: combat.id, npc: cbt.name, note: "turno empezado antes de recargar: se pasa" });
    await passTurnIf(combat, key, "reanudado");
    return;
  }

  state.aiBusy.set(combat.id, key);
  const timeoutMs = Math.max(5, game.settings.get(MOD, "aiTurnTimeoutSec")) * 1000;
  const deadline = Date.now() + timeoutMs;
  state.aiDeadline.set(combat.id, { key, deadline });
  const t0 = Date.now(), at0 = `${cbt.token?.x},${cbt.token?.y}`; // v1.1.21 (#6)
  let result = "?";
  try {
    await combat.setFlag(MOD, "aiTurn", { key, startedAt: t0, deadline });
    state.counters.aiTurns += 1;
    await addEvent({ type: "ai-turn-start", combat: combat.id, key, npc: cbt.name, round: combat.round, via, viewing: canvas?.scene?.id === combat.scene?.id ? "esta" : canvas?.scene?.name ?? "ninguna" });
    if (!aiOn) result = "sin-ia (se pasa)";
    else {
      // v0.7.0: el plazo puede alargarse durante el turno (reacciones de Midi-QOL): el vigilante mira el plazo vigente.
      let backup;
      const watchdog = new Promise((res) => {
        const check = () => {
          if (combatClosing(combat)) return res("fin-del-combate"); // v1.1.4 (#12): el combate terminó durante el turno
          const d = state.aiDeadline.get(combat.id);
          if (!d || d.key !== key || Date.now() >= d.deadline + 250) return res("vigilante");
          backup = setTimeout(check, Math.min(1000, Math.max(50, d.deadline + 250 - Date.now())));
        };
        backup = setTimeout(check, Math.min(1000, timeoutMs + 250));
      });
      // v1.1.18 (#8): pausa antes de jugar, para que se pueda seguir. Sin ella si la criatura no se ve o no va a actuar.
      const play = async () => { if (!cbt.hidden && !cbt.defeated && isAlive(cbt.token)) await v1118?.creaturePause(combat, key, "turn"); return npcTurn(combat, cbt, key); };
      result = await Promise.race([play(), watchdog]);
      clearTimeout(backup);
      // v1.1.4 (#12): si el combate terminó durante el turno no es un turno colgado: se cierra con su motivo real.
      if (result === "fin-del-combate" || (result === "vigilante" && combatClosing(combat))) {
        state.aiAbort.add(key);
        await addEvent({ type: "ai-turn-closed", combat: combat.id, key, npc: cbt.name, endedBy: "fin del combate" });
        result = "combate-cerrado";
      } else if (result === "vigilante") {
        state.aiAbort.add(key);
        state.counters.aiWatchdog += 1;
        // v1.1.0 (punto 22): retraso real del temporizador (Chrome frena los temporizadores de una pestaña oculta).
        const d = state.aiDeadline.get(combat.id);
        await addEvent({ type: "ai-watchdog", combat: combat.id, key, npc: cbt.name, via: "temporizador", lateMs: d?.key === key ? Date.now() - d.deadline : null, tabHidden: globalThis.document?.visibilityState === "hidden" });
      }
    }
  } catch (err) {
    if (combatClosing(combat)) {
      result = "combate-cerrado";
      await addEvent({ type: "ai-turn-dropped", combat: combat.id, key, npc: cbt.name, msg: err.message, note: "el combate se borró durante el turno" });
    } else {
    state.counters.errors += 1;
    result = `error: ${err.message}`;
    console.error(`${MOD} | error en el turno de ${cbt.name}`, err);
    await addEvent({ type: "ai-error", combat: combat.id, key, npc: cbt.name, msg: err.message, stack: String(err.stack ?? "").split("\n").slice(0, 4).join(" | ") });
    await say(sceneOfCombat(combat), `<p><i>${cbt.name} no pudo actuar (error registrado). Se pasa su turno.</i></p>`).catch(() => {});
    }
  } finally {
    state.aiDone.add(key);
    if (state.aiBusy.get(combat.id) === key) state.aiBusy.delete(combat.id);
    if (state.aiDeadline.get(combat.id)?.key === key) state.aiDeadline.delete(combat.id);
    state.lastAi = { npc: cbt.name, result, ms: Date.now() - t0, at: new Date().toLocaleTimeString() };
    await addEvent({ type: "ai-turn-end", combat: combat.id, key, npc: cbt.name, result, ms: Date.now() - t0 });
    // v1.1.0 (punto 7): frustración con el objetivo elegido (turnos seguidos sin poder atacarle).
    {
      const lt = state.aiLastTarget?.get(cbt.tokenId);
      if (lt) {
        state.aiLastTarget.delete(cbt.tokenId);
        // v1.1.4 (#16): solo cuenta si no llegó (sin alcance, sin camino); una acción inválida no es frustración.
        const attacked = /impacta|falla|critico|lanza|sin-resolver|area/.test(String(result));
        if (attacked || V114.frustrationCounts(result)) noteFrustration(state.frustration ??= new Map(), cbt.tokenId, lt, attacked);
      }
    }
    // v1.1.21 (#6): el combate cambió de turno antes de que hiciera nada: no cuenta como jugado y, si vuelve, se juega.
    if (V1121.replayTurn({ result, acted: !!state.aiActedKeys?.has(key) || `${cbt.token?.x},${cbt.token?.y}` !== at0 || state.aiAbort.has(key), replays: state.aiReplay?.get(key) ?? 0 })) {
      (state.aiReplay ??= new Map()).set(key, (state.aiReplay.get(key) ?? 0) + 1);
      state.aiDone.delete(key);
      await addEvent({ type: "ai-turn-replay", combat: combat.id, key, npc: cbt.name, why: "turno abortado sin moverse ni atacar" });
    }
    const passed = state.aiReplay?.has(key) && !state.aiDone.has(key) ? false : await passTurnIf(combat, key, result);
    // v1.1.7 (backlog 1.1.7 #20): si el turno no se pasó (p. ej. "abortado" con el turno ya movido), un vigilante comprueba
    // en 3 s que el combate sigue avanzando. Log del 07/12 (09:49:05): el combate de los súcubos se quedó 20 min parado.
    if (!passed) scheduleTurnProgress(combat.id, key, result);
    // v1.0.1: hostil que no avanza (sin camino o sin objetivo) varios turnos seguidos: se registra (ai-stuck) para poder
    // diagnosticarlo (comentario de los jugadores: "el fantasma se ha quedado mirando sin poder hacer pathfinding").
    {
      state.stuck ??= new Map();
      const sk = `${combat.id}|${cbt.tokenId}`;
      const stuckNow = ["sin-camino", "sin-objetivo-visible", "se-acerca-al-aliado"].includes(result); // v1.1.10: sigue contando mientras se reúne con un compañero
      const n = stuckNow ? (state.stuck.get(sk) ?? 0) + 1 : 0;
      state.stuck.set(sk, n);
      if (n === 2) {
        const sc = sceneOfCombat(combat);
        const tk = sc?.tokens.get(cbt.tokenId);
        await addEvent({ type: "ai-stuck", combat: combat.id, npc: cbt.name, turns: n, result, cell: tk ? cellOf(tk, gridInfo(sc)) : null, movement: tk?.actor?.system?.attributes?.movement ?? null, note: "dos turnos seguidos sin poder acercarse" });
      }
    }
    // v1.0.1: un combatiente sin token ni actor (quedó de una salida a medias) se quita tras pasar su turno.
    if (result === "sin-escena-o-token" || result === "sin-actor") {
      try {
        const c = game.combats.get(combat.id);
        if (c?.combatants.get(cbt.id)) {
          await c.deleteEmbeddedDocuments("Combatant", [cbt.id]);
          await addEvent({ type: "combatant-orphan-removed", combat: combat.id, name: cbt.name, why: result });
        }
      } catch (err) { await addEvent({ type: "error", where: "orphan-combatant", msg: err.message }); }
    }
    renderHud();
  }
}

/* ----------------------- v1.1.0 (punto 24): plazo del turno de un PJ ----------------------- */
// Log del 29/11: el turno de Pulga duró 11 minutos sin actuar hasta que se desconectó. Sin GM, nadie pasa el turno de un
// jugador ausente: aviso a los pcTurnWarnSec y fin del turno a los pcTurnSec (0 = sin plazo).

function armPcTurn(combat, cbt) {
  const limit = Number(game.settings.get(MOD, "pcTurnSec")) || 0;
  if ((!limit && !offlineMs()) || !state.executor) return;
  const key = turnKey(combat);
  state.pcTurn ??= new Map();
  const cur = state.pcTurn.get(combat.id);
  if (cur?.key === key) return;
  const start = Date.now();
  state.pcTurn.set(combat.id, { key, start, deadline: limit ? start + limit * 1000 : Infinity, offlineAt: null, warnAt: limit && turnWarnMs() ? Math.max(start + 1, start + limit * 1000 - turnWarnMs()) : start, warned: false, tokenId: cbt.tokenId, name: cbt.name });
  v1120?.sendClock(combat, state.pcTurn.get(combat.id), turnWarnMs()); // v1.1.20 (#4): el navegador cuenta solo
  clearTimeout(state.pcTurnTimer);
  state.pcTurnTimer = setTimeout(() => checkPcTurns("temporizador"), 5000);
}

/** v1.1.17 (#5, decisión del 17/12): con su jugador desconectado, el turno pasa antes. */
const offlineMs = () => Math.max(0, Number(S1("pcTurnOfflineSec", 30)) || 0) * 1000;

/** v1.1.20 (#4): ms que faltan para el final del turno cuando se avisa (0 = sin aviso). */
const turnWarnMs = () => Math.max(0, Number(S1("pcTurnWarnLeftSec", 60)) || 0) * 1000;
/** Cuenta atrás del turno de un jugador que acaba de recargar la página, o null. */
function clockFor(userId) {
  for (const [id, p] of state.pcTurn ?? []) {
    const c = game.combats.get(id);
    if (c && turnKey(c) === p.key && Number.isFinite(p.deadline) && turnWarnMs() && pcTurnOwners(c, p.tokenId).some((u) => u.id === userId)) return v1120.clockMsg(c, p, turnWarnMs());
  }
  return null;
}
/** v1.1.20 (#4): el ajuste antiguo contaba desde el principio del turno. Se convierte una vez. */
async function migrateTurnWarn() {
  if (!isExecutor() || S1("turnWarnMigrated", false)) return;
  const old = { turnSec: Number(S1("pcTurnSec", 180)), oldWarnSec: Number(S1("pcTurnWarnSec", 120)) };
  if (old.turnSec !== 180 || old.oldWarnSec !== 120) await game.settings.set(MOD, "pcTurnWarnLeftSec", V1120.warnLeftFrom(old));
  await game.settings.set(MOD, "turnWarnMigrated", true);
}

function pcTurnOwners(combat, tokenId) {
  const t = sceneOfCombat(combat)?.tokens.get(tokenId);
  return game.users.filter((u) => !u.isGM && u.active && t?.actor?.testUserPermission?.(u, "OWNER"));
}

/** ¿Lo lleva un jugador que ahora no está? Un PJ sin jugador, o el de un GM conectado, no cuenta. */
function pcTurnOffline(combat, tokenId) {
  const a = sceneOfCombat(combat)?.tokens.get(tokenId)?.actor;
  return !!a && !pcTurnOwners(combat, tokenId).length && game.users.some((u) => !u.isGM && a.testUserPermission?.(u, "OWNER"))
    && !game.users.some((u) => u.isGM && u.active && u.id !== game.user.id && u.character?.id === a.id);
}

function checkPcTurns(via) {
  if (!state.executor || !state.pcTurn?.size) return;
  const now = Date.now();
  let next = Infinity;
  for (const [combatId, p] of state.pcTurn) {
    const c = game.combats.get(combatId);
    if (!c || combatClosing(c) || turnKey(c) !== p.key) { state.pcTurn.delete(combatId); continue; }
    if (!pcTurnOffline(c, p.tokenId)) p.offlineAt = null;
    else if (p.offlineAt === null && offlineMs()) {
      p.offlineAt = now;
      const left = Math.round(offlineMs() / 1000);
      addEvent({ type: "pc-turn-offline", combat: combatId, pc: p.name, passesInSec: left });
      say(sceneOfCombat(c), `<p><i>El jugador de ${esc(p.name)} está desconectado. Si no vuelve en ${left} s, su turno pasa.</i></p>`).catch(() => {});
    }
    const v = V1117.pcTurnVerdict({ now, deadline: p.deadline, offlineAt: p.offlineAt, offlineMs: offlineMs() });
    if (!p.warned && p.warnAt > p.start && now >= p.warnAt && now < p.deadline && Number.isFinite(p.deadline)) {
      p.warned = true;
      const left = Math.ceil((p.deadline - now) / 1000);
      // v1.1.20 (#4): lo enseña el navegador del jugador (cuenta atrás). Antes, una notificación fija que podía esperar en la cola
      // de Foundry y seguía en pantalla con el turno ya acabado.
      addEvent({ type: "pc-turn-warning", combat: combatId, pc: p.name, leftSec: left, lateMs: now - p.warnAt, via });
    }
    if (v.pass) {
      state.pcTurn.delete(combatId);
      addEvent({ type: "pc-turn-timeout", combat: combatId, pc: p.name, sec: Math.round((now - p.start) / 1000), why: v.why, lateMs: v.why === "plazo" ? now - p.deadline : now - p.offlineAt - offlineMs(), via });
      say(sceneOfCombat(c), `<p><i>${esc(p.name)} ${v.why === "plazo" ? "no ha terminado su turno a tiempo" : "sigue sin jugador conectado"}: el turno pasa.</i></p>`).catch(() => {});
      passPcTurn(c, p.key);
      continue;
    }
    next = Math.min(next, v.nextAt, p.warned || p.warnAt <= p.start ? Infinity : p.warnAt);
  }
  if (Number.isFinite(next)) {
    clearTimeout(state.pcTurnTimer);
    state.pcTurnTimer = setTimeout(() => checkPcTurns("temporizador"), Math.max(500, next - now + 100));
  }
}

async function passPcTurn(combat, key) {
  if (combatClosing(combat) || turnKey(combat) !== key) return;
  try { await combat.nextTurn(); } catch (err) { addEvent({ type: "error", where: "pc-turn-timeout", msg: err.message }); }
}

/** v1.0.2: ¿se está borrando este combate (o ya no existe)? */
function combatClosing(combat) {
  return !!combat && (state.closingCombats.has(combat.id) || !game.combats?.has?.(combat.id));
}

// v0.7.0: alarga el plazo del turno de la IA en curso (p. ej. mientras Midi-QOL espera la reacción de un jugador).
function extendAiDeadline(combatId, ms) {
  const d = state.aiDeadline.get(combatId);
  if (!d) return;
  d.deadline = Math.max(d.deadline, Date.now() + Math.max(0, Number(ms) || 0));
}

// Pasa el turno solo si sigue siendo el mismo (evita pasar dos veces si llegan dos eventos).
async function passTurnIf(combat, key, why) {
  state.passing ??= new Set();
  if (state.passing.has(key) || combatClosing(combat)) return false;
  const c = game.combats.get(combat.id);
  if (!c || turnKey(c) !== key) return false;
  state.passing.add(key);
  try {
    await defeatsDone(); // v1.1.21 (#6)
    if (turnKey(c) !== key || combatClosing(c)) return false;
    state.ownTurnChange = { combatId: c.id, at: Date.now() }; // v1.1.10 (#2): para `combat-turn-change`
    await c.nextTurn();
    (state.lastPass ??= new Map()).set(c.id, { from: key, to: turnKey(c), toName: c.combatant?.name ?? null, fixes: 0 });
    if (!globalThis.__MAZMORRA_TEST__) setTimeout(() => { fixTurnSlip(c, "comprobación").catch(() => {}); }, 800);
    await addEvent({ type: "ai-turn-passed", combat: c.id, key, why, now: c.combatant?.name ?? null, round: c.round });
    return true;
  } catch (err) {
    state.counters.errors += 1;
    await addEvent({ type: "error", where: "nextTurn", msg: err.message });
    return false;
  } finally {
    // v1.1.10 (#2, log del 11/12 11:12–11:43): la clave se quedaba para siempre en `passing`. Cuando el combate volvió al
    // turno del Pirata E (misma clave), el vigilante y la macro «combate atascado» no podían pasarlo: 31 min parado.
    state.passing.delete(key);
  }
}

/**
 * v1.1.10: estado de lo que la 1.1.10 da por supuesto de Foundry 14 (visión y niebla del espectador) para validarlo con una
 * macro en cualquier navegador. Sin efectos secundarios.
 */
function diag1110() {
  const proto = globalThis.foundry?.canvas?.placeables?.Token?.prototype ?? globalThis.Token?.prototype ?? null;
  const cls = globalThis.CONFIG?.FogExploration?.documentClass ?? null;
  const run = v119?.spectatingRun?.() ?? null;
  return {
    version: VERSION, user: game.user?.name ?? null, isGM: !!game.user?.isGM, executor: isExecutor(),
    token: { _isVisionSource: typeof proto?._isVisionSource, _isFogExplorationSource: typeof proto?._isFogExplorationSource },
    fog: { documentClass: !!cls, getDocuments: typeof cls?.getDocuments, load: typeof cls?.load, get: typeof cls?.get, sceneFog: globalThis.canvas?.scene?.fog ?? null },
    spectator: { watching: run?.id ?? null, scene: globalThis.canvas?.scene?.name ?? null, patch: v119?.visionPatch ?? null,
      visionSources: globalThis.canvas?.effects?.visionSources?.size ?? null, tokenVision: !!globalThis.canvas?.visibility?.tokenVision }
  };
}

/**
 * v1.1.10 (#2): registro de los cambios de turno que no hace el ejecutor o que van hacia atrás (`combat-turn-change`). En
 * el log del 11/12 algo devolvió el combate al turno del Pirata E y no quedó rastro de quién.
 */
function noteTurnChange(combat, changes, userId) {
  try {
    state.turnSeen ??= new Map();
    const prev = state.turnSeen.get(combat.id) ?? null;
    const cur = { round: combat.round ?? 0, turn: combat.turn ?? 0, name: combat.combatant?.name ?? null };
    state.turnSeen.set(combat.id, cur);
    const own = userId === game.user.id;
    const backwards = V1110.turnWentBack(prev, cur);
    if (own && !backwards) return;
    addEvent({ type: "combat-turn-change", combat: combat.id, from: prev ? `r${prev.round} ${prev.name ?? "?"}` : null, to: `r${cur.round} ${cur.name ?? "?"}`,
      by: game.users.get(userId)?.name ?? userId ?? null, byExecutor: own, backwards });
    if (own && backwards) setTimeout(() => { fixTurnSlip(combat, "vuelta atrás").catch((err) => addEvent({ type: "error", where: "turn-slip", msg: err.message })); }, 0); // v1.1.21 (#6)
    if (!own) state.lastPass?.delete(combat.id); // lo ha movido un GM: se respeta
  } catch (err) { /* solo registro */ }
}

/**
 * v1.1.10 (#2): vigilante de turnos de PNJ parados. Un PNJ cuyo turno ya jugó la IA (o que nadie empezó) y que sigue siendo
 * el turno actual más de `V1110.STALL_MS` se pasa (o se juega). Sin límite de veces; un intento cada `STALL_MS` por turno.
 * Lo llaman los eventos (checkAiWatchdogs), un reloj de 10 s y una huida denegada.
 * @param {string} via  quién lo pide (registro)
 * @returns {Array<{combat:string, npc:string, action:string}>} lo que se hizo
 */
function checkStalledNpcTurns(via, { now = Date.now() } = {}) {
  const out = [];
  if (!state.executor) return out;
  state.turnSince ??= new Map();
  for (const c of game.combats ?? []) {
    try {
      if (!c?.started || !c.getFlag?.(MOD, "encounter") || combatClosing(c)) continue;
      const cbt = c.combatant;
      if (!cbt) continue;
      const k = turnKey(c);
      let ts = state.turnSince.get(c.id);
      if (!ts || ts.key !== k) { ts = { key: k, at: now, fixAt: null }; state.turnSince.set(c.id, ts); }
      // v1.1.19 (#7): jugado el turno, el plazo cuenta desde que acabó. Con pausas y ventanas, un turno normal ya pasa de 20 s.
      if (state.aiDone.has(k)) ts.doneAt ??= now;
      const v = V1110.stalledTurn({ isNpc: !cbt.hasPlayerOwner, aiDone: state.aiDone.has(k), aiBusy: state.aiBusy.get(c.id) === k,
        sinceMs: now - (ts.doneAt ?? ts.at), sinceFixMs: ts.fixAt == null ? null : now - ts.fixAt });
      if (!v.stalled) continue;
      ts.fixAt = now;
      out.push({ combat: c.id, npc: cbt.name, action: v.action });
      addEvent({ type: "combat-stall-fixed", combat: c.id, scene: sceneOfCombat(c)?.name ?? null, now: cbt.name, round: c.round, stalledSec: Math.round((now - (ts.doneAt ?? ts.at)) / 1000), action: v.action, why: v.why, via });
      if (v.action === "pasar") { state.aiDone.add(k); passTurnIf(c, k, "atascado"); }
      else driveTurn(c, "vigilante");
    } catch (err) { addEvent({ type: "error", where: "stall-check", msg: err.message }); }
  }
  return out;
}

/**
 * v1.1.7 (backlog 1.1.7 #20): "el combate está atascado", pedido por un jugador del combate. Comprueba el final y, si el
 * turno actual es de un PNJ, lo juega o lo pasa (el mismo vigilante de avance, sin espera). No hace daño ni toca a nadie.
 * @returns {Promise<string>} qué se hizo
 */
async function unstickCombat(combat, who) {
  const c = game.combats.get(combat?.id);
  if (!c || combatClosing(c)) return "sin combate";
  const ended = await checkCombatEnd(c, "atascado");
  if (ended) { await addEvent({ type: "combat-unstuck", combat: c.id, by: who, action: `cerrado (${ended})` }); return `combate cerrado (${ended})`; }
  const cbt = c.combatant;
  if (!cbt) return "sin turno";
  if (cbt.hasPlayerOwner) { await addEvent({ type: "combat-unstuck", combat: c.id, by: who, action: "turno de un PJ", now: cbt.name }); return `es el turno de ${cbt.name}`; }
  const k = turnKey(c);
  if (state.aiBusy.get(c.id) === k) {
    const startedAt = c.getFlag(MOD, "aiTurn")?.startedAt ?? Date.now();
    if (Date.now() - startedAt < 30000) { await addEvent({ type: "combat-unstuck", combat: c.id, by: who, action: "turno de la IA en curso", now: cbt.name }); return `${cbt.name} está jugando su turno`; }
    state.aiAbort.add(k);
    state.aiBusy.delete(c.id);
  }
  state.aiDone.add(k);
  await addEvent({ type: "combat-unstuck", combat: c.id, by: who, action: "pasar el turno", now: cbt.name });
  await passTurnIf(c, k, "atascado");
  return `se pasa el turno de ${cbt.name}`;
}

/**
 * v1.1.7 (backlog 1.1.7 #20): vigilante de avance del combate. Tras un turno de la IA que no pasó el turno, comprueba que el
 * combatiente actual tiene a alguien que lo juegue: si es un PNJ cuyo turno ya se jugó, lo pasa; si es un PNJ cuyo turno
 * nadie empezó, lo empieza. Los turnos de los PJ los vigila su plazo (pcTurnSec).
 * @param {string} combatId
 * @param {string} key clave del turno que terminó sin pasar
 * @param {string} result resultado de ese turno
 */
function scheduleTurnProgress(combatId, key, result, delayMs = 3000) {
  setTimeout(async () => {
    try {
      const c = game.combats.get(combatId);
      if (!c || !c.started || combatClosing(c) || !state.executor) return;
      const cbt = c.combatant;
      if (!cbt || cbt.hasPlayerOwner) return;
      const k = turnKey(c);
      if (state.aiBusy.get(c.id) === k) return; // otro turno en curso: lo vigila su propio plazo
      const done = state.aiDone.has(k);
      const w = V117.turnWatchdog({ result: done ? "abortado" : result, passed: false, stillCurrent: true });
      await addEvent({ type: "ai-turn-watchdog", combat: c.id, after: key, now: cbt.name, key: k, action: done ? "pasar" : "jugar", why: done ? w.why ?? "turno ya jugado sin pasar" : "turno de PNJ sin empezar" });
      if (done) await passTurnIf(c, k, "vigilante");
      else driveTurn(c, "vigilante");
    } catch (err) { await addEvent({ type: "error", where: "turn-progress", msg: err.message }); }
  }, delayMs);
}

// Vigilante por eventos (la pestaña oculta retrasa los temporizadores, no los eventos).
function checkAiWatchdogs(via) {
  // v1.1.0: plazos de las preguntas a los jugadores y del turno de los PJ (también por eventos, no solo temporizadores).
  try { combatApi?.prompts?.checkDeadlines(via); } catch (err) { /* nada */ }
  try { checkPcTurns(via); } catch (err) { /* nada */ }
  try { checkStalledNpcTurns(via); } catch (err) { /* nada */ } // v1.1.10 (#2)
  for (const [combatId, { key, deadline }] of state.aiDeadline) {
    if (Date.now() < deadline || state.aiAbort.has(key)) continue;
    if (combatClosing({ id: combatId })) { state.aiDeadline.delete(combatId); continue; } // v1.1.4 (#12)
    state.aiAbort.add(key);
    state.counters.aiWatchdog += 1;
    addEvent({ type: "ai-watchdog", combat: combatId, key, via, lateMs: Date.now() - deadline });
    state.aiBusy.delete(combatId);
    state.aiDeadline.delete(combatId);
    state.aiDone.add(key);
    const c = game.combats.get(combatId);
    if (c) passTurnIf(c, key, "vigilante");
  }
}

// v1.1.10 (#13, log del 11/12 14:26:45): con el combate cerrándose, ningún paso más del turno (el segundo disparo del Jefe de
// los bandidos salió tras `combat-end`).
const stillMyTurn = (combat, key) => turnKey(combat) === key && !state.aiAbort.has(key) && !combatClosing(combat);

/**
 * Turno de un hostil (v0.4.0): paso de la rotación del LLM (si hay) → plan de ataques (multiataque o ataque concreto)
 * → objetivo según preferencia → moverse a alcance (cuerpo a cuerpo) o a rango con línea de visión (distancia) →
 * atacar. Conjuros y rasgos no soportados se sustituyen por el mejor plan de ataque y se registra.
 */
async function npcTurn(combat, cbt, key) {
  if (state.forceError) { state.forceError = false; throw new Error("Error forzado (prueba N9)"); }
  if (state.forceHang) { state.forceHang = false; await addEvent({ type: "ai-hang", npc: cbt.name, note: "cuelgue forzado (prueba N9b)" }); return new Promise(() => {}); }
  const scene = sceneOfCombat(combat);
  const token = cbt.token;
  if (!scene || !token) return "sin-escena-o-token";
  const actor = token.actor;
  if (!actor) return "sin-actor";

  const statuses = [...(actor.statuses ?? [])];
  // v1.0.0: Midi (Mark defeated in combat tracker) o Foundry pueden marcar como derrotado a un combatiente vivo (p. ej. si
  // estaba agrupado con otro del mismo actor que murió). Manda el token: con PG y sin Muerto, se desmarca y juega.
  if (cbt.defeated && isAlive(token)) {
    await addEvent({ type: "defeated-mismatch", npc: token.name, hp: hpOf(token).value, note: "marcado derrotado pero vivo: se desmarca y juega" });
    try { await cbt.update({ defeated: false }); } catch (err) { await addEvent({ type: "error", where: "defeated-mismatch", msg: err.message }); }
  } else if (!isAlive(token) || cbt.defeated) { await addEvent({ type: "ai-skip", npc: token.name, why: "muerto" }); return "muerto"; }
  // v0.4.10 (respaldo de la v0.5.0, que retira del combate a los Hidden): un Hidden nunca actúa ni escribe en el chat.
  if (token.hidden) { await addEvent({ type: "ai-skip", npc: token.name, why: "Hidden (oculto por el GM)" }); return "hidden-gm"; }
  const incap = statuses.find((s) => INCAP.includes(s));
  if (incap) { await addEvent({ type: "ai-skip", npc: token.name, why: `incapacitado (${incap})` }); return `incapacitado (${incap})`; }

  const grid = gridInfo(scene);
  if (!grid.ok) { await addEvent({ type: "ai-skip", npc: token.name, why: grid.why }); return grid.why; }
  if (grid.virtual) {
    state.virtualGridNoted ??= new Set();
    if (!state.virtualGridNoted.has(scene.id)) {
      state.virtualGridNoted.add(scene.id);
      await addEvent({ type: "ai-virtual-grid", scene: scene.name, gridType: grid.gridType, size: grid.size, distance: grid.distance, note: "escena sin cuadrícula cuadrada: la IA usa una cuadrícula cuadrada virtual del mismo tamaño" });
    }
  }
  // v0.5.1: Sigilo con las posiciones actuales (Percepción pasiva de los hostiles con línea de visión).
  await checkStealth(scene);
  // v1.1.0 (punto 15): el jefe se presenta en su primer turno (sin narración: solo el nombre).
  if (token.getFlag(MOD, "boss") && !cbt.hidden && !(state.bossAnnounced ??= new Set()).has(token.id)) {
    state.bossAnnounced.add(token.id);
    await say(scene, `<h3>Jefe: ${esc(token.name)}</h3>`).catch(() => {});
    await addEvent({ type: "boss-announced", npc: token.name, combat: combat.id });
  }
  // v0.5.0: mientras su combatiente esté oculto (hostil de la región que aún no ha visto ningún PJ), nada en el chat.
  const tell = (html) => (cbt.hidden ? Promise.resolve() : say(scene, html));
  // v1.1.3 (backlog 1.1.3 #7a): criatura adherida (Estirge): al empezar su turno drena a su objetivo y no hace nada más.
  {
    const att = await v113?.attachedTurn({ scene, token, tell }).catch((err) => { addEvent({ type: "error", where: "v113-attached-turn", msg: err.message }); return null; });
    if (att) return att;
  }

  // v1.1.4 (#1): zonas de conjuro de los PJ: salvación al empezar el turno dentro; Apresado sin nadie al alcance → liberarse.
  {
    const z = await v114?.npcTurnStart({ scene, token, tell }).catch((err) => { addEvent({ type: "error", where: "v114-zone-turn", msg: err.message }); return null; });
    if (z) return z;
  }
  // v0.5.0: derribado → se levanta gastando la mitad de su velocidad (sin velocidad no puede levantarse).
  let standCost = 0;
  if (hasStatus(token, "prone")) {
    const full = speedOf(actor);
    if (full > 0) {
      standCost = Math.floor(full / 2);
      const own = actor.effects.filter((e) => e.statuses?.has?.("prone"));
      for (const e of own) await e.delete();
      if (actor.statuses?.has?.("prone")) await actor.toggleStatusEffect("prone", { active: false }).catch(() => {});
      await addEvent({ type: "ai-stand-up", npc: token.name, costFt: standCost, speedFt: full, still: hasStatus(token, "prone") });
      await tell(`<p><i>${token.name} se levanta.</i></p>`);
    } else {
      await addEvent({ type: "ai-stand-up", npc: token.name, costFt: 0, speedFt: 0, note: "sin velocidad: sigue derribado" });
    }
  }

  // Paso de la rotación
  const turnNo = (Number(token.getFlag(MOD, "turnsTaken")) || 0) + 1;
  await token.update({ [`flags.${MOD}.turnsTaken`]: turnNo }, { [MOD]: { setup: true } });
  const step = rotationStep(token, turnNo);
  const attacks = attackOptions(actor);
  const pcsIn = scene.tokens.filter((t) => isPC(t) && isAlive(t) && !t.hidden && combat.combatants.some((c) => c.tokenId === t.id));
  const resolved = resolvePlan(actor, attacks, step, { since: (a) => abilitySince(token, a, turnNo),
    ready: (a) => pcsIn.some((p) => abilityUseful(a, p)) });
  // v1.1.17 (#21): pegado a un PJ, no se aparta para disparar (decisión del 13/10: cuerpo a cuerpo). Antes se miraba después de moverse.
  {
    const w = moveWalls(scene, token.level ?? null), swap = resolved.plan.find((a) => a.mode === "ranged" && a.meleeSwap)?.meleeSwap;
    const adj = swap ? pcsIn.find((p) => !isEscondido(p) && !INCAP.some((st) => p.actor?.statuses?.has?.(st)) && targetForAttack(scene, grid, token, swap, p, [p], w)) : null;
    const free = !!adj && !!V1114.noProvokeTrait(listOf(actor.items).map((i) => ({ name: i.name, identifier: i.system?.identifier })), moveActionOf(actor));
    const r = V1117.meleeWhenAdjacent(resolved.plan, { adjacent: !!adj, provokes: !free });
    if (r.swapped) {
      await addEvent({ type: "ai-melee-swap", npc: token.name, from: resolved.plan.map((a) => a.label).join(", "), to: r.plan.map((a) => a.label).join(", "), target: adj.name, why: "pegado a un PJ: no se aparta para disparar" });
      resolved.plan = r.plan;
    }
  }
  // v1.1.0: sin ataques ejecutables puede tener áreas o curaciones (se miran antes de rendirse).
  const noPlan = !resolved.plan.length;
  const pref = step?.objetivo && TARGET_PREFS.includes(step.objetivo) ? step.objetivo : "cercano";
  const primary = resolved.plan[0] ?? { mode: "melee", reachFt: 5, avg: 0, kind: "attack", label: "—" };

  // v1.1.13: casilla desde la que sirve TODO lo que va a usar: el alcance más corto del plan (Behir: mordisco a 10 ft y
  // constricción a 5) y, a distancia, dentro del área propia que tenga lista (la Medusa disparaba a 40 ft con un cono de 30).
  const bonusReach = aiActions ? aiActions.castOptions(actor).filter((o) => !o.unavailable && o.activation === "bonus" && !o.area && o.mode === "melee" && o.kind !== "heal").length : 0;
  const readyArea = aiActions ? Math.min(Infinity, ...aiActions.castOptions(actor).filter((o) => !o.unavailable && o.area && o.self && !o.usesSlot && (o.recharge || o.activation === "bonus") && pcsIn.some((p) => abilityUseful(o, p))).map((o) => o.area.sizeFt)) : Infinity;
  const spot = (atk, plan) => {
    if (atk.mode === "melee") { const r = Math.min(bonusReach ? 5 : Infinity, ...plan.filter((a) => a.mode === "melee").map((a) => Number(a.reachFt) || 5)); return r < (Number(atk.reachFt) || 5) ? { ...atk, reachFt: r } : atk; }
    return readyArea < (Number(atk.rangeFt) || 0) ? { ...atk, rangeFt: readyArea, longFt: readyArea } : atk;
  };
  const primarySpot = spot(primary, resolved.plan);
  const speedFt = Math.max(0, speedOf(actor) - standCost);
  const blockers = occupancy(scene, token);
  // v1.1.2 (punto 22): rasgos de movimiento (incorpóreo: atraviesa criaturas y objetos como terreno difícil).
  const mvTraits = V112.movementTraits(listOf(actor.items).filter((i) => i.type === "feat").map((i) => ({ name: i.name, identifier: i.system?.identifier ?? "",
    text: `${i.flags?.babele?.originalPayload?.description ?? ""} ${i.system?.description?.value ?? ""}` })));
  if (mvTraits.incorporeal && !blockers.body) blockers.incorporeal = true;
  // v1.1.8 (#6): casillas de zonas dañinas (Spike Growth, Espíritus guardianes): la IA las evita si hay otro camino.
  try { blockers.danger = dangerCells(scene, grid, token); } catch (err) { blockers.danger = null; }
  let walls = moveWalls(scene, token.level ?? null);
  // v0.5.1: criatura de varias casillas → camino con todas sus casillas (y apretándose si hace falta).
  blockers.body = makeBody(scene, grid, token, blockers, walls);
  const start = cellOf(token, grid);
  if (blockers.body) start.o = blockers.body.startState(start.c, start.r, token.getFlag(MOD, "squeezing"));
  // v0.5.0: asustado con fuente conocida → el camino nunca lo acerca a ella.
  if (hasStatus(token, "frightened")) {
    const src = statusSource(token, "frightened");
    if (src) blockers.fear = footprint(src, grid);
    await addEvent({ type: "ai-fear", npc: token.name, source: src?.name ?? null, note: src ? "no se acerca a la fuente" : "fuente desconocida: solo desventaja" });
  }

  // v0.7.0: puertas cerradas (no atrancadas) que este hostil puede abrir: solo criaturas de una casilla.
  const doorMode = game.settings.get(MOD, "npcOpenDoors") ?? "smart";
  const canOpen = !blockers.body && opensDoors({ int: actor.system?.abilities?.int?.value, type: actor.system?.details?.type?.value }, doorMode);
  const doorWalls = canOpen ? moveWallsNoDoors(scene, token.level ?? null) : null;
  // Candidatos: PJ en el combate, vivos, no Hidden, visibles para el NPC, con camino a una posición de ataque.
  const pcs = scene.tokens.filter((t) => isPC(t) && combat.combatants.some((c) => c.tokenId === t.id));
  // v1.1.0 – Bloque A (puntos 2–4): huir, curar o lanzar un área antes del plan de ataques.
  if (aiActions) {
    state.aiPreUsed?.delete(token.id);
    state.aiSwapped?.delete(token.id);
    const pre = await aiPreActions({ scene, combat, key, cbt, token, actor, grid, speedFt, blockers, walls, start, pcs, step, tell, turnNo });
    if (pre) return pre;
    // v1.1.4 (#9): el área ya usada como paso del multiataque no se repite en el plan.
    const usedPre = state.aiPreUsed?.get(token.id);
    if (usedPre) resolved.plan = resolved.plan.filter((a) => a.itemId !== usedPre);
    await usePreSwap({ scene, combat, key, cbt, token, actor, grid, pcs, walls, turnNo, attacks });
    if (applySwapped(token, resolved)) return "area";
    // v1.1.13: acción adicional de un objetivo que ya tiene a su alcance (antes de atacar: el estado ayuda a sus ataques).
    await useWarCry({ scene, combat, key, cbt, token, actor, pcs }); // v1.1.15
    await useBonusAbility({ scene, combat, key, cbt, token, actor, grid, pcs, walls, turnNo, after: false });
  }
  // v1.1.1 (punto 27, decisión 01/12): acciones de utilidad (Invisibilidad; Retirarse como acción adicional).
  if (S1("npcUtility", true)) {
    const u = await aiUtility({ scene, combat, cbt, token, actor, pcs, primary, tell });
    if (u) return u;
  }
  if (noPlan) {
    await addEvent({ type: "ai-skip", npc: token.name, why: "sin ataques ejecutables", step });
    await tell(`<p><i>${token.name} no tiene ataques que pueda usar y espera.</i></p>`);
    return "sin-ataque";
  }
  // v1.1.0 (punto 5): rol de movimiento según la ficha (sin ajustes por token).
  // v1.1.1 (punto 28, log F): el rol que pide el LLM se valida (un "quieto" no deja sin turno a un cuerpo a cuerpo).
  const reachNow = pcs.some((p) => isAlive(p) && !p.hidden && tokenDistFt(scene, token, p) <= (primary.mode === "melee" ? (Number(primary.reachFt) || 5) : (Number(primary.rangeFt) || 5)) + 0.01);
  const rv = V111.validateLlmRole({ llmRole: step?.rol ?? null, best: primary, guard: !!token.getFlag(MOD, "guard"), speedFt, targetInReach: reachNow });
  if (rv.corrected) await addEvent({ type: "ai-role-corrected", npc: token.name, asked: rv.asked, used: rv.role, why: rv.why });
  const role = step?.rol ? rv.role : movementRole({ best: primary, speedFt, guard: !!token.getFlag(MOD, "guard"), llmRole: null });
  // v1.1.0 (punto 15): el jefe elige objetivo como mínimo con criterio táctico.
  const int = Math.max(token.getFlag(MOD, "boss") ? 10 : 0, Number(actor.system?.abilities?.int?.value) || 10);
  const cand = [];
  for (const pc of pcs) {
    const hp = hpOf(pc);
    const info = { pc: pc.name, hp: hp.value, ac: pc.actor?.system?.attributes?.ac?.value ?? null };
    if (pc.hidden) { cand.push({ ...info, why: "hidden-gm" }); continue; }
    if (!isAlive(pc)) { cand.push({ ...info, why: "0 PG" }); continue; }
    const v = canSee(scene, token, pc);
    // v0.6.1.2 (decisión 21): un PJ del combate que no está Escondido está localizado aunque no se le vea (oscuridad,
    // muro…): el hostil va hacia él y le ataca con desventaja.
    if (!v.seen && !locates(v)) { cand.push({ ...info, why: `no lo ve (${v.reason})` }); continue; }
    // v1.1.8 (#1): a distancia contra un PJ que no ve: se acerca hasta 5 ft (para verlo) en vez de disparar desde lejos
    // (04/12, Esqueleto D: tres disparos sin verlo, los tres sin tirada en Midi).
    const blindRanged = primary.mode === "ranged" && !v.seen;
    let goals = goalsFor(scene, grid, pc, blindRanged ? { ...primary, mode: "melee", reachFt: grid.distance } : primarySpot, blockers, walls);
    // v1.1.0 (punto 5): a distancia, fuera del alcance cuerpo a cuerpo de los PJ si hay sitio. v1.1.13: solo si va a tirar un
    // ataque (una salvación no tiene desventaja por estar pegado: la Araña gigante se alejaba y se comía un ataque de oportunidad).
    if (role === "distancia" && primary.kind === "attack" && !blockers.body && goals instanceof Set) goals = keepAwayGoals(goals, pcs, grid);
    let path = findPath(scene, grid, start, goals, blockers, walls);
    if (!path && !blindRanged && primarySpot !== primary) path = findPath(scene, grid, start, goalsFor(scene, grid, pc, primary, blockers, walls), blockers, walls); // v1.1.13: si no cabe más cerca, como antes
    // v1.1.0 (punto 5): quieto (velocidad 0 o guardián): solo si ya está en posición.
    if (role === "quieto" && path && path.cells.length > 1) path = null;
    // v0.7.0: sin camino con las puertas cerradas → camino abriendo puertas (si sabe abrirlas).
    if (!path && doorWalls && doorWalls.length !== walls.length) {
      const p2 = findPath(scene, grid, start, goalsFor(scene, grid, pc, primary, blockers, doorWalls), blockers, doorWalls);
      if (p2) { path = p2; path.doors = doorsOnPath(scene, grid, p2.cells, closedDoors(scene, token.level ?? null)); }
    }
    // v1.1.8 (#5): sin camino, pero el PJ ya está a su alcance real (10 ft de la Gelatina negra 2×2, 05/12 21:32:53):
    // ataca desde donde está.
    if (!path) {
      const here = V118.attackFromHere({ ranged: primary.mode === "ranged", sees: !!v.seen, distFt: tokenDistFt(scene, token, pc),
        reachFt: primary.mode === "melee" ? (Number(primary.reachFt) || 5) : (Number(primary.rangeFt) || 5), longFt: Number(primary.longFt) || null });
      // v1.1.17 (#16): y que de verdad pueda atacarle: con un muro en medio se quedaba «en posición» sin objetivo (Gárgola D, 16/12 22:42).
      if (here.ok && targetForAttack(scene, grid, token, { ...primary, reachFt: Number(primary.reachFt) || 5 }, pc, [pc], walls)) path = { cells: [start], costFt: 0, reached: true, here: true };
    }
    // v0.5.0: ventaja o desventaja que tendría contra él (cuerpo a cuerpo: desde 5 ft; distancia: desde lejos).
    const m = combinedMods(scene, token, pc, primary.mode === "melee" ? 5 : 30);
    const edge = m.advMode === "ventaja" ? 1 : m.advMode === "desventaja" ? -1 : 0;
    cand.push({ ...info, token: pc, seen: !!v.seen, located: !v.seen, via: v.seen ? v.via : `localizado (no lo ve: ${v.reason})`, path, pathFt: path ? path.costFt : null, caster: isCaster(pc), edge, edgeWhy: m.why, why: path ? "ok" : "sin-camino",
      hpMax: hp.max, concentrating: !!pc.actor?.statuses?.has?.("concentrating"), killable: hp.value !== null && hp.value <= resolved.plan.reduce((sum, a) => sum + (a.avg || 0), 0) });
  }
  let reachable = cand.filter((c) => c.path);
  // v1.1.0 (punto 7): frustración: un objetivo al que no ha podido atacar 2 turnos seguidos se descarta si hay otro.
  state.frustration ??= new Map();
  // v1.1.4 (#16): nunca se descarta a un PJ al que puede atacar desde donde está (pathFt 0).
  const notFrustrated = reachable.filter((c) => !V114.frustrationDroppable({ pathFt: c.pathFt, frustrated: isFrustrated(state.frustration, token.id, c.token.id) }));
  if (notFrustrated.length && notFrustrated.length < reachable.length) {
    await addEvent({ type: "ai-frustrated", npc: token.name, dropped: reachable.filter((c) => !notFrustrated.includes(c)).map((c) => c.pc) });
    reachable = notFrustrated;
  }
  // v1.1.0 (punto 6): objetivo según la Inteligencia (o la preferencia del LLM).
  const picked = pickTarget(reachable, { pref: step?.objetivo && TARGET_PREFS.includes(step.objetivo) ? step.objetivo : null, int, kind: primary.kind === "save" ? "save" : "attack" });
  let target = picked.target;
  // v1.1.4 (#16): no se aleja de un PJ adyacente (le haría un ataque de oportunidad) salvo para rematar a otro; ataca al
  // que tiene al lado. Huir y Retirarse ya se decidieron antes.
  if (target && (Number(target.pathFt) || 0) > 0 && !target.killable) {
    const adj = reachable.filter((c) => c.path && Number(c.pathFt) === 0);
    const oaRisk = pcs.filter((p) => isAlive(p) && !p.hidden && canReact(p) && reactionFree(combat, p.id) && tokenDistFt(scene, token, p) <= pcReachFt(p) + 0.01).map((p) => p.name);
    if (adj.length && oaRisk.length) {
      const alt = pickTarget(adj, { pref: null, int, kind: primary.kind === "save" ? "save" : "attack" }).target ?? adj[0];
      await addEvent({ type: "ai-oa-avoid", npc: token.name, from: target.pc, to: alt.pc, oaRisk, why: "alejarse provocaría ataques de oportunidad: ataca al adyacente" });
      target = alt;
    }
  }
  // v1.1.0 (punto 5): flanqueo (cuerpo a cuerpo, no instinto): la casilla opuesta a un aliado ya pegado al objetivo.
  if (target && role === "cuerpo" && primary.mode === "melee" && tacticTier(int) !== "instinto" && !blockers.body) {
    const fp = flankPath(scene, grid, combat, token, target.token, start, blockers, walls, speedFt);
    if (fp) { target.path = fp; target.flank = true; }
  }
  if (target) { state.aiLastTarget ??= new Map(); state.aiLastTarget.set(token.id, target.token.id); }
  // v1.1.1 (punto 30.4): con Int ≥ 6, si el plan solo hace daño al que el objetivo es inmune, se cambia por el mejor
  // ataque que sí le afecte (y mejor aún si es vulnerable).
  // v1.1.13: un plan que impone un estado (Telaraña, Encantar) no se cambia por no hacer daño.
  const imposes = resolved.plan.some((a) => (a.kind === "save" && (a.statuses?.length || listOf(a.activity?.effects).length)) || a.kind === "alt" || a.kind === "use");
  if (target && int >= 6 && resolved.plan.length && !imposes) {
    const tr = target.token.actor?.system?.traits ?? {};
    const mult = (a) => V111.damageMultiplier(damageTypesOf(a.activity), { di: tr.di, dr: tr.dr, dv: tr.dv });
    const alt = attacks.filter((a) => a.kind === "attack" && (a.avg || 0) * mult(a) > 0).sort((a, b) => (b.avg || 0) * mult(b) - (a.avg || 0) * mult(a))[0];
    // v1.1.2 (punto 17): el motivo sale del plan (sin tipo de daño no es "inmune"; inmunidad al daño ≠ a estados).
    const reason = V112.immuneSwapReason(resolved.plan.map((a) => ({ types: damageTypesOf(a.activity), avg: a.avg, mult: mult(a), family: a.family ?? null })));
    if (alt && reason.swap) {
      await addEvent({ type: "ai-immune-swap", npc: token.name, target: target.pc, from: resolved.plan.map((a) => a.label), to: alt.label, why: reason.why });
      resolved.plan = [alt];
    }
  }
  // v0.5.0: memoria de la última posición donde vio a un PJ (para cuando lo pierda de vista).
  const seenNow = cand.filter((c) => c.seen);
  if (seenNow.length) rememberSighting(token, target ?? seenNow.sort((a, b) => (a.pathFt ?? 999) - (b.pathFt ?? 999))[0], combat, grid);
  await addEvent({
    type: "ai-target", combat: combat.id, npc: token.name, turno: turnNo, speedFt, moveAction: moveActionOf(actor), standCost, statuses: statusList(token),
    plan: resolved.plan.map((a) => a.label), source: resolved.source, step: step ?? null, pref,
    candidates: cand.map(({ pc, hp, ac, why, via, pathFt, edge, edgeWhy }) => ({ pc, hp, ac, why, via, pathFt, edge, edgeWhy })), chosen: target?.pc ?? null,
    role, criterion: picked.criterion, ...(picked.scores.length ? { scores: picked.scores } : {}), flank: !!target?.flank,
    decidedBy: step ? `llm:${token.getFlag(MOD, "rotation")?.backend ?? "?"}` : "basico", hiddenCombatant: !!cbt.hidden,
    llmId: step ? token.getFlag(MOD, "rotation")?.llmId ?? null : null // v1.1.2 (punto 23)
  });
  if (resolved.substituted) await addEvent({ type: "ai-substitute", npc: token.name, wanted: resolved.wanted, used: resolved.plan.map((a) => a.label), why: resolved.substituted, llmId: step ? token.getFlag(MOD, "rotation")?.llmId ?? null : null });

  if (!target) {
    // v0.6.1.2: también los localizados sin verlos (decisión 21).
    const known = cand.filter((c) => c.token);
    const seenAny = known.length > 0;
    if (seenAny) {
      // Diagnóstico (v0.4.1): por qué no hay camino hasta cada PJ visto.
      const diag = known.map((c) => pathDiagnostics(scene, grid, token, c.token, primary, blockers, walls));
      await addEvent({ type: "ai-path-debug", npc: token.name, start, bounds: [grid.minC, grid.minR, grid.maxC, grid.maxR], fear: !!blockers.fear, diag });
    }
    const standing = cand.some((c) => c.why !== "0 PG" && c.why !== "hidden-gm");
    const why = seenAny ? "sin-camino" : standing ? "sin-objetivo-visible" : "sin-objetivo-en-pie";
    // v0.7.0: sabe dónde está un PJ pero no hay camino hasta una casilla de ataque (pasillo tapado por otros hostiles,
    // casillas de alrededor ocupadas, enemigos en medio): se acerca todo lo que pueda en vez de quedarse quieto.
    if (role === "quieto") {
      await tell(`<p><i>${token.name} se mantiene en guardia.</i></p>`);
      return "en-guardia";
    }
    if (seenAny && stillMyTurn(combat, key)) {
      const r = await approachKnown(scene, combat, key, cbt, token, grid, speedFt, blockers, doorWalls ?? walls, start, known, resolved, tell);
      if (r) return r;
    }
    // v0.5.0 (decisiones del 13/10/2026): sin objetivo visible → a la última posición donde vio a un PJ; si nunca vio a
    // ninguno y entró al combate "por el ruido" (hostil de la región), hacia el PJ más cercano por camino.
    if (why === "sin-objetivo-visible") {
      // v1.1.5 (#3): con un PJ escondido a la vista (si no lo estuviera), gasta la acción en Buscar.
      const sr = await npcSearch(scene, combat, token, pcs, tell).catch((err) => { addEvent({ type: "error", where: "npcSearch", msg: err.message }); return null; });
      if (sr) return sr;
      const r = await seekUnseen(scene, combat, key, cbt, token, grid, speedFt, blockers, walls, start, pcs, resolved, tell);
      if (r) return r;
    }
    // v1.1.10 (pendiente de la 1.1.8 #1): dos turnos seguidos sin poder acercarse → hacia el compañero más cercano que sigue
    // en combate (log del 04/12: el Esqueleto D pasó 8 rondas quieto mientras sus compañeros luchaban).
    if ((why === "sin-camino" || why === "sin-objetivo-visible") && (state.stuck?.get(`${combat.id}|${cbt.tokenId}`) ?? 0) >= 2 && stillMyTurn(combat, key)) {
      const r = await approachAlly(scene, combat, key, token, grid, speedFt, blockers, walls, start, tell).catch((err) => { addEvent({ type: "error", where: "approachAlly", msg: err.message }); return null; });
      if (r) return r;
    }
    const txt = { "sin-camino": "no encuentra camino hasta sus enemigos", "sin-objetivo-visible": "no ve a ningún enemigo", "sin-objetivo-en-pie": "no tiene enemigos en pie" }[why];
    await tell(`<p><i>${token.name} ${txt} y espera.</i></p>`);
    return why;
  }
  if (!stillMyTurn(combat, key)) return "abortado";

  // Movimiento. Si cuerpo a cuerpo no llega este turno y tiene ataque a distancia, cambia a distancia.
  let plan = truncatePath(target.path, speedFt, blockers, grid);
  if (!plan.reached && resolved.altRanged?.length) {
    // v1.1.20 (#7): solo casillas desde las que vea al objetivo. Los Esqueletos del 21/12 se quedaban «en posición», sin ver a Yago, y
    // perdían el turno: si no hay ninguna, sigue el camino cuerpo a cuerpo.
    const sees = seerFor(scene, token, target.token);
    const rp = findPath(scene, grid, start, goalsFor(scene, grid, target.token, { ...spot(resolved.altRanged[0], resolved.altRanged), sees }, blockers, walls), blockers, walls);
    let rt = rp ? truncatePath(rp, speedFt, blockers, grid) : null;
    // v1.1.15: si no llega a la casilla ideal (la Medusa quiere estar a 30 ft para su Mirada), dispara desde donde alcance.
    if (!rt?.reached) {
      const far = findPath(scene, grid, start, goalsFor(scene, grid, target.token, { ...resolved.altRanged[0], sees }, blockers, walls), blockers, walls);
      rt = far ? truncatePath(far, speedFt, blockers, grid) : null;
    }
    if (rt?.reached) {
      await addEvent({ type: "ai-switch-ranged", npc: token.name, target: target.pc, from: resolved.plan.map((a) => a.label), to: resolved.altRanged.map((a) => a.label) });
      resolved.plan = resolved.altRanged;
      plan = rt;
    }
  }
  // v0.7.0: camino que cruza una puerta cerrada: hasta la puerta, la abre y sigue (una puerta por turno).
  if (target.path.doors?.length && plan.cells.length > 1) {
    const moved = await moveThroughDoors(scene, token, plan.cells, grid, { combat, occ: blockers }, target.path.doors, tell);
    await addEvent({ type: "ai-move", npc: token.name, target: target.pc, from: cellXY(plan.cells[0]), to: cellXY(moved.at ?? plan.cells.at(-1)), cells: plan.cells.length - 1, ft: plan.costFt, speedFt, pathFt: target.pathFt, reached: plan.reached && moved.complete, mode: resolved.plan[0].mode, ok: moved.ok, via: moved.via, doors: moved.opened });
    walls = moveWalls(scene, token.level ?? null);
  } else if (plan.cells.length > 1) {
    const moved = await moveWithOa(scene, token, plan.cells, grid, { combat, occ: blockers, action: plan.squeezePath || plan.phasePath ? "displace" : "walk" });
    if (blockers.incorporeal) await addEvent({ type: "ai-move-trait", npc: token.name, trait: mvTraits.item, source: mvTraits.source, phased: (plan.phaseCells ?? []).map(cellXY), costFt: plan.costFt });
    await addEvent({ type: "ai-move", npc: token.name, target: target.pc, from: cellXY(plan.cells[0]), to: cellXY(plan.cells.at(-1)), cells: plan.cells.length - 1, ft: plan.costFt, speedFt, pathFt: target.pathFt, reached: plan.reached, mode: resolved.plan[0].mode, ok: moved.ok, waitMs: moved.ms, via: moved.via, retried: !!moved.retried,
      ...(blockers.body ? { size: `${blockers.body.n}x${blockers.body.n}`, squeezeCells: plan.cells.filter((x) => x.squeeze).map(cellXY), endsSqueezed: !!plan.squeeze, action: plan.squeezePath ? "displace" : "walk" } : {}) });
    if (blockers.body && moved.ok) await setSqueezing(token, squeezeFlag(blockers.body, plan.endState));
    // v0.5.0: si el movimiento falla también en el reintento, ataca desde donde está (si puede).
  } else {
    await addEvent({ type: "ai-move", npc: token.name, target: target.pc, cells: 0, ft: 0, reached: plan.reached, mode: resolved.plan[0].mode, note: "ya estaba en posición" });
  }

  if (!isAlive(token)) return "derrotado al moverse"; // v1.1.16 (#5): ataque de oportunidad
  await checkStealth(scene);
  // v1.1.13: tras moverse, otra oportunidad para las áreas (antes solo se miraban desde la casilla de salida: un basilisco a
  // 45 ft se acercaba a 25 y terminaba sin mirar). Si va a poder atacar, solo las que son acción adicional.
  if (aiActions && stillMyTurn(combat, key)) {
    const canHit = resolved.plan.some((a) => targetForAttack(scene, grid, token, a, target.token, pcs, walls));
    const r = await useAreas({ scene, combat, key, cbt, token, actor, grid, pcs, walls, step, turnNo, bonusOnly: canHit, phase: "tras moverse" });
    if (r) return r;
    if (applySwapped(token, resolved)) return "area";
  }
  const results = await runAttacks(scene, combat, key, cbt, token, grid, resolved.plan, target.token, pcs, walls);
  if (results.includes("abortado")) return "abortado";
  resolved.plan.forEach((a, i) => { if (a.kind !== "attack" ? results[i] === "lanza" : a.imposes?.length && /falla|impacta|critico/.test(results[i] ?? "")) noteAbilityUse(token, a, turnNo); });
  // v1.1.13: y acción adicional tras atacar (Engullir a quien acaba de agarrar, Pisotear a quien acaba de derribar).
  if (aiActions && stillMyTurn(combat, key)) await useBonusAbility({ scene, combat, key, cbt, token, actor, grid, pcs, walls, turnNo, after: true });
  if (results.every((r) => r === "sin-objetivo")) {
    await tell(`<p><i>${token.name} avanza hacia ${target.pc}, pero no llega.</i></p>`);
    return "se-acerca-sin-alcance";
  }
  return results.join(", ");
}

// Ataques del plan: cada uno busca objetivo válido (el preferido si sigue en pie y a alcance, si no otro).
/** v1.1.18 (#8): la criatura del turno acaba de atacar o de lanzar algo. */
function noteActed(scene) {
  const c = ourCombat(scene?.id);
  if (c && state.aiBusy.get(c.id) === turnKey(c)) { (state.aiActed ??= new Map()).set(c.id, turnKey(c)); (state.aiActedKeys ??= new Set()).add(turnKey(c)); }
}

async function runAttacks(scene, combat, key, cbt, token, grid, planList, preferred, pcs, walls) {
  const results = [];
  for (const atk0 of planList) {
    // v1.1.18 (#8): pausa si ya ha atacado o lanzado algo en este turno.
    if (state.aiActed?.get(combat.id) === key) { state.aiActed.delete(combat.id); if (!cbt.hidden) await v1118?.creaturePause(combat, key, "attack"); }
    if (!stillMyTurn(combat, key)) { results.push("abortado"); break; }
    if (!isAlive(token)) { results.push("derrotado"); break; } // v1.1.16 (#5)
    let atk = atk0;
    // v0.4.7 (decisión del 13/10/2026): con un PJ en pie a 5 ft, un ataque a distancia se cambia por el cuerpo a cuerpo.
    if (atk.mode === "ranged" && atk.meleeSwap) {
      const mine = bodyCells(token, grid);
      const adjacent = pcs.some((p) => !p.hidden && isAlive(p) && !isEscondido(p) && !INCAP.some((st) => p.actor?.statuses?.has?.(st))
        && Math.min(...mine.map((m) => distToCells(m, footprint(p, grid), grid))) <= grid.distance + 1e-6)
        // v1.1.4 (#17): o el objetivo preferido está a su alcance cuerpo a cuerpo (Caballero junto a Laker sin verle).
        || (!!preferred && isAlive(preferred) && tokenDistFt(scene, token, preferred) <= (Number(atk.meleeSwap.reachFt) || 5) + 0.01);
      const mt = adjacent ? targetForAttack(scene, grid, token, atk.meleeSwap, preferred, pcs, walls) : null;
      if (mt) {
        await addEvent({ type: "ai-melee-swap", npc: token.name, from: atk.label, to: atk.meleeSwap.label, target: mt.token.name });
        atk = atk.meleeSwap;
      }
    }
    const tgt = targetForAttack(scene, grid, token, atk, preferred, pcs, walls);
    if (!tgt) { results.push("sin-objetivo"); await addEvent({ type: "ai-attack", npc: token.name, activity: atk.label, note: "ningún objetivo a alcance" }); continue; }
    // v1.1.8 (#1): nunca un ataque a distancia contra un objetivo que no ve si está a más de 5 ft (se acercó; si aún no le
    // ve, espera a verle). A 5 ft le ataca con desventaja (localizado).
    if (atk.mode === "ranged" && !canSee(scene, token, tgt.token).seen && tokenDistFt(scene, token, tgt.token) > grid.distance + 0.01) {
      results.push("sin-objetivo");
      await addEvent({ type: "ai-attack", npc: token.name, activity: atk.label, target: tgt.token.name, note: "no ve al objetivo: no dispara (se acerca)" });
      continue;
    }
    // v0.5.0: un combatiente oculto (hostil de la región aún no visto) se descubre al atacar.
    if (cbt.hidden) await revealCombatant(combat, cbt, "ataca");
    results.push(await doAttack(scene, token, tgt.token, atk, { disadvantage: tgt.disadvantage, why: tgt.why }));
    noteActed(scene);
  }
  return results;
}

/* ----------------------- NPC sin objetivo visible (v0.5.0) ----------------------- */
// Memoria por NPC (en este navegador): última casilla donde vio a un PJ en este combate. Se actualiza en su turno y en
// cada evaluación de visión (pares hostil → PJ). Se pierde si se recarga GM-Servidor (entonces el NPC espera).

function rememberSighting(npcToken, c, combat, grid) {
  if (!c?.token || !combat) return;
  const cell = cellOf(c.token, grid);
  state.lastSeen.set(npcToken.id, { c: cell.c, r: cell.r, pc: c.pc ?? c.token.name, combat: combat.id, at: Date.now() });
}

/**
 * v1.1.10 (pendiente de la 1.1.8 #1): un hostil atascado se acerca al compañero vivo más cercano por camino (como mucho
 * 4 compañeros probados, búsqueda acotada a su velocidad). → "se-acerca-al-aliado" o null.
 */
async function approachAlly(scene, combat, key, token, grid, speedFt, blockers, walls, start, tell) {
  const allies = combatAllies(scene, combat, token).filter((a) => a.id !== token.id && isAlive(a))
    .sort((a, b) => tokenDistFt(scene, token, a) - tokenDistFt(scene, token, b)).slice(0, 4);
  let best = null;
  for (const al of allies) {
    const path = findPath(scene, grid, start, reachGoals(scene, grid, al, blockers, walls), blockers, walls, 4000);
    if (path && (!best || path.costFt < best.path.costFt)) best = { al, path };
  }
  if (!best || !stillMyTurn(combat, key)) return null;
  const plan = truncatePath(best.path, speedFt, blockers, grid);
  if (plan.cells.length < 2) return null;
  const moved = await moveWithOa(scene, token, plan.cells, grid, { combat, occ: blockers });
  await addEvent({ type: "ai-approach-ally", npc: token.name, ally: best.al.name, from: cellXY(plan.cells[0]), to: cellXY(plan.cells.at(-1)), ft: plan.costFt, ok: moved.ok, why: "dos turnos sin poder acercarse a un PJ" });
  await tell(`<p><i>${token.name} se reúne con ${best.al.name}.</i></p>`);
  return "se-acerca-al-aliado";
}

async function seekUnseen(scene, combat, key, cbt, token, grid, speedFt, blockers, walls, start, pcs, resolved, tell) {
  const mem = state.lastSeen.get(token.id);
  const memOk = mem && mem.combat === combat.id;
  let mode, path = null, info;
  if (memOk) {
    mode = "ultima-posicion";
    info = { to: [mem.c, mem.r], pc: mem.pc };
    if (cellDistFt(start, mem, grid) <= grid.distance + 1e-6) {
      state.lastSeen.delete(token.id);
      await addEvent({ type: "ai-seek", npc: token.name, mode, ...info, arrived: true, note: "ya está en la última posición: espera" });
      await tell(`<p><i>${token.name} no encuentra a nadie y espera.</i></p>`);
      return "espera (última posición alcanzada)";
    }
    const k = ckey(mem.c, mem.r);
    const goals = blockers.body || blockers.blockEnd.has(k) ? reachGoals(scene, grid, { c: mem.c, r: mem.r }, blockers, walls) : new Set([k]);
    path = findPath(scene, grid, start, goals, blockers, walls);
  } else if (token.getFlag(MOD, "heard")) {
    mode = "ruido";
    let best = null;
    for (const pc of pcs) {
      if (pc.hidden || !isAlive(pc)) continue;
      const p = findPath(scene, grid, start, reachGoals(scene, grid, pc, blockers, walls), blockers, walls);
      if (p && (!best || p.costFt < best.p.costFt)) best = { pc, p };
    }
    path = best?.p ?? null;
    info = { pc: best?.pc.name ?? null };
  } else {
    await addEvent({ type: "ai-seek", npc: token.name, mode: "ninguno", note: "sin posición recordada (ya la visitó o no vio a ningún PJ en este combate) y no entró por el ruido: espera" });
    return null;
  }
  if (!path) {
    await addEvent({ type: "ai-seek", npc: token.name, mode, ...info, note: "sin camino" });
    return null;
  }
  if (!stillMyTurn(combat, key)) return "abortado";
  const tr = truncatePath(path, speedFt, blockers, grid);
  if (tr.cells.length <= 1) {
    await addEvent({ type: "ai-seek", npc: token.name, mode, ...info, note: "no puede avanzar (velocidad 0 o casilla ocupada)" });
    return null;
  }
  const moved = await moveWithRetry(scene, token, tr.cells, grid, { combat, occ: blockers, action: tr.squeezePath || tr.phasePath ? "displace" : "walk" });
  if (blockers.body && moved.ok) await setSqueezing(token, squeezeFlag(blockers.body, tr.endState));
  await addEvent({ type: "ai-seek", npc: token.name, mode, ...info, from: tr.cells[0], to: tr.cells.at(-1), ft: tr.costFt, pathFt: path.costFt, reached: tr.reached, ok: moved.ok, via: moved.via, retried: !!moved.retried });
  if (mode === "ultima-posicion" && tr.reached && moved.ok) state.lastSeen.delete(token.id);
  // Tras moverse: si ahora ve a algún PJ al alcance, ataca (solo a los que ve).
  const visible = pcs.filter((p) => !p.hidden && isAlive(p) && canSee(scene, token, p).seen);
  if (visible.length && stillMyTurn(combat, key)) {
    const near = visible.map((p) => ({ p, d: tokenDistFt(scene, token, p) })).sort((a, b) => a.d - b.d)[0].p;
    rememberSighting(token, { token: near, pc: near.name }, combat, grid);
    const results = await runAttacks(scene, combat, key, cbt, token, grid, resolved.plan, near, visible, walls);
    if (results.includes("abortado")) return "abortado";
    if (results.some((r) => r !== "sin-objetivo")) return `${mode}: ${results.join(", ")}`;
  }
  if (mode === "ultima-posicion") await tell(`<p><i>${token.name} va a donde vio a ${info.pc} por última vez.</i></p>`);
  return mode === "ruido" ? "acude (ruido)" : tr.reached ? "busca (llega a la última posición)" : "busca (hacia la última posición)";
}

const cellXY = (x) => ({ c: x.c, r: x.r });

/* ----------------------- Sigilo: Escondido (v0.5.1, decisión del 13/10/2026) ----------------------- */
// - El jugador tira Sigilo desde la ficha. Con 15 o más y si ningún hostil lo ve, queda Escondido (estado "hiding" de
//   dnd5e) con su total. Si no, se le avisa (en privado) del motivo.
// - Mientras está Escondido ningún hostil lo ve (no dispara encuentros, no es objetivo) y se aplica como Invisible en
//   los ataques. Un hostil que tendría línea de visión lo encuentra si su Percepción pasiva ≥ total de Sigilo.
// - Termina al atacar, al lanzar un conjuro, al ser encontrado o al moverse él mismo a la vista de un hostil.
const STEALTH_DC = 15;
const stealthOf = (t) => t?.getFlag?.(MOD, "stealth") ?? null;

function passivePerception(t) {
  const a = t?.actor;
  const p = Number(a?.system?.skills?.prc?.passive);
  if (Number.isFinite(p)) return p;
  return 10 + (Number(a?.system?.abilities?.wis?.mod) || 0);
}

async function whisperOwners(actor, html) {
  const ids = game.users.filter((u) => u.isGM || actor?.testUserPermission?.(u, "OWNER")).map((u) => u.id);
  return ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: html, whisper: ids });
}

// Tirada de Sigilo de un jugador.
// v1.1.3 (backlog 1.1.3 #9, log K): dnd5e 6.x ya no pone flags.dnd5e.roll = { type: "skill", skillId: "ste" } (forma de la
// 5.3.3, con la que se probó en la PoC 5): el mensaje es de tipo "check" con system.skill. La condición antigua no se
// cumplía nunca y la función salía EN SILENCIO: el pícaro tiraba Sigilo desde la ficha y no pasaba nada. Ahora se
// reconocen las dos formas (V113.rollKindOf) y, si es Sigilo pero no se puede procesar, queda en el registro el motivo.
async function onStealthRoll(msg) {
  const kind = V113.rollKindOf(msg);
  if (kind.type !== "check") return;
  const actor = msg.speakerActor ?? ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
  if (!actor || actor.type !== "character" || !actor.hasPlayerOwner) return;
  const sp = msg.speaker ?? {};
  // El token: el del orador; si no, el del actor en una escena vigilada (no la que esté mirando el ejecutor).
  let scene = game.scenes.get(sp.scene) ?? null;
  let token = scene?.tokens.get(sp.token) ?? scene?.tokens.find((t) => t.actor?.id === actor.id) ?? null;
  if (!token || !inDungeon(scene)) {
    scene = watchedScenes().find((s) => s.tokens.some((t) => t.actor?.id === actor.id)) ?? null;
    token = scene?.tokens.find((t) => t.actor?.id === actor.id) ?? null;
  }
  if (!token || !scene) return;
  const total = Number(msg.rolls?.[0]?.total);
  await addEvent({ type: "pc-check", pc: token.name, skill: kind.skill, ability: kind.ability, tool: kind.tool, total: Number.isFinite(total) ? total : null, format: kind.format });
  if (String(kind.skill ?? "").toLowerCase() !== "ste") return;
  // v1.1.5 (#1): fuera de combate solo hay un intento (se guarda la marca); un fallo quita el Escondido que tuviera.
  const wasHidden = isEscondido(token);
  const watchers = Number.isFinite(total) && total >= STEALTH_DC ? scene.tokens.filter((h) => isHostileCandidate(h) && canSee(scene, h, token, { ignoreStealth: true }).seen) : [];
  const outcome = V115.stealthRollOutcome({ total: Number.isFinite(total) ? total : null, watchers: watchers.map((h) => h.name), wasHidden, dc: STEALTH_DC });
  const combatState = v115?.combatStateOf(actor) ?? "none";
  if (combatState === "none") await v115?.recordStealthAttempt(actor, scene, { total, ok: outcome.hidden }).catch(() => {});
  if (!outcome.hidden) {
    await addEvent({ type: "stealth-hide", pc: token.name, ok: false, total: Number.isFinite(total) ? total : null, why: outcome.why, combat: combatState, attemptUsed: combatState === "none" });
    if (outcome.endsHiding) await endStealth(token, `falla al esconderse de nuevo (${outcome.why})`);
    if (!Number.isFinite(total)) return;
    const again = combatState === "none" ? " No puedes volver a intentarlo hasta después del próximo combate." : "";
    if (watchers.length) await whisperOwners(actor, `<p><i>${token.name} no puede esconderse: lo ve ${watchers.map((h) => h.name).join(", ")}. Para esconderte tienes que salir de su vista (detrás de un muro, en la oscuridad si no ve en ella, o con cobertura).${again}</i></p>`);
    else await whisperOwners(actor, `<p><i>${token.name} no consigue esconderse (Sigilo ${total} &lt; ${STEALTH_DC}).${again}</i></p>`);
    return;
  }
  // v1.1.6 (#4): en combate el ejecutor también comprueba la economía (log del 04/12, 14:09:13 y 14:15:51: Yago se escondió
  // tras gastar la acción, sin rastro de la comprobación del cliente). Si el cliente ya anotó Esconderse, no se cobra dos veces.
  if (combatState === "started") {
    const gate = await stealthEconomyGate(actor);
    if (!gate.ok) {
      await addEvent({ type: "stealth-hide", pc: token.name, ok: false, total, why: `sin acción: ${gate.why}`, combat: combatState, by: "ejecutor" });
      await whisperOwners(actor, `<p><i>${token.name} no puede esconderse: ${gate.why}. Esconderse es una acción (con Acción astuta, la acción adicional).</i></p>`);
      return;
    }
  }
  const at = Date.now();
  await token.update({ [`flags.${MOD}.stealth`]: { total, at } }, { [MOD]: { setup: true } });
  if (!isEscondido(token)) await actor.toggleStatusEffect("hiding", { active: true });
  state.stealthMoved.delete(token.id);
  await addEvent({ type: "stealth-hide", pc: token.name, ok: true, total, combat: combatState });
  await whisperOwners(actor, `<p><b>${token.name}</b> se esconde (Sigilo ${total}).</p>`);
}

/**
 * v1.1.6 (#4): ¿pudo esconderse en combate? Espera hasta 1,5 s a que el cliente anote Esconderse (eco.hideAt); si no lo
 * anotó (hook del cliente que no corrió o código antiguo), el ejecutor comprueba y cobra la acción él mismo.
 * @returns {Promise<{ ok: boolean, why?: string, by: "cliente"|"ejecutor"|"sin combate" }>}
 */
async function stealthEconomyGate(actor, { waitMs = 1500 } = {}) {
  const api = combatApi;
  if (!api?.hideCheck) return { ok: true, by: "sin combate" };
  const cbtOf = () => {
    for (const c of game.combats) {
      if (!c.getFlag?.(MOD, "encounter") || !c.started) continue;
      const x = c.combatants.find((cb) => cb.actor?.id === actor.id || cb.actorId === actor.id);
      if (x) return x;
    }
    return null;
  };
  const since = Date.now() - 5000;
  for (let waited = 0; ; waited += 250) {
    const eco = cbtOf()?.getFlag?.(MOD, "economy");
    if (Number(eco?.hideAt) >= since) return { ok: true, by: "cliente" };
    if (waited >= waitMs) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const chk = api.hideCheck(actor);
  if (chk.none) return { ok: true, by: "sin combate" };
  if (!chk.ok) return { ok: false, why: chk.why ?? "no te queda la acción", by: "ejecutor" };
  await api.hideCommit(actor, chk.kind ?? "action").catch(() => {});
  await addEvent({ type: "pc-economy", pc: actor.name, item: "Esconderse (Sigilo)", slot: chk.kind ?? "action", via: "ejecutor", note: "el cliente no lo anotó" });
  return { ok: true, by: "ejecutor" };
}

async function endStealth(tokenDoc, why, extra = {}) {
  if (!tokenDoc?.actor || !isEscondido(tokenDoc)) return false;
  state.unstealthing ??= new Set();
  if (state.unstealthing.has(tokenDoc.id)) return false;
  state.unstealthing.add(tokenDoc.id);
  try {
    const own = tokenDoc.actor.effects.filter((e) => e.statuses?.has?.("hiding"));
    for (const e of own) await e.delete();
    if (tokenDoc.actor.statuses?.has?.("hiding")) await tokenDoc.actor.toggleStatusEffect("hiding", { active: false }).catch(() => {});
    await tokenDoc.update({ [`flags.${MOD}.stealth`]: null }, { [MOD]: { setup: true } });
    state.stealthMoved.delete(tokenDoc.id);
    await addEvent({ type: "stealth-ended", pc: tokenDoc.name, why, ...extra, still: isEscondido(tokenDoc) });
    await say(tokenDoc.parent, `<p><b>${tokenDoc.name}</b> deja de estar escondido (${why}).</p>`);
    return true;
  } catch (err) {
    await addEvent({ type: "error", where: "endStealth", msg: err.message });
    return false;
  } finally {
    state.unstealthing.delete(tokenDoc.id);
  }
}

// v1.1.5 (#3, decisión del usuario 04/12): hostiles con línea de visión de un PJ Escondido.
// - Fuera de combate: la primera vez que lo ve, su Percepción pasiva (una vez por escondite); después, cada vez que el PJ
//   se mueve a su vista, una tirada de Percepción. Antes (hasta la 1.1.4) moverse a la vista de un hostil terminaba el
//   Escondido sin ninguna prueba (log del 04/12, 11:36:30: Yago con 24 contra la pasiva 15 del lobo).
// - En combate: sin pasiva; tirada al verlo la primera vez y cada vez que se mueve.
// - Igualar la CD basta. Si alguno lo encuentra: termina el Escondido; fuera de combate empieza el combate con todas las
//   criaturas de la región (joinRegionMates), y todas las del combate saben dónde está.
async function checkStealth(scene) {
  const hidden = scene.tokens.filter((t) => isPC(t) && isEscondido(t) && !t.hidden);
  if (!hidden.length) return;
  const hostiles = scene.tokens.filter(isHostileCandidate);
  for (const pc of hidden) {
    const st = stealthOf(pc) ?? { total: STEALTH_DC, at: 0 };
    const moved = state.stealthMoved.has(pc.id);
    state.stealthMoved.delete(pc.id);
    if (!moved && v1118?.isUnaware(pc)) continue; // v1.1.18 (#1): su ataque no se llegó a hacer; nadie le busca
    const combat = ourCombat(scene.id);
    const inCombat = !!combat && combat.combatants.some((c) => c.tokenId === pc.id);
    const checked = [];
    for (const h of hostiles) {
      if (!isEscondido(pc)) break;
      if (!canSee(scene, h, pc, { ignoreStealth: true }).seen) continue;
      const key = `${pc.id}|${h.id}|${st.at}`;
      const mode = V115.stealthWatchMode({ inCombat, moved, checkedBefore: state.stealthChecked.has(key) });
      if (!mode) continue;
      state.stealthChecked.add(key);
      const r = mode === "pasiva" ? { total: passivePerception(h), d20: null } : await rollPerception(h, pc);
      const found = V115.perceptionFinds(r.total, st.total);
      await addEvent({ type: "stealth-check", pc: pc.name, by: h.name, mode, value: r.total, d20: r.d20 ?? null, total: st.total, found, inCombat, moved });
      checked.push(`${h.name} ${r.total}`);
      if (found) { await stealthFound(scene, pc, h, { mode, value: r.total, dc: st.total, inCombat }); break; }
    }
    if (checked.length && isEscondido(pc)) await addEvent({ type: "stealth-kept", pc: pc.name, total: st.total, checks: checked, inCombat, moved });
  }
}

/** v1.1.5 (#3): tirada de Percepción de una criatura (la hace el ejecutor, sin ventana; solo la ve el GM). */
async function rollPerception(h, pc) {
  const a = h.actor;
  const sk = a?.system?.skills?.prc;
  const mod = Number.isFinite(Number(sk?.total)) ? Number(sk.total) : Number(a?.system?.abilities?.wis?.mod) || 0;
  const roll = await new Roll(`1d20 ${mod >= 0 ? "+" : "-"} ${Math.abs(mod)}`).evaluate();
  try {
    await roll.toMessage({ speaker: { alias: h.name }, flavor: `Percepción: ¿encuentra a ${pc.name}?` }, { rollMode: CONST.DICE_ROLL_MODES?.PRIVATE ?? "gmroll" });
  } catch (err) { /* sin chat */ }
  return { total: roll.total, d20: roll.dice?.[0]?.total ?? null, mod };
}

/**
 * v1.1.5 (#3): una criatura encuentra a un PJ escondido. Termina el Escondido; fuera de combate empieza el combate (con
 * todas las criaturas de la región, que entran por joinRegionMates); todas las criaturas del combate recuerdan dónde está.
 */
async function stealthFound(scene, pc, h, { mode, value, dc, inCombat }) {
  const why = `${h.name} lo encuentra (Percepción${mode === "pasiva" ? " pasiva" : ""} ${value} ≥ ${dc})`;
  await addEvent({ type: "stealth-found", pc: pc.name, by: h.name, mode, value, total: dc, inCombat });
  await endStealth(pc, why, { by: h.name, mode, value, total: dc });
  let combat = ourCombat(scene.id);
  if (!combat || !combat.combatants.some((c) => c.tokenId === pc.id)) {
    const pcs = scene.tokens.filter((t) => isPC(t) && isAlive(t) && !isLeaving(t));
    const seen = [{ dir: "npc", pc: pc.name, pcId: pc.id, h: h.name, hId: h.id, via: mode === "pasiva" ? "percepción pasiva" : "percepción", distFt: Math.round(tokenDistFt(scene, h, pc)) }];
    await ensureCombat(scene, pcs, seen, { kind: "stealth-found", at: Date.now(), user: null });
    combat = ourCombat(scene.id);
  }
  const g = gridInfo(scene);
  if (!combat || !g.ok) return;
  const npcs = combat.combatants.map((c) => scene.tokens.get(c.tokenId)).filter((t) => t && !isPC(t));
  for (const n of npcs) rememberSighting(n, { token: pc, pc: pc.name }, combat, g);
  await addEvent({ type: "stealth-found-known", pc: pc.name, combat: combat.id, npcs: npcs.map((n) => n.name), note: "todas las criaturas del combate saben dónde está" });
}

/**
 * v1.1.5 (#3): Buscar (acción) de una criatura sin objetivo: tira Percepción contra cada PJ escondido que vería si no lo
 * estuviera. → texto del resultado del turno o null si no busca.
 */
async function npcSearch(scene, combat, token, pcs, tell) {
  const inSight = pcs.filter((p) => isAlive(p) && !p.hidden && isEscondido(p) && !v1118?.isUnaware(p) && canSee(scene, token, p, { ignoreStealth: true }).seen);
  const dec = V115.searchDecision({ visibleTargets: 0, hiddenInSight: inSight.map((p) => p.name) });
  if (!dec.search) return null;
  await tell(`<p><i>${token.name} busca a su alrededor.</i></p>`);
  const res = [];
  for (const pc of inSight) {
    if (!isEscondido(pc)) continue;
    const st = stealthOf(pc) ?? { total: STEALTH_DC, at: 0 };
    const r = await rollPerception(token, pc);
    const found = V115.perceptionFinds(r.total, st.total);
    await addEvent({ type: "stealth-check", pc: pc.name, by: token.name, mode: "buscar", value: r.total, d20: r.d20, total: st.total, found, inCombat: true });
    res.push(`${pc.name}: ${r.total} vs ${st.total}${found ? " (lo encuentra)" : ""}`);
    if (found) { await stealthFound(scene, pc, token, { mode: "activa", value: r.total, dc: st.total, inCombat: true }); break; }
  }
  await addEvent({ type: "ai-search", npc: token.name, combat: combat.id, checks: res });
  return `busca (${res.join("; ")})`;
}

// v0.5.1: marca de "apretándose" (posición final en un espacio de un tamaño menor).
const squeezeFlag = (body, o) => (Number.isFinite(o) && o >= 0 ? { ox: body.OFFS[o][0], oy: body.OFFS[o][1], s: body.S } : false);
async function setSqueezing(token, val) {
  const cur = token.getFlag(MOD, "squeezing") || false;
  if (JSON.stringify(cur) === JSON.stringify(val)) return;
  await token.update({ [`flags.${MOD}.squeezing`]: val }, { [MOD]: { setup: true } });
  await addEvent({ type: "ai-squeeze", npc: token.name, squeezing: val });
  if (val && !cur) await say(token.parent, `<p><i>${token.name} se aprieta para pasar por un hueco estrecho.</i></p>`);
}

async function revealCombatant(combat, cbt, why) {
  try {
    if (!cbt?.hidden) return;
    await cbt.update({ hidden: false });
    await addEvent({ type: "combatant-revealed", combat: combat.id, npc: cbt.name, why });
    const scene = sceneOfCombat(combat);
    if (scene) await say(scene, `<p><b>${cbt.name}</b> aparece y se une al combate.</p>`);
  } catch (err) {
    await addEvent({ type: "error", where: "revealCombatant", msg: err.message });
  }
}

function pathDiagnostics(scene, grid, token, pc, atk, occ, walls) {
  const empty = { blockPass: new Set(), blockEnd: new Set() };
  if (occ.body) empty.body = makeBody(scene, grid, token, empty, walls);
  const goals = goalsFor(scene, grid, pc, atk, occ, walls);
  const goalsFree = goalsFor(scene, grid, pc, atk, empty, walls);
  const start = cellOf(token, grid);
  const withOcc = findPath(scene, grid, start, goals, occ, walls);
  const noOcc = findPath(scene, grid, start, goalsFree, empty, walls);
  const startWalled = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) =>
    wallsBlock(scene, "move", cellCenter(start, grid), cellCenter({ c: start.c + dc, r: start.r + dr }, grid), null, walls).blocked).length;
  const nearOcc = [...occ.blockPass].filter((k) => { const [c, r] = k.split(",").map(Number); return Math.abs(c - start.c) <= 1 && Math.abs(r - start.r) <= 1; });
  return {
    pc: pc.name, pcCell: cellOf(pc, grid), pcDoc: [pc.x, pc.y], modo: atk.mode, metas: goals.size, metasSinTokens: goalsFree.size,
    camino: !!withOcc, caminoSinTokens: noOcc ? noOcc.costFt : null, ladosConMuroEnInicio: startWalled, bloqueosJunto: nearOcc,
    muros: walls.length, enLimites: start.c >= grid.minC && start.c <= grid.maxC && start.r >= grid.minR && start.r <= grid.maxR
  };
}

/* ======================= IA de NPC: ataques ======================= */

const TARGET_PREFS = ["cercano", "herido", "ca_baja", "lanzador"];

// v0.5.0 (decisión del 13/10/2026): primero los objetivos contra los que tiene ventaja (edge +1), luego los normales (0) y
// por último los de desventaja (−1); dentro de cada grupo, la preferencia del paso (LLM) o el más cercano.
function chooseTarget(reachable, pref) {
  if (!reachable.length) return null;
  const by = (f) => [...reachable].sort((a, b) => ((b.edge ?? 0) - (a.edge ?? 0)) || f(a, b) || (a.pathFt - b.pathFt) || ((a.hp ?? 0) - (b.hp ?? 0)))[0];
  switch (pref) {
    case "herido": return by((a, b) => (a.hp ?? 0) - (b.hp ?? 0));
    case "ca_baja": return by((a, b) => (a.ac ?? 99) - (b.ac ?? 99));
    case "lanzador": return by((a, b) => Number(b.caster) - Number(a.caster));
    default: return by(() => 0);
  }
}

function isCaster(t) {
  const a = t.actor;
  if (!a) return false;
  if (a.system?.attributes?.spellcasting) return true;
  return a.items?.some?.((i) => i.type === "class" && i.system?.spellcasting?.progression && i.system.spellcasting.progression !== "none") ?? false;
}

/**
 * Ataques ejecutables del actor: actividades de ataque de armas, rasgos y trucos (conjuros de nivel 0).
 * mode: "melee" (alcance) o "ranged" (rango normal/largo). Un arma natural con alcance y rango da dos opciones.
 */
function attackOptions(actor) {
  const opts = [];
  for (const item of actor.items) {
    const acts = item.system?.activities;
    if (!acts) continue;
    if (item.type === "spell" && Number(item.system?.level) > 0) continue; // conjuros con espacio: fuera (v0.4.0)
    const uses = item.system?.uses;
    if (uses?.max && (uses.value ?? 1) <= 0) continue;
    const r = item.system?.range ?? {};
    const props = item.system?.properties;
    const thrownOnly = props?.has?.("thr");
    const valid = (a) => {
      const src = a._source?.attack?.type?.value;
      if (src) return new Set([src]);
      const v = a.validAttackTypes ?? item.system?.validAttackTypes;
      if (v?.size) return v;
      return new Set([a.attack?.type?.value || "melee"]);
    };
    for (const a of acts) {
      if (a.type !== "attack") continue;
      const au = a.uses;
      if (au?.max && (au.value ?? 1) <= 0) continue;
      const types = valid(a);
      if (creature?.isVariant(a)) continue; // v1.1.15: «si tuvo ventaja», «si está ensangrentado»: se elige al tirar (variantFor)
      const reachFt = Number(r.reach) || 5;
      const rangeFt = Number(a.range?.override ? a.range?.value : r.value) || 0;
      const longFt = Number(a.range?.override ? a.range?.long : r.long) || rangeFt;
      const avg = avgDamage(a);
      const base = { activity: a, item, avg, itemId: item.id, name: item.name };
      const label = `${item.name}${acts.size > 1 ? ` / ${a.name}` : ""}`;
      const melee = types.has("melee") || (item.system?.type?.value === "natural" && !rangeFt);
      if (melee) opts.push({ ...base, mode: "melee", reachFt, label });
      if ((types.has("ranged") || (rangeFt > 0 && item.system?.type?.value === "natural")) && rangeFt > 0 && !thrownOnly) {
        opts.push({ ...base, mode: "ranged", rangeFt, longFt: Math.max(longFt, rangeFt), label: melee ? `${label} (distancia)` : label });
      }
    }
  }
  // Una opción por objeto y modo (el de más daño medio si hay varias actividades)
  const best = new Map();
  for (const o of opts) {
    const k = `${o.itemId}|${o.mode}`;
    if (!best.has(k) || best.get(k).avg < o.avg) best.set(k, o);
  }
  // v1.1.0 (bloque A, punto 1): conjuros y rasgos de un objetivo (ataque de conjuro con espacio, salvación, daño
  // automático) disponibles (espacios, usos, recarga). Las áreas y las curaciones van aparte (aiPreActions).
  const out = [...best.values()].map((o) => ({ ...o, kind: "attack", value: optionValue({ avg: o.avg, kind: "attack" }), imposes: riderStatuses(o) }));
  if (aiActions) {
    for (const o of aiActions.castOptions(actor)) {
      if (o.unavailable || o.area || o.kind === "heal") continue;
      if (o.activation === "bonus" && o.kind !== "attack") continue; // v1.1.13: va aparte (useBonusAbility), no en lugar del ataque
      if (o.kind === "save" && !(o.activity?.damage?.parts?.length) && !listOf(o.activity?.effects).length) continue;
      out.push(o);
    }
  }
  return out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.avg - a.avg);
}

/** v1.1.13: estados de la salvación que sigue a un ataque del mismo objeto (Garra del Necrófago: Paralizado). */
function riderStatuses(o) {
  const save = listOf(o.item?.system?.activities).find((x) => x.type === "save" && x.activation?.type !== "turnEnd");
  return save && aiActions?.statusesOf ? aiActions.statusesOf(save) : [];
}

const listOf = (coll) => (coll ? (Array.isArray(coll) ? coll : coll.contents ?? [...coll]) : []);

const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
const numOf = (w) => NUM_WORDS[String(w).toLowerCase()] ?? (Number(w) || 0);
const NUM_RE = "a|an|one|two|three|four|five|six|un|una|uno|dos|tres|cuatro|cinco|seis|\\d+";
const NUM_MULTI_RE = "two|three|four|five|six|dos|tres|cuatro|cinco|seis|\\d+";

/** Texto del multiataque. v0.4.6: con Babele, primero la descripción original en inglés (flags.babele.originalPayload). */
function multiattackSources(actor, feat) {
  const out = [];
  const items = actor.flags?.babele?.originalPayload?.items ?? actor.getFlag?.("babele", "originalPayload")?.items ?? null;
  if (items) {
    const k = Object.keys(items).find((n) => /^multiattack/i.test(n));
    const d = k ? items[k]?.description : null;
    if (d) out.push({ lang: "en-original", html: String(d) });
  }
  out.push({ lang: "ficha", html: String(feat.system?.description?.value ?? "") });
  return out;
}

/**
 * Multiataque de una ficha. v1.1.15: lo lee rules/v1115.mjs (readMultiattack): alternativas («A, o bien B») que no se suman,
 * «usa X dos veces», «sustituye un ataque por un conjuro concreto» y «tantos como cabezas». Devuelve null si no hay o no se
 * entiende; si no, { featId, options, replaces, text, lang } y, de la primera alternativa, { groups, uses, useGroups, replace }.
 */
function parseMultiattack(actor) {
  const feat = actor.items.find((i) => (i.system?.identifier ?? "") === "multiattack" || /^(multiattack|multiataque)/i.test(i.name));
  if (!feat) return null;
  const norm = (x) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  // v1.1.12 (#11): por id, nombre, nombre original (Babele) o identificador en forma de slug.
  const resolve = (ref) => actor.items.get(ref) ?? actor.items.find((i) => norm(i.name) === norm(ref) || i.system?.identifier === ref.toLowerCase()
    || V1112.refMatches(ref, { name: i.name, originalName: i.flags?.babele?.originalName ?? "", identifier: i.system?.identifier ?? "" })) ?? null;
  // «?Slam»: nombre suelto en una alternativa; se busca igual.
  const known = (ids) => (ids ?? []).map((id) => (actor.items.get(id) ? id : resolve(id.replace(/^\?/, ""))?.id)).filter(Boolean);
  const identifiers = listOf(actor.items).map((i) => i.system?.identifier ?? "");
  for (const src of multiattackSources(actor, feat)) {
    const html = V1115.fixMultiattackText(src.html, identifiers);
    const r = V1115.readMultiattack(V1115.markReferences(html, resolve));
    const options = r.options.map((o) => ({ when: o.when ? resolve(o.when.replace(/^\?/, ""))?.id ?? o.when : null,
      steps: o.steps.map((x) => (x.ids ? { ...x, ids: known(x.ids), ...(x.perHead ? { count: headsOf(actor) } : {}) } : x)).filter((x) => x.kind === "cast" || x.ids === null || x.ids.length) })).filter((o) => o.steps.some((x) => x.kind === "attack"
        || (r.options.length > 1 && x.kind === "use")));
    if (!options.some((o) => o.steps.some((x) => x.kind === "attack"))) continue;
    const replaces = r.replace.map((x) => ({ max: x.max, instead: x.instead ? resolve(x.instead)?.id ?? null : null,
      picks: x.picks.map((p) => (p.kind === "item" ? { ...p, id: known([p.id])[0] ?? null } : p)).filter((p) => p.kind === "cast" || p.id) }));
    const first = options[0].steps, uses = first.filter((x) => x.kind === "use");
    return { featId: feat.id, options, replaces, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200), lang: src.lang,
      groups: first.filter((x) => x.kind === "attack").map((x) => ({ itemIds: x.ids ? new Set(x.ids) : null, count: x.count, ...(x.any ? { anyCombination: true } : {}) })),
      uses: uses.flatMap((x) => Array(x.times).fill(x.ids[0])), useGroups: uses.flatMap((x) => Array(x.times).fill(x.ids)), replace: replaces.flatMap((x) => x.picks.filter((p) => p.kind === "item").map((p) => p.id)) };
  }
  return null;
}

/** Cabezas que le quedan a una criatura con «Multiple Heads» (Hidra): la marca del combate o las de su texto. */
function headsOf(actor) {
  const marked = Number(actor.getFlag?.(MOD, "heads"));
  if (marked > 0) return marked;
  const t = listOf(actor.items).find((i) => i.system?.identifier === "multiple-heads");
  const m = t && new RegExp(`(${NUM_RE})\\s+(?:heads|cabezas)`, "i").exec(`${t.flags?.babele?.originalPayload?.description ?? ""} ${t.system?.description?.value ?? ""}`);
  return m ? numOf(m[1]) : 1;
}

/** v1.1.15: entrada «puede sustituir un ataque por…» que permite esta opción (rasgo o conjuro), o null. */
const replacementFor = (multi, o) => multi?.replaces?.find((r) => r.picks.some((p) => (p.kind === "item" ? p.id === o.itemId || (!!o.sourceItemId && p.id === o.sourceItemId) // «a use of Spellcasting» (Oni): cualquiera de sus conjuros
  : V1115.castMatches(p.cast, { sourceItemId: o.sourceItemId, sourceActivityId: o.sourceActivityId, uuid: o.sourceSpellUuid, identifier: o.item?.system?.identifier, name: o.item?.flags?.babele?.originalName ?? o.item?.name })))) ?? null;
/** Quita del plan el ataque que se sustituye: el que dice el texto o, si vale cualquiera, el último. */
function withoutReplaced(plan, entry) {
  const i = entry?.instead ? plan.findIndex((a) => a.itemId === entry.instead) : plan.findLastIndex((a) => a.kind === "attack" && !a.spellLevel);
  return i < 0 ? plan : plan.filter((_, k) => k !== i);
}

/**
 * Plan de ataques para el turno. Prioridad: paso del LLM → multiataque → mejor ataque.
 * Para "cualquier combinación" (melee o distancia), se usa el modo del primer ataque (el de más daño).
 */
function resolvePlan(actor, attacks, step, { ready = () => true, since = () => Infinity } = {}) {
  const multi = parseMultiattack(actor);
  const multiPlan = (want = null, itemId = null) => {
    if (!multi) return null;
    // v1.1.15: una sola alternativa. Primero la que pide un rasgo ya usado este turno (Gólem de arcilla: Acelerar); si se pide
    // un modo (a distancia), la que lo tiene en todos sus ataques (Medusa: 3 Rayos venenosos); si no, la primera del texto.
    const plans = multi.options.filter((o) => !o.when || since({ itemId: o.when }) === 0).map((o) => ({ when: o.when, plan: optionPlan(o, want) })).filter((x) => x.plan.length);
    const ofMode = want ? plans.find((x) => x.plan.every((a) => a.mode === want)) : null;
    const ofItem = itemId ? plans.find((x) => x.plan.some((a) => a.itemId === itemId || a.meleeSwap?.itemId === itemId)) : null;
    return (ofItem ?? plans.find((x) => x.when) ?? ofMode ?? plans.find((x) => x.plan.some((a) => a.kind === "attack")))?.plan ?? null;
  };
  const optionPlan = (option, want) => {
    const plan = [];
    for (const g of option.steps) {
      if (g.kind === "attack") {
        const pool = g.ids ? attacks.filter((a) => g.ids.includes(a.itemId)) : attacks;
        if (!pool.length) continue;
        const mode = want ?? plan[0]?.mode ?? pool[0].mode;
        const pick = pool.find((a) => a.mode === mode) ?? pool[0];
        // v0.4.7: si el ataque elegido es a distancia y el grupo permite otro, el mejor cuerpo a cuerpo del grupo.
        // v1.1.4 (#17): también si el grupo tiene varios objetos (Caballero: espadón o ballesta en cualquier combinación).
        const swap = pick.mode === "ranged" && (g.any || !g.ids || g.ids.length > 1) ? pool.find((a) => a.mode === "melee") ?? null : null;
        for (let i = 0; i < g.count; i++) plan.push(swap ? { ...pick, meleeSwap: swap } : pick);
        continue;
      }
      // v1.1.1 (punto 27): pasos «usa X», en el orden del texto. v1.1.12 (#11): con alternativas, un paso «alt» que elige al atacar.
      const picks = g.kind === "cast" ? [castPick(actor, g.cast)].filter(Boolean) : g.ids.map((id) => usePick(actor, id)).filter(Boolean);
      if (!picks.length) continue;
      const one = picks.length === 1 ? picks[0] : { kind: "alt", options: picks, name: picks.map((x) => x.name).join(" o "), label: picks.map((x) => x.label ?? x.name).join(" o "),
        mode: picks[0].mode ?? "melee", reachFt: Math.max(...picks.map((x) => x.reachFt ?? 5)), rangeFt: Math.max(...picks.map((x) => x.rangeFt ?? 5)), longFt: Math.max(...picks.map((x) => x.longFt ?? 5)), avg: 0, noDisadvantage: true };
      for (let i = 0; i < (g.times ?? 1); i++) plan.push(one);
    }
    return plan;
  };
  const bestMelee = attacks.find((a) => a.mode === "melee" && a.kind === "attack" && !a.spellLevel) ?? null;
  const single = (a) => (a.mode === "ranged" && bestMelee && a.kind === "attack" ? { ...a, meleeSwap: bestMelee } : a);
  // v1.1.0: un conjuro o rasgo que vale más que todo el multiataque se usa en su lugar.
  const basic = () => {
    const mp = multiPlan();
    // v1.1.13: una habilidad de un objetivo (estado, recarga, usos contados) se usa cuando sirve contra alguien, aunque su
    // daño sea menor que el del multiataque (o no haga daño). Los conjuros con espacio siguen comparando su valor.
    const planValue = (mp ?? attacks.filter((a) => a.kind === "attack").slice(0, 1)).reduce((s, a) => s + (a.value ?? optionValue({ avg: a.avg ?? 0, kind: "attack" })), 0);
    const inMulti = (a) => (multi?.uses ?? []).some((id) => id === a.itemId || id === a.sourceItemId) || !!replacementFor(multi, a);
    const inGroups = (a) => !!multi?.options.some((o) => o.steps.some((g) => g.kind === "attack" && (!g.ids || g.ids.includes(a.itemId))));
    const rider = mp ? attacks.find((a) => a.kind === "attack" && a.imposes?.length && a.mode === "melee" && !inGroups(a) && ready({ statuses: a.imposes }) && since(a) > 2) : null;
    if (rider) return [rider];
    const ability = attacks.find((a) => (a.kind === "save" || a.kind === "damage") && !a.usesSlot && !inMulti(a) && ready(a)
      && V1113.worthUsing({ limited: a.limited, value: a.value, planValue, statuses: a.imposes, sinceTurns: since(a) }).use);
    if (ability) return [ability];
    // v1.1.13: «puede sustituir un ataque por X» (Golpe de escudo del Gladiador, Drenar vida): X + el resto de ataques.
    // v1.1.15: también un conjuro concreto («…a use of Spellcasting to cast Mind Spike»). A distancia va al final: primero se acerca
    // y ataca. Los que son una tirada de ataque se lanzan antes de moverse (usePreSwap).
    const swapIn = mp && mp.length > 1 ? attacks.find((a) => (a.kind === "save" || a.kind === "damage") && replacementFor(multi, a) && ready(a)
      && V1113.worthUsing({ limited: a.limited, value: a.value, planValue: mp[0].value ?? 0, statuses: a.imposes, sinceTurns: since(a) }).use) : null;
    if (swapIn) { const left = withoutReplaced(mp, replacementFor(multi, swapIn)); return swapIn.mode === "melee" ? [swapIn, ...left] : [...left, swapIn]; }
    const cast = attacks.find((a) => ((a.kind !== "attack" && a.usesSlot !== false) || a.spellLevel > 0) && !(mp && replacementFor(multi, a)));
    if (mp && cast && (cast.value ?? 0) > mp.reduce((s, a) => s + (a.value ?? optionValue({ avg: a.avg, kind: "attack" })), 0)) return [cast];
    const first = attacks.find((a) => a.kind === "attack" || a.usesSlot !== false) ?? attacks[0];
    return mp ?? (first ? [single(first)] : []);
  };
  // Alternativa a distancia (si el plan es cuerpo a cuerpo y no se llega este turno).
  const ranged = () => {
    const p = multiPlan("ranged");
    if (p && p.every((a) => a.mode === "ranged")) return p;
    const r = attacks.find((a) => a.mode === "ranged" && (a.rangeFt ?? 0) > 5);
    return r ? [single(r)] : null;
  };
  const withAlt = (o) => ({ ...o, altRanged: o.plan[0]?.mode === "melee" ? ranged() : null });
  if (!step) return withAlt({ plan: basic(), source: multi ? "multiataque" : "mejor-ataque" });
  const wanted = step.accion ?? null;
  if (wanted === "MULTI" || (multi && wanted === multi.featId)) {
    const p = multiPlan();
    return withAlt(p ? { plan: p, source: "llm:multiataque" } : { plan: basic(), source: "llm→basico", wanted, substituted: "sin multiataque ejecutable" });
  }
  const direct = attacks.filter((a) => a.itemId === wanted);
  // v1.1.4 (#17): un ataque suelto que forma parte del multiataque se sube a Multiataque (Druida, Caballero: log 2).
  if (direct.length && multi && multi.options.some((o) => V114.multiattackCovers(o.steps.filter((g) => g.kind === "attack").map((g) => ({ itemIds: g.ids })), wanted))) {
    const p = multiPlan(direct[0].mode, wanted); // v1.1.15: la alternativa que lo tiene
    if (p && p.length > 1) return withAlt({ plan: p, source: "llm:ataque→multiataque", wanted: direct[0].label, substituted: "multiataque disponible" });
  }
  // v1.1.9 (#16): rasgo que el multiataque deja usar EN LUGAR de un ataque (Guight: Drenaje de vida + un ataque). Antes
  // la IA usaba solo el rasgo y perdía el otro ataque (log del 11/12 09:04–09:05).
  if (multi?.replace?.includes(wanted)) {
    const sub = attacks.find((a) => a.itemId === wanted) ?? aiActions?.castOptions(actor).find((o) => o.itemId === wanted && !o.unavailable && !o.area) ?? null;
    const p = sub ? multiPlan() : null;
    if (sub && p && p.length > 1) return withAlt({ plan: sub.mode === "melee" ? [sub, ...withoutReplaced(p, replacementFor(multi, sub))] : [...withoutReplaced(p, replacementFor(multi, sub)), sub], source: "llm:multiataque (sustituye un ataque)", wanted: sub.label ?? sub.name, substituted: "multiataque: un ataque cambiado por el rasgo" });
  }
  if (direct.length) return withAlt({ plan: [single(direct[0])], source: "llm:ataque" });
  const item = actor.items.get(wanted);
  const co = item ? (aiActions?.castOptions(actor).find((o) => o.itemId === item.id) ?? aiActions?.castOptionForFeature?.(actor, item) ?? null) : null; // v1.1.12 (#11)
  if (co && !co.unavailable && !co.area && co.kind !== "heal" && co.itemId !== item.id) return withAlt({ plan: [{ ...co, label: `${item.name} (${co.name})` }], source: "llm:rasgo→conjuro" });
  const why = !wanted ? "paso sin acción" : !item ? "acción desconocida"
    : co?.unavailable ? `${item.name}: ${co.unavailable}` : co?.kind === "heal" ? `${item.name}: curación, solo si hay un herido`
    : co?.activation === "bonus" ? `${item.name}: acción adicional, se usa además del ataque` // v1.1.13
    : co?.area ? `${item.name}: área sin nadie dentro desde donde está (o ya usada este turno)`
    : item.type === "spell" ? `conjuro no soportado (${item.name})` : `rasgo no soportado (${item.name})`;
  return withAlt({ plan: basic(), source: "llm→basico", wanted: item?.name ?? wanted, substituted: why });
}

/**
 * v1.1.1 (punto 27): paso "usa X" de un multiataque. Si X es un conjuro o rasgo de salvación o daño, va por aiActions
 * (castOptions); si no, es un rasgo de utilidad a 5 ft (p. ej. Antenas: corroer) que resuelve useTrait.
 */
function usePick(actor, itemId) {
  const item = actor.items.get(itemId);
  if (!item) return null;
  const co = aiActions?.castOptions(actor).find((o) => o.itemId === itemId && !o.unavailable && !o.area);
  if (co) return co;
  // v1.1.12 (#11): rasgo que lanza un conjuro (Encantar → Dominar persona): el conjuro que guarda la ficha, por sus datos.
  const viaCast = aiActions?.castOptionForFeature?.(actor, item);
  if (viaCast && !viaCast.area) return { ...viaCast, label: `${item.name} (${viaCast.name})` };
  const act = listOf(item.system?.activities)[0] ?? null;
  const rg = Number(act?.range?.value ?? item.system?.range?.value) || 5;
  return { kind: "use", item, itemId, activity: act, name: item.name, label: item.name, mode: "melee", reachFt: Math.max(5, rg), rangeFt: Math.max(5, rg), longFt: Math.max(5, rg), avg: 0, noDisadvantage: true };
}

/** v1.1.15: paso «usa Spellcasting para lanzar X» del multiataque (Dríade: Encantar monstruo). null si no puede lanzarlo. */
function castPick(actor, cast) {
  return aiActions?.castOptions(actor).find((o) => !o.unavailable && !o.area && replacementFor({ replaces: [{ picks: [{ kind: "cast", cast }] }] }, o)) ?? null;
}

/** Tipos de daño de una actividad (partes + daño base del arma). */
function damageTypesOf(activity) {
  const item = activity?.item ?? activity?.parent?.parent ?? null;
  const parts = listOf(activity?.damage?.parts);
  const types = parts.flatMap((p) => [...(p?.types ?? [])]);
  if (activity?.damage?.includeBase !== false) types.push(...[...(item?.system?.damage?.base?.types ?? [])]);
  return [...new Set(types.filter(Boolean))];
}

/**
 * v1.1.1 (punto 27): rasgo de utilidad sobre un objetivo. Por la característica: si la descripción corroe objetos
 * (Antenas, Óxido), salvación de Destreza si la trae (actividad o texto) y −1 a la CA de la armadura no mágica del PJ
 * (efecto en el actor que se quita al salir de la mazmorra; nunca se destruye el objeto). Si no, solo se anota.
 */
async function useTrait(scene, token, targetToken, pick) {
  const item = pick.item;
  const desc = `${item?.flags?.babele?.originalPayload?.description ?? ""} ${item?.system?.description?.value ?? ""}`;
  const corr = V111.corrosionFromText(desc);
  if (!corr) {
    // v1.1.2 (puntos 12 y 21): salvación con estado que solo está en el texto (Encantar de la Súcubo).
    const tc = aiActions?.textConditionTrait(item);
    if (tc && !tc.unsupported && targetToken) { const r = await aiActions.useConditionTrait(scene, token, targetToken, item, tc); if (r) return r; return "usa"; } // v1.1.7 (#20)
    await addEvent({ type: "ai-trait-unsupported", npc: token.name, trait: item?.name, target: targetToken?.name ?? null, family: tc?.family ?? null, why: tc?.why ?? "rasgo sin efecto automático", note: "rasgo sin efecto automático" });
    await say(scene, `<p>${esc(token.name)} usa <b>${esc(item?.name)}</b>.</p>`);
    return "usa";
  }
  const tActor = targetToken.actor;
  const armor = listOf(tActor?.items).find((i) => i.type === "equipment" && i.system?.equipped && ["light", "medium", "heavy", "shield"].includes(i.system?.type?.value)
    && !(i.system?.properties?.has?.("mgc")) && !["padded", "leather", "studded", "hide"].includes(i.system?.type?.baseItem ?? ""));
  const weapon = listOf(tActor?.items).find((i) => i.type === "weapon" && i.system?.equipped && !(i.system?.properties?.has?.("mgc")));
  const obj = corr.target === "weapon" ? weapon : corr.target === "armor" ? armor : armor ?? weapon;
  if (!obj) {
    await addEvent({ type: "ai-corrode", npc: token.name, target: targetToken.name, result: "sin objeto de metal no mágico" });
    await say(scene, `<p>${esc(token.name)} usa <b>${esc(item?.name)}</b> contra ${esc(targetToken.name)}: no lleva nada de metal no mágico que corroer.</p>`);
    return "usa";
  }
  const dcAct = V1113.saveDcOf(pick.activity, { item }).dc; // v1.1.13
  const dcTxt = Number(String(desc).match(/(?:DC|CD)\s*(\d+)/i)?.[1]) || null;
  const dc = dcAct ?? dcTxt;
  let saved = false, total = null;
  if (dc) {
    const sv = isPC(targetToken) && combatApi?.rollPcSave ? await combatApi.rollPcSave(tActor, targetToken, { ability: "dex", dc, what: item?.name, source: token })
      : { total: (await tActor.rollSavingThrow({ ability: "dex", target: dc }, { configure: false }, { create: true }))?.[0]?.total ?? null };
    total = sv?.total ?? null;
    saved = total !== null && total >= dc;
  }
  if (!saved) {
    const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    const isArmor = obj.type === "equipment";
    await tActor.createEmbeddedDocuments("ActiveEffect", [{ name: `Corroído: ${obj.name} (${isArmor ? "−1 CA" : "−1 al daño"})`, img: "icons/svg/acid.svg", origin: item?.uuid ?? null,
      changes: isArmor ? [{ key: "system.attributes.ac.bonus", mode: ADD, value: "-1" }] : [{ key: "system.bonuses.mwak.damage", mode: ADD, value: "-1" }],
      flags: { [MOD]: { corrosion: obj.id } } }]);
  }
  await addEvent({ type: "ai-corrode", npc: token.name, target: targetToken.name, object: obj.name, dc, total, saved });
  await say(scene, `<p>${esc(token.name)} usa <b>${esc(item?.name)}</b> contra ${esc(targetToken.name)}${dc ? ` (Destreza ${total ?? "?"} vs CD ${dc})` : ""}: ${saved ? "lo evita" : `${esc(obj.name)} se corroe (${obj.type === "equipment" ? "−1 a la CA" : "−1 al daño"} mientras dure la mazmorra)`}.</p>`);
  return saved ? "falla" : "impacta";
}

/** v1.1.20 (#7): ¿vería el hostil al objetivo desde ese punto? Las mismas reglas que canSee; la luz sobre el objetivo se mira una vez. */
function seerFor(scene, viewer, target) {
  const S = viewerSenses(viewer), { pxPerUnit } = gridOf(scene);
  if (!S.enabled || (isEscondido(target) && !isPC(viewer)) || (viewer.level ?? null) !== (target.level ?? null)) return () => false;
  const invisible = isInvisible(target) && !target.getFlag?.(MOD, "revealed");
  const max = (Number(S1("maxDistanceFt", 0)) || 0) * pxPerUnit, dark = S.darkFt * pxPerUnit, inv = S.invisFt * pxPerUnit;
  const pts = targetPoints(target, scene).map((p) => ({ p, lit: !invisible && !!isLit(scene, p).lit }));
  return (from) => pts.some(({ p, lit }) => {
    const d = dist(from, p);
    if (invisible ? d > inv : (max > 0 && d > max) || (d > dark && !lit)) return false;
    return !wallsBlock(scene, "sight", from, p, viewer.level ?? null).blocked;
  });
}
/** Centro del cuerpo de una criatura de varias casillas. */
function centerOf(cells, g) {
  const cs = cells.map((x) => cellCenter(x, g));
  return { x: cs.reduce((n, p) => n + p.x, 0) / cs.length, y: cs.reduce((n, p) => n + p.y, 0) / cs.length };
}

// Casillas desde las que se puede usar el ataque contra el objetivo.
function attackCells(scene, g, pcToken, atk, occ, walls) {
  if (atk.mode === "melee") return reachCells(scene, g, pcToken, atk.reachFt, occ, walls);
  const tcell = cellOf(pcToken, g);
  const tcells = footprint(pcToken, g);
  // Distancia: dentro del rango normal y con línea de visión (muros de visión).
  const out = new Set();
  const span = Math.ceil(atk.rangeFt / g.distance) + Math.max(Math.round(pcToken.width ?? 1), Math.round(pcToken.height ?? 1));
  const tc = tokenCenter(pcToken, scene);
  for (let dc = -span; dc <= span; dc++) {
    for (let dr = -span; dr <= span; dr++) {
      const cell = { c: tcell.c + dc, r: tcell.r + dr };
      if ((!dc && !dr) || cell.c < g.minC || cell.c > g.maxC || cell.r < g.minR || cell.r > g.maxR) continue;
      if (distToCells(cell, tcells, g) > atk.rangeFt + 1e-6) continue;
      if (tcells.some((t) => t.c === cell.c && t.r === cell.r)) continue;
      if (occ.blockEnd.has(ckey(cell.c, cell.r))) continue;
      if (wallsBlock(scene, "sight", cellCenter(cell, g), tc).blocked) continue;
      if (atk.sees && !atk.sees(cellCenter(cell, g))) continue; // v1.1.20 (#7)
      out.add(ckey(cell.c, cell.r));
    }
  }
  return out;
}

// Objetivo para un ataque concreto desde la posición actual. Desventaja a distancia: rango largo o enemigo a 5 ft.
// v0.5.1: distancias y alcance desde cualquiera de las casillas del atacante (criaturas grandes).
function targetForAttack(scene, g, token, atk, preferred, pcs, walls) {
  const mine = bodyCells(token, g);
  const dFrom = (cells) => Math.min(...mine.map((m) => distToCells(m, cells, g)));
  const alive = pcs.filter((p) => !p.hidden && isAlive(p) && !isEscondido(p));
  const adjacentEnemy = alive.some((p) => dFrom(footprint(p, g)) <= g.distance + 1e-6 && !INCAP.some((s) => p.actor?.statuses?.has?.(s)));
  const check = (p) => {
    const cells = footprint(p, g);
    const d = dFrom(cells);
    if (atk.mode === "melee") {
      const pairs = mine.flatMap((m) => cells.filter((t) => cellDistFt(m, t, g) <= atk.reachFt + 1e-6).map((t) => [m, t]));
      if (!pairs.length) return null;
      if (pairs.every(([m, t]) => wallsBlock(scene, "move", cellCenter(m, g), cellCenter(t, g), null, walls).blocked)) return null;
      return { token: p, d, disadvantage: false };
    }
    if (d > atk.longFt + 1e-6) return null;
    // v0.6.1.2 (decisión 21): a distancia, contra un PJ localizado que no ve, si no hay muro de visión en medio (la
    // desventaja la pone doAttack).
    const v = canSee(scene, token, p);
    if (!v.seen && !(locates(v) && !wallsBlock(scene, "sight", tokenCenter(token, scene), tokenCenter(p, scene), token.level ?? null).blocked)) return null;
    const long = d > atk.rangeFt + 1e-6;
    return { token: p, d, disadvantage: long || adjacentEnemy, why: [long && "rango largo", adjacentEnemy && "enemigo adyacente"].filter(Boolean).join(", ") || null };
  };
  if (preferred && alive.includes(preferred)) { const r = check(preferred); if (r) return r; }
  return alive.map(check).filter(Boolean).sort((a, b) => a.d - b.d)[0] ?? null;
}

function avgDamage(activity, { scaling = 0 } = {}) {
  try {
    const cfg = activity.getDamageConfig?.(scaling ? { scaling } : {}) ?? {};
    let total = 0;
    for (const r of cfg.rolls ?? []) {
      const formula = (r.parts ?? []).join(" + ");
      if (!formula) continue;
      const mk = () => new Roll(formula, r.data ?? activity.getRollData?.() ?? {});
      const mn = mk().evaluateSync({ minimize: true, strict: false }).total;
      const mx = mk().evaluateSync({ maximize: true, strict: false }).total;
      total += (mn + mx) / 2;
    }
    return total;
  } catch (err) {
    return 0;
  }
}

function targetDescriptor(targetToken) {
  const a = targetToken.actor;
  return { name: targetToken.name, img: a?.img, uuid: a?.uuid, ac: a?.system?.attributes?.ac?.value ?? null };
}

async function doAttack(scene, token, targetToken, pick, { disadvantage = false, why = null } = {}) {
  let { activity } = pick;
  // v1.1.0 (punto 1): conjuro o rasgo de salvación o de daño automático sobre un objetivo.
  if (aiActions && (pick.kind === "save" || pick.kind === "damage")) return aiActions.cast(scene, token, [targetToken], pick, { reason: "objetivo" });
  // v1.1.1 (punto 27): paso "usa X" del multiataque (rasgo de utilidad).
  if (pick.kind === "use") return useTrait(scene, token, targetToken, pick);
  // v1.1.12 (#11): «usa A o B»: la primera que sirva contra este objetivo (requisitos, ya lo tiene, sin usos).
  if (pick.kind === "alt") {
    const tried = [];
    for (const opt of pick.options ?? []) {
      const r = await doAttack(scene, token, targetToken, opt, { disadvantage, why });
      tried.push(`${opt.name}: ${r}`);
      if (!["requisito", "sin-objetivo-util", "sin-espacio", "sin-cd"].includes(r)) { await addEvent({ type: "ai-alt", npc: token.name, target: targetToken.name, tried }); return r; }
    }
    await addEvent({ type: "ai-alt", npc: token.name, target: targetToken.name, tried, note: "ninguna alternativa sirve contra este objetivo" });
    return "sin-objetivo-util";
  }
  // v1.1.0 (punto 1): conjuro de ataque con espacio: se gasta el espacio (al nivel que convenga) antes de tirar.
  let spellPrep = pick.ray?.prep ?? null;
  if (aiActions && pick.kind === "attack" && pick.spellLevel > 0 && !pick.ray) {
    spellPrep = aiActions.prepareCast(token.actor, pick, { targetHp: hpOf(targetToken).value });
    if (!spellPrep) { await addEvent({ type: "ai-cast-skip", npc: token.name, spell: pick.label, why: "sin espacio" }); return "sin-espacio"; }
    spellPrep.paid = await aiActions.payCost(token.actor, pick, spellPrep.slotLevel);
    if (pick.concentration) await aiActions.beginConcentration(token.actor, pick.item);
    // v1.1.15: un conjuro de varios rayos se paga una vez y tira un ataque por rayo (Rayo abrasador lanzaba solo uno). Si el
    // objetivo cae, los que quedan van a otro PJ a la vista y al alcance.
    if (pick.rays > 1) {
      const results = [];
      for (let i = 0, tgt = targetToken; i < pick.rays; i++) {
        if (!isAlive(tgt)) tgt = scene.tokens.find((t) => isPC(t) && isAlive(t) && !t.hidden && tokenDistFt(scene, token, t) <= (pick.rangeFt || 5) + 0.01 && canSee(scene, token, t).seen) ?? null;
        if (!tgt) break;
        results.push(await doAttack(scene, token, tgt, { ...pick, label: `${pick.label} (rayo ${i + 1} de ${pick.rays})`, ray: { prep: spellPrep } }, { disadvantage, why }));
      }
      return results.find((r) => r === "critico") ?? results.find((r) => r === "impacta") ?? results[0] ?? "falla";
    }
  }
  const tActor = targetToken.actor;
  const ac = tActor?.system?.attributes?.ac?.value ?? 10;
  const desc = targetDescriptor(targetToken);
  const msgFlags = { data: { flags: { dnd5e: { targets: [desc] } } } };
  const cfg = { target: ac };
  const inv = invisibilityMods(scene, token, targetToken);
  // v0.5.0: estados 2024 del atacante y del objetivo.
  const cond = conditionMods(scene, token, targetToken);
  applyFlagEdge(cond, token, targetToken, activity); // v1.1.15
  creature?.activityEdge(cond, scene, token, targetToken, activity); // v1.1.15: «con ventaja si…»
  // v0.7.0: maestría Debilitar (Sap) de un PJ: desventaja en su próximo ataque (se gasta al atacar).
  const sap = token.getFlag(MOD, "sap");
  if (sap) { cond.disadvantage = true; cond.why.push(`${token.name} debilitado (maestría)`); await token.unsetFlag(MOD, "sap").catch(() => {}); }
  // v1.1.0 (punto 5): flanqueo, solo con la regla opcional activada.
  if (pick.mode === "melee" && S1("flankingAdvantage", false) && isFlanking(scene, token, targetToken)) { cond.advantage = true; cond.why.push("flanqueo"); }
  if (inv.advantage || cond.advantage) cfg.advantage = true;
  if (disadvantage || inv.disadvantage || cond.disadvantage) cfg.disadvantage = true;
  // v1.1.15 (T3): el mismo ataque con otro daño según la situación (Trasgo con ventaja, enjambre ensangrentado).
  const variant = creature?.variantFor(scene, token, targetToken, activity, { advantage: !!cfg.advantage && !cfg.disadvantage }) ?? activity;
  if (variant !== activity) { activity = variant; pick = { ...pick, activity, label: `${pick.name} / ${variant.name}` }; }
  // v0.7.0: con Midi-QOL, el ataque lo resuelve Midi (reacciones del jugador, crítico, daño y efectos). Si Midi no
  // arranca el uso, sigue el plan B de abajo.
  // v1.0.1: con la pestaña del ejecutor en segundo plano, el uso de Midi no termina (registro del 27–28/11: 8 de 8
  // ataques con la pestaña oculta acabaron en timeout y 12 de 12 con la pestaña visible salieron bien). En ese caso el
  // ataque lo resuelve el plan B del módulo (sin reacciones de los jugadores), salvo que el ajuste diga lo contrario.
  const tabHidden = globalThis.document?.visibilityState === "hidden";
  const midiHidden = game.settings.get(MOD, "midiHiddenTab") ?? "planB";
  // v1.1.3 (backlog 1.1.3 #7c): sin ninguna escena en pantalla Midi falla ("reading 'id'"): plan B directamente.
  const midiCanvas = V113.midiCanvasCheck({ hasCanvas: !!globalThis.canvas, viewingSceneId: globalThis.canvas?.scene?.id ?? null, ready: !!globalThis.canvas?.ready });
  const noCanvas = !midiCanvas.ok && !!combatApi?.useMidi();
  const skipMidi = (tabHidden && midiHidden === "planB" && !!combatApi?.useMidi()) || (!!pick.forcePlanB && !!combatApi?.useMidi()) || noCanvas;
  if (skipMidi && noCanvas && !(tabHidden && midiHidden === "planB") && !pick.forcePlanB) await addEvent({ type: "midi-skip-no-canvas", npc: token.name, target: targetToken.name, activity: pick.label, note: `${midiCanvas.why}: plan B` });
  else if (skipMidi) await addEvent({ type: "midi-skip-hidden-tab", npc: token.name, target: targetToken.name, activity: pick.label, note: pick.forcePlanB ? "conjuro de un hostil: lo resuelve el módulo" : "pestaña del ejecutor oculta: plan B" });
  // v1.1.7 (backlog 1.1.7 #24): la 1.1.6 #16 prometía avisar cuando la partida pasa al plan B en marcha; no lo hacía.
  // Una vez por escena: evento y aviso en el chat de la mazmorra.
  if (skipMidi && !pick.forcePlanB && combatApi?.useMidi()) {
    state.altRuntime ??= new Set();
    if (!state.altRuntime.has(scene.id)) {
      state.altRuntime.add(scene.id);
      const why = noCanvas ? midiCanvas.why : "la pestaña de GM-Auto está oculta";
      await addEvent({ type: "dg-alt-mode-runtime", scene: scene.name, why, npc: token.name });
      await say(scene, `<p><i>Aviso: ${esc(why)}. Los ataques de las criaturas los resuelve el módulo (plan B) hasta que GM-Auto vuelva a tener la pestaña visible; el módulo te ofrecerá las reacciones al recibir daño.</i></p>`).catch(() => {});
    }
  }
  if (combatApi?.useMidi() && !skipMidi) {
    const combat = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === token.id)) ?? null;
    const adv = !!cfg.advantage && !cfg.disadvantage, dis = !!cfg.disadvantage && !cfg.advantage;
    const tAtk = Date.now(); // v1.1.1 (punto 22): duración del workflow de Midi
    // v1.1.7 (#17, decisión del usuario 08/12): primero Midi. Ya no se bloquea la salvación de concentración de Midi antes
    // del ataque (`guardConcentration`); el módulo solo la pide si Midi no lo hace (afterNpcHit).
    let r = await combatApi.npcAttack({ scene, combat, token, targetToken, pick, advantage: adv, disadvantage: dis }).catch(async (err) => {
      await addEvent({ type: "error", where: "npcAttackMidi", npc: token.name, msg: err.message });
      return null;
    });
    // v1.0.1: Midi no terminó (timeout sin tirada): no es un fallo. Si la pestaña está oculta ahora, se intenta el plan B
    // (el uso de Midi colgado se aborta antes); si no, el ataque queda "sin resolver" y se avisa en el chat.
    if (r && r.timeout && r.total === null && !r.hit) {
      const nowHidden = globalThis.document?.visibilityState === "hidden";
      await addEvent({ type: "ai-attack", via: "midi", npc: token.name, target: targetToken.name, activity: pick.label, mode: pick.mode, attackMode: r.attackMode ?? null, unresolved: true, timeout: true,
        aborted: r.abortedWorkflow ?? null, tabHidden: nowHidden, fallback: nowHidden && midiHidden === "planB" && r.abortedWorkflow ? "plan B" : null });
      if (!(nowHidden && midiHidden === "planB" && r.abortedWorkflow)) {
        await say(scene, `<p><i>El ataque de ${token.name} contra ${targetToken.name} con ${pick.name} no se ha podido resolver (Midi-QOL no terminó a tiempo). No cuenta como fallo.</i></p>`);
        return "sin-resolver";
      }
      r = null; // sigue el plan B de abajo
    }
    if (r) {
      if (isInvisible(token)) await endInvisibility(token, "ataca");
      state.counters.aiAttacks += 1;
      if (r.hit) state.counters.aiHits += 1;
      const advMode = adv ? "ventaja" : dis ? "desventaja" : "normal";
      // v1.0.2: advMode = la que decidió el módulo; rollAdv = la de la tirada de Midi (pueden diferir por reglas de Midi).
      await addEvent({ type: "ai-attack", via: "midi", npc: token.name, target: targetToken.name, activity: pick.label, mode: pick.mode, attackMode: r.attackMode ?? null, dialogs: r.dialogsClicked || 0, total: r.total, ac, hit: r.hit, crit: r.crit, fumble: r.fumble,
        d20: r.d20 ?? null, formula: r.formula ?? null, workflowId: r.workflowId ?? null, // v1.1.2 (punto 19)
        advMode, rollAdv: r.advMode ?? null, invisible: inv.why, conditions: cond.why, why, raw: r.raw, applied: r.applied, appliedBy: r.appliedBy, hpBefore: r.before, hpAfter: r.after, timeout: r.timeout, error: r.error, workflow: r.workflowId,
        ...(v113?.takeCritCancel(r.workflowId) ? { critCancelled: v113.lastCritCancel } : {}), // v1.1.3 (#4)
        ...(r.midiApplied !== null && r.midiApplied !== undefined ? { midiApplied: r.midiApplied } : {}), ...(r.damageParts ? { damageParts: r.damageParts } : {}), // v1.1.3 (#7a)
        ...(r.midiApplied !== null && r.midiApplied !== undefined && r.raw !== null && r.midiApplied !== r.raw ? { diff: `Midi aplicó ${r.midiApplied}, tirada ${r.raw}` } : {}), // v1.1.4 (#13)
        ms: Date.now() - tAtk, ...(Date.now() - tAtk > 20000 ? { slow: "más de 20 s: probablemente una reacción pedida al jugador por Midi" } : {}) });
      const dis2 = (advMode === "ventaja" ? " con ventaja" : advMode === "desventaja" ? " con desventaja" : "")
        + (cond.why.length || inv.why.length ? ` (${[...inv.why, ...cond.why].join(", ")})` : "");
      await v111?.onAttackResolved({ attacker: token, target: targetToken, hit: !!r.hit }).catch(() => {}); // v1.1.1
      if (!r.hit) {
        await say(scene, `<p>${token.name} ataca a <b>${targetToken.name}</b> con ${pick.name}${dis2}: <b>falla</b>${r.total !== null ? ` (${r.total})` : ""}.</p>`);
        return "falla";
      }
      if (r.applied && isPC(targetToken)) await onPcDamaged(targetToken.actor, r.before, r.after, r.raw, r.crit).catch((err) => addEvent({ type: "error", where: "onPcDamaged", msg: err.message }));
      // v1.1.4 (#14, #18, #30): concentración del PJ, Curse Magic y efectos condicionados tras el daño real.
      await v114?.afterNpcHit({ scene, attacker: token, target: targetToken, activity, before: r.before, after: r.after, raw: r.raw, melee: pick.mode === "melee", via: "midi" }).catch((err) => addEvent({ type: "error", where: "v114-after-hit", msg: err.message }));
      // v1.1.11 (#4): Hellish Rebuke tras recibir el daño.
      if (r.applied && isPC(targetToken)) await v1111?.afterDamaged({ scene, attacker: token, target: targetToken, before: r.before, after: r.after, execId: `${r.workflowId}|${targetToken.id}`, via: "midi" }).catch((err) => addEvent({ type: "error", where: "v1111-damaged", msg: err.message }));
      if (isInvisible(token)) await endInvisibility(token, "causa daño");
      await say(scene, `<p>${token.name} ataca a <b>${targetToken.name}</b> con ${pick.name}${dis2}: <b>${r.crit ? "¡crítico!" : "impacta"}</b>, ${r.raw} de daño (${targetToken.name}: ${hpOf(targetToken).value}/${hpOf(targetToken).max} PG).</p>`);
      await runRiders({ scene, token, targetToken, activity, damageTaken: Math.max(0, (r.before ?? 0) - (r.after ?? 0)), midi: { used: true, saves: r.saves } });
      await v113?.onAiHit({ scene, token, targetToken, activity }).catch((err) => addEvent({ type: "error", where: "v113-attach", msg: err.message })); // v1.1.3 (#7a)
      return r.crit ? "critico" : "impacta";
    }
  }
  // v1.0.2: con Midi activo, Midi también envuelve rollAttack y abría el diálogo con las armas arrojadizas: se indica el
  // modo y el ataque queda marcado como de la IA (sin diálogos) hasta tirar el daño.
  const planB = combatApi?.useMidi?.() && combatApi?.npcPlanBRoll
    ? combatApi.npcPlanBRoll(activity, token, targetToken, cfg, cfg.advantage && !cfg.disadvantage ? "ventaja" : cfg.disadvantage && !cfg.advantage ? "desventaja" : "normal")
    : null;
  // v1.1.0 (punto 28): también sin Midi se indica el modo de ataque (lanzada, dos manos…) y queda en el registro.
  if (!planB && combatApi?.npcAttackMode) {
    const d = combatApi.npcAttackMode(activity, token, targetToken);
    if (d?.mode) cfg.attackMode = d.mode;
  }
  const attackModeUsed = planB?.mode ?? cfg.attackMode ?? null;
  let rolls;
  try { rolls = await activity.rollAttack(cfg, { configure: false }, foundry.utils.deepClone(msgFlags)); }
  catch (err) { await planB?.done(); throw err; }
  const roll = rolls?.[0];
  if (!roll) { await planB?.done(); await addEvent({ type: "ai-attack", npc: token.name, target: targetToken.name, note: "sin tirada (cancelada)" }); return "ataque-cancelado"; }
  const fumble = !!roll.isFumble;
  const hit = !fumble && (!!roll.isCritical || roll.total >= ac);
  // v1.1.3 (backlog 1.1.3 #4): crítico contra un portador de armadura adamantina → impacto normal.
  const critImm = V113.applyCritImmunity({ crit: !!roll.isCritical, autoCrit: hit && !roll.isCritical && cond.autoCrit }, hit ? v113?.critImmunityOf(tActor) : null);
  const autoCrit = critImm.autoCrit;
  let crit = critImm.crit || autoCrit; // v1.1.19 (#19): Púas plateadas puede quitarlo
  if (isInvisible(token)) await endInvisibility(token, "ataca");
  state.counters.aiAttacks += 1;
  if (hit) state.counters.aiHits += 1;
  const advMode = cfg.advantage && cfg.disadvantage ? "normal" : cfg.advantage ? "ventaja" : cfg.disadvantage ? "desventaja" : "normal";
  await addEvent({ type: "ai-attack", npc: token.name, target: targetToken.name, activity: pick.label, mode: pick.mode, attackMode: attackModeUsed, total: roll.total, d20: roll.d20?.total ?? null, formula: roll.formula, ac, hit, crit, autoCrit, fumble, disadvantage, advMode, invisible: inv.why, conditions: cond.why, why,
    ...(critImm.cancelled ? { critCancelled: critImm.cancelled } : {}) });
  const dis = (advMode === "ventaja" ? " con ventaja" : advMode === "desventaja" ? " con desventaja" : "")
    + (cond.why.length || inv.why.length ? ` (${[...inv.why, ...cond.why].join(", ")})` : "");
  await v111?.onAttackResolved({ attacker: token, target: targetToken, hit, actionType: activity.getActionType?.(attackModeUsed) ?? null }).catch(() => {}); // v1.1.1
  if (!hit) {
    await planB?.done();
    await say(scene, `<p>${token.name} ataca a <b>${targetToken.name}</b> con ${pick.name}${dis} (${roll.total} vs CA ${ac}): <b>falla</b>.</p>`);
    return "falla";
  }
  // v1.1.11 (#4): reacciones al impacto (Shield, Cutting Words, Silvery Barbs) en el plan B.
  const execIdB = `planB|${token.id}|${targetToken.id}|${Date.now()}`;
  if (isPC(targetToken) && v1111) {
    const rh = await v1111.onHit({ scene, attacker: token, target: targetToken, total: roll.total, ac, natural: roll.d20?.total ?? null, crit, autoCrit: !!cond.autoCrit, execId: execIdB, via: "planB" })
      .catch((err) => { addEvent({ type: "error", where: "v1111-planB-hit", msg: err.message }); return null; });
    if (rh && !rh.hit) {
      await planB?.done();
      await say(scene, `<p>${token.name} ataca a <b>${targetToken.name}</b> con ${pick.name}${dis} (${rh.total} vs CA ${rh.ac}): <b>falla</b> (reacción).</p>`);
      return "falla";
    }
    // v1.1.19 (#19, log del 18/12 21:21:31): Púas plateadas cambia el d20; si ya no es un 20, el daño no es crítico.
    if (rh?.used?.includes?.("silvery-barbs") && crit) {
      const still = V1119.critAfterReroll({ hit: rh.hit, natural: rh.natural, critRange: Number(activity?.attack?.critical?.threshold) || 20, autoCrit: !!cond.autoCrit }); // v1.1.21 (#3): también si antes fue un 20
      if (!still) { crit = false; await addEvent({ type: "crit-cancelled", npc: token.name, target: targetToken.name, why: `Púas plateadas: d20 ${rh.natural}` }); }
    }
  }
  // v1.1.2 (punto 26): Desviar ataques al impactar, antes de tirar el daño (plan B; con Midi lo hacen sus hooks).
  const deflect = isPC(targetToken) && v112 ? await v112.deflectOnHit({ attacker: token, target: targetToken, activity, crit, via: "planB", execId: `planB|${token.id}|${targetToken.id}|${Date.now()}` }).catch((err) => { addEvent({ type: "error", where: "deflect-planB", msg: err.message }); return null; }) : null;
  let dmg;
  try { dmg = await activity.rollDamage({ isCritical: crit, ...(spellPrep?.scaling ? { scaling: spellPrep.scaling } : {}) }, { configure: false }, foundry.utils.deepClone(msgFlags)); }
  finally { await planB?.done(); }
  const damages = (dmg ?? []).map((r) => ({ value: r.total, type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
  // v1.1.11 (#4): Uncanny Dodge, Absorb Elements y el resto de Cutting Words (plan B).
  if (isPC(targetToken) && v1111 && damages.length) {
    const rd = await v1111.onDamageRoll({ scene, attacker: token, target: targetToken, parts: damages.map((d) => ({ type: d.type, value: d.value })), execId: execIdB, via: "planB" }).catch(() => null);
    if (rd?.changed) rd.parts.forEach((p, i) => { damages[i].value = p.value; });
  }
  if (deflect) {
    const res = await v112.deflectApply(deflect, damages.map((d) => ({ type: d.type, value: d.value })));
    res.parts.forEach((p, i) => { damages[i].value = p.value; });
  }
  // v1.1.4 (#27): Desmoralizado (Demoralizing Shout): −N al siguiente impacto cuerpo a cuerpo contra otro que no sea quien gritó.
  const dmods = v114 ? await v114.npcDamageMods({ attacker: token, target: targetToken, melee: pick.mode === "melee", damages }).catch(() => null) : null;
  const raw = damages.reduce((s, d) => s + (d.value || 0), 0);
  const before = hpOf(targetToken).value, hp0 = { ...(tActor.system?.attributes?.hp ?? {}) };
  let applied = false;
  if (game.settings.get(MOD, "applyNpcDamageToPcs") && damages.length) {
    // v1.1.4 (#18): la salvación de concentración de los PJ la pide el módulo (una sola fuente).
    if (isPC(targetToken)) v114?.holdConcentration(tActor); // v1.1.15: la pide afterNpcHit
    try { await tActor.applyDamage(damages, { noConcentrationCheck: true, [MOD]: { attack: true } }); } // v1.1.19 (#10): es un ataque
    catch (err) { v114?.releaseConcentration(tActor); throw err; }
    applied = true;
  }
  const after = hpOf(targetToken).value, lost = applied ? damageTaken(hp0, tActor.system?.attributes?.hp) : 0; // v1.1.18: con los PG temporales
  // v1.1.15 (P1): «muere si este ataque lo deja a 0 PG» (Boca balbuceante, Momia): sin salvaciones de muerte.
  const slain = applied && isPC(targetToken) && Number(before) > 0 && Number(after) <= 0 && CR.killsAtZero(CR.originalText(activity.item));
  if (slain) await markPcDead(tActor, `${token.name}: ${pick.name}`).catch((err) => addEvent({ type: "error", where: "kills-at-zero", msg: err.message }));
  else if (applied && isPC(targetToken)) await onPcDamaged(tActor, before, after, raw, crit).catch((err) => addEvent({ type: "error", where: "onPcDamaged", msg: err.message }));
  const ham = applied ? v1119?.heavyArmorLast(tActor) : null; // v1.1.19 (#10)
  await addEvent({ type: "ai-damage", npc: token.name, target: targetToken.name, raw, types: damages.map((d) => d.type), formulas: (dmg ?? []).map((r) => `${r.formula} = ${r.total}`), applied, hpBefore: before, hpAfter: after, crit, autoCrit,
    ...(dmods?.mods?.length ? { mods: dmods.mods } : {}), ...(ham ? { heavyArmor: { reduced: ham.reduced, why: ham.why } } : {}) });
  if (ham?.reduced) await say(scene, `<p><i>${esc(targetToken.name)}: Maestro en armaduras pesadas reduce el daño en ${ham.reduced}.</i></p>`);
  if (applied) await v114?.afterNpcHit({ scene, attacker: token, target: targetToken, activity, before, after, raw, lost, melee: pick.mode === "melee", via: "planB" }).catch((err) => addEvent({ type: "error", where: "v114-after-hit", msg: err.message }));
  // v1.1.7 (backlog 1.1.7 #24): sin Midi nadie ofrece la reacción al recibir daño (Hellish Rebuke): la ofrece el módulo.
  if (applied && isPC(targetToken) && (Number(after) || 0) > 0 && before !== null && after !== null && lost > 0) {
    await v1111?.afterDamaged({ scene, attacker: token, target: targetToken, before, after, lost, execId: execIdB, via: "planB" }).catch((err) => addEvent({ type: "error", where: "v1111-planB-damaged", msg: err.message }));
    await planBDamageReaction({ scene, attacker: token, target: targetToken }).catch((err) => addEvent({ type: "error", where: "planB-reaction", msg: err.message }));
  }
  if (isInvisible(token)) await endInvisibility(token, "causa daño");
  await say(scene, `<p>${token.name} ataca a <b>${targetToken.name}</b> con ${pick.name}${dis} (${roll.total} vs CA ${ac}): <b>${autoCrit ? "¡crítico automático!" : crit ? "¡crítico!" : "impacta"}</b>, ${raw} de daño${applied ? ` (${targetToken.name}: ${after}/${hpOf(targetToken).max} PG)` : " (sin aplicar)"}.</p>`);
  // v0.7.0: efectos secundarios (efectos de la actividad, salvaciones del mismo ataque y drenajes del texto).
  if (combatApi) await runRiders({ scene, token, targetToken, activity, damageTaken: applied && before !== null && after !== null ? Math.max(0, before - after) : 0, midi: null });
  await v113?.onAiHit({ scene, token, targetToken, activity }).catch((err) => addEvent({ type: "error", where: "v113-attach", msg: err.message })); // v1.1.3 (#7a)
  await creature?.onNpcHit({ scene, token, targetToken, activity }).catch((err) => addEvent({ type: "error", where: "creature-hit", msg: err.message })); // v1.1.15 (T4)
  return crit ? "critico" : "impacta";
}

/**
 * v1.1.0 (punto 21, log del 30/11): efectos secundarios de un ataque de la IA con plazo y guarda. La salvación del
 * mordisco del Death Dog se quedó colgada con la pestaña oculta y, 8 horas después, aplicó Envenenado a Xandor fuera de
 * la mazmorra. Ahora: plazo propio (salvación del jugador + 15 s); al vencer se sigue con el turno, y un resultado que
 * llegue cuando el combate ya no existe o el objetivo ya no está en la escena no aplica nada (ai-late-rider).
 */
async function runRiders(args) {
  if (!combatApi) return [];
  const { scene, token, targetToken } = args;
  const combat = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === token.id)) ?? null;
  const t0 = Date.now();
  const guard = {
    expired: false,
    ok() { return !this.expired && (!combat || !combatClosing(combat)) && !!game.scenes.get(scene.id)?.tokens.get(targetToken.id); },
    late: (what) => addEvent({ type: "ai-late-rider", npc: token.name, target: targetToken.name, what, afterMs: Date.now() - t0, note: "resultado tardío: no se aplica" })
  };
  const saveSec = Number(game.settings.get(MOD, "pcSaveTimeoutSec")) || 30;
  const ms = (saveSec + 15) * 1000;
  let timer;
  const p = combatApi.npcRiders({ ...args, guard }).catch((err) => { addEvent({ type: "error", where: "runRiders", msg: err.message }); return []; });
  const r = await Promise.race([p, new Promise((res) => { timer = setTimeout(() => res("plazo"), ms); })]);
  clearTimeout(timer);
  if (r === "plazo") {
    guard.expired = true;
    await addEvent({ type: "ai-rider-timeout", npc: token.name, target: targetToken.name, ms: Date.now() - t0, tabHidden: globalThis.document?.visibilityState === "hidden" });
    return [];
  }
  return r;
}

/* ======================= v1.1.0 – Bloque A: huida, curación, áreas, roles ======================= */

const S1 = (k, d = null) => { try { return game.settings.get(MOD, k); } catch (err) { return d; } };
const ftOf = (px, g) => (px / g.size) * g.distance;
const ptFt = (p, g) => ({ x: ftOf(p.x, g), y: ftOf(p.y, g) });

/** Aliados del hostil en el combate (no PJ, misma disposición, vivos), sin él mismo. */
function combatAllies(scene, combat, token) {
  return combat.combatants.map((c) => scene.tokens.get(c.tokenId)).filter((t) => t && t.id !== token.id && !isPC(t) && isAlive(t) && t.disposition === token.disposition && !t.hidden);
}

/**
 * Antes del plan de ataques: huir (punto 4), curar (punto 3) o lanzar un área (punto 2). Devuelve el resultado del turno
 * o null para seguir con el plan normal.
 */
async function aiPreActions({ scene, combat, key, cbt, token, actor, grid, speedFt, blockers, walls, start, pcs, step, tell, turnNo = 1 }) {
  const hp = hpOf(token);
  const hpPct = hp.max ? (Number(hp.value) || 0) / Number(hp.max) : 1;
  const int = Math.max(token.getFlag(MOD, "boss") ? 10 : 0, Number(actor.system?.abilities?.int?.value) || 10);
  // v1.1.2 (punto 16): drenar y curarse (Consumir vida): solo con una criatura a 0 PG a su alcance y si necesita curarse.
  // Es una acción adicional en las reglas 2024: no sustituye al ataque de su acción (el turno sigue).
  for (const d of aiActions.drainOptions(actor)) {
    const downs = pcs.filter((p) => !p.hidden && !p.actor?.statuses?.has?.("dead") && (Number(hpOf(p).value) || 0) <= 0)
      .map((p) => ({ id: p.id, hp: hpOf(p).value, dead: false, distFt: tokenDistFt(scene, token, p), seen: canSee(scene, token, p).seen }));
    const cu = V112.traitCanUse("drain-heal", { targets: downs, reachFt: d.params.reachFt ?? 5, moveFt: 0, selfPct: hpPct, healSelfPct: (Number(S1("npcHealSelfPct", 50)) || 50) / 100 });
    if (!cu.ok) {
      if (cu.legal) await addEvent({ type: "ai-trait-skip", npc: token.name, trait: d.name, family: "drain-heal", why: cu.why });
      continue;
    }
    const tgt = pcs.find((p) => p.id === cu.target);
    if (!tgt || !stillMyTurn(combat, key)) continue;
    if (cbt.hidden) await revealCombatant(combat, cbt, "drena");
    const r = await aiActions.drainHeal(scene, token, tgt, d, cu);
    if (d.activation !== "bonus") return r === "drena" ? "cura" : "usa";
    break;
  }
  const standing = pcs.filter((p) => !p.hidden && isAlive(p) && !isEscondido(p));
  if (!standing.length) return null;
  // Punto 4: huida.
  if (S1("npcFlee", true)) {
    const d = fleeDecision({ hpPct, threshold: (Number(S1("npcFleeHpPct", 25)) || 25) / 100, int, type: actor.system?.details?.type?.value,
      boss: !!token.getFlag(MOD, "boss"), canMove: speedFt > 0 && !actor.statuses?.has?.("grappled") && !actor.statuses?.has?.("restrained"),
      fearless: !!actor.system?.traits?.ci?.value?.has?.("frightened") });
    if (d.flee && stillMyTurn(combat, key)) {
      const r = await fleeTurn({ scene, combat, cbt, token, grid, speedFt, blockers, walls, start, standing, why: d.why, tell });
      if (r) return r;
    }
  }
  const opts = aiActions.castOptions(actor).filter((o) => !o.unavailable);
  // Punto 3: curación (propia o de un aliado al alcance desde donde está).
  const heals = opts.filter((o) => o.kind === "heal" && !CR.isWarCry(CR.originalText(o.item))); // v1.1.15: el Grito de guerra no cura (useWarCry)
  if (heals.length && S1("npcHeal", true)) {
    const allies = combatAllies(scene, combat, token);
    const inRange = (h, t) => t.id === token.id || (tokenDistFt(scene, token, t) <= (h.rangeFt || 5) + 0.01
      && !wallsBlock(scene, "sight", tokenCenter(token, scene), tokenCenter(t, scene), token.level ?? null).blocked);
    const d = healDecision({
      self: { id: token.id, hpPct }, heals: heals.length,
      allies: allies.map((a) => ({ id: a.id, hpPct: hpOf(a).max ? (Number(hpOf(a).value) || 0) / Number(hpOf(a).max) : 1, reachable: heals.some((h) => !h.self && inRange(h, a)) })),
      selfPct: (Number(S1("npcHealSelfPct", 50)) || 50) / 100, allyPct: (Number(S1("npcHealAllyPct", 35)) || 35) / 100
    });
    if (d.target) {
      const tgt = d.target === token.id ? token : allies.find((a) => a.id === d.target);
      const h = tgt ? heals.filter((x) => (tgt.id === token.id ? true : !x.self && inRange(x, tgt))).sort((a, b) => b.avg - a.avg)[0] : null;
      if (tgt && h && stillMyTurn(combat, key)) {
        if (cbt.hidden) await revealCombatant(combat, cbt, "cura");
        const r = await aiActions.cast(scene, token, [tgt], h, { reason: d.why, guardOk: () => stillMyTurn(combat, key) });
        if (r === "cura") return "cura";
      }
    }
  }
  // Punto 2: áreas desde donde está.
  return useAreas({ scene, combat, key, cbt, token, actor, grid, pcs, walls, step, turnNo, phase: "antes de moverse" });
}

/* ======================= v1.1.13: habilidades que no son un ataque ======================= */

/** Última vez que una criatura usó cada habilidad: `${token}|${objeto}` → número de su turno. Vive en el ejecutor. */
const noteAbilityUse = (token, o, turnNo) => (state.abilityUse ??= new Map()).set(`${token.id}|${o.itemId}`, turnNo);
const abilitySince = (token, o, turnNo) => { const n = state.abilityUse?.get(`${token.id}|${o.itemId}`); return n === undefined ? Infinity : turnNo - n; };

/** ¿Sirve la habilidad contra este PJ? Cumple los requisitos («agarrado por…») y no tiene ya todos sus estados. */
function abilityUseful(o, tok) {
  const st = tok.actor?.statuses ?? new Set();
  if (!V1112.meetsRequirements(o.requires ?? [], st)) return false;
  if (o.activity?.damage?.parts?.length) return true;
  if (o.statuses?.length) return !(st.has("petrified") || o.statuses.every((x) => st.has(x)));
  return !listOf(tok.actor?.effects).some((e) => e.origin && e.origin === o.item?.uuid);
}

/** v1.1.15: quita del plan el ataque que ya se ha cambiado por otra cosa. true si no queda nada que hacer. */
function applySwapped(token, resolved) {
  const entry = state.aiSwapped?.get(token.id);
  if (!entry || entry.applied) return false;
  state.aiSwapped.set(token.id, { ...entry, applied: true });
  // Solo se puede cambiar un ataque: si el plan ya llevaba otro cambio (Oni: Dormir y Encantar), sobra ese, no otro ataque.
  const multi = parseMultiattack(token.actor);
  const trim = (plan) => { const i = plan.findIndex((a) => (a.kind !== "attack" || a.spellLevel > 0) && replacementFor(multi, a)); return i >= 0 ? plan.filter((_, k) => k !== i) : withoutReplaced(plan, entry); };
  resolved.plan = trim(resolved.plan);
  if (resolved.altRanged) resolved.altRanged = trim(resolved.altRanged);
  return !resolved.plan.length;
}

/**
 * v1.1.15: conjuro con tirada de ataque que sustituye un ataque del multiataque (Dragón de latón anciano: Rayo abrasador): se
 * lanza antes de moverse, si ve a un PJ a su alcance y no tiene a nadie pegado (a 5 ft tendría desventaja).
 */
async function usePreSwap({ scene, combat, key, cbt, token, actor, grid, pcs, walls, turnNo, attacks }) {
  if (state.aiSwapped?.has(token.id) || state.aiPreUsed?.has(token.id)) return;
  const multi = parseMultiattack(actor);
  if (!multi?.replaces?.length) return;
  const one = attacks.find((a) => a.kind === "attack" && !a.spellLevel)?.value ?? 0;
  const up = pcs.filter((p) => !p.hidden && isAlive(p) && !isEscondido(p));
  if (up.some((p) => tokenDistFt(scene, token, p) <= grid.distance + 0.01)) return;
  for (const o of attacks.filter((a) => a.kind === "attack" && a.spellLevel > 0)) {
    const entry = replacementFor(multi, o);
    if (!entry || !V1113.worthUsing({ limited: o.limited, value: o.value, planValue: one, statuses: o.imposes, sinceTurns: abilitySince(token, o, turnNo) }).use) continue;
    const tgt = targetForAttack(scene, grid, token, o, null, up, walls);
    if (!tgt || !canSee(scene, token, tgt.token).seen || !stillMyTurn(combat, key)) continue;
    const [r] = await runAttacks(scene, combat, key, cbt, token, grid, [o], tgt.token, up, walls);
    if (!r || ["sin-objetivo", "abortado"].includes(r)) continue;
    noteAbilityUse(token, o, turnNo);
    (state.aiSwapped ??= new Map()).set(token.id, entry);
    await addEvent({ type: "ai-multiattack-swap", npc: token.name, item: o.label, target: tgt.token.name, why: "sustituye un ataque del multiataque" });
    return;
  }
}

/**
 * Área de la criatura desde su casilla actual. Devuelve "area" si gasta la acción (fin del turno) o null para seguir (no la
 * usa, o era una acción adicional o un paso del multiataque). Nunca calla: si tenía un área disponible y no la usa, queda el
 * motivo en `ai-area-skip` (en el log del 16/12 no había ni rastro de por qué no miraban los basiliscos).
 */
async function useAreas({ scene, combat, key, cbt, token, actor, grid, pcs, walls, step, turnNo, bonusOnly = false, phase = null }) {
  if (!aiActions || !S1("npcAreaSpells", true) || state.aiPreUsed?.has(token.id) || state.aiSwapped?.has(token.id)) return null;
  const standing = pcs.filter((p) => !p.hidden && isAlive(p) && !isEscondido(p));
  if (!standing.length) return null;
  const areas = aiActions.castOptions(actor).filter((o) => !o.unavailable && o.area && (o.kind === "save" || o.kind === "damage") && (!bonusOnly || o.activation === "bonus"));
  if (!areas.length) return null;
  const int = Math.max(token.getFlag(MOD, "boss") ? 10 : 0, Number(actor.system?.abilities?.int?.value) || 10);
  const tier = tacticTier(int);
  const caster = ptFt(tokenCenter(token, scene), grid);
  const pt = (t) => ({ id: t.id, ...ptFt(tokenCenter(t, scene), grid) });
  const visible = standing.filter((p) => { const v = canSee(scene, token, p); return v.seen || locates(v); });
  const allies = [...combatAllies(scene, combat, token), token].map(pt);
  const attacks = attackOptions(actor);
  const multi = parseMultiattack(actor);
  const planValue = (multi ? resolvePlan(actor, attacks, { accion: "MULTI" }).plan : attacks.filter((a) => a.kind === "attack").slice(0, 1))
    .reduce((s, a) => s + (a.value ?? optionValue({ avg: a.avg ?? 0, kind: "attack" })), 0);
  const oneAttack = attacks.find((a) => a.kind === "attack" && !a.spellLevel)?.value ?? 0; // v1.1.15
  const toPx = (q) => ({ x: (q.x / grid.distance) * grid.size, y: (q.y / grid.distance) * grid.size });
  const canHit = (from, t) => !wallsBlock(scene, "move", toPx(from), toPx(t), token.level ?? null, walls).blocked;
  const skipped = [];
  const skip = (o, why) => skipped.push(`${o.label}: ${why}`);
  for (const o of [...areas].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))) {
    const asked = !!step?.accion && [o.itemId, o.sourceItemId].includes(step.accion); // el LLM lo pidió para este turno
    const rule = V1113.areaRule({ tier, isSpell: o.isSpell && o.usesSlot, usesSlot: o.usesSlot, hasOther: attacks.length > 0, asked, hasDamage: !!o.activity?.damage?.parts?.length });
    if (rule.skip) { skip(o, rule.skip); continue; }
    const enemies = visible.filter((p) => abilityUseful(o, p)).map(pt);
    if (!enemies.length) { skip(o, visible.length ? "ningún PJ al que le sirva (requisito, o ya tiene el estado)" : "no ve a ningún PJ"); continue; }
    const placement = bestAreaPlacement({ enemies, allies: o.self ? allies.filter((a) => a.id !== token.id) : allies, caster, rangeFt: o.self ? 0 : o.rangeFt,
      shape: o.area.shape, sizeFt: o.area.sizeFt, widthFt: o.area.widthFt, int, minEnemies: rule.minEnemies, avoidAllies: rule.avoidAllies, canHit });
    if (!placement) { skip(o, `no alcanza a ${rule.minEnemies} PJ con ${o.area.shape} de ${o.area.sizeFt} ft (distancia, muro${rule.avoidAllies ? " o aliado en medio" : ""})`); continue; }
    if (!o.self && wallsBlock(scene, "sight", tokenCenter(token, scene), toPx(placement.center), token.level ?? null).blocked) { skip(o, "muro hasta el punto del área"); continue; }
    const inMulti = !!multi && (multi.uses ?? []).some((id) => id === o.itemId || id === o.sourceItemId);
    // v1.1.15: «puede sustituir un ataque por X»: cuesta un ataque, no el turno. Y una alternativa entera («o usa X dos veces»).
    const swaps = multi && o.activation !== "bonus" ? replacementFor(multi, o) : null;
    const times = multi?.options.slice(1).flatMap((x) => x.steps).find((x) => x.kind === "use" && x.ids.includes(o.itemId))?.times ?? 1;
    if (!o.usesSlot) {
      const w = V1113.worthUsing({ bonus: o.activation === "bonus" || inMulti, limited: o.limited, asked, value: (o.value ?? 0) * placement.enemies.length * times, planValue: swaps ? oneAttack : planValue, statuses: o.imposes, sinceTurns: abilitySince(token, o, turnNo) });
      if (!w.use) { skip(o, w.why); continue; }
    }
    // v1.1.15: «que no esté ya afectada por este aliento» vale también para los aliados que pille en medio.
    const fresh = /isn't currently affected by this/i.test(CR.originalText(o.item));
    const tokens = [...placement.enemies, ...placement.allies].map((id) => scene.tokens.get(id)).filter((t) => t && (!fresh || abilityUseful(o, t)));
    if (!tokens.length || !stillMyTurn(combat, key)) continue;
    if (cbt.hidden) await revealCombatant(combat, cbt, "lanza un área");
    const r = await aiActions.cast(scene, token, tokens, o, { reason: `área: ${placement.enemies.length} enemigo(s)${placement.allies.length ? `, ${placement.allies.length} aliado(s)` : ""}`,
      areaInfo: { shape: o.area.shape, sizeFt: o.area.sizeFt, enemies: placement.enemies.length, allies: placement.allies.length }, guardOk: () => !combatClosing(combat) });
    if (r !== "lanza") { skip(o, r); continue; }
    noteAbilityUse(token, o, turnNo);
    for (let k = 1; k < times && stillMyTurn(combat, key); k++) { // v1.1.15: «usa X dos veces» (Planetar)
      const left = tokens.filter((x) => isAlive(x));
      if (left.length) await aiActions.cast(scene, token, left, o, { reason: `área (${k + 1} de ${times})`, guardOk: () => !combatClosing(combat) });
    }
    if (swaps) {
      (state.aiSwapped ??= new Map()).set(token.id, swaps);
      await addEvent({ type: "ai-area-continue", npc: token.name, item: o.label, why: "sustituye un ataque del multiataque" });
      return null;
    }
    // v1.1.4 (#9, #15): un área que es un paso del multiataque (Doppelgänger: Semblante inquietante) o una acción adicional
    // (Basilisco: Mirada petrificante) no cierra el turno: siguen los ataques.
    if (o.activation === "bonus" || inMulti) {
      (state.aiPreUsed ??= new Map()).set(token.id, o.itemId);
      await addEvent({ type: "ai-area-continue", npc: token.name, item: o.label, why: o.activation === "bonus" ? "acción adicional" : "paso del multiataque" });
      return null;
    }
    return "area";
  }
  if (skipped.length) await addEvent({ type: "ai-area-skip", npc: token.name, phase, why: skipped });
  return null;
}

/** v1.1.15 (T2): Grito de guerra (Gigante de escarcha): PG temporales y ventaja al atacar hasta su siguiente turno. Acción adicional, si ve a un PJ. */
async function useWarCry({ scene, combat, key, cbt, token, actor, pcs }) {
  if (!aiActions || state.aiPreUsed?.has(token.id)) return;
  const o = aiActions.castOptions(actor).find((x) => !x.unavailable && x.kind === "heal" && x.activation === "bonus" && CR.isWarCry(CR.originalText(x.item)));
  if (!o || !pcs.some((p) => isAlive(p) && !p.hidden && canSee(scene, token, p).seen) || !stillMyTurn(combat, key)) return;
  if (cbt.hidden) await revealCombatant(combat, cbt, "lanza un grito de guerra");
  await aiActions.payCost(actor, o, 0);
  const rolls = await o.activity.rollDamage({}, { configure: false }, { create: true });
  const temp = (rolls ?? []).reduce((s, r) => s + (Number(r.total) || 0), 0);
  if (temp > (Number(actor.system?.attributes?.hp?.temp) || 0)) await actor.applyDamage([{ value: temp, type: "temphp", properties: new Set() }]);
  await v111?.addMark(token, token, { mode: "advantage", on: "attack", by: "any", until: { event: "turnStart", of: "source" } }, o.item.name, o.item.img);
  (state.aiPreUsed ??= new Map()).set(token.id, o.itemId);
  await addEvent({ type: "ai-use", npc: token.name, item: o.item.name, trait: o.item.name, family: "war-cry", temp });
  await say(scene, `<p>${esc(token.name)} lanza su <b>${esc(o.item.name)}</b>: ${temp} PG temporales y ventaja al atacar.</p>`);
}

/**
 * Acción adicional de un objetivo (Engullir, Pisotear, Lentitud del Gólem): una por turno y sin gastar la acción. Antes de
 * atacar (`after: false`), las que no exigen un estado previo; después, también las que sí.
 */
async function useBonusAbility({ scene, combat, key, cbt, token, actor, grid, pcs, walls, turnNo, after }) {
  if (!aiActions || state.aiPreUsed?.has(token.id)) return;
  const opts = aiActions.castOptions(actor).filter((o) => !o.unavailable && !o.area && o.activation === "bonus" && (o.kind === "save" || o.kind === "damage")
    && (after || !o.requires?.length) && (o.statuses?.length || o.activity?.damage?.parts?.length || listOf(o.activity?.effects).length));
  for (const o of opts.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))) {
    const useful = pcs.filter((p) => isAlive(p) && !p.hidden && abilityUseful(o, p));
    const tgt = useful.length ? targetForAttack(scene, grid, token, o, null, useful, walls) : null;
    if (!tgt || !stillMyTurn(combat, key)) continue;
    if (cbt.hidden) await revealCombatant(combat, cbt, "usa una habilidad");
    const r = await aiActions.cast(scene, token, [tgt.token], o, { reason: "acción adicional", guardOk: () => !combatClosing(combat) });
    if (r !== "lanza") continue;
    noteAbilityUse(token, o, turnNo);
    (state.aiPreUsed ??= new Map()).set(token.id, o.itemId);
    return;
  }
}

/**
 * Tirada de recarga («Recarga 5–6») al empezar el turno de una criatura. dnd5e trae la suya DESACTIVADA de fábrica (ajuste
 * autoRecharge = "no"): sin esto cada aliento se usaba como mucho una vez por combate. Si el GM la activa, tira dnd5e.
 * Una vez por turno aunque el turno se arranque dos veces.
 */
async function rollRecharges(combat, cbt, actor) {
  const k = `${turnKey(combat)}`;
  state.rechargeDone ??= new Set();
  if (!actor || cbt.hasPlayerOwner || state.rechargeDone.has(k)) return;
  state.rechargeDone.add(k);
  let mode = "no";
  try { mode = game.settings.get("dnd5e", "autoRecharge") ?? "no"; } catch (err) { /* sin el ajuste: tira el módulo */ }
  for (const item of listOf(actor.items)) {
    const acts = listOf(item.system?.activities);
    for (const a of [null, ...acts]) {
      // v1.1.20 (#5): sin usos en la ficha, la cuenta la lleva el módulo (ai/actions.mjs).
      const own = a ? null : aiActions?.moduleRecharge?.(actor, item) ?? null;
      const r = own ?? (a ? V1113.rechargeOf(null, a.uses) : V1113.rechargeOf(item.system?.uses, null));
      if (!r || !(r.spent > 0)) continue;
      if (mode !== "no" && !own) { await addEvent({ type: "ai-recharge", npc: cbt.name, trait: item.name, by: "dnd5e", mode }); continue; }
      const roll = await new Roll("1d6").evaluate();
      const ok = roll.total >= r.min;
      if (ok && own) aiActions.moduleRecharged(actor, item);
      else if (ok) { await item.update({ [a ? `system.activities.${a.id}.uses.spent` : "system.uses.spent"]: 0 }); aiActions?.moduleRecharged?.(actor, item); }
      await addEvent({ type: "ai-recharge", npc: cbt.name, trait: item.name, by: "módulo", roll: roll.total, min: r.min, ok, ...(own ? { note: "la ficha no trae usos: la cuenta la lleva el módulo" } : {}) });
      const scene = sceneOfCombat(combat);
      // v1.1.20 (#5): la tirada, siempre a la vista. Sin ella, un aliento repetido parecía sin límite. De un hostil oculto no se dice nada.
      const need = `recarga con ${r.min === 6 ? "6" : `${r.min}–6`}`;
      if (scene && !cbt.hidden) await say(scene, `<p><i>${esc(cbt.name)}: <b>${esc(item.name)}</b>, ${need}: saca ${roll.total} y ${ok ? "<b>lo recupera</b>" : "no lo recupera"}.</i></p>`).catch(() => {});
    }
  }
}

/**
 * v1.1.14 (#1): Regeneración al empezar el turno (Oni, Trol…). No gasta acción y solo una vez por turno aunque el turno se
 * arranque dos veces. Con 0 PG no cura.
 */
async function regenerateAtTurnStart(combat, cbt, actor) {
  if (!actor || cbt.hasPlayerOwner) return;
  const k = turnKey(combat);
  state.regenDone ??= new Set();
  if (state.regenDone.has(k)) return;
  state.regenDone.add(k);
  for (const item of listOf(actor.items)) {
    const r = V1114.regenerationOf(item);
    if (!r) continue;
    const hp = actor.system?.attributes?.hp ?? {};
    const pre = V1114.regenerationAmount({ hp: hp.value, max: hp.max, total: Infinity });
    if (pre.why) { await addEvent({ type: "ai-regen", npc: cbt.name, trait: item.name, skip: pre.why, hp: hp.value }); return; }
    const before = Number(hp.value) || 0;
    const roll = await new Roll(r.formula, actor.getRollData?.() ?? {}).evaluate();
    const { heal } = V1114.regenerationAmount({ hp: before, max: hp.max, total: roll.total });
    if (heal > 0) await actor.applyDamage([{ value: heal, type: "healing", properties: new Set() }]);
    const after = actor.system?.attributes?.hp?.value ?? null;
    await addEvent({ type: "ai-regen", npc: cbt.name, trait: item.name, formula: r.formula, total: roll.total, heal, hp: `${before} → ${after}` });
    const scene = sceneOfCombat(combat);
    // Oculto a los jugadores mientras no lo hayan visto.
    if (heal > 0 && scene && !cbt.hidden) await say(scene, `<p><i>${esc(cbt.name)} se regenera (<b>${esc(item.name)}</b>): recupera ${heal} PG.</i></p>`).catch(() => {});
    return;
  }
}

/**
 * v1.1.1 (punto 27): acción de utilidad del hostil, por la característica (nombre de la actividad, estado que aplica).
 * Regla aceptada por el usuario (01/12): Int ≥ 6 y (sin objetivo a su alcance o PG ≤ 50 %). Invisibilidad: gasta la acción
 * (termina el turno). Retirarse como acción adicional: no provoca AO este turno y sigue el turno.
 */
async function aiUtility({ scene, combat, cbt, token, actor, pcs, primary, tell }) {
  const int = Number(actor.system?.abilities?.int?.value) || 10;
  const hp = hpOf(token);
  const hpPct = hp.max ? Math.round(((Number(hp.value) || 0) / Number(hp.max)) * 100) : 100;
  const standing = pcs.filter((p) => isAlive(p) && !p.hidden);
  const reach = primary.mode === "melee" ? (Number(primary.reachFt) || 5) : (Number(primary.rangeFt) || 5);
  const targetInReach = standing.some((p) => tokenDistFt(scene, token, p) <= reach + 0.01);
  const adjacent = standing.some((p) => tokenDistFt(scene, token, p) <= 5.01);
  for (const item of listOf(actor.items)) {
    for (const a of listOf(item.system?.activities)) {
      if (!["action", "bonus"].includes(a.activation?.type)) continue;
      const st = listOf(a.effects).flatMap((ref) => [...((ref?.effect ?? item.effects?.get?.(ref?._id ?? ref?.id))?.statuses ?? [])]);
      const kind = V111.utilityKind({ name: `${item.name} ${a.name ?? ""}`, identifier: item.system?.identifier ?? "", description: item.system?.description?.value ?? "", statuses: st });
      if (!kind) continue;
      const cost = aiActions?.costOf(actor, item, a);
      if (cost?.unavailable) continue;
      if (kind === "disengage" && a.activation?.type === "bonus" && adjacent && primary.mode === "ranged") {
        await token.setFlag(MOD, "disengagedTurn", turnKey(combat)).catch(() => {});
        await addEvent({ type: "ai-utility", npc: token.name, kind, item: item.name, note: "acción adicional: no provoca AO este turno" });
        await tell(`<p><i>${esc(token.name)} se retira (${esc(item.name)}).</i></p>`);
        continue;
      }
      if (!V111.shouldUseUtility({ int, hpPct, targetInReach, kind, alreadyInvisible: isInvisible(token) }) || a.activation?.type !== "action") continue;
      if (kind !== "invisibility") continue;
      if (cost) await aiActions.payCost(actor, { cost, item, activity: a }, 0).catch(() => {});
      const made = combatApi?.activityEffects ? await combatApi.activityEffects(a, actor, { why: `${token.name}: ${item.name}` }).catch(() => []) : [];
      if (!actor.statuses?.has?.("invisible")) await actor.toggleStatusEffect("invisible", { active: true }).catch(() => {});
      await addEvent({ type: "ai-utility", npc: token.name, kind, item: item.name, hpPct, targetInReach, effects: made });
      await tell(`<p><i>${esc(token.name)} usa ${esc(item.name)} y se vuelve invisible.</i></p>`);
      return "invisible";
    }
  }
  return null;
}

/** Punto 4: turno de huida. Se aleja de los PJ (o hacia un aliado); si al final nadie lo ve, sale del combate. */
async function fleeTurn({ scene, combat, cbt, token, grid, speedFt, blockers, walls, start, standing, why, tell }) {
  const t0 = Date.now();
  const key0 = turnKey(combat); // v1.1.10 (#3): el turno en el que empezó la huida
  const pcCells = standing.map((p) => footprint(p, grid));
  const minPc = (cell) => Math.min(...pcCells.map((fc) => distToCells(cell, fc, grid)));
  const cur = minPc(start);
  const R = Math.max(1, Math.floor(speedFt / grid.distance));
  const seen = new Set();
  const cells = [];
  const add = (c, r) => { const k = ckey(c, r); if (seen.has(k) || c < grid.minC || c > grid.maxC || r < grid.minR || r > grid.maxR || blockers.blockEnd.has(k)) return; seen.add(k); cells.push({ c, r }); };
  for (const rad of [R, Math.ceil(R / 2)]) for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI; add(start.c + Math.round(Math.cos(a) * rad), start.r + Math.round(Math.sin(a) * rad)); }
  const allies = combatAllies(scene, combat, token);
  for (const al of allies) { const ac = cellOf(al, grid); for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add(ac.c + dc, ac.r + dr); }
  // v1.1.10 (#3, log del 11/12: el Druida B congeló el ejecutor 35 y 57 s, el Caballero A 14 s dos veces): los candidatos
  // más alejados de los PJ primero, búsqueda de camino acotada a su velocidad, cesión del hilo cada pocos candidatos y un
  // presupuesto de tiempo; agotado, se queda con lo mejor visto.
  const ordered = V1110.fleeOrder(cells.map((cell) => ({ ...cell, minPcFt: minPc(cell) })));
  const opts = [];
  let evaluated = 0, budgetHit = false;
  for (const cell of ordered) {
    if (V1110.fleeBudgetSpent({ elapsedMs: Date.now() - t0, found: opts.length })) { budgetHit = true; break; }
    if (evaluated && evaluated % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    if (!stillMyTurn(combat, key0)) break;
    evaluated += 1;
    const path = findPath(scene, grid, start, new Set([ckey(cell.c, cell.r)]), blockers, walls, 4000, { maxCostFt: speedFt });
    if (!path || path.costFt > speedFt + 1e-6) continue;
    const seenByPc = standing.some((p) => !wallsBlock(scene, "sight", tokenCenter(p, scene), cellCenter(cell, grid), p.level ?? null).blocked);
    const nearAllyFt = allies.length ? Math.min(...allies.map((al) => cellDistFt(cell, cellOf(al, grid), grid))) : null;
    opts.push({ c: cell.c, r: cell.r, costFt: path.costFt, minPcFt: cell.minPcFt, seenByPc, nearAllyFt, path });
  }
  const searchMs = Date.now() - t0;
  if (!stillMyTurn(combat, key0)) {
    await addEvent({ type: "ai-flee-aborted", npc: token.name, why: "el turno terminó durante la búsqueda", ms: searchMs, evaluated });
    return "abortado";
  }
  const best = pickFleeCell(opts, cur);
  if (!best) { await addEvent({ type: "ai-flee-blocked", npc: token.name, why, note: "no hay sitio mejor: sigue luchando" }); return null; }
  const hpBeforeMove = Number(hpOf(token).value) || 0;
  // v1.1.10 (#3): antes de mover, el turno sigue siendo suyo (11/12 11:28:45: el druida huyó en el turno de Darian).
  if (!stillMyTurn(combat, key0)) { await addEvent({ type: "ai-flee-aborted", npc: token.name, why: "el turno terminó antes de moverse", ms: searchMs, evaluated }); return "abortado"; }
  oaHitsOn.delete(token.id);
  const moved = await moveWithOa(scene, token, best.path.cells, grid, { combat, occ: blockers, noOa: !!aiActions?.hasBonusDisengage(token.actor) }); // Huida ágil y similares: se retira sin provocar
  // v1.1.8 (backlog 1.1.8 #11, decisión del usuario 09/12 20:27): la huida se decide al terminar el turno, con los ataques
  // de oportunidad ya resueltos con su daño (08/12 08:53:37: el combate se cerraba como huida antes de tirar el daño de un
  // ataque de oportunidad que acertó). Solo sale del combate si ningún PJ la ve; si alguien la ve, sigue en combate.
  if (oaHitsOn.get(token.id)) await waitHpChange(token, hpBeforeMove, 15000);
  oaHitsOn.delete(token.id);
  const live = game.scenes.get(scene.id)?.tokens.get(token.id) ?? token;
  const stillStanding = standing.filter((p) => isAlive(p));
  const seenBy = stillStanding.filter((p) => canSee(scene, p, live).seen).map((p) => p.name);
  const seenNow = seenBy.length > 0;
  await addEvent({ type: "ai-flee", npc: token.name, why, from: cellXY(start), to: cellXY(best), ft: best.costFt, minPcFt: best.minPcFt, seenByPcWalls: best.seenByPc, seenNow, ok: moved.ok,
    ms: searchMs, evaluated, candidates: ordered.length, ...(budgetHit ? { budget: "agotado" } : {}) });
  const dec = V118.fleeEndOfTurn({ seenBy, alive: isAlive(live) });
  if (dec.action === "dead") return "derribado";
  await tell(`<p><i>${esc(token.name)} huye${seenNow ? ", pero aún se le ve" : ""}.</i></p>`);
  if (dec.action === "out") { await live.unsetFlag(MOD, "fleeing").catch(() => {}); await fledOut(combat, cbt, live, why); }
  else {
    await live.setFlag(MOD, "fleeing", { since: Date.now(), round: combat.round ?? null }).catch(() => {});
    await addEvent({ type: "ai-flee-seen", npc: token.name, seenBy, why: dec.why, note: "sigue en combate: se le puede atacar y matar" });
  }
  return "huye";
}

// v1.1.8 (#11): impactos de ataques de oportunidad contra una criatura que huye (tokenId → n), para esperar su daño.
const oaHitsOn = new Map();
/** Espera a que cambien los PG de un token (el daño de un ataque de oportunidad lo tira el jugador) o al plazo. */
async function waitHpChange(token, before, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = Number(hpOf(game.scenes.get(token.parent?.id)?.tokens.get(token.id) ?? token).value) || 0;
    if (now !== before) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  await addEvent({ type: "ai-flee-wait", npc: token.name, note: "ataque de oportunidad acertado sin daño en el plazo" });
  return false;
}

/**
 * Punto 4 (decisión del usuario, 29/11): el hostil que huye sale del combate, sin XP ni loot. Vuelve si ataca o si es
 * atacado (ver el hook de updateActor: al perder PG se le quita el flag y la visión lo vuelve a meter).
 */
async function fledOut(combat, cbt, token, why) {
  try {
    await token.setFlag(MOD, "fled", { at: Date.now(), combat: combat.id, why });
    const wasCurrent = combat.combatant?.id === cbt.id;
    await cbt.delete();
    state.lastSeen.delete(token.id);
    await addEvent({ type: "ai-flee-out", npc: token.name, combat: combat.id, why, note: "sale del combate: sin XP ni loot salvo que vuelva" });
    await say(sceneOfCombat(combat), `<p><i>${esc(token.name)} huye y se pierde de vista.</i></p>`).catch(() => {});
    const c = game.combats.get(combat.id);
    if (!c) return;
    if (await checkCombatEnd(c, "huida")) return;
    if (wasCurrent) setTimeout(() => { const cc = game.combats.get(combat.id); if (cc) driveTurn(cc, "huida"); }, 50);
  } catch (err) {
    await addEvent({ type: "error", where: "fledOut", npc: token.name, msg: err.message });
  }
}

/** Punto 5: casillas de ataque a distancia que no están pegadas a un PJ en pie (si queda alguna). */
function keepAwayGoals(goals, pcs, grid) {
  const fps = pcs.filter((p) => !p.hidden && isAlive(p) && !INCAP.some((st) => p.actor?.statuses?.has?.(st))).map((p) => footprint(p, grid));
  const out = new Set([...goals].filter((k) => { const [c, r] = k.split(",").map(Number); return fps.every((fc) => distToCells({ c, r }, fc, grid) > grid.distance + 1e-6); }));
  return out.size ? out : goals;
}

/** Punto 5: camino a la casilla de flanqueo (opuesta a un aliado ya pegado al objetivo), si llega este turno. */
function flankPath(scene, grid, combat, token, targetTok, start, occ, walls, speedFt) {
  if ((Number(targetTok.width) || 1) > 1) return null;
  const tcell = cellOf(targetTok, grid);
  for (const al of combatAllies(scene, combat, token)) {
    if ((Number(al.width) || 1) > 1 || INCAP.some((st) => al.actor?.statuses?.has?.(st))) continue;
    const fc = flankCell(tcell, cellOf(al, grid));
    if (!fc) continue;
    const k = ckey(fc.c, fc.r);
    if (occ.blockEnd.has(k)) continue;
    if (wallsBlock(scene, "move", cellCenter(fc, grid), cellCenter(tcell, grid), null, walls).blocked) continue;
    const p = findPath(scene, grid, start, new Set([k]), occ, walls, 12000);
    if (p && p.costFt <= speedFt + 1e-6) return p;
  }
  return null;
}

/** ¿Flanquea el atacante al objetivo? (aliado en pie en la casilla opuesta). */
function isFlanking(scene, attacker, target) {
  const g = gridInfo(scene);
  if (!g.ok || (Number(target.width) || 1) > 1) return false;
  const tc = cellOf(target, g);
  const fc = flankCell(tc, cellOf(attacker, g));
  if (!fc) return false;
  return scene.tokens.some((t) => t.id !== attacker.id && t.id !== target.id && isAlive(t) && !isPC(t) === !isPC(attacker)
    && !INCAP.some((st) => t.actor?.statuses?.has?.(st)) && cellOf(t, g).c === fc.c && cellOf(t, g).r === fc.r);
}

/* ======================= IA de NPC: camino (A*, sin canvas) ======================= */

function gridInfo(scene) {
  const K = C();
  const { size, distance } = gridOf(scene);
  const type = scene.grid?.type ?? CONST.GRID_TYPES?.SQUARE ?? 1;
  // v1.0.1: sin cuadrícula o hexagonal → cuadrícula cuadrada virtual del mismo tamaño (antes la IA se saltaba el turno
  // entero, ataque incluido: registro del 28/11, Knight B contra Nacht en "El sótano del molino").
  const virtual = type !== (CONST.GRID_TYPES?.SQUARE ?? 1);
  if (virtual && !(size > 0 && distance > 0)) return { ok: false, why: "cuadrícula no cuadrada sin tamaño ni distancia" };
  // Límites: unión del rectángulo de la escena (si existe) y de todo lo que hay en ella (muros y tokens), +2 casillas.
  // v0.4.1: antes solo se usaba scene.dimensions; en escenas con relleno (padding) sin dimensiones calculadas, parte del
  // mapa quedaba fuera y no se encontraba camino.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  const rect = scene.dimensions?.sceneRect;
  if (rect && Number.isFinite(rect.width)) { add(rect.x, rect.y); add(rect.x + rect.width, rect.y + rect.height); }
  for (const w of scene.walls) { add(w.c[0], w.c[1]); add(w.c[2], w.c[3]); }
  for (const t of scene.tokens) { const p = posOf(t); add(p.x, p.y); add(p.x + t.width * size, p.y + t.height * size); }
  if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = scene.width ?? 5000; y1 = scene.height ?? 5000; }
  return {
    ok: true, size, distance, diag: scene.grid?.diagonals ?? K.DIAG.EQUIDISTANT, K, virtual, gridType: type,
    minC: Math.floor(x0 / size) - 2, minR: Math.floor(y0 / size) - 2,
    maxC: Math.ceil(x1 / size) + 1, maxR: Math.ceil(y1 / size) + 1
  };
}

const cellOf = (t, g) => { const p = posOf(t); return { c: Math.round(p.x / g.size), r: Math.round(p.y / g.size) }; };
const cellCenter = (cell, g) => ({ x: cell.c * g.size + g.size / 2, y: cell.r * g.size + g.size / 2 });
const ckey = (c, r) => `${c},${r}`;

// Muros que bloquean el movimiento, precalculados (puertas abiertas fuera).
function moveWalls(scene, levelId) {
  const K = C();
  return scene.walls.filter((w) => (w.move ?? K.SENSE.NORMAL) !== K.SENSE.NONE
    && !(w.door !== K.DOOR.NONE && w.ds === K.DOOR_STATE.OPEN) && !levelExcludes(w, levelId));
}

// Ocupación (reglas 2024): no se termina en una casilla con otra criatura; se atraviesa a aliados y a criaturas
// incapacitadas (p. ej. un PJ a 0 PG), pero no a enemigos en pie. Los muertos (estado "dead") no ocupan.
function occupancy(scene, self) {
  const g = gridOf(scene);
  const blockPass = new Set(), blockEnd = new Set();
  const K = C();
  for (const t of scene.tokens) {
    // v0.4.1: los tokens ocultos por el GM (reserva de encuentros, marcadores, trampas) no existen para el movimiento.
    if (t.id === self.id || t.hidden || !t.actor || t.actor?.statuses?.has?.("dead")) continue;
    const down = !isAlive(t) || INCAP.some((s) => t.actor?.statuses?.has?.(s));
    if (!isPC(t) && !isAlive(t)) continue; // NPC a 0 PG = cadáver
    // Se atraviesa a cualquiera que no sea enemigo (aliados y neutrales); a los enemigos en pie, no.
    const enemy = self.disposition === K.HOSTILE ? (isPC(t) || t.disposition === K.FRIENDLY) : t.disposition === K.HOSTILE;
    const p = posOf(t);
    const c0 = Math.round(p.x / g.size), r0 = Math.round(p.y / g.size);
    for (let dc = 0; dc < Math.max(1, Math.round(t.width)); dc++) {
      for (let dr = 0; dr < Math.max(1, Math.round(t.height)); dr++) {
        const k = ckey(c0 + dc, r0 + dr);
        blockEnd.add(k);
        if (enemy && !down) blockPass.add(k);
      }
    }
  }
  return { blockPass, blockEnd };
}

// Distancia en pies entre dos casillas según la regla de diagonales de la escena.
function cellDistFt(a, b, g) {
  const D = g.K.DIAG;
  const dx = Math.abs(a.c - b.c), dy = Math.abs(a.r - b.r);
  const n = Math.min(dx, dy), s = Math.max(dx, dy) - n;
  let steps;
  switch (g.diag) {
    case D.EXACT: steps = s + n * Math.SQRT2; break;
    case D.APPROXIMATE: steps = s + n * 1.5; break;
    case D.RECTILINEAR: case D.ILLEGAL: steps = dx + dy; break;
    case D.ALTERNATING_1: steps = s + n + Math.floor(n / 2); break;
    case D.ALTERNATING_2: steps = s + n + Math.ceil(n / 2); break;
    default: steps = Math.max(dx, dy);
  }
  return steps * g.distance;
}

// Coste (en casillas) de un paso diagonal según paridad. Devuelve [coste, nuevaParidad] o null si no se permite.
function diagStep(g, parity) {
  const D = g.K.DIAG;
  switch (g.diag) {
    case D.EXACT: return [Math.SQRT2, parity];
    case D.APPROXIMATE: return [1.5, parity];
    case D.RECTILINEAR: return [2, parity];
    case D.ILLEGAL: return null;
    case D.ALTERNATING_1: return [parity ? 2 : 1, parity ^ 1];
    case D.ALTERNATING_2: return [parity ? 1 : 2, parity ^ 1];
    default: return [1, parity];
  }
}

// Casillas libres desde las que el objetivo queda a alcance (sin muro de movimiento entre medias).
// Casillas que ocupa un token (v0.4.2: los tokens de más de 1 casilla ocupan width × height).
function footprint(t, g) {
  const p = posOf(t);
  const c0 = Math.round(p.x / g.size), r0 = Math.round(p.y / g.size);
  const out = [];
  for (let dc = 0; dc < Math.max(1, Math.round(t.width ?? 1)); dc++) for (let dr = 0; dr < Math.max(1, Math.round(t.height ?? 1)); dr++) out.push({ c: c0 + dc, r: r0 + dr });
  return out;
}

// Distancia mínima (ft) entre una casilla y cualquiera de las casillas de una huella.
const distToCells = (cell, cells, g) => Math.min(...cells.map((t) => cellDistFt(cell, t, g)));

// Casillas libres desde las que el objetivo queda a alcance (sin muro de movimiento hasta alguna casilla suya a alcance).
// `target` puede ser un token (se usa su huella completa) o una casilla { c, r }.
function reachCells(scene, g, target, reachFt, occ, walls) {
  const cells = Number.isFinite(target?.c) ? [target] : footprint(target, g);
  const own = new Set(cells.map((c) => ckey(c.c, c.r)));
  const span = Math.max(1, Math.ceil(reachFt / g.distance));
  const out = new Set();
  for (const tcell of cells) {
    for (let dc = -span; dc <= span; dc++) {
      for (let dr = -span; dr <= span; dr++) {
        const cell = { c: tcell.c + dc, r: tcell.r + dr };
        const k = ckey(cell.c, cell.r);
        if (own.has(k) || out.has(k)) continue;
        if (cell.c < g.minC || cell.c > g.maxC || cell.r < g.minR || cell.r > g.maxR) continue;
        if (occ.blockEnd.has(k)) continue;
        const inReach = cells.filter((t) => cellDistFt(cell, t, g) <= reachFt + 1e-6);
        if (!inReach.length) continue;
        if (inReach.every((t) => wallsBlock(scene, "move", cellCenter(cell, g), cellCenter(t, g), null, walls).blocked)) continue;
        out.add(k);
      }
    }
  }
  return out;
}

// A* sobre la cuadrícula. Estado = (col, fila, paridad diagonal). Devuelve { cells, costFt } o null.
/* ----------------------- Criaturas de varias casillas y apretarse (v0.5.1) ----------------------- */
// Decisión del 13/10/2026: el camino comprueba todas las casillas que ocupa la criatura (muros, puertas cerradas y
// enemigos en pie) y el alcance cuenta desde cualquiera de ellas. Apretarse (reglas 2024): puede pasar por un espacio
// de una criatura un tamaño menor ((n−1)×(n−1) casillas); allí cada pie cuesta uno extra, sus ataques tienen
// desventaja (y sus salvaciones de Des) y los ataques contra ella, ventaja.
// La posición de una criatura es su casilla superior izquierda; "body" calcula si cabe entera ("full"), solo
// apretándose ("squeeze") o nada.
function makeBody(scene, g, token, occ, walls) {
  const n = Math.max(1, Math.round(Math.max(token.width ?? 1, token.height ?? 1)));
  if (n < 2) return null;
  const S = n - 1;
  const inB = (c, r) => c >= g.minC && c <= g.maxC && r >= g.minR && r <= g.maxR;
  const segMemo = new Map();
  const segClear = (a, b) => {
    const k = `${a.c},${a.r}>${b.c},${b.r}`;
    if (!segMemo.has(k)) segMemo.set(k, !wallsBlock(scene, "move", cellCenter(a, g), cellCenter(b, g), null, walls).blocked);
    return segMemo.get(k);
  };
  // Bloque m×m en (c, r): casillas dentro de los límites, sin enemigos en pie y sin muros entre casillas vecinas.
  const blockOk = (c, r, m) => {
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        const cell = { c: c + i, r: r + j };
        if (!inB(cell.c, cell.r) || occ.blockPass.has(ckey(cell.c, cell.r))) return false;
        if (i > 0 && !segClear({ c: c + i - 1, r: r + j }, cell)) return false;
        if (j > 0 && !segClear({ c: c + i, r: r + j - 1 }, cell)) return false;
      }
    }
    return true;
  };
  // Estados: o = -1 (cabe entera) u o = índice de OFFS (apretada en el sub-bloque (n−1)×(n−1) con ese desplazamiento).
  // El sub-bloque ocupado se conserva al moverse apretada: no puede "saltar" a otra parte de su huella (cruzaría muros).
  const OFFS = [];
  for (let ox = 0; ox <= n - S; ox++) for (let oy = 0; oy <= n - S; oy++) OFFS.push([ox, oy]);
  const fullMemo = new Map(), subMemo = new Map();
  const isFull = (c, r) => { const k = ckey(c, r); if (!fullMemo.has(k)) fullMemo.set(k, blockOk(c, r, n)); return fullMemo.get(k); };
  const subOk = (c, r, o) => { const k = `${c},${r},${o}`; if (!subMemo.has(k)) { const [ox, oy] = OFFS[o]; subMemo.set(k, blockOk(c + ox, r + oy, S)); } return subMemo.get(k); };
  const valid = (c, r, o) => (o < 0 ? isFull(c, r) : !isFull(c, r) && subOk(c, r, o));
  const occupied = (c, r, o) => {
    const [ox, oy] = o < 0 ? [0, 0] : OFFS[o];
    const m = o < 0 ? n : S;
    const out = [];
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) out.push({ c: c + ox + i, r: r + oy + j });
    return out;
  };
  const shiftOk = (a, b, cells) => cells.every((x) => segClear(x, { c: x.c + b.c - a.c, r: x.r + b.r - a.r }));
  return {
    n, S, OFFS,
    valid, occupied, isFull,
    stateKey: (c, r, o) => `${c},${r}|${o}`,
    // Estado inicial: entera si cabe; si no, el sub-bloque marcado (flag squeezing) o el primero que quepa.
    startState(c, r, flag) {
      if (isFull(c, r)) return -1;
      if (flag && Number.isFinite(flag.ox)) { const o = OFFS.findIndex(([x, y]) => x === flag.ox && y === flag.oy); if (o >= 0) return o; }
      const o = OFFS.findIndex((_, i) => subOk(c, r, i));
      return o;
    },
    // Estados vecinos alcanzables desde (a, oa) con el paso (dc, dr).
    next(a, oa, dc, dr) {
      const b = { c: a.c + dc, r: a.r + dr };
      const out = [];
      if (oa < 0) {
        if (isFull(b.c, b.r) && shiftOk(a, b, occupied(a.c, a.r, -1))) out.push(-1);
        // De entera a apretada en cualquier sub-bloque (estaba dentro de su huella).
        else OFFS.forEach((_, o) => { if (valid(b.c, b.r, o) && shiftOk(a, b, occupied(a.c, a.r, o))) out.push(o); });
      } else {
        const sub = occupied(a.c, a.r, oa);
        if (!shiftOk(a, b, sub)) return out;
        if (isFull(b.c, b.r)) out.push(-1);
        else if (subOk(b.c, b.r, oa)) out.push(oa);
      }
      return out;
    },
    canEnd(c, r, o) {
      if (!valid(c, r, o)) return false;
      return occupied(c, r, o).every((x) => !occ.blockEnd.has(ckey(x.c, x.r)));
    }
  };
}

// Estados (posición + sub-bloque) desde los que una criatura grande puede usar el ataque contra el objetivo.
// `target` puede ser un token (su huella) o una casilla { c, r }. El alcance se mide desde las casillas que ocupa.
function bodyGoals(scene, g, body, target, atk, walls) {
  const tcells = Number.isFinite(target?.c) ? [target] : footprint(target, g);
  const own = new Set(tcells.map((x) => ckey(x.c, x.r)));
  const melee = atk.mode === "melee";
  const reach = melee ? atk.reachFt : atk.rangeFt;
  const span = Math.ceil(reach / g.distance) + body.n;
  const tc = Number.isFinite(target?.c) ? cellCenter(target, g) : tokenCenter(target, scene);
  const minC = Math.min(...tcells.map((x) => x.c)), maxC = Math.max(...tcells.map((x) => x.c));
  const minR = Math.min(...tcells.map((x) => x.r)), maxR = Math.max(...tcells.map((x) => x.r));
  const out = new Set();
  for (let c = minC - span; c <= maxC + span; c++) {
    for (let r = minR - span; r <= maxR + span; r++) {
      for (let o = -1; o < body.OFFS.length; o++) {
        if (!body.canEnd(c, r, o)) continue;
        const cells = body.occupied(c, r, o);
        if (cells.some((x) => own.has(ckey(x.c, x.r)))) continue;
        const ok = melee
          ? cells.some((bc) => tcells.some((t) => cellDistFt(bc, t, g) <= reach + 1e-6
            && !wallsBlock(scene, "move", cellCenter(bc, g), cellCenter(t, g), null, walls).blocked))
          : cells.some((bc) => distToCells(bc, tcells, g) <= reach + 1e-6 && !wallsBlock(scene, "sight", cellCenter(bc, g), tc).blocked) && (!atk.sees || atk.sees(centerOf(cells, g)));
        if (ok) out.add(body.stateKey(c, r, o));
      }
    }
  }
  return out;
}

// A* para criaturas grandes. Estado = (posición, sub-bloque, paridad diagonal). Coste ×2 en las posiciones apretadas.
function findPathBody(scene, g, start, goals, occ, maxNodes = 60000, { maxCostFt = null } = {}) {
  const body = occ.body;
  if (!goals.size) return null;
  const o0 = Number.isFinite(start.o) ? start.o : body.startState(start.c, start.r, null);
  const goalList = [...goals].map((k) => { const [c, r] = k.split("|")[0].split(",").map(Number); return { c, r }; });
  const h = (c, r) => Math.min(...goalList.map((q) => Math.max(Math.abs(q.c - c), Math.abs(q.r - r))));
  const open = new Heap();
  const best = new Map();
  const from = new Map();
  const skey = (c, r, o, p) => `${c},${r},${o},${p}`;
  best.set(skey(start.c, start.r, o0, 0), 0);
  open.push({ c: start.c, r: start.r, o: o0, p: 0, g: 0, f: h(start.c, start.r) });
  let expanded = 0;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const fearDist = (c, r, o) => Math.min(...body.occupied(c, r, o).map((x) => distToCells(x, occ.fear, g)));
  while (open.size) {
    const cur = open.pop();
    const ck = skey(cur.c, cur.r, cur.o, cur.p);
    if (cur.g > (best.get(ck) ?? Infinity) + 1e-9) continue;
    if (goals.has(body.stateKey(cur.c, cur.r, cur.o))) {
      const cells = [];
      let k = ck;
      while (k) {
        const [c, r, o] = k.split(",").map(Number);
        cells.unshift({ c, r, o, gFt: +((best.get(k) ?? 0) * g.distance).toFixed(2), squeeze: o >= 0 });
        k = from.get(k);
      }
      return { cells, costFt: +(cur.g * g.distance).toFixed(2), expanded, squeeze: cells.some((x) => x.squeeze) };
    }
    if (++expanded > maxNodes) return null;
    for (const [dc, dr] of DIRS) {
      const nc = cur.c + dc, nr = cur.r + dr;
      if (nc < g.minC || nc > g.maxC || nr < g.minR || nr > g.maxR) continue;
      for (const no of body.next(cur, cur.o, dc, dr)) {
        if (occ.fear && fearDist(nc, nr, no) < fearDist(cur.c, cur.r, cur.o) - 1e-6) continue;
        let cost = 1, np = cur.p;
        if (dc && dr) { const st = diagStep(g, cur.p); if (!st) continue; [cost, np] = st; }
        if (no >= 0) cost *= 2;
        const ng = cur.g + cost;
        if (maxCostFt != null && ng * g.distance > maxCostFt + 1e-6) continue; // v1.1.10 (#3): no busca más allá de su velocidad
        const nk = skey(nc, nr, no, np);
        if (ng >= (best.get(nk) ?? Infinity) - 1e-9) continue;
        best.set(nk, ng);
        from.set(nk, ck);
        open.push({ c: nc, r: nr, o: no, p: np, g: ng, f: ng + h(nc, nr) });
      }
    }
  }
  return null;
}

// Casillas de ataque según el tamaño del atacante.
const goalsFor = (scene, g, target, atk, occ, walls) => (occ.body ? bodyGoals(scene, g, occ.body, target, atk, walls) : attackCells(scene, g, target, atk, occ, walls));
const reachGoals = (scene, g, target, occ, walls) => (occ.body
  ? bodyGoals(scene, g, occ.body, target, { mode: "melee", reachFt: g.distance }, walls)
  : reachCells(scene, g, target, g.distance, occ, walls));
const isSqueezing = (t) => !!t?.getFlag?.(MOD, "squeezing");
// Casillas que ocupa de verdad un token (apretado: solo su sub-bloque).
function bodyCells(t, g) {
  const sq = t?.getFlag?.(MOD, "squeezing");
  if (!sq || !Number.isFinite(sq.ox)) return footprint(t, g);
  const c0 = cellOf(t, g), m = sq.s ?? 1, out = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) out.push({ c: c0.c + sq.ox + i, r: c0.r + sq.oy + j });
  return out;
}

/**
 * v1.1.8 (backlog 1.1.8 #6): casillas de zonas dañinas para un hostil: regiones con daño al moverse (Spike Growth, zonas de
 * la 1.1.4) y emanaciones de Espíritus guardianes (1.1.7 #22). → Set de claves de casilla o null.
 */
function dangerCells(scene, g, token) {
  const out = new Set();
  if (!token || isPC(token)) return null;
  for (const z of v114?.zones?.values?.() ?? []) {
    if (z.sceneId !== scene.id || !z.rule?.damagePer5ft) continue;
    const region = scene.regions?.get(z.regionId);
    if (!region) continue;
    for (let c = g.minC; c <= g.maxC; c++) for (let r = g.minR; r <= g.maxR; r++) {
      if (pointInRegion(region, { x: c * g.size + g.size / 2, y: r * g.size + g.size / 2 })) out.add(ckey(c, r));
    }
  }
  for (const a of v117?.auras?.values?.() ?? []) {
    if (a.sceneId !== scene.id) continue;
    const src = scene.tokens.get(a.tokenId);
    if (!src) continue;
    const sc = cellOf(src, g);
    const span = Math.ceil((Number(a.radiusFt) || 15) / g.distance) + Math.max(1, Math.round(src.width ?? 1));
    for (let c = sc.c - span; c <= sc.c + span; c++) for (let r = sc.r - span; r <= sc.r + span; r++) {
      if (cellDistFt({ c, r }, sc, g) <= (Number(a.radiusFt) || 15) + 1e-6) out.add(ckey(c, r));
    }
  }
  return out.size ? out : null;
}

/**
 * A* de casillas. v1.1.10 (#3): `opts.maxCostFt` corta la búsqueda en ese coste real (ft): con una meta inalcanzable ya no
 * recorre hasta `maxNodes` estados (la huida probaba ~40 metas así y congelaba el ejecutor 14–57 s, log del 11/12).
 */
function findPath(scene, g, start, goals, occ, walls, maxNodes = 40000, opts = {}) {
  const maxCostFt = opts?.maxCostFt ?? null;
  if (occ.body) return findPathBody(scene, g, start, goals, occ, maxNodes, opts);
  if (!goals.size) return null;
  if (goals.has(ckey(start.c, start.r))) return { cells: [start], costFt: 0 };
  const goalList = [...goals].map((k) => { const [c, r] = k.split(",").map(Number); return { c, r }; });
  const h = (c, r) => Math.min(...goalList.map((q) => Math.max(Math.abs(q.c - c), Math.abs(q.r - r))));
  const open = new Heap();
  const best = new Map();
  const from = new Map();
  const skey = (c, r, p) => `${c},${r},${p}`;
  const s0 = skey(start.c, start.r, 0);
  best.set(s0, 0);
  // v1.1.8 (#6): `g` = coste de búsqueda (con la penalización de las zonas dañinas); `rg` = coste real en casillas, que es
  // el que cuenta para la velocidad y el registro.
  const real = new Map([[s0, 0]]);
  const zonePen = V118.zoneStepCost({ inDamagingZone: true, baseFt: 0 }) / g.distance;
  open.push({ c: start.c, r: start.r, p: 0, g: 0, rg: 0, f: h(start.c, start.r) });
  let expanded = 0;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (open.size) {
    const cur = open.pop();
    const ck = skey(cur.c, cur.r, cur.p);
    if (cur.g > (best.get(ck) ?? Infinity) + 1e-9) continue;
    if (goals.has(ckey(cur.c, cur.r))) {
      const cells = [];
      let k = ck;
      while (k) { const [c, r] = k.split(",").map(Number); cells.unshift({ c, r, gFt: +((real.get(k) ?? 0) * g.distance).toFixed(2) }); k = from.get(k); }
      // v1.1.2 (punto 22): con movimiento incorpóreo, el coste acumulado (terreno difícil) y los pasos que cruzan muros.
      const phaseCells = occ.incorporeal ? cells.filter((x, i) => i > 0 && occ.phaseSteps?.has(`${cells[i - 1].c},${cells[i - 1].r}>${x.c},${x.r}`)) : [];
      const dangerCrossed = occ.danger ? cells.filter((x, i) => i > 0 && occ.danger.has(ckey(x.c, x.r))).length : 0;
      return { cells, costFt: +((cur.rg ?? cur.g) * g.distance).toFixed(2), expanded, ...(dangerCrossed ? { dangerCells: dangerCrossed } : {}), ...(occ.incorporeal ? { incorporeal: true, phaseCells } : {}) };
    }
    if (++expanded > maxNodes) return null;
    const a = cellCenter(cur, g);
    for (const [dc, dr] of DIRS) {
      const nc = cur.c + dc, nr = cur.r + dr;
      if (nc < g.minC || nc > g.maxC || nr < g.minR || nr > g.maxR) continue;
      // v1.1.2 (punto 22): movimiento incorpóreo: atraviesa criaturas y muros como terreno difícil (coste doble).
      let rough = false;
      if (occ.blockPass.has(ckey(nc, nr))) { if (!occ.incorporeal) continue; rough = true; }
      // v0.5.0: asustado → ningún paso que lo acerque a la fuente de su miedo (occ.fear = casillas de la fuente).
      if (occ.fear && distToCells({ c: nc, r: nr }, occ.fear, g) < distToCells(cur, occ.fear, g) - 1e-6) continue;
      let cost = 1, np = cur.p;
      if (dc && dr) { const st = diagStep(g, cur.p); if (!st) continue; [cost, np] = st; }
      let phase = false;
      if (wallsBlock(scene, "move", a, cellCenter({ c: nc, r: nr }, g), null, walls).blocked) { if (!occ.incorporeal) continue; rough = true; phase = true; }
      if (rough) cost *= 2;
      if (maxCostFt != null && ((cur.rg ?? 0) + cost) * g.distance > maxCostFt + 1e-6) continue; // v1.1.10 (#3)
      if (phase) (occ.phaseSteps ??= new Set()).add(`${cur.c},${cur.r}>${nc},${nr}`);
      const pen = occ.danger?.has(ckey(nc, nr)) ? zonePen : 0;
      const ng = cur.g + cost + pen;
      const nk = skey(nc, nr, np);
      if (ng >= (best.get(nk) ?? Infinity) - 1e-9) continue;
      best.set(nk, ng);
      real.set(nk, (cur.rg ?? 0) + cost);
      from.set(nk, ck);
      open.push({ c: nc, r: nr, p: np, g: ng, rg: (cur.rg ?? 0) + cost, f: ng + h(nc, nr) });
    }
  }
  return null;
}

// Recorta el camino a la velocidad y retrocede hasta una casilla donde se pueda terminar.
function truncatePath(path, speedFt, occ, g) {
  const cells = path.cells;
  // v0.5.1: criaturas grandes: coste acumulado del A* (incluye el coste doble al apretarse).
  if (occ.body) {
    let last = 0;
    for (let i = 1; i < cells.length; i++) if (cells[i].gFt <= speedFt + 1e-6) last = i;
    while (last > 0 && !occ.body.canEnd(cells[last].c, cells[last].r, cells[last].o)) last--;
    return { cells: cells.slice(0, last + 1), costFt: cells[last].gFt ?? 0, reached: last === cells.length - 1, squeeze: !!cells[last].squeeze, endState: cells[last].o, squeezePath: cells.slice(1, last + 1).some((x) => x.squeeze) };
  }
  // v1.1.2 (punto 22): con movimiento incorpóreo, el coste del A* (incluye el terreno difícil) y no se termina en un muro.
  if (path.incorporeal) {
    let last = 0;
    for (let i = 1; i < cells.length; i++) if ((cells[i].gFt ?? Infinity) <= speedFt + 1e-6) last = i;
    while (last > 0 && occ.blockEnd.has(ckey(cells[last].c, cells[last].r))) last--;
    const phased = (path.phaseCells ?? []).filter((x) => cells.slice(1, last + 1).some((y) => y.c === x.c && y.r === x.r));
    return { cells: cells.slice(0, last + 1), costFt: cells[last].gFt ?? 0, reached: last === cells.length - 1, phasePath: phased.length > 0, phaseCells: phased };
  }
  let parity = 0, cost = 0, last = 0;
  const costs = [0];
  for (let i = 1; i < cells.length; i++) {
    const dc = Math.abs(cells[i].c - cells[i - 1].c), dr = Math.abs(cells[i].r - cells[i - 1].r);
    let step = 1;
    if (dc && dr) { const st = diagStep(g, parity); [step, parity] = st ?? [Infinity, parity]; }
    cost += step * g.distance;
    costs.push(cost);
    if (cost <= speedFt + 1e-6) last = i;
  }
  while (last > 0 && occ.blockEnd.has(ckey(cells[last].c, cells[last].r))) last--;
  return { cells: cells.slice(0, last + 1), costFt: +costs[last].toFixed(2), reached: last === cells.length - 1 };
}

// v1.0.1: la mayor de sus velocidades (andar, volar, trepar, nadar). Antes solo `walk`: el Manto oscuro y la Avispa
// gigante (andar 10 ft) tardaban 10 rondas en llegar. moveActionOf da la acción de movimiento de Foundry que toca.
const movementOf = (actor) => bestSpeed(actor?.system?.attributes?.movement ?? {}, actor?.statuses ?? new Set());
function speedOf(actor) {
  return movementOf(actor).ft;
}
const moveActionOf = (actor) => movementOf(actor).action;

// Mueve el token por las casillas (un solo movimiento con waypoints). Espera al updateToken con el destino, no a la
// animación (con la pestaña oculta requestAnimationFrame se detiene).
async function moveAlong(scene, token, cells, g, action = "walk") {
  const t0 = Date.now();
  // v0.5.0: prueba del reintento (npc.moveFailNext()).
  if (state.forceMoveFail > 0) { state.forceMoveFail -= 1; return { ok: false, via: "move-false (forzado)", ms: 0 }; }
  const dest = { x: cells.at(-1).c * g.size, y: cells.at(-1).r * g.size };
  // v0.4.3: acción explícita (si el token quedara con "displace" de una preparación, atravesaría muros).
  // v0.5.1: al apretarse, el cuerpo de la criatura se solapa con los muros y Foundry rechazaría el paso: el camino
  // (ya legal según el A*) se ejecuta con "displace".
  // v1.0.1: una criatura que vuela más rápido de lo que anda se mueve volando (los muros de movimiento le siguen afectando).
  if (action === "walk") action = moveActionOf(token.actor);
  const waypoints = cells.slice(1).map((cell) => ({ x: cell.c * g.size, y: cell.r * g.size, action }));
  let hookId;
  const arrived = new Promise((res) => {
    hookId = Hooks.on("updateToken", (doc, changes) => {
      if (doc.id !== token.id) return;
      const x = changes.x ?? posOf(doc).x, y = changes.y ?? posOf(doc).y;
      if (x === dest.x && y === dest.y) res("updateToken");
    });
  });
  let backup;
  const timeout = new Promise((res) => { backup = setTimeout(() => res("timeout"), 15000); });
  let via;
  try {
    const p = token.move(waypoints, { method: "api", autoRotate: false, showRuler: false });
    via = await Promise.race([arrived, timeout, p.then((ok) => (ok === false ? "move-false" : "move-promise"))]);
  } finally {
    Hooks.off("updateToken", hookId);
    clearTimeout(backup);
  }
  const ok = via === "updateToken" || via === "move-promise";
  if (ok) rememberPos(token.id, dest.x, dest.y);
  return { ok, via, ms: Date.now() - t0 };
}

// v0.5.0 (decisión del 13/10/2026, `move-false` de R2 v0.4.9): si Foundry rechaza el movimiento, se registra todo lo
// necesario para encontrar la causa y se reintenta una vez desde la posición real. Si vuelve a fallar, el turno sigue:
// el NPC ataca desde donde está, si puede.
async function moveWithRetry(scene, token, cells, g, ctx = {}) {
  const first = await moveAlong(scene, token, cells, g, ctx.action ?? "walk");
  if (first.ok) return first;
  const live = () => scene.tokens.get(token.id) ?? token;
  const real = srcXY(live());
  const realCell = { c: Math.round(real[0] / g.size), r: Math.round(real[1] / g.size) };
  const diag = {
    npc: token.name, scene: scene.name, combat: ctx.combat?.id ?? null, round: ctx.combat?.round ?? null, via: first.via, ms: first.ms,
    realXY: real, realCell, requested: cells.map((x) => [x.c, x.r]), movementAction: live()._source?.movementAction ?? null,
    locked: !!live().locked, viewing: canvas?.scene?.id === scene.id ? "esta" : canvas?.scene?.name ?? "ninguna",
    blockersOnPath: cells.slice(1).filter((x) => ctx.occ?.blockEnd?.has(ckey(x.c, x.r))).map((x) => [x.c, x.r])
  };
  await addEvent({ type: "ai-move-fail", attempt: 1, ...diag });
  const idx = cells.findIndex((x) => x.c === realCell.c && x.r === realCell.r);
  const rest = idx >= 0 ? cells.slice(idx) : null;
  if (!rest || rest.length < 2) {
    await addEvent({ type: "ai-move-retry", npc: token.name, ok: false, note: idx < 0 ? "la posición real no está en el camino: no se reintenta" : "ya estaba en el destino" });
    return { ...first, ok: idx >= 0 && rest?.length === 1, retried: false };
  }
  state.lastPos.delete(token.id);
  await sleep(150);
  const second = await moveAlong(scene, token, rest, g, ctx.action ?? "walk");
  await addEvent({ type: "ai-move-retry", npc: token.name, ok: second.ok, via: second.via, ms: second.ms, cells: rest.length - 1, realXYAfter: srcXY(live()) });
  return { ...second, retried: true, firstVia: first.via };
}

/* ----------------------- v0.7.0: puertas y acercarse sin camino completo ----------------------- */

// Puertas normales (no secretas) cerradas y no atrancadas que bloquean el movimiento.
function closedDoors(scene, levelId) {
  const K = C();
  return scene.walls.filter((w) => w.door === K.DOOR.DOOR && w.ds === K.DOOR_STATE.CLOSED
    && (w.move ?? K.SENSE.NORMAL) !== K.SENSE.NONE && !levelExcludes(w, levelId));
}

// Muros de movimiento sin las puertas que se pueden abrir.
function moveWallsNoDoors(scene, levelId) {
  const doors = new Set(closedDoors(scene, levelId).map((w) => w.id));
  return moveWalls(scene, levelId).filter((w) => !doors.has(w.id));
}

// Puertas que cruza un camino: [{ i (índice de la casilla al otro lado), wall }].
function doorsOnPath(scene, g, cells, doors) {
  const out = [];
  for (let i = 1; i < cells.length; i++) {
    const a = cellCenter(cells[i - 1], g), b = cellCenter(cells[i], g);
    for (const w of doors) {
      if (out.some((x) => x.wall.id === w.id)) continue;
      if (wallsBlock(scene, "move", a, b, null, [w]).blocked) out.push({ i, wall: w });
    }
  }
  return out;
}

// Mueve hasta la casilla antes de la primera puerta, la abre (interacción gratuita) y sigue hasta la siguiente puerta
// (que ya no abre este turno) o el final.
async function moveThroughDoors(scene, token, cells, g, ctx, doors, tell) {
  const K = C();
  const first = doors.find((d) => d.i < cells.length);
  if (!first) return { ...(await moveWithRetry(scene, token, cells, g, ctx)), complete: true, opened: [] };
  const before = cells.slice(0, first.i);
  let res = { ok: true, via: "sin-mover" };
  if (before.length > 1) res = await moveWithRetry(scene, token, before, g, ctx);
  if (!res.ok) return { ...res, complete: false, opened: [], at: before.at(-1) };
  const wall = scene.walls.get(first.wall.id);
  if (!wall || wall.ds === K.DOOR_STATE.LOCKED) return { ok: res.ok, via: "puerta atrancada", complete: false, opened: [], at: before.at(-1) };
  await wall.update({ ds: K.DOOR_STATE.OPEN });
  await addEvent({ type: "ai-door", npc: token.name, wall: wall.id, action: "abre" });
  await tell(`<p><i>${token.name} abre una puerta.</i></p>`);
  const second = doors.find((d) => d.i > first.i && d.i < cells.length);
  const rest = cells.slice(first.i - 1, second ? second.i : cells.length);
  let r2 = { ok: true, via: "sin-mover" };
  if (rest.length > 1) { await sleep(100); r2 = await moveWithRetry(scene, token, rest, g, ctx); }
  return { ok: r2.ok, via: r2.via, complete: !second && r2.ok, opened: [wall.id], at: rest.at(-1) };
}

// Dijkstra desde la casilla del hostil (hasta ~4 turnos de movimiento): la casilla en la que puede terminar más cerca
// del objetivo. Solo criaturas de una casilla.
function approachPath(scene, g, start, targetTok, occ, walls, speedFt, maxNodes = 25000) {
  if (occ.body) return null;
  const tcells = footprint(targetTok, g);
  const limit = Math.max(g.distance * 2, speedFt * 4) / g.distance;
  const best = new Map([[ckey(start.c, start.r), 0]]);
  const from = new Map();
  const open = new Heap();
  open.push({ c: start.c, r: start.r, g: 0, f: 0 });
  const startD = distToCells(start, tcells, g);
  let bestCell = null, bestD = startD, bestG = 0, n = 0;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const diagCost = diagStep(g, 0)?.[0] ?? null;
  while (open.size && n++ < maxNodes) {
    const cur = open.pop();
    const k = ckey(cur.c, cur.r);
    if (cur.g > (best.get(k) ?? Infinity) + 1e-9) continue;
    if (!occ.blockEnd.has(k) && (cur.c !== start.c || cur.r !== start.r)) {
      const d = distToCells(cur, tcells, g);
      if (d < bestD - 1e-6 || (Math.abs(d - bestD) < 1e-6 && bestCell && cur.g < bestG)) { bestD = d; bestCell = cur; bestG = cur.g; }
    }
    const a = cellCenter(cur, g);
    for (const [dc, dr] of DIRS) {
      const nc = cur.c + dc, nr = cur.r + dr;
      if (nc < g.minC || nc > g.maxC || nr < g.minR || nr > g.maxR) continue;
      const nk = ckey(nc, nr);
      if (occ.blockPass.has(nk)) continue;
      let cost = 1;
      if (dc && dr) { if (diagCost === null) continue; cost = diagCost; }
      const ng = cur.g + cost;
      if (ng > limit || ng >= (best.get(nk) ?? Infinity) - 1e-9) continue;
      if (wallsBlock(scene, "move", a, cellCenter({ c: nc, r: nr }, g), null, walls).blocked) continue;
      best.set(nk, ng);
      from.set(nk, k);
      open.push({ c: nc, r: nr, g: ng, f: ng });
    }
  }
  if (!bestCell) return null;
  const cells = [];
  let k = ckey(bestCell.c, bestCell.r);
  while (k) { const [c, r] = k.split(",").map(Number); cells.unshift({ c, r }); k = from.get(k); }
  return { cells, costFt: +(bestG * g.distance).toFixed(2), gainFt: +(startD - bestD).toFixed(1) };
}

// El hostil sabe dónde está algún PJ pero no tiene camino hasta una casilla de ataque: se acerca al más cercano.
async function approachKnown(scene, combat, key, cbt, token, grid, speedFt, blockers, walls, start, known, resolved, tell) {
  const sorted = known.map((c) => ({ c, d: tokenDistFt(scene, token, c.token) })).sort((a, b) => a.d - b.d);
  for (const { c } of sorted) {
    const ap = approachPath(scene, grid, start, c.token, blockers, walls, speedFt);
    if (!ap || ap.cells.length < 2 || ap.gainFt <= 0) continue;
    const tr = truncatePath(ap, speedFt, blockers, grid);
    if (tr.cells.length < 2) continue;
    const doors = doorsOnPath(scene, grid, tr.cells, closedDoors(scene, token.level ?? null));
    const moved = doors.length
      ? await moveThroughDoors(scene, token, tr.cells, grid, { combat, occ: blockers }, doors, tell)
      : await moveWithRetry(scene, token, tr.cells, grid, { combat, occ: blockers });
    await addEvent({ type: "ai-approach", npc: token.name, target: c.pc, from: cellXY(tr.cells[0]), to: cellXY(tr.cells.at(-1)), ft: tr.costFt, gainFt: ap.gainFt, ok: moved.ok, via: moved.via, doors: moved.opened ?? [] });
    if (!moved.ok || !stillMyTurn(combat, key)) return moved.ok ? "abortado" : null;
    const pcs = known.map((x) => x.token);
    const results = await runAttacks(scene, combat, key, cbt, token, grid, resolved.plan, c.token, pcs, moveWalls(scene, token.level ?? null));
    if (results.includes("abortado")) return "abortado";
    if (results.some((r) => r !== "sin-objetivo")) return `se acerca y ${results.join(", ")}`;
    await tell(`<p><i>${token.name} se acerca a ${c.pc}.</i></p>`);
    return "se-acerca (sin camino completo)";
  }
  return null;
}

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a; const top = a[0]; const end = a.pop();
    if (a.length) { a[0] = end; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
}

/* ======================= IA de NPC: LLM opcional (plan por región, v0.4.0) ======================= */
// El motor básico calcula las opciones legales (objetivos alcanzables, atacar / acercarse / esperar). El LLM solo elige
// una de ellas; el motor la valida y la ejecuta. Sin backend, con respuesta inválida, error o tiempo agotado → el motor
// básico decide (PJ visible más cercano).
// Backends: ajuste de CLIENTE (solo en el navegador de GM-Servidor; un ajuste del mundo llegaría a todos los jugadores).
// Formato: { name, type: "openai_compat" | "gemini", url, model, apiKey, enabled }.

const LLM_TYPES = { openai_compat: "OpenAI compatible", gemini: "Gemini" };
const LLM_DEFAULT_URL = { openai_compat: "https://api.openai.com/v1", gemini: "https://generativelanguage.googleapis.com/v1beta" };

function llmBackends() {
  try {
    const v = game.settings.get(MOD, "llmBackends");
    return Array.isArray(v) ? v : [];
  } catch (err) {
    return [];
  }
}

const llmUsable = (b) => b && b.enabled !== false && b.model && (b.type === "gemini" || b.type === "openai_compat");
const llmActive = () => game.settings.get(MOD, "aiMode") === "llm" && llmBackends().some(llmUsable);

// Mensajes de error sin datos sensibles (la clave nunca va en la URL, pero por si acaso).
const scrub = (txt, b) => String(txt ?? "").split(b?.apiKey || "\u0000").join("***").slice(0, 300);

/**
 * Una llamada de chat. Devuelve el texto de la respuesta. `info` (opcional) recibe { ms, usage, reasoning, noThink,
 * retriedWithoutNoThink }.
 * v1.0.1: en openai_compat se pide sin razonamiento (`reasoning_effort: "none"`, opción del backend activada por
 * defecto); si el proveedor rechaza el parámetro (HTTP 400), se repite una vez sin él y se recuerda para ese backend.
 */
/**
 * v1.1.8 (backlog 1.1.8 #3): cola por backend. Como mucho `maxConcurrent` peticiones a la vez (1 por defecto: 04/12, el
 * 3080 agotaba el plazo con tres a la vez). El plazo de cada petición empieza al salir de la cola; si espera más que su
 * plazo, se abandona (`llm-queue-timeout`) y la IA usa la táctica sin LLM.
 */
const llmQueues = new Map(); // backend → { inFlight, waiters: [] }
async function llmAcquire(b, waitMs) {
  const q = llmQueues.get(b.name) ?? { inFlight: 0, waiters: [] };
  llmQueues.set(b.name, q);
  const max = Math.max(1, Number(b.maxConcurrent) || 1);
  if (V118.llmSlot({ inFlight: q.inFlight, max }).send) { q.inFlight++; return () => llmRelease(b); }
  const t0 = Date.now();
  const ok = await new Promise((resolve) => {
    const w = { resolve };
    q.waiters.push(w);
    setTimeout(() => { const i = q.waiters.indexOf(w); if (i >= 0) { q.waiters.splice(i, 1); resolve(false); } }, waitMs);
  });
  if (!ok) {
    await addEvent({ type: "llm-queue-timeout", backend: b.name, waitedMs: Date.now() - t0, inFlight: q.inFlight });
    throw new Error(`cola del backend ${b.name}: más de ${Math.round(waitMs / 1000)} s esperando`);
  }
  return () => llmRelease(b); // el hueco lo pasa llmRelease (inFlight no cambia)
}
function llmRelease(b) {
  const q = llmQueues.get(b.name);
  if (!q) return;
  const next = q.waiters.shift();
  if (next) next.resolve(true); // pasa el hueco al siguiente de la cola
  else q.inFlight = Math.max(0, q.inFlight - 1);
}

async function llmChat(b, system, user, timeoutMs, info = {}) {
  const release = await llmAcquire(b, timeoutMs);
  try { return await llmChatInner(b, system, user, timeoutMs, info); } finally { release(); }
}

async function llmChatInner(b, system, user, timeoutMs, info = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  state.llmNoThinkRejected ??= new Set();
  try {
    let url, body;
    const headers = { "Content-Type": "application/json" };
    const base = (b.url || LLM_DEFAULT_URL[b.type]).replace(/\/+$/, "");
    let noThink = false;
    if (b.type === "gemini") {
      url = `${base}/models/${encodeURIComponent(b.model)}:generateContent`;
      if (b.apiKey) headers["x-goog-api-key"] = b.apiKey;
      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json" }
      };
    } else {
      url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
      if (b.apiKey) headers.Authorization = `Bearer ${b.apiKey}`;
      // Cuerpo mínimo: algunos modelos rechazan temperature o max_tokens.
      noThink = b.noThink !== false && !state.llmNoThinkRejected.has(b.name);
      body = openAiBody(b, system, user, { noThink, jsonFormat: !state.llmJsonRejected?.has(b.name) });
      info.jsonFormat = !!body.response_format;
    }
    let res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
    let raw = await res.text();
    if (!res.ok && noThink && rejectsReasoningParam(res.status, raw)) {
      state.llmNoThinkRejected.add(b.name);
      info.retriedWithoutNoThink = true;
      noThink = false;
      delete body.reasoning_effort;
      res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
      raw = await res.text();
    }
    // v1.1.0: salida en modo JSON (response_format); si el servidor no lo admite, se repite sin él y se recuerda.
    if (!res.ok && body?.response_format && rejectsJsonFormat(res.status, raw)) {
      (state.llmJsonRejected ??= new Set()).add(b.name);
      delete body.response_format;
      info.jsonFormat = false;
      res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
      raw = await res.text();
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${scrub(raw, b)}`);
    const data = JSON.parse(raw);
    const msg = data.choices?.[0]?.message ?? {};
    const text = b.type === "gemini"
      ? (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("")
      : msg.content ?? "";
    Object.assign(info, { ms: Date.now() - t0, noThink, usage: data.usage ?? data.usageMetadata ?? null, reasoning: !!(msg.reasoning || msg.reasoning_content) });
    if (!text) throw new Error("respuesta vacía");
    return text;
  } catch (err) {
    if (err.name === "AbortError") throw new Error(`tiempo agotado (${Math.round(timeoutMs / 1000)} s)`);
    throw new Error(scrub(err.message, b));
  } finally {
    clearTimeout(timer);
  }
}

// v1.0.1: plazo por backend (campo "Plazo (s)"); vacío = el del ajuste general.
const llmTimeoutMs = (b, fallbackSec) => Math.max(5, Number(b?.timeoutSec) || Number(fallbackSec) || 45) * 1000;

// v1.0.1: un backend que falla queda en pausa unos minutos (no se espera su plazo en cada región ni en cada mazmorra).
const LLM_PAUSE_MS = 10 * 60 * 1000;
function llmPaused(b) {
  const until = state.llmDown?.get(b.name) ?? 0;
  return Date.now() < until;
}
function llmMarkDown(b, ok) {
  state.llmDown ??= new Map();
  if (ok) state.llmDown.delete(b.name); else state.llmDown.set(b.name, Date.now() + LLM_PAUSE_MS);
}

/** v1.0.1: petición mínima a cada backend local para que cargue el modelo antes del primer plan (no bloquea). */
function llmWarmup(why = "arranque") {
  if (!state.executor || game.settings.get(MOD, "aiMode") !== "llm") return;
  // v1.1.8 (#3): "reintento" (cada 10 min) solo prueba los caídos; el resto, los disponibles.
  for (const b of llmBackends().filter(llmUsable).filter((x) => x.type === "openai_compat" && (why === "reintento" ? llmPaused(x) : !llmPaused(x)))) {
    const info = {};
    // v1.1.8 (#3): dos calentamientos seguidos fallidos → caído durante la sesión hasta que responda otro (cada 10 min).
    state.llmWarmFails ??= new Map();
    state.llmWarming ??= new Map(); // v1.1.11 (#8)
    state.llmWarmFailAt ??= new Map();
    state.llmWarming.set(b.name, Date.now());
    llmChat(b, "Responde solo: OK", "OK", llmTimeoutMs(b, 60), info)
      .finally(() => state.llmWarming.delete(b.name))
      .then(() => { state.llmWarmFails.set(b.name, 0); state.llmWarmFailAt.delete(b.name); llmMarkDown(b, true); return addEvent({ type: "llm-warmup", why, backend: b.name, ok: true, ms: info.ms, tokens: info.usage?.completion_tokens ?? null }); })
      .catch(async (err) => {
        const n = (state.llmWarmFails.get(b.name) ?? 0) + 1;
        state.llmWarmFails.set(b.name, n);
        state.llmWarmFailAt.set(b.name, Date.now());
        await addEvent({ type: "llm-warmup", why, backend: b.name, ok: false, error: err.message, fails: n });
        if (V118.llmSlot({ warmupFails: n }).down) { llmMarkDown(b, false); await addEvent({ type: "llm-backend-down", backend: b.name, fails: n, note: "no recibe peticiones hasta que responda un calentamiento (cada 10 min)" }); }
      });
  }
}

// Extrae el primer objeto JSON del texto (los modelos a veces añaden ``` o texto alrededor).
// v1.1.0 (punto 26): JSON reparado si viene con comas de menos o de más, o cortado (3 de 19 planes del RTX 3080).
function parseJsonLoose(text) {
  return repairJson(text);
}

// v0.4.0: UNA petición por región al iniciar el mapa. El LLM recibe las criaturas elegidas con sus ataques, conjuros,
// rasgos, dotes y espacios de conjuro, y devuelve para cada criatura la rotación de acciones por turno. El motor ejecuta
// cada paso si puede (ataques y multiataque); si no (conjuro, rasgo, acción desconocida), usa su plan básico.
// La rotación se repite en ciclo. Sin respuesta válida → la criatura juega con el motor básico.

const LLM_SYSTEM = [
  "Eres el director táctico de las criaturas hostiles de un encuentro de D&D 5e (reglas 2024).",
  "Para CADA criatura de \"criaturas\" decide su rotación de acciones para los próximos turnos, coherente con su naturaleza e inteligencia",
  "(las bestias y criaturas sin mente atacan a lo más cercano; las inteligentes eligen objetivos débiles o peligrosos y usan sus mejores recursos al principio).",
  "Cada paso usa el \"id\" de una acción de la lista \"acciones\" de su tipo, o \"MULTI\" si tiene multiataque. No inventes ids.",
  "\"objetivo\" debe ser uno de: cercano, herido, ca_baja, lanzador.",
  "Opcional: \"rol\" (acercarse, distancia, quieto, flanquear) para su movimiento. Las áreas, las acciones adicionales y las curaciones las usa el motor solo cuando sirven (además del ataque si son adicionales); puedes pedirlas con su id.",
  "Responde SOLO con JSON: {\"criaturas\":[{\"id\":\"<id de criatura>\",\"rotacion\":[{\"turno\":1,\"accion\":\"<id>\",\"objetivo\":\"cercano\",\"nota\":\"<máx. 10 palabras>\"}]}]}"
].join(" ");

const plainText = (html, max = 220) => String(html ?? "")
  .replace(/\[\[\/item\s+([^\]]+)\]\](?:\{([^}]*)\})?/gi, (_, ref, label) => label || ref.replace(/^\./, ""))
  .replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, "$1").replace(/&(?:amp;)?Reference\[([^\]\s]+)[^\]]*\]/g, "$1").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const ACTIVATION_ES = { action: "acción", bonus: "adicional", reaction: "reacción", legendary: "legendaria", special: "especial", minute: "minuto", hour: "hora" };

/** Ficha resumida de un actor para el LLM (una por tipo de criatura). */
function statblockForLlm(actor) {
  const s = actor.system ?? {};
  const attacks = attackOptions(actor);
  const multi = parseMultiattack(actor);
  const acciones = [];
  if (multi) acciones.push({ id: "MULTI", nombre: "Multiataque", descripcion: multi.text, ejecutable: true });
  for (const a of attacks) {
    acciones.push({
      id: a.itemId, nombre: a.label,
      tipo: a.kind === "save" ? "conjuro o rasgo de salvación" : a.kind === "damage" ? "daño automático" : a.spellLevel > 0 ? "conjuro de ataque" : a.mode === "melee" ? "ataque cuerpo a cuerpo" : "ataque a distancia",
      ...(a.spellLevel > 0 ? { nivel: a.spellLevel } : {}), ...(a.concentration ? { concentracion: true } : {}),
      alcanceFt: a.mode === "melee" ? a.reachFt : `${a.rangeFt}/${a.longFt}`, ataque: a.activity.labels?.toHit ?? null,
      dañoMedio: Math.round(a.avg * 10) / 10, ejecutable: true
    });
  }
  const seen = new Set(attacks.map((a) => a.itemId));
  const conjuros = [], rasgos = [];
  // v1.1.0: áreas y curaciones las usa la IA sola cuando convienen (antes del plan); el LLM puede pedirlas.
  const casts = new Map((aiActions?.castOptions(actor) ?? []).map((o) => [o.itemId, o]));
  for (const it of actor.items) {
    if (seen.has(it.id) || it.id === multi?.featId) continue;
    const acts = [...(it.system?.activities ?? [])];
    const activation = ACTIVATION_ES[acts[0]?.activation?.type] ?? acts[0]?.activation?.type ?? null;
    const uses = it.system?.uses?.max ? `${it.system.uses.value}/${it.system.uses.max}` : null;
    if (it.type === "spell") {
      const co = casts.get(it.id);
      conjuros.push({ id: it.id, nombre: it.name, nivel: it.system.level, activacion: activation, usos: uses, ejecutable: !!co && !co.unavailable,
        ...(co?.area ? { area: `${co.area.shape} ${co.area.sizeFt} ft` } : {}), ...(co?.kind === "heal" ? { curacion: true } : {}), ...(co?.unavailable ? { noDisponible: co.unavailable } : {}) });
    } else if (it.type === "feat") {
      // v1.1.13: los números de la descripción salen de los datos (antes llegaba «CD , cada en un(a) pies»).
      const desc = plainText(V1113.resolveLookups(it.system?.description?.value, { activities: it.system?.activities, name: actor.name, dcOf: (a) => V1113.saveDcOf(a, { actor, item: it }).dc }), 160);
      const co = casts.get(it.id) ?? null;
      const rec = V1113.rechargeOf(it.system?.uses, acts[0]?.uses);
      const datos = co?.kind === "save" ? { salvacion: [...(co.activity.save?.ability ?? [])][0] ?? null, cd: V1113.saveDcOf(co.activity, { actor, item: it }).dc, ...(co.statuses?.length ? { estados: co.statuses } : {}),
        ...(co.avg ? { dañoMedio: Math.round(co.avg * 10) / 10 } : {}) } : {};
      Object.assign(datos, co?.area ? { area: `${co.area.shape} ${co.area.sizeFt} ft` } : {}, rec ? { recarga: `${rec.min}-6` } : {}, co?.requires?.length ? { requiere: co.requires } : {});
      const entry = { id: it.id, nombre: it.name, activacion: activation, usos: uses, ...datos, descripcion: desc, ejecutable: false };
      // v1.1.2 (punto 21): el LLM solo recibe como acciones los rasgos que el módulo sabe ejecutar; el resto, como rasgos.
      const fam = acts.length && aiActions ? aiActions.familyOf(it, acts[0]) : null;
      const usable = fam && !["reactive", "unsupported", "on-death"].includes(fam.family);
      if (acts.length && activation && ["acción", "adicional", "legendaria"].includes(activation) && usable) acciones.push({ ...entry, familia: fam.family, ejecutable: fam.family !== "utility" });
      else rasgos.push({ nombre: it.name, descripcion: desc, ...(fam ? { familia: fam.family } : {}) });
    }
  }
  const espacios = Object.fromEntries(Object.entries(s.spells ?? {})
    .filter(([, v]) => Number(v?.max) > 0).map(([k, v]) => [k, `${v.value}/${v.max}`]));
  return {
    nombre: actor.name, cr: s.details?.cr ?? null, tipo: s.details?.type?.value ?? null,
    pg: s.attributes?.hp?.max ?? null, ca: s.attributes?.ac?.value ?? null, velocidadFt: speedOf(actor),
    inteligencia: s.abilities?.int?.value ?? null, sabiduria: s.abilities?.wis?.value ?? null,
    acciones, conjuros, espaciosDeConjuro: espacios, rasgosYDotes: rasgos
  };
}

/** Petición por región. Guarda en cada token su rotación (flag `rotation`). */
async function planRegion(scene, regionName, tokens) {
  const backends = llmBackends().filter(llmUsable);
  if (!backends.length) return null;
  const turns = Math.max(1, Math.min(10, Number(game.settings.get(MOD, "llmRotationTurns")) || 3));
  const timeoutMs = Math.max(5, Number(game.settings.get(MOD, "llmTimeoutSec")) || 45) * 1000;
  const types = new Map();
  const criaturas = [];
  for (const t of tokens) {
    const k = kindOf(t);
    if (!types.has(k)) types.set(k, { tipo: `T${types.size + 1}`, ficha: statblockForLlm(t.actor) });
    criaturas.push({ id: t.id, nombre: t.name, tipo: types.get(k).tipo });
  }
  const party = partyOf(scene);
  const payload = {
    region: regionName, turnos: turns,
    grupoDeHeroes: { tamaño: party.size, nivelMedio: party.level, pj: scene.tokens.filter(isPC).map((p) => ({ nombre: p.name, ca: p.actor?.system?.attributes?.ac?.value ?? null, pgMax: hpOf(p).max, lanzador: isCaster(p) })) },
    tiposDeCriatura: Object.fromEntries([...types.values()].map((v) => [v.tipo, v.ficha])),
    criaturas,
    instrucciones: `Devuelve ${turns} pasos por criatura (turno 1..${turns}); después se repiten en ciclo. Las acciones con "ejecutable": false (conjuros y rasgos) se pueden elegir, pero el motor las sustituirá por su mejor ataque.`
  };
  const user = JSON.stringify(payload);
  // v1.0.1: los backends en pausa (fallaron hace poco) van al final; si no hay otro, se prueban igualmente.
  // v1.1.8 (#3): los caídos solo se prueban si no hay ninguno disponible (antes se esperaba su plazo de 45 s igualmente).
  const up = backends.filter((b) => !llmPaused(b));
  // v1.1.11 (#8): los que están calentando o fallaron el último calentamiento van detrás de los sanos.
  const lo = V1111.llmBackendOrder((up.length ? up : backends).map((b) => ({ name: b.name, paused: false,
    warmingSinceMs: state.llmWarming?.has(b.name) ? Date.now() - state.llmWarming.get(b.name) : null,
    lastWarmFailMs: state.llmWarmFailAt?.has(b.name) ? Date.now() - state.llmWarmFailAt.get(b.name) : null })));
  const byName = new Map(backends.map((b) => [b.name, b]));
  const ordered = lo.order.map((n) => byName.get(n)).filter(Boolean);
  if (lo.deferred.length) await addEvent({ type: "llm-order", region: regionName, order: lo.order, deferred: lo.deferred });
  // v1.1.2 (punto 23): intercambio completo con el LLM en el log (sin credenciales; 32 KB por entrada; ajuste llmLog).
  const logLlm = (() => { try { return game.settings.get(MOD, "llmLog") !== false; } catch (err) { return true; } })();
  for (const b of ordered) {
    const t0 = Date.now();
    const info = {};
    const llmId = foundry.utils.randomID();
    if (logLlm) {
      const sys = V112.llmLogText(LLM_SYSTEM), usr = V112.llmLogText(user);
      await addEvent({ type: "llm-request", llmId, scene: scene.name, region: regionName, backend: b.name, model: b.model, kind: b.type, url: V112.safeUrl(b.url || LLM_DEFAULT_URL[b.type]),
        params: { timeoutMs: llmTimeoutMs(b, timeoutMs / 1000), noThink: b.noThink !== false, jsonFormat: !state.llmJsonRejected?.has(b.name), turns },
        offered: Object.fromEntries([...types.values()].map((v) => [v.tipo, (v.ficha?.acciones ?? []).map((x) => x.id ?? x.nombre ?? x).slice(0, 20)])),
        system: sys.text, user: usr.text, truncated: sys.truncated || usr.truncated });
    }
    const logResponse = async (extra) => {
      if (!logLlm) return;
      const raw = V112.llmLogText(info.text ?? "");
      await addEvent({ type: "llm-response", llmId, backend: b.name, model: b.model, ms: Date.now() - t0, raw: raw.text, truncated: raw.truncated,
        tokens: info.usage ?? null, repaired: info.repaired ?? null, retriedWithoutNoThink: !!info.retriedWithoutNoThink, ...extra });
    };
    try {
      const text = await llmChat(b, LLM_SYSTEM, user, llmTimeoutMs(b, timeoutMs / 1000), info);
      info.text = text;
      let parsed;
      try { parsed = parseJsonLoose(text); } catch (err) { err.badJson = true; throw err; }
      if (parsed?.__repaired) info.repaired = parsed.__repaired;
      let list = Array.isArray(parsed.criaturas) ? parsed.criaturas : Array.isArray(parsed) ? parsed : [];
      // v1.1.13: todas las criaturas fundidas en un objeto (claves repetidas): se recuperan del texto.
      const merged = V1113.recoverMergedPlans(text, new Set(list.map((c) => String(c?.id))).size);
      if (merged) { list = merged; await addEvent({ type: "llm-merged-recovered", llmId, backend: b.name, criaturas: merged.length }); }
      const updates = [];
      const summary = [];
      for (const t of tokens) {
        const got = list.find((c) => String(c.id) === t.id) ?? list.find((c) => String(c.nombre ?? "") === t.name);
        if (!got || !Array.isArray(got.rotacion) || !got.rotacion.length) { summary.push({ criatura: t.name, ok: false }); continue; }
        // v1.0.2: "MULTI" solo si la criatura tiene multiataque (registro del 28/11: Guard y Swarm of Rats con MULTI);
        // si no, el paso queda sin acción fija (la IA elige su mejor ataque) y se anota en el plan.
        const hasMulti = !!parseMultiattack(t.actor);
        const known = new Set([...(hasMulti ? ["MULTI"] : []), ...t.actor.items.map((i) => i.id)]);
        const steps = got.rotacion.slice(0, 10).map((s, i) => ({
          turno: Number(s.turno) || i + 1,
          accion: known.has(String(s.accion)) ? String(s.accion) : null,
          ...(String(s.accion) === "MULTI" && !hasMulti ? { corregido: "sin multiataque" } : {}),
          accionPedida: String(s.accion ?? ""),
          objetivo: TARGET_PREFS.includes(s.objetivo) ? s.objetivo : "cercano",
          ...(["acercarse", "distancia", "quieto", "flanquear"].includes(s.rol) ? { rol: s.rol } : {}),
          nota: String(s.nota ?? "").slice(0, 80)
        })).sort((x, y) => x.turno - y.turno);
        // v1.1.4 (#21): claves repetidas en un objeto (JSON.parse se queda con la última) o pasos que faltan: se avisa y se
        // rellena con pasos del motor básico (acción libre). El plan de esa criatura no cuenta como completo.
        const missing = V114.llmMissingSteps(new Set(steps.map((x) => x.turno)).size, turns);
        const dupKeys = !merged && V114.llmRepeatedKeys(text);
        if (missing > 0 || dupKeys) {
          const have = new Set(steps.map((x) => x.turno));
          for (let k = 1; k <= turns && steps.length < turns; k++) if (!have.has(k)) steps.push({ turno: k, accion: null, accionPedida: "", objetivo: "cercano", nota: "relleno: motor básico (respuesta incompleta)" });
          steps.sort((x, y) => x.turno - y.turno);
          await addEvent({ type: "llm-bad-shape", llmId, backend: b.name, criatura: t.name, missing, repeatedKeys: dupKeys, note: "pasos rellenados con el motor básico" });
        }
        updates.push({ _id: t.id, [`flags.${MOD}.rotation`]: { steps, backend: b.name, model: b.model, at: new Date().toISOString(), llmId } });
        summary.push({ criatura: t.name, ok: !(missing > 0 || dupKeys), ...(missing > 0 || dupKeys ? { incompleto: missing || "claves repetidas" } : {}), pasos: steps.map((s) => `${s.turno}:${s.accion === "MULTI" ? "MULTI" : t.actor.items.get(s.accion)?.name ?? `?${s.accionPedida}`}→${s.objetivo}`).join(" | "),
          ...(steps.some((s) => s.corregido) ? { corregidos: steps.filter((s) => s.corregido).length } : {}) });
      }
      if (!updates.length) throw new Error("ninguna criatura con rotación válida");
      state.setupInProgress = true;
      try { await scene.updateEmbeddedDocuments("Token", updates, { [MOD]: { setup: true } }); } finally { state.setupInProgress = false; }
      llmMarkDown(b, true);
      await logResponse({ ok: true, parsed: summary });
      await addEvent({ type: "ai-llm-plan", llmId, scene: scene.name, region: regionName, backend: b.name, model: b.model, ms: Date.now() - t0, ok: true, criaturas: summary, promptChars: user.length,
        tokens: info.usage?.completion_tokens ?? null, noThink: info.noThink ?? null, reasoning: info.reasoning ?? null, jsonFormat: info.jsonFormat ?? null, ...(info.repaired ? { repaired: info.repaired } : {}) });
      console.log(`${MOD} | plan del LLM para ${regionName} (${b.name}, ${Date.now() - t0} ms)`);
      console.table(summary);
      return summary;
    } catch (err) {
      // v1.1.0: un JSON mal formado no es un backend caído: no se pausa (antes, 10 minutos sin ese backend).
      if (!err.badJson) llmMarkDown(b, false);
      await logResponse({ ok: false, error: scrub(err.message, b), badJson: !!err.badJson });
      await addEvent({ type: "ai-llm-plan", llmId, scene: scene.name, region: regionName, backend: b.name, model: b.model, ms: Date.now() - t0, ok: false, error: scrub(err.message, b), hint: llmErrorHint(err.message, { url: b.url, pageHttps: globalThis.location?.protocol === "https:" }),
        ...(err.badJson ? { badJson: true, tail: String(info.text ?? "").slice(-200) } : {}) });
    }
  }
  await addEvent({ type: "ai-llm-fallback", scene: scene.name, region: regionName, note: "ningún backend devolvió un plan válido: motor básico" });
  return null;
}

/** Paso de la rotación para el turno n (ciclo). null = sin rotación (motor básico). */
function rotationStep(token, n) {
  const rot = token.getFlag(MOD, "rotation");
  const steps = rot?.steps;
  if (!Array.isArray(steps) || !steps.length) return null;
  return steps[(n - 1) % steps.length];
}

/** Prueba de un backend desde la configuración o la consola. */
async function testLlmBackend(b) {
  const t0 = Date.now();
  const info = {};
  // v1.0.1: el plazo de la prueba es el del backend (o 30 s); devuelve también tokens y si el modelo razonó.
  const text = await llmChat(b, "Responde solo JSON.", JSON.stringify({ opciones: [{ id: "O1", accion: "atacar" }], instruccion: "Elige O1: {\"opcion\":\"O1\",\"motivo\":\"prueba\"}" }), llmTimeoutMs(b, 30), info);
  const parsed = parseJsonLoose(text);
  llmMarkDown(b, true);
  return { ok: parsed.opcion === "O1", ms: Date.now() - t0, respuesta: JSON.stringify(parsed).slice(0, 200), tokens: info.usage?.completion_tokens ?? null,
    reasoning: !!info.reasoning, noThink: !!info.noThink, retriedWithoutNoThink: !!info.retriedWithoutNoThink };
}

/* ----------------------- Ventana de configuración de backends ----------------------- */

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

class LlmConfigApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: `${MOD}-llm-config`,
    tag: "div",
    window: { title: "Mazmorra: backends LLM", resizable: true, icon: "fas fa-robot" },
    position: { width: 900, height: "auto" },
    actions: {
      add: LlmConfigApp.#onAdd,
      remove: LlmConfigApp.#onRemove,
      up: LlmConfigApp.#onUp,
      test: LlmConfigApp.#onTest,
      save: LlmConfigApp.#onSave
    }
  };

  rows = null;

  async _prepareContext() {
    this.rows ??= foundry.utils.deepClone(llmBackends());
    return {};
  }

  async _renderHTML() {
    const isExec = isExecutor();
    const head = `<p style="margin:.25rem 0 .5rem">Estos backends se guardan <b>solo en este navegador</b> (${esc(game.user.name)}).
      ${isExec ? "Este es el navegador ejecutor." : "<b style=\"color:#c33\">Este NO es el navegador ejecutor</b>: configúralos en el de GM-Servidor."}
      Se prueban en orden; si ninguno responde bien, decide el motor básico.</p>`;
    const rows = this.rows.map((b, i) => `
      <tr data-i="${i}">
        <td><input type="checkbox" data-f="enabled" ${b.enabled !== false ? "checked" : ""}></td>
        <td><input type="text" data-f="name" value="${esc(b.name)}" placeholder="Nombre"></td>
        <td><select data-f="type">${Object.entries(LLM_TYPES).map(([k, l]) => `<option value="${k}" ${b.type === k ? "selected" : ""}>${l}</option>`).join("")}</select></td>
        <td><input type="text" data-f="url" value="${esc(b.url)}" placeholder="${esc(LLM_DEFAULT_URL[b.type] ?? "")}"></td>
        <td><input type="text" data-f="model" value="${esc(b.model)}" placeholder="Modelo"></td>
        <td><input type="password" data-f="apiKey" value="${esc(b.apiKey)}" placeholder="API key" autocomplete="off"></td>
        <td style="text-align:center" title="Pide la respuesta sin razonamiento (reasoning_effort: none). Necesario con Qwen3/3.5 y otros modelos que razonan; si el proveedor no lo acepta, se repite sin él."><input type="checkbox" data-f="noThink" ${b.type === "gemini" ? "disabled" : b.noThink !== false ? "checked" : ""}></td>
        <td><input type="number" data-f="timeoutSec" value="${esc(b.timeoutSec ?? "")}" placeholder="${esc(game.settings.get(MOD, "llmTimeoutSec"))}" min="5" max="300" style="width:4.5em" title="Plazo de este backend (s). Vacío = el del ajuste general."></td>
        <td style="white-space:nowrap">
          <button type="button" data-action="test" data-i="${i}" title="Probar"><i class="fas fa-plug"></i></button>
          <button type="button" data-action="up" data-i="${i}" title="Subir"><i class="fas fa-arrow-up"></i></button>
          <button type="button" data-action="remove" data-i="${i}" title="Quitar"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`).join("");
    const el = document.createElement("div");
    el.style.padding = "0.5rem";
    el.innerHTML = `${head}
      <table style="width:100%"><thead><tr><th>Activo</th><th>Nombre</th><th>Tipo</th><th>URL</th><th>Modelo</th><th>API key</th><th>Sin razonar</th><th>Plazo (s)</th><th></th></tr></thead>
      <tbody>${rows || "<tr><td colspan=\"9\"><i>Sin backends: la IA usa el motor básico.</i></td></tr>"}</tbody></table>
      <p style="margin:.5rem 0 0;font-size:90%">Las peticiones salen de este navegador. Con Ollama en otro equipo: <code>OLLAMA_HOST=0.0.0.0</code> y <code>OLLAMA_ORIGINS</code> con la dirección de Foundry (o <code>*</code>); si Foundry va por https, el backend también.</p>
      <div style="display:flex;gap:.5rem;margin-top:.5rem">
        <button type="button" data-action="add"><i class="fas fa-plus"></i> Añadir</button>
        <button type="button" data-action="save"><i class="fas fa-save"></i> Guardar</button>
      </div>`;
    return el;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  #read() {
    for (const tr of this.element?.querySelectorAll("tr[data-i]") ?? []) {
      const b = this.rows[Number(tr.dataset.i)];
      if (!b) continue;
      for (const inp of tr.querySelectorAll("[data-f]")) b[inp.dataset.f] = inp.type === "checkbox" ? inp.checked : inp.value.trim();
    }
  }

  static #onAdd() {
    this.#read();
    this.rows.push({ name: `LLM ${this.rows.length + 1}`, type: "openai_compat", url: "", model: "", apiKey: "", enabled: true });
    this.render();
  }

  static #onRemove(event, target) {
    this.#read();
    this.rows.splice(Number(target.dataset.i), 1);
    this.render();
  }

  static #onUp(event, target) {
    this.#read();
    const i = Number(target.dataset.i);
    if (i > 0) [this.rows[i - 1], this.rows[i]] = [this.rows[i], this.rows[i - 1]];
    this.render();
  }

  static async #onTest(event, target) {
    this.#read();
    const b = this.rows[Number(target.dataset.i)];
    if (!llmUsable({ ...b, enabled: true })) return ui.notifications.warn("Falta el tipo o el modelo.");
    ui.notifications.info(`Probando ${b.name}…`);
    const pageHttps = globalThis.location?.protocol === "https:";
    for (const w of llmConfigWarnings(b, { pageHttps })) ui.notifications.warn(`${b.name}: ${w}.`);
    try {
      const r = await testLlmBackend(b);
      const extra = [r.tokens !== null ? `${r.tokens} tokens` : null, r.reasoning ? "el modelo ha razonado: activa \"Sin razonar\" o usa un modelo sin razonamiento" : null,
        r.retriedWithoutNoThink ? "el proveedor no acepta reasoning_effort: se pide sin él" : null, r.ms > 15000 ? "lento para la partida: revisa el modelo o la GPU" : null].filter(Boolean).join("; ");
      ui.notifications[r.ok && !r.reasoning ? "info" : "warn"](`${b.name}: ${r.ok ? "OK" : "responde, pero no eligió O1"} (${r.ms} ms${extra ? `; ${extra}` : ""}) ${r.respuesta}`, { permanent: !r.ok || r.reasoning });
    } catch (err) {
      const hint = llmErrorHint(err.message, { url: b.url, pageHttps });
      ui.notifications.error(`${b.name}: ${err.message}${hint ? ` — ${hint}` : ""}`, { permanent: !!hint });
    }
  }

  static async #onSave() {
    this.#read();
    const clean = this.rows.filter((b) => b.name || b.model).map((b) => ({
      name: b.name || b.model, type: LLM_TYPES[b.type] ? b.type : "openai_compat", url: b.url ?? "", model: b.model ?? "", apiKey: b.apiKey ?? "", enabled: b.enabled !== false,
      noThink: b.noThink !== false, timeoutSec: Number(b.timeoutSec) > 0 ? Math.min(300, Math.max(5, Number(b.timeoutSec))) : null
    }));
    await game.settings.set(MOD, "llmBackends", clean);
    state.llmDown?.clear?.();
    ui.notifications.info(`${clean.length} backend(s) guardados en este navegador.`);
    // v1.0.1: avisos de configuración (modelo con URL, http con Foundry en https…).
    const pageHttps = globalThis.location?.protocol === "https:";
    for (const b of clean) for (const w of llmConfigWarnings(b, { pageHttps })) ui.notifications.warn(`${b.name}: ${w}.`, { permanent: true });
    if (state.executor) addEvent({ type: "llm-config", backends: clean.map((b) => ({ name: b.name, type: b.type, model: b.model, url: b.url || "(por defecto)", enabled: b.enabled, key: b.apiKey ? "sí" : "no" })) });
  }
}

/* ======================= Daño de los jugadores a los NPC ======================= */

// Ataque de un PJ: guarda si impactó a cada objetivo marcado. Daño de un PJ: lo aplica solo si ese ataque impactó.
async function onPcRollMessage(msg) {
  const d = V1115.cardData(msg); // v1.1.15: dnd5e 5.3 (flags) y 6.x (system)
  const type = V113.rollKindOf(msg).type; // v1.1.3 (#11): dnd5e 5.3.3 (flags) y 6.x (tipo de mensaje)
  if (type !== "attack" && type !== "damage" && type !== "healing") return;
  const actor = msg.speakerActor ?? ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
  if (!actor || actor.type !== "character" || !actor.hasPlayerOwner) return;
  if (!dungeonSceneOfActor(actor, game.scenes, "onPcRollMessage")) return; // v1.1.6 (#1)
  const mode = game.settings.get(MOD, "playerDamageMode");
  if (mode === "off") return;
  const actUuid = d.activity?.uuid ?? d.item?.uuid ?? "?";
  let targets = d.targets;
  // v0.7.0: con Midi-QOL, Midi resuelve el impacto, el daño y las salvaciones del jugador: aplicarlo aquí lo duplicaría.
  // Solo se gasta Hostigar (maestría) al atacar; las maestrías las envía el cliente al terminar el uso de Midi.
  if (combatApi?.useMidi()) {
    if (type === "attack") {
      const sp = msg.speaker ?? {};
      const aTok = game.scenes.get(sp.scene)?.tokens.get(sp.token) ?? null;
      if (aTok?.getFlag(MOD, "vex")) await aTok.unsetFlag(MOD, "vex").catch(() => {});
    }
    await addEvent({ type: `pc-${type}`, pc: actor.name, via: "midi", note: "lo resuelve Midi-QOL", targets: targets.map((t) => t.name) });
    return;
  }
  if (!targets.length && !(msg.rolls ?? []).some((r) => ["healing", "temphp"].includes(r.options?.type))) { // una curación sin objetivo es para uno mismo
    await addEvent({ type: `pc-${type}`, pc: actor.name, note: "sin objetivo marcado" });
    await ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${actor.name}: marca un objetivo (tecla T) antes de tirar para que se aplique el daño.</i></p>`, whisper: game.users.filter((u) => actor.testUserPermission(u, "OWNER")).map((u) => u.id) });
    return;
  }
  if (type === "attack") {
    const roll = msg.rolls?.[0];
    if (!roll) return;
    const sp = msg.speaker ?? {};
    const scn = game.scenes.get(sp.scene);
    const aTok = scn?.tokens.get(sp.token) ?? null;
    const resolved = []; // v0.7.0: [{ token, hit }] para las maestrías
    const hitAt = Date.now();
    const actDoc = await fromUuid(d.activity?.uuid ?? "").catch(() => null);
    targets = v1121?.limitTargets(actDoc, targets, { pc: actor.name }) ?? targets; // v1.1.21 (#8): un ataque, un objetivo
    const strike = aTok ? await v1121?.strike(msg, actor, aTok, actDoc).catch((err) => { addEvent({ type: "error", where: "zephyr", msg: err.message }); return null; }) : null; // v1.1.21 (#7)
    const meleeAtk = (actDoc?.attack?.type?.value ?? "melee") === "melee";
    for (const t of targets) {
      const ac = t.ac ?? null;
      let hit = !roll.isFumble && (roll.isCritical || (ac !== null && roll.total >= ac));
      // v0.5.0: estados del atacante y del objetivo (lo que el diálogo propuso) y crítico automático a 5 ft.
      const tDoc = await fromUuid(t.uuid).catch(() => null);
      const tAct = tDoc instanceof Actor ? tDoc : tDoc?.actor ?? null;
      const tTok = (tDoc instanceof Actor ? null : scn?.tokens.get(tDoc?.id)) ?? tAct?.token ?? scn?.tokens.find((x) => x.actor?.id === tAct?.id) ?? null;
      // v1.1.19 (H): marcas (Marca del cazador, Maleficio) que ya llevaba el objetivo al atacarle. Una puesta después no cuenta.
      const marks = hit && aTok && tTok && !isPC(tTok) ? [...(v1119?.marksOn(actor, tTok) ?? [])] : [];
      // v1.1.21 (#5): lleva una marca de este PJ, pero no cuenta: queda escrito por qué.
      if (hit && !marks.length && tTok && !isPC(tTok)) { const dead = v114?.deadMark(actor, tTok); if (dead) await addEvent({ type: "pc-mark-skip", pc: actor.name, target: t.name, ...dead }); }
      if (strike && tTok && !isPC(tTok)) marks.push(strike);
      // v1.1.15 (T1): Resistencia mágica superior: los ataques de conjuro siempre fallan.
      const immune = hit && !!tAct && !!creature?.spellMisses(tAct, actDoc);
      if (immune) { hit = false; if (tTok) state.parried.set(`${actor.id}|${tTok.id}`, Date.now()); await say(scn, `<p><i>${esc(t.name)} es inmune a los ataques de conjuro: ${esc(actor.name)} falla.</i></p>`).catch(() => {}); }
      // v1.1.0 (punto 9): reacción defensiva del hostil (Parada, Escudo…) si convierte el impacto en fallo.
      if (hit && !roll.isCritical && tTok && ac !== null) {
        const def = await npcDefend(scn, tTok, { total: roll.total, ac, crit: !!roll.isCritical, melee: meleeAtk, attacker: aTok ?? { name: actor.name } }).catch(() => null);
        if (def) { hit = false; state.parried.set(`${actor.id}|${tTok.id}`, Date.now()); }
      }
      const cm = aTok && tTok ? combinedMods(scn, aTok, tTok) : null;
      if (cm) applyRangedEdge(cm, scn, aTok, tTok, actDoc, msg.system?.mode ?? roll.options?.attackMode ?? null); // v1.1.17
      const autoCrit = hit && !roll.isCritical && !!cm?.autoCrit;
      state.pcAttacks.set(`${actUuid}|${t.uuid}`, { hit, crit: !!roll.isCritical || autoCrit, autoCrit, at: Date.now(), used: false, total: roll.total, ac, marks });
      // v0.7.0: último ataque del PJ a ese objetivo (para el daño extra tirado aparte: Hex, Marca del cazador…).
      { const cbx = aTok ? game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === aTok.id)) : null;
        state.pcLastAttack.set(`${actor.id}|${t.uuid}`, { id: msg.id, hit, crit: !!roll.isCritical || autoCrit, at: Date.now(), actUuid, turnKey: cbx ? turnKey(cbx) : null }); // v1.1.4 (#6)
        // v1.1.19 (#2): todos los ataques del turno, para los daños extra.
        const hk = `${actor.id}|${t.uuid}`; state.pcTurnHits ??= new Map();
        state.pcTurnHits.set(hk, V1119.rememberHit(state.pcTurnHits.get(hk), { id: msg.id, hit, crit: hit && (!!roll.isCritical || autoCrit), at: hitAt, turnKey: cbx ? turnKey(cbx) : null, total: roll.total, ac })); }
      if (tTok) resolved.push({ token: tTok, hit, target: t, crit: !!roll.isCritical || autoCrit });
      const am = roll.options?.advantageMode;
      const advMode = roll.hasAdvantage || am === 1 ? "ventaja" : roll.hasDisadvantage || am === -1 ? "desventaja" : "normal";
      await addEvent({ type: "pc-attack", pc: actor.name, target: t.name, total: roll.total, ac, hit, crit: !!roll.isCritical, autoCrit, advMode, expected: cm?.advMode ?? null, conditions: cm?.why ?? [], formula: roll.formula });
    }
    // v1.1.1 (punto 1): ataques contra objetivos marcados (se gastan las marcas y caducan las duraciones isAttacked).
    if (v111 && aTok) for (const r of resolved) await v111.onAttackResolved({ attacker: aTok, target: r.token, hit: r.hit, actionType: actDoc?.getActionType?.(d.mode) ?? null }).catch(() => {});
    // v0.7.0: maestrías de arma (Derribar, Debilitar, Hostigar, Ralentizar, Empujar, Rozar…) y fin de Hostigar.
    if (combatApi && aTok) {
      const activity = await fromUuid(d.activity?.uuid ?? "").catch(() => null);
      await combatApi.pcAttackResolved({ scene: scn, attackerToken: aTok, actor, activity, roll, results: resolved })
        .catch((err) => addEvent({ type: "error", where: "pcAttackResolved", msg: err.message }));
    }
    // v1.1.15: efectos de la actividad al impactar (antes los ponía Midi) y aviso al jugador: si impacta, su navegador tira el
    // daño. La decisión es del ejecutor, que ya ha contado Parada y las demás reacciones.
    if (listOf(actDoc?.effects).length) for (const r of resolved) if (r.hit && isAlive(r.token)) {
      const effs = await pcUse.effectsOn(actDoc, r.token.actor, { why: `${actor.name}: ${actDoc.item?.name ?? actDoc.name}` });
      if (effs.length) await addEvent({ type: "pc-effects", pc: actor.name, item: actDoc.item?.name ?? null, results: [`${r.token.name}: ${effs.join(", ")}`] });
    }
    if (actDoc?.item) for (const r of resolved) if (r.hit && isAlive(r.token)) await v1120?.noOpportunityAfterHit(r.token, actDoc.item, actor.name).catch((err) => addEvent({ type: "error", where: "no-opportunity", msg: err.message })); // v1.1.20
    const author = msg.author?.id ?? msg.user?.id ?? null;
    if (author) ext.net?.push("dg.pc-attack", { userIds: [author], activityUuid: d.activity?.uuid ?? null, messageId: msg.id, total: roll.total, crit: resolved.some((r) => r.hit && r.crit),
      hits: resolved.filter((r) => r.hit).map((r) => r.target), attackMode: msg.system?.mode ?? roll.options?.attackMode ?? null, ability: msg.system?.ability ?? null, ammunition: msg.system?.ammunition ?? null });
    return;
  }
  // Daño
  // v0.4.3: una parte con total negativo (p. ej. modificador −100) curaba al aplicar el daño. Se recorta a 0.
  const parts = (msg.rolls ?? []).filter((r) => r.options?.type !== "healing");
  const formulas = parts.map((r) => `${r.formula} = ${r.total}`);
  const damages = parts.map((r) => ({ value: Math.max(0, Number(r.total) || 0), type: r.options?.type, properties: new Set(r.options?.properties ?? []) }));
  // v1.1.15 (T4): un PJ debilitado (Aliento debilitador) resta un dado a cada tirada de daño.
  const weak = damages.some((x) => x.value > 0) ? await creature?.weakenDamage(actor) : null;
  if (weak?.n) {
    let left = weak.n;
    for (const x of damages) { const k = Math.min(left, x.value); x.value -= k; left -= k; }
    await addEvent({ type: "pc-weakened", pc: actor.name, effect: weak.name, formula: weak.formula, minus: weak.n });
    await say(dungeonSceneOfActor(actor, game.scenes, "weakened"), `<p><i>${esc(actor.name)} está debilitado: −${weak.n} al daño (${esc(weak.formula)}).</i></p>`).catch(() => {});
  }
  const raw = damages.reduce((s, x) => s + x.value, 0);
  // v0.5.0 (decisión del 13/10/2026): daño de una actividad de salvación (conjuro del jugador). El ejecutor tira la
  // salvación de cada NPC marcado y aplica el daño completo, la mitad o nada según el conjuro. Solo el daño: los estados
  // que imponga el conjuro, más adelante.
  const saveAct = d.activity?.type === "save"
    ? (await fromUuid(d.activity.uuid).catch(() => null))
      ?? (await fromUuid(d.item?.uuid).catch(() => null))?.system?.activities?.get?.(d.activity.id) ?? null
    : null;
  if (d.activity?.type === "save" && !saveAct) await addEvent({ type: "error", where: "pc-save", msg: `no encuentro la actividad ${d.activity.uuid}` });
  // v0.7.0 (plan B): curación a otro PJ marcado (poción administrada, Curar heridas…). La propia la aplica el jugador
  // desde la tarjeta (es su ficha); la de un aliado no puede, así que la aplica el ejecutor.
  const heals = (msg.rolls ?? []).filter((r) => r.options?.type === "healing" || r.options?.type === "temphp");
  if (heals.length && game.settings.get(MOD, "pcHealAllies")) {
    const selfTok = tokensOfActor(actor)[0] ?? null;
    const healAct = d.activity?.uuid ? await fromUuid(d.activity.uuid).catch(() => null) : null;
    await applyAllyHealing(msg, actor, V1115.healTargets({ targets, self: { uuid: selfTok?.uuid ?? actor.uuid, name: actor.name }, affects: healAct?.target?.affects?.type ?? null }), heals);
  }
  if (!parts.length) return;
  // v0.7.0: tipo de la actividad del daño (para el daño extra o directo sin tirada de ataque).
  const dmgActivity = d.activity?.uuid ? await fromUuid(d.activity.uuid).catch(() => null) : null;
  // v1.1.21 (#8): el daño va a quien se atacó, aunque haya más marcados.
  if (dmgActivity?.type === "attack") targets = v1121?.limitTargets(dmgActivity, targets.map((t) => ({ t, atk: state.pcAttacks.get(`${actUuid}|${t.uuid}`) })).sort((a, b) => Number(!!b.atk && !b.atk.used) - Number(!!a.atk && !a.atk.used)).map((x) => x.t), { pc: actor.name, what: "daño" }) ?? targets;
  const pushes = []; // v1.1.17 (#7): los que fallan la salvación de un conjuro que empuja; se mueven al final
  try {
  for (const t of targets) {
    const doc = await fromUuid(t.uuid).catch(() => null);
    const tActor = doc instanceof Actor ? doc : doc?.actor ?? null;
    const tToken = (doc?.documentName === "Token" ? doc : null) ?? tActor?.token ?? tActor?.getActiveTokens?.(false, true)?.[0] ?? null;
    // v1.1.15: un PJ dentro del área de otro también salva y recibe el daño.
    if (tActor?.type === "character" && saveAct?.target?.template?.type) {
      const key = `${msg.id}|${t.uuid}`;
      const pcTok = tToken ?? tokensOfActor(tActor)[0] ?? null;
      if (!state.saveSeen.has(key) && pcTok && raw > 0) { state.saveSeen.add(key); if (await pcUse.saveDamageOnPc(saveAct, actor, { actor: tActor, token: pcTok }, damages, formulas) === false) pushes.push({ act: saveAct, token: pcTok }); }
      continue;
    }
    if (!tActor || tActor.type === "character") { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: "objetivo no es un NPC" }); continue; }
    const inEncounter = tToken && game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken.id));
    if (!inEncounter) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: "fuera de un encuentro de la mazmorra" }); continue; }
    if (saveAct && mode !== "off") {
      await applySaveDamage(msg, actor, saveAct, tActor, tToken, t, damages, raw, formulas, pushes);
      continue;
    }
    const key = `${actUuid}|${t.uuid}`;
    const atk = state.pcAttacks.get(key);
    // v0.7.0: daño sin tirada de ataque propia (Hex, Marca del cazador, Castigo divino tirados aparte, o el daño de
    // Booming Blade al moverse): si hay un ataque reciente del PJ a ese objetivo, va con él (solo si impactó; si fue
    // crítico, se duplican sus dados). Si no, una actividad de solo daño se aplica como daño directo.
    let extraDice = null, bonusWhy = null, riderEntry = null;
    if (mode === "hit" && !atk) {
      const last = state.pcLastAttack.get(`${actor.id}|${t.uuid}`) ?? null;
      // v1.1.4 (#6, #27): daños acompañantes (tabla, nombre o texto): solo con un impacto del mismo turno; una vez por turno
      // los que lo dicen. El dado de Finta nunca se aplica suelto (va al siguiente impacto).
      {
        const dItem = dmgActivity?.item ?? dmgActivity?.parent?.parent ?? (d.item?.uuid ? await fromUuid(d.item.uuid).catch(() => null) : null);
        const idn = dItem?.system?.identifier ?? "", oname = dItem?.flags?.babele?.originalName ?? "";
        const man = V114.maneuverRuleOf({ identifier: idn, name: dItem?.name ?? "", originalName: oname });
        if (man?.addDie === "damage-next-hit") { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: `${dItem?.name ?? "Finta"}: el dado se suma al siguiente impacto` }); continue; }
        const rr = dItem ? V114.riderDamageRule({ identifier: idn, name: dItem.name, originalName: oname, text: `${dItem.flags?.babele?.originalPayload?.description ?? ""} ${dItem.system?.description?.value ?? ""}`, itemType: dItem.type }) : null;
        if (rr && game.settings.get(MOD, "riderDamageNeedsHit") !== false) {
          const cbx = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken?.id)) ?? null;
          const tkNow = cbx ? turnKey(cbx) : null;
          state.riderUsed ??= new Set();
          const uk = `${tkNow}|${actor.id}|${rr.id ?? dItem.id}`;
          // v1.1.4 (#29): Hex y Marca del cazador solo con su concentración viva (por identificador: puede haber dos objetos).
          const concs = actor.effects.filter((e) => e.statuses?.has?.("concentrating")).map((e) => { const m = String(e.origin ?? "").match(/Item\.([^.]+)/); const it = m ? actor.items.get(m[1]) : null; return { identifier: it?.system?.identifier ?? "", originItemId: it?.id ?? null }; });
          const markActive = !rr.needsMark || V114.markConcentrationAlive({ concentrations: concs, identifier: idn, itemId: dItem.id });
          if (rr.needsMark) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, item: dItem.name, why: "se suma solo en cada impacto", formulas }); continue; } // v1.1.19 (H)
          const pk = V1119.pickHit(state.pcTurnHits?.get(`${actor.id}|${t.uuid}`) ?? [], { ruleId: rr.id ?? dItem.id, turnKey: tkNow }); // v1.1.19 (#2)
          const dec4 = rr.oncePerTurn && state.riderUsed.has(uk) ? { action: "ignore", why: "ya usado este turno" } : pk.entry ? { action: "apply" } : { action: pk.code === "none" ? "wait" : "ignore", why: pk.why };
          if (dec4.action !== "apply") {
            await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, item: dItem.name, why: dec4.action === "wait" ? "sin ataque acertado este turno" : dec4.why, formulas });
            await say(tToken?.parent, `<p><i>${esc(actor.name)}: ${esc(dItem.name)} no se aplica (${esc(dec4.action === "wait" ? "sin ataque acertado este turno" : dec4.why)}).</i></p>`);
            continue;
          }
          if (rr.oncePerTurn) state.riderUsed.add(uk);
          pk.entry.used.add(rr.id ?? dItem.id);
          riderEntry = pk.entry;
        }
      }
      const usedKey = `${actUuid}|${(riderEntry ?? last)?.id}`;
      const dec = riderEntry ? { action: "apply", crit: riderEntry.crit, why: `daño extra del ataque ${riderEntry.crit ? "crítico " : ""}que impactó` } : bonusDamageDecision(last, { activityType: dmgActivity?.type ?? d.activity?.type ?? null, used: state.bonusUsed.has(usedKey) });
      if (dec.action === "ignore") { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: dec.why }); continue; }
      bonusWhy = dec.why;
      if (dec.action === "apply") {
        state.bonusUsed.add(usedKey);
        const rolledCrit = parts.some((r) => r.isCritical || r.options?.isCritical);
        if (dec.crit && !rolledCrit) extraDice = critExtraFormula(parts.flatMap((r) => (r.dice ?? []).map((x) => ({ number: x.number, faces: x.faces }))));
      }
    } else if (mode === "hit") {
      if (atk.used) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: "daño ya aplicado para ese ataque" }); continue; }
      if (!atk.hit) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: `el ataque falló (${atk.total} vs CA ${atk.ac})` }); continue; }
      if (Date.now() - atk.at > 5 * 60 * 1000) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: "ataque de hace más de 5 min" }); continue; }
      atk.used = true;
    }
    const before = tActor.system?.attributes?.hp?.value ?? null;
    if ((before !== null && before <= 0) || tActor.statuses?.has("dead")) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: "el objetivo ya está derrotado", formulas }); continue; }
    if (raw <= 0) { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: t.name, why: `daño total ${raw} (≤ 0)`, formulas }); continue; }
    let toApply = damages, extra = 0;
    if (extraDice) {
      // Crítico del ataque al que acompaña: los mismos dados otra vez, del tipo de la primera parte.
      const xr = await new Roll(extraDice).evaluate();
      extra = Math.max(0, xr.total);
      toApply = [...damages, { value: extra, type: damages[0]?.type, properties: damages[0]?.properties ?? new Set() }];
    }
    // v1.1.19 (H): Marca del cazador y Maleficio, en el mismo golpe. Solo si el ataque impactó con la marca ya puesta.
    const marked = atk?.hit && atk.marks?.length && dmgActivity?.type === "attack" ? await v1119.rollMarks(actor, atk.marks, atk.crit) : [];
    if (marked.length) toApply = [...toApply, ...marked.map(({ text, ...x }) => x)];
    await tActor.applyDamage(toApply, { dgCritical: !!atk?.crit || parts.some((r) => r.isCritical || r.options?.isCritical) });
    await creature?.settle(tActor); // v1.1.15 (P1): Fortaleza de no muerto
    const after = tActor.system?.attributes?.hp?.value ?? null;
    state.counters.pcDamage += 1;
    const critRolled = parts.some((r) => r.isCritical || r.options?.isCritical);
    await addEvent({ type: "pc-damage-applied", pc: actor.name, target: t.name, raw, formulas, hpBefore: before, hpAfter: after, mode, crit: critRolled, autoCritExpected: !!atk?.autoCrit,
      ...(bonusWhy ? { linked: bonusWhy } : {}), ...(extraDice ? { critExtra: `${extraDice} = ${extra}` } : {}),
      ...(atk?.autoCrit && !critRolled ? { warning: "se esperaba crítico automático y el daño no es crítico" } : {}) });
    if (tToken && dmgActivity?.type === "attack" && dmgActivity.item?.type === "weapon") await v1120?.weaponTotal(actor, tToken, raw + extra + marked.reduce((n, x) => n + (Number(x.value) || 0), 0)); // v1.1.20: Booming Blade
    if (bonusWhy) await say(tToken?.parent, `<p><i>${actor.name}: ${bonusWhy} → ${raw + extra} de daño a ${t.name}${extraDice ? ` (crítico: +${extraDice} = ${extra})` : ""}.</i></p>`);
    if (marked.length) {
      await addEvent({ type: "pc-mark-damage", pc: actor.name, target: t.name, marks: marked.map((x) => `${x.text} ${x.type}`), crit: !!atk.crit, hpBefore: before, hpAfter: after });
      await say(tToken?.parent, `<p><i>${esc(actor.name)} contra ${esc(t.name)}: ${marked.map((x) => `<b>+${x.value}</b> (${esc(x.text)})`).join(", ")}.</i></p>`);
    }
    if (after !== null && after <= 0) await markDefeated(tToken);
    else if (atk?.hit && tToken && dmgActivity?.item && V1119.itemPushFeet(describeItem(dmgActivity.item))) {
      // v1.1.19 (Anillo del carnero, usuario 21/12): si impacta, el objetivo se desplaza 5 ft.
      const from = tokensOfActor(actor)[0], ft = V1119.itemPushFeet(describeItem(dmgActivity.item)), gridFt = Number(tToken.parent?.grid?.distance) || 5;
      if (from && isAlive(tToken)) {
        const r = await pushToken(tToken.parent, from, tToken, Math.max(1, Math.round(ft / gridFt))).catch(() => ({ cells: 0, why: "error" }));
        await addEvent({ type: "pc-push", pc: actor.name, target: t.name, spell: dmgActivity.item.name, ft, moved: r.cells * gridFt, why: r.why });
        await say(tToken.parent, `<p><i>${esc(dmgActivity.item.name)} empuja a ${esc(t.name)}: ${r.cells ? `${r.cells * gridFt} ft` : `no se mueve (${esc(r.why)})`}.</i></p>`);
      }
    }
    // v1.1.19 (#8): Látigo de espinas. No se espera la respuesta: la cola de tiradas sigue.
    else if (atk?.hit && tToken && dmgActivity?.item) v1119.offerPull({ actor, item: dmgActivity.item, target: tToken }).catch((err) => addEvent({ type: "error", where: "pc-pull", msg: err.message }));
    // v1.1.19 (#9, decisión L): golpe de escudo de Shield Master. Tampoco se espera.
    if (atk?.hit && tToken && !(after !== null && after <= 0) && dmgActivity?.item?.type === "weapon") v1119.offerShieldBash({ actor, item: dmgActivity.item, target: tToken }).catch((err) => addEvent({ type: "error", where: "pc-shield-bash", msg: err.message }));
    if (tToken) { (state.pcDamageAt ??= new Map()).set(tToken.id, Date.now()); (state.pcDamageHp ??= new Map()).set(tToken.id, { before, after, at: Date.now() }); } // v1.1.16 (#5), v1.1.17 (#17)
    for (const c of game.combats) if (c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken?.id)) await checkCombatEnd(c, "daño-jugador");
  }
  } finally { if (pushes.length) await pushAll(actor, pushes).catch((err) => addEvent({ type: "error", where: "pc-push", msg: err.message })); }
}

/**
 * v1.1.21 (#10): Ataque furtivo de Cauldron. Su actividad no trae daño (lo ponía su macro): el navegador ha encontrado el impacto y pide
 * aquí el daño. Se comprueba otra vez: impacto resuelto de este turno contra ese objetivo y una vez por turno.
 */
async function pcSneak(user, data) {
  const actor = await fromUuid(data.actorUuid ?? "").catch(() => null), tok = await fromUuid(data.targetUuid ?? "").catch(() => null);
  const item = actor?.items?.get?.(String(data.itemId ?? ""));
  if (!actor || actor.type !== "character" || !actor.testUserPermission?.(user, "OWNER") || item?.system?.identifier !== "sneak-attack" || !tok?.actor || isPC(tok)) return { ok: false, why: "petición no válida" };
  const c = game.combats.find((x) => x.getFlag(MOD, "encounter") && x.combatants.some((y) => y.tokenId === tok.id));
  if (!c || combatClosing(c)) return { ok: false, why: "fuera de un encuentro de la mazmorra" };
  await Promise.race([state.pcResolving.get(actor.id) ?? null, new Promise((r) => setTimeout(r, 5000))]);
  const tk = turnKey(c), uk = `${tk}|${actor.id}|sneak-attack`;
  const drop = async (why) => { await addEvent({ type: "pc-damage-ignored", pc: actor.name, target: tok.name, item: item.name, why }); return { ok: false, why }; };
  if (state.riderUsed?.has(uk)) return drop("ya usado este turno");
  const es = [tok.uuid, tok.actor.uuid].flatMap((u) => state.pcTurnHits?.get(`${actor.id}|${u}`) ?? []);
  const pk = V1119.pickHit(es, { ruleId: "sneak-attack", turnKey: tk });
  if (!pk.entry) return drop(pk.why ?? "sin ataque acertado este turno");
  if (!isAlive(tok)) return drop("el objetivo ya está derrotado");
  const formula = v1121.sneakFormula(actor, { crit: !!pk.entry.crit, combat: c });
  if (!formula) return drop("no encuentro los dados en la ficha");
  (state.riderUsed ??= new Set()).add(uk);
  pk.entry.used.add("sneak-attack");
  const roll = await new Roll(formula).evaluate(), before = hpOf(tok).value;
  const type = ["piercing", "slashing", "bludgeoning"].includes(data.damageType) ? data.damageType : "piercing";
  await tok.actor.applyDamage([{ value: Math.max(0, roll.total), type, properties: new Set() }], { dgCritical: !!pk.entry.crit });
  await creature?.settle(tok.actor);
  const after = hpOf(tok).value;
  state.counters.pcDamage += 1;
  await addEvent({ type: "pc-damage-applied", pc: actor.name, target: tok.name, item: item.name, raw: roll.total, formulas: [`${formula} = ${roll.total}`], hpBefore: before, hpAfter: after, crit: !!pk.entry.crit, linked: "Ataque furtivo (regla del módulo)" });
  await say(tok.parent, `<p><i>${esc(actor.name)}: <b>${esc(item.name)}</b> → <b>${roll.total}</b> de daño a ${esc(tok.name)} (${esc(formula)}${pk.entry.crit ? ", crítico" : ""}).</i></p>`);
  (state.pcDamageAt ??= new Map()).set(tok.id, Date.now());
  (state.pcDamageHp ??= new Map()).set(tok.id, { before, after, at: Date.now() });
  if (after !== null && after <= 0) await markDefeated(tok);
  await checkCombatEnd(c, "daño-jugador");
  return { ok: true, total: roll.total };
}

/** v1.1.17 (#7): empuje de un conjuro al fallar la salvación (Ola atronadora). Primero el más lejano, para que no se estorben. */
async function pushAll(actor, pushes) {
  const from = tokensOfActor(actor)[0];
  if (!from) return;
  const scene = from.parent, gridFt = Number(scene.grid?.distance) || 5;
  for (const { act, token } of pushes.sort((a, b) => tokenDistFt(scene, from, b.token) - tokenDistFt(scene, from, a.token))) {
    const ft = V1117.pushFeet(describeItem(act.item).text);
    if (!ft || token.parent?.id !== scene.id || !isAlive(token)) continue;
    const r = await pushToken(scene, from, token, Math.max(1, Math.round(ft / gridFt)));
    await addEvent({ type: "pc-push", pc: actor.name, target: token.name, spell: act.item?.name ?? null, ft, moved: r.cells * gridFt, why: r.why });
    await say(scene, `<p><i>${esc(act.item?.name ?? "El conjuro")} empuja a ${esc(token.name)}: ${r.cells ? `${r.cells * gridFt} ft` : `no se mueve (${esc(r.why)})`}.</i></p>`);
  }
}

// Salvación del NPC contra el conjuro del jugador. Varias características posibles → la mejor para el NPC.
// Paralizado, Aturdido, Inconsciente o Petrificado: falla sola las de Fue y Des (reglas 2024).
async function npcSave(tActor, tToken, act) {
  const abilities = [...(act.save?.ability ?? [])].filter(Boolean);
  const bonus = (a) => Number(tActor.system?.abilities?.[a]?.save?.value ?? tActor.system?.abilities?.[a]?.save ?? tActor.system?.abilities?.[a]?.mod) || 0;
  const ability = abilities.sort((a, b) => bonus(b) - bonus(a))[0] ?? "dex";
  const { dc } = V1113.saveDcOf(act); // v1.1.13
  const who = tToken ?? { actor: tActor };
  const auto = ["str", "dex"].includes(ability) ? SAVE_AUTOFAIL_STR_DEX.find((s) => hasStatus(who, s)) : null;
  if (auto) return { ability, dc, total: null, success: false, auto: `falla automática (${STATUS_ES[auto]})` };
  // v0.5.1: apretándose → desventaja en las salvaciones de Destreza.
  const squeezeDis = ability === "dex" && isSqueezing(tToken);
  const flags = combatApi?.useMidi?.() ? null : V1115.midiSaveEdge(tActor.flags?.["midi-qol"], ability); // v1.1.15
  const res = await tActor.rollSavingThrow({ ability, target: dc ?? undefined, dgMagic: !!creature?.isMagical(act), ...(flags?.advantage ? { advantage: true } : {}), ...(squeezeDis || flags?.disadvantage ? { disadvantage: true } : {}) }, { configure: false }, { create: true });
  if (tToken?.parent) await v111?.fire?.(tToken.parent, { type: "save", tokenId: tToken.id }).catch(() => {}); // efectos que duran hasta su próxima salvación
  const roll = Array.isArray(res) ? res[0] : res;
  const total = roll?.total ?? null;
  let success = dc !== null && total !== null && total >= dc;
  // v1.1.0 (punto 9): Resistencia legendaria (no en trucos de solo daño).
  let legendary = false;
  if (!success && await legendaryResistance(tActor, tToken, act, { ability, total, dc })) { success = true; legendary = true; }
  return { ability, dc, total, formula: roll?.formula ?? null, success, legendary,
    advMode: roll?.hasAdvantage ? "ventaja" : roll?.hasDisadvantage ? "desventaja" : "normal" };
}

/* ======================= v1.1.0 – Bloque B: reacciones, legendarias, ataques de oportunidad ======================= */

const reactionKey = (combatId, tokenId) => `${combatId}|${tokenId}`;
/** ¿Le queda la reacción a este combatiente en esta ronda? (se recupera al empezar su turno). */
function reactionFree(combat, tokenId) { return !!combat && !state.reactionUsed?.has(reactionKey(combat.id, tokenId)); }
function spendReaction(combat, tokenId) { (state.reactionUsed ??= new Set()).add(reactionKey(combat.id, tokenId)); }
const canReact = (t) => !!t?.actor && isAlive(t) && !INCAP.some((st) => t.actor?.statuses?.has?.(st)) && !reactionBlockOf(t).noReactions;
/**
 * v1.1.19 (#23, Elian Gris 19/12): efectos que quitan los ataques de oportunidad (Shocking Grasp 2024) o todas las reacciones
 * (2014). Por el efecto (nombre, estados, cambios) y el texto del conjuro que lo puso. → { noOpportunity, noReactions, why }
 */
function reactionBlockOf(t) {
  for (const e of listOf(t?.actor?.effects)) {
    if (e.disabled) continue;
    let src = null;
    try { src = e.origin ? fromUuidSync(String(e.origin).replace(/\.ActiveEffect\..*$/, "")) : null; } catch (err) { src = null; }
    const b = V1119.reactionBlock({ name: e.name, statuses: [...(e.statuses ?? [])], changes: listOf(e.changes ?? e.system?.changes), sourceText: describeItem(src?.documentName === "Item" ? src : null).text });
    if (b.noOpportunity || b.noReactions) return { ...b, why: e.name };
  }
  return { noOpportunity: false, noReactions: false, why: null };
}

/** Punto 9: Resistencia legendaria de un hostil (system.resources.legres). */
async function legendaryResistance(tActor, tToken, act, info = {}) {
  if (!S1("npcReactions", true) || isPC(tToken ?? { actor: tActor })) return false;
  const lr = tActor.system?.resources?.legres;
  const left = Number(lr?.value ?? (Number(lr?.max) - Number(lr?.spent || 0))) || 0;
  const level = act?.item?.type === "spell" ? Number(act.item.system?.level) || 0 : null;
  if (!useLegendaryResistance({ failed: true, left, spellLevel: level, effects: listOf(act?.effects).length })) return false;
  const upd = "spent" in (lr ?? {}) ? { "system.resources.legres.spent": (Number(lr.spent) || 0) + 1 } : { "system.resources.legres.value": left - 1 };
  await tActor.update(upd).catch(() => {});
  await addEvent({ type: "ai-reaction", npc: tActor.name, kind: "resistencia-legendaria", spell: act?.item?.name ?? null, ...info, left: left - 1 });
  const sc = tToken?.parent;
  if (sc) await say(sc, `<p><i>${esc(tActor.name)} usa una Resistencia legendaria: supera la salvación (${left - 1} le quedan).</i></p>`).catch(() => {});
  return true;
}

/**
 * Punto 9: reacción defensiva de un hostil (Parada, Escudo…) contra el ataque de un PJ que impactaría (plan B).
 * Devuelve { use, bonus, name } si la usa (el ataque falla) o null.
 */
async function npcDefend(scene, tTok, { total, ac, crit, melee, attacker }) {
  if (!S1("npcReactions", true) || !aiActions || !tTok || isPC(tTok)) return null;
  const combat = ourCombat(scene.id);
  if (!combat?.started || !reactionFree(combat, tTok.id) || !canReact(tTok)) return null;
  const opts = aiActions.defenseOptions(tTok.actor);
  const d = defenseDecision({ hit: true, crit, total, ac, melee, options: opts });
  if (!d) return null;
  const o = opts.find((x) => x.id === d.use);
  await aiActions.payCost(tTok.actor, o, o.spellLevel || 0).catch(() => {});
  spendReaction(combat, tTok.id);
  await addEvent({ type: "ai-reaction", npc: tTok.name, kind: "defensa", reaction: o.name, bonus: d.bonus, total, ac, attacker: attacker?.name ?? null });
  await say(scene, `<p>${esc(tTok.name)} usa <b>${esc(o.name)}</b> (+${d.bonus} a la CA): el ataque de ${esc(attacker?.name ?? "su enemigo")} falla (${total} contra CA ${ac + d.bonus}).</p>`);
  return { ...d, name: o.name };
}

/**
 * Punto 10: acciones legendarias. Justo después del turno de otra criatura, cada hostil con acciones legendarias que le
 * queden usa una (la de más valor que tenga objetivo sin moverse). Se recuperan al empezar su turno.
 */
async function legendaryAfterTurn(combat, prevCbtId) {
  if (!S1("npcLegendary", true) || !aiActions) return;
  const scene = sceneOfCombat(combat);
  if (!scene) return;
  for (const c of combat.combatants) {
    if (c.id === prevCbtId || c.hasPlayerOwner || combatClosing(combat)) continue;
    const tok = scene.tokens.get(c.tokenId);
    const actor = tok?.actor;
    const la = actor?.system?.resources?.legact;
    if (!la || !(Number(la.max) > 0) || !canReact(tok) || tok.hidden || c.hidden) continue;
    const left = Number(la.value ?? (Number(la.max) - Number(la.spent || 0))) || 0;
    if (left <= 0) continue;
    const pcs = scene.tokens.filter((t) => isPC(t) && combat.combatants.some((x) => x.tokenId === t.id));
    const g = gridInfo(scene);
    if (!g.ok) continue;
    const walls = moveWalls(scene, tok.level ?? null);
    const opts = [];
    for (const item of actor.items) {
      for (const a of listOf(item.system?.activities)) {
        if (a.activation?.type !== "legendary" || !["attack", "save", "damage"].includes(a.type)) continue;
        const cost = legendaryCost(a);
        const r = item.system?.range ?? {};
        const pick = a.type === "attack"
          ? { activity: a, item, itemId: item.id, name: item.name, label: `${item.name} (legendaria)`, kind: "attack", avg: avgDamage(a),
            mode: (a.attack?.type?.value ?? "melee") === "ranged" ? "ranged" : "melee", reachFt: Number(r.reach) || 5, rangeFt: Number(r.value) || 5, longFt: Number(r.long) || Number(r.value) || 5 }
          : { ...(aiActions.castOptions(actor).find((o) => o.activity?.id === a.id) ?? {}), kind: a.type, activity: a, item, name: item.name, label: `${item.name} (legendaria)`, cost: null };
        if (!pick.activity) continue;
        const tgt = pick.kind === "attack" ? targetForAttack(scene, g, tok, pick, null, pcs, walls)
          : (() => { const p = pcs.filter((x) => isAlive(x) && !x.hidden && canSee(scene, tok, x).seen && tokenDistFt(scene, tok, x) <= (pick.rangeFt || 5) + 0.01)
            .sort((x, y) => tokenDistFt(scene, tok, x) - tokenDistFt(scene, tok, y))[0]; return p ? { token: p } : null; })();
        opts.push({ id: a.id, cost, value: optionValue({ avg: pick.avg || avgDamage(a), kind: pick.kind === "attack" ? "attack" : "save" }), ready: !!tgt, pick, tgt });
      }
    }
    const best = pickLegendary(opts, left);
    if (!best) continue;
    const upd = "spent" in la ? { "system.resources.legact.spent": (Number(la.spent) || 0) + best.cost } : { "system.resources.legact.value": left - best.cost };
    await actor.update(upd).catch(() => {});
    await addEvent({ type: "ai-legendary", npc: tok.name, action: best.pick.label, cost: best.cost, left: left - best.cost, target: best.tgt.token.name, after: combat.combatants.get(prevCbtId)?.name ?? null });
    if (best.pick.kind === "attack") await doAttack(scene, tok, best.tgt.token, best.pick, { disadvantage: best.tgt.disadvantage, why: best.tgt.why });
    else await aiActions.cast(scene, tok, [best.tgt.token], best.pick, { reason: "acción legendaria" });
    if (await checkCombatEnd(combat, "legendaria")) return;
  }
}

/** Al empezar su turno, el hostil recupera las acciones legendarias y la reacción. */
async function npcTurnStartRecover(combat, cbt) {
  state.reactionUsed?.delete(reactionKey(combat.id, cbt.tokenId));
  const actor = cbt.token?.actor ?? cbt.actor;
  await rollRecharges(combat, cbt, actor).catch((err) => addEvent({ type: "error", where: "recharge", npc: cbt.name, msg: err.message })); // v1.1.13
  await regenerateAtTurnStart(combat, cbt, actor).catch((err) => addEvent({ type: "error", where: "regeneration", npc: cbt.name, msg: err.message })); // v1.1.14
  const la = actor?.system?.resources?.legact;
  if (la && Number(la.max) > 0) {
    const upd = "spent" in la ? (Number(la.spent) ? { "system.resources.legact.spent": 0 } : null) : (Number(la.value) < Number(la.max) ? { "system.resources.legact.value": Number(la.max) } : null);
    if (upd) await actor.update(upd).catch(() => {});
  }
}

/** Alcance cuerpo a cuerpo de un PJ (10 ft con un arma con alcance equipada; si no, 5). */
function pcReachFt(t) {
  const has = (it, k) => !!(it.system?.properties?.has?.(k) || (Array.isArray(it.system?.properties) && it.system.properties.includes(k)));
  return listOf(t.actor?.items).some((it) => it.type === "weapon" && it.system?.equipped && has(it, "rch")) ? 10 : 5;
}

/** Mejor ataque cuerpo a cuerpo de un hostil (para el ataque de oportunidad). */
function bestMeleePick(actor) {
  return attackOptions(actor).find((a) => a.kind === "attack" && a.mode === "melee" && !a.spellLevel) ?? null;
}

/**
 * Punto 8 (hostil → PJ): un PJ se ha movido (en el ejecutor, al recibir updateToken). Cada hostil del combate que lo
 * tenía a su alcance, lo ve, tiene la reacción y el PJ salió de su alcance le hace un ataque de oportunidad. El
 * teletransporte no provoca. Simplificación: el movimiento del PJ ya ha ocurrido (no se interrumpe).
 */
function teleportPending(combat, doc, from) {
  const cbt = combat.combatants.find((c) => c.tokenId === doc.id), eco = cbt?.getFlag?.(MOD, "economy"), g = gridInfo(doc.parent);
  if (eco?.turnKey !== turnKey(combat) || !g.ok) return false;
  // v1.1.21 (#1): el lanzamiento cubre todos sus movimientos durante unos segundos, contados desde donde se lanzó.
  const tp = eco.teleport;
  if (tp?.ft && Number.isFinite(tp.x) && (!tp.movedAt || Date.now() - tp.movedAt < V1121.TELEPORT_WINDOW_MS + 2000)) {
    const o = { c: Math.round(tp.x / g.size), r: Math.round(tp.y / g.size) };
    if (cellDistFt(o, cellOf(doc, g), g) <= Number(tp.ft) + 0.01) {
      if (!tp.movedAt) setTimeout(() => { const now = cbt.getFlag?.(MOD, "economy"); if (now?.turnKey === eco.turnKey && now.teleport?.ft && !now.teleport.movedAt) cbt.setFlag(MOD, "economy", { ...now, teleportFt: 0, teleport: { ...now.teleport, movedAt: Date.now() } })?.catch?.(() => {}); }, 1500);
      return true;
    }
  }
  if (!(Number(eco?.teleportFt) > 0)) return false;
  const a = { c: Math.round(from.x / g.size), r: Math.round(from.y / g.size) };
  if (cellDistFt(a, cellOf(doc, g), g) > Number(eco.teleportFt) + 0.01) return false;
  // Si el navegador del jugador no lo gasta, se gasta aquí: el siguiente movimiento es a pie.
  setTimeout(() => { const now = cbt.getFlag?.(MOD, "economy"); if (Number(now?.teleportFt) > 0 && now.turnKey === eco.turnKey) cbt.setFlag(MOD, "economy", { ...now, teleportFt: 0 })?.catch?.(() => {}); }, 1500);
  return true;
}

async function oaAgainstPc(doc, from, options) {
  if (!S1("oaNpcToPc", true) || !state.executor || isSetup(options)) return;
  const scene = doc.parent;
  const combat = ourCombat(scene?.id);
  if (!combat?.started || !combat.combatants.some((c) => c.tokenId === doc.id)) return;
  const mv = options?.movement?.[doc.id];
  const acts = [...(mv?.waypoints ?? []).map((w) => w?.action), mv?.method].filter(Boolean);
  if (acts.some((a) => ["teleport", "blink", "displace"].includes(a))) return;
  // v1.1.2 (punto 27): movimiento tras un teletransporte (Paso brumoso) marcado por el cliente del PJ: no provoca.
  // v1.1.17 (#3): o con el permiso del conjuro aún sin gastar (lo mueve una animación, y la acción no llega hasta aquí).
  const tele = options?.[MOD]?.teleport ? "teletransporte" : teleportPending(combat, doc, from) ? "teletransporte (permiso del conjuro)" : null;
  if (tele) { await addEvent({ type: "ai-oa-skip", target: doc.name, why: tele }); return; }
  if (combatApi?.pcDisengaged?.(doc)) return;
  { const why = v1121?.noProvoke(doc); if (why) { await addEvent({ type: "ai-oa-skip", target: doc.name, why }); return; } } // v1.1.21 (#7): Golpe de céfiro
  const g = gridInfo(scene);
  if (!g.ok) return;
  const a = { c: Math.round(from.x / g.size), r: Math.round(from.y / g.size) };
  const b = cellOf(doc, g);
  const path = straightCells(a, b);
  for (const c of combat.combatants) {
    const h = scene.tokens.get(c.tokenId);
    if (!h || isPC(h) || h.hidden || c.hidden || !canReact(h) || !reactionFree(combat, h.id)) continue;
    { const rb = reactionBlockOf(h); if (rb.noOpportunity) { await addEvent({ type: "ai-oa-skip", npc: h.name, target: doc.name, why: `no puede hacer ataques de oportunidad (${rb.why})` }); continue; } } // v1.1.19 (#23)
    const pick = bestMeleePick(h.actor);
    if (!pick) continue;
    const reach = Number(pick.reachFt) || 5;
    const hc = bodyCells(h, g);
    const i = oaExitIndex(path, (cell) => Math.min(...hc.map((m) => cellDistFt(m, cell, g))), reach);
    if (i < 0) continue;
    if (!canSee(scene, h, doc).seen) continue;
    // v1.1.4 (#26): misma regla de alcance que el ataque normal: sin muro entre las casillas y con el desnivel.
    { const rr = oaReach(scene, g, h, path[Math.max(0, i - 1)] ?? a, doc, reach);
      if (!rr.ok) { await addEvent({ type: "ai-oa-skip", npc: h.name, target: doc.name, why: "fuera de alcance real (muro o desnivel)", reach: rr.reach }); continue; } }
    spendReaction(combat, h.id);
    // v1.1.2 (punto 9): el camino del PJ y la casilla donde sale del alcance, en el log y en el chat.
    const exit = path[i] ?? null;
    await addEvent({ type: "ai-oa", npc: h.name, target: doc.name, from: a, to: b, reach, moveAction: acts[0] ?? null, moveMethod: mv?.method ?? null, grant: combat.combatants.find((x) => x.tokenId === doc.id)?.getFlag?.(MOD, "economy")?.teleport ?? null, // v1.1.21
      path: path.map(cellXY), exitCell: exit ? cellXY(exit) : null, exitIndex: i });
    await say(scene, `<p><i>${esc(h.name)} aprovecha que ${esc(doc.name)} se aleja: ataque de oportunidad${exit ? ` (al salir de su alcance en ${exit.c},${exit.r})` : ""}.</i></p>`);
    await doAttack(scene, h, doc, pick, {});
    if (!isAlive(doc) || await checkCombatEnd(combat, "oportunidad")) return;
  }
}

/** v1.1.16 (#5): espera a que el ejecutor aplique (o descarte) un daño de un PJ a este token posterior a `since`. Con plazo. */
async function pcDamageSettled(token, since, maxMs = 5000) {
  const until = Date.now() + maxMs;
  while (Date.now() < until && isAlive(token) && !((state.pcDamageAt?.get(token.id) ?? 0) >= since)) await new Promise((r) => setTimeout(r, 25));
}

/**
 * Punto 8 (PJ → hostil, decisión del usuario: se pregunta al jugador con 30 s): mueve al hostil por el camino y, si sale
 * del alcance de un PJ con la reacción libre, se para ahí y se pregunta al jugador. Si ataca, se espera a que el daño se
 * aplique (o al plazo) y el hostil sigue si sigue en pie. Devuelve el resultado de moveWithRetry.
 */
async function moveWithOa(scene, token, cells, g, ctx = {}) {
  const combat = ctx.combat;
  // v1.1.14 (#2): Vuelo rasante (si se mueve volando) y Ágil: alejarse no provoca.
  if (combat && !ctx.noOa && cells.length > 1) {
    const trait = V1114.noProvokeTrait(listOf(token.actor?.items).map((i) => ({ name: i.name, identifier: i.system?.identifier })), moveActionOf(token.actor));
    if (trait) { ctx = { ...ctx, noOa: true }; await addEvent({ type: "ai-no-provoke", npc: token.name, trait }); }
  }
  // v1.1.1: un hostil que usó Retirarse (acción de utilidad, punto 27) no provoca en este turno.
  if (!S1("oaPcToNpc", true) || !combat || cells.length < 2 || ctx.noOa || token.getFlag?.(MOD, "disengagedTurn") === turnKey(combat)) return moveWithRetry(scene, token, cells, g, ctx);
  // v1.1.1 (punto 6, logs D y F): se pregunta a TODOS los PJ de cuyo alcance sale, no solo al primero. El camino se recorre
  // por tramos: en cada punto de salida se para y se pregunta a los PJ que salen ahí, en paralelo y con un solo plazo.
  const asked = new Set();
  let rest = cells;
  let lastMove = { ok: true, via: "oportunidad", ms: 0 };
  for (let guard = 0; guard < 8; guard++) {
    const pcs = scene.tokens.filter((t) => isPC(t) && !asked.has(t.id) && combat.combatants.some((c) => c.tokenId === t.id) && canReact(t) && reactionFree(combat, t.id) && !t.hidden);
    // v1.1.4 (#26): solo provoca si el PJ podría atacarle desde su casilla (sin muro ni desnivel fuera de alcance).
    const exits = pcs.map((pc) => { const i = oaExitIndex(rest, (cell) => distToCells(cell, footprint(pc, g), g), pcReachFt(pc));
      return { pcId: pc.id, i: i >= 0 && !oaReach(scene, g, pc, rest[Math.max(0, i - 1)], token, pcReachFt(pc)).ok ? -1 : i }; });
    const groups = V111.oaExitGroups(exits);
    if (!groups.length || !combatApi?.prompts) return rest.length < 2 ? lastMove : moveWithRetry(scene, token, rest, g, ctx);
    const grp = groups[0];
    // Hasta la última casilla dentro del alcance.
    if (grp.i > 0) {
      lastMove = await moveWithRetry(scene, token, rest.slice(0, grp.i + 1), g, ctx);
      if (!lastMove.ok) return lastMove;
    }
    const sec = Math.max(5, Number(S1("oaPromptSec", 30)) || 30);
    extendAiDeadline(combat.id, (sec + 30) * 1000);
    const answers = await Promise.all(grp.pcIds.map(async (id) => {
      const pc = scene.tokens.get(id);
      asked.add(id);
      const user = ownerOf(pc.actor);
      const weapons = listOf(pc.actor?.items).filter((it) => it.type === "weapon" && it.system?.equipped && listOf(it.system?.activities).some((a) => a.type === "attack" && (a.attack?.type?.value ?? "melee") === "melee"));
      // v1.1.4 (#24): con War Caster, también los conjuros de una acción y un solo objetivo (Reactive Spell, 2024).
      const spells = warCasterSpells(pc.actor);
      const buttons = [...(weapons.length ? weapons.slice(0, 3).map((w) => ({ id: `atacar:${w.id}`, label: `Atacar con ${w.name}` })) : [{ id: "atacar", label: "Atacar" }]),
        ...spells.map((sp) => ({ id: `conjuro:${sp.id}`, label: `Lanzar ${sp.name}` })), { id: "no", label: "No" }];
      const ans = user ? await combatApi.prompts.ask({ userId: user.id, kind: "oa", title: "Ataque de oportunidad", timeoutMs: sec * 1000,
        html: `<p><b>${esc(token.name)}</b> sale de tu alcance (${esc(pc.name)}).</p><p>¿Gastas tu reacción en un ataque de oportunidad? El ataque se hace solo con el arma que elijas.</p>`,
        buttons, data: { targetUuid: token.uuid, pcUuid: pc.actor.uuid } }) : { answered: false };
      const attack = !!ans.answered && /^(atacar|conjuro)/.test(String(ans.button ?? ""));
      const viaSpell = String(ans.button ?? "").startsWith("conjuro");
      let res = null;
      const t0 = Date.now();
      if (attack) {
        spendReaction(combat, pc.id);
        // v1.1.1 (puntos 2 y 9): el cliente del jugador lanza el ataque y responde con el resultado; se espera a ese
        // resultado (no a que cambien los PG), con 20 s como red de seguridad.
        res = await combatApi.waitOaResult?.(ans.id, 20000) ?? null;
      }
      await addEvent({ type: "pc-oa-ask", pc: pc.name, npc: token.name, user: user?.name ?? null, answered: !!ans.answered, button: ans.button ?? null, ms: ans.ms ?? 0, offered: buttons.map((b) => b.id),
        waitMs: attack ? Date.now() - t0 : 0, result: res ? { hit: res.hit ?? null, total: res.total ?? null, error: res.error ?? null, timeout: !!res.timeout } : null, group: grp.pcIds.length });
      // v1.1.16 (#5, log del 16/12 18:32:38): el resultado llega antes que el daño; sin esperarlo, un hostil ya muerto seguía su turno.
      if (attack && res && !res.timeout && res.hit !== false && res.damage !== 0) await pcDamageSettled(token, t0, res.damage > 0 ? 5000 : 3000);
      if (attack && res && !res.timeout && res.hit) oaHitsOn.set(token.id, (oaHitsOn.get(token.id) ?? 0) + 1); // v1.1.8 (#11)
      if (attack && res && !res.timeout) await addEvent({ type: "pc-oa-attack", pc: pc.name, npc: token.name, item: res.item ?? null, total: res.total ?? null, hit: res.hit ?? null, error: res.error ?? null, ms: Date.now() - t0, ...(viaSpell ? { via: "war-caster" } : {}) });
      return attack;
    }));
    if (answers.some(Boolean) && !isAlive(token)) return { ok: true, via: "derribado en la oportunidad", ms: 0 };
    rest = rest.slice(grp.i);
    if (rest.length < 2) return lastMove;
  }
  return moveWithRetry(scene, token, rest, g, ctx);
}
/**
 * v1.1.7 (backlog 1.1.7 #24, decisión del usuario 08/12): reacción al recibir daño en el plan B. Pregunta al jugador por sus
 * reacciones válidas (Hellish Rebuke…) si le queda la reacción; si elige una, su cliente la lanza contra el atacante
 * (prompt "reaction", combat/index.mjs) y se gasta la reacción.
 */
async function planBDamageReaction({ scene, attacker, target }) {
  const combat = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === target.id)) ?? null;
  if (!combat || !combatApi?.prompts) return;
  const actor = target.actor;
  const free = aiActions?.freeSlots?.(actor) ?? {};
  const items = listOf(actor?.items).filter((i) => ["spell", "feat"].includes(i.type)).map((i) => {
    const a = listOf(i.system?.activities)[0] ?? null;
    const lv = Number(i.system?.level) || 0;
    const uses = i.system?.uses;
    return { id: i.id, name: i.name, type: i.type, activation: a?.activation?.type ?? i.system?.activation?.type ?? "", identifier: i.system?.identifier ?? "", text: textOfItem(i), level: lv,
      slotFree: i.type !== "spell" || lv === 0 || Object.entries(free).some(([l, n]) => Number(l) >= lv && Number(n) > 0),
      usesLeft: uses && Number(uses.max) > 0 ? Number(uses.max) - (Number(uses.spent) || 0) : null };
  });
  const options = V117.planBReactions(items.filter((i) => !V1111.reactionOf({ type: i.type, identifier: i.identifier, name: i.name })), { reactionFree: reactionFree(combat, target.id), damaged: true, conscious: (Number(hpOf(target).value) || 0) > 0 });
  if (!options.length) return;
  const user = ownerOf(actor);
  if (!user?.active) return;
  const sec = Math.max(5, Number(S1("oaPromptSec", 30)) || 30);
  extendAiDeadline(combat.id, (sec + 30) * 1000);
  const buttons = [...options.map((o) => ({ id: `reaccion:${o.id}`, label: `${o.name} contra ${attacker.name}` })), { id: "no", label: "No" }];
  const ans = await combatApi.prompts.ask({ userId: user.id, kind: "reaction", title: "Reacción", timeoutMs: Math.min(20, sec) * 1000,
    html: `<p><b>${esc(attacker.name)}</b> te ha dañado (${esc(target.name)}).</p><p>¿Usas tu reacción?</p>`,
    buttons, data: { targetUuid: attacker.uuid, pcUuid: actor.uuid } });
  const chosen = ans.answered && String(ans.button ?? "").startsWith("reaccion") ? options.find((o) => `reaccion:${o.id}` === ans.button) : null;
  let res = null;
  if (chosen) {
    spendReaction(combat, target.id);
    res = await combatApi.waitOaResult?.(ans.id, 25000) ?? null;
  }
  await addEvent({ type: "pc-reaction", via: "módulo", pc: target.name, npc: attacker.name, offered: options.map((o) => o.name), answered: !!ans.answered, chosen: chosen?.name ?? null,
    result: res ? { hit: res.hit ?? null, total: res.total ?? null, error: res.error ?? null, timeout: !!res.timeout } : null });
}

/** v1.1.4 (#24): conjuros que un PJ con War Caster puede lanzar como ataque de oportunidad (máximo 3). */
function warCasterSpells(actor) {
  const items = listOf(actor?.items);
  const has = items.some((i) => i.type === "feat" && (i.system?.identifier === "war-caster" || /war caster|lanzador de guerra|reactive spell/i.test(`${i.name} ${i.flags?.babele?.originalPayload?.name ?? ""}`)));
  if (!has) return [];
  const free = aiActions?.freeSlots?.(actor) ?? {};
  const prepared = (i) => Number(i.system?.level) === 0 || !!(i.system?.prepared ?? i.system?.preparation?.prepared) || ["always", "pact", "innate", "atwill"].includes(i.system?.method ?? i.system?.preparation?.mode);
  // v1.1.7 (backlog 1.1.7 #23, feedback del 05/12): los trucos de hoja (Booming Blade, Green-Flame Blade) son válidos: se
  // lanzan con una acción y su ataque va contra una sola criatura (2024, Reactive Spell). Antes los descartaba el filtro
  // (alcance personal, sin actividad de ataque) y la lista se cortaba en 3. Ahora van primero y sin límite.
  const level = Number(actor?.system?.details?.level) || 1;
  const out = items.filter((i) => i.type === "spell" && prepared(i)).map((i) => {
    const lv = Number(i.system?.level) || 0;
    if (lv === 0 && V114.bladeCantripOf({ identifier: i.system?.identifier ?? "", text: textOfItem(i), level })) return { item: i, blade: true, level: 0, name: i.name };
    const a = listOf(i.system?.activities).find((x) => ["attack", "save", "damage"].includes(x.type));
    if (!a) return null;
    const ok = V114.warCasterSpellOk({ activation: a.activation?.type ?? i.system?.activation?.type ?? "", targetCount: Number(a.target?.affects?.count) || 1, hasArea: !!(a.target?.template?.type),
      targetType: a.target?.affects?.type ?? "creature", level: lv, slotFree: Object.entries(free).some(([l, n]) => Number(l) >= lv && Number(n) > 0) });
    return ok ? { item: i, blade: false, level: lv, name: i.name } : null;
  }).filter(Boolean);
  return V117.warCasterOrder(out).map((x) => x.item);
}
const textOfItem = (i) => `${i?.flags?.babele?.originalPayload?.system?.description?.value ?? ""} ${i?.system?.description?.value ?? ""}`;

/**
 * v1.1.4 (#26): ¿el que reacciona (reactor) alcanza a quien se mueve (mover) cuando este está en `moverCell`? Muros de
 * movimiento entre los dos y desnivel (elevación) contra el alcance (la distancia en el plano ya la mira oaExitIndex).
 */
function oaReach(scene, g, reactor, moverCell, mover, reachFt = 5) {
  try {
    const mc = moverCell ?? cellOf(mover, g);
    const wall = wallsBlock(scene, "move", tokenCenter(reactor, scene), cellCenter(mc, g), reactor.level ?? null).blocked;
    const dz = Math.abs((Number(reactor.elevation) || 0) - (Number(mover.elevation) || 0));
    const flat = Math.min(...bodyCells(reactor, g).map((m) => cellDistFt(m, mc, g)));
    const ok = V114.oaReachOk({ flatFt: Math.min(reachFt, flat), dzFt: dz, reachFt, wallBlocked: wall });
    return { ok, reach: { ft: reachFt, flat: Math.round(flat), dz, wall } };
  } catch (err) { return { ok: true, reach: null }; }
}
const stillMyTurnAny = (combat) => !!game.combats.get(combat.id) && !combatClosing(combat);
function ownerOf(actor) {
  return game.users.find((u) => !u.isGM && u.active && (u.character?.id ?? u.character) === actor?.id && actor?.testUserPermission?.(u, "OWNER"))
    ?? game.users.find((u) => !u.isGM && u.active && actor?.testUserPermission?.(u, "OWNER")) ?? null;
}

/** v1.1.19 (#1): daño a un PJ que no viene de un ataque ni de un conjuro de la IA (veneno añadido, adherirse, área de otro PJ): también se ofrece reaccionar. */
async function pcDamagedElsewhere(actor, before, after, raw, crit) {
  await onPcDamaged(actor, before, after, raw, crit);
  const tok = tokensOfActor(actor).find((t) => inDungeon(t.parent)) ?? null;
  if (tok && Number(before) > Number(after)) await v1111?.afterDamaged({ scene: tok.parent, attacker: null, target: tok, before, after, via: "otro" }).catch((err) => addEvent({ type: "error", where: "v1111-elsewhere", msg: err.message }));
}

/** v1.1.15: uso de una actividad de un PJ sin tirada de ataque (combat/pc-use.mjs). */
const pcUse = initPcUse({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), hpOf: (t) => hpOf(t), npcSave: (a, t, x) => npcSave(a, t, x),
  onPcDamaged: (...a) => pcDamagedElsewhere(...a), tokensOfActor: (a) => tokensOfActor(a), combatApi: () => combatApi, v111: () => v111, sceneOfActor: (a) => dungeonSceneOfActor(a, game.scenes), isDungeon: (sc) => inInstance(sc),
  inEncounter: (t) => game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t.id)), S: (k, d) => S1(k, d), pushAll: (a, list) => pushAll(a, list) });

async function applySaveDamage(msg, pcActor, act, tActor, tToken, t, damages, raw, formulas, pushes = []) {
  const key = `${msg.id}|${t.uuid}`;
  if (state.saveSeen.has(key)) { await addEvent({ type: "pc-damage-ignored", pc: pcActor.name, target: t.name, why: "daño de ese conjuro ya aplicado" }); return; }
  state.saveSeen.add(key);
  const before = tActor.system?.attributes?.hp?.value ?? null;
  if ((before !== null && before <= 0) || tActor.statuses?.has("dead")) { await addEvent({ type: "pc-damage-ignored", pc: pcActor.name, target: t.name, why: "el objetivo ya está derrotado", formulas }); return; }
  if (raw <= 0) { await addEvent({ type: "pc-damage-ignored", pc: pcActor.name, target: t.name, why: `daño total ${raw} (≤ 0)`, formulas }); return; }
  // v1.1.19: Enjambre reunido. La ficha junta su daño con la salvación de mover al objetivo; la regla no da salvación contra el daño.
  const swarm = V1119.isGatheredSwarm(describeItem(act.item));
  if (swarm) {
    const cbx = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken?.id)) ?? null, tk = cbx ? turnKey(cbx) : null, uk = `${tk}|${pcActor.id}|gathered-swarm`;
    state.riderUsed ??= new Set();
    const pk = V1119.pickHit(state.pcTurnHits?.get(`${pcActor.id}|${t.uuid}`) ?? [], { ruleId: "gathered-swarm", turnKey: tk });
    const why = state.riderUsed.has(uk) ? "ya usado este turno" : pk.why;
    if (why) { await addEvent({ type: "pc-damage-ignored", pc: pcActor.name, target: t.name, item: act.item?.name ?? null, why, formulas }); await say(tToken?.parent, `<p><i>${esc(pcActor.name)}: ${esc(act.item?.name)} no se aplica (${esc(why)}).</i></p>`); return; }
    state.riderUsed.add(uk); pk.entry.used.add("gathered-swarm");
  }
  const sv = swarm ? { success: false, auto: "sin salvación", ability: "str", dc: null, total: null } : await npcSave(tActor, tToken, act);
  const onSave = act.damage?.onSave ?? "half";
  const mult = CR.saveMultiplier({ success: sv.success, onSave, ability: sv.ability, evasion: !!creature?.evades(tToken) }); // v1.1.15 (T1): Evasión
  const abil = CONFIG.DND5E?.abilities?.[sv.ability]?.abbreviation ?? sv.ability;
  const saveTxt = sv.auto ? sv.auto : `${sv.total} vs CD ${sv.dc ?? "?"}: ${sv.success ? "salva" : "falla"}`;
  const spell = act.item?.name ?? "conjuro";
  if (mult === 0) {
    await addEvent({ type: "pc-save-damage", pc: pcActor.name, target: t.name, spell, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success, auto: sv.auto ?? null, advMode: sv.advMode ?? null, onSave, multiplier: 0, raw, applied: 0, formulas, hpBefore: before, hpAfter: before });
    await say(tToken?.parent, `<p><b>${t.name}</b> (salvación de ${abil}, ${saveTxt}) no recibe daño de ${spell}.</p>`);
    return;
  }
  await tActor.applyDamage(damages, { multiplier: mult });
  await creature?.settle(tActor); // v1.1.15 (P1)
  const after = tActor.system?.attributes?.hp?.value ?? null;
  state.counters.pcDamage += 1;
  if (tToken) (state.pcDamageHp ??= new Map()).set(tToken.id, { before, after, at: Date.now() }); // v1.1.17 (#17)
  await addEvent({ type: "pc-save-damage", pc: pcActor.name, target: t.name, spell, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success, auto: sv.auto ?? null, advMode: sv.advMode ?? null, onSave, multiplier: mult, raw, applied: before !== null && after !== null ? before - after : null, formulas, hpBefore: before, hpAfter: after });
  await say(tToken?.parent, `<p><b>${t.name}</b> (salvación de ${abil}, ${saveTxt}) recibe ${mult === 1 ? "todo el daño" : "la mitad del daño"} de ${spell}: ${before} → ${after} PG.</p>`);
  // v0.7.0 (plan B): efectos de la actividad (con la salvación fallada, o los marcados "también si salva").
  if (combatApi && game.settings.get(MOD, "pcSaveEffects") && after > 0) {
    const effs = await pcUse.effectsOn(act, tActor, { success: sv.success, why: `${pcActor.name}: ${spell}` }); // v1.1.17 (#11): con el vínculo a la concentración
    if (effs.length) await say(tToken?.parent, `<p><i>${t.name}: ${effs.join(", ")}.</i></p>`);
  }
  if (!sv.success && after > 0 && tToken) pushes.push({ act, token: tToken }); // v1.1.17 (#7)
  // v1.1.19 (#25, Gumersindo 18/12): si salva, decirlo, para que no parezca que el empujón falla.
  else if (sv.success && after > 0 && tToken && V1117.pushFeet(describeItem(act.item).text)) await say(tToken.parent, `<p><i>${esc(V1119.pushSkippedText(t.name, "save"))}</i></p>`);
  if (after !== null && after <= 0 && tToken) await markDefeated(tToken);
  for (const c of game.combats) if (c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken?.id)) await checkCombatEnd(c, "daño-jugador");
}

// v0.7.0 (plan B): curación de un PJ a otro PJ marcado. Solo a quien el que cura no controla (lo suyo lo aplica él).
async function applyAllyHealing(msg, actor, targets, heals) {
  const heal = heals.filter((r) => r.options?.type === "healing").reduce((s, r) => s + Math.max(0, Number(r.total) || 0), 0);
  const temp = heals.filter((r) => r.options?.type === "temphp").reduce((s, r) => s + Math.max(0, Number(r.total) || 0), 0);
  const key = `heal|${msg.id}`;
  if (state.saveSeen.has(key)) return;
  state.saveSeen.add(key);
  for (const t of targets) {
    const doc = await fromUuid(t.uuid).catch(() => null);
    const tActor = doc instanceof Actor ? doc : doc?.actor ?? null;
    if (!tActor || tActor.type !== "character") continue;
    if (isDeadActor(tActor)) { await addEvent({ type: "pc-heal-skipped", pc: actor.name, target: t.name, why: "muerto" }); continue; }
    const before = Number(tActor.system?.attributes?.hp?.value) || 0;
    const parts = [];
    if (heal > 0) parts.push({ value: heal, type: "healing", properties: new Set() });
    if (temp > 0) parts.push({ value: temp, type: "temphp", properties: new Set() });
    if (!parts.length) continue;
    await tActor.applyDamage(parts);
    await msg.setFlag?.(MOD, "applied", true)?.catch?.(() => {}); // la bandeja de la tarjeta ya no la aplica otra vez
    const after = Number(tActor.system?.attributes?.hp?.value) || 0;
    await addEvent({ type: "pc-heal-applied", pc: actor.name, target: t.name, heal, temp, hpBefore: before, hpAfter: after });
    const tTok = tokensOfActor(tActor)[0] ?? null;
    await say(tTok?.parent ?? null, `<p><i>${actor.name} cura a <b>${t.name}</b>: ${heal ? `+${heal} PG` : ""}${heal && temp ? ", " : ""}${temp ? `${temp} PG temporales` : ""} (${before} → ${after} PG).</i></p>`);
  }
}

/**
 * v0.7.0 (plan B): uso de una actividad de salvación SIN daño de un PJ (Expulsar muertos vivientes, Inmovilizar persona,
 * Orden imperiosa…) con hostiles marcados: el ejecutor tira la salvación de cada uno y aplica los efectos de la
 * actividad a los que fallan. Con daño, lo hace applySaveDamage al tirar el daño.
 */
async function onPcSaveUsage(msg) {
  if (combatApi?.useMidi() || !combatApi || !game.settings.get(MOD, "pcSaveEffects")) return;
  const d = V1115.cardData(msg); // v1.1.15
  if (d.messageType !== "usage" && msg.type !== "usage") return;
  if (d.activity?.type !== "save") return;
  const actor = msg.speakerActor ?? game.actors.get(msg.speaker?.actor);
  if (!actor || actor.type !== "character" || !actor.hasPlayerOwner) return;
  if (!dungeonSceneOfActor(actor, game.scenes, "onPcSaveUsage")) return; // v1.1.6 (#1)
  const act = await fromUuid(d.activity.uuid).catch(() => null);
  if (!act) return;
  if ((act.damage?.parts?.length ?? 0) > 0) return; // con daño: al tirar el daño
  if (act.target?.template?.type) return; // v1.1.15: los objetivos salen del área, que se coloca después (petición `pc-use`)
  if (!pcUse.first(msg.id)) return;
  const targets = d.targets;
  if (!targets.length) {
    await ChatMessage.implementation.create({ speaker: { alias: "Mazmorra" }, content: `<p><i>${actor.name}: marca los objetivos (tecla T) antes de usar ${act.item?.name ?? "la acción"} para que el módulo tire sus salvaciones.</i></p>`, whisper: game.users.filter((u) => actor.testUserPermission(u, "OWNER")).map((u) => u.id) });
    return;
  }
  const spell = act.item?.name ?? "conjuro";
  if (!(act.effects?.length ?? act.effects?.size ?? 0)) await addEvent({ type: "pc-save-no-effects", pc: actor.name, spell, note: "la actividad no tiene efectos en sus datos: solo se tiran las salvaciones" });
  for (const t of targets) {
    const doc = await fromUuid(t.uuid).catch(() => null);
    const tActor = doc instanceof Actor ? doc : doc?.actor ?? null;
    const tToken = tActor?.token ?? tActor?.getActiveTokens?.(false, true)?.[0] ?? null;
    if (!tActor || tActor.type === "character" || !tToken || !isAlive(tToken)) continue;
    const inEncounter = game.combats.some((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tToken.id));
    if (!inEncounter) continue;
    const sv = await npcSave(tActor, tToken, act);
    const effs = await pcUse.effectsOn(act, tActor, { success: sv.success, why: `${actor.name}: ${spell}` }); // v1.1.17 (#11): con el vínculo a la concentración
    const abil = CONFIG.DND5E?.abilities?.[sv.ability]?.abbreviation ?? sv.ability;
    const saveTxt = sv.auto ? sv.auto : `${sv.total} vs CD ${sv.dc ?? "?"}: ${sv.success ? "salva" : "falla"}`;
    await addEvent({ type: "pc-save-effects", pc: actor.name, target: t.name, spell, ability: sv.ability, dc: sv.dc, total: sv.total, success: sv.success, effects: effs });
    await say(tToken.parent, `<p><b>${t.name}</b> (salvación de ${abil}, ${saveTxt}) contra ${spell}${effs.length ? `: ${effs.join(", ")}` : sv.success ? "" : " (sin efectos en los datos de la actividad)"}.</p>`);
  }
}

// v1.1.21 (#6): mientras se marca a un muerto (Muerto, derrotado, oculto) no se pasa el turno: al ocultar su combatiente Foundry
// reordena el combate y lo devolvía al muerto.
function markDefeated(tokenDoc) {
  const p = markDefeatedNow(tokenDoc), set = state.defeating ??= new Set();
  set.add(p);
  p.finally(() => set.delete(p));
  return p;
}
const defeatsDone = async (ms = 4000) => { if (state.defeating?.size) await Promise.race([Promise.allSettled([...state.defeating]), new Promise((r) => setTimeout(r, ms))]); };
/** v1.1.21 (#6): ¿el último paso de turno ha vuelto atrás, a un turno terminado? Se corrige en el acto. */
async function fixTurnSlip(combat, via) {
  const lp = state.lastPass?.get(combat.id), c = game.combats.get(combat.id);
  if (!lp || !c?.started || !state.executor || combatClosing(c) || lp.fixes >= 3) return false;
  const cur = turnKey(c), dead = !!c.combatant && !c.combatant.hasPlayerOwner && !!c.combatant.token?.actor && !isAlive(c.combatant.token);
  if (!V1121.turnSlipped({ expected: lp.to, current: cur, endedKey: lp.from, currentDead: dead })) return false;
  lp.fixes += 1;
  await addEvent({ type: "combat-turn-slip", combat: c.id, expected: lp.toName, now: c.combatant?.name ?? null, via });
  const { to, toName, fixes } = lp;
  const ok = await passTurnIf(c, cur, "turno devuelto");
  const after = state.lastPass.get(c.id);
  if (after) Object.assign(after, { fixes, ...(turnKey(c) === to ? { toName } : {}) });
  return ok;
}
async function markDefeatedNow(tokenDoc) {
  try {
    const combat = game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === tokenDoc.id));
    const cbt = combat?.combatants.find((x) => x.tokenId === tokenDoc.id);
    // v1.1.6 (#11, decisión del usuario 04/12 17:31): el muerto se oculta (solo el token y su combatiente, no el actor).
    const hideOn = !!S1("deadTokenHide", true) && inInstance(tokenDoc.parent);
    const plan = V116.deadNpcPlan({ actorLink: !!tokenDoc.actorLink, hasDead: !!tokenDoc.actor?.statuses?.has("dead"), hidden: !!tokenDoc.hidden,
      deadHidden: !!tokenDoc.getFlag?.(MOD, "deadHidden"), isPC: isPC(tokenDoc) });
    const already = (cbt?.defeated ?? true) && (!!tokenDoc.actor?.statuses?.has("dead") || tokenDoc.actorLink) && (!hideOn || !!tokenDoc.getFlag?.(MOD, "deadHidden"));
    if (already || plan.skip === "PJ") return;
    if (cbt && !cbt.defeated) await cbt.update({ defeated: true });
    // El estado va al actor del token (sintético si el token no está vinculado); con un token vinculado no se toca el actor.
    // v1.1.7 (#31): carrera con Midi ("Mark defeated"): si Midi pone Muerto entre la comprobación y aquí, el id del estado
    // ya existe y el error cortaba el resto (token sin ocultar, sin npc-defeated). Se vuelve a mirar y se ignora ese error.
    if (plan.statusOnActor && tokenDoc.actor && !tokenDoc.actor.statuses?.has?.("dead")) {
      try { await tokenDoc.actor.toggleStatusEffect("dead", { active: true, overlay: true }); } catch (err) { if (!V117.isDuplicateIdError(err)) throw err; }
    }
    const first = !tokenDoc.getFlag?.(MOD, "deadHidden");
    if (first) await addEvent({ type: "npc-defeated", npc: tokenDoc.name, hidden: hideOn, linked: !!tokenDoc.actorLink });
    if (first) await say(tokenDoc.parent, `<p><b>${tokenDoc.name}</b> cae derrotado.</p>`);
    if (hideOn && plan.markDead) {
      // La marca va antes que el cambio de `hidden`: el aviso "retirado por el GM" (removeHiddenCombatant) la mira.
      await tokenDoc.update({ [`flags.${MOD}.deadHidden`]: true, hidden: true }, { [MOD]: { setup: true, deadHide: true } });
      if (cbt && !cbt.hidden) await cbt.update({ hidden: true }).catch(() => {});
    }
  } catch (err) {
    await addEvent({ type: "error", where: "markDefeated", msg: err.message });
  }
}

/**
 * v1.1.6 (#11): toda muerte de un PNJ de un combate del módulo se marca, venga de donde venga el daño (con Midi, el daño de
 * los PJ lo aplica Midi y la muerte dependía de su ajuste "Mark defeated": log del 04/12, kobolds sin Muerto).
 */
async function npcDeathCheck(actor) {
  if (!actor || actor.type === "character" || (Number(actor.system?.attributes?.hp?.value) || 0) > 0) return;
  for (const t of tokensOfActor(actor)) {
    if (isPC(t) || !inInstance(t.parent) || !ourCombat(t.parent?.id)) continue;
    await markDefeated(t);
  }
}

/* ======================= Mensajes de conjuro (v0.6.0.3) ======================= */

/** Tipo de mensaje de dnd5e y objeto asociado (para saber si es un conjuro). */
function messageKind(msg) {
  const d = V1115.cardData(msg); // v1.1.15
  let item = null;
  try { item = msg.getAssociatedItem?.() ?? null; } catch (err) { /* sin objeto */ }
  try {
    if (!item && d.item?.uuid) item = fromUuidSync(d.item.uuid, { strict: false });
    if (!item && d.activity?.uuid) item = fromUuidSync(d.activity.uuid, { strict: false })?.item ?? null;
  } catch (err) { /* uuid de otro mundo o compendio */ }
  return {
    itemType: d.item?.type ?? item?.type ?? null, item: item?.name ?? null, messageType: d.messageType ?? null,
    docType: msg.type ?? null, rollType: V113.rollKindOf(msg).type, activityType: d.activity?.type ?? null
  };
}

/** ¿El mensaje sale de un conjuro? Uso, ataque, daño o salvación de una actividad de un objeto de tipo conjuro. */
function castsSpell(msg) {
  const d = V1115.cardData(msg); // v1.1.15
  const k = messageKind(msg);
  const fromActivity = d.messageType === "usage" || msg.type === "usage" || !!d.activity || !!d.roll;
  return fromActivity && k.itemType === "spell";
}

/* ======================= Salvaciones contra la muerte (v0.6.0.3) ======================= */
// Reglas 2024:
// - PJ a 0 PG al empezar su turno (ni muerto ni estable): el módulo tira su salvación contra la muerte y pasa el turno
//   (con un 20 natural recupera 1 PG y juega su turno).
// - 3 éxitos: estable, sigue a 0 PG (1 PG tras 1d4 horas; el ajuste deathStableHeal le da 1 PG al momento).
// - 3 fallos: muerto. Daño a un PJ a 0 PG: 1 fallo (2 si es crítico) y deja de estar estable. Daño que lo deja a 0 PG
//   con un resto igual o mayor que sus PG máximos: muerte instantánea.
const deathOf = (a) => ({ ...(a?.system?.attributes?.death ?? {}) });
const isDeadActor = (a) => !!a?.statuses?.has?.("dead");
const isStableActor = (a) => !!a?.getFlag?.(MOD, "stable");

/** v0.6.0.5: PJ a 0 PG (vivo) → estado Inconsciente; con PG > 0 se quita el que puso el módulo. */
async function syncUnconscious(actor) {
  if (!game.settings.get(MOD, "autoDeathSaves") || actor?.type !== "character" || !actor.hasPlayerOwner) return;
  if (!dungeonSceneOfActor(actor, game.scenes, "syncUnconscious")) return; // v1.1.6 (#1): solo dentro de una mazmorra
  const hp = actor.system?.attributes?.hp?.value;
  if (hp === null || hp === undefined) return;
  const has = !!actor.statuses?.has?.("unconscious");
  if (hp <= 0 && !has && !isDeadActor(actor)) {
    await actor.toggleStatusEffect("unconscious", { active: true });
    await actor.setFlag(MOD, "autoUnconscious", true);
    await addEvent({ type: "pc-unconscious", pc: actor.name, on: true });
  } else if (hp > 0 && has && actor.getFlag(MOD, "autoUnconscious")) {
    await actor.toggleStatusEffect("unconscious", { active: false });
    await actor.unsetFlag(MOD, "autoUnconscious");
    // v0.6.0.6 (decisión 17/10): se levanta solo (se quita Derribado) y gasta la mitad de su velocidad.
    let stood = false;
    if (actor.statuses?.has?.("prone")) { if (v111) await v111.removeStatus(actor, "prone"); else await actor.toggleStatusEffect("prone", { active: false }); stood = true; } // v1.1.1 (punto 19)
    const walk = Number(actor.system?.attributes?.movement?.walk) || 30;
    const scene = tokensOfActor(actor)[0]?.parent ?? null;
    await say(scene, `<p><b>${actor.name}</b> recupera la consciencia${stood ? " y se levanta" : ""}: ${stood ? `levantarse le cuesta la mitad de su velocidad (${Math.floor(walk / 2)} ft) en este turno` : "ya puede actuar"}.</p>`);
    // v1.1.10 (#4): comprobar que de verdad ya no está derribado (12/12: «se levanta» y el efecto seguía dando desventaja).
    const proneLeft = stood ? listOf(actor.effects).filter((e) => [...(e.statuses ?? [])].includes("prone") || /^(derribad[oa]|prone)$/i.test(String(e.name ?? "").trim())).map((e) => e.name) : [];
    await addEvent({ type: "pc-unconscious", pc: actor.name, on: false, stoodUp: stood, halfSpeedFt: stood ? Math.floor(walk / 2) : null, ...(proneLeft.length ? { proneLeft } : {}) });
  }
}

async function markPcDead(actor, why, extra = {}) {
  if (!isDeadActor(actor)) await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  await addEvent({ type: "pc-dead", pc: actor.name, why, ...extra });
}

async function pcDownedTurn(combat, cbt) {
  if (!game.settings.get(MOD, "autoDeathSaves")) return;
  const scene = sceneOfCombat(combat);
  const token = scene?.tokens.get(cbt.tokenId);
  const actor = token?.actor;
  if (!token || !isPC(token)) return;
  if ((Number(actor.system?.attributes?.hp?.value) || 0) > 0) return;
  const key = turnKey(combat);
  state.deathDone ??= new Set();
  if (state.deathDone.has(key) || combat.getFlag(MOD, "deathTurn") === key) return;
  state.deathDone.add(key);
  await combat.setFlag(MOD, "deathTurn", key);
  let outcome, text, keepTurn = false;
  if (isDeadActor(actor)) { outcome = "muerto"; text = "está muerto"; }
  else if (isStableActor(actor)) { outcome = "estable"; text = "está estable (inconsciente)"; }
  else {
    const count = () => { const d = deathOf(actor); return { success: Number(d.success) || 0, failure: Number(d.failure) || 0 }; }; // v1.1.17 (#17): solo los números (el registro lo veía como dos eventos)
    const before = count();
    let roll = null;
    try {
      const r = await actor.rollDeathSave({}, { configure: false }, {});
      roll = Array.isArray(r) ? r[0] : r;
    } catch (err) {
      await addEvent({ type: "error", where: "rollDeathSave", pc: actor.name, msg: err.message });
    }
    const after = deathOf(actor);
    const hpNow = Number(actor.system?.attributes?.hp?.value) || 0;
    const ok = !!roll && roll.total >= 10;
    if (hpNow > 0) { outcome = "1 PG"; text = "¡20 natural! Recupera 1 PG y juega su turno"; keepTurn = true; }
    else if ((Number(after.failure) || 0) >= 3) { await markPcDead(actor, "3 fallos de salvación"); outcome = "muere"; text = "tercer fallo: <b>muere</b>"; }
    else if ((Number(after.success) || 0) >= 3 || (ok && (Number(before.success) || 0) >= 2 && !(Number(after.success) > 0))) {
      await actor.setFlag(MOD, "stable", true);
      if (game.settings.get(MOD, "deathStableHeal")) {
        await actor.update({ "system.attributes.hp.value": 1, "system.attributes.death.success": 0, "system.attributes.death.failure": 0 });
        outcome = "estable + 1 PG"; text = "tercer éxito: estable y recupera 1 PG (ajuste)"; keepTurn = true;
      } else { outcome = "estable"; text = "tercer éxito: queda <b>estable</b> a 0 PG"; }
    } else if (!roll) { outcome = "sin tirada"; text = "no se pudo tirar la salvación (error registrado)"; }
    else {
      outcome = ok ? "éxito" : "fallo";
      text = `${roll.total}: ${ok ? "éxito" : roll.isFumble ? "1 natural, dos fallos" : "fallo"} (éxitos ${Number(after.success) || 0}, fallos ${Number(after.failure) || 0})`;
    }
    await addEvent({ type: "pc-death-save", pc: actor.name, total: roll?.total ?? null, nat20: !!roll?.isCritical, nat1: !!roll?.isFumble, before, after: count(), hp: hpNow, outcome });
  }
  await say(scene, `<p><b>${actor.name}</b> está a 0 PG. Salvación contra la muerte: ${text}.${keepTurn ? "" : " Se pasa su turno."}</p>`);
  if (!keepTurn) await passTurnIf(combat, key, `pj-0pg:${outcome}`);
}

/** Daño a un PJ (de la IA): fallos de salvación a 0 PG y muerte por daño masivo. */
async function onPcDamaged(actor, before, after, raw, crit) {
  if (!game.settings.get(MOD, "autoDeathSaves") || isDeadActor(actor) || !(raw > 0)) return;
  const max = Number(actor.system?.attributes?.hp?.max) || 0;
  if (before > 0 && after <= 0 && max && raw - before >= max) return markPcDead(actor, "daño masivo", { raw, hpBefore: before, max });
  if (before !== null && before <= 0) {
    const f0 = Number(deathOf(actor).failure) || 0;
    const f = Math.min(3, f0 + (crit ? 2 : 1));
    await actor.update({ "system.attributes.death.failure": f });
    if (isStableActor(actor)) await actor.unsetFlag(MOD, "stable");
    await addEvent({ type: "pc-death-failure", pc: actor.name, why: crit ? "crítico a 0 PG" : "daño a 0 PG", failures: f });
    if (f >= 3) await markPcDead(actor, "3 fallos (daño a 0 PG)");
  }
}

/* ======================= Hooks ======================= */

function tokensOfActor(actor) {
  if (actor.isToken && actor.token) return inDungeon(actor.token.parent) ? [actor.token] : [];
  // v0.6.0: mientras el PJ está en una instancia, sus tokens de otras escenas no cuentan.
  const inst = ext.instanceSceneOf?.(actor.id);
  if (inst) return inst.tokens.filter((t) => t.actorLink && t.actorId === actor.id);
  return watchedScenes().flatMap((s) => s.tokens.filter((t) => t.actorLink && t.actorId === actor.id));
}

const TOKEN_KEYS = ["x", "y", "elevation", "hidden", "level", "sight", "detectionModes", "disposition", "light", "width", "height", "flags"];
const WALL_KEYS = ["ds", "door", "sight", "light", "move", "c", "dir", "threshold", "levels"];

const isSetup = (options) => !!options?.[MOD]?.setup;
const hasAny = (changes, keys) => keys.some((k) => k in (changes ?? {}));

/**
 * v1.0.2: evento pc-hp cuando cambian los PG de un PJ que está en una mazmorra (registro del 29/11: "el León me hizo 13 y
 * perdí 36": Xandor ya empezó el combate con 19 PG y no se sabía por qué). Antes/después, temporales, quién y una pista
 * del origen (opciones de la actualización: dnd5e, Midi, restauración del módulo…).
 */
/** v1.1.18 (#4): de dónde viene una subida de PG: la última tarjeta de un objeto en los 10 s anteriores. */
function hpSource({ options = null, byExecutor = false } = {}) {
  if (options?.[MOD]?.source) return options[MOD].source;
  const now = Date.now(), msgs = game.messages?.contents ?? [];
  for (let i = msgs.length - 1; i >= 0 && i > msgs.length - 12; i--) {
    const m = msgs[i], it = V1115.cardData(m).item; // v1.1.19 (#6): en dnd5e 6 el objeto está en `system`
    if (now - (Number(m.timestamp) || 0) > 10000) break;
    if (it?.uuid) return `${m.speaker?.alias ?? "?"}: ${globalThis.fromUuidSync?.(it.uuid)?.name ?? it.name ?? it.uuid}`;
    if (/hit.?die/i.test(`${m.type ?? ""} ${m.flags?.dnd5e?.roll?.type ?? ""} ${m.system?.type ?? ""}`)) return `${m.speaker?.alias ?? "?"}: dado de golpe`;
  }
  return byExecutor ? "el módulo (sin tarjeta)" : "desconocido";
}

function pcHpChanged(actor, options, userId) {
  try {
    if (actor?.type !== "character" || !actor.hasPlayerOwner) return;
    const inDungeon = !!ext.instanceSceneOf?.(actor.id);
    const hp = actor.system?.attributes?.hp ?? {};
    const now = { value: Number(hp.value) || 0, temp: Number(hp.temp) || 0, max: Number(hp.max) || 0 };
    state.pcHp ??= new Map();
    const prev = state.pcHp.get(actor.id) ?? null;
    state.pcHp.set(actor.id, now);
    if (!inDungeon || !prev || (prev.value === now.value && prev.temp === now.temp)) return;
    const hints = Object.keys(options ?? {}).filter((k) => !["diff", "render", "modifiedTime", "recursive", "action", "noHook", "_socket"].includes(k)).slice(0, 8);
    const scene = ext.instanceSceneOf?.(actor.id);
    const tok = scene?.tokens?.find?.((t) => t.actorLink && t.actorId === actor.id);
    addEvent({ type: "pc-hp", actor: actor.name, before: `${prev.value}${prev.temp ? `+${prev.temp}` : ""}`, after: `${now.value}${now.temp ? `+${now.temp}` : ""}`, max: now.max,
      delta: (now.value + now.temp) - (prev.value + prev.temp), user: game.users.get(userId)?.name ?? null, hints,
      ...(now.value + now.temp > prev.value + prev.temp ? { source: hpSource({ options, byExecutor: userId === designatedExecutor()?.id }) } : {}), // v1.1.18 (#4)
      combat: game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.actorId === actor.id))?.id ?? null,
      regions: tok ? [...(tok.regions ?? [])].map((r) => r.name).slice(0, 4) : [] });
  } catch (err) { /* diagnóstico: nunca rompe el juego */ }
}

/** v1.0.2: PG actuales de los PJ (para las líneas de llegada y de empezar combate). */
function pcHpSnapshot(actors) {
  state.pcHp ??= new Map();
  return actors.filter(Boolean).map((a) => {
    const hp = a.system?.attributes?.hp ?? {};
    state.pcHp.set(a.id, { value: Number(hp.value) || 0, temp: Number(hp.temp) || 0, max: Number(hp.max) || 0 });
    return `${a.name} ${Number(hp.value) || 0}${Number(hp.temp) ? `+${hp.temp}` : ""}/${Number(hp.max) || 0}`;
  });
}

function registerHooks() {
  // v1.1.6 (#16): si se borra la escena que mira el ejecutor (la instancia de una partida terminada), abre otra.
  Hooks.on("deleteScene", () => { if (state.executor) setTimeout(() => ensureExecutorView("escena borrada").catch(() => {}), 500); });
  Hooks.on("updateScene", (sc, changes) => {
    if (state.executor && foundry.utils.getProperty(changes, `flags.${MOD}.watch`) === true) ensureExecutorView("partida en marcha").catch(() => {});
  });
  Hooks.on("preUpdateToken", (doc, changes, options) => {
    // v1.0.0: además del bloqueo fuera de turno, el límite de movimiento del turno (combat/index.mjs).
    const out = movementBlock(doc, changes) ? null : combatApi?.movementCheck?.(doc, changes, options) ?? null;
    const why = movementBlock(doc, changes) ?? (out?.why || null);
    if (!why) return;
    ui.notifications.warn(why);
    // v1.0.2: con los datos de la velocidad (carga, armadura, estados) para entender los límites en el registro.
    game.socket.emit(`module.${MOD}`, { type: "move-blocked", token: doc.name, user: game.user.name, why, speed: out?.speed ?? null });
    return false;
  });
  Hooks.on("deleteToken", (doc) => state.lastPos.delete(doc.id));
  // v1.1.6 (#12): el GM borra un combate del módulo (antes solo quedaba xp-dialog-closed).
  Hooks.on("deleteCombat", (combat, options, userId) => {
    if (!state.executor || !combat?.getFlag?.(MOD, "encounter") || state.closingCombats?.has?.(combat.id)) return;
    const scene = sceneOfCombat(combat);
    const left = combat.combatants.map((c) => scene?.tokens.get(c.tokenId)).filter((t) => t && !isPC(t) && isAlive(t)).map((t) => t.name);
    addEvent({ type: "combat-deleted", combat: combat.id, by: game.users.get(userId)?.name ?? null, round: combat.round, hostilesLeft: left });
  });
  Hooks.on("updateCombat", (combat, changes, options, userId) => {
    if (!state.executor) return;
    if (("turn" in changes || "round" in changes) && combat?.getFlag?.(MOD, "encounter")) noteTurnChange(combat, changes, userId);
    checkAiWatchdogs("updateCombat");
    if (!("turn" in changes || "round" in changes)) return;
    // v1.1.6 (#12): red de seguridad: en cada cambio de turno se comprueba el final (un combate sin hostiles que puedan
    // seguir no se queda abierto aunque falle la comprobación al morir o huir).
    checkCombatEnd(combat, "turno").then((r) => { if (!r) driveTurn(combat, "updateCombat"); }).catch(() => driveTurn(combat, "updateCombat"));
    return;
  });
  Hooks.on("combatStart", (combat) => { if (state.executor) driveTurn(combat, "combatStart"); });
  Hooks.on("updateCombatant", (cbt, changes) => {
    if (!state.executor) return;
    checkAiWatchdogs("updateCombatant");
    if (!("initiative" in changes)) return;
    addEvent({ type: "initiative-set", combat: cbt.parent?.id, name: cbt.name, initiative: cbt.initiative, player: cbt.hasPlayerOwner });
    // v1.0.0: deshacer empates entre criaturas del mismo actor (una vez por ráfaga de tiradas)
    // v1.0.1: también al tirar un PJ (empates PJ–hostil).
    if (cbt.parent?.getFlag(MOD, "encounter")) {
      state.untie ??= new Map();
      clearTimeout(state.untie.get(cbt.parent.id));
      state.untie.set(cbt.parent.id, setTimeout(() => untieSameActor(cbt.parent, "empate"), 150));
    }
    checkStart(cbt.parent, "initiative");
  });
  game.socket.on(`module.${MOD}`, (msg) => {
    if (msg?.type === "move-blocked" && state.executor) {
      addEvent({ type: "move-blocked", token: msg.token, user: msg.user, why: msg.why, speed: msg.speed ?? null });
    } else if (msg?.type === "pull" && (msg.userIds ?? []).includes(game.user.id)) {
      const sc = game.scenes.get(msg.sceneId);
      if (sc && canvas?.scene?.id !== sc.id) sc.view();
    } else if (msg?.type === "encounter" && !game.user.isGM) {
      const mine = game.scenes.get(msg.sceneId)?.tokens.some((t) => t.actor?.testUserPermission?.(game.user, "OWNER"));
      if (!mine) return;
      ui.notifications.warn(msg.text, { permanent: true });
      try { ui.sidebar?.changeTab?.("combat", "sidebar"); } catch (e) { /* sin barra lateral */ }
    }
  });
  Hooks.on("updateToken", (doc, changes, options, userId) => {
    if (("x" in changes || "y" in changes) && combatApi?.movementRecord) combatApi.movementRecord(doc, changes, options, userId);
    // v0.5.1: un PJ Escondido que se mueve pierde el Escondido si acaba a la vista de un hostil.
    if (("x" in changes || "y" in changes) && !isSetup(options) && isPC(doc) && isEscondido(doc)) state.stealthMoved.add(doc.id);
    if ("x" in changes || "y" in changes) {
      const prev = posOf(doc);
      // v1.1.0 (punto 8): ataque de oportunidad de los hostiles cuando un PJ sale de su alcance.
      const before = state.lastPos.get(doc.id);
      if (state.executor && before && isPC(doc) && userId !== game.user.id) oaAgainstPc(doc, before, options).catch((err) => addEvent({ type: "error", where: "oaAgainstPc", msg: err.message }));
      rememberPos(doc.id, changes.x ?? prev.x, changes.y ?? prev.y);
    }
    if (state.executor && inDungeon(doc.parent)) {
      const used = !isSetup(options) && hasAny(changes, TOKEN_KEYS) && !state.setupInProgress;
      addEvent({ type: "token-update", doc: doc.name, user: game.users.get(userId)?.name, keys: Object.keys(changes),
        changesXY: "x" in changes || "y" in changes ? [changes.x ?? null, changes.y ?? null] : null, docXY: [doc.x, doc.y], used });
    }
    if (state.executor && "hidden" in changes && !isPC(doc)) {
      // v0.5.0 (decisión del 13/10/2026): un Hidden no participa. Si el GM oculta a un hostil que está en un combate, se
      // borra su combatiente. Si lo vuelve a mostrar, entra de nuevo (con iniciativa nueva) solo cuando un PJ lo vea.
      for (const c of game.combats) {
        if (!c.getFlag(MOD, "encounter")) continue;
        const cbt = c.combatants.find((x) => x.tokenId === doc.id);
        if (changes.hidden && cbt && (options?.[MOD]?.deadHide || doc.getFlag(MOD, "deadHidden"))) continue; // v1.1.6 (#11): oculto por morir
        if (changes.hidden && cbt) removeHiddenCombatant(c, cbt, doc);
        else if (!changes.hidden && (c.getFlag(MOD, "gmRemoved") ?? []).includes(doc.id)) {
          addEvent({ type: "gm-hide", npc: doc.name, hidden: false, combat: c.id, action: "mostrado: entrará si un PJ lo ve" });
        }
      }
    }
    if (!state.executor || isSetup(options) || !hasAny(changes, TOKEN_KEYS)) return;
    schedule(doc.parent, { kind: "updateToken", doc: doc.name, user: game.users.get(userId)?.name, keys: Object.keys(changes) });
  });
  Hooks.on("createToken", (doc, options, userId) => {
    if (state.executor && isPC(doc) && doc.parent?.getFlag(MOD, "encounters")?.pending) maybeStartEncounters(doc.parent, "primer-pj");
    if (!state.executor || isSetup(options)) return;
    schedule(doc.parent, { kind: "createToken", doc: doc.name, user: game.users.get(userId)?.name });
  });
  Hooks.on("updateWall", (doc, changes, options, userId) => {
    if (!state.executor || isSetup(options) || !hasAny(changes, WALL_KEYS)) return;
    const what = "ds" in changes ? (changes.ds === C().DOOR_STATE.OPEN ? "puerta abierta" : "puerta cerrada") : "muro";
    schedule(doc.parent, { kind: `updateWall (${what})`, doc: doc.id, user: game.users.get(userId)?.name });
  });
  for (const ev of ["createWall", "deleteWall"]) {
    Hooks.on(ev, (doc, options, userId) => {
      if (!state.executor || isSetup(options)) return;
      schedule(doc.parent, { kind: ev, doc: doc.id, user: game.users.get(userId)?.name });
    });
  }
  Hooks.on("updateAmbientLight", (doc, changes, options, userId) => {
    if (!state.executor || isSetup(options)) return;
    schedule(doc.parent, { kind: "updateAmbientLight", doc: doc.id, user: game.users.get(userId)?.name });
  });
  for (const ev of ["createAmbientLight", "deleteAmbientLight"]) {
    Hooks.on(ev, (doc, options, userId) => {
      if (!state.executor || isSetup(options)) return;
      schedule(doc.parent, { kind: ev, doc: doc.id, user: game.users.get(userId)?.name });
    });
  }
  Hooks.on("updateScene", (scene, changes, options, userId) => {
    if (state.executor && changes.active === true) maybeStartEncounters(scene, "activar-escena");
    if (!state.executor || isSetup(options)) return;
    if (!("environment" in changes) && !("flags" in changes)) return;
    schedule(scene, { kind: "updateScene", user: game.users.get(userId)?.name });
  });
  // v1.0.2: PG de los PJ antes de cada cambio (preUpdateActor solo corre en el cliente que actualiza: se guarda aquí).
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (!state.executor) return;
    if (foundry.utils.hasProperty(changes, "system.attributes.hp")) pcHpChanged(actor, options, userId);
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (!state.executor || isSetup(options)) return;
    if (foundry.utils.hasProperty(changes, "system.attributes.hp")) {
      // v1.1.0: PG perdidos por un hostil (para la concentración y para que vuelva al combate si huyó).
      try { npcHpLoss(actor).catch((err) => addEvent({ type: "error", where: "npcHpLoss", msg: err.message })); } catch (err) { /* nada */ }
      // v1.1.6 (#11, #12): primero se marca la muerte (y se oculta), después se comprueba el final del combate.
      npcDeathCheck(actor).catch((err) => addEvent({ type: "error", where: "npcDeathCheck", msg: err.message }))
        .finally(() => checkEndForActor(actor, "pg"));
      // v0.6.0.3: curado por encima de 0 PG → deja de estar estable.
      if ((Number(actor.system?.attributes?.hp?.value) || 0) > 0 && actor.getFlag?.(MOD, "stable")) actor.unsetFlag(MOD, "stable").catch(() => {});
      // v0.6.0.5: 0 PG = Inconsciente (reglas 2024); al recuperar PG se quita.
      syncUnconscious(actor).catch((err) => addEvent({ type: "error", where: "syncUnconscious", msg: err.message }));
    }
    for (const s of watchedScenes()) {
      if (s.tokens.some((t) => t.actor?.id === actor.id)) schedule(s, { kind: "updateActor", doc: actor.name, user: game.users.get(userId)?.name });
    }
  });
  for (const ev of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(ev, (effect, a, b, c) => {
      const options = ev === "updateActiveEffect" ? b : a;
      const userId = ev === "updateActiveEffect" ? c : b;
      if (!state.executor || isSetup(options)) return;
      const actor = effect.parent instanceof Actor ? effect.parent : effect.parent?.actor;
      if (!actor) return;
      const statuses = [...(effect.statuses ?? [])];
      // v1.0.1 (diagnóstico de Hex): qué efectos se crean o se borran durante un combate del módulo, quién y de dónde.
      // Comentario de los jugadores: "al aplicar el daño del Hex le quita los debuffos, pero mantiene la concentración".
      if (ev !== "updateActiveEffect" && tokensOfActor(actor).some((t) => ourCombat(t.parent?.id)?.started)) {
        addEvent({ type: ev === "deleteActiveEffect" ? "effect-deleted" : "effect-created", actor: actor.name, effect: effect.name ?? null, statuses,
          origin: effect.origin ?? null, by: game.users.get(userId)?.name ?? null,
          // v1.1.4 (#8, #19): duración completa y opciones de quien lo crea o lo borra (núcleo, DAE, Midi o el módulo).
          duration: V114.durationSummary(effect), special: listOf(effect.flags?.dae?.specialDuration), opts: Object.keys(options ?? {}).filter((k) => !["modifiedTime", "render", "diff", "recursive"].includes(k)),
          ...(ev === "deleteActiveEffect" ? { why: options?.[MOD]?.why ?? null, remover: V1120.effectRemover(options, { mod: MOD, byExecutor: userId === game.user.id }) } : {}) }); // v1.1.20: quién lo borra
      }
      for (const t of tokensOfActor(actor)) {
        schedule(t.parent, { kind: `${ev}${statuses.length ? ` (${statuses.join(",")})` : ""}`, doc: t.name, user: game.users.get(userId)?.name });
      }
    });
  }
  Hooks.on("createChatMessage", (msg) => {
    if (!state.executor) return;
    // Daño de los jugadores (PoC 3)
    const resolving = onPcRollMessage(msg).catch((err) => addEvent({ type: "error", where: "onPcRollMessage", msg: err.message }));
    if (V113.rollKindOf(msg).type === "attack" && msg.speaker?.actor) state.pcResolving.set(msg.speaker.actor, resolving); // v1.1.15
    // v0.7.0: salvaciones sin daño de los jugadores (plan B).
    onPcSaveUsage(msg).catch((err) => addEvent({ type: "error", where: "onPcSaveUsage", msg: err.message }));
    // v0.5.1: Sigilo (tirada de la habilidad) y fin del Escondido al atacar o lanzar un conjuro.
    onStealthRoll(msg).catch((err) => addEvent({ type: "error", where: "onStealthRoll", msg: err.message }));
    {
      const sp0 = msg.speaker ?? {};
      const sc0 = game.scenes.get(sp0.scene);
      const t0 = sc0?.tokens.get(sp0.token);
      const d0 = msg.flags?.dnd5e ?? {}; // solo para el diagnóstico
      if (t0 && inDungeon(sc0) && isEscondido(t0)) {
        // v0.6.0.3: cualquier mensaje de un conjuro (uso, tirada de ataque o de daño, también los de salvación como
        // Llama sagrada) termina el Escondido; antes solo se detectaba el mensaje de uso con flags.dnd5e.item.
        const why0 = V113.rollKindOf(msg).type === "attack" ? "ataca" : castsSpell(msg) ? "lanza un conjuro" : null; // v1.1.3 (#11)
        if (why0) endStealth(t0, why0);
        else if (Object.keys(d0).length) addEvent({ type: "stealth-chat-ignored", pc: t0.name, note: "mensaje de un PJ Escondido que no es ataque ni conjuro", ...messageKind(msg) });
      }
    }
    // Invisible que ataca → revelado (PoC 2). Confirmado en dnd5e 5.3.3: flags.dnd5e.roll.type === "attack".
    const sp = msg.speaker ?? {};
    const scene = game.scenes.get(sp.scene);
    const t = scene?.tokens.get(sp.token);
    if (!t || !inDungeon(scene) || !isInvisible(t)) return;
    const d = msg.flags?.dnd5e ?? {};
    // v0.4.4: Invisible termina al hacer una tirada de ataque, causar daño o lanzar un conjuro.
    const itemType = messageKind(msg).itemType;
    const rk = V113.rollKindOf(msg).type; // v1.1.3 (#11)
    const why = rk === "attack" ? "ataca" : rk === "damage" ? "causa daño"
      : castsSpell(msg) ? "lanza un conjuro" : null;
    if (!why) {
      addEvent({ type: "chat-ignored", scene: scene.name, token: t.name, note: "mensaje de un invisible que no es ataque, daño ni conjuro", rollType: d.roll?.type ?? null, messageType: d.messageType ?? null, itemType });
      return;
    }
    addEvent({ type: "attack-reveal", scene: scene.name, token: t.name, why, by: msg.author?.name ?? null });
    endInvisibility(t, why);
  });
  Hooks.on("userConnected", (user, connected) => {
    refreshExecutor();
    setTimeout(() => checkPcTurns("conexión"), 250); // v1.1.17 (#5)
    if (connected && user?.isGM) noteLostSession(user); // v1.1.17 (#22)
    if (user?.isGM && user.id !== game.user.id) noteGmAuthority("otro GM", user, connected); // v1.1.9 (#11)
  });
  // v1.1.9 (#11): cambios en una mazmorra hechos por otro GM.
  Hooks.on("updateActor", (actor, changes, options, userId) => noteGmDelegate("updateActor", actor, null, userId, changes));
  for (const ev of ["createActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(ev, (effect, options, userId) => {
      const actor = effect?.parent instanceof Actor ? effect.parent : effect?.parent?.actor;
      noteGmDelegate(ev, actor, effect?.name ?? null, userId);
    });
  }
  // v1.0.1: al terminar un combate del módulo, otro módulo o el sistema puede abrir una ventana para repartir XP (los
  // jugadores la vieron quedarse en pantalla). La XP la entrega el módulo al completar la mazmorra: aceptarla la daría
  // dos veces. Durante unos segundos tras borrar uno de nuestros combates, esas ventanas se cierran solas (ajuste).
  Hooks.on("deleteCombat", (combat) => {
    if (!combat?.getFlag?.(MOD, "encounter") || !game.settings.get(MOD, "closeXpAwardDialogs")) return;
    state.xpGuardUntil = Date.now() + 10000;
  });
  const closeXp = (app) => {
    try {
      if (!(Date.now() < (state.xpGuardUntil ?? 0))) return;
      const info = { title: String(app?.title ?? app?.options?.window?.title ?? app?.options?.title ?? ""), className: app?.constructor?.name ?? "", id: String(app?.id ?? app?.options?.id ?? "") };
      if (String(info.id).startsWith(MOD) || !looksLikeXpAward(info)) return;
      app.close?.();
      addEvent({ type: "xp-dialog-closed", ...info, note: "ventana de repartir XP abierta al terminar un combate del módulo" });
      log(`ventana de XP cerrada: ${info.title || info.className}`);
    } catch (err) { /* nada */ }
  };
  Hooks.on("renderApplicationV2", closeXp);
  Hooks.on("renderApplication", closeXp);
  Hooks.on("renderDialog", closeXp);
  // Ajustes visibles pero aún no disponibles (ataques de oportunidad): se muestran desactivados. v0.7.0: Midi-QOL ya está (midiMode).
  Hooks.on("renderSettingsConfig", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const k of FUTURE_SETTINGS) {
      const el = root?.querySelector?.(`[name="${MOD}.${k}"]`);
      if (!el) continue;
      el.disabled = true;
      el.checked = false;
      el.closest(".form-group")?.setAttribute("title", "Aún no disponible en esta versión");
    }
  });
}

const FUTURE_SETTINGS = []; // v1.1.0: los ataques de oportunidad ya funcionan

// Inicio de encuentros por eventos: activar la escena, primer PJ en una escena pendiente o arranque del ejecutor.
function maybeStartEncounters(scene, reason) {
  if (!state.executor || !scene || !game.settings.get(MOD, "autoStartEncounters")) return;
  if (!inInstance(scene, "maybeStartEncounters")) return; // v1.1.6 (#1): activar una plantilla u otra escena ya no la puebla
  if (!encounterRegions(scene).length) return;
  const f = scene.getFlag(MOD, "encounters");
  if (f?.startedAt) return;
  state.encStarting ??= new Set();
  if (state.encStarting.has(scene.id)) return;
  state.encStarting.add(scene.id);
  // v0.4.7: cada partida crea su propia reserva (mapa poblado por el módulo), salvo si ya se creó y espera al primer PJ.
  const repop = game.settings.get(MOD, "repopulateOnStart") && styleKey(scene.getFlag(MOD, "style")) && !f?.pending;
  (repop ? populateScene(scene, { reason }) : Promise.resolve())
    .then(() => startEncounters(scene, { reason }))
    .catch((err) => { state.counters.errors += 1; addEvent({ type: "error", where: "startEncounters", scene: scene.name, msg: err.message }); })
    .finally(() => state.encStarting.delete(scene.id));
}

/* ======================= Barra en pantalla ======================= */

function renderHud() {
  if (!game.user?.isGM) return;
  if (!state.hud) {
    state.hud = document.createElement("div");
    Object.assign(state.hud.style, {
      position: "fixed", bottom: "4px", left: "50%", transform: "translateX(-50%)", zIndex: 10000,
      padding: "3px 10px", borderRadius: "6px", color: "#fff", font: "12px monospace", pointerEvents: "none"
    });
    document.body.appendChild(state.hud);
  }
  const exec = designatedExecutor();
  const c = state.counters;
  if (state.executor) {
    const ai = state.lastAi ? ` · IA: ${state.lastAi.npc} → ${state.lastAi.result} (${state.lastAi.ms} ms)` : "";
    state.hud.textContent = `Mazmorras ${VERSION} · EJECUTOR · evals ${c.evals} · combates ${c.combats} (+${c.adds}) · turnos IA ${c.aiTurns} · ataques ${c.aiHits}/${c.aiAttacks}${c.aiWatchdog ? ` · vigilante ${c.aiWatchdog}` : ""}${c.errors ? ` · ERRORES ${c.errors}` : ""}${c.mismatches ? ` · discrepancias ${c.mismatches}` : ""}${ai}`;
    state.hud.style.background = c.errors || c.mismatches ? "rgba(150,100,0,.9)" : "rgba(20,90,40,.85)";
  } else if (exec) {
    state.hud.textContent = `Mazmorras ${VERSION} · ejecuta: ${exec.name}`;
    state.hud.style.background = "rgba(0,0,0,.75)";
  } else {
    state.hud.textContent = `Mazmorras ${VERSION} · SIN EJECUTOR: ${configuredExecutorName() ?? "ningún GM"} desconectado, mazmorra en pausa`;
    state.hud.style.background = "rgba(140,30,30,.85)";
  }
}

/* v1.1.6 (#2): las escenas de prueba de las PoC (PoC Visión, PoC NPC, PoC Encuentros) y sus preparaciones se retiraron. */

function requireExecutor() {
  if (!state.executor) throw new Error("Ejecuta esto en la consola de la cuenta ejecutora (GM-Servidor).");
}


const srcXY = (t) => [t._source?.x ?? t.x, t._source?.y ?? t.y];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// v0.4.3: en v14 actualizar x/y es un movimiento que se detiene en los muros. Para preparar pruebas se usa la acción
// "displace" (teletransporte, sin muros). Si no funciona, se recrea el token en el destino (crear no es moverse).
async function teleport(t, x, y) {
  const scene = t.parent;
  const name = t.name;
  const at = () => srcXY(scene.tokens.get(t.id) ?? t);
  const done = () => { const [cx, cy] = at(); return cx === x && cy === y; };
  if (done()) { state.lastPos.delete(t.id); return { ok: true, via: "ya-estaba", at: at() }; }
  const action0 = t._source?.movementAction ?? null;
  try {
    await t.move([{ x, y, action: "displace" }], { method: "api", autoRotate: false, showRuler: false, [MOD]: { setup: true } });
  } catch (err) {
    console.warn(`${MOD} | move(displace) falló para ${name}`, err);
  }
  for (let i = 0; i < 20 && !done(); i++) await sleep(100);
  if (done()) {
    state.lastPos.delete(t.id);
    // Que el token no se quede con la acción "displace" (el jugador atravesaría muros al arrastrarlo).
    const cur = scene.tokens.get(t.id);
    if (cur && "movementAction" in (cur._source ?? {}) && cur._source.movementAction !== action0) {
      try { await cur.update({ movementAction: action0 }, { [MOD]: { setup: true } }); } catch (err) { console.warn(`${MOD} | movementAction`, err); }
    }
    return { ok: true, via: "displace", at: at() };
  }
  try {
    const data = t.toObject();
    delete data._id;
    data.x = x; data.y = y;
    await scene.deleteEmbeddedDocuments("Token", [t.id], { [MOD]: { setup: true } });
    const [nt] = await scene.createEmbeddedDocuments("Token", [data], { [MOD]: { setup: true } });
    state.lastPos.delete(t.id);
    const p = srcXY(nt);
    return { ok: p[0] === x && p[1] === y, via: "recreado", at: p };
  } catch (err) {
    console.warn(`${MOD} | no pude recrear ${name}`, err);
    return { ok: false, via: "error", at: at() };
  }
}

function findTokenAnywhere(name) {
  for (const s of watchedScenes()) { const t = s.tokens.find((x) => x.name === name); if (t) return t; }
  return null;
}

/* ======================= API ======================= */

function check(sceneName) {
  const scene = sceneName ? game.scenes.getName(sceneName) : canvas.scene;
  if (!inInstance(scene)) throw new Error("poc.check solo funciona en una instancia de mazmorra (v1.1.6).");
  const { pairs, excluded } = computeSightings(scene);
  console.table(pairs.map(({ dir, pc, h, seen, reason, via, distFt, canvasWalls, mismatch }) => ({ dir, pc, h, seen, reason, via, distFt, canvasWalls, mismatch })));
  if (excluded.length) { console.log(`${MOD} | fuera de la evaluación:`); console.table(excluded); }
  console.log(`${MOD} | luz de la escena:`, envSnapshot(scene));
  const senses = scene.tokens.filter((t) => isPC(t) || isHostileCandidate(t)).map((t) => ({ token: t.name, ...viewerSenses(t) }));
  console.log(`${MOD} | sentidos:`); console.table(senses);
  return { pairs, excluded, senses };
}

// Plan de la IA para un hostil sin ejecutarlo (diagnóstico).
function plan(name) {
  const t = findTokenAnywhere(name);
  if (!t) throw new Error(`No hay token "${name}" en una escena vigilada.`);
  const scene = t.parent;
  const g = gridInfo(scene);
  const attacks = attackOptions(t.actor);
  const n = (Number(t.getFlag(MOD, "turnsTaken")) || 0) + 1;
  const step = rotationStep(t, n);
  const resolved = resolvePlan(t.actor, attacks, step);
  const primary = resolved.plan[0];
  const occ = occupancy(scene, t);
  const walls = moveWalls(scene, t.level ?? null);
  occ.body = makeBody(scene, g, t, occ, walls);
  const start = cellOf(t, g);
  const rows = scene.tokens.filter(isPC).map((pc) => {
    const v = canSee(scene, t, pc);
    const p = primary ? findPath(scene, g, start, goalsFor(scene, g, pc, primary, occ, walls), occ, walls) : null;
    const tr = p ? truncatePath(p, speedOf(t.actor), occ, g) : null;
    return { pc: pc.name, hp: hpOf(pc).value, ve: v.seen ? v.via : v.reason, caminoFt: p?.costFt ?? null, mueveFt: tr?.costFt ?? null, llega: tr?.reached ?? null, seAprieta: p?.squeeze ?? false };
  });
  const multi = parseMultiattack(t.actor);
  console.log(`${MOD} | ${name}: velocidad ${speedOf(t.actor)} ft · turno ${n} · paso LLM ${step ? JSON.stringify(step) : "ninguno"}`);
  console.log(`${MOD} | plan (${resolved.source}${resolved.substituted ? `, sustituido: ${resolved.substituted}` : ""}): ${resolved.plan.map((a) => a.label + (a.meleeSwap ? ` (con PJ adyacente: ${a.meleeSwap.label})` : "")).join(" + ") || "ninguno"}`);
  console.log(`${MOD} | multiataque: ${multi ? `${multi.text} [${multi.lang}]` : "no"}`);
  console.table(attacks.map((a) => ({ ataque: a.label, modo: a.mode, alcance: a.mode === "melee" ? a.reachFt : `${a.rangeFt}/${a.longFt}`, dañoMedio: a.avg })));
  console.table(rows);
  return { attacks: attacks.map((a) => a.label), plan: resolved, rows };
}

function report() {
  const events = allEvents();
  const by = (t) => events.filter((e) => e.type === t);
  const creates = by("combat-create");
  const lat = creates.map((e) => e.eventToCombatMs).filter(Number.isFinite);
  const calc = by("eval").map((e) => e.calcMs).filter(Number.isFinite);
  const pct = (arr, p) => (arr.length ? [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))] : null);
  const turnStarts = by("ai-turn-start");
  const keys = turnStarts.map((e) => e.key);
  const dupKeys = keys.filter((k, i) => keys.indexOf(k) !== i);
  const turnMs = by("ai-turn-end").map((e) => e.ms).filter(Number.isFinite);
  const results = {};
  for (const e of by("ai-turn-end")) results[e.result] = (results[e.result] ?? 0) + 1;
  const r = {
    version: game.modules.get(MOD)?.version,
    codigo: VERSION,
    modulos: moduleVersions(),
    executor: designatedExecutor()?.name ?? null,
    soyEjecutor: state.executor,
    sesion: state.counters,
    registro: {
      eventos: events.length,
      evals: by("eval").length,
      combatesCreados: creates.length,
      añadidos: by("combat-add").length,
      discrepanciasCanvas: by("mismatch").length,
      errores: by("error").length + by("ai-error").length,
      calcMs: { p50: pct(calc, 0.5), p95: pct(calc, 0.95), max: calc.length ? Math.max(...calc) : null },
      eventoACombateMs: { p50: pct(lat, 0.5), max: lat.length ? Math.max(...lat) : null }
    },
    ia: {
      turnos: turnStarts.length,
      turnosDuplicados: dupKeys.length,
      resultados: results,
      turnoMs: { p50: pct(turnMs, 0.5), max: turnMs.length ? Math.max(...turnMs) : null },
      ataques: by("ai-attack").length,
      impactos: by("ai-attack").filter((e) => e.hit).length,
      vigilante: by("ai-watchdog").length,
      turnosConPestañaOculta: turnStarts.filter((e) => e.vis === "hidden").length,
      turnosConOtraEscena: turnStarts.filter((e) => e.viewing !== "esta").length,
      dañoJugadorAplicado: by("pc-damage-applied").length,
      dañoJugadorIgnorado: by("pc-damage-ignored").length,
      decididoPor: by("ai-target").reduce((o, e) => { const k = e.decidedBy ?? "basico"; o[k] = (o[k] ?? 0) + 1; return o; }, {})
    },
    llm: {
      planes: by("ai-llm-plan").length,
      ok: by("ai-llm-plan").filter((e) => e.ok).length,
      fallos: by("ai-llm-plan").filter((e) => !e.ok).map((e) => `${e.region} ${e.backend}: ${e.error}`).slice(-5),
      respaldoBasico: by("ai-llm-fallback").length,
      ms: { p50: pct(by("ai-llm-plan").filter((e) => e.ok).map((e) => e.ms), 0.5), max: Math.max(0, ...by("ai-llm-plan").map((e) => e.ms ?? 0)) },
      sustituciones: by("ai-substitute").length
    },
    poc5: {
      hiddenRetirados: by("gm-hide").filter((e) => e.action === "retirado del combate").map((e) => e.npc),
      entranPorRuido: by("combat-join-unseen").flatMap((e) => e.joined ?? []),
      descubiertos: by("combatant-revealed").map((e) => `${e.npc} (${e.why})`),
      busquedas: by("ai-seek").map((e) => `${e.npc}: ${e.mode}${e.ft !== undefined ? ` ${e.ft} ft` : ""}${e.note ? ` – ${e.note}` : ""}`),
      seLevanta: by("ai-stand-up").map((e) => `${e.npc} (−${e.costFt} ft)`),
      miedo: by("ai-fear").map((e) => `${e.npc} → ${e.source ?? "?"}`),
      ataquesConEstados: by("ai-attack").filter((e) => e.conditions?.length).map((e) => `${e.npc}→${e.target}: ${e.advMode} [${e.conditions.join(", ")}]${e.autoCrit ? " crítico automático" : ""}`),
      jugadoresConEstados: by("pc-attack").filter((e) => e.conditions?.length).map((e) => `${e.pc}→${e.target}: tiró ${e.advMode}, esperado ${e.expected}${e.autoCrit ? ", crítico automático" : ""}`),
      salvaciones: by("pc-save-damage").map((e) => `${e.pc}→${e.target} ${e.spell}: ${e.auto ?? `${e.total} vs CD ${e.dc}`} ×${e.multiplier} (${e.hpBefore}→${e.hpAfter})`),
      movimientoFallido: by("ai-move-fail").length,
      reintentos: by("ai-move-retry").map((e) => `${e.npc}: ${e.ok ? "ok" : "falla"}${e.note ? ` – ${e.note}` : ""}`),
      // v0.5.1
      grandes: by("ai-move").filter((e) => e.size).map((e) => `${e.npc} ${e.size}: ${e.ft} ft${e.squeezeCells?.length ? `, apretándose en ${e.squeezeCells.map((x) => `${x.c},${x.r}`).join(" ")}` : ""}${e.endsSqueezed ? " (termina apretado)" : ""}, ${e.action}`),
      apretado: by("ai-squeeze").map((e) => `${e.npc}: ${e.squeezing ? "se aprieta" : "deja de apretarse"}`),
      sigilo: [...by("stealth-hide").map((e) => `${e.pc}: ${e.ok ? `se esconde (${e.total})` : `no (${e.why})`}`),
        // v1.1.5 (#3): pasiva, tirada o Buscar (`mode`), y los intentos de Sigilo cancelados.
        ...by("stealth-check").filter((e) => !e.found).map((e) => `${e.by} no encuentra a ${e.pc} (${e.mode ?? "pasiva"} ${e.value ?? e.passive} < ${e.total})`),
        ...by("stealth-found").map((e) => `${e.by} encuentra a ${e.pc} (${e.mode ?? "pasiva"} ${e.value ?? e.passive} ≥ ${e.total})`),
        ...by("stealth-reroll-denied").map((e) => `${e.pc}: tirada de Sigilo cancelada (${e.why})`),
        ...by("stealth-ended").map((e) => `${e.pc} deja de estar escondido: ${e.why}`)],
      duplicados: by("combat-dedupe").map((e) => `${e.why}: ${e.removed.join(", ")}`),
      criticoJugador: by("pc-damage-applied").filter((e) => e.autoCritExpected).map((e) => `${e.pc}→${e.target}: ${e.crit ? "crítico" : "SIN crítico"} (${e.formulas?.join(", ")})`)
    },
    encuentros: by("encounter-start").slice(-3).map((e) => ({ escena: e.scene, grupo: `${e.party?.size} PJ nv ${e.party?.level}`, regiones: e.regions?.map((r) => `${r.region} [${r.dificultad}]: ${r.xp}/${r.presupuesto} XP – ${r.composicion}${r.aviso ? ` (${r.aviso})` : ""}`) }))
  };
  console.log(`${MOD} | informe`, r);
  return r;
}

/** v1.0.2: versiones del módulo y de los módulos que más influyen en el combate (para leer los registros). */
function moduleVersions() {
  const v = (id) => { const m = game.modules.get(id); return m ? `${m.version}${m.active ? "" : " (inactivo)"}` : null; };
  return { [MOD]: VERSION, "midi-qol": v("midi-qol"), dae: v("dae"), "times-up": v("times-up"), libWrapper: v("lib-wrapper"), socketlib: v("socketlib") };
}

/**
 * Exporta el registro a un JSON. v1.1.7: lee los archivos de los últimos `days` días (por defecto, los de la
 * configuración del registro, máx. 30) y solo lo posterior al último borrado.
 * @param {{ days?: number }} [o]
 * @returns {Promise<string>} nombre del archivo
 */
async function exportLog({ days, since: from = null, until = null } = {}) {
  const cfg = logStore.config();
  const n = Math.min(30, Math.max(1, Number(days) || cfg.retentionDays || 14));
  const cleared = game.settings.get(MOD, "logClearedAt") || null;
  const since = Math.max(cleared ?? 0, from ? new Date(from).getTime() : 0) || null;
  // v1.1.11 (#3): archivos + ajuste del mundo + memoria, sin duplicados; la cabecera dice de dónde sale cada cosa y los huecos.
  let events;
  let sources = null;
  try { const r = await logStore.collectAll({ days: n, since, until: until ? new Date(until).getTime() : null }); events = r.events; sources = r.sources; }
  catch (err) { events = allEvents(); sources = { error: String(err?.message ?? err) }; }
  if (!events.length) events = allEvents();
  const data = {
    module: MOD, version: game.modules.get(MOD)?.version, foundry: game.version,
    system: `${game.system.id} ${game.system.version}`, modules: moduleVersions(), exportedBy: game.user.name, exportedAt: new Date().toISOString(),
    log: { ...logStore.status(), days: n, since: since ? new Date(since).toISOString() : null, sources, gaps: V1111.logGaps(events) },
    report: report(), events
  };
  const json = JSON.stringify(data, null, 2);
  const name = `${MOD}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
  if (save) save(json, "application/json", name);
  else {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([json], { type: "application/json" })), download: name });
    a.click();
  }
  return name;
}

async function reset() {
  clearTimeout(flushTimer); flushTimer = null;
  await logStore.clear();
  // Los archivos no se pueden borrar desde un módulo: la exportación ignora lo anterior a esta marca.
  try { await game.settings.set(MOD, "logClearedAt", Date.now()); } catch (err) { /* sin ajuste (pruebas) */ }
  for (const k of Object.keys(state.counters)) state.counters[k] = 0;
  state.last = null; state.lastAi = null;
  renderHud();
  log("registro borrado");
}

/* ======================= Botones en los ajustes (sin consola) ======================= */

class ExportLogMenu extends foundry.applications.api.ApplicationV2 {
  render() {
    exportLog()
      .then((name) => ui.notifications.info(`${MOD}: registro exportado (${name}).`))
      .catch((err) => ui.notifications.error(`${MOD}: no se pudo exportar: ${err.message}`));
    return this;
  }
}

class ResetLogMenu extends foundry.applications.api.ApplicationV2 {
  render() {
    foundry.applications.api.DialogV2.confirm({
      window: { title: "Mazmorra: borrar registro" },
      content: "<p>¿Borrar el registro de eventos? Exporta antes si lo necesitas.</p>"
    }).then(async (yes) => {
      if (!yes) return;
      if (!isExecutor()) return ui.notifications.warn(`${MOD}: hazlo desde la cuenta ejecutora (GM-Servidor).`);
      await reset();
      ui.notifications.info(`${MOD}: registro borrado.`);
    });
    return this;
  }
}

/* ======================= Ciclo de partida (v0.6.0): enlace con scripts/dungeon ======================= */

// Lo rellena scripts/dungeon (para tokensOfActor). v0.7.0: también net, store y combatRequest.
const ext = { instanceSceneOf: null };

// v0.7.0: combate (scripts/combat/). Se crea en "init".
let combatApi = null;
// v1.1.0: conjuros y rasgos de los hostiles (scripts/ai/). Se crea en "init".
let aiActions = null;
let abilities = null; // v1.1.12 (#11)
let v1112 = null; // v1.1.12
let v111 = null; // v1.1.1
let windows = null; // v1.1.16: ventanas de uso, objetivo y hechizado
let v112 = null; // v1.1.2
let v113 = null; // v1.1.3
let creature = null; // v1.1.15
let v114 = null; // v1.1.4
let v115 = null; // v1.1.5
let v117 = null; // v1.1.7 (#22)
let v118 = null; // v1.1.8 (#7, #13, #14)
let v1117 = null; // v1.1.17
let v1118 = null; // v1.1.18
let v1119 = null; // v1.1.19
let v1120 = null; // v1.1.20
let v1121 = null; // v1.1.21
let v119 = null; // v1.1.9 (#4, #8, #13, #17)
let v1110 = null; // v1.1.10 (#6, #16, #19)
let v1111 = null; // v1.1.11 (#4: reacciones)

/** v0.7.0: empuja un token N casillas alejándolo del atacante (maestría Empujar), sin cruzar muros ni criaturas. */
async function pushToken(scene, fromTok, tok, cells = 2, { pull = false } = {}) {
  const g = gridInfo(scene);
  if (!g.ok) return { cells: 0, why: g.why };
  const steps = pull ? pushSteps(tokenCenter(tok, scene), tokenCenter(fromTok, scene), cells) : pushSteps(tokenCenter(fromTok, scene), tokenCenter(tok, scene), cells); // v1.1.19: acercar
  const occ = occupancy(scene, tok);
  const walls = moveWalls(scene, tok.level ?? null);
  const c0 = cellOf(tok, g);
  const w = Math.max(1, Math.round(tok.width ?? 1)), h = Math.max(1, Math.round(tok.height ?? 1));
  let ok = 0, why = "sin sitio";
  let prev = cellCenter(c0, g);
  for (const st of steps) {
    const cell = { c: c0.c + st.dc, r: c0.r + st.dr };
    const body = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) body.push(ckey(cell.c + i, cell.r + j));
    if (body.some((k) => occ.blockEnd.has(k))) { why = pull ? "hay otra criatura en medio" : "otra criatura detrás"; break; }
    const next = cellCenter(cell, g);
    if (wallsBlock(scene, "move", prev, next, null, walls).blocked) { why = pull ? "hay un muro en medio" : "un muro detrás"; break; }
    ok += 1;
    prev = next;
  }
  if (!ok) return { cells: 0, why };
  const dest = { c: c0.c + steps[ok - 1].dc, r: c0.r + steps[ok - 1].dr };
  const r = await teleport(tok, dest.c * g.size, dest.r * g.size);
  return { cells: r.ok ? ok : 0, why: r.ok ? "ok" : r.via };
}

/** v0.7.0: avisos de mapa para validar plantillas: lo que la visión y la IA del módulo no manejan. */
function mapWarnings(scene) {
  const out = [];
  const levels = scene.levels?.size ?? scene.levels?.length ?? 0;
  if (levels > 1) out.push(`${levels} niveles (v14): la IA y la visión del módulo no cruzan niveles; los hostiles de otro nivel no ven a los PJ ni encuentran camino`);
  const elevRegions = [...(scene.regions ?? [])].filter((r) => [...(r.behaviors ?? [])].some((b) => /changeLevel|elevation|teleportToken/i.test(String(b.type ?? ""))));
  if (elevRegions.length) out.push(`${elevRegions.length} región(es) de cambio de nivel, elevación o teletransporte: la IA no las usa para moverse`);
  const d = scene.environment?.darknessLevel ?? 0;
  const off = scene.lights.filter((l) => !l.hidden && !l.config?.negative && !lightActive(l.config, d)).length;
  if (off) out.push(`${off} luz(ces) apagadas con la oscuridad actual (${d}): solo se encienden en otro rango de oscuridad`);
  const neg = scene.lights.filter((l) => !l.hidden && l.config?.negative).length;
  if (neg) out.push(`${neg} fuente(s) de oscuridad: dentro no hay luz (tampoco la global)`);
  const doors = scene.walls.filter((w) => w.door === C().DOOR.DOOR && w.ds === C().DOOR_STATE.CLOSED).length;
  if (doors) out.push(`${doors} puerta(s) cerradas: los hostiles inteligentes las abren (ajuste "Los hostiles abren puertas")`);
  // v1.0.1: cuadrícula no cuadrada (sin cuadrícula o hexagonal): la IA funciona con una cuadrícula virtual, pero los
  // tokens no caen en casillas y las distancias pueden no coincidir con las de Foundry.
  // v1.1.0 (punto 15): como mucho una región de jefe.
  const bosses = encounterRegions(scene).filter((r) => r.boss);
  if (game.modules?.get?.("looter")?.active) out.push("Looter está activo: su ventana de recompensas se cierra sola en los combates del módulo (las recompensas las da la mazmorra al completarla)");
  if (bosses.length > 1) out.push(`${bosses.length} regiones de jefe (${bosses.map((r) => r.region.name).join(", ")}): se recomienda una sola`);
  for (const b of bosses) if (!b.style && !(b.region.getFlag?.(MOD, "boss") ?? b.region.flags?.[MOD]?.boss)?.actorUuid) out.push(`${b.region.name}: sin tipo de mapa (Jefe-<ID>-<tipo 1–5>) ni jefe fijo: no se puebla`);
  const gt = scene.grid?.type ?? globalThis.CONST?.GRID_TYPES?.SQUARE ?? 1;
  if (gt !== (globalThis.CONST?.GRID_TYPES?.SQUARE ?? 1)) out.push("cuadrícula no cuadrada (sin cuadrícula o hexagonal): la IA usa una cuadrícula cuadrada virtual; se recomienda cuadrícula cuadrada");
  // v1.1.8 (#2): INICIO a la vista de una región de encuentro (sin muros entre medias): el combate empieza al llegar
  // (04/12 Peñaverde nivel 3; 05/12 Mina de Hein nivel 2). Aviso: la luz y los sentidos dependen de la partida.
  try { out.push(...startInSightWarnings(scene)); } catch (err) { out.push(`no se pudo revisar INICIO: ${err.message}`); }
  return out;
}

/** v1.1.8 (#2): rayos de visión (solo muros) desde las casillas de INICIO al centro y las casillas de cada región de encuentro. */
function startInSightWarnings(scene) {
  const start = [...(scene.regions ?? [])].find((r) => String(r.name ?? "").trim().toUpperCase() === "INICIO");
  if (!start) return [];
  const g = gridInfo(scene);
  const cellsOf = (region, max) => {
    const out = [];
    for (let c = g.minC; c <= g.maxC && out.length < max; c++) for (let r = g.minR; r <= g.maxR && out.length < max; r++) {
      const p = { x: c * g.size + g.size / 2, y: r * g.size + g.size / 2 };
      if (pointInRegion(region, p)) out.push(p);
    }
    return out;
  };
  const from = cellsOf(start, 12);
  const rays = [];
  for (const er of encounterRegions(scene)) {
    const to = cellsOf(er.region, 40);
    for (const a of from) for (const b of to) rays.push({ region: er.region.name, blocked: wallsBlock(scene, "sight", a, b, null).blocked });
  }
  return V118.startInSightWarnings(rays, { globalLight: globalLightActive(scene) });
}

// v0.7.0: contexto para scripts/combat/ (funciones internas de este archivo).
const combatCtx = {
  defend: (kind) => v1118?.defend(kind) ?? null, // v1.1.18 (#13)
  clockFor: (userId) => clockFor(userId), // v1.1.20 (#4)
  edgeLost: (a, t, act) => lostEdgeFor(a, t, act), // v1.1.20 (#9)
  MOD, state, isExecutor: () => state.executor, // v1.1.7 (#5)
  addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html),
  isPC: (t) => isPC(t), hpOf: (t) => hpOf(t), isAlive: (t) => isAlive(t), hasStatus: (t, st) => hasStatus(t, st),
  isDead: (a) => isDeadActor(a), get SAVE_AUTOFAIL() { return SAVE_AUTOFAIL_STR_DEX; },
  onPcDamaged: (...a) => pcDamagedElsewhere(...a), markPcDead: (...a) => markPcDead(...a), markDefeated: (t) => markDefeated(t),
  checkCombatEnd: (c, via) => checkCombatEnd(c, via), turnKey: (c) => turnKey(c), extendAiDeadline: (id, ms) => extendAiDeadline(id, ms),
  unstickCombat: (c, who) => unstickCombat(c, who), // v1.1.7 (#20)
  pushToken: (...a) => pushToken(...a), net: () => ext.net,
  v111: () => v111, tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), coverOf: (sc, a, t) => coverOf(sc, a, t), tokensOfActor: (a) => tokensOfActor(a), // v1.1.1
  v115: () => v115, // v1.1.5 (#2): la economía avisa de cada uso de ataque para devolver la acción si no hay tirada
  v114: () => v114, // v1.1.7 (#23): War Caster con trucos de hoja (ataque de oportunidad)
  v117: () => v117, // v1.1.7 (#22): nivel real de los lanzamientos para Espíritus guardianes
  v119: () => v119 // v1.1.9 (#4): armas arrojadizas
};

/** Encuentros de una instancia: repuebla si procede (como al activar una escena) y sortea con nivel, tamaño y dificultad forzados. */
// v0.6.0.2: en una instancia se puebla SIEMPRE cada región según su tipo, para el nivel del grupo y con la dificultad
// desplazada por la sala; después se sortea con el mismo desplazamiento.
async function startInstanceEncounters(scene, { level, size, difficultyOffset = 0, reason = "instancia" } = {}) {
  requireExecutor();
  if (!encounterRegions(scene).length) return { skipped: "sin regiones de encuentro" };
  // v1.1.1 (punto 25): en Aprendiz (−2), tope de CR por criatura (nivel − 1; −2 en SOLO; mínimo 1/4).
  const crCap = difficultyOffset <= -2 ? V111.apprenticeCrCap(level, size) : null;
  const cap = crCap !== null ? { crCap } : {};
  const populate = await populateScene(scene, { reason, levels: [level, level], difficultyOffset, ...cap });
  // v1.1.16 (#8): se mira antes si alguna región se quedaría sin encuentro y se puebla otra vez, una, a la medida de este grupo.
  const emptyOf = (s) => (s?.regions ?? []).filter((r) => !(r.xp > 0));
  for (const r of emptyOf(await startEncounters(scene, { dryRun: true, force: true, level, size, difficultyOffset, reason, ...cap }))) {
    await addEvent({ type: "encounter-empty", scene: scene.name, region: r.region, why: r.aviso, action: "se vuelve a poblar" });
    populate.push(...await populateScene(scene, { reason, levels: [level, level], difficultyOffset, regions: [r.region], maxXp: r.presupuesto, refill: true, ...cap }));
  }
  const summary = await startEncounters(scene, { force: true, level, size, difficultyOffset, reason, ...cap });
  for (const r of emptyOf(summary)) {
    await addEvent({ type: "encounter-empty", scene: scene.name, region: r.region, why: r.aviso, action: "se queda vacía" });
    ui.notifications?.warn?.(`Mazmorra "${scene.name}": ${r.region} se queda vacía (${r.aviso}).`);
  }
  return { ...summary, populate, ...(crCap !== null ? { crCap } : {}) };
}

/**
 * v1.1.1 (punto 25.5, 1.0.1 #5): el grupo pierde miembros → se recalculan las regiones que nadie ha tocado todavía (sin
 * combate, sin criaturas heridas, muertas o que hayan actuado) con el nuevo tamaño del grupo.
 */
async function recalcUntouchedRegions(scene, { level, size, difficultyOffset = 0, reason = "grupo más pequeño" } = {}) {
  requireExecutor();
  const touched = new Set();
  for (const t of scene.tokens) {
    const reg = t.getFlag(MOD, "encounter");
    if (!reg || isPC(t) || t.getFlag(MOD, "ignore")) continue;
    const hp = hpOf(t);
    const inCombat = game.combats.some((c) => c.combatants.some((x) => x.tokenId === t.id));
    if (inCombat || !isAlive(t) || (hp.max && hp.value < hp.max) || (Number(t.getFlag(MOD, "turnsTaken")) || 0) > 0) touched.add(reg);
  }
  const regions = encounterRegions(scene).map((r) => r.region.name).filter((n) => !touched.has(n));
  if (!regions.length) { await addEvent({ type: "encounter-recalc", scene: scene.name, size, regions: [], note: "todas las regiones ya están tocadas" }); return { regions: [] }; }
  const crCap = difficultyOffset <= -2 ? V111.apprenticeCrCap(level, size) : null;
  const summary = await startEncounters(scene, { force: true, level, size, difficultyOffset, reason, regions, ...(crCap !== null ? { crCap } : {}) });
  await addEvent({ type: "encounter-recalc", scene: scene.name, size, regions, touched: [...touched] });
  return summary;
}

const core = {
  MOD, VERSION, state, ext, C, log, pcHpSnapshot,
  // v1.1.2 (punto 20): ¿se va a jugar en modo alternativo? (en el ejecutor) y preguntas a los jugadores.
  altModeReasons: () => {
    const st = midiStatus(MOD);
    let hiddenTab = "planB";
    try { hiddenTab = game.settings.get(MOD, "midiHiddenTab") ?? "planB"; } catch (err) { /* sin registrar */ }
    if (!st.use) return []; // v1.1.15: el motor propio es el normal; no hay «modo alternativo»
    const out = V112.altModeReasons({ midiInstalled: st.installed, midiActive: st.active, midiMode: st.mode, tabHidden: globalThis.document?.visibilityState === "hidden", hiddenTabSetting: hiddenTab });
    // v1.1.6 (#16): sin ninguna escena en pantalla, Midi no resuelve los ataques de la IA. Se intenta abrir una; si no hay
    // ninguna que abrir, se avisa como modo alternativo antes de entrar.
    if (globalThis.canvas && !globalThis.canvas.scene && st.active) {
      ensureExecutorView("sala").catch(() => {});
      if (!game.scenes.active && !game.scenes.some((sc) => sc.getFlag?.(MOD, "instance"))) out.push("el ejecutor no tiene ninguna escena en pantalla");
    }
    return out;
  },
  altModeLimits: () => V112.ALT_MODE_LIMITS,
  beforeRestore: (actor) => v119?.returnThrown(actor, { why: "salida de la mazmorra" }), // v1.1.9 (#4)
  executorHiddenMs: () => (state.executor && state.hiddenSince ? Date.now() - state.hiddenSince : 0), // v1.1.4 (#20)
  askUser: (args) => combatApi?.prompts?.ask(args) ?? Promise.resolve({ answered: false, why: "sin ventanas" }),
  addEvent, say, isPC, hpOf, isAlive, isExecutor, designatedExecutor, configuredExecutorName,
  encounterRegions, parseEncounterRegion, pointInRegion, tokenInRegion, styleKey, freeCellsInRegion, occupiedCells, gridOf,
  MAP_TYPES, MAP_STYLES, resetLog: reset, exportLog, populateScene, onPcDamaged,
  startInstanceEncounters, crToXp, DIFF_LABELS, mapWarnings,
  recalcUntouchedRegions, SELECTOR: V111.SELECTOR, selectorOf: V111.selectorOf, validSelector: V111.validSelector, coverageMatrix: (sc) => coverageMatrix(sc), // v1.1.1
  llmWarmup: (why) => llmWarmup(why), flushEvents: () => flushEvents(), // v1.0.1
  arrivalWarning: (actor) => arrivalWarning(actor), // v1.1.0
  checkStalls: (via) => checkStalledNpcTurns(via), // v1.1.10 (#2): una huida denegada «no es tu turno» comprueba si está parado
  refreshSpectator: (why) => v119?.refreshSpectatorVision(why), // v1.1.10 (#1)
  sheetCheck: (actor, opts) => v1110?.sheetCheck(actor, opts) ?? Promise.resolve([]), // v1.1.10 (#19)
  // v1.1.10 (#1): niebla del espectador (copia de la del creador de la sala, en el ejecutor).
  spectatorFog: initSpectatorFog({ addEvent: (e) => addEvent(e), push: (type, payload) => ext.net?.push(type, payload), state: () => ext.store?.get() ?? { runs: {} } })
};

/**
 * v1.1.0: un hostil pierde PG.
 *  - Punto 4: si había huido (flag fled), vuelve: se le quita el flag y la visión lo mete otra vez en el combate.
 *  - Punto 11: si se concentra, tira la salvación de Constitución sola (CD = máx. 10 o la mitad del daño, tope 30) y
 *    pierde la concentración si falla. En GM-Servidor nadie pulsaría la tarjeta de dnd5e.
 */
async function npcHpLoss(actor) {
  if (!actor || actor.type === "character") return;
  state.npcHp ??= new Map();
  const key = actor.uuid;
  const now = Number(actor.system?.attributes?.hp?.value);
  const prev = state.npcHp.get(key);
  state.npcHp.set(key, now);
  if (!Number.isFinite(prev) || !(now < prev)) return;
  const dmg = prev - now;
  for (const t of tokensOfActor(actor)) {
    if (t.getFlag(MOD, "fled") && isAlive(t)) {
      await t.unsetFlag(MOD, "fled");
      await addEvent({ type: "ai-flee-back", npc: t.name, why: "le atacan", damage: dmg });
      schedule(t.parent, { kind: "huido-atacado", doc: t.name });
    }
  }
  if (!S1("npcConcentration", true) || !isAlive({ actor }) || !actor.statuses?.has?.("concentrating")) return;
  if (!tokensOfActor(actor).some((t) => ourCombat(t.parent?.id))) return;
  const dc = Math.min(30, Math.max(10, Math.floor(dmg / 2)));
  let total = null;
  try {
    const res = typeof actor.rollConcentration === "function"
      ? await actor.rollConcentration({ target: dc }, { configure: false }, { create: true })
      : await actor.rollSavingThrow({ ability: "con", target: dc }, { configure: false }, { create: true });
    total = (Array.isArray(res) ? res[0] : res)?.total ?? null;
  } catch (err) { await addEvent({ type: "error", where: "npc-concentration", msg: err.message }); return; }
  const kept = total !== null && total >= dc;
  if (!kept && actor.statuses?.has?.("concentrating")) await actor.endConcentration?.().catch(() => {});
  await addEvent({ type: "ai-concentration", npc: actor.name, damage: dmg, dc, total, kept });
}

/** v1.1.0 (punto 23): aviso al entrar si el PJ llega sin velocidad o con un efecto que la reduce. */
/** v1.1.1 (punto 30.6): rasgos defensivos y sentidos del PJ al entrar (para revisar fichas mal importadas). */
function defensesText(actor) {
  if (!actor) return "";
  const tr = actor.system?.traits ?? {};
  const val = (x) => [...(x?.value ?? [])];
  const DMG = { acid: "ácido", bludgeoning: "contundente", cold: "frío", fire: "fuego", force: "fuerza", lightning: "relámpago", necrotic: "necrótico", piercing: "perforante", poison: "veneno", psychic: "psíquico", radiant: "radiante", slashing: "cortante", thunder: "trueno" };
  return V111.defensesSummary({ di: val(tr.di), dr: val(tr.dr), dv: val(tr.dv), ci: val(tr.ci).map((c) => STATUS_ES[c] ?? c), ciCustom: tr.ci?.custom ?? "", senses: actorSenses(actor) }, DMG);
}

function arrivalWarning(actor) {
  if (!actor) return null;
  const imm = v113?.critImmunityOf(actor); // v1.1.3 (#4)
  const def = [defensesText(actor), imm ? `los críticos contra él son impactos normales (${imm.item ?? "efecto"})` : ""].filter(Boolean).join("; ");
  if (def) addEvent({ type: "pc-defenses", pc: actor.name, text: def });
  if (!combatApi?.speedBreakdown) return null;
  const sb = combatApi.speedBreakdown(actor);
  const reduced = sb.base && sb.now < sb.base;
  if (!reduced && !(sb.now <= 0)) return null;
  const why = combatApi.P.speedExplain(sb);
  addEvent({ type: "pc-speed", pc: actor.name, breakdown: sb, text: why }); // v1.1.4 (#10): desglose completo en el registro
  return `${actor.name} entra en la mazmorra con velocidad ${sb.now} ft. ${why ?? ""} Revisa los efectos de tu ficha si no es lo que esperas.`.replace(/\s+/g, " ").trim();
}

// Pruebas en Node (sin Foundry): expone el core y algunas funciones internas.
if (globalThis.__MAZMORRA_TEST__) globalThis.__mazmorra = { core, combatSides, addEvent, allEvents, flushEvents, coverOf, autoInit, logStore, untieSameActor, ensureCombat, evaluate, pcDownedTurn, onPcDamaged, castsSpell, messageKind, state, syncUnconscious, movementBlock, computeSightings, canSee, combinedMods, targetForAttack, gridInfo, locates, npcTurn,
  isLit, approachPath, doorsOnPath, closedDoors, moveWallsNoDoors, mapWarnings, doAttack, onPcRollMessage, onPcSaveUsage, applyAllyHealing, driveTurn, extendAiDeadline, checkStart, pcHpChanged, moduleVersions, report, getCombatApi: () => combatApi,
  checkCombatEnd, checkPcTurns, armPcTurn, npcHpLoss, runRiders, attackOptions, resolvePlan, loadCatalog, getAiActions: () => aiActions, repairJson, arrivalWarning, npcSave, legendaryAfterTurn, oaAgainstPc, moveWithOa, blockIncomplete, gridInfo, parseEncounterRegion, mapWarnings2: mapWarnings, // v1.1.0
  onStealthRoll, conditionMods, getV113: () => v113, getCreature: () => creature, getV111: () => v111, // v1.1.3
  checkStealth, npcSearch, getV115: () => v115, // v1.1.5
  getV118: () => v118, getV114: () => v114, getV117: () => v117, findPath, dangerCells, startInSightWarnings, llmChat, fleeTurn, // v1.1.8
  passTurnIf, checkStalledNpcTurns, noteTurnChange, getV119: () => v119, getV1110: () => v1110, approachAlly, // v1.1.10
  npcTurnStartRecover, // v1.1.13
  startInstanceEncounters, getWindows: () => windows, combatCtx, // v1.1.16
  turnKey, getV1117: () => v1117, getV1118: () => v1118, getV1119: () => v1119, getV1120: () => v1120, getV1121: () => v1121, ext, fixTurnSlip, markDefeated, lostEdgeFor, worldCopyOf, clockFor, seerFor, rollRecharges, migrateTurnWarn, getV1111: () => v1111, hpSource, checkStalledNpcTurns, pushToken, resolveHeldAttacks, runAttacks, npcTurn, checkStealth, getPcUse: () => pcUse, hasActed, onPreRollAttack, startByAttack, playableHere, noteLostSession }; // v1.1.17

/* ======================= Init ======================= */

Hooks.once("init", () => {
  registerMigrationSetting(MOD); // v1.0.0
  setOwner(() => !combatApi?.useMidi?.()); // v1.1.15
  silenceConcentration(MOD); // v1.1.15
  standasideEarly(); // v1.1.21 (#9): antes que los hooks de CAT
  Hooks.on("dnd5e.preRollAttack", (config) => onPreRollAttack(config));
  Hooks.on("dnd5e.preRollDamage", (config, dialog) => onPreRollDamage(config, dialog));
  Hooks.on("dnd5e.postDamageRollConfiguration", (rolls, config) => onPostDamageConfig(rolls, config));
  const gmChoices = Object.fromEntries((game.data.users ?? []).filter((u) => u.role >= 3).map((u) => [u._id, u.name]));
  const reg = (key, data) => game.settings.register(MOD, key, { scope: "world", ...data });
  reg("executorUser", {
    name: "Cuenta GM ejecutora", hint: "GM que ejecuta la mazmorra (el navegador que dejas abierto). Vacío = activeGM de Foundry.",
    config: true, type: String, default: "", choices: { "": "Automático (activeGM de Foundry)", ...gmChoices }, onChange: () => refreshExecutor()
  });
  reg("fallbackToActiveGM", {
    name: "Relevo si la cuenta ejecutora no está conectada", hint: "Desactivado: sin la cuenta ejecutora nadie ejecuta (mazmorra en pausa).",
    config: true, type: Boolean, default: false, onChange: () => refreshExecutor()
  });
  // v1.1.9 (#11): socketlib (Midi-QOL, DAE…) y dnd5e mandan su trabajo de GM a game.users.activeGM, que Foundry elige
  // entre los GM conectados. Con esto, el GM activo es la cuenta ejecutora (si está conectada) en todos los navegadores.
  reg("gmAuthority", {
    name: "Tareas de GM de Midi-QOL, DAE y dnd5e en la cuenta ejecutora",
    hint: "Activado: con varios GM conectados, lo que esos módulos mandan «al GM» lo hace la cuenta ejecutora (si está conectada). Con «Automático» o sin la cuenta conectada, elige Foundry.",
    config: true, type: Boolean, default: true
  });
  state.gmAuthority = installGmAuthority({
    mod: MOD,
    Users: foundry.documents?.collections?.Users ?? globalThis.Users ?? null,
    User: foundry.documents?.User ?? globalThis.User ?? null,
    libWrapper: game.modules.get("lib-wrapper")?.active ? globalThis.libWrapper ?? null : null,
    getConfig: () => ({ enabled: game.settings.get(MOD, "gmAuthority"), configuredId: game.settings.get(MOD, "executorUser") }),
    getUsers: () => game.users ?? []
  });
  reg("combatScope", {
    name: "Quién entra en el combate", config: true, type: String, default: "party",
    choices: { party: "Todos los PJ de la escena + hostiles vistos", involved: "Solo PJ implicados + hostiles vistos" }
  });
  reg("npcSightTriggers", {
    name: "Un hostil que ve a un PJ también dispara el encuentro", hint: "Aunque el PJ no lo vea (p. ej. invisible o en la oscuridad).",
    config: true, type: Boolean, default: true
  });
  reg("npcAmbushAdvantage", {
    name: "Ventaja en iniciativa al hostil que ve sin ser visto", config: true, type: Boolean, default: true
  });
  reg("hiddenTrigger", { name: "Los hostiles ocultos por el GM disparan el encuentro", config: true, type: Boolean, default: false });
  reg("maxDistanceFt", { name: "Distancia máxima en zonas iluminadas (ft, 0 = sin límite)", config: true, type: Number, default: 0 });
  reg("encounterTriggerFt", {
    name: "Distancia máxima para empezar un encuentro (ft, 0 = sin límite)", hint: "Un hostil y un PJ que se ven más lejos no empiezan el combate ni se suman a uno en marcha hasta acercarse. Ya en combate, los hostiles siguen localizando a los PJ como antes.",
    config: true, type: Number, default: 120
  });
  reg("crossCheckCanvas", { name: "Contrastar muros con el backend de Foundry si la escena está en pantalla", config: true, type: Boolean, default: true });
  reg("initiativeTiePc", { name: "Empate de iniciativa entre un PJ y un hostil: primero el PJ", config: true, type: Boolean, default: true });
  reg("initiativeTimeoutSec", {
    name: "Plazo para que los jugadores tiren iniciativa (s)", hint: "Al vencer, el módulo tira por los que falten y empieza el combate.",
    config: true, type: Number, default: 60
  });
  reg("aiEnabled", {
    name: "IA de los hostiles", hint: "Los hostiles juegan su turno solos (objetivo, movimiento, multiataque y ataques cuerpo a cuerpo o a distancia).",
    config: true, type: Boolean, default: true
  });
  reg("aiTurnTimeoutSec", {
    name: "Tiempo máximo de un turno de la IA (s)", hint: "Vigilante: si un turno se cuelga, se registra y se pasa el turno.",
    config: true, type: Number, default: 30
  });
  // v1.1.18 (#8)
  reg("npcTurnPauseSec", { name: "Pausa antes del turno de una criatura (s)", hint: "Para que los jugadores puedan seguir el combate. Con 0, sin pausa.", config: true, type: Number, default: 5, range: { min: 0, max: 15, step: 0.5 } });
  reg("npcAttackPauseSec", { name: "Pausa entre los ataques de una criatura (s)", hint: "Entre dos ataques, conjuros o rasgos del mismo turno. Con 0, sin pausa.", config: true, type: Number, default: 2, range: { min: 0, max: 10, step: 0.5 } });
  // v1.1.0 – Bloque A: IA de los hostiles (sin ajustes por token).
  reg("npcFlee", { name: "Los hostiles huyen con pocos PG", hint: "Menos los jefes, los constructos, los cienos, los muertos vivientes y las criaturas sin mente (Int ≤ 3). El que huye y deja de verse sale del combate sin dar XP ni loot; vuelve si le atacan.", config: true, type: Boolean, default: true });
  reg("npcFleeHpPct", { name: "Huyen con los PG por debajo de (%)", config: true, type: Number, default: 25, range: { min: 5, max: 60, step: 5 } });
  reg("npcHeal", { name: "Los hostiles se curan y curan a sus aliados", hint: "Con conjuros, rasgos o pociones de curación de su ficha.", config: true, type: Boolean, default: true });
  reg("npcHealSelfPct", { name: "Se curan con los PG por debajo de (%)", config: true, type: Number, default: 50, range: { min: 10, max: 90, step: 5 } });
  reg("npcHealAllyPct", { name: "Curan a un aliado con los PG por debajo de (%)", config: true, type: Number, default: 35, range: { min: 10, max: 90, step: 5 } });
  reg("npcAreaSpells", { name: "Los hostiles usan áreas contra grupos de PJ", hint: "Conjuros y rasgos con área (bola de fuego, aliento…). Los inteligentes no pillan a sus aliados.", config: true, type: Boolean, default: true });
  reg("npcConcentration", { name: "Concentración de los hostiles automática", hint: "Al recibir daño, el hostil concentrado tira la salvación de Constitución solo. La IA no lanza otro conjuro de concentración mientras mantiene uno.", config: true, type: Boolean, default: true });
  reg("flankingAdvantage", { name: "Regla opcional de flanqueo (ventaja)", hint: "Cuerpo a cuerpo con un aliado en la casilla opuesta del objetivo: ventaja (plan B). Los hostiles buscan flanquear aunque esté desactivada.", config: true, type: Boolean, default: false });
  reg("pcTurnSec", {
    name: "Plazo del turno de un PJ (s, 0 = sin plazo)", hint: "Sin GM nadie pasa el turno de un jugador ausente. Al vencer, el turno pasa solo y queda en el chat.",
    config: true, type: Number, default: 180
  });
  reg("pcTurnOfflineSec", { name: "Turno de un jugador desconectado (s, 0 = como los demás)", hint: "Si el jugador al que le toca está desconectado, su turno pasa a estos segundos. Si vuelve antes, recupera el plazo normal.", config: true, type: Number, default: 30 }); // v1.1.17
  reg("pcTurnWarnSec", { name: "Aviso al jugador a los (s)", config: false, type: Number, default: 120 }); // hasta la 1.1.19
  reg("turnWarnMigrated", { config: false, type: Boolean, default: false });
  reg("pcTurnWarnLeftSec", { name: "Cuenta atrás del turno: últimos (s)", hint: "En la pantalla del jugador al que le toca. A los 30 s se destaca. 0 = sin cuenta atrás.", config: true, type: Number, default: 60, range: { min: 0, max: 180, step: 5 } });
  reg("askSound", { name: "Sonido cuando el módulo te pregunta algo", hint: "Reacciones, salvaciones y ataques de oportunidad. Cada uno lo elige en su navegador.", scope: "client", config: true, type: Boolean, default: true });
  reg("chatRetentionDays", { name: "Borrar del chat los mensajes de las mazmorras a los (días)", hint: "Solo mensajes del módulo y tiradas hechas en una mazmorra, cuando no hay ninguna partida. Lo que escriben los jugadores no se toca. No se pueden recuperar. 0 = nunca.", config: true, type: Number, default: 7, range: { min: 0, max: 90, step: 1 } });
  reg("autoSkipNpcTurns", {
    name: "Sin IA: pasar solos los turnos de los hostiles", hint: "Solo si la IA está desactivada. Desactiva ambos para que el GM los juegue a mano.",
    config: true, type: Boolean, default: true
  });
  reg("closeXpAwardDialogs", {
    name: "Cerrar las ventanas de repartir XP al terminar un combate", hint: "Otros módulos (o el sistema) pueden abrir una ventana de experiencia al terminar un combate. En las mazmorras la XP se entrega al completarla: aceptar esa ventana la daría dos veces.",
    config: true, type: Boolean, default: true
  });
  reg("applyNpcDamageToPcs", { name: "Aplicar automáticamente a los PJ el daño de los hostiles", config: true, type: Boolean, default: true });
  reg("midiHiddenTab", {
    name: "Ataques de la IA con la pestaña del ejecutor oculta (retirado en la 1.1.15)",
    config: false, type: String, default: "planB", choices: { planB: "Plan B del módulo (recomendado)", midi: "Midi-QOL igualmente" }
  });
  reg("defeatMode", {
    name: "Derrota del grupo", hint: "Cuándo se pierde el combate (y la mazmorra). Al caer todos a 0 PG: como en la 0.x. Tras las salvaciones contra la muerte: los PJ a 0 PG tiran sus salvaciones en su turno; se pierde cuando todos están muertos o estabilizados a 0 PG (un 20 natural levanta al PJ).",
    config: true, type: String, default: "zero", choices: { zero: "Al caer todos a 0 PG", deathSaves: "Tras las salvaciones contra la muerte" }
  });
  reg("autoDeathSaves", {
    name: "Salvaciones contra la muerte automáticas", hint: "PJ a 0 PG en su turno: el módulo tira la salvación y pasa el turno. Daño a 0 PG = fallos; 3 fallos o daño masivo = muerto.",
    config: true, type: Boolean, default: true
  });
  reg("deathStableHeal", {
    name: "Estable (3 éxitos) recupera 1 PG al momento", hint: "Desactivado = reglas 2024: queda estable a 0 PG (1 PG tras 1d4 horas); solo un 20 natural da 1 PG.",
    config: true, type: Boolean, default: false
  });
  reg("playerDamageMode", {
    name: "Daño de los jugadores a los hostiles", hint: "Se aplica al objetivo marcado (tecla T) al tirar el daño.",
    config: true, type: String, default: "hit",
    choices: { hit: "Automático si la tirada de ataque impactó", always: "Automático siempre", off: "Manual (GM)" }
  });
  reg("aiMode", {
    name: "Motor de decisión de los hostiles", hint: "LLM: al iniciar el mapa, una petición por región devuelve la rotación de acciones de cada criatura (backends del navegador ejecutor). Sin LLM o si falla, motor básico.",
    config: true, type: String, default: "llm", choices: { llm: "LLM con respaldo al motor básico", basic: "Solo motor básico" }
  });
  reg("llmTimeoutSec", {
    name: "Tiempo máximo de la petición al LLM por región (s)", hint: "Por backend. La petición se hace al iniciar el mapa y no bloquea el combate.",
    config: true, type: Number, default: 45
  });
  reg("deflectAttacks", { name: "Desviar ataques del monje (ventana del módulo)", hint: "v1.1.2: al impactar con daño contundente, perforante o cortante, antes de tirar el daño. Con Midi y en el plan B. Midi deja de ofrecer la actividad por su cuenta.", config: true, type: Boolean, default: true });
  // v1.1.11 (#4): reacciones de los jugadores (Shield, Cutting Words, Silvery Barbs, Uncanny Dodge, Absorb Elements, Hellish Rebuke).
  reg("pcReactions", { name: "Reacciones de los jugadores (ventana del módulo)", hint: "v1.1.11: Escudo, Palabras cortantes, Púas plateadas, Esquiva asombrosa, Absorber elementos y Reprensión infernal se ofrecen cuando toca (también contra los ataques a aliados, si la regla lo permite). Desde la ficha no se pueden usar durante un combate de la mazmorra.", config: true, type: Boolean, default: true });
  reg("reactionPromptSec", { name: "Reacciones: segundos para contestar", hint: "v1.1.11: el ataque del PNJ espera la respuesta (8–20 s).", config: true, type: Number, default: 15, range: { min: 8, max: 20, step: 1 } });
  reg("deflectRedirectFt", { name: "Desviar ataques: distancia para redirigir (ft)", hint: "Regla de casa (02/12): 5 ft también contra ataques a distancia (la regla 2024 permite 60 ft).", config: true, type: Number, default: 5, range: { min: 5, max: 60, step: 5 } });
  reg("escapePrompt", { name: "Ventana para librarse de Agarrado o Apresado", hint: "v1.1.2: al empezar el turno del PJ (gasta su acción) y repetir salvaciones al terminarlo.", config: true, type: Boolean, default: true });
  // v1.1.8 (#13): retirada (reglas 2024). Se registra sin mostrar para no romper mundos que la tengan guardada.
  reg("endMovableMarks", { name: "Hex y Marca del cazador terminan con el combate (retirada en la 1.1.8)", config: false, type: Boolean, default: false });
  reg("llmLog", { name: "Registrar el intercambio con el LLM", hint: "v1.1.2: guarda en el log de GM-Auto el prompt enviado y la respuesta del LLM (sin claves ni cabeceras; 32 KB por entrada).", config: true, type: Boolean, default: true });
  reg("llmRotationTurns", { name: "Turnos de rotación que pide el LLM", hint: "Después se repiten en ciclo.", config: true, type: Number, default: 3, range: { min: 1, max: 10, step: 1 } });
  game.settings.register(MOD, "llmBackends", { scope: "client", config: false, type: Array, default: [] });
  initDungeon(core); // v0.6.0: ajustes, hooks y API del ciclo de partida
  // v0.7.0: combate (Midi-QOL, economía de acciones, maestrías, daño directo…). Ajustes aquí; hooks del cliente en ready.
  combatApi = initCombat(combatCtx);
  windows = initWindows({ MOD, addEvent: (e) => addEvent(e), isExecutor: () => state.executor, net: () => ext.net, charmersOf: (a) => v111?.charmersOf(a) ?? [] }); // v1.1.16
  ext.combatRequest = (userId, data) => (data?.op === "mark-place" ? v1121.placeMark(game.users.get(userId), data) : data?.op === "sneak" ? pcSneak(game.users.get(userId), data) : data?.op === "dodge" ? v1118.handleDodge(game.users.get(userId), data) : data?.op === "preserve-life" ? v1117.handlePreserve(game.users.get(userId), data) : data?.op === "pc-use" ? pcUse.handle(game.users.get(userId), data) : data?.op === "pc-area-end" ? pcUse.endAreas(game.users.get(userId), data) : data?.op === "detach" && v113 ? v113.handleRequest(userId, data)
    : v114?.OPS?.has(data?.op) ? v114.handleRequest(userId, data) : combatApi.handleRequest(userId, data)); // v1.1.3, v1.1.4
  abilities = initAbilities({ MOD, addEvent: (e) => addEvent(e), useMidi: () => !!combatApi?.useMidi?.() }); // v1.1.12 (#11), v1.1.14
  aiActions = initAiActions({
    MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), hpOf: (t) => hpOf(t), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t),
    markDefeated: (t) => markDefeated(t), onPcDamaged: (...a) => onPcDamaged(...a), combatApi: () => combatApi, markPcDead: (a, why) => markPcDead(a, why), // v1.1.2
    avgDamage: (a, o) => avgDamage(a, o), checkEndFor: (t) => (t?.actor ? checkEndForActor(t.actor, "conjuro") : null),
    v111: () => v111, creature: () => creature, // v1.1.1, v1.1.15
    // v1.1.18 (#12): Hellish Rebuke también tras el daño de un conjuro o un rasgo (Golpe con escudo).
    onPcHurt: ({ scene, attacker, target, lost }) => (lost > 0 && isAlive(target) ? v1111?.afterDamaged({ scene, attacker, target, before: null, after: hpOf(target).value, lost, via: "conjuro" }) : null)
  });
  { // v1.1.18 (#8): un conjuro o rasgo también espera si la criatura ya ha hecho algo en su turno.
    const cast = aiActions.cast;
    aiActions.cast = async (scene, tok, ...a) => {
      const c = ourCombat(scene?.id), key = c ? turnKey(c) : null, mine = !!c && c.combatant?.tokenId === tok?.id;
      if (mine && state.aiActed?.get(c.id) === key) {
        state.aiActed.delete(c.id);
        if (!c.combatant.hidden && !(await v1118?.creaturePause(c, key, "attack"))) return "abortado";
        if (!isAlive(tok)) return "derrotado";
      }
      const r = await cast(scene, tok, ...a);
      if (mine) noteActed(scene);
      return r;
    };
  }
  // v1.1.1: estados, inmunidades, marcas de ventaja, caducidad, registro de los PJ, agarre, rasgos al morir…
  v111 = initV111({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), hpOf: (t) => hpOf(t), isAlive: (t) => isAlive(t),
    tokensOfActor: (a) => tokensOfActor(a), isExecutor: () => state.executor, net: () => ext.net, combatApi: () => combatApi, aiActions: () => aiActions,
    tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b),
    onTurnEnd: (t) => creature?.onTurnEnd(t), // v1.1.15 (P1): cabezas de la Hidra
    pcDamageBefore: (t) => { const x = state.pcDamageHp?.get(t?.id); return x && Date.now() - x.at < 3000 && x.after === hpOf(t).value ? x.before : null; }, // v1.1.17 (#17)
    onPcAttack: (a) => v114?.onPcAttack(a), onPcHeal: (a) => v114?.onPcHeal(a), // v1.1.4
    advWhy: (a, t, d) => v115?.advWhy(a, t, d) ?? null, // v1.1.5 (#6)
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v111.executorHooks();
  // v1.1.3 (antes que la 1.1.2: el crítico se anula antes de que Desviar ataques lo lea): críticos anulados (adamantina), criaturas que se adhieren, Sigilo con dnd5e 6.
  v113 = initV113({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), hpOf: (t) => hpOf(t), isAlive: (t) => isAlive(t),
    isExecutor: () => state.executor, tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), onPcDamaged: (...a) => pcDamagedElsewhere(...a), markPcDead: (a, why) => markPcDead?.(a, why) });
  v113.executorHooks();
  // v1.1.2: usos por turno, efectos duplicados, marcas movibles, librarse de estados, Desviar ataques.
  v112 = initV112({ npcSave: (a, t, x) => npcSave(a, t, x), isAlive: (t) => isAlive(t), MOD, // v1.1.17 (#12)
    addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), hpOf: (t) => hpOf(t),
    isExecutor: () => state.executor, net: () => ext.net, combatApi: () => combatApi, v111: () => v111, turnKey: (c) => turnKey(c),
    tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), tokensOfActor: (a) => tokensOfActor(a), extendAiDeadline: (id, ms) => (id ? extendAiDeadline(id, ms) : null),
    canSee: (sc, a, b) => canSee(sc, a, b), markDefeated: (t) => markDefeated(t),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  // v1.1.11 (#4): reacciones de los jugadores. Sus hooks de Midi se registran antes que los de Desviar ataques (v112): si
  // una reacción convierte el impacto en fallo, Desviar ataques ya no se ofrece.
  v1111 = initV1111({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), hpOf: (t) => hpOf(t),
    isExecutor: () => state.executor, net: () => ext.net, combatApi: () => combatApi, turnKey: (c) => turnKey(c),
    tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), canSee: (sc, a, b) => canSee(sc, a, b), markDefeated: (t) => markDefeated(t),
    extendAiDeadline: (id, ms) => (id ? extendAiDeadline(id, ms) : null), potionExtras: (actor, item) => v1121?.potionExtras(actor, item), // v1.1.21 (#4)
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v1111.executorHooks();
  // v1.1.12 (#7, #8): guardia de visibilidad de los PJ y segunda tirada de iniciativa.
  v1112 = initV1112({ MOD, addEvent: (e) => addEvent(e), isPC: (t) => isPC(t), isExecutor: () => state.executor, net: () => ext.net });
  v1112.executorHooks();
  v112.executorHooks();
  // v1.1.4: zonas de conjuro, curaciones, atacar fuera de combate, daños acompañantes, maniobras, trucos de hoja,
  // concentración, cargadores, integridad… (backlog 1.1.4).
  v114 = initV114({ MOD, noteBlade: (...a) => v1120?.noteBlade(...a), addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), hpOf: (t) => hpOf(t), isAlive: (t) => isAlive(t),
    isExecutor: () => state.executor, tokensOfActor: (a) => tokensOfActor(a), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), combatApi: () => combatApi, v111: () => v111,
    turnKey: (c) => turnKey(c), canSee: (sc, a, b) => canSee(sc, a, b), markDefeated: (t) => markDefeated(t), checkCombatEnd: (c, via) => checkCombatEnd(c, via),
    // v1.1.15: ¿una reacción del hostil (Parada…) ha convertido en fallo el último ataque de este PJ? Espera a que se resuelva.
    wasParried: async (attacker, target) => {
      const id = attacker?.actor?.id;
      await Promise.race([state.pcResolving.get(id) ?? null, new Promise((r) => setTimeout(r, 5000))]);
      return Date.now() - (state.parried.get(`${id}|${target?.id}`) ?? 0) < 10000;
    },
    endStealth: (t, why, extra) => endStealth(t, why, extra), startByAttack: (sc, pc, targets, user, o) => startByAttack(sc, pc, targets, user, o),
    rememberAttacker: (npc, pc) => { const c = ourCombat(pc.parent?.id); const g = gridInfo(pc.parent); if (c && g.ok) rememberSighting(npc, { token: pc, pc: pc.name }, c, g); },
    tokenInRegion: (t, r) => tokenInRegion(t, r),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v114.registerSettings();
  v114.executorHooks();
  // v1.1.5: Sigilo (un intento fuera de combate, Esconderse en combate), acción devuelta sin tirada, levantarse, advWhy.
  v115 = initV115({ MOD, addEvent: (e) => addEvent(e), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), isExecutor: () => state.executor,
    combatApi: () => combatApi, canSee: (sc, a, b) => canSee(sc, a, b), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b) });
  v115.executorHooks();
  // v1.1.7 (#22): Espíritus guardianes (emanación que se mueve) y Spike Growth (daño al moverse dentro).
  v117 = initV117({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), hpOf: (t) => hpOf(t),
    tokensOfActor: (a) => tokensOfActor(a), markDefeated: (t) => markDefeated(t), checkCombatEnd: (c, via) => checkCombatEnd(c, via), turnKey: (c) => turnKey(c),
    isExecutor: () => state.executor, pointInRegion: (r, p) => pointInRegion(r, p), v114: () => v114,
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v117.executorHooks();
  // v1.1.8 (#7, #13, #14): reloj de la instancia (caducidad de efectos y marcas según el espacio) y Capa de desplazamiento.
  v118 = initV118({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t),
    tokensOfActor: (a) => tokensOfActor(a), isExecutor: () => state.executor, castLevelOf: (id) => v117?.castLevelOf?.(id) ?? null });
  v118.executorHooks();
  // v1.1.17: reloj del mundo, regiones de conjuro, rasgos de un turno y Preservar vida.
  v1117 = initV1117({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), hpOf: (t) => hpOf(t), isDead: (a) => isDeadActor(a),
    tokensOfActor: (a) => tokensOfActor(a), isExecutor: () => state.executor, net: () => ext.net, turnKey: (c) => turnKey(c), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), v111: () => v111,
    clockOf: (sc) => v118.clockOf(sc), effectStart: (e) => v118.effectStart(e),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v1117.executorHooks();
  v1118 = initV1118({ MOD, speedOf: (a) => combatApi?.speedOf?.(a) ?? 30, S: (k, d) => S1(k, d), addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), net: () => ext.net, isExecutor: () => state.executor, turnKey: (c) => turnKey(c),
    tokensOfActor: (a) => tokensOfActor(a), isEscondido: (t) => isEscondido(t), v111: () => v111, stillMyTurn: (c, k) => stillMyTurn(c, k), extendAiDeadline: (id, ms) => extendAiDeadline(id, ms),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v1118.executorHooks();
  // v1.1.19: coste y objetivos de Marca del cazador, daño de las marcas en cada impacto, Enjambre reunido, Látigo de espinas.
  v1119 = initV1119({ MOD, S: (k, d) => S1(k, d), addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), net: () => ext.net, isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), isExecutor: () => state.executor,
    tokensOfActor: (a) => tokensOfActor(a), v114: () => v114, prompts: () => combatApi?.prompts ?? null,
    reactionFree: (t) => { const c = game.combats.find((x) => x.getFlag(MOD, "encounter") && x.combatants.some((y) => y.tokenId === t?.id)); return !!c && reactionFree(c, t.id) && canReact(t); },
    distFt: (a, b) => tokenDistFt(a.parent, a, b), pushToken: (sc, from, t, n) => pushToken(sc, from, t, n),
    spendReaction: (t) => { const c = game.combats.find((x) => x.getFlag(MOD, "encounter") && x.combatants.some((y) => y.tokenId === t?.id)); if (c) spendReaction(c, t.id); }, ownerOf: (a) => ownerOf(a), pullToken: (sc, from, t, n) => pushToken(sc, from, t, n, { pull: true }),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  // v1.1.20: cuenta atrás del turno, conjuros con usos propios, avisos de alcance, chat de las mazmorras y latido de GM-Auto.
  v1120 = initV1120({ MOD, S: (k, d) => S1(k, d), addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), net: () => ext.net, isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), isExecutor: () => state.executor,
    turnKey: (c) => turnKey(c), tokensOfActor: (a) => tokensOfActor(a), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), describe: (i) => describeItem(i), ownersOf: (c, id) => pcTurnOwners(c, id),
    busy: () => watchedScenes().length > 0,
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  v1120.executorHooks();
  // v1.1.21: Paso brumoso, Golpe de céfiro, un objetivo por ataque y objetos de Cauldron.
  v1121 = initV1121({ MOD, S: (k, d) => S1(k, d), addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), net: () => ext.net, isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), isExecutor: () => state.executor,
    turnKey: (c) => turnKey(c), tokensOfActor: (a) => tokensOfActor(a), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), v111: () => v111, v114: () => v114, setTargets: (ids) => setTargets(ids),
    classLevel: (a, id) => classLevel(a, id), hasAssassinate: (a) => hasAssassinate(a),
    attackEdge: (from, to, activity) => {
      const m = combinedMods(from.parent, from, to, null, { ability: activity?.ability ?? "" });
      const why0 = new Set(m.why);
      applyFlagEdge(m, from, to, activity); applyRangedEdge(m, from.parent, from, to, activity);
      return { disadvantage: !!m.disadvantage, why: (m.why.length ? m.why : [...why0]).map(whyEs) };
    },
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  // v1.1.15 (lote 1): rasgos de criatura que tocan las tiradas y el daño recibido.
  creature = initCreature({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), isAlive: (t) => isAlive(t), hpOf: (t) => hpOf(t),
    isExecutor: () => state.executor, tokensOfActor: (a) => tokensOfActor(a), tokenDistFt: (sc, a, b) => tokenDistFt(sc, a, b), inSun: (sc, t) => inSun(sc, t), inBright: (sc, t) => inBright(sc, t),
    statusSource: (t, st) => statusSource(t, st), v111: () => v111, turnKey: (c) => turnKey(c), markDefeated: (t) => markDefeated(t), checkCombatEnd: (c, via) => checkCombatEnd(c, via),
    combatOfToken: (t) => game.combats.find((c) => c.getFlag(MOD, "encounter") && c.combatants.some((x) => x.tokenId === t?.id)) ?? null });
  // v1.1.9 (#4, #8, #13, #17): armas arrojadizas, combates ajenos, público de las tiradas y visión del espectador.
  v119 = initV119({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isPC: (t) => isPC(t), turnKey: (c) => turnKey(c),
    combatApi: () => combatApi, net: () => ext.net, executorId: () => designatedExecutor()?.id ?? null, isExecutor: () => state.executor,
    notice: (userId, text) => { try { ext.net?.push?.("dg.notice", { userIds: [userId], level: "warn", text }); } catch (err) { /* sin red */ } } });
  v119.executorHooks();
  // v1.1.10 (#6, #16, #19): Uncanny Metabolism al tirar la iniciativa, Open Hand Technique y revisión de la ficha al entrar.
  v1110 = initV1110({ MOD, addEvent: (e) => addEvent(e), say: (sc, html) => say(sc, html), isExecutor: () => state.executor, combatApi: () => combatApi,
    net: () => ext.net, turnKey: (c) => turnKey(c) });
  reg("dgRollAudience", {
    name: "Tiradas y mensajes de una mazmorra solo para su partida",
    hint: "Activado: las tiradas, tarjetas y avisos de una mazmorra diaria los ven solo sus jugadores, sus espectadores y los GM (también los dados 3D). Lo que el jugador ya hace privado no se toca. Desactívalo si Midi-QOL deja de aplicar algo.",
    config: true, type: Boolean, default: true
  });
  // v1.1.12 (#11, #13, #14): ajustes nuevos de dificultad (se editan en la ventana «Ajustes de dificultad»).
  reg("mixMinCreatures", { config: false, type: Number, default: 2 });
  reg("mixMinCreaturesBig", { config: false, type: Number, default: 3 });
  reg("mixMinKinds", { config: false, type: Number, default: 2 });
  // v1.1.14 (#5): el ajuste abilityStrict (1.1.12) se retira: una criatura incompleta nunca entra, aunque estuviera guardado.
  reg("acAdjust", { config: false, type: Boolean, default: false });
  reg("acAdjustPct", { config: false, type: Number, default: 5 });
  reg("acAdjustMax", { config: false, type: Number, default: 40 });
  game.settings.registerMenu(MOD, "difficultyMenu", {
    name: "Ajustes de dificultad", label: "Configurar", icon: "fas fa-dungeon", restricted: true,
    hint: "Escala y presupuesto de los encuentros, composición de las regiones (mínimo de criaturas y de tipos), criaturas jugables al 100 % y el ajuste a la CA del grupo.",
    type: makeDifficultyConfigApp({ MOD, onAudit: () => auditCreatures() })
  });
  game.settings.registerMenu(MOD, "llmMenu", {
    name: "Backends LLM", label: "Configurar", icon: "fas fa-robot", restricted: true, type: LlmConfigApp,
    hint: "Nombre, tipo (openai_compat / gemini), URL, modelo y API key. Se guardan solo en este navegador: configúralos en el de GM-Servidor."
  });
  reg("encounterDefaultDifficulty", {
    name: "Dificultad por defecto de las regiones", hint: "Para regiones sin dificultad en el nombre (Encuentro-<ID>-<0..3>).",
    config: false, type: Number, default: 2, choices: { 0: "0 – Baja", 1: "1 – Moderada", 2: "2 – Difícil (Alta 2024)", 3: "3 – Muy difícil (Alta × factor)" }
  });
  reg("veryHardFactor", {
    name: "Factor de Muy difícil", hint: "Multiplica el presupuesto Alto (1,25 – 2).",
    config: false, type: Number, default: 1.5, range: { min: 1.25, max: 2, step: 0.05 }
  });
  reg("encounterRegionPrefix", { name: "Prefijo de las regiones de encuentro", config: true, type: String, default: "Encuentro-" });
  reg("soloMaxDifficulty", { name: "Dificultad máxima de las regiones en SOLO", hint: "Con un solo PJ, ninguna región pasa de esta dificultad (jefe incluido). Por defecto, sin tope (como en la 1.0.2).", config: false, type: Number, default: 3,
    choices: { 3: "Sin tope", 2: "Difícil", 1: "Moderada" } });
  // v1.1.1
  reg("npcUtility", { name: "Acciones de utilidad de los hostiles", hint: "Invisibilidad (con Inteligencia 6 o más, sin objetivo a su alcance o con la mitad de los PG o menos) y Retirarse como acción adicional (los tiradores pegados a un PJ). Por las actividades de la ficha.", config: true, type: Boolean, default: true });
  reg("partyBudgetFactors", { name: "Factor de presupuesto por tamaño del grupo", hint: "Opcional. Factores para 1, 2, 3, 4 y 5 PJ separados por comas (p. ej. 1,1,1,0.9,0.85). Vacío o 1 = sin cambios.", config: false, type: String, default: "1,1,1,1,1" });
  reg("maxCreaturesPerEncounter", { name: "Máximo de criaturas por encuentro", hint: "Opcional. 0 = sin tope. Si la selección pasa de este número, se quedan las de más XP.", config: false, type: Number, default: 0, range: { min: 0, max: 20, step: 1 } });
  reg("bossRegionPrefix", { name: "Prefijo de las regiones de jefe", hint: "Jefe-<ID>-<tipo 1–5>: encuentro Muy difícil con un jefe (el fijo de la región o el mejor que cabe, con acciones legendarias si las hay) y escoltas. El jefe no huye.", config: true, type: String, default: "Jefe-" });
  reg("encounterMinFill", {
    name: "Llenado mínimo del presupuesto", hint: "La selección aleatoria debe alcanzar al menos esta fracción de la mejor combinación posible (más bajo = más variedad).",
    config: false, type: Number, default: 0.8, range: { min: 0.5, max: 1, step: 0.05 }
  });
  reg("autoStartEncounters", { name: "Iniciar los encuentros al activar la escena", config: true, type: Boolean, default: true });
  reg("poolMaxPerRegion", { name: "Máximo de criaturas por región al poblar", config: true, type: Number, default: 14 });
  reg("repopulateOnStart", {
    name: "Nueva reserva de criaturas en cada partida", hint: "Al activar un mapa poblado por el módulo se crea una reserva nueva antes del sorteo (el mismo mapa no repite siempre las mismas criaturas).",
    config: true, type: Boolean, default: true
  });
  reg("mapRepeatPct", {
    name: "Repetición máxima de tipos entre salas de una mazmorra", hint: "Porcentaje de los tipos de las regiones que puede repetir un tipo de otra región del mismo mapa.",
    config: true, type: Number, default: 25, choices: { 0: "0 %", 25: "25 %", 50: "50 %", 75: "75 %" }
  });
  reg("historyDepth", {
    name: "Mazmorras recientes cuyos tipos se evitan", hint: "Al poblar, se evitan los tipos de criatura usados en las últimas N mazmorras (0 = sin historial).",
    config: true, type: Number, default: 3, range: { min: 0, max: 10, step: 1 }
  });
  reg("creatureHistory", { config: false, type: Array, default: [] });
  reg("creaturePack", { name: "Compendio de criaturas", hint: "Por defecto el SRD 5.2 de dnd5e (dnd5e.actors24).", config: true, type: String, default: "dnd5e.actors24" });
  // v1.1.0 (punto 8): ataques de oportunidad (antes reservados y desactivados).
  reg("oaNpcToPc", { name: "Ataques de oportunidad: hostil → PJ", hint: "Un hostil con la reacción libre ataca al PJ que sale de su alcance (el teletransporte y Retirarse no provocan).", config: true, type: Boolean, default: true });
  reg("oaPcToNpc", { name: "Ataques de oportunidad: PJ → hostil", hint: "Cuando un hostil sale del alcance de un PJ con la reacción libre, se le pregunta al jugador (plazo abajo).", config: true, type: Boolean, default: true });
  reg("oaPromptSec", { name: "Plazo para decidir un ataque de oportunidad (s)", config: true, type: Number, default: 30, range: { min: 5, max: 60, step: 5 } });
  reg("npcReactions", { name: "Reacciones de los hostiles", hint: "Parada, Escudo y otras reacciones que suben la CA (plan B) y Resistencia legendaria.", config: true, type: Boolean, default: true });
  reg("npcLegendary", { name: "Acciones legendarias de los hostiles", hint: "Tras el turno de cada criatura, el hostil con acciones legendarias usa una si tiene objetivo.", config: true, type: Boolean, default: true });
  // v1.1.6 (#11, decisión del usuario 04/12 17:31): un PNJ muerto se oculta (el token y su combatiente; el actor no).
  reg("deadTokenHide", {
    name: "Ocultar a los PNJ muertos", hint: "Al morir, el token del PNJ se oculta y su combatiente también: deja de bloquear el paso y no se agrupa en el registro de combate. Sigue contando para la victoria y la XP.",
    config: true, type: Boolean, default: true
  });
  reg("lockMovement", {
    name: "Bloquear movimiento en combate", hint: "Esperando iniciativa nadie se mueve; con el combate empezado, solo el token que tiene el turno.",
    config: true, type: Boolean, default: true
  });
  reg("events", { config: false, type: Array, default: [] });
  // v1.1.7 (#30, #33, #34): configuración del registro y marca del último borrado.
  reg("logConfig", { config: false, type: Object, default: { level: "info", storage: "files", retentionDays: 14 } });
  reg("logClearedAt", { config: false, type: Number, default: 0 });
  game.settings.registerMenu(MOD, "logConfigMenu", {
    name: "Registro de eventos", label: "Configurar", hint: "Qué se guarda (nivel y categorías) y dónde. Integridad y errores se guardan siempre.",
    icon: "fas fa-scroll", restricted: true, type: makeLogConfigApp({ MOD, store: logStore, addEvent })
  });
  game.settings.registerMenu(MOD, "exportLogMenu", {
    name: "Exportar registro", label: "Exportar JSON", icon: "fas fa-file-export", restricted: true, type: ExportLogMenu,
    hint: "Descarga el registro de eventos para enviarlo. No hace falta la consola."
  });
  game.settings.registerMenu(MOD, "resetLogMenu", {
    name: "Borrar registro", label: "Borrar", icon: "fas fa-trash", restricted: true, type: ResetLogMenu,
    hint: "Vacía el registro antes de una prueba (solo desde la cuenta ejecutora)."
  });
});

Hooks.once("ready", () => {
  registerHooks();
  // v1.1.6 (#2): sin escenas de prueba; quedan los diagnósticos que sirven en una instancia.
  const npc = {
    plan, check: (s) => check(s),
    failNext: () => { state.forceError = true; return "El próximo turno de IA lanzará un error."; },
    hangNext: () => { state.forceHang = true; return "El próximo turno de IA se colgará (prueba del vigilante)."; },
    moveFailNext: (n = 1) => { state.forceMoveFail = Math.max(0, Number(n) || 0); return `Los próximos ${state.forceMoveFail} movimientos de la IA fallarán (prueba del reintento).`; },
    memory: () => { const rows = [...state.lastSeen.entries()].map(([id, m]) => ({ npc: game.scenes.contents.flatMap((s) => [...s.tokens]).find((t) => t.id === id)?.name ?? id, casilla: `${m.c},${m.r}`, pj: m.pc, combate: m.combat })); console.table(rows); return rows; }
  };
  const enc = {
    table: crTable,
    budget: (level, size, difficulty) => encounterBudget(level, size, difficulty ?? game.settings.get(MOD, "encounterDefaultDifficulty")),
    preview: (scene, o = {}) => startEncounters(scene, { ...o, dryRun: true }),
    start: (scene, o = {}) => startEncounters(scene, { force: true, reason: "comando", ...o }),
    reset: resetEncounters,
    populate: populateScene,
    styles: listStyles,
    catalog: async (style) => { const l = await styleCatalog(style); console.table(l.map(({ name, original, cr, type, size, hab }) => ({ name, original, cr: crLabel(cr), type, size, hab: hab.join(", ") }))); return l.map((c) => c.name); },
    history: () => { const h = game.settings.get(MOD, "creatureHistory") ?? []; console.table(h.map((x) => ({ escena: x.scene, fecha: x.at, tipos: x.kinds.join(", ") }))); return h; },
    clearHistory: async () => { await game.settings.set(MOD, "creatureHistory", []); return "historial de criaturas borrado"; },
    // v1.1.0: jefe fijo de una región de jefe: enc.boss("Mi mapa", "Jefe-1-2", "Dragón rojo joven"); sin actor → automático.
    boss: (sceneName, regionName, actor = null) => setRegionBoss(sceneName, regionName, actor)
  };
  const llm = {
    backends: () => llmBackends().map(({ apiKey, ...b }) => ({ ...b, apiKey: apiKey ? "***" : "" })),
    test: async (name) => {
      const b = llmBackends().find((x) => x.name === name) ?? llmBackends()[0];
      if (!b) throw new Error("No hay backends en este navegador.");
      return testLlmBackend(b);
    },
    open: () => new LlmConfigApp().render(true),
    plan: async (sceneName, regionName) => {
      const scene = game.scenes.getName(sceneName) ?? canvas.scene;
      const toks = scene.tokens.filter((t) => t.getFlag(MOD, "selected") && isAlive(t) && (!regionName || t.getFlag(MOD, "encounter") === regionName));
      const regions = [...new Set(toks.map((t) => t.getFlag(MOD, "encounter")))];
      const out = {};
      for (const r of regions) out[r] = await planRegion(scene, r, toks.filter((t) => t.getFlag(MOD, "encounter") === r));
      return out;
    },
    rotation: (name) => findTokenAnywhere(name)?.getFlag(MOD, "rotation") ?? null,
    warmup: () => llmWarmup("consola"), // v1.0.1
    paused: () => [...(state.llmDown ?? new Map()).entries()].map(([name, until]) => ({ name, hasta: new Date(until).toLocaleTimeString() })),
    active: llmActive
  };
  game.modules.get(MOD).api = {
    report, exportLog, reset, check, canSee, plan, npc, enc, llm, flushLog: () => flushEvents(),
    scopeReport: () => Object.fromEntries(scopeSkips), // v1.1.6 (#1): procesos descartados por estar fuera de una mazmorra
    combat: combatApi?.api ?? null, // v0.7.0
    coverage: (sc) => coverageMatrix(sc), // v1.1.1 (punto 25.6)
    // v1.0.0: repetir la migración desde mazmorra-poc-vision (force = true copia aunque ya haya valores nuevos)
    migrate: (force = false) => migrateWorld(MOD, { force }),
    // v1.1.4: macros de los jugadores (recargar un arma con cargador, reportar un fallo del módulo, descanso corto).
    reload: (itemName = null) => v114?.reload(itemName), reportIssue: (text = "") => v114?.report(text), shortRest: () => v114?.shortRest(),
    standUp: () => v115?.standUp(), // v1.1.5 (#5): macro «Mazmorra: levantarse»
    gmAuthority: () => gmAuthorityStatus(), // v1.1.9 (#11): quién es el GM activo y por qué
    // v1.1.10: comprobaciones para las macros de validación (claude/macros-validacion-1.1.10.md).
    diag1110: () => diag1110(),
    sheetCheck: (name) => { const a = game.actors.getName(name) ?? game.actors.get(name); return a ? v1110?.sheetCheck(a, { run: "macro" }) : Promise.resolve(`no existe el actor ${name}`); },
    stallCheck: () => checkStalledNpcTurns("macro"),
    // v1.1.12 (#11): auditoría de las habilidades de las criaturas (todo el compendio o una criatura del mundo/escena).
    auditCreatures: (o = {}) => auditCreatures(o),
    auditCreature: (name) => { const a = game.actors.getName(name) ?? findTokenAnywhere(name)?.actor ?? null; return a ? abilities?.auditOf(a) : `no existe ${name}`; }
  };
  // v0.7.0: hooks del cliente del combate (economía de acciones, crítico del daño extra, maestrías con Midi).
  // v1.1.15: primero se aparta a Midi; los hooks de después preguntan quién resuelve.
  const engine = installEngine();
  const aside = installStandaside({ MOD, addEvent: (e) => (state.executor ? addEvent(e) : null) }); // v1.1.21 (#9)
  if (game.modules.get("midi-qol")?.active && globalThis.MidiQOL && !engine.diverted) {
    console.warn(`${MOD} | Midi-QOL ${game.modules.get("midi-qol")?.version}: no se ha podido desviar en la mazmorra`, engine);
    if (game.user.isGM) ui.notifications.warn(`Mazmorras diarias: esta versión de Midi-QOL no se puede apartar dentro de la mazmorra. Las criaturas que dependen del motor propio no entrarán en combate. Desactiva Midi-QOL o usa la 14.7.`, { permanent: true });
  }
  v1121?.clientInitFirst(); // v1.1.21: antes que los avisos de objetivo y alcance
  windows?.clientInitFirst(); // v1.1.16: antes que la munición y la economía
  v1117?.clientInitFirst(); // v1.1.17
  v1118?.clientInit(ext.net); // v1.1.18
  v1119?.clientInitFirst(); // v1.1.19
  v1120?.clientInitFirst(ext.net); // v1.1.20
  v1121?.clientInitStrike(); // v1.1.21
  windows?.executorInit();
  combatApi?.clientInit(ext.net);
  v111?.clientInit(ext.net); // v1.1.1
  v112?.clientInit(ext.net); // v1.1.2
  v113?.clientInit(ext.net); // v1.1.3
  v114?.clientInit(ext.net); // v1.1.4
  v115?.clientInit(ext.net); // v1.1.5
  v119?.clientInit(); // v1.1.9 (#4, #8, #13, #17)
  v1110?.clientInit(); // v1.1.10 (#6, #16)
  v1111?.clientInit(); // v1.1.11 (#4)
  v1112?.clientInit(); // v1.1.12 (#8)
  creature?.clientInit(); // v1.1.15 (lote 1)
  v1119?.clientInit(); // v1.1.19 (#4): tras la economía y antes de decidir si sale la ventana de uso
  v1120?.clientInitLast(); // v1.1.20 (#6)
  v1121?.clientInitLast(); // v1.1.21
  windows?.clientInitLast(); // v1.1.16
  trackTokenMoves(); // v1.1.9 (#16)
  // Atajos en la consola de los GM: poc, npc, enc, llm (sin tener que escribir game.modules.get(...).api).
  if (game.user.isGM) Object.assign(globalThis, { poc: game.modules.get(MOD).api, npc, enc, llm });
  refreshExecutor(true);
  noteGmAuthority("arranque"); // v1.1.9 (#11)
  // v1.1.15: quién resuelve las tiradas en cada navegador (en el ejecutor, evento `engine`; en los demás, traza `engine`).
  {
    const st = { midi: game.modules.get("midi-qol")?.active ? game.modules.get("midi-qol")?.version ?? "?" : null, resolves: combatApi?.useMidi?.() ? "Midi-QOL" : "módulo", diverted: engine.diverted, methods: engine.methods, types: engine.types.join(","), aside: aside.summary() };
    if (state.executor) addEvent({ type: "engine", ...st });
    else if (!game.user.isGM) ext.net?.request?.("dg.trace", { step: "engine", ...st })?.catch?.(() => {});
  }
  // v1.0.1: el registro se guarda por lotes: al cerrar la pestaña se guarda lo pendiente. Se anota cuándo la pestaña del
  // ejecutor pasa a segundo plano (los ataques de Midi no terminan con la pestaña oculta) y se calientan los LLM locales.
  // v1.1.11 (#3): al cerrar o recargar, se anota el cierre y lo pendiente se envía sin esperar (subida con `keepalive`).
  globalThis.addEventListener?.("pagehide", () => {
    clearTimeout(flushTimer); flushTimer = null;
    if (isExecutor()) v1120?.beat(true); // v1.1.20 (#11)
    if (isExecutor()) logStore.add({ t: Date.now(), iso: new Date().toISOString(), type: "executor-stop", user: game.user?.name ?? null, uptimeMin: Math.round((globalThis.performance?.now?.() ?? 0) / 60000) });
    logStore.flushOnUnload();
  });
  if (globalThis.document?.visibilityState === "hidden") state.hiddenSince = Date.now(); // v1.1.4 (#20)
  globalThis.document?.addEventListener?.("visibilitychange", () => {
    if (!state.executor) return;
    addEvent({ type: "executor-tab", visibility: globalThis.document.visibilityState });
    state.hiddenSince = globalThis.document.visibilityState === "hidden" ? (state.hiddenSince ?? Date.now()) : null; // v1.1.4 (#20)
    if (globalThis.document.visibilityState === "hidden") flushEvents();
  });
  setTimeout(() => llmWarmup("arranque"), 5000);
  // v1.1.7 (#33): salud del navegador ejecutor cada 15 min (memoria, tamaños, tiempos), para detectar degradación tras horas.
  if (!globalThis.__MAZMORRA_TEST__) setInterval(() => { if (isExecutor()) addEvent({ type: "diag-health", ...healthSnapshot() }); }, 15 * 60 * 1000);
  if (!globalThis.__MAZMORRA_TEST__) startLagWatch(); // v1.1.9 (#14)
  // v1.1.20: latido (#11), ajuste del aviso de turno (#4) y chat de las mazmorras.
  migrateTurnWarn().catch((err) => addEvent({ type: "error", where: "turn-warn", msg: err.message }));
  if (!globalThis.__MAZMORRA_TEST__) {
    setInterval(() => { if (isExecutor()) v1120?.beat(); }, 20 * 1000);
    const clean = () => { if (isExecutor()) v1120?.cleanChat().catch((err) => addEvent({ type: "error", where: "chat-clean", msg: err.message })); };
    setTimeout(clean, 3 * 60 * 1000);
    setInterval(clean, 60 * 60 * 1000);
  }
  if (!globalThis.__MAZMORRA_TEST__) setInterval(() => { if (isExecutor()) llmWarmup("reintento"); }, 10 * 60 * 1000); // v1.1.8 (#3)
  if (!globalThis.__MAZMORRA_TEST__) setInterval(() => { if (isExecutor()) checkStalledNpcTurns("reloj"); }, 10 * 1000); // v1.1.10 (#2)
  if (!globalThis.__MAZMORRA_TEST__) setInterval(() => { if (isExecutor()) core.spectatorFog.tick().catch(() => {}); }, 20 * 1000); // v1.1.10 (#1)
  // v1.0.0: migración desde el módulo de pruebas (una vez) y aviso si sigue activo.
  legacyActiveWarning(MOD);
  const clientCopied = migrateClientSettings(MOD);
  if (clientCopied.length) log(`migración: ajustes de este navegador copiados de ${OLD_ID}: ${clientCopied.join(", ")}`);
  migrateWorld(MOD).then((r) => {
    if (!r) return;
    addEvent({ type: "migration", from: OLD_ID, ...r });
    ui.notifications.info(`Mazmorras diarias: datos de "${OLD_ID}" migrados (${r.settings.length} ajustes, ${r.scenes} escenas, ${r.tokens} tokens, ${r.actors} actores, ${r.items} objetos). Recarga (F5) todos los navegadores, GM-Servidor incluido.`, { permanent: true });
  }).catch((err) => { console.error(`${MOD} | migración`, err); ui.notifications.error(`Mazmorras diarias: la migración falló (${err.message}). Detalle en la consola.`); });
  log(`listo (v${VERSION}). API: game.modules.get('${MOD}').api`);
});
