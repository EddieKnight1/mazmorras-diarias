# Mazmorras diarias

Módulo de Foundry VTT para D&D 5e. Los jugadores entran en una mazmorra diaria, solos o en grupo, y el módulo hace de DM
básico:

- Abre el combate cuando un PJ y un enemigo se ven (línea de visión, luz, visión en la oscuridad, sigilo)
- Prepara las iniciativas
- Juega el turno de las criaturas: elige objetivo, se mueve (puertas incluidas) y ataca, con un LLM opcional para la táctica
- Cierra los combates, reparte la XP y entrega el loot de las tablas por nivel
- Restaura a los personajes al salir

Con **Midi-QOL** activo, los ataques de la IA y de los jugadores los resuelve Midi: reacciones (Escudo, Silvery Barbs...),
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

Después, activa **Mazmorras diarias** en el mundo.

Las actualizaciones aparecen en Foundry como cualquier otro módulo.

## Puesta en marcha

1. **Cuenta ejecutora.**
   - Crea un usuario GM dedicado (por ejemplo *GM-Servidor*) y elígelo en *Configurar ajustes → Mazmorras diarias → Cuenta GM ejecutora*.
   - Ese navegador tiene que estar abierto mientras se juega: es quien mueve a las criaturas y lleva las partidas.
2. **Macros.** En GM-Servidor: `await dg.installMacros()`.
   - Las de jugador (*Mazmorra: abrir*, *huir*, *mis acciones*, *correr*, *daño directo*) las ven todos.
   - Las de GM y las de pruebas, solo los GM.
3. **Plantillas.** Son escenas en la carpeta `Encuentros/Plantillas diarias` (ajustable), con:
   - una región **INICIO** con sitio para todos los jugadores de la sala;
   - regiones `Encuentro-<ID>-<dificultad 0–3>-<tipo>` con su reserva de criaturas, o un estilo de mapa para que el módulo las pueble.

   Compruébalas con la macro *Mazmorras GM · Validar plantillas*.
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
