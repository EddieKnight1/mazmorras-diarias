# Mazmorras diarias

Módulo de Foundry VTT para D&D 5e. Los jugadores entran en una mazmorra diaria, solos o en grupo, y el módulo hace de DM
básico:

- abre el combate cuando un PJ y un enemigo se ven (línea de visión, luz, visión en la oscuridad, sigilo);
- prepara las iniciativas;
- juega el turno de las criaturas: elige objetivo, se mueve (puertas incluidas) y ataca, con un LLM opcional para la táctica;
- cierra los combates, reparte la XP y entrega el loot de las tablas por nivel;
- restaura a los personajes al salir.

Con **Midi-QOL** activo, los ataques de la IA y de los jugadores los resuelve Midi: reacciones (Escudo, Silvery Barbs),
críticos, daño y efectos. Sin Midi, el módulo usa su propio plan B.

## Requisitos

| | Versión |
|---|---|
| Foundry VTT | 14 (probado en 14.370) |
| Sistema dnd5e | 5.3 o posterior (probado en 6.1.2) |
| Midi-QOL (opcional) | La que pida tu versión de dnd5e: 14.7.x con dnd5e 6.1; 14.6.x con dnd5e 6.0. Necesita DAE. |

## Instalación

En Foundry: **Configuración → Módulos complementarios → Instalar módulo**. En *URL del manifiesto*, pega:

```
https://github.com/EddieKnight1/mazmorras-diarias/releases/latest/download/module.json
```

Cambia `<owner>` por el usuario u organización de GitHub donde esté el repositorio. Después, activa **Mazmorras diarias** en el mundo.

Las actualizaciones aparecen en Foundry como cualquier otro módulo.

### Si venías de `mazmorra-poc-vision` (versiones 0.x)

El módulo cambia de nombre. Los ajustes y los datos del antiguo se copian solos la primera vez:

1. Antes de actualizar, que **no haya ninguna mazmorra en curso** (macro *Listar partidas*). Las partidas en curso no se migran.
2. Instala **Mazmorras diarias** y actívalo. **Desactiva** `mazmorra-poc-vision`: si los dos están activos, el módulo avisa en rojo.
3. Entra con un GM. Sale un aviso con lo que se ha migrado:
   - **ajustes del mundo**, salvo el registro de eventos;
   - **flags** de las plantillas y de sus tokens;
   - **flags** de los actores y de sus objetos (la acción FLEE);
   - **servidores del LLM**: los copia cada navegador.
4. Recarga (F5) todos los navegadores, GM-Servidor incluido.
5. En GM-Servidor, ejecuta `await dg.installMacros()`. Así se crean las macros nuevas (carpetas *Mazmorras diarias* y *Mazmorras diarias · pruebas*) y se borran las antiguas, que ya no funcionan.

Los datos del módulo antiguo no se borran. Para repetir la migración: `await game.modules.get("mazmorras-diarias").api.migrate(true)`.

## Puesta en marcha

1. **Cuenta ejecutora.**
   - Crea un usuario GM dedicado (por ejemplo *GM-Servidor*) y elígelo en *Configurar ajustes → Mazmorras diarias → Cuenta GM ejecutora*.
   - Ese navegador tiene que estar abierto mientras se juega: es quien mueve a las criaturas y lleva las partidas.
2. **Plantillas.** Son escenas en la carpeta `Encuentros/Plantillas diarias` (ajustable), con:
   - una región **INICIO** con sitio para todos los jugadores de la sala;
   - regiones `Encuentro-<ID>-<dificultad 0–3>-<tipo>` con su reserva de criaturas, o un estilo de mapa para que el módulo las pueble.

   Compruébalas con la macro *Mazmorras GM · Validar plantillas*.
3. **Macros.** En GM-Servidor: `await dg.installMacros()`.
   - Las de jugador (*Mazmorra: abrir*, *huir*, *mis acciones*, *correr*, *daño directo*) las ven todos.
   - Las de GM y las de pruebas, solo los GM.
4. **Personajes.** Cada jugador necesita un personaje asignado (*Configuración de usuario → Personaje*).
5. **Midi-QOL**, si lo usas: ejecuta *Mazmorras GM · Midi-QOL: comprobar* y ajusta Midi según la tabla siguiente.

### Ajustes de Midi-QOL recomendados

