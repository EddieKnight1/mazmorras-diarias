# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/).

## [1.1.21] - 2026-12-23

Backlog 1.1.21 (`claude/backlog-1.1.21.md`), puntos 1 a 10. Arreglos de la partida del 22/12 con la 1.1.20. **Sin probar en Foundry.**

### Added
- ***Zephyr Strike* (Golpe de céfiro):** mientras te concentras, tu movimiento no provoca ataques de oportunidad. Antes de un ataque con
  arma en tu turno, una ventana ofrece el golpe, una vez por lanzamiento: ventaja, +1d8 de fuerza si impacta (2d8 en un crítico) y +30 ft.
- **CAT, Cauldron, Gambit's Premades y MISC** pueden seguir encendidos: no actúan sobre quien está dentro de la mazmorra. Se apartan por
  actor y escena, sin cambiar sus ajustes. Si una versión no se puede apartar, sale un aviso al GM.
- ***Hex*, *Hunter's Mark* y *Sneak Attack* de Cauldron** funcionan con la regla del módulo, sin modificar la ficha. Al entrar, el GM recibe
  la lista de los demás objetos de Cauldron que no harán nada en la mazmorra.
- *Misty Step* ofrece los efectos de *Steps of the Fey* al lanzarlo.

### Changed
- **Un ataque, un objetivo:** si atacas con varios marcados, eliges a quién. Antes el daño iba a todos.
- *Taunting Step* y *Refreshing Step* se paran, sin gastar nada, si no has lanzado *Misty Step* en ese turno, y se ofrece lanzarlo.
- La ventana de reacción avisa de que el ataque es crítico y dice qué hace cada opción. El chat dice si sigue siéndolo y por qué.
- Un conjuro cobra al menos su tiempo de lanzamiento. *Zephyr Strike* salía gratis.
- Un teletransporte más largo que su alcance se para con un aviso.

### Fixed
- *Hex* y *Hunter's Mark* no hacían daño al mover la marca con otra copia del conjuro de la misma ficha.
- *Silvery Barbs* quitaba el crítico contra un objetivo paralizado o inconsciente a 5 ft.
- Una criatura perdía su turno, y el combate se paraba unos 25 s, cuando otra moría en el suyo.
- Un teletransporte que mueve el token en dos pasos, o antes de guardarse el permiso, provocaba un ataque de oportunidad.
- Destrabarse, un teletransporte sin gastar o una Ráfaga de golpes a medias pasaban al turno siguiente.
- Pociones bebidas como reacción: se aplican los efectos añadidos del Taller de pociones si este ofrece `applyConsumption`.

## [1.1.20] - 2026-12-22

Backlog 1.1.20 (`claude/backlog-1.1.20.md`). Arreglos de las partidas del 21 y 22/12 con la 1.1.19. **Sin probar en Foundry.**

### Changed
- **Destrabarse:** la macro *retirarse* pasa a llamarse *Mazmorra: destrabarse (acción)*. Dice los pies que te quedan y sale en el chat.
- **Fin de turno:** una cuenta atrás en la pantalla del jugador sustituye al aviso fijo. Sale cuando quedan 60 s, se destaca a los 30 s y
  desaparece con el turno. El ajuste pasa a ser «cuando queden N s» y conserva lo configurado.
- **Ventanas de decisión:** cerrarlas con la X o Esc cuenta como «no»; antes el grupo esperaba el plazo entero. Se ponen delante, suenan
  (ajuste de cada jugador) y hacen parpadear el título de la pestaña.
- **Recarga de las criaturas:** la tirada sale siempre en el chat, también cuando falla.
- **Alcance largo:** si va a anular tu ventaja, avisa antes de disparar y deja cancelar sin gastar nada. *Sneak Attack* dice el motivo real.
- **Sala:** al crearla se ve la dificultad final (mapa más sala), con un aviso desde Extrema.

### Added
- *Mazmorra: destrabarse (acción adicional)*, solo para quien tenga el rasgo.
- *Evasión* de los PJ en las salvaciones de daño.
- **Limpieza del chat:** borra los mensajes de mazmorras con más de 7 días (se cambia en los ajustes; 0 la desactiva). Solo los avisos
  del módulo y las tiradas marcadas desde esta versión.
- **Registro:** lo pendiente se guarda también en el navegador y se recupera tras una caída (`log-recovered`, `executor-gap`).

### Fixed
- **Conjuros con usos propios:** se podían lanzar gratis desmarcando el gasto. Ahora cobran el uso o un espacio, nunca los dos ni ninguno.
- Criaturas a distancia que no veían al objetivo y se quedaban quietas sin atacar.
- Los PNJ de la campaña que venían de una ficha del compendio salían como criaturas de la mazmorra.
- Un rasgo con «Recarga 5–6» sin usos en la ficha, o cuyo gasto no se guardaba, se podía repetir sin límite.
- Daño de un ataque de reacción sin contestar: se tira con el tipo por defecto.
- *Shocking Grasp* quita los ataques de oportunidad aunque la ficha no traiga el efecto.
- El chat dice «inmune» cuando el daño no hace nada, y el registro anota quién quita cada efecto.

## [1.1.19] - 2026-12-21

Backlog 1.1.19 (`claude/backlog-1.1.19.md`). Arreglos de las partidas del 17 al 20/12 con la 1.1.18. **Sin probar en Foundry.**

### Changed
- **Pociones de reacción:** si la ficha la trae como reacción, se bebe como reacción (también al recibir un ataque y desde la ficha fuera
  de tu turno). Gasta siempre la reacción, también en tu turno.
- ***Hunter's Mark* y *Hex*:** su daño se suma solo en cada impacto contra la criatura marcada (dados dobles con crítico). La actividad
  suelta de daño se para con un aviso. *Favored Enemy* paga el conjuro sin espacio mientras le queden usos: no hay que quitarlos a mano.
- ***Hold Person*** a quien no es humanoide: avisa, pero se lanza.
- **Tipo de daño de las armas de varios tipos:** el que eliges queda por defecto, con 5 s para cambiarlo. La primera vez: 10 s en una
  reacción y sin límite en tu turno; si se agota, se usa el tipo base sin recordarlo.
- ***Breath Weapon* 2024** sustituye a un solo ataque de la acción de Atacar.

### Added
- ***Shield Master*:** *Interpose Shield* (pregunta antes de gastar la reacción) y golpe de escudo tras un impacto cuerpo a cuerpo en tu
  turno: empujar 5 ft o derribar, salvación de Fuerza CD 8 + Fuerza + competencia. La actividad de la ficha se para con un aviso.
- ***Heavy Armor Master*:** solo contra ataques, con armadura pesada y una vez por golpe. El registro guarda la reducción.
- **Anillo del carnero:** si impacta, empuja 5 ft. Sin cargas no se usa ni gasta la acción.
- ***Shocking Grasp*:** la criatura afectada no hace ataques de oportunidad.
- ***Savage Attacker*** también en los ataques de reacción (una vez por turno).
- ***Thorn Whip*** acerca 10 ft; *Gathered Swarm* abre su ventana de tres opciones tras impactar.

### Fixed
- **Concentración:** cambiar de conjuro dejaba al PJ sin ninguna.
- Daño extra (Ataque furtivo, marcas) con «el ataque falló» si el último ataque del turno fallaba.
- Efectos «hasta el inicio o el final del turno» creados por el ejecutor terminaban en el primer cambio de turno (*Shield*, *Ray of Frost*).
- Salvaciones repetidas sin estado de dnd5e (Aliento debilitador) nunca se repetían.
- Estados cortos que quedaban tras el combate o el descanso corto.
- ***Silvery Barbs*** sobre un crítico: si el dado nuevo no es crítico, ya no lo es.
- Los conjuros con usos propios se recuperan al salir.
- **Registro:** al recuperarse de un fallo, ya no se borra lo guardado mientras tanto (se mueve en trozos de 500).
- Origen de las curaciones, falso «combate atascado», y aviso de empuje cuando el objetivo salva.

## [1.1.18] - 2026-12-17

Backlog 1.1.18 (`claude/backlog-1.1.18.md`). Arreglos de las partidas del 17/12 con la 1.1.17. **Sin probar en Foundry.**

### Changed
- **Atacar antes de la iniciativa (regla de casa):** quien ataca la tira con ventaja. Si empieza él, su ataque sale solo y con ventaja. Si
  no, el ataque no se hace ni gasta nada; si estaba en sigilo lo conserva, y los enemigos no acuden ni le buscan hasta que acaba su primer turno.

### Fixed
- **Puntería firme** no daba ventaja ni devolvía la velocidad: Foundry 14 marca los efectos sin duración con Infinity, y el módulo lo
  tomaba por una duración propia.
- **Guardián escudo:** *Protección* ya no le sube la CA a él mismo; es para quien lleva su amuleto.
- ***Savage Attacker*** y los demás rasgos al impactar preguntan cuando el impacto está confirmado, después de la Parada del enemigo.
- **Concentración:** con la ventaja de *War Caster*, la ficha o Midi; el daño cuenta los PG temporales; dos golpes seguidos, dos ventanas
  en orden.
- ***Hellish Rebuke*** no se ofrecía si el daño lo absorbían los PG temporales o venía de un conjuro o un rasgo.
- **Integridad:** un uso gastado ya no tapa otros cambios del mismo objeto.
- **Etin:** una sola desventaja por golpe del Lucero del alba.
- Registro: falso «demasiado lejos» con un PJ escondido.

### Added
- **Pausas de las criaturas:** 5 s antes de su turno y 2 s entre sus ataques, configurables en los ajustes.
- Macros *Mazmorra: esquivar (acción)* y *Mazmorra: retirarse (acción)*. El GM debe repetir `await dg.installMacros()`.
- Registro: dados de la iniciativa, origen de las curaciones de los PJ, y fichas que ve un espectador.

## [1.1.17] - 2026-12-17

Backlog 1.1.17 (`claude/backlog-1.1.17.md`). Arreglos de las partidas del 16 y 17/12 con la 1.1.16. **Sin probar en Foundry.**

### Fixed
- **Los conjuros de una mazmorra caducaban con las rondas de otra** (*Bless*): los combates del módulo ya no mueven el reloj del mundo.
- ***Espíritus guardianes* ralentizaba también al grupo y no se iba:** actuaba a la vez la región de dnd5e. Al perder una concentración se
  borran las regiones de ese conjuro y sus efectos.
- **Mover *Marca del cazador*** borraba la concentración del que la lanza.
- ***Inmovilizar persona* seguía sin concentración,** y las criaturas no repetían la salvación al final de su turno.
- ***Paso brumoso*** provocaba un ataque de oportunidad si lo movía una animación, y el siguiente movimiento salía gratis.
- **Puntería firme:** da la ventaja que faltaba y su velocidad 0 termina con el turno. Fuera de tu turno o después de moverte, se para
  sin gastar nada.
