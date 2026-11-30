# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/).

## [1.1.0] - 2026-11-30

IA de los hostiles más táctica, reglas de combate que faltaban, jefe de final de mazmorra y botín por criatura con
reparto *necesidad / codicia / paso*. Incluye los arreglos del registro del 30/11 (pestaña de GM-Auto en segundo
plano) y parte de los comentarios de los jugadores. No hay 1.0.3.

Principio de esta versión: cada regla se aplica por la **característica** del arma, conjuro, rasgo u objeto (datos de
dnd5e, de Midi o de la descripción), nunca por su nombre.

### Added
- **IA de los hostiles** (bloque A):
  - conjuros y rasgos de la ficha (ataque, salvación, daño, curación) elegidos por distancia y valor esperado, con
    espacios de conjuro, usos, recargas y conjuros de un rasgo de lanzamiento (1/día…). Las salvaciones de los PJ las
    tira **el jugador en su navegador** (30 s; si no responde, se tiran solas);
  - **áreas** (cono, esfera, línea, cubo) colocadas para pillar al mayor número de PJ sin dar a sus aliados;
  - **curación** propia y de aliados (umbrales configurables);
  - **huida** con pocos PG: el hostil se aleja y sale del combate sin XP ni loot; vuelve si ataca o le atacan;
  - **papeles de movimiento** según la ficha (cuerpo a cuerpo, a distancia, lanzador): mantener la distancia, flanquear,
    quedarse en guardia;
  - más criterios para elegir objetivo según la Inteligencia (el más herido, el lanzador concentrado, el de menor CA);
  - **frustración**: si no alcanza a su objetivo varios turnos, cambia de objetivo;
  - el plan del LLM lleva el papel de cada criatura.
- **Reglas de combate** (bloque B):
  - **ataques de oportunidad** hostil → PJ (automáticos) y PJ → hostil (se pregunta al jugador, 30 s). Retirada
    (Disengage), también como acción adicional, los evita;
  - **reacciones de los hostiles** (Parada, Escudo y cualquier reacción que sume CA) en el plan B;
  - **acciones legendarias** al final del turno de un PJ y **resistencia legendaria** en las salvaciones;
  - **concentración de los hostiles** (salvación al recibir daño, fin del efecto al perderla);
  - **flanqueo** como regla opcional (desactivada por defecto);
  - **validación de las acciones de los PJ** (fuera de alcance, objetivo aliado en un ataque, demasiados objetivos):
    pregunta o bloquea, con el mismo ajuste que la economía de acciones.
- **Jefe de final de mazmorra** (bloque C): región `Jefe-<ID>-<tipo>` (prefijo configurable). El jefe sale siempre en su
  sitio, se anuncia al empezar el encuentro y tiene Inteligencia táctica mínima. Derrotarlo no completa la mazmorra.
  Macro *Mazmorras GM · Jefe de la región*. *Validar plantillas* avisa si hay más de un jefe.
- **Recompensas** (bloque D):
  - **loot por criatura** según su tipo de tesoro y su CR (monedas e, idealmente, objetos que encajen con su tesoro);
  - **loot de escena y de encuentro** (región): monedas, tiradas en tablas y objetos fijos. Macro *Mazmorras GM · Loot
    de la plantilla*;
  - **reparto de objetos** fuera de SOLO: votación *Necesidad / Codicia / Paso* de 300 s (macro *Mazmorra: reparto del
    botín* para reabrirla). Necesidad solo tiene prioridad sobre Codicia; si todos pasan, se sortea entre todos. El
    dinero se reparte siempre a partes iguales;
  - la vista previa de recompensas muestra los objetos de cada PJ;
  - API `creatureLoot(patch)`, `openSceneLoot(scene)` y `lootVote()`.
- **Preguntas al jugador con plazo** (salvaciones, ataques de oportunidad) en un diálogo con cuenta atrás. Los plazos se
  comprueban con cada evento, así que funcionan con la pestaña del ejecutor oculta.
