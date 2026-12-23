# Mazmorras diarias

Módulo de Foundry VTT para D&D 5e. Los jugadores entran en una mazmorra diaria, solos o en grupo, y el módulo hace de DM
básico:

- Abre el combate cuando un PJ y un enemigo se ven (línea de visión, luz, visión en la oscuridad, sigilo)
- Prepara las iniciativas
- Juega el turno de las criaturas: elige objetivo, se mueve (puertas incluidas) y ataca, con un LLM opcional para la táctica
- Cierra los combates, reparte la XP y entrega el loot de las tablas por nivel
- Restaura a los personajes al salir

Las tiradas de la mazmorra (impacto, críticos, reacciones, salvaciones, daño, curaciones y efectos) las resuelve **el módulo**,
con Midi-QOL instalado o sin él. **Midi-QOL** no hace falta y no hay que desactivarlo: dentro de la mazmorra el módulo lo aparta y
fuera sigue funcionando como siempre (desde la 1.1.15).

## Requisitos

| | Versión |
|---|---|
| Foundry VTT | 14 (probado en 14.371) |
| Sistema dnd5e | 5.3 o posterior (probado en 6.1.2) |
| Midi-QOL (no hace falta) | Si lo usas fuera de la mazmorra: comprobado con el código de la 14.7.1. |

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
   - Desde la 1.1.9, con varios GM conectados, lo que Midi-QOL, DAE (socketlib) y dnd5e mandan «al GM» también lo hace
     la cuenta ejecutora (ajuste *Tareas de GM de Midi-QOL, DAE y dnd5e en la cuenta ejecutora*, activado). Con
     *Automático* o si la cuenta ejecutora no está conectada, elige Foundry. Si Midi-QOL tiene un *Preferred GM*, ponlo en
     *none* o en la cuenta ejecutora (el módulo avisa). En la consola de un GM, `poc.gmAuthority()` dice quién es el GM
     activo y por qué.
2. **Macros.** En GM-Servidor: `await dg.installMacros()`.
   - Las de jugador (*Mazmorra: abrir*, *huir*, *mis acciones*, *correr*, *combate atascado*) las ven todos. La macro
     *daño directo* se retiró en la 1.1.7: se borra al volver a instalar las macros.
   - Las de GM y las de pruebas, solo los GM.
3. **Plantillas.** Son escenas en la carpeta `Encuentros/Plantillas diarias` (ajustable), con:
   - una región **INICIO** con sitio para todos los jugadores de la sala;
   - regiones `Encuentro-<ID>-<dificultad 0–3>-<tipo>` con su reserva de criaturas, o un estilo de mapa para que el módulo las pueble.

   Compruébalas con la macro *Mazmorras GM · Validar plantillas*. Usa cuadrícula **cuadrada**: sin cuadrícula o con
   hexágonos, la IA funciona con una cuadrícula virtual, pero las distancias pueden no coincidir.
4. **Personajes.** Cada jugador necesita un personaje asignado (*Configuración de usuario → Personaje*).

### Midi-QOL dentro de la mazmorra

- No hay que ajustar nada. La macro *Mazmorras GM · Midi-QOL: comprobar* dice quién resuelve (debe poner «el módulo»).
- **Daño automático:** cuando el módulo confirma que aciertas, tu navegador tira el daño solo; también el de los conjuros de
  salvación. Se apaga con *Daño de los PJ automático al impactar*.
- **No funciona dentro de la mazmorra** lo que un objeto haga con macros de Midi (*On Use*) o con sus bonos opcionales. La ventaja y la
  desventaja de los efectos con claves de Midi sí se aplican, salvo que lleven una condición escrita.
- Si una versión futura de Midi-QOL no se puede apartar, sale un aviso al GM: Midi resuelve esas tiradas (nunca los dos) y las
  criaturas que dependen del motor propio no entran en combate.

### CAT, Cauldron, Gambit's Premades y MISC (1.1.21)

- Pueden seguir encendidos. **Dentro de la mazmorra no actúan; en la campaña, como siempre.** No se cambia ninguno de sus ajustes.
- Si la versión instalada no se puede apartar, sale un aviso al GM al arrancar. También avisa si están encendidos el aviso de acciones
  legendarias de CAT o `addActions` de Cauldron: el módulo no los usa.
- **Objetos de Cauldron en la ficha:** *Hex*, *Hunter's Mark* y *Sneak Attack* funcionan con la regla del módulo. Los demás que dependan de
  una macro no hacen nada dentro; al entrar el personaje, el GM recibe la lista. La ficha no se modifica.

Armas con daño extra contra un tipo de criatura (por ejemplo, la *espada matadragones*): si el daño extra está como una
parte más del daño, sin condición, se suma contra cualquier objetivo. Ponle una condición (daño condicional de Midi o una
macro) para que solo cuente contra ese tipo.

### LLM (opcional)

Las peticiones al LLM salen **del navegador de GM-Servidor**, no del servidor de Foundry. Configúralas en
*Backends LLM → Configurar* de ese navegador y pulsa **Probar** en cada una.

