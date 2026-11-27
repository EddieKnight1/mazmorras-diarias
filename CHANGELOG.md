# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/).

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