- **Ataque furtivo** se perdía si el jugador cambiaba de objetivo marcado: va a quien recibió el impacto.
- **Hostigar** se gastaba con el mismo ataque que lo ponía.
- **Atacar a distancia con un enemigo pegado o a alcance largo** no tenía desventaja para los PJ.
- ***Preservar vida*** curaba la reserva entera a cada uno.
- Los conjuros que empujan (*Ola atronadora*) no empujaban.
- **Criaturas:** no corren en tierra con su velocidad de nadar o trepar; pegadas a un PJ no se apartan para disparar; no pierden el turno
  junto a un PJ que está detrás de un muro.
- **Doppelgängers y otras que se colocaban y luego se bloqueaban:** al poblar se mira también la copia del mundo.
- Ventana de nivel de espacio al mover una marca o con un solo nivel disponible.
- Registro: falsos avisos de espacios editados a mano al colocar un área, PG iniciales del daño, y nombre del efecto que quita velocidad.

### Added
- ***Assassinate*:** ventaja en iniciativa; en la primera ronda, ventaja contra quien no ha actuado y nivel de pícaro extra en el
  Ataque furtivo.
- **Ventana de reparto de *Preservar vida*,** con los PG de cada uno y botones −, + y Máx.
- **Turno de un jugador desconectado:** pasa a los 30 s, con aviso al grupo (ajuste nuevo).
- Mensaje privado a los demás GM si GM-Auto pierde la sesión del servidor.
- Eventos `pc-turn-offline`, `pc-push`, `npc-repeat-save`, `region-muted`, `region-ended`, `turn-feature`, `effect-kept`,
  `pc-rider-retarget` y `pc-foreign-dialog`.

### Changed
- **Iniciativa:** los rasgos que dan ventaja la dan, y los enemigos sorprendidos tiran con desventaja. Los PJ siguen sin desventaja.
- Las criaturas que solo se mueven nadando no entran en encuentros.

## [1.1.16] - 2026-12-16

Backlog 1.1.16 (`claude/backlog-1.1.16.md`). Arreglos de las partidas del 16/12 con la 1.1.15. **Sin probar en Foundry.**

### Fixed
- **Ventana de ventaja, normal y desventaja al atacar** con arco, con la Ráfaga de golpes y con conjuros de ataque. El módulo pone la munición y
  decide la ventaja. El arreglo de la 1.1.11 nunca llegó a ejecutarse: usaba una función que no existía.
- **Ventana de uso** en rasgos, objetos y conjuros con coste (Ataque furtivo…): solo sale si hay algo que elegir. Ataque furtivo tampoco pregunta
  el tipo de daño: es el del arma.
- **Disparar sin munición:** la comprobación de la 1.1.6 tampoco se ejecutaba. Ahora se bloquea y no gasta la acción.
- **Una criatura muerta por un ataque de oportunidad seguía su turno:** el módulo espera al daño antes de seguir.
- **Uncanny Metabolism:** los puntos de concentración recuperados se revertían como «recuperados a mano» si el jugador tardaba en confirmar.
- **Atacar sin objetivo** ya no gasta el ataque: se para antes de tirar.
- **Hechizado:** el PJ no puede atacar ni dañar a quien le hechizó, y el hechizo termina al recibir daño si el conjuro lo dice.
- **Salas vacías en Aprendiz:** el tope de VD se aplica también al colocar las criaturas. El aviso dice el motivo real.
- El primer daño de cada actor no despertaba a los dormidos.

### Added
- **Si el estilo de mapa no da para un encuentro, entran criaturas completas de otros estilos con un VD parecido.** Si aun así una sala se
  quedara vacía, se vuelve a poblar una vez. Eventos `encounter-fill` y `encounter-empty`.
- Aviso al monje cuando le queda un golpe de la Ráfaga.
- Registro: `executor-dialog` (ventana ajena abierta en GM-Auto durante un combate), `pc-usage-dialog`, `pc-charmed-denied` y `charm-ended`.
  `pc-roll-dialog` pasa a nivel *info*.
- Prueba que falla si un módulo usa una función de `ctx` que `main.mjs` no le pasa.

## [1.1.15] - 2026-12-16

Backlog 1.1.15 (`claude/backlog-1.1.15.md`). Objetivo: que entren en combate todas las criaturas del catálogo. **Hechos: lotes 0 y 1 de 8.**
En el catálogo, 118 de 287 completas (antes 92 de 309), con Midi-QOL activo o sin él.

### Added
- **Factor de XP por dificultad de región y nivel medio del grupo** (ventana *Recompensas y loot*): 8 dificultades × 7 tramos de nivel. Por
  defecto 1 en todo. Lo usan el aviso de victoria y la entrega. `rewards-plan` trae `xp.base` y `xp.factors`; `combat-end`, `xpFactored`.
- **Salvaciones de las criaturas:** Resistencia mágica (ventaja contra conjuros y efectos mágicos), la superior del Rakshasa (las supera y los
  ataques de conjuro le fallan) y Evasión.
- **Ventaja y desventaja por rasgos:** luz del sol, luz brillante, ensangrentado, Frenesí de sangre, forma borrosa, Aura de autoridad y Grito de
  guerra. El diálogo de ataque del jugador también las propone.
- **Ataques que cambian con la situación:** con ventaja, contra un objetivo ensangrentado, herido o agarrado por ella, con el enjambre
  ensangrentado o en la primera ronda. Antes se usaba siempre la versión de más daño.
- **Marcas y penalizadores:** Huargo, Ettin, Gigante de fuego, Capitán pirata, Cacofonía y Aliento debilitador (resta su dado al daño del PJ).
- **Daño recibido:** Fortaleza de no muerto, absorción de fuego, ácido o relámpago, cabezas de la Hidra, y «muere si este ataque lo deja a 0 PG».
  Eventos `ai-fortitude`, `ai-absorb`, `ai-heads`, `ai-mark`, `pc-weakened`.

### Changed
- **El catálogo pasa de 309 a 287 criaturas,** por decisión del usuario. Fuera: Cieno gris, Pudin negro y Monstruo oxidante (comen
  objetos o estropean el equipo hasta repararlo con *Remendar*) y 19 incompletas que el módulo nunca colocaba solo, por no ser hostiles o por
  vivir solo bajo el agua (lista en `DISCARDED`, `scripts/rules/v1114.mjs`).
- Los textos que el usuario ha decidido que no tienen efecto en la mazmorra no cuentan como falta: volver a la vida otro día,
  la licantropía, la estaca del vampiro, el agua del Elemental de fuego y otros (lista en `NONE_PROPOSED`, `scripts/rules/v1114.mjs`).
- **Motor propio (CAMBIA CÓMO SE JUEGA):** dentro de la mazmorra las tiradas las resuelve siempre el módulo, con Midi-QOL instalado o
  sin él (`scripts/combat/engine.mjs`). Midi se aparta por actor; fuera de la mazmorra sigue igual. Parada y Resistencia
  legendaria saltan siempre. Evento `engine`.
- **Daño de los PJ automático** cuando el ejecutor confirma el impacto, contando Parada (ajuste nuevo, activado). También en los
  conjuros de salvación. Una tarjeta ya aplicada no se puede aplicar otra vez a mano.
- **Lo que antes solo hacía Midi:** objetivos del área, también otros PJ dentro; efectos sobre aliados o uno mismo; curación propia; efectos
  al impactar; ventaja y desventaja de los efectos con claves de Midi; caducidades «al impactar cuerpo a cuerpo» y «en la próxima
  salvación»; borrar el área instantánea.
- Retirados el modo alternativo, su aviso antes de entrar y los ajustes *Integración con Midi-QOL* y *pestaña del ejecutor oculta*.
- La auditoría juzga el multiataque con el mismo lector que usa la IA: cada palabra tiene que entenderse.

### Fixed
- **Sin Midi-QOL y con dnd5e 6, el daño de los jugadores no se aplicaba:** la actividad y los objetivos se buscaban donde los guardaba
  dnd5e 5.3.
- **Ataque de oportunidad sin Midi:** dnd5e tiraba el ataque dos veces.
- **Multiataque con dos alternativas:** se sumaban. La Medusa hace 3 ataques, no 6; también el Diablo con púas y el Gólem de arcilla.
- **Multiataque con «puede sustituir un ataque por…»:** el aliento o el conjuro cuesta un ataque, no el turno (dragones, Oni, Quimera).
  También «usa X dos veces» y «tantos ataques como cabezas».
- **Rayo abrasador de las criaturas:** lanzaba un rayo en vez de tres o más.
- Una criatura con alternativa a distancia que no llegaba a su casilla ideal no disparaba (Medusa a 100 ft).
- Áreas con un PJ pegado: se centran detrás de él en vez de no usarse.
- **Concentración de los PJ:** solo se pedía tras un ataque con tirada. Ahora, tras cualquier daño (alientos, conjuros, áreas, PG temporales), una
  sola vez; dnd5e y Midi ya no la piden en la mazmorra.

## [1.1.14] - 2026-12-16

Backlog 1.1.14 (`claude/backlog-1.1.14.md`), fase A: auditoría total de las criaturas. Decisiones del usuario del 16/12: todo lo
que tiene una criatura se evalúa y se usa; lo que solo hace Midi-QOL no cuenta; una criatura incompleta no entra en combate.

### Changed
- **Solo entran en combate criaturas completas (MENOS VARIEDAD):** del SRD 5.2, 101 de 333 con Midi-QOL activo (106 sin él);
  antes pasaban por buenas 288 de 380 porque no se miraban los rasgos ni los textos. El resto vuelve según se implemente.
- **Auditoría total** (`scripts/rules/v1114.mjs`): se evalúa cada objeto, cada actividad y cada frase de la ficha, además de
  defensas, sentidos, velocidades y acciones legendarias. Lo que no se reconoce es «falta», nunca «ok». Lo que el módulo solo hace sin
  Midi-QOL (Parada, Resistencia legendaria) cuenta como falta si Midi está activo.
- **Sin excepciones en el filtro:** antes se usaban criaturas incompletas si no había otra en la ventana de VD, si no se podían
  auditar o si se apagaba el ajuste. Ahora se amplía la ventana y, si no hay ninguna, la región queda vacía y se avisa al GM.
  El ajuste «Solo criaturas que el módulo sabe jugar» desaparece.
- **Última comprobación al entrar en combate** (`creature-blocked`): también las criaturas puestas a mano y el jefe fijo.

### Fixed
- **Regeneración** (Oni, Trol, Miembro de trol, Guardián escudo): se aplica al empezar su turno, sin gastar acción (`ai-regen`).
- **Vuelo rasante y Ágil:** alejarse ya no provoca ataques de oportunidad (`ai-no-provoke`).
- **CD para librarse de un agarre:** el Atletismo pasivo de la criatura (compendio 2024), no 8 + Fuerza + competencia.
- **Parada con la ficha traducida:** se lee el texto original de Babele.
- Araña, Avispa y Ciempiés gigantes: el catálogo podía coger la versión invocada por un conjuro, sin VD.

### Infraestructura
- `npm test` descubre solo todas las pruebas (`tools/run-tests.mjs`); los flujos de GitHub ya no llevan la lista a mano.
- `tools/check-release.mjs`: versión, changelog, flujos e imports se comprueban al subir a `main`, antes de la etiqueta.
- `tools/build-delivery.mjs`: crea el ZIP del repositorio (con `.github`) y ensaya en él los dos flujos completos.