- **Ollama en otro equipo:**
  - `OLLAMA_HOST=0.0.0.0:11434` (que escuche en la red);
  - `OLLAMA_ORIGINS` con la dirección de Foundry (por ejemplo `https://foundry.midominio.com`) o `*` en una red de confianza;
  - `OLLAMA_KEEP_ALIVE=-1` (el modelo se queda cargado; la primera petición en frío puede tardar mucho).

  Reinicia Ollama después de cambiarlas. Si Foundry va por **https**, el backend también tiene que ir por https (por
  ejemplo detrás de un proxy); el navegador bloquea las peticiones http desde una página https.
- **Modelos que razonan** (Qwen3, Qwen3.5…): deja marcada la columna *Sin razonar* (envía `reasoning_effort: "none"`).
  Sin ella, Qwen3.5-9B tardó 24 s en una prueba que con ella tarda menos de 1 s.
- En el campo *Modelo* va solo el nombre del modelo (`qwen2.5:7b`), nunca la URL.
- Para comprobar un backend fuera de Foundry, con curl:
  - `curl -i https://<backend>/v1/models -H "Origin: https://<tu-foundry>"` tiene que dar 200 con la cabecera `Access-Control-Allow-Origin`;
  - sin la cabecera `Origin`, curl no comprueba el CORS (por eso puede funcionar con curl y fallar en Foundry).

## Cómo se juega

- El jugador abre la ventana con la macro **Mazmorra: abrir**. Ahí crea una sala (solo o con amigos) o se une a una, y pulsa **INICIAR**.
- Dentro de la mazmorra:
  - cada PJ tiene, por turno, una acción (con los ataques de Ataque adicional), una acción adicional, una reacción y su velocidad;
  - **Mazmorra: mis acciones** muestra lo que le queda (y, si su velocidad es menor que la de la ficha, por qué: carga,
    armadura pesada sin la Fuerza mínima, estados);
  - **Mazmorra: correr** duplica el movimiento (también las actividades llamadas Correr, Dash o Esprintar);
  - **Mazmorra: esquivar** y **Mazmorra: destrabarse (acción)** (hasta la 1.1.19, *retirarse*) gastan la acción: la primera da desventaja a quien te ataque hasta tu
    siguiente turno; con la segunda, tu movimiento no provoca ataques de oportunidad ese turno (te mueves con la velocidad que te quede).
    **Mazmorra: destrabarse (acción adicional)** es para quien tenga el rasgo, como *Cunning Action* (1.1.20);
  - **teletransporte** (Paso brumoso, Puerta dimensional, Paso feérico…): al lanzar el conjuro, el siguiente movimiento
    del token en línea recta, hasta su alcance, no gasta pies. También vale elegir la acción de movimiento de
    teletransporte del token.
- La velocidad es la que calcula dnd5e. Si el mundo usa la regla de **carga**, un PJ sobrecargado pierde 10 ft (muy
  sobrecargado, 20 ft; por encima de su capacidad de carga, se queda en 5 ft). El mensaje de movimiento bloqueado lo dice.
- **Los ataques no abren la ventana de tirada (1.1.16: tampoco arcos, golpes de rasgos como la Ráfaga, ni conjuros de ataque).** El
  módulo decide la ventaja y la desventaja, pone la munición (la última usada; si se acabó, otra pila del mismo tipo) y elige el
  modo:
  - **cuerpo a cuerpo** si el objetivo está al alcance;
  - **lanzada** si está más lejos y el arma es arrojadiza;
  - **mano torpe** en el ataque extra de arma ligera.
- **Usar un rasgo, objeto o conjuro tampoco pregunta (1.1.16)** si no hay nada que elegir. Siguen las ventanas para el nivel del espacio (1.1.17:
  solo si tienes más de un nivel disponible),
  el tipo de daño, cambiar de concentración, Atacante salvaje, cobertura y ataques de oportunidad.
- **Sin objetivo marcado o sin munición, el ataque no se hace y no gasta nada (1.1.16).**
- **Hechizado (1.1.16):** no puedes atacar ni dañar a quien te hechizó. El hechizo acaba al recibir daño si el conjuro lo dice.
- **Armas arrojadizas (1.1.9, regla de casa):** antes de lanzar un arma (daga, jabalina…) sale una ventana que lo avisa;
  si cancelas, no gastas nada (acércate y ataca cuerpo a cuerpo). El arma lanzada queda en el suelo: al empezar tu
  turno siguiente se te pregunta si la recoges, y recogerla **gasta tu acción**. Si no, la recuperas al terminar el
  combate (o al salir de la mazmorra). Sin unidades, no se puede lanzar.
- **Mirar una partida (1.1.9):** en la ventana de **Mazmorra: abrir**, la sección *Mirar una partida en juego* lista las
  partidas en curso; *Mirar* te lleva a su escena como espectador. Ves lo que ven sus PJ, pero no cuentas para el grupo,
  la dificultad, la XP, el botín ni tu entrada del día. *Dejar de mirar* te devuelve. Siempre está permitido.
  1.1.10: funciona desde las cuentas de jugador (en la 1.1.9 el botón no hacía nada). Ves los tokens con la visión de
  los PJ y la niebla explorada por el grupo (la del creador de la sala), sin acceso a sus fichas. Un **GM** que pulsa
  *Mirar* solo abre la escena (no cuenta como espectador); en la cuenta ejecutora sale antes un aviso, porque cambiar su
  escena puede frenar las partidas.
  1.1.11: los que juegan ven un pequeño indicador fijo arriba («👁 Mirando: X»), sin ventanas que interrumpan.