- **Turno de un PJ con límite** (180 s, aviso a los 120 s): al agotarse, se pasa el turno.
- **Aviso al llegar** a la mazmorra si el PJ entra con la velocidad reducida, con el motivo (efecto, carga, armadura).
- **Mantener la concentración** al volver a usar un conjuro en el que ya te concentras (Hex, Marca del cazador y
  cualquier conjuro con actividades secundarias): ya no se pierde la marca.
- **Daño contra un tipo de criatura** (Matadragones, Matagigantes, Maza de disrupción…): la parte condicionada solo se
  aplica si el objetivo es de ese tipo.
- **Maestrías de las armas base** (2024) cuando el objeto importado no trae la suya, y evento `pc-mastery-skip` con el
  motivo cuando no se aplica.
- Ajuste **Dificultad máxima de las regiones en SOLO** (por defecto sin tope).

### Fixed
- **Efectos secundarios colgados con la pestaña oculta** (Envenenado aplicado 8 h después): las salvaciones y efectos
  posteriores al ataque tienen plazo; si llegan tarde, se registran (`ai-late-rider`, `ai-rider-timeout`).
- **Vigilante del turno con la pestaña oculta:** los plazos se guardan y se comprueban con los eventos, sin depender de
  temporizadores (que Chrome ralentiza en segundo plano).
- **Velocidad 0 sin explicar:** el mensaje dice qué efecto la reduce.
- **`error nextTurn` al acabar en derrota** durante un turno de la IA.
- **Planes del LLM con JSON mal formado:** se reparan; si el servidor no acepta `response_format`, se reintenta sin él,
  y un JSON roto ya no pausa el servidor.
- `ai-attack.attackMode` vacío en el plan B.
- La ventana de recompensas de Looter se trata como una de repartir XP.

### Changed
- Los ataques de oportunidad, las reacciones y las acciones legendarias, antes ajustes futuros, están activados por
  defecto.
- Las monedas de la bolsa de escena se suman a las del loot por criatura.

## [1.0.2] - 2026-11-29

Arreglos de las partidas del 28 y 29/11 (registros de la 1.0.0 y la 1.0.1 y comentarios de los jugadores).

### Fixed
- **Las criaturas con armas arrojadizas no atacaban** (Piratas con Daga, Guardias con Lanza). Midi abre siempre el
  diálogo de tirada para elegir el modo (cuerpo a cuerpo o lanzar) si quien ataca no lo indica, y el ejecutor se quedaba
  esperando a que alguien lo pulsara: 32 de 32 ataques de los Piratas acabaron "sin resolver" (55 s cada uno, casi
  2 minutos por turno) y en la ventana de GM-Servidor se acumulaban los diálogos. Ahora:
  - la IA indica el modo según la distancia al objetivo (cuerpo a cuerpo, a dos manos si el arma es versátil y no lleva
    escudo, lanzada, a distancia), también en el plan B;
  - durante un ataque de la IA, la tirada de ataque y la de daño van sin diálogo;
  - si aun así se abre un diálogo de un ataque de la IA, se pulsa el botón que toca (la ventaja o desventaja que decidió
    la IA o, si no, la que propone el sistema) y queda en el registro (`ai-roll-dialog`);
  - si se agota el plazo, se cierra el diálogo que quede abierto (pulsado tarde, reanudaba el ataque fuera de turno).
    Si un ataque dado por perdido termina después, queda en el registro (`ai-late-workflow`).
  - Probablemente era también la causa de los timeouts de la 1.0.1 que se atribuyeron a la pestaña oculta.
- **Empate de iniciativa entre un PJ y un NPC:** el desempate llegaba después de empezar el combate y el NPC ya estaba
  actuando (León B y Xandor a 5). Ahora se desempata antes de empezar.
- **Error al cerrar una mazmorra con criaturas vivas** (`Cannot read properties of undefined (reading '_id')`): el turno
  pasaba al siguiente NPC mientras se borraba el combate. Los combates que se están borrando ya no empiezan turnos.
- **Planes del LLM con "multiataque" para criaturas que no lo tienen** (Guardias, Enjambres de ratas): se corrigen al
  validar el plan.