## [1.1.13] - 2026-12-16

Backlog 1.1.13 (`claude/backlog-1.1.13.md`): log `mazmorras-diarias-2026-12-16T10-02-25-922Z.json`, Darian contra 4 basiliscos:
27 turnos y ninguna Mirada petrificante. Medido con 380 criaturas del SRD 5.2 jugando turnos contra un PJ solo: la 1.1.12 usaba
29 de 145 habilidades de salvación; ahora, todas las de las criaturas que siguen siendo jugables (112).

### Fixed
- **Alientos y miradas con recarga (GRAVE):** la recarga del compendio 2024 está en el objeto y se buscaba en la actividad.
  No se reconocía ninguna (86 rasgos): las criaturas con Int ≤ 3 no los usaban nunca y las demás exigían 2 PJ.
- **Recarga (GRAVE):** el módulo tira el d6 al empezar el turno (`ai-recharge`); dnd5e trae esa tirada desactivada. Si el GM
  activa la de dnd5e, tira dnd5e.
- **Una sola CD:** todos los sitios leen la CD con `saveDcOf` (valor de dnd5e → datos → texto original → 8 + comp. + car.),
  nunca del texto traducido. Sin CD no se lanza ni se gasta (antes contaba como fallo de todos).
- **Dos fases:** Gorgona y Dragón de plata aplicaban las dos fases con un solo fallo; la Cocatriz tiraba las dos salvaciones en
  el mismo mordisco; lo Petrificado se volvía a programar y se podía quitar.
- **Salvaciones que se repiten:** la CD se guarda en el efecto; antes el PJ no volvía a tirar (Chuul, Quasit…).
- **Apresado por petrificación:** no se quita gastando la acción, solo con la salvación.
- **Conos y líneas:** no atraviesan muros. Los que solo imponen estados no se lanzan si pillan a otra criatura.
- **Acciones adicionales** de salvación (Pisotear, Engullir, Lentitud): además del ataque, no en su lugar.
- **«Puede sustituir un ataque por X»**, habilidades de un objetivo sin daño y garras con estado: se usan sin que las pida el LLM.
- **LLM:** recibe la CD, el área, los estados y la recarga (antes «CD , cada en un(a) pies»), y se recuperan los planes cuando
  funde todas las criaturas en un objeto (3 de los 4 basiliscos se quedaron sin plan).
- **Doppelgänger:** su turno se cortaba con un error al usar un rasgo.

### Changed
- Tras moverse, la criatura vuelve a mirar si puede usar un área; una criatura a distancia se acerca hasta que su área alcance.
- `ai-area-skip`: si tiene un área lista y no la usa, el registro dice por qué.
- Un PJ Petrificado pasa el turno solo.
- Auditoría: las auras («empieza su turno a 10 ft») y los daños posteriores (engullido) ya no cuentan como jugables. SRD 5.2: 288 de 380.

## [1.1.12] - 2026-12-16

Backlog 1.1.12 (`claude/backlog-1.1.12.md`): log del 12–16/12 (`mazmorras-diarias-2026-12-16T07-32-50-571Z.json`), ficha de
Darian del 16/12, comentarios de Xajmar (14/12) y decisiones del usuario del 16/12 (todas las habilidades de los monstruos
antes de la región BOSS; loot común de 25 po como mucho, ajustable; revertir visibilidades sin explicación; regiones de
varias criaturas y tipos; ajuste opcional por la CA del grupo en una sección «Ajustes de dificultad»). Reglas puras en
`rules/v1112.mjs` (`tests/v1112.test.mjs`, con los 380 monstruos del SRD 5.2 en `tests/fixtures/`).

### Added
- **Motor de habilidades por datos (11):** auditoría de cada criatura por sus actividades (ataque, salvación con la CD de los
  datos, daño, curación, «lanzar» con el conjuro que guarda la ficha, Parada, al morir, invisibilidad, esconderse…) con
  veredicto *ok* / *sin efecto en combate* / *no soportada (motivo)*. Al poblar una mazmorra, las criaturas con alguna
  habilidad de combate que el módulo no sabe jugar no se ponen y se anotan (`encounter-creatures-excluded`, con el motivo
  por habilidad); se busca otra. Ajuste «Solo criaturas jugables al 100 %» (activado). Macro «Mazmorras GM · Auditar
  criaturas», `api.auditCreatures()`, `api.auditCreature(nombre)`, `npm run audit` (SRD 5.2: 307 de 380 jugables, 80,8 %).
- **Multiataque «usa A o B» (11):** Súcubo: *Encantar* (lanza *Dominar persona* de nivel 8) o, si el objetivo ya está
  encantado, *Beso drenador*. Requisitos del objetivo por el texto original («Grappled by», «Charmed by»): los Tentáculos
  del Chuul solo contra el agarrado (`ai-alt`, `ai-cast-filter`).
- **Loot por precio (12):** la categoría de un objeto es la mayor entre la de su rareza y la de su precio. Topes editables
  en «Mazmorra: recompensas» (por defecto: Bagatela 10, Común 25, Poco común 500, Raro 5000, Muy raro 50 000 po) y tabla de
  solo lectura con la probabilidad de cada categoría por nivel (por tirada y del objeto garantizado). Las tablas de
  categoría se rehacen solas al arrancar el ejecutor si cambia la clasificación.
- **Regiones mezcladas (13):** mínimo de criaturas (2; 3 con 4 PJ o más) y de tipos (2) por región, manteniendo el
  presupuesto; si la reserva no lo permite, `encounter-mix-relaxed`.
- **Ajustes de dificultad (14):** nueva ventana con la escala y el presupuesto, la composición de las regiones, las criaturas
  jugables al 100 % (con el botón de auditoría) y el interruptor «Ajustar a la CA del grupo» (desactivado; +5 % del
  presupuesto por punto de CA media sobre 13 + nivel/4, tope +40 %, y preferencia por criaturas con salvaciones o
  conjuros). Los ajustes de dificultad que estaban sueltos pasan a esta ventana.
- **Guardia de visibilidad (7):** dentro de la mazmorra, un cambio de opacidad u ocultación de un token de PJ que no haga
  el módulo, o el estado Invisible sin conjuro, objeto ni criatura de origen, se revierte (`integrity-visibility`).

### Fixed
- **CD de los rasgos de los PNJ (1, GRAVE):** la CD sale de los datos de la actividad, no del texto traducido («CD ,»).
- **`[[/item X]]` en inglés con la ficha en español (11):** el multiataque del Chuul encontraba «?Paralyzing Tentacles».
- **Parada (11):** el bono de la reacción sale de la fórmula de la actividad (el texto del compendio 2024 no trae el número).
- ***Shield of Faith* gratis (2):** con los usos agotados solo se lanza si se va a gastar un espacio que el PJ tiene.
- **Reacciones con el atacante sin token (3):** el atacante se busca por su UUID, su actor o la escena; sin él, las del
  objetivo se ofrecen igual (Aren murió el 15/12 sin ver *Shield*).
- **Concentración con Midi (4):** con el daño de Midi, el módulo no pregunta nunca (antes, dos salvaciones si el ejecutor iba
  lento).
- ***Hellish Rebuke* (5):** la salvación del PNJ es pública y el jugador recibe el resultado.
- **Iniciativa (8):** la tirada automática no pisa la del jugador, y el jugador no puede volver a tirar.
- **Registro (9):** «HTTP 403 User []» se reconoce como sesión perdida de GM-Auto (`log-session-lost` y aviso al GM).
- **Loot por criatura (12):** una sola tirada; el objeto del tipo de tesoro se busca dentro de la categoría que salió.

## [1.1.11] - 2026-12-13

Backlog 1.1.11 (`claude/backlog-1.1.11.md`): registros del 10–13/12 (ZIP con los 1552 archivos de la carpeta del registro),
prueba del modo espectador, comentarios de Xajmar, Byorj, Balandil y PXE65788, y decisiones del usuario del 13/12
(Cutting Words y Silvery Barbs siempre que se puedan usar; también Shield, Hellish Rebuke, Absorb Elements y Uncanny
Dodge; aviso del espectador discreto y solo para los que juegan; Atacante salvaje con los dados extra del arma; sin cambios
en el Docker ni en Chromium). Reglas puras en `rules/v1111.mjs` (`tests/v1111.test.mjs`); reacciones en
`combat/v1111.mjs`. `tests/v1110.test.mjs` reescrito (las pruebas de la 1.1.10 no llegaron al repositorio).

### Added
- **Reacciones de los jugadores (4, GRAVE):** ventana del módulo cuando toca: *Shield*, *Cutting Words* y *Silvery Barbs*
  tras un ataque que acierta (también contra aliados a 60 ft, si la regla lo permite); *Uncanny Dodge* y *Absorb
  Elements* con el daño tirado; *Hellish Rebuke* tras recibirlo. El módulo comprueba la reacción y el recurso (uso de
  *Bardic Inspiration*, espacio o usos del objeto), tira, gasta y aplica (el impacto puede pasar a fallo). Desde la ficha
  no se pueden usar durante un combate de la mazmorra, y Midi ya no las ofrece por su cuenta. Ajustes `pcReactions` y
  `reactionPromptSec`. Trazas `pc-reaction-offer`, `pc-reaction`, `pc-reaction-denied`.
- **Aviso discreto del espectador (2):** los que juegan ven un pequeño indicador fijo «👁 Mirando: X» (sin ventanas).
- **Empujar y Agarrar (7):** el jugador ve el resultado de la salvación del objetivo (`pc-shove`); cuentan como un ataque
  de la acción de Atacar.
- **Avisos de fichas (6, 9, 15):** daño sin tipo en los PNJ (`npc-sheet-warnings`); conjuros de dote que se lanzan sin
  gastar nada; reacciones que no son reacción; *Healing Word* que no es acción adicional.
- **Registro (3, 14):** `executor-stop` al cerrar GM-Auto; `pc-ammo-auto`, `pc-target-confirm`, `spectate-roll-seen`,
  `llm-order`.

### Fixed
- **Esquivar (5, GRAVE):** los ataques de la IA (y los de oportunidad) contra un PJ que esquiva (`dodging`, también
  *Patient Defense*) tienen desventaja si ve al atacante; ventaja en las salvaciones de Destreza que pide el módulo.
- **Descarga del registro (3):** lee los archivos de disco **y** el ajuste del mundo **y** la memoria, sin duplicados; la
  cabecera dice de dónde sale cada cosa y los huecos. Al cerrar la pestaña, el último lote se sube sin esperar. Si
  FilePicker rechaza la subida, una subida directa dice el estado HTTP (y guarda el lote si funciona); cada intento
  fallido de volver a archivos queda anotado.
- **Daño sin tipo (6):** *Deflect Attacks* toma el tipo del arma base (o del nombre) cuando el daño de un ataque con arma no
  lo tiene (Daga umbría del Familiar vampírico).
- **Munición (14):** el ataque con un arma de munición ya no abre la ventana de «elegir munición» si hay una válida; la
  devolución de la acción espera mientras la ventana de tirada siga abierta.