- **Dados y mensajes (1.1.9):** las tiradas, tarjetas y avisos de una mazmorra solo los ven sus jugadores, sus
  espectadores y los GM (ajuste *Tiradas y mensajes de una mazmorra solo para su partida*).
- **FLEE** (en la ficha) o **Mazmorra: huir** sacan al PJ de la mazmorra. Gasta la partida y no da recompensas.
- Al completar la mazmorra: XP, monedas (bolsa de la escena y loot de cada criatura derrotada, a partes iguales) y los
  objetos. En SOLO, el objeto es tuyo; en grupo, cada objeto se reparte con una votación **Necesidad / Codicia / Paso**
  (300 s; **Mazmorra: reparto del botín** la reabre). El personaje se restaura al salir.
- Cuando un hostil lanza un conjuro de salvación contra tu PJ, la tirada se te pide en tu navegador (30 s). Si un hostil
  sale de tu alcance, se te pregunta si haces un ataque de oportunidad (30 s).
- **Ataque de oportunidad:** al pulsar el botón de tu arma en la pregunta, el ataque se lanza solo y cuenta como tu
  reacción. Si el hostil sale a la vez del alcance de varios PJ, se pregunta a todos.
- **Cobertura (SRD 5.2.1):** si atacas a un objetivo con cobertura media (+2) o de tres cuartos (+5), se te pregunta
  *Atacar* o *Cancelar*; cancelar no gasta la acción. Con cobertura total solo puedes cancelar.
- **Rasgos "una vez por turno al impactar"** (Enjambre reunido…): tras un impacto en tu turno, se te pregunta qué opción
  usar (o *Nada*).
- **Elegir un efecto:** si un conjuro aplica varios efectos alternativos (Hex, una característica por efecto), se te
  pregunta cuál quieres (30 s; si no respondes, el primero) y se quitan los demás.
- **Marcas de ventaja:** Saeta guiada, Fuego feérico, Debilitar, Hostigar, Esquivar… ponen un efecto visible en el
  portador que el módulo gasta y hace caducar (no hace falta Times Up).
- El módulo comprueba las **inmunidades a estados** de la ficha (y rasgos como *Ascendencia feérica*) antes de aplicar un
  efecto, no duplica estados (derribado, agarrado…) y suelta el agarre cuando el agarrador cae.
- **Ráfaga de golpes (1.1.2):** el primer golpe gasta la acción adicional y el punto de concentración; el segundo (y el
  tercero a nivel 10) no cuenta en la economía ni consume. No combines *Artes marciales* con la Ráfaga: son dos acciones
  adicionales distintas.
- **Atacante salvaje (1.1.2):** en cada impacto con un arma, mientras no lo hayas usado en el turno, se te pregunta si lo
  usas. Si dices que sí, los dados del arma se tiran dos veces y se aplica el total mayor.
- **Desviar ataques (1.1.2):** cuando un hostil te impacta con daño contundente, perforante o cortante y tienes la
  reacción, sale una ventana **antes de tirar el daño** (20 s): *Desviar* tira 1d10 + Des + nivel de monje y lo resta.
  Si el daño queda en 0, te quedan puntos de concentración y hay criaturas a 5 ft, puedes redirigirlo (1 punto) a una de
  ellas: la lista sale marcada con tu objetivo solo si está a 5 ft. Funciona igual con Midi-QOL instalado o sin él.
- **Reacciones (1.1.11):** el módulo te ofrece la reacción cuando toca, con una ventana de 15 s (el ataque espera):
  *Escudo* cuando te aciertan (+5 CA, también contra ese ataque); *Palabras cortantes* y *Púas plateadas* cuando un
  enemigo que ves a 60 ft acierta a cualquiera del grupo (también a ti), si te queda un uso de *Inspiración bárdica* o
  un espacio de conjuro; *Esquiva asombrosa* y *Absorber elementos* con el daño ya tirado; *Reprensión infernal* después
  de recibirlo. Gasta tu reacción y el recurso. Durante un combate de la mazmorra no se pueden usar desde la ficha (para
  que no se usen fuera de su momento). Ajustes *Reacciones de los jugadores* y *segundos para contestar*.
- **Esquivar (1.1.11):** con *Esquivar* (o *Patient Defense*) las criaturas te atacan con desventaja si las ves.
- **Atacante salvaje (1.1.11):** también repite los dados extra que hace el propio arma mágica (Matadragones, Lengua de
  fuego…), nunca los de rasgos o conjuros (ajuste *Atacante salvaje: también los dados extra del arma*).
- **Librarte de un estado (1.1.2):** si empiezas tu turno *Agarrado* o *Apresado*, una ventana te ofrece liberarte con
  Atletismo o Acrobacias contra la CD de escape (gasta tu acción). Al terminar tu turno, si un estado permite repetir la
  salvación, se te pide la tirada.