### Added
- **Velocidad explicada.** Si el movimiento se bloquea y la velocidad es menor que la de la ficha, el mensaje dice por qué
  (sobrecarga, armadura pesada sin la Fuerza mínima, más peso que la capacidad de carga, estados) y cómo correr o
  teletransportarse. *Mazmorra: mis acciones* también lo muestra.
- **Teletransporte:** tras lanzar Paso brumoso, Puerta dimensional u otro conjuro o actividad de teletransporte, el
  siguiente movimiento en línea recta hasta su alcance no gasta movimiento.
- **Correr:** también se reconocen las actividades llamadas Esprintar o Sprint.
- **Diagnóstico en el registro:**
  - `pc-hp`: cada cambio de PG de un PJ dentro de una mazmorra (antes, después, quién, pistas del origen y regiones del
    token); PG de los PJ al llegar (`dg-arrived`) y al empezar cada combate (`combat-start`);
  - versiones del módulo y de Midi-QOL, DAE, Times Up, libWrapper y socketlib en el informe, en el registro exportado,
    al arrancar el ejecutor y en `dg-start`;
  - `version-mismatch`: un jugador con otra versión del módulo (con aviso al GM en el chat: que recargue la página);
  - `move-blocked` con los datos de la velocidad; `ai-attack` con el modo de ataque y la ventaja de la tirada de Midi;
    `ai-turn-dropped` (turno cortado porque el combate se borró).

## [1.0.1] - 2026-11-28

Arreglos de las primeras partidas con la 1.0.0 (registro del 27–28/11 y comentarios de los jugadores).

### Fixed
- **Ataques de la IA con Midi que no terminaban.** Con la pestaña de GM-Servidor en segundo plano, el uso de Midi no
  acaba: los 8 ataques que se hicieron con la pestaña oculta dieron timeout (unos 55 s cada uno) y contaron como fallo,
  y los 12 hechos con la pestaña visible salieron bien. Por eso los hostiles "apenas tocaban", sus tiradas salían sin
  modificadores y había turnos de casi 2 minutos.
  - Con la pestaña oculta, el ataque lo resuelve el plan B del módulo (ajuste nuevo *Ataques de la IA con la pestaña del
    ejecutor oculta*; por defecto, plan B).
  - Un ataque de Midi que no termina ya no cuenta como fallo. Se intenta abortar el uso colgado: si se consigue y la
    pestaña está oculta, se repite con el plan B; si no, queda **sin resolver** y se avisa en el chat.
- **Las criaturas voladoras avanzaban a su velocidad a pie.** El Manto oscuro y la Avispa gigante (andar 10 ft) tardaban
  10 rondas en llegar. La IA usa ahora la mayor de sus velocidades (andar, volar, trepar, nadar) y se mueve con esa acción.
- **Escenas sin cuadrícula cuadrada: la IA se saltaba el turno entero**, ataque incluido (Knight B no atacaba a Nacht
  teniéndolo al lado). Ahora usa una cuadrícula cuadrada virtual del mismo tamaño. *Validar plantillas* avisa de estas
  escenas.
- **"Contendiente desconocido" al expulsar a un PJ desconectado.** Entre sacar al PJ del combate y borrar su token, una
  evaluación lo volvía a añadir; el combatiente quedaba sin token, daba un error de iniciativa y tenía turno. El token
  se marca como "saliendo" antes de sacarlo, no se añaden combatientes sin token y, si queda alguno, se quita.
- **Fin del combate:** cuenta como hostil cualquier criatura del combate que no sea amistosa (antes solo las de
  disposición hostil). El evento `combat-end` anota los hostiles vivos de la escena que no cuentan y por qué.
- **Turnos lentos de la IA.** Cada evento del registro copiaba y reescribía el registro entero (varios MB) en un ajuste
  del mundo, que Foundry reenvía a todos los navegadores. Un turno de la IA esperaba a 6–10 escrituras así. Ahora los
  eventos se guardan por lotes cada pocos segundos (y al ocultar o cerrar la pestaña del ejecutor).