- **Conjuro sin coste (9):** un conjuro de nivel ≥ 1 con los usos agotados que la actividad no gasta no se puede lanzar.
- **Niebla del espectador (2b):** si no se encuentra la exploración del creador, se le pide que la guarde, y se anota qué
  consulta respondió.
- **LLM (8):** los backends que están calentando o fallaron el último calentamiento van detrás de los sanos (el GTX 1660
  hacía esperar 45 s cada combate).
- **Ruido (10):** `gm-delegate` no anota los cambios de dnd5e (`lastMovedToken`) ni de *BG3 HUD*.

### Changed
- **Atacante salvaje (11, decisión del usuario 13/12):** también repite los dados extra que hace el propio arma
  (Matadragones, Lengua de fuego…); nunca los de rasgos o conjuros. Ajuste `savageWeaponExtra`.

## [1.1.10] - 2026-12-12

Backlog 1.1.10: logs del 11/12 (seis partidas: Ruvana, Aren, Xandor, Darian, Gumersindo, Laker), el modo espectador que
no funcionaba y decisiones del usuario (12/12 07:16: espectador sin fichas, GM sin apuntar, objetos a mano revertidos,
reglas 2024 siempre). Reglas puras en `rules/v1110.mjs` (`tests/v1110.test.mjs`); monje y revisión de ficha en
`combat/v1110.mjs`; niebla del espectador en `dungeon/spectator.mjs`; integración en `tests/v1110-integration.test.mjs`;
regresión de la 1.1.7–1.1.9 en `tests/v117-119.test.mjs` (las pruebas de esas versiones nunca llegaron al repositorio).

### Fixed
- **Modo espectador (1, GRAVE):** `dg.spectate` y `dg.unspectate` no estaban en la lista de peticiones del socket: el
  ejecutor ignoraba el *Mirar* de los jugadores. Un GM ya no se apunta como espectador (se le abre la escena; aviso en la
  cuenta ejecutora). Visión: también `_isFogExplorationSource` (Foundry 14) y reinicio de la visión cuando cambia el
  estado; niebla copiada del creador de la sala (`spectate-fog`); trazas `dg-spectate-view` / `dg-spectate-vision-empty`.
- **Combate colgado (2, GRAVE):** `passTurnIf` dejaba la clave del turno bloqueada para siempre; si el combate volvía al
  mismo turno de un PNJ, nadie podía pasarlo (31 min el 11/12). Ahora se libera, y un vigilante pasa (o juega) cada 20 s
  el turno de un PNJ parado (`combat-stall-fixed`), también al denegar una huida. `combat-turn-change` registra los
  cambios de turno ajenos o hacia atrás.
- **Congelación del ejecutor por las huidas (3, GRAVE):** la búsqueda de casilla de huida (14–57 s el 11/12) va acotada a
  la velocidad, por orden, cediendo el hilo y con presupuesto de 300 ms; antes de mover se comprueba que sigue siendo su
  turno (`ai-flee-aborted`).
- **Derribado al levantarse (4, GRAVE):** el efecto estándar del estado (con los cambios de desventaja de Midi/DAE) se
  borra en vez de desnudarse; `pc-unconscious` dice si quedó algo (`proneLeft`).
- **Jabalinas duplicadas (5):** la devolución al terminar el combate se hacía dos veces; ahora en fila e idempotente. El
  relanzamiento desde la ventana de cobertura ya no vuelve a pedir confirmar el lanzamiento. Botón *Atacar cuerpo a
  cuerpo* en el aviso de arma arrojadiza si el objetivo está al alcance.
- **Uncanny Metabolism (6):** la recuperación de *Focus Point* por otra actividad ya no se revierte (`integrity-auto
  why: "recuperación por …"`). Regla 2024: se ofrece al tirar la iniciativa (`pc-feature-offer`); en otro momento, no.
- **Ataque sin tirada (8):** se devuelve la acción aunque el PJ se haya movido (se conserva el movimiento) y, si era un
  conjuro, el espacio (se vuelve a gastar si la tirada llega tarde).
- **Ataque de oportunidad con cobertura (9):** no abre la ventana de cobertura: la cobertura se aplica sola (total = sin
  ataque). Antes el resultado salía vacío al momento y el ataque llegaba en el turno siguiente.
- **Errores y ruido:** restauración tolerante a efectos ya borrados (10); la IA no ataca con el combate cerrándose (13);
  `zone-unsupported` y `pc-mastery-skip` solo dentro de una mazmorra (17).
- **Registro (11):** tres reintentos antes del modo antiguo y vuelta a archivos cada 10 min (`log-retry`, `log-restored`).