- **No puedes terminar tu movimiento** en la casilla de otra criatura (sí atravesarla). Los cadáveres no ocupan.
- **Hex y Marca del cazador (1.1.8, reglas 2024):** ya **no** terminan con el combate. La concentración dura según el
  espacio: *Hex* 1 h (nivel 1), 4 h (nivel 2), 8 h (niveles 3–4) y 24 h (nivel 5+); *Marca del cazador* 1 h (niveles
  1–2), 8 h (3–4) y 24 h (5+). Los lanzamientos gratuitos (dote *Shadowmoor Hexer*, *Enemigo predilecto*) son de nivel 1.
  Dentro de la mazmorra el tiempo avanza 6 s por ronda de combate y 1 h por descanso corto: un *Hex* de nivel 1 se agota
  en un descanso corto; uno de nivel 3, no. Mover la marca solo se puede cuando su objetivo cae a 0 PG (con tu acción
  adicional); mover la marca no vuelve a preguntar la característica.
- **Modo alternativo:** retirado en la 1.1.15. El módulo resuelve siempre igual y ya no pregunta antes de entrar.
- **Esconderse (Sigilo, 1.1.3; reglas de la 1.1.5):** tira **Sigilo** desde la ficha. Con 15 o más y si ningún hostil
  te ve, quedas *Escondido* con tu tirada como CD (tu siguiente ataque tiene ventaja y la IA no te elige). Si te ven o
  sacas menos de 15, te llega un mensaje privado con el motivo. Para esconderte tienes que salir de su vista (detrás de
  un muro, en la oscuridad si no ve en ella, o con cobertura).
  - **Fuera de combate tienes un solo intento:** si te escondes, no puedes repetir la tirada para subir la CD; si fallas,
    no puedes volver a intentarlo. El intento se recupera al empezar un combate y vuelves a tenerlo al terminarlo.
  - **En combate** esconderte es tu acción (o tu acción adicional con *Cunning Action*) y puedes intentarlo cada turno.
    Un fallo te quita el *Escondido* que tuvieras.
  - **Cuando un hostil te ve escondido:** fuera de combate compara su Percepción pasiva con tu CD (igualarla basta para
    encontrarte); si no te encuentra, no empieza el combate. Cada vez que te mueves a su vista, tira Percepción. En
    combate siempre tira. Si alguno te encuentra, dejas de estar escondido, empieza el combate con todas las criaturas de
    ese encuentro y todas saben dónde estás. Un hostil que no ve a nadie puede gastar su turno en **buscarte**.
  - Ver a un hostil estando escondido no empieza el combate: empieza si te encuentran o si atacas.
- **Armadura adamantina (1.1.3):** con ella equipada, cualquier crítico contra ti es un impacto normal (también el
  crítico automático contra Paralizado o Inconsciente). El aviso de defensas al entrar lo dice.
- **Criaturas que se adhieren (Estirge, 1.1.3):** al impactarte se adhieren y, al empezar cada uno de sus turnos, te
  drenan (sin volver a atacar). Se sueltan si caes o si la sueltas tú (o un PJ a 5 ft) con la macro **Mazmorra: soltar
  criatura adherida** (gasta tu acción). Mientras está adherida, viaja contigo.
- **Atacar empieza el combate (1.1.4):** si atacas (o lanzas un conjuro) a un hostil que no está en combate, el uso se
  para y empieza el combate. Si no te había detectado, tira su iniciativa con desventaja. **Regla de casa (1.1.18):** tú la tiras con
  ventaja. Si el primer turno es tuyo, ese ataque sale solo, con ventaja, y gasta tu acción normal. Si no, no se hace ni gasta nada; si
  estabas en sigilo, lo conservas y nadie te busca hasta que acabe tu primer turno. Repite el ataque en tu turno. Atacar termina tu *Escondido* y el atacado recuerda desde dónde le atacaste.
- **Daños que acompañan a un impacto (1.1.4):** Ataque furtivo, Marca del cazador, Hex, Castigo divino, *Colossus
  Slayer* y las maniobras solo se pueden usar contra un objetivo al que **has impactado este turno** (tira primero el
  ataque). Los de "una vez por turno", una vez. Nunca contra tu propio token ni un aliado.
  **Ataque furtivo (1.1.5):** además, necesitas ventaja en esa tirada, o un aliado a 5 ft del objetivo y no tener
  desventaja, con un arma Sutil o a distancia. Su daño es del tipo de tu arma. Va siempre a la criatura que recibió el impacto, aunque
  hayas marcado otra (1.1.17).
- **Acción sin tirada (1.1.5):** si usas un ataque y al final no se tira (sin objetivo marcado, ventana cerrada…), a
  los 10 s se te devuelve la acción. Si la tirada llega más tarde, se vuelve a anotar. Cuando la economía no te deja
  hacer algo, siempre sale un aviso.
- **Derribado (1.1.5):** al empezar tu turno derribado, una ventana te pregunta si te levantas (gasta la mitad de tu
  velocidad). También puedes hacerlo más tarde con la macro **Mazmorra: levantarse**, o moviéndote como hasta ahora.
- **Curaciones (1.1.4):** beber una poción te cura a ti (para dársela a otro, acércate a 5 ft y márcalo). Curar a un
  hostil pide confirmación.