| Pestaña de Midi | Ajuste | Valor |
|---|---|---|
| Workflow | Auto check if attack hits target | Check (all see result) |
| Workflow | Auto roll damage | Attack Hits |
| Workflow | Auto apply damage to target | Yes |
| Workflow | Auto check saves | Save – all see result |
| Workflow | Auto apply item effects | Apply effects |
| Reactions | Check PLAYER reactions | On |
| Reactions | Check NPC/GM reactions | **Off** (GM-Servidor está desatendido) |
| Reactions | Enforce Reactions / Bonus Actions | Off (la economía de acciones la lleva el módulo) |
| Rules | Targets you can see | **Do not check** |
| Rules | Unseen/Invisible attackers, Hidden attackers | **Do not apply** (lo hace el módulo) |
| Rules | Check weapon range | Fail beyond long range |
| Mechanics | Mark defeated in combat tracker (GM) | Como quieras: el módulo evita que se agrupen criaturas iguales |

## Cómo se juega

- El jugador abre la ventana con la macro **Mazmorra: abrir**. Ahí crea una sala (solo o con amigos) o se une a una, y pulsa **INICIAR**.
- Dentro de la mazmorra:
  - cada PJ tiene, por turno, una acción (con los ataques de Ataque adicional), una acción adicional, una reacción y su velocidad;
  - **Mazmorra: mis acciones** muestra lo que le queda;
  - **Mazmorra: correr** duplica el movimiento.
- Los ataques con arma no abren ninguna ventana. El módulo elige el modo:
  - **cuerpo a cuerpo** si el objetivo está al alcance;
  - **lanzada** si está más lejos y el arma es arrojadiza;
  - **mano torpe** en el ataque extra de arma ligera.
- **FLEE** (en la ficha) o **Mazmorra: huir** sacan al PJ de la mazmorra. Gasta la partida y no da recompensas.
- Al completar la mazmorra: XP, monedas y un objeto de la tabla de loot de su nivel. El personaje se restaura al salir.

## Ajustes principales

*Configurar ajustes → Mazmorras diarias*:

- **Partidas diarias:**
  - *partidas por día* (0 = sin límite);
  - *el límite cuenta por* jugador o por personaje;
  - *zona horaria del cambio de día* (por defecto, `Europe/Madrid`).
- **Derrota del grupo:**
  - *al caer todos a 0 PG*;
  - o *tras las salvaciones contra la muerte* (se pierde cuando todos están muertos o estabilizados a 0 PG).
- **Combate de los PJ:**
  - *economía de acciones* (avisar, bloquear o sin control);
  - *movimiento de los PJ en su turno* (avisar, bloquear o sin control);
  - *modo de ataque automático*;
  - *maestrías de arma automáticas*.
- **IA:**
  - *los hostiles abren puertas* (solo los inteligentes, todos o ninguno);
  - servidores del LLM (*Backends LLM → Configurar*);
  - tiempo máximo del turno.
- **Recompensas y loot:** *Mazmorra diaria: recompensas y loot → Configurar*. Las tablas de loot se crean con la macro *Mazmorras GM · Tablas de loot*.

## Desarrollo

```
scripts/main.mjs           visión, encuentros, IA de las criaturas, reglas de combate, registro
scripts/combat/            Midi-QOL, economía de acciones, maestrías, movimiento, modo de ataque (pure.mjs: reglas puras)
scripts/dungeon/           ciclo de partida: salas, instancias, ejecutor, recompensas, loot, restauración, ventana
scripts/rules/             reglas editables: restauración, loot, efectos que solo están en el texto
scripts/migrate.mjs        migración desde mazmorra-poc-vision
tests/                     pruebas en Node con un Foundry simulado
tools/stamp-manifest.mjs   prepara module.json en cada release
```

- **Pruebas:** `npm test` (Node 22). Se ejecutan también en GitHub en cada push.
- **Publicar una versión:**
  1. Sube la versión en `module.json` y en `VERSION` de `scripts/main.mjs`.
  2. Añade la sección en `CHANGELOG.md`.
  3. Crea la etiqueta y súbela:
     ```
     git tag v1.0.1
     git push origin v1.0.1
     ```
  4. El flujo *Release* pasa las pruebas, rellena las URLs de `module.json` con las del repositorio y publica `module.json` y `mazmorras-diarias.zip`.