### Added
- **Objetos y cantidades a mano (14):** se revierten dentro de la mazmorra (`integrity-reverted`).
- **Pociones (15):** acción adicional (2024) aunque la ficha diga reacción.
- **Open Hand Technique (16):** solo tras un golpe de *Flurry of Blows* en tu turno (`pc-feature-denied`).
- **Revisión de la ficha al entrar (19):** `dg-sheet-warnings` y susurro a los GM.
- **IA atascada (pendiente de la 1.1.8 #1):** dos turnos sin poder acercarse → se reúne con el compañero más cercano
  (`ai-approach-ally`).
- **Registro:** `gm-delegate` con las claves cambiadas (12).

## [1.1.9] - 2026-12-11

Backlog 1.1.9: cuatro logs del 10 y 11/12 (Darian, Yago, Xandor, Laker, dos mazmorras a la vez), peticiones y decisiones
del usuario (10/12 11:01, 10/12 14:48, 11/12 10:44) y la ficha del *Guight*. La 1.1.9-beta.1 no llegó a publicarse: va
incluida. Reglas puras en `rules/v119.mjs` (`tests/v119.test.mjs`, 18 pruebas); cliente y ejecutor en `combat/v119.mjs`.

### Fixed
- **Combate ajeno en la barra de los jugadores (13, GRAVE):** un combate sin escena abierto fuera de las mazmorras se
  mostraba dentro; 30 de 33 turnos de PJ acababan por el plazo de 180 s. Ahora el módulo y los jugadores no pueden meter a
  un PJ que está en una mazmorra en un combate que no es el de su instancia (`foreign-combatant-blocked`); un **GM humano
  sí** puede añadir PJ a sus propios encuentros (solo se le avisa). Al empezar su turno, el jugador ve el combate de su
  mazmorra (`combat-viewed`). El ejecutor avisa a los GM de un combate sin escena o con PJ de una mazmorra
  (`foreign-combat`).
- **GM de los otros módulos (11):** con varios GM conectados, Midi-QOL, DAE (socketlib) y dnd5e mandaban su trabajo de
  GM al GM activo que elige Foundry, no a GM-Auto. Ahora `game.users.activeGM` y `User#isActiveGM` devuelven la cuenta
  ejecutora cuando está conectada, en todos los navegadores (libWrapper si está activo). Ajuste *Tareas de GM de
  Midi-QOL, DAE y dnd5e en la cuenta ejecutora* (activado). Registro: `gm-authority`, `gm-other-active`, `gm-delegate`;
  aviso si Midi-QOL tiene otro *Preferred GM*. Consola: `poc.gmAuthority()`.
- **Lanzamiento que no se aplica (1, GRAVE):** un conjuro de «una criatura» sin objetivo se abortaba tras gastar el uso y
  la integridad revertía la devolución («usos recuperados a mano»). Ahora una devolución del uso por la propia actividad
  en los 3 s siguientes no se revierte (`integrity-auto`), devuelve la acción o acción adicional (`use-refund`) y no
  cuenta el lanzamiento. Los conjuros de salvación, curación o utilidad sobre una criatura piden un objetivo antes de
  gastar nada (`no-target`).
- **Ataque cancelado desde el aviso de cobertura (5, GRAVE):** la acción se devuelve en el momento (antes, a los 10 s y
  sin aviso).
- **Rechazar el modo alternativo (9):** la sala se cancela de verdad (`room-cancelled`).
- **Notas perdidas (6):** `maneuver`, `ammo` y `blade-cantrip` vuelven a la tabla de notas (un comentario las tapaba).
- **`pc-damage` (7):** sin la tirada de activación de las maniobras que no son ataques (*Feinting Attack*).
- ***Hex* (10):** el registro de mover la marca lo dice bien y sale una vez.
- ***Guight* (16):** los disparos justo después de moverse terminaban sin tirada. La IA espera a que acabe la animación
  del movimiento (`midi-attack-settle`) y reintenta una vez un uso que termina en seguida sin tirada
  (`midi-attack-retry`). *Drenaje de vida*: daño necrótico si la ficha no trae tipo, el máximo de PG del objetivo baja lo
  mismo que el daño (efecto `lifeDrain`, `pc-max-hp-reduced`; vuelve al salir) y sustituye **uno** de los ataques del
  multiataque, no el multiataque entero.

### Added
- **Armas arrojadizas (4, regla de casa del 10/12):** ventana antes de lanzar (*Lanzar* / *Cancelar*, que no gasta
  nada); sin unidades no se lanza (`thrown-empty`). El arma lanzada se apunta (`pc-thrown`); al empezar su turno
  siguiente se ofrece recogerla gastando la acción (`pc-thrown-pickup` / `pc-thrown-left`); el resto se devuelve al
  terminar el combate o al salir (`pc-thrown-recovered`).
- **Modo espectador (17, petición del 11/12):** en la ventana de crear mazmorra, *Mirar una partida en juego* lista las
  partidas en curso. El espectador va a la escena de la instancia y ve con la visión de sus PJ, sin contar para nada.
  Siempre permitido (sin opción del creador). Eventos `spectate` / `spectate-end`.
- **Tiradas y mensajes por instancia (8):** las tiradas, tarjetas y avisos de una mazmorra solo los ven sus miembros,
  sus espectadores y los GM (ajuste nuevo, activado). Lo que el jugador ya hizo privado no se toca.
- **Foto de recursos al entrar (3):** evento `snapshot` con usos gastados y su periodo, espacios, dados de golpe y PG
  temporales, para comprobar un descanso hecho fuera.
- **Congelaciones del ejecutor (14):** `executor-stall` cuando el bucle de eventos llega ≥ 5 s tarde; `diag-health`
  incluye el mayor retraso desde el informe anterior.

## [1.1.8] - 2026-12-10

Backlog 1.1.8: errores vistos con la 1.1.7 (08/12), logs del 08 y 09/12, feedback de Xajmar y decisiones del usuario
(09/12: huidas, reglas 2024 para *Hex* y *Marca del cazador*, texto 2024 de la *Capa de desplazamiento*). Reglas puras en
`rules/v118.mjs` (`tests/v118.test.mjs`); reloj de la instancia y Capa de desplazamiento en `combat/v118.mjs`;
integración en `tests/v118-integration.test.mjs`; regresión de las reglas de la 1.1.3–1.1.7 en `tests/v113-117.test.mjs`.

### Fixed
- **Registro en archivos (10, GRAVE):** Foundry 14 rechazaba los lotes `.jsonl` («disallowed extension») y el registro
  volvía al ajuste del mundo (4000 eventos). Ahora son `.json` (un array con un evento por línea). Si la extensión no se
  admite, pasa al modo antiguo sin intentar la subida; el aviso sale una vez por sesión y guardar la configuración ya no
  reintenta la subida salvo que cambie «Dónde se guarda».
- **Configuración del registro (9):** las casillas de categorías no cambiaban con el nivel (todas marcadas siempre).
  Ahora marcan lo que se guarda de verdad; en *personalizado*, el nivel mínimo vuelve a marcarlas. `diag-health` pasa a
  *partida*, para verse con *info*.
- ***Hex* gratuito de *Shadowmoor Hexer* (12, GRAVE):** se bloqueaba como «mover la marca» («terminó al acabar el combate
  anterior»). Un uso que gasta el uso del objeto (o la actividad principal del conjuro) es un lanzamiento.
- **Poción relanzada tres veces (16):** tras el cambio de objetivo, la curación se tiraba varias veces y los PG quedaban
  con la última. Ahora un solo relanzamiento por actor y objeto, fuera de la cadena de hooks del uso cancelado.
- **Huidos en bucle (11):** un huido visto de nuevo abría combates sin hostiles que se cerraban solos (8 en 54 s). Ahora
  vuelve como hostil; un huido que nadie ve no abre combate.
- **Integridad (18):** sin alertas cuando antes y después son iguales; una ficha reescrita entera se anota solo con lo
  que cambió.
- **IA (1, 5):** no dispara a distancia a quien no ve (se acerca); ataca desde donde está si el objetivo ya está a su
  alcance real (10 ft de una criatura grande).

### Changed
- ***Hex* y *Marca del cazador* (13): reglas 2024.** Se retira la regla de casa del 02/12 (terminaban con el combate).
  La concentración dura según el nivel del espacio (*Hex*: 1/4/8/24 h; *Marca del cazador*: 1/8/24 h) y caduca con el
  reloj de la instancia. Mover la marca solo con el objetivo a 0 PG (y la acción adicional).
- **Huidas (11):** decisión del usuario (09/12): la huida solo es efectiva si ningún PJ ve a la criatura al terminar su
  turno; si alguien la ve, sigue en combate (`ai-flee-seen`) y se la puede matar. Los ataques de oportunidad que la
  alcanzan se resuelven con su daño antes de decidir.
- **LLM (3):** cola por servidor (una petición a la vez por defecto; el plazo cuenta al salir de la cola;
  `llm-queue-timeout`). Dos calentamientos fallidos → `llm-backend-down` hasta que responda (reintento cada 10 min); los
  caídos solo se usan si no hay otro.
- **IA (6):** el cálculo de camino evita las zonas dañinas (*Spike Growth*, *Espíritus guardianes*) si hay otro camino.

### Added
- **Reloj de la instancia (7):** 6 s por ronda y 1 h por descanso corto (uno por grupo). Caducan los efectos temporales
  de PJ y PNJ (`effect-expired why: tiempo`, `concentration-expired`); los de objetos y los que dependen de una
  concentración viva, no. `mark-duration` con el nivel y la duración de cada marca.
- **Capa de desplazamiento (14, texto 2024):** desventaja en los ataques de la IA contra el portador (con Midi y con el
  plan B); se apaga al recibir daño hasta el inicio de su turno (`item-passive-off`/`item-passive-on`); se suprime con
  velocidad 0; exige sintonía.
- ***Validar plantillas* (2):** aviso si INICIO está a la vista de una región de encuentro.
- **Pruebas (4):** regresión de las reglas puras de la 1.1.3, 1.1.4, 1.1.5 y 1.1.7, en `npm test` y en los dos workflows.

## [1.1.7] - 2026-12-08

Backlog 1.1.7: logs del 04/12 al 08/12, feedback de los jugadores y decisiones del usuario (08/12, 18:48 y 18:57).
Reglas puras en `rules/v117.mjs` (`tests/v117.test.mjs`); zonas y flujos tardíos de Midi en `combat/v117.mjs`; ficha
limpia en `dungeon/arrival.mjs`; registro en `dungeon/logstore.mjs` y `dungeon/ui/log-config.mjs`; integración en
`tests/v117-integration.test.mjs`.

### Fixed
- **XP 0 al completar (9, GRAVE):** desde la 1.1.6 los muertos ocultos por el módulo no contaban: ninguna mazmorra
  completada daba XP ni botín de criaturas. Ahora cuentan; los huidos vivos no (XP del grupo menos la de los que huyen).
  Si las criaturas suman menos XP que los combates, queda `dg-rewards-mismatch`.
- **Hex y Marca del cazador (10, GRAVE):** el daño extra se descartaba siempre (con dnd5e 6 el origen del efecto es la
  concentración, no el conjuro). Arregla también *Curse Magic* del *Shadowmoor Hexer* (25).
- **Poción que curaba al enemigo (11, GRAVE):** el cambio de objetivo no se aplicaba; ahora se comprueba y, si falla,
  se cancela con aviso. La reversión se revisa a los 3, 8 y 15 s.
- **Combate colgado (20, GRAVE):** un rasgo con estados en otro formato rompía el turno del súcubo (`conditions is not
  iterable`) y el turno «abortado» no pasaba. Ahora se normaliza y un vigilante pasa o rehace el turno
  (`ai-turn-watchdog`). Nueva macro **Mazmorra: combate atascado** (`combat-unstuck`).
- **`markDefeated` (31):** ya no falla si Midi puso *Muerto* antes.
- **War Caster (23):** salen los trucos de hoja (*Booming Blade*, *Green-Flame Blade*) y van primero.
- **Concentración doble (17):** primero Midi; si Midi tira la salvación, el módulo no la pide (`concentration-delegated`).
- **Variantes repetidas (3):** cada variante sale una vez; con una sola no se tira dado.
- **Etiqueta «gasta espacio» (7):** solo en lanzamientos con espacio; varitas y objetos anotan `charges`.
- **Munición (15):** con la pila guardada vacía se elige otra del mismo tipo con flechas.
- **Integridad (13):** un espacio gastado espera 5 s a la nota del lanzamiento antes de avisar.
- **Flujos de Midi tardíos (5):** los que empezaron con el combate ya cerrado no hacen daño ni ponen efectos
  (`midi-late-workflow`).

### Changed
- **Daño directo (21):** bloqueado siempre (no hay GM humano que lo apruebe); queda como `integrity-hack`. La macro
  *daño directo* se retira.
- **Iniciativa (6):** automática para PJ y criaturas. Ventaja solo si está Escondido (Sigilo); si no, normal; nunca
  desventaja (se quita la de sorpresa de la 1.1.4). `initiative-auto` con el modo de cada uno.
- **Ficha limpia al entrar (12):** al llegar a INICIO se quitan estados, efectos temporales y cansancio
  (`arrival-cleaned`). Lo quitado no vuelve al salir.
- **Descansos (35):** en la mazmorra, 2 cortos como máximo y ningún largo; nunca en combate; fuera, sin límite. Se
  cancelan con aviso (`pc-rest-denied`).
- **Usos y espacios recuperados a mano (14):** se revierten, se avisa en el chat y se registran (`integrity-reverted`).
- **Registro (30, 33):** sale del ajuste del mundo a archivos JSON Lines en la carpeta del mundo (sin límite de 4000 ni
  reenvío a todos los navegadores; el ajuste guarda solo avisos y errores). Si no se pueden escribir, vuelve al ajuste
  (`log-fallback`). La exportación lee los últimos días. Salud del ejecutor cada 15 min (`diag-health`).
- **Imagen por defecto (29):** las criaturas sin retrato ni token reciben una imagen de Foundry (se sigue anotando
  `art-missing`).

### Added
- **Espíritus guardianes y Spike Growth (22):** aura de 15 ft (salvación de Sabiduría al entrar o al terminar el turno,
  mitad con éxito, mitad de velocidad) y 2d4 por cada 5 ft recorridos dentro.
- **Reacciones en el plan B (24):** *Hellish Rebuke* y similares al recibir daño (el módulo pregunta y lanza). Aviso
  único `dg-alt-mode-runtime` al pasar al plan B.
- **Configuración del registro (34):** *Registro de eventos → Configurar* (nivel fatal/error/warn/info/debug o
  personalizado por categorías, días que se exportan y dónde se guarda).
- **Cobertura (28):** la ventana y `pc-cover` dicen qué la da (criatura o muro).
- **`arrived` (19):** con la versión del módulo del jugador y del ejecutor.

## [1.1.6] - 2026-12-04

Backlog 1.1.6: frontera de la mazmorra (decisión del usuario), retirada del contenido de prueba de las PoC y logs del
04/12 (14:26, 16:52, 17:03 y 18:48; Yago, Laker y Xandor). Reglas puras en `rules/v116.mjs` (`tests/v116.test.mjs`);
frontera en `dungeon/scope.mjs`; integración en `tests/v116-integration.test.mjs`.

### Changed
- **Frontera de la mazmorra (1):** todo lo del módulo (visión, combate, economía, integridad, críticos, agarres,
  concentración, daños condicionales…) solo actúa en las escenas que son **instancias de una partida** (marca
  `instance`). La marca `watch` ya no basta sola: al arrancar el ejecutor la quita de las escenas que no son instancias
  (`scope-startup`). Poblar una escena que no es instancia da error. Diagnóstico: `api.scopeReport()`.
- **PNJ muertos (11):** el token del PNJ muerto se oculta (solo el token; el actor no se toca) y ya no bloquea el paso.
  El combatiente queda derrotado y oculto, también en los grupos de iniciativa. Cuenta para la victoria y la XP.
  Ajuste *Ocultar el token de los PNJ muertos* (activado).
- **Integridad (17):** no se anotan los cambios automáticos: Ensangrentado y carga (dnd5e), espacios de conjuro
  gastados al lanzar, efectos creados por un objeto propio (Escudo de fe de Midi), usos que dnd5e devuelve cada turno y
  los que cambia el propio módulo (`integrity-auto`).
- **`pc-cast` (20):** anota el nivel real del lanzamiento (el del espacio gastado) y el espacio.

### Fixed
- **Combate colgado (12):** si el único hostil huía y volvía (o moría con la marca de huido), el combate no terminaba.
  Ahora un huido que muere cuenta como derrotado y, si todos los hostiles huyeron, el combate se cierra (`huida`). Al
  pasar de turno también se comprueba el final.
- **Retirarse con la Acción astuta (19):** desde la 1.1.0 no evitaba los ataques de oportunidad (la función no se
  exportaba). **Esconderse** con la Acción astuta gasta la acción adicional una sola vez (la actividad y la tirada de
  Sigilo ya no se cobran por separado); sin acción ni adicional, el ejecutor lo deniega aunque el cliente no lo haga.
- **Notas del cliente (3):** el campo `kind` de las notas pisaba su tipo: las de la economía salían como "nota
  desconocida". Las desconocidas se registran (`pc-note-unknown`).
- **Devolución falsa de la acción (15):** con Midi la tirada llega antes que `postUseActivity`; el vigilante de 10 s ya
  la tiene en cuenta (antes devolvía la acción y permitía un ataque de más).
- **Cobertura y economía (5):** la ventana de cobertura va después de la economía y la munición; si el relanzamiento
  falla se borra el efecto de cobertura (`pc-cover-cleared`) y se libera el uso pendiente.
- **Munición (6):** disparar sin munición se cancela con aviso (`pc-ammo`).
- **Ataque furtivo (7):** el modo de la tirada se lee de la fórmula (Midi pone `2d20kh` sin tocar `advantageMode`).
  Cada comprobación queda en el log (`pc-sneak-check`).
- **Ataque que inicia un combate ya empezado:** se une al combate en vez de pedir otro.
- **Ejecutor sin escena en pantalla (16):** abre la escena en curso al arrancar y cuando cambia (`executor-view`); antes
  todos los ataques de la IA iban por el plan B.

### Added
- **Versión del cliente (14):** el ejecutor rechaza crear, unirse o empezar una partida desde un navegador con otra
  versión del módulo (`client-version-mismatch`; "recarga la página").
- **Ventana de tirada (18):** cada vez que se abre la ventana de ventaja / normal / desventaja de un PJ queda en el log
  con el arma, el modo guardado y los motivos (`pc-roll-dialog`). Al empezar el turno de un PJ, el modo guardado de sus
  armas vuelve al normal si era mano torpe o arrojada (`pc-attack-mode-reset`).
- `tools/check-test-list.mjs`: la CI falla si una prueba de `tests/` no está en `npm test` o en los workflows (9).

### Removed
- **Contenido de prueba de las PoC (2):** escenas y montajes de PoC2/PoC3/PoC Encuentros (`setup`, `place`, `torch`,
  `watch`…), la macro *Crear plantilla de prueba* (se borra al instalar las macros) y `buildTemplate`.

## [1.1.5] - 2026-12-04

Backlog 1.1.5: log del 04/12 (1.1.4, Mina de Hein nivel 1, Yago contra el Lobo B) y decisiones del usuario sobre el
Sigilo. Reglas puras en `rules/v115.mjs` (Node, `tests/v115.test.mjs`); hooks en `combat/v115.mjs`; integración en
`tests/v115-integration.test.mjs`.

### Changed
- **Sigilo fuera de combate (1):** un solo intento. Escondido o tras fallar, la tirada se cancela con un aviso
  (`stealth-reroll-denied`). El intento se recupera al empezar un combate y queda libre al terminarlo (`stealth-reset`).
  En combate, cada intento es la acción de Esconderse (o la adicional con *Cunning Action*) y la cuenta la economía.
  Un fallo quita el Escondido que hubiera.
- **Encontrar a un PJ escondido (3):** fuera de combate, la primera vez que un hostil lo ve compara su Percepción
  pasiva con la CD; después, cada vez que el PJ se mueve a su vista, tira Percepción. En combate siempre tira. Igualar
  la CD basta. Si lo encuentran: fin del Escondido, combate con toda la región (`trigger: "stealth-found"`) y todas las
  criaturas del combate saben dónde está (`stealth-found-known`). Si no, `stealth-kept` y sin combate. Un PJ escondido
  que ve a un hostil ya no empieza el combate (`sighting-hidden-pc`). La IA sin objetivo puede gastar su turno en
  **Buscar** (`ai-search`).

### Fixed
- **Acción gastada sin tirada (2):** si un ataque no llega a tirarse en 10 s, se devuelve la acción
  (`pc-economy-revert`); si la tirada llega tarde, se vuelve a anotar (`pc-economy-reapply`). Los bloqueos de la
  economía dejan rastro (`pc-economy-denied`).
- **Ataque furtivo (4):** exige ventaja, o un aliado a 5 ft del objetivo sin desventaja, con arma Sutil o a distancia.
  El daño de los acompañantes "del tipo del arma" usa el del arma del ataque.

### Added
- **Derribado (5):** ventana al empezar el turno para levantarse (mitad de la velocidad; `pc-stand`,
  `pc-stand-declined`, `pc-stand-denied`) y macro **Mazmorra: levantarse** (instalar las macros de nuevo).
- **Registro (6):** `pc-attack.advWhy` con los motivos de la ventaja o la desventaja.

## [1.1.4] - 2026-12-04

Backlog 1.1.4: logs del 02/12, 03/12 y 04/12 (1.1.2 y 1.1.3, dnd5e 6.1.2, Midi-QOL 14.7.1), comentarios de los jugadores
(tito1512, xajmar, byorj), los JSON de la pistola *Duelo*, *Demoralizing Shout*, *Booming Blade* y *Green-Flame Blade*, y
la ficha de Xandor. Reglas puras en `rules/v114.mjs` (Node, `tests/v114.test.mjs`) y tablas nuevas `zone-rules.js`,
`maneuver-rules.js` y `rider-damage-rules.js`; hooks y peticiones en `combat/v114.mjs`.

### Fixed
- **Efectos alternativos (2):** *Hex* en español ("Maleficio: Fuerza", sin espacio antes de los dos puntos) volvía a
  aplicar las seis características. Se reconoce cualquier separador. Las criaturas (Sombra, *Draining Swipe*) tiran el
  dado y aplican solo esa opción (`effect-variant`).
- **Curación a un hostil (3):** beber una poción cura a quien la bebe; curar a un hostil pide confirmación; el ejecutor
  deshace una curación a un hostil sin confirmar (`pc-heal-reverted`).
- **Atacar fuera de combate (4):** el uso se cancela y empieza el combate (`trigger: "pc-attack"`); los hostiles que no
  detectaban al PJ tiran la iniciativa con desventaja. Atacar a un muerto se cancela. Ajuste *Atacar inicia el combate*.
- **Escondido (5):** atacar lo termina en el ejecutor (con y sin Midi) y el hostil atacado recuerda la posición.
- **Daños sueltos sin impacto (6, 29):** Ataque furtivo, Marca del cazador, Hex, Castigo divino, maniobras… solo tras un
  impacto del PJ a ese objetivo en el mismo turno; una vez por turno los que lo dicen; nunca al propio token o a un
  aliado. Hex y Marca del cazador, además, solo con su concentración viva (y mover la marca también: regla de casa).
- **Tácticas de manada (7)** en la ventaja de la IA.
- **Estados "hasta el final de su siguiente turno" (8) y marcas (19):** Foundry 14 los caducaba al empezar el turno
  siguiente (caducidad `turnStart` del núcleo). Los caduca el módulo; una marca borrada por otra fuente se restaura una
  vez; no se crean marcas fuera de combate ni sobre muertos. `effect-created/deleted` registran la duración y las
  opciones de quien los borra.
- **Multiataque (9, 17):** un rasgo de área del multiataque (Semblante inquietante) ya no cierra el turno; un ataque
  suelto que forma parte del multiataque sube a multiataque; con el objetivo adyacente, cuerpo a cuerpo.
- **Velocidad (10):** el aviso de llegada dice el agotamiento y la parte sin causa conocida; `pc-speed` con el desglose.
- **Duplicados (11):** el mismo efecto y origen en menos de 2 s, y las maestrías no apilables (Debilitar), no se repiten.
- **Vigilante (12):** un turno que termina con el combate ya no se cierra como `vigilante` (`ai-turn-closed`).
- **Registro (13):** `pc-cast`, `pc-economy`, `diff` entre la tirada y lo que aplicó Midi, `targetDead`, `hpSeen` de las
  curaciones desde el inicio del uso, texto de `uses-per-turn`.
- **Efectos condicionados (14):** el Familiar vampírico y la Araña de fase paralizan solo si el daño deja a 0 PG (con
  Midi y en el plan B); entonces el PJ queda estable.
- **Basilisco (15):** la actividad de seguimiento (*Second Save*) ya no es una acción; la Mirada (acción adicional) no
  cierra el turno; la segunda salvación se pide al final del siguiente turno del objetivo (`follow-up-save`).
- **Frustración (16):** nunca descarta a un PJ adyacente; solo cuentan los turnos sin llegar; la IA no se aleja de un PJ
  adyacente (ataque de oportunidad) salvo para rematar (`ai-oa-avoid`).
- **Concentración de los PJ (18):** el módulo pide la salvación (CD 10 o la mitad del daño) con el daño de la IA, con
  Midi y en el plan B; otra fuente no la quita mientras tanto (`concentration-kept/lost`).
- **Ventana del modo alternativo (20):** texto más claro, motivo al cancelar y aviso al GM si la pestaña de GM-Auto
  lleva más de 10 min oculta (`executor-hidden-long`). Sin respuesta sigue siendo no entrar (decisión del usuario).
- **Plan del LLM (21):** claves repetidas o pasos que faltan → `llm-bad-shape` y pasos del motor básico.
- **Armas con cargador (22):** disparar no gasta la munición del inventario; tambor vacío → no dispara; macro
  *Mazmorra: recargar*.
- **Thirsting Blade y Eldritch Blast (23, 30):** dos ataques solo con el arma del pacto; los rayos por nivel en una sola
  acción (también con una copia del conjuro).
- **War Caster (24):** conjuros de una acción y un objetivo en la ventana del ataque de oportunidad.
- **Trucos de hoja (25):** el ataque con el arma forma parte del lanzamiento; daño del truco al impactar; *Booming Blade*
  al moverse; salpicadura de *Green-Flame Blade* a la criatura elegida.
- **Ataques de oportunidad entre desniveles (26):** solo si el que reacciona podría atacar (sin muro ni desnivel fuera de
  alcance). La plantilla de Peñaverde nv 3 queda pendiente de la decisión del usuario.
- **Maniobras (27):** *Feinting Attack* (ventaja y dado al siguiente impacto), *Goading Attack* (salvación de Sabiduría
  y Provocado), *Demoralizing Shout* (−dado al siguiente impacto cuerpo a cuerpo contra otro), resto en la tabla.
- **Curse Magic (30):** daño psíquico = competencia al atacante maldito con Hex que impacta, una vez por turno.

### Added
- **Zonas de conjuro (1):** *Web*, *Entangle*, *Grease*, *Sleet Storm*, *Stinking Cloud*…: salvación al empezar el turno
  o al entrar, Apresado mientras siga dentro, la IA intenta liberarse si no tiene a quién atacar, y la zona termina con
  la concentración (`pc-cast-zone`, `zone-save`, `ai-escape`). Ajuste *Zonas de conjuro de los PJ*.
- **Integridad de la partida (28):** los cambios a mano de un jugador en su PJ dentro de la mazmorra (PG, efectos
  impuestos, objetos, espacios, iniciativa, descanso largo, dados de golpe fuera de un descanso corto) se guardan en el
  registro (`integrity`) y el chat anuncia "Se ha guardado la actividad de X para un análisis posterior". No se bloquea
  nada. Descansos cortos permitidos (`pc-rest`). Macros *Mazmorra: descanso corto* y *Mazmorra: reportar un fallo*.

### Pendiente (anotado en el backlog)
- Zonas: coste doble del terreno difícil en el camino de la IA y del PJ, y que la IA rodee las zonas dañinas.
- Desglose "salva: 0" en `pc-damage` de los conjuros de salvación con Midi (13).
- Plantilla *Nivel de los Peñaverde (nivel 3)*: decidir si el saliente permite el cuerpo a cuerpo entre niveles (26).

## [1.1.3] - 2026-12-02

Backlog 1.1.3: logs J y K del 02/12 (Laker, Aren y Yago con dnd5e 6.1.2 y Midi-QOL 14.7.1), JSON de las dagas de Yago y
de la Estirge, y el banco sintético de la 1.1.2 (S11, S23). Reglas puras en `rules/v113.mjs` (Node); hooks y escrituras
en `combat/v113.mjs`.

### Fixed
- **Sigilo sin efecto (9).** dnd5e 6 guarda la tirada de habilidad como mensaje de tipo `check` con `system.skill`; el
  módulo solo reconocía `flags.dnd5e.roll.skillId` (dnd5e 5.3.3) y salía en silencio: el pícaro tiraba Sigilo desde la
  ficha y no pasaba nada (log K: ni un evento de sigilo). Se reconocen las dos formas (`rollKindOf`); el token se busca
  en la escena vigilada del actor si el orador no lo trae; `pc-check` para cada prueba de un PJ y `stealth-hide` con el
  motivo en todos los casos. El aviso "no puede esconderse" explica cómo salir de la vista.
- **Ataques con daga que impactaban sin daño (6).** Al cambiar de modo de ataque (p. ej. el ataque principal tras un
  ataque de Nick en mano torpe), el módulo hacía `item.updateSource()` en el arma: dnd5e recreaba las actividades sin la
  preparación final (competencia, modificador) y Midi cerraba el uso sin tirar daño. Ahora el modo va en la configuración
  del uso (`usage.attackMode`, `workflowOptions.attackMode`) y de la tirada; solo las arrojadizas a distancia tocan el
  objeto, y se vuelve a preparar. El modo se decide después de la economía (el ataque de Nick sale en mano torpe desde
  el uso). `pc-attack` registra `attackMode` y el objeto.
- **Guiding Bolt (10):** la ventaja caducaba al empezar el siguiente turno del lanzador (duración de 1 ronda del efecto
  importado). Si la marca dice cuándo acaba, manda la marca.
- **"Derribado" sin estado (7b):** el efecto estándar de un estado que el actor ya tiene (el de dnd5e tras el *Prone* de
  la actividad del Mastín) ya no se crea; antes quedaba sin el estado y con sus cambios activos.
- **Midi sin escena en pantalla (7c):** con el ejecutor sin ninguna escena abierta, Midi fallaba ("reading 'id'"); ahora
  se usa el plan B directamente (`midi-skip-no-canvas`).
- **`pc-heal` "15 → 15" (2):** el cliente envía los PG que ve al tirar y el ejecutor usa el menor.
- **Registro del LLM (1):** `Authorization: Bearer <token>` ocultaba la palabra y dejaba el token; ahora se oculta el
  valor entero, también `Basic`, `Bearer` suelto y cadenas con forma de JWT.
- Lecturas de `flags.dnd5e.roll` (fin del Escondido y del Invisible al atacar, crítico del daño extra, daño de los PJ
  por mensaje) con las dos formas de mensaje (11).

### Added
- **Armadura adamantina (4):** los críticos contra el portador son impactos normales (también el automático contra
  Paralizado/Inconsciente). Reconocimiento: efecto de Midi sin críticos → propiedad `ada` o identificador
  `adamantine-armor…` de la armadura equipada → texto de la regla. Con Midi en `AttackRollComplete` (antes del daño),
  sin Midi en el daño del PJ y en el plan B de la IA. Eventos `crit-cancelled`, `ai-attack.critCancelled`; `pc-defenses`
  lo dice.
- **Criaturas que se adhieren (7a, Estirge):** por los datos (actividad de daño con activación *inicio de turno*) y el
  texto (original de Babele). Al impactar se adhiere (`ai-attach`); al empezar su turno drena con esa actividad y no
  ataca (`ai-attach-drain`); viaja con su objetivo; se suelta si el objetivo cae o con la macro **Mazmorra: soltar
  criatura adherida** (acción del PJ, `pc-detach`, `ai-detach`).
- `ai-attack` con Midi registra `midiApplied` (daño que Midi dice haber aplicado) y `damageParts` (7a: log K, raw 8 y el
  PJ perdió 9).

### Sin cambio (revisado)
- **El druida ataca con ventaja (5):** correcto. A 79 ft en la oscuridad, la visión en la oscuridad de 60 ft de Laker no
  llega; el druida lo ve por la luz que lleva Laker.
- **Suerte del mediano (8):** la aplica dnd5e (`1d20r1=1`); repetir un 1 nunca empeora, no hace falta preguntar.

### Cómo se valida en el log
| Punto | Evento | Qué esperar |
|---|---|---|
| 2 | `pc-heal` | `antes < después` cuando hubo curación |
| 4 | `ai-attack`, `crit-cancelled`, `pc-defenses` | 20 natural contra el portador: `crit: false`, `critCancelled` con la armadura |
| 6 | `pc-attack` | `attackMode` `oneHanded` en el principal y `offhand` en el de Nick; todos los impactos con `pc-damage` |
| 7a | `ai-attach`, `ai-attach-drain`, `ai-detach`, `pc-detach` | adhesión al impactar; drenaje al empezar su turno |
| 7b | `status-dedup` | "efecto estándar del estado: no se crea" |
| 7c | `midi-skip-no-canvas` | en vez de `midi-fallback` con "reading 'id'" |
| 9 | `pc-check`, `stealth-hide` | cada tirada de Sigilo deja `stealth-hide` (ok o motivo) |
| 10 | `edge-mark`, `pc-attack` | el siguiente ataque del lanzador con `advMode: ventaja` |

## [1.1.2] - 2026-12-02

Backlog 1.1.2 completo (28 puntos): consola F12 y logs G, H e I. Reconocimiento con el orden de la fundación §4 (datos →
`system.identifier` → tabla `rules/*-rules.js` → texto acotado) y validación por el log (regla de trabajo 8): cada punto
deja eventos para comprobarlo. Fuentes: repo en `v1.1.1` (`f250eed`) y Midi-QOL `v14.7.1` (rama `dnd5e-6.1`).

### Fixed
- **Cobertura: tras *Atacar* no se atacaba (3).** La ventana usaba `net`, que solo existía dentro de `clientInit`: el
  `ReferenceError` se tragaba en el `.then` y no llegaba ni la nota ni el ataque (por eso el log G no tenía ningún evento
  de cobertura). Con cobertura total, el mismo error dejaba atacar. Ahora la nota se envía y el uso se relanza sobre la
  **actividad real** del actor (no la copia de trabajo de dnd5e/Midi); si falla, aviso al jugador y `pc-cover` con el error.
  Lo mismo para los relanzamientos de la economía y de la comprobación de alcance.
- **Peticiones de los PJ duplicadas (8).** dnd5e 6 llama a la vez a `dnd5e.rollAttack` y a su alias `rollAttackV2` (y a
  `rollDamage`/`rollDamageV2`): cada tirada se enviaba dos veces y el desglose sumaba el doble. Un envío por tirada e
  **identificador de ejecución** (workflow o tirada + fase) que el ejecutor deduplica (`dup-request`). Las maestrías,
  una por impacto.
- **Látigo de espinas (6):** la validación usa el alcance de la **actividad** (30 ft) antes que el cuerpo a cuerpo.
- **PJ en la casilla de otro (7):** se atraviesa, pero no se termina en ella (cadáveres, NPC a 0 PG, incapacitados y
  Diminutos no ocupan). `move-blocked` con "ocupada".
- **Hex (18):** la característica se pregunta solo al lanzar (otra concentración); mover la marca la reutiliza. La
  elección va ligada a la concentración y se olvida al terminarla. Antes se recordaba entre mazmorras.
- **`ai-immune-swap` con motivo falso (17):** sin tipo de daño ya no dice "inmune".
- **`pc-damage` con `hpAfter` viejo (13):** espera a que cambien los PG (hasta 3 × 6 s); si no, `hpAfter: null` y nota.
- **Avisos de API obsoleta (1, 2):** `EDGE_SENSE_TYPES` / `EDGE_DIRECTIONS`; `resultUuid` no toca los getters viejos de
  `TableResult` (filas de texto → `null`).
- **Error del stub de integración (28):** el simulador tiene `Combat#createEmbeddedDocuments`; un error inesperado del
  módulo en la integración **hace fallar** la suite.
- **Efecto duplicado (15):** el mismo uso (origen + momento, o workflow de Midi) no crea dos efectos (`effect-dedup`).
- **Regiones con círculos o anillos (24):** las formas circulares de Foundry 14 se ignoraban al poblar.

### Added
- **Motor de rasgos de las criaturas (21; con 10, 12, 16 y 17):** cada actividad tiene familia (`attack`, `save-damage`,
  `save-condition`, `drain-heal`, `heal`, `on-death`, `reactive`, `utility`, `unsupported`) con `detect` / `canUse` en
  `rules/v112.mjs` y tabla `rules/trait-rules.js`. Los reactivos (*Cubo de moco*) y los no soportados no se ofrecen a la
  IA (`ai-trait-filter`, `ai-trait-unsupported`); el LLM solo recibe como acciones los rasgos ejecutables.
  *Encantar* (salvación con estado en el texto) se resuelve con la salvación del PJ en su navegador y el estado con
  inmunidades. *Consumir vida* (`drain-heal`) solo con un PJ a 0 PG a 5 ft y si necesita curarse; acción adicional (no
  sustituye al ataque); evento `ai-drain`.
- **Concesiones de la economía (4):** *Ráfaga de golpes* da dos golpes (tres a nivel 10) por una acción adicional y un
  punto; el segundo no cuenta ni consume. Tabla `rules/grant-rules.js`; evento `pc-grant`.
- **Atacante salvaje (5):** ventana en cada impacto con arma mientras no se haya usado en el turno (con Midi, antes del
  daño); dobla los dados del arma y aplica el mayor (`{1d8,1d8}kh`). Los usos "una vez por turno" mal importados se
  devuelven al empezar el turno del PJ (`uses-per-turn`).
- **Desviar ataques (26):** reacción del módulo al impactar, **antes del daño**, con Midi (`AttackRollComplete` /
  `DamageRollComplete` + `setDamageRolls`) y en el plan B. Reduce antes de resistencias; nunca cura. Si queda en 0 y hay
  puntos y criaturas a 5 ft (regla de casa), ventana de redirigir con la lista (preselección solo si el objetivo marcado
  está en ella). Midi deja de ofrecer la actividad por su cuenta (`midi-qol.ReactionFilter`). Eventos `pc-reaction`,
  `pc-redirect`.
- **Librarse de estados (25):** al empezar el turno, ventana para escapar de Agarrado/Apresado con Atletismo o
  Acrobacias (gasta la acción; `pc-escape`); al terminarlo, repetir la salvación de los estados que lo permiten
  (`pc-repeat-save`).
- **Modo alternativo al entrar (20):** si no hay Midi o la pestaña de GM-Auto está oculta, cada jugador de la sala
  confirma si entra (45 s); quien no entra no gasta la partida. Eventos `dg-alt-mode`, `dg-alt-mode-answer`.
- **Movimiento incorpóreo (22):** la IA atraviesa criaturas y muros como terreno difícil (`ai-move-trait`).
- **Reparto por zonas (24):** las criaturas de la reserva se reparten entre las zonas conectadas de la región (formas
  separadas, anillos, trozos partidos por muros); `encounter-populate` lista formas y zonas.
- **Registro (9, 11, 19, 23):** `ai-oa` con el camino y la casilla de salida; `pc-heal` (curaciones y PG temporales);
  `ai-attack` con Midi lleva `d20` y `formula`; `llm-request` / `llm-response` con el prompt y la respuesta (sin
  credenciales, 32 KB por entrada, ajuste `llmLog`), enlazados con `ai-target` / `ai-substitute` por `llmId`.
- **Paso brumoso (27):** el movimiento tras un teletransporte no provoca AO del hostil (`ai-oa-skip`).
- Ajustes nuevos: `deflectAttacks`, `deflectRedirectFt` (5), `escapePrompt`, `endMovableMarks`, `llmLog`.

### Changed (reglas de casa)
- Hex y Marca del cazador terminan con el combate (`concentration-ended-combat`); los demás conjuros de concentración no.
- Redirigir de Desviar ataques a 5 ft también contra ataques a distancia.

### Cómo se valida en el log
| Punto | Evento | Qué esperar |
|---|---|---|
| 3 | `pc-cover` | `decision: "atacar"`, `launched: true` y después el `pc-attack` del mismo PJ |
| 4 | `pc-grant` | Ráfaga: `used 1/2` y `2/2`, `consumed: false` en el segundo |
| 5 | `pc-on-hit`, `uses-per-turn` | `option: "usado"` con `formulaAfter` `{XdY,XdY}kh`; usos devueltos al empezar turno |
| 6 | `pc-use-blocked` | motivo, `distFt`, `reachFt` y `reachSource` (Látigo de espinas ya no sale) |
| 7 | `move-blocked` | "ocupada" con la casilla |
| 8 | `pc-attack`, `dup-request` | un `pc-attack` por tirada; `dup-request` si llega repetida |
| 9 | `ai-oa` | `path`, `exitCell` |
| 11 | `pc-heal` | partes, total y PG antes → después |
| 13 | `pc-damage` | `hpAfter` distinto de `hpBefore` o `null` con nota |
| 15 | `effect-dedup` | el segundo efecto del mismo uso no se crea |
| 16 | `ai-drain`, `ai-trait-skip` | solo con un PJ a 0 PG |
| 17 | `ai-immune-swap` | motivo "sin tipo de daño" o "inmune" de verdad |
| 18 | `effect-choice`, `concentration-ended-combat` | `how: "jugador"` al lanzar, `recordada (mismo lanzamiento)` al mover |
| 19 | `ai-attack` (`via: "midi"`) | `d20` y `formula` |
| 20 | `dg-alt-mode`, `dg-alt-mode-answer` | respuesta de cada jugador; quien no entra sin `spend` |
| 21, 10, 12 | `ai-trait-filter`, `ai-trait-unsupported`, `ai-use` (`family`) | familia y motivo |
| 22 | `ai-move-trait` | casillas cruzadas |
| 23 | `llm-request`, `llm-response` | mismo `llmId` en `ai-target` |
| 24 | `encounter-populate` | `formas`, `zonas` con criaturas en varias |
| 25 | `pc-escape`, `pc-repeat-save` | CD, tirada, resultado y `actionSpent` |
| 26 | `pc-reaction`, `pc-redirect` | `damageBefore`, `reduction`, `damageAfter`; objetivo y salvación |
| 27 | `ai-oa-skip` | `why: "teletransporte"` |

## [1.1.1] - 2026-12-01

Arreglos de los registros D, E y F (30/11 y 01/12) y las funciones aprobadas el 01/12: marcas de ventaja, elegir un
efecto, rasgos al morir, acciones de utilidad de la IA, rasgos defensivos y sentidos, y la escala de dificultad ampliada.
Todo sale como 1.1.1. Se mantiene el principio: cada automatización va por la **característica** del objeto, el rasgo o el
efecto (datos o descripción), nunca por su nombre.

### Added
- **Marcas de ventaja** (punto 1): un efecto visible en el portador para todo lo que da ventaja o desventaja a un número
  limitado de tiradas durante un tiempo. Se detectan por los datos (duraciones especiales de DAE + flags de ventaja) o por
  la descripción, en inglés y español (Saeta guiada, Fuego feérico, Esquivar / *Blur*, Debilitar, Hostigar). Con Midi
  llevan sus flags; en el plan B las lee `attackEdge`. Debilitar y Hostigar pasan a este sistema y muestran su icono.
- **Motor de caducidad sin Times Up:** `isAttacked`, `isHit`, `1Attack`, `1Hit`, `turnStart`, `turnEnd`,
  `turnStartSource`, `turnEndSource`, `isDamaged` e `isSave`. Evento `effect-expired`.
- **Cobertura del SRD 5.2.1** (punto 7): antes de un ataque, de las esquinas del atacante a las de la casilla objetivo;
  muros y criaturas en medio. Media (+2) y tres cuartos (+5): ventana *Atacar* / *Cancelar*; total: solo *Cancelar*.
  Cancelar no gasta la acción. Si Midi tiene su cálculo de cobertura activado, el módulo no suma el bonificador otra vez.
- **Elegir un efecto** (punto 15): si una actividad aplica varios efectos alternativos (Hex…), se pregunta al jugador
  (30 s; sin respuesta, el primero) y se borran los demás. Al **mover la marca** (punto 29) se borran los efectos del
  objetivo anterior. Eventos `effect-choice` y `mark-moved`.
- **Rasgos al morir** (punto 20): *Estallido mortal* y similares salen de las opciones de la IA y se lanzan al morir la
  criatura, centrados en ella.
- **Rasgos "una vez por turno al impactar"** (punto 5, Enjambre reunido): tras un impacto en su turno, el jugador elige
  la opción. Daño: se usa la actividad. Mover al objetivo: salvación del hostil contra la CD y empujón de hasta 15 ft.
  Moverse: 5 ft sin gastar movimiento ni provocar AO. Evento `pc-on-hit`.
- **Multiataque con "usa X"** (punto 27): el paso "uses X" / "usa X" entra en el plan. **Corrosión** de la armadura o el
  arma como efecto del módulo (−1), solo dentro de la mazmorra; nunca se destruye un objeto.
- **Acciones de utilidad de la IA** (punto 27): Invisibilidad (Int ≥ 6 y sin objetivo a su alcance o con PG ≤ 50 %) y
  Retirada como acción adicional. Ajuste *Acciones de utilidad de los hostiles*. Evento `ai-utility`.
- **Rasgos defensivos y sentidos** (punto 30):
  - inmunidades a estados de la ficha (`traits.ci`, también personalizadas como "Sleep") y rasgos de la descripción
    ("magic can't put you to sleep") antes de crear cualquier efecto. Evento `immune-condition`;
  - ventaja en salvaciones leída de la descripción ("advantage on saving throws against being charmed") en las
    salvaciones de los PJ y de los PNJ;
  - la IA no elige un ataque o conjuro de un tipo al que el objetivo es inmune (`ai-immune-swap`) y valora las
    vulnerabilidades;
  - sentidos de los PJ desde la ficha, y **sensibilidad a vibraciones** para PJ y PNJ (no detecta a los que vuelan);
  - el informe de llegada lista inmunidades, resistencias y sentidos de cada PJ (`pc-defenses`).
- **Desglose del daño en el chat** (punto 3): una línea por ataque del PJ y objetivo, con cada fuente (arma, Marca del
  cazador, daño añadido por el módulo) y el estado del hostil (nunca sus PG). Eventos `pc-attack` y `pc-damage`.
- **Escala de dificultad ampliada** (punto 25): ocho escalones E0–E7 y selector de seis opciones (*Aprendiz* y *Extremo*
  nuevos). Tope de CR por criatura solo en Aprendiz. Ajustes opcionales *factor de presupuesto por tamaño del grupo* y
  *máximo de criaturas por encuentro*. Las regiones sin tocar se recalculan cuando el grupo pierde miembros. Matriz de
  cobertura: `api.coverage("Escena")`. **Las regiones de las plantillas no cambian.**
- **Botín garantizado** (punto 8c): una mazmorra completada siempre da un objeto de final de mazmorra (hasta 10 tiradas;
  después, uno de la categoría más común). Evento `loot-guaranteed` y resumen "Botín" en el chat.
- **Ventana de reparto** (punto 26): valor en po (o "sin valor") y rareza con el color de dnd5e. El valor sale también en
  el chat del resultado.

### Fixed
- **Ataques de oportunidad de los PJ** (puntos 2, 6 y 9): al pulsar *Atacar*, el ataque se lanza solo, con un botón por
  arma equipada, y cuenta como reacción (la economía ya no lo bloquea como "no es tu turno"). Se pregunta en paralelo a
  todos los PJ de los que sale el hostil en ese punto. El hostil sigue en cuanto llega el resultado (sin la espera fija de
  20 s). Eventos `pc-oa-ask` (con `waitMs`) y `pc-oa-attack`.
- **Estados duplicados** (punto 19): no se crea un efecto que solo aporta estados que el actor ya tiene
  (`status-dedup`). Quitar un estado (levantarse, despertar, soltar el agarre) borra todos los efectos que lo aportan.
- **Agarre** (punto 4): se suelta cuando el agarrador muere, queda incapacitado o se aleja más allá de su alcance.
- **Dormir** (puntos 17, 21 y 23): respeta las inmunidades, segunda salvación al final del turno, se despierta al
  recibir daño y termina con la concentración del lanzador (también con conjuros de un rasgo de lanzamiento). La IA no
  repite un estado sobre quien ya lo tiene o es inmune (`ai-cast-filter`).
- **Daño contra un tipo de criatura** (punto 3): si la descripción del arma da un extra contra un tipo (Espada solar
  contra no muertos) y la actividad no lo trae, se **añade** cuando el objetivo es de ese tipo. Reconoce "no muerto(s)" y
  fórmulas con sabor (`1d8[radiant]`). Evento `pc-type-damage`.
- **Plantillas de área** de los PJ (punto 16): las instantáneas se borran solas tras el uso.
- **Rol "quieto" del LLM** (punto 28): solo para guardianes o criaturas que ya alcanzan a su objetivo; si no, se usa el
  de la ficha (`ai-role-corrected`).
- Maestría Rozar con las propiedades del arma (mágica, plata, adamantina) para las resistencias.

### Changed
- Registro: `ai-flee` con `seenByPcWalls` y `seenNow` (10); `combat-end.aliveOutside` dice "huido" (11);
  `dg-rewards-plan` con partes de monedas, objetos, loot por criatura y votación (12); `pc-mastery.by` y lista de maestrías
  (18); `ai-attack` con la duración del workflow de Midi (22); `mismatch` con los datos del muro (24).
- Pruebas: `tests/v111.test.mjs` (24 pruebas) en `npm test` y en los flujos de GitHub.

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