- **Hex y Marca del cazador (1.1.4, 1.1.8):** mover la marca solo funciona si sigues concentrado en el conjuro y su
  objetivo ha caído a 0 PG; si la concentración terminó (por duración o al perderla), lánzalo de nuevo. *Eldritch Blast* gasta la acción con el primer rayo y te da los demás rayos de
  tu nivel en el mismo turno (también si usas una copia del conjuro). *Thirsting Blade* da dos ataques solo con el arma
  del pacto.
- **Trucos de hoja (1.1.4):** *Booming Blade* y *Green-Flame Blade* hacen el ataque con tu arma como parte del
  lanzamiento (sin gastar otra acción). Si impacta, se suma el daño del truco; *Booming Blade* deja al objetivo marcado
  hasta tu siguiente turno (si se mueve, recibe el trueno); *Green-Flame Blade* pregunta a qué otra criatura salta el
  fuego.
- **War Caster (1.1.4):** en la ventana del ataque de oportunidad salen también tus conjuros de una acción y un solo
  objetivo.
- **Maniobras (1.1.4):** *Feinting Attack* da ventaja en tu siguiente ataque contra ese objetivo este turno y suma el
  dado si impacta (el dado suelto no se aplica). *Goading Attack* hace tirar Sabiduría al objetivo: si falla, tiene
  desventaja contra cualquiera que no seas tú. *Demoralizing Shout* resta tu dado al siguiente impacto cuerpo a cuerpo
  de cada enemigo a 30 ft contra otro que no seas tú.
- **Concentración (1.1.4):** cuando un enemigo te daña mientras te concentras, la ventana te pide la salvación de
  Constitución (CD 10 o la mitad del daño). Si no tiras a tiempo, se tira sola.
- **Armas con cargador (1.1.4):** disparar gasta del tambor (usos del arma), no las balas del inventario. Macro
  **Mazmorra: recargar** (una acción en tu turno; fuera de combate no gasta nada).
- **Zonas de conjuro (1.1.4):** *Web* y familia: quien empieza su turno dentro o entra hace la salvación; si falla queda
  Apresado mientras siga dentro. La zona termina con la concentración.
- **Descansos (1.1.7):** dentro de la mazmorra, como mucho **2 descansos cortos** (macro **Mazmorra: descanso corto**) y
  **ningún descanso largo**; nunca en combate. Fuera de la mazmorra, sin límite. Un descanso no permitido se cancela con
  aviso. Si el módulo falla (por ejemplo, te paraliza sin motivo), usa **Mazmorra: reportar un fallo** antes de
  corregirlo a mano. Los cambios a mano en tu ficha dentro de la mazmorra quedan en el registro y el chat lo anuncia.
- **Capa de desplazamiento (1.1.8, texto 2024):** equipada y sintonizada, los ataques de las criaturas contra ti tienen
  desventaja. Si recibes daño (de cualquier fuente), deja de funcionar hasta el principio de tu siguiente turno; con
  velocidad 0 (agarrado, apresado, paralizado…) no funciona. La desventaja no se suma a otra (oscuridad, invisible).
- **Hostiles que huyen (1.1.8):** una criatura que huye solo sale del combate si al terminar su turno **ningún PJ la
  ve**. Si alguno la ve, sigue en combate: se la puede atacar y matar (con su XP y su botín). Un ataque de oportunidad
  que la alcanza se resuelve con su daño antes de que se vaya. Si vuelves a verla, vuelve a ser un hostil normal.
- **Usos y espacios recuperados a mano (1.1.7):** se deshacen solos, con aviso en el chat (fuera de un descanso
  permitido o de lo que devuelve dnd5e cada turno).
- **Daño directo (1.1.7):** ya no existe. Si un jugador lo pide desde la consola, se bloquea y queda en el registro como
  posible trampa. Si un combate se queda atascado, usa **Mazmorra: combate atascado**. 1.1.10: el ejecutor pasa solo
  el turno de una criatura que lleva más de 20 s parada, y una huida denegada «no es tu turno» lo comprueba al momento.
- **Objetos y cantidades a mano (1.1.10):** dentro de la mazmorra no se añaden objetos ni se suben cantidades desde la
  ficha (por ejemplo, poner munición o jabalinas): se deshace con aviso. Lo que hace una actividad o el módulo, no.
- **Reglas 2024 (1.1.10):** *Uncanny Metabolism* se ofrece al tirar la iniciativa (no se puede usar en otro momento);
  *Open Hand Technique* solo tras golpear con *Flurry of Blows* en tu turno; una poción cuenta como acción adicional
  aunque la ficha diga otra cosa.
- **Iniciativa (1.1.7):** se tira sola para todos (PJ y criaturas). Tienes ventaja si estás **escondido** (Sigilo) al
  empezar el combate, si lo empiezas atacando (1.1.18) o si te la da un rasgo, como *Assassinate* (1.1.17). Un PJ nunca tiene desventaja.
- **Novedades 1.1.21:** si atacas con varios enemigos marcados, eliges a uno; *Zephyr Strike* funciona entero (no provocas; la ventaja, el
  1d8 y los +30 ft se ofrecen antes de atacar); los efectos de *Steps of the Fey* se eligen al lanzar *Misty Step*, antes de mover el token;
  la ventana de reacción dice si el ataque es crítico y qué opción lo quita.