- **Letras repetidas en un mismo combate** (dos "Jefe de los bandidos B"): las letras son únicas en toda la escena.
- **Mensaje de movimiento bloqueado:** "Ese movimiento es de 30 ft y solo te quedan 20 ft (llevas 0 de 20 ft)." en vez de
  "No te quedan pies de movimiento: 30 ft; llevas 0 de 20 ft".

### Added
- **Distancia máxima para empezar un encuentro** (ajuste, por defecto 120 ft). Antes bastaba con estar iluminado: 15 de
  los 21 avistamientos que abrieron combates fueron a más de 150 ft (hasta 273 ft). Ya en combate, los hostiles siguen
  localizando a los PJ como antes. Los avistamientos demasiado lejanos quedan en el registro (`sighting-too-far`).
- **Empate de iniciativa entre un PJ y un hostil:** actúa primero el PJ (ajuste, activado por defecto).
- **Ventanas de repartir XP:** al terminar un combate del módulo, durante unos segundos se cierran las ventanas de
  repartir experiencia de otros módulos o del sistema (ajuste, activado por defecto). La XP la entrega el módulo al
  completar la mazmorra: aceptar esas ventanas la daba dos veces.
- **LLM:**
  - columna *Sin razonar* por servidor (activada por defecto): pide la respuesta con `reasoning_effort: "none"`. Con
    Qwen3.5-9B en Ollama, la prueba pasó de 24 s y 2.051 tokens a 0,8 s y 13 tokens. Si el proveedor rechaza el
    parámetro, se repite sin él;
  - columna *Plazo (s)* por servidor (vacío = el ajuste general);
  - un servidor que falla queda 10 minutos en pausa y va al final de la lista;
  - calentamiento: al arrancar el ejecutor y al crear una sala, una petición mínima a cada servidor local para que cargue
    el modelo;
  - **Probar** explica los errores (contenido mixto http/https, CORS y `OLLAMA_ORIGINS`, modelo que no existe, modelo
    que razona o tarda) y muestra los tokens;
  - al guardar, avisos si el campo *Modelo* contiene una URL o si el servidor va por http con Foundry en https;
  - consola: `llm.warmup()` y `llm.paused()`.
- **Diagnóstico en el registro:**
  - `ai-stuck` (hostil dos turnos seguidos sin poder acercarse);
  - `executor-tab` (la pestaña del ejecutor pasa a segundo plano o vuelve);
  - `effect-created` / `effect-deleted` durante los combates (para el caso de Hex que quita efectos);
  - `xp-dialog-closed`, `midi-skip-hidden-tab` y `ai-virtual-grid`.
- `api.flushLog()` guarda en el momento los eventos pendientes.

### Pending
- Hex que quita efectos al aplicar su daño: por reproducir, con los eventos nuevos del registro.
- Fantasma que se quedó sin camino y un combate que terminó con él vivo: sin registro de esa partida. Con la 1.0.1, la
  velocidad de vuelo y los eventos `ai-stuck` y `combat-end` (`aliveOutside`) deberían bastar para verlo.
- Sin probar en Foundry: abortar el uso colgado de Midi, la cuadrícula virtual en escenas hexagonales y el cierre de las
  ventanas de XP (depende del título de la ventana de cada módulo).

## [1.0.0] - 2026-11-27

Primera versión publicada. El módulo pasa de `mazmorra-poc-vision` (0.x, pruebas de concepto) a **`mazmorras-diarias`**.

### Added
- **Instalación por manifiesto** desde las releases de GitHub. El flujo *Release* publica `module.json` y `mazmorras-diarias.zip` al subir una etiqueta `vX.Y.Z`.
- **Migración desde `mazmorra-poc-vision`:**
  - copia los ajustes del mundo (salvo el registro de eventos);
  - copia los flags de plantillas, tokens, actores y objetos (la acción FLEE);
  - copia los servidores del LLM de cada navegador;
  - avisa si el módulo antiguo sigue activo;
  - `api.migrate(true)` la repite.
