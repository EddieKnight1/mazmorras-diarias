# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/).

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