- **Novedades 1.1.20:** cerrar una ventana de decisión con la X cuenta como «no»; si el alcance largo va a anular tu ventaja, avisa antes
  de disparar; un conjuro con usos propios gasta el uso o un espacio; la recarga de las criaturas se tira a la vista.
- **Novedades 1.1.19:** pociones de reacción como reacción; *Hunter's Mark* y *Hex* suman su daño solas en cada impacto; tipo de daño
  recordado con 5 s para cambiarlo; *Shield Master* (*Interpose Shield* y golpe de escudo); *Heavy Armor Master* solo contra ataques con
  armadura pesada; Anillo del carnero empuja 5 ft; sin cargas no se usa nada; *Shocking Grasp* quita los ataques de oportunidad.
- **Pausas de las criaturas (1.1.18):** 5 s antes del turno de cada una y 2 s entre sus ataques. Se cambian en los ajustes del módulo
  (*Pausa antes del turno de una criatura* y *Pausa entre los ataques de una criatura*); con 0 se quitan.
- **Concentración (1.1.18):** *War Caster* y los rasgos que dan ventaja cuentan en la salvación.
- **Enemigos sorprendidos (1.1.17):** si empiezas el combate atacando, los enemigos de ese encuentro que no te ven tiran la
  iniciativa con desventaja.
- **Asesino (1.1.17):** en la primera ronda, ventaja contra quien aún no ha tenido turno, y el *Ataque furtivo* suma tu nivel de
  pícaro.
- **Puntería firme (1.1.17):** solo en tu turno y sin haberte movido. Da ventaja en el siguiente ataque y te deja sin velocidad hasta
  el final de ese turno.
- **Preservar vida (1.1.17):** abre una ventana para repartir 5 PG por nivel de clérigo entre los PJ a 30 ft, con los botones
  −, + y Máx. Cura como mucho hasta la mitad del máximo de cada uno.
- **Ataques a distancia (1.1.17):** con desventaja si tienes pegado a un enemigo que te ve, o si disparas a alcance largo. Las
  dotes que lo evitan cuentan.
- **Empujes (1.1.17):** los conjuros que empujan al fallar la salvación (*Ola atronadora*) mueven al objetivo hasta que choque con un
  muro u otra criatura.
- **Ficha limpia al entrar (1.1.7):** al llegar a INICIO se quitan los estados y los efectos temporales que traigas de
  fuera (veneno, cansancio, conjuros…). Lo quitado no vuelve al salir.
- **Concentración:** la salvación la pide siempre el módulo, una por golpe (1.1.15).
- **Zonas (1.1.7):** *Espíritus guardianes* (salvación de Sabiduría al entrar o al terminar el turno dentro, mitad de
  velocidad) y *Spike Growth* (2d4 por cada 5 ft que se mueve dentro).
- **Plan B (1.1.7):** con la pestaña del ejecutor oculta, el módulo te ofrece tus reacciones al recibir daño
  (*Hellish Rebuke*).
- **Acción astuta (1.1.6):** *Correr*, *Retirarse* (ya evita los ataques de oportunidad) y *Esconderse* gastan la
  acción adicional. Esconderse se cobra una vez (la actividad o la tirada de Sigilo, no las dos).
- **Criaturas muertas (1.1.6):** su token desaparece del mapa (ya no estorba al moverse) y en la iniciativa quedan
  derrotadas y ocultas.
- **Versión (1.1.6):** si tu navegador tiene otra versión del módulo que el servidor, no podrás crear ni unirte a una
  partida hasta recargar la página (Ctrl+F5).
- Tu turno tiene un límite (por defecto 180 s, con una cuenta atrás en pantalla cuando quedan 60 s). Si se agota, pasa al siguiente.
  Si te desconectas en tu turno, pasa a los 30 s, salvo que vuelvas antes (1.1.17).
- Algunos encuentros tienen un **jefe**, que se anuncia al empezar. Derrotarlo no completa la mazmorra.

### Jefes y loot de las plantillas (GM)

- **Jefe:** una región llamada `Jefe-<ID>-<tipo>` (por ejemplo `Jefe-A-dragon`) hace de encuentro de dificultad 3 con un
  jefe que sale siempre en esa región. Macro *Mazmorras GM · Jefe de la región* para elegir el actor.
- **Loot de la escena y de cada región:** macro *Mazmorras GM · Loot de la plantilla* (monedas, tiradas en tablas y
  objetos fijos).
- **Dificultad:** el selector de la sala tiene seis opciones: *Aprendiz* (−2, con tope de CR por criatura), *Baja* (−1),
  *Moderada* (como el mapa), *Difícil* (+1), *Muy difícil* (+2) y *Extremo* (+3). El código de cada región (0–3) se
  desplaza y se recorta a los escalones E0–E7. Para revisar una plantilla:
  `game.modules.get("mazmorras-diarias").api.coverage("Nombre de la escena")` (matriz de niveles 1–20 × selector ×
  1 o 4 PJ, en el registro como `coverage-matrix`).