- **Modo de ataque automático** (ajuste *Modo de ataque automático*, activado por defecto). Los ataques con arma de los PJ no muestran la ventana de tirada, ni siquiera la que Midi abre con las armas arrojadizas. El arma no se modifica: solo se elige el modo de ese ataque.
  - **Cuerpo a cuerpo** si el objetivo está al alcance. El modo a dos manos de un arma versátil se respeta.
  - **Lanzada** si está más lejos y el arma es arrojadiza: desventaja a larga distancia y aviso si está fuera de alcance.
  - **Mano torpe** en el ataque extra de arma ligera, porque en 2024 ese ataque no suma el modificador al daño.
- **Movimiento de los PJ en su turno** (ajuste *Movimiento de los PJ en su turno*: avisar, bloquear o sin control).
  - Cuenta lo recorrido por el camino real contra la velocidad.
  - **Correr** (macros *Mazmorra: correr*, o una actividad llamada Correr/Dash) duplica el límite.
  - Levantarse de Derribado cuesta la mitad de la velocidad y quita el estado.
  - El teletransporte no cuenta.
  - *Mazmorra: mis acciones* muestra el movimiento que queda.
- **Partidas diarias configurables:**
  - *partidas por día* (0 = sin límite);
  - *el límite cuenta por* jugador o por personaje;
  - *zona horaria del cambio de día* (por defecto `Europe/Madrid`; antes, UTC).
  - *Liberar partidas de hoy* (`dg.resetDaily`) acepta un usuario o un personaje.
- **Derrota del grupo** (ajuste): *al caer todos a 0 PG* (como antes) o *tras las salvaciones contra la muerte*. Con la segunda, se pierde cuando todos están muertos o estabilizados a 0 PG; un 20 natural levanta al PJ.
- **Desempate de iniciativa** entre criaturas del mismo actor (8 → 8; 7,99; 7,98…, primero la de más Destreza). Así Foundry no las agrupa en el registro de combate, y Midi (*Mark defeated in combat tracker*) ya no marca como derrotadas a todas al morir una.
- Macros reorganizadas:
  - carpeta *Mazmorras diarias*: jugador y GM;
  - carpeta *Mazmorras diarias · pruebas*: herramientas de prueba;
  - prefijos *Mazmorras GM ·* y *Mazmorras prueba ·*;
  - `installMacros()` borra las del módulo antiguo.

### Fixed
- **Mella (Nick) solo funcionaba en el primer turno del combate.** El registro de la economía se guarda fusionándolo con el anterior, y una clave que faltaba en el registro nuevo (`lightExtraUsed`) se quedaba del turno 1 y bloqueaba el ataque extra. Ahora el registro de cada turno lleva todas las claves.
- **Un hostil vivo se saltaba sus turnos como "muerto".** Ocurría cuando estaba marcado como derrotado en el registro de combate (Midi, con criaturas agrupadas). Ahora, si tiene PG y no tiene el estado Muerto, se desmarca y juega (`defeated-mismatch` en el registro).
- **Hender** se sumaba a un registro de economía de otro turno.
- **Textos de la economía con Mella:** "ataques 2/2 (con el de arma ligera)" y "ya has hecho tus 2 ataque(s) de este turno (1 de la acción de Atacar + 1 de arma ligera)". El aviso de Mella ya no sale en cada ataque con la daga.

### Changed
- Id `mazmorras-diarias`, título *Mazmorras diarias*, API `game.modules.get("mazmorras-diarias").api` (atajos de consola `dg` y `poc` sin cambios).
- Las entradas del registro diario guardan el número de partidas jugadas ese día (`{ day, n }`). Las de la 0.x se leen como 1.

## [0.7.0] - 2026-11-27 (como `mazmorra-poc-vision`)

- Integración con Midi-QOL, con el plan B del módulo:
  - la IA ataca con Midi, así que hay reacciones de los jugadores, crítico, daño y efectos;
  - los ataques de los jugadores los resuelve Midi.
- Economía de acciones, maestrías de arma, daño directo, puertas que abren los hostiles, acercarse sin camino completo.
- Luces (activación por oscuridad, oscuridad mágica, conos), drenajes que solo están en el texto, avisos de mapa y auditorías de usos y de imágenes.

Versiones anteriores (PoC 1 a 6): ver el historial del proyecto.