- **Botín garantizado:** una mazmorra completada siempre da un objeto de la tabla de final de mazmorra (hasta 10
  tiradas; después, uno de la categoría más común).
- **Loot por criatura:** según su tipo de tesoro y su CR. Se ajusta con `game.modules.get("mazmorras-diarias").api`
  `.creatureLoot({...})`.
- Si Looter u otro módulo de recompensas está activo, *Validar plantillas* lo avisa: daría el botín dos veces.

### Chrome y la pestaña del ejecutor

Lo que decide el modo alternativo (plan B) es que la **pestaña de GM-Auto esté oculta**, no la escena que mire (logs H e
I). Déjala en su propia ventana sin minimizar, o arranca Chrome con `--disable-backgrounding-occluded-windows
--disable-background-timer-throttling --disable-renderer-backgrounding`, o usa un equipo dedicado.

**GM-Auto en Docker con Chromium (1.1.9):** los parámetros `--disable-background-timer-throttling
--disable-renderer-backgrounding --disable-backgrounding-occluded-windows` son los adecuados. Para comprobarlo:

- `chrome://version` → *Línea de comandos*: aparecen los tres parámetros (y ninguno de SwiftShader, `--use-gl=swiftshader`
  o `--disable-gpu`);
- `chrome://gpu` → *WebGL* y *Rasterization*: «Hardware accelerated»; el *GL_RENDERER* es la GPU, no «SwiftShader»;
- consola de la pestaña de Foundry: `document.visibilityState` → `"visible"`; `poc.gmAuthority()` → la cuenta ejecutora;
- en el contenedor, `df -h /dev/shm` con al menos 1 GB (`shm_size` en el compose), salvo que la línea de comandos lleve
  `--disable-dev-shm-usage` (la imagen de linuxserver lo pone): entonces Chromium usa `/tmp` y el tamaño no importa.

Si el ejecutor se bloquea, el registro anota `executor-stall` (≥ 5 s) y `diag-health` el mayor retraso del bucle.

**Combates fuera de las mazmorras (1.1.9):** un combate **sin escena** se ve en todas las escenas, también dentro de las
mazmorras, y los jugadores pierden el botón de su turno. El ejecutor lo avisa a los GM (`foreign-combat`): vincúlalo a su
escena o termínalo. El módulo no mete a un PJ que está en una mazmorra en otro combate; un GM humano sí puede añadirlo a
sus encuentros (solo se le avisa).

Chrome ralentiza las pestañas en segundo plano. El módulo ya no depende de sus temporizadores, pero va mejor si la
ventana de GM-Auto está en su propia ventana (no en una pestaña oculta) o si en `chrome://flags` se desactiva
*Throttle Javascript timers in background* y, en *Rendimiento*, se excluye el servidor de Foundry del ahorro de memoria.

## Ajustes principales

*Configurar ajustes → Mazmorras diarias*:

- **Nuevo en la 1.1.20:** segundos que quedan de turno cuando sale la cuenta atrás (60), sonido de las ventanas de decisión (cada jugador
  el suyo) y días que se guardan los mensajes de chat de las mazmorras (7; 0 no borra nada). La limpieza espera a que no haya partidas.

- **Nuevo en la 1.1.9:** *Tareas de GM de Midi-QOL, DAE y dnd5e en la cuenta ejecutora* (activado) y *Tiradas y
  mensajes de una mazmorra solo para su partida* (activado).

- **Nuevo en la 1.1.8:** *Hex y Marca del cazador terminan con el combate* se retira (reglas 2024). En *Backends LLM*,
  cada servidor atiende una petición a la vez (cola); uno que falla dos calentamientos seguidos queda en pausa hasta que
  responda. *Validar plantillas* avisa si INICIO está a la vista de una región de encuentro.

- **Nuevo en la 1.1.7: Registro de eventos → Configurar.** Un desplegable de nivel (*fatal, error, warn, info, debug*)
  marca las categorías que se guardan con ese nivel (1.1.8: *warn* = partida, IA, PJ, efectos, integridad y errores;
  *info* añade combate; *debug* añade diagnóstico); *personalizado* parte del nivel mínimo y deja elegirlas. La
  integridad y los errores se guardan siempre. El registro va a archivos JSON (1.1.8: `.json`, un evento por línea; la
  1.1.7 usaba `.jsonl`, que Foundry no deja subir) en la carpeta del mundo (`mazmorras-diarias-logs/<día>/`): sin el límite
  de 4000 eventos y sin reenviarse a todos los navegadores. *Exportar registro* junta los archivos de los últimos días
  (14 por defecto); *Borrar registro* marca desde dónde exportar (Foundry no deja a un módulo borrar archivos: las
  carpetas viejas se borran a mano). Si no se pueden escribir archivos, vuelve al modo antiguo (ajuste del mundo).
  1.1.10: antes reintenta tres veces (5, 15 y 60 s, `log-retry`) y, desde el modo antiguo, prueba a volver a los
  archivos cada 10 min (`log-restored`).
  1.1.11: *Exportar registro* lee siempre los archivos del disco **y** el ajuste del mundo (antes, uno u otro según el
  modo del momento) y dice en la cabecera (`log.sources`, `log.gaps`) de dónde sale cada cosa y los huecos. Funciona
  desde cualquier GM aunque GM-Auto esté cerrado. Al cerrar GM-Auto se sube el último lote (`executor-stop`).
- **Nuevo en la 1.1.14: solo criaturas completas.** Una criatura entra en combate solo si el módulo sabe jugar todo lo que tiene
  (rasgos, reacciones, recargas, acciones legendarias, textos). No se puede desactivar. Desde la 1.1.15 da igual tener Midi-QOL
  activo. La macro *Mazmorras GM · Auditar criaturas* dice cuáles entran y qué le falta a cada una.
- **Nuevo en la 1.1.13: recargas y áreas de las criaturas.** El módulo tira la recarga («5–6») de los alientos al empezar su turno
  (`ai-recharge`), salvo que actives la de dnd5e (*Ajustes del sistema → Combate → Recarga automática*). Si una criatura tiene un
  área lista y no la usa, el registro dice por qué (`ai-area-skip`).
- **Nuevo en la 1.1.10: revisión de la ficha al entrar.** El ejecutor avisa por susurro a los GM (y `dg-sheet-warnings`)
  de datos mal importados: efectos con duración que se transfieren a la ficha (siempre activos), rasgos con usos que su
  activación no gasta, consumos sin destino, daño sin tipo, sintonía «NaN», recuperaciones mal importadas. No bloquea.

- **Nuevo en la 1.1.6:** *Ocultar el token de los PNJ muertos* (activado). El módulo solo actúa en las escenas que son
  instancias de una partida; el contenido de prueba de las PoC se ha retirado (`api.scopeReport()` muestra qué se ha
  descartado fuera de la mazmorra).

- **Nuevos en la 1.1.2:** *Desviar ataques del monje* (activado), *distancia para redirigir* (5 ft, regla de casa),
  *ventana para librarse de Agarrado o Apresado* (activado), *Hex y Marca del cazador terminan con el combate*
  (retirado en la 1.1.8) y *registrar el intercambio con el LLM* (activado; sin claves ni cabeceras, 32 KB por entrada).

- **Partidas diarias:**
  - *partidas por día* (0 = sin límite);
  - *el límite cuenta por* jugador o por personaje;
  - *zona horaria del cambio de día* (por defecto, `Europe/Madrid`).
- **Encuentros:**
  - *distancia máxima para empezar un encuentro* (por defecto 120 ft; 0 = sin límite);
  - *empate de iniciativa entre un PJ y un hostil: primero el PJ*;
  - *cerrar las ventanas de repartir XP al terminar un combate* (la XP la entrega el módulo al completar la mazmorra;
    aceptar esas ventanas la daría dos veces).
- **Derrota del grupo:**
  - *al caer todos a 0 PG*;
  - o *tras las salvaciones contra la muerte* (se pierde cuando todos están muertos o estabilizados a 0 PG).
- **Combate de los PJ:**
  - *economía de acciones* (avisar, bloquear o sin control);
  - *movimiento de los PJ en su turno* (avisar, bloquear o sin control);
  - *modo de ataque automático*;
  - *maestrías de arma automáticas*;
  - *salvaciones de los PJ en el navegador del jugador* y su plazo (30 s);
  - *mantener la concentración al volver a usar un conjuro*;
  - *ataques de oportunidad* hostil → PJ y PJ → hostil, con el plazo para decidir (30 s);
  - *turno de un PJ* (180 s), *turno de un jugador desconectado* (30 s) y *aviso al jugador* (120 s);
  - *regla opcional de flanqueo* (desactivada).
- **Encuentros (opcionales, 1.1.1):**
  - *factor de presupuesto por tamaño del grupo* (1,1,1,1,1 = sin cambios);
  - *máximo de criaturas por encuentro* (0 = sin tope).
- **IA:**
  - *los hostiles abren puertas* (solo los inteligentes, todos o ninguno);
  - servidores del LLM (*Backends LLM → Configurar*), con plazo propio y *sin razonar* por servidor;
  - tiempo máximo del turno;
  - *los hostiles huyen con pocos PG* (25 %), *se curan y curan a sus aliados* (50 % / 35 %), *usan áreas contra
    grupos*, *concentración automática*, *reacciones* y *acciones legendarias*;
  - *dificultad máxima de las regiones en SOLO* (por defecto, sin tope);
  - *acciones de utilidad de los hostiles* (Invisibilidad y Retirada como acción adicional; activado);
  - *prefijo de las regiones de jefe* (`Jefe-`).
- **Factor de XP (1.1.15):** en *Mazmorra diaria: recompensas y loot → Configurar*, una tabla con las 8 dificultades de región y 7 tramos de
  nivel medio del grupo (1–3, 4–6, 7–9, 10–12, 13–15, 16–18 y 19–20). La XP de cada región se multiplica por su factor: 1 = como
  siempre, 0,5 = la mitad, 2 = el doble, 0 = nada. Cuenta la dificultad jugada (la del mapa más la de la sala).
- **Recompensas y loot:** *Mazmorra diaria: recompensas y loot → Configurar*; *plazo del reparto de objetos* (300 s). Las tablas de loot se crean con la macro *Mazmorras GM · Tablas de loot*.
