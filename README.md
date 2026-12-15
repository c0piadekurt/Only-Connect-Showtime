# Conexiones · kit de concurso casero

Aplicación web para montar vuestra propia versión de un concurso de conexiones (rondas de pistas, secuencias, muro y vocales perdidas). **No hay nada que descargar para jugar**: el presentador, la pantalla y los jugadores solo abren una página en el navegador. Solo hace falta alojar el servidor una vez.

- Sin dependencias: solo necesita **Node.js 18 o superior**. No hay `npm install`.
- Tiempo real con SSE (funciona detrás de proxys, túneles y HTTPS).

## Arrancar

**Windows:** instala [Node.js LTS](https://nodejs.org) y haz doble clic en `iniciar.bat`. (No hagas doble clic en `server.js`: Windows lo abre con su intérprete antiguo y da el error 800A03EA.)

**Mac/Linux o terminal:**

```bash
node server.js          # http://localhost:3000
```

Variables opcionales:

| Variable   | Para qué                                                                 |
|------------|--------------------------------------------------------------------------|
| `PORT`     | Puerto (por defecto 3000; las plataformas en la nube lo rellenan solas)  |
| `HOST_PIN` | PIN que hay que escribir para **crear** salas. Recomendado si lo publicas |
| `DATA_DIR` | Dónde guardar partidas y recursos (por defecto `./data`)                 |

## Las tres «instancias»

| Página | Quién la usa | Qué hace |
|---|---|---|
| `/host.html` | **Presentador (control)** | Maneja todo el ritmo: escenas, pistas, reloj, pulsadores, puntos, muro, contenido, recursos. |
| `/screen.html?room=ABCD` | **Pantalla pública** (proyector/TV) | Solo muestra. Es la que reproduce música y efectos. |
| `/play.html?room=ABCD` | **Jugadores** (móvil, tablet, portátil) | Pulsador + vista de lo que pasa; el equipo que juega el muro lo controla desde aquí. |

Flujo: en `/` pulsa **Crear partida** → te lleva al control con un código de 4 letras. Desde «🔗 Enlaces / QR» tienes los enlaces y un QR para los jugadores.

## Capitanes y pulsador

Al unirse, cada jugador puede marcar **«⭐ Soy el capitán del equipo»** (solo si juega en un equipo). Solo hay un capitán por equipo: si ya hay uno conectado, el servidor rechaza al segundo (si el capitán anterior está desconectado, el nuevo lo sustituye). El presentador puede marcar o quitar capitanes desde **Jugadores conectados → «☆ Capitán»**, y ve un aviso si un equipo no tiene capitán.

| Ronda | Quién puede usar el pulsador |
|---|---|
| 1 y 2 | Solo el capitán **del equipo con el turno** (para la música y responde) |
| 3 (muro) | Solo el capitán (intenta revelar las conexiones cuando el presentador abre los pulsadores). Las fichas del muro también las toca **solo el capitán** del equipo que juega |
| 4 (vocales) | Cualquier jugador de un equipo |
| 5 (desempate) | Solo el capitán |

La regla la valida el servidor (no solo la pantalla). En ordenador, el pulsador también se acciona con la **barra espaciadora**.

## Cómo funciona cada ronda

- **R1 y R2 (6 jeroglíficos: dos juncos, león, lino retorcido, víbora cornuda, agua, ojo de Horus)**: eliges un jeroglífico y la pantalla muestra las casillas vacías. Al pulsar **Empezar** (o `T`) arranca el reloj de 40 s, sale la 1.ª pista y **se abren los pulsadores** solo para el equipo que tiene el turno (cámbialo con «Turno»; para un robo, abre los pulsadores solo al otro equipo). Cuando alguien pulsa, **el reloj y la música se paran** (al darle a Empezar/`T` continúan donde se quedaron). Las demás pistas las sacas tú. **Al pulsar cualquier botón de puntos (acierto o robo) se revela la solución sola.** Cada pista puede ser **texto, imagen o sonido**; los sonidos suenan en la pantalla al salir y puedes repetirlos o pararlos desde el control.
- **R1 y R2 · turnos**: al entrar en una de estas rondas, el control muestra primero la pantalla **«¿Quién empieza?»** (elegir equipo, sortear con 🎲 o mantener el turno actual). Después, **el turno cambia solo al otro equipo al terminar cada pregunta** (cuando se revela la respuesta o se puntúa), una sola vez por pregunta. Sigues pudiendo cambiarlo a mano con los botones «Turno».
- **R3**: cada **grupo encontrado** por los jugadores suma sus puntos solo al equipo que juega el muro; al encontrar el 3.º, el 4.º se completa solo y también suma (2 puntos en total). Los grupos que muestres tú no puntúan. El **bonus por completar el muro** lo das tú con el botón «+2 bonus por completar el muro» (solo se activa si los jugadores encontraron los cuatro grupos). Las conexiones explicadas las sigues puntuando tú con «+ conexión».
- **R3 · cuarta ficha**: al marcar la 4.ª ficha de un grupo, se espera **0,5 s** antes de revelar si es correcta o no (durante ese medio segundo no se admiten más toques). Se cambia con `WALL_REVEAL_MS` en `server.js`.
- **R3**: el selector muestra siempre las dos opciones, **león (izquierda, muro 1) y agua (derecha, muro 2)**. Cuando el muro acaba (tiempo o 3 fallos) tienes «Mostrar los grupos que faltan» **sin decir las conexiones**; las conexiones se muestran después, una a una. Al marcar una ficha suena un efecto (`sfx_wall_tap`).
- **R4**: tres pasos: la **categoría** sola → la **pista** (solo la actual, con la categoría arriba) → la **solución**; la siguiente pista la sacas tú (no hay avance automático). **Si sumas puntos a un equipo mientras hay una pista en pantalla, la solución se revela sola**; al restar no pasa nada. Al mostrar la **1.ª pista de la primera categoría** arranca el reloj (1:30) y se abren los pulsadores; el reloj **no se detiene al cambiar de categoría** ni al pulsar, y al acabarse el tiempo los pulsadores se **cierran solos**. Cada vez que pasas a otra pista, los pulsadores se reinician. El reloj y el marcador **solo los ves tú**; el público y los jugadores no los ven en esta ronda.
- **R5 · Desempate** (si tras la ronda 4 hay empate): botón **R5 Desempate** del control. Eliges una de las pistas de vocales perdidas **sin categoría** (se cargan en «Contenido» → «R5 Desempate», hasta 5), «Mostrar pista y abrir pulsadores» y **solo los capitanes** pueden pulsar. Cuando pulsa uno, marcas **Acierto** (gana su equipo) o **Fallo** (gana el rival automáticamente); se muestra la solución y el ganador, también en el marcador final. No hay reloj. «Deshacer veredicto» vuelve a abrir los pulsadores.
- La música de cada ronda es la **música del reloj**: arranca al iniciar el reloj y **suena hasta el final del archivo, aunque se acabe el tiempo** (el aviso de fin de tiempo va dentro de la música; no hay otro sonido de fin). No se repite en bucle. Se **pausa** si pausas el reloj (y continúa al reanudarlo) y se corta con **«⏹ Parar música del reloj»**, al reiniciar el reloj o al cambiar de escena. La música de sala, intro y marcador sí va en bucle. Al perder el muro (3 vidas) la música se **corta** y suena `sfx_wall_lost`; al resolverlo con éxito (los cuatro grupos) también se corta y suena `sfx_wall_complete`.

## Cómo marcas tú el ritmo

Nada avanza solo, salvo el fin del reloj. Tú decides:

- Qué escena ve el público (sala, intro de ronda, jeroglíficos, pregunta, muro, vocales, marcador, blanco).
- Cada pista, una a una (`→` / `←`), y cuándo revelar respuesta y conexión (`Enter`).
- Cuándo se abren y cierran los pulsadores (`B`), solo para un equipo si es un robo, o pulsar por ellos.
- El reloj: iniciar/pausar (`T`), ±10 s, duración propia.
- **Muro**: eliges muro y equipo; empieza *oculto*; lo muestras; arrancas el reloj; puedes revelar **cada grupo y cada conexión por separado**, dar los puntos de cada conexión, y quitar o dar el control de las fichas al equipo.
- Puntos: botones de acierto/robo según pistas vistas, ±1/±5 manuales, deshacer.

## Muro controlado por los jugadores

En el panel del muro, «Quién toca las fichas: el capitán / solo yo». Con «el capitán», **solo el capitán** del equipo que juega el muro toca las fichas desde su dispositivo (los demás ven un aviso; el servidor lo valida) (la selección se ve en la pantalla pública al instante). Tú sigues pudiendo tocar fichas desde la vista previa, y revelar grupos y conexiones individualmente. El servidor valida todo: los jugadores no reciben nunca las soluciones ni las pistas ocultas.

Reglas del muro implementadas: 4 grupos de 4; fallos sin límite hasta encontrar 2 grupos, luego 3 vidas; con 3 grupos hallados el 4.º se completa solo; el reloj se para al terminar.

## Que se unan dispositivos de fuera de tu wifi

El servidor tiene que ser alcanzable desde internet. Tres opciones, de más fácil a más estable:

1. **Túnel temporal (para una noche de juego)**: arranca `node server.js` en tu ordenador y, en otra terminal, `cloudflared tunnel --url http://localhost:3000` (o `ngrok http 3000`). Te da una dirección `https://…` pública. **Abre el panel de control usando esa dirección** (no `localhost`) para que los enlaces y el QR salgan bien.
2. **Plataforma en la nube (siempre disponible)**: Render, Railway, Fly.io, etc. Sube esta carpeta, comando de inicio `node server.js`. Pon `HOST_PIN` para que nadie más cree salas. Si quieres que las partidas y los recursos sobrevivan a reinicios, monta un disco persistente y apunta `DATA_DIR` a él.
3. **VPS propio**: `node server.js` detrás de Caddy o nginx con HTTPS. En nginx desactiva el buffering para `/api/stream` (el servidor ya envía `X-Accel-Buffering: no`).

Los jugadores entran con el código de 4 letras o escaneando el QR. Pueden reconectar solos si se les corta la señal; el control, la pantalla y los mandos se resincronizan.

## Añadir música y texturas más tarde

En el control: **🎵 Música y texturas**. Cada ranura se sube con un botón y se aplica al instante; mientras no haya archivo, ese efecto no suena (y la textura usa el diseño por defecto).

También puedes copiar archivos a `data/assets/` con el nombre exacto de la ranura (`music_wall.mp3`, `tex_background.jpg`…).

| Ranura | Se usa en |
|---|---|
| `music_lobby`, `music_intro`, `music_scores` | Música en bucle de cada escena |
| `music_round1`, `music_round2`, `music_wall`, `music_round4` | Música del reloj de cada ronda: suena solo mientras corre el tiempo |
| `sfx_buzz`, `sfx_correct`, `sfx_wrong`, `sfx_reveal`, `sfx_glyph`, `sfx_wall_tap`, `sfx_wall_found`, `sfx_wall_complete`, `sfx_wall_lost`, `sfx_wall_strike` | Efectos (también los puedes lanzar a mano desde el control) |
| `tex_background` | Fondo general |
| `tex_card` | Casillas de pista y filas de vocales |
| `tex_wall_tile` | Fichas del muro |
| `tex_logo` | Sala de espera y pantalla en blanco |
| `glyph_1` … `glyph_6` | Los seis jeroglíficos, en este orden: dos juncos, león, lino retorcido, víbora cornuda, agua, ojo de Horus (si no hay imagen se usan los caracteres Unicode 𓇌 𓃭 𓎛 𓆑 𓈗 𓂀, o un emoji si el dispositivo no los trae). León y agua también son los dos muros. |

`sfx_wall_complete` suena cuando los jugadores encuentran **los cuatro grupos** del muro (sustituye al sonido de «grupo encontrado» en el último). También se puede lanzar a mano («Muro completo») desde el control. Si no subes archivo, no suena nada.

**Si no suena la música:** la reproducen la **pantalla pública** y los **mandos de los jugadores** (no el control del presentador); cada dispositivo debe activar el sonido una vez. Las músicas de ronda arrancan con el reloj. Para diagnosticar, abre la pantalla con `&debug=1`. Si el navegador bloquea el audio o no entiende un archivo, la pantalla muestra un aviso en la esquina inferior derecha (pulsándolo se reactiva el sonido).

Formatos: audio mp3/ogg/wav/m4a; imagen png/jpg/webp/gif/svg; máx. 30 MB. Respeta los derechos de autor de lo que subas. En la pantalla pública hay que pulsar «Activar sonido» una vez (lo exigen los navegadores).

## Contenido (preguntas)

Botón **✎ Contenido** del control, también durante la partida:

- **R1 Conexiones**: 6 huecos (uno por jeroglífico), hasta 4 pistas cada uno; cada pista es texto, imagen o sonido.
- **R2 Secuencias**: 6 huecos; 3 pistas (texto/imagen/sonido) + el 4.º elemento (texto o imagen).
- **R3 Muros**: 2 muros (león y agua) de 4 grupos × 4 fichas (se mezclan al empezar).
- **R4 Vocales**: categorías con respuestas normales; el sistema quita las vocales y reagrupa las letras.
- **Reglas**: puntos por pista, robo, tiempos y puntos del muro y de vocales.
- Importar/exportar JSON para guardar copias. Ojo: las imágenes y sonidos de las pistas se guardan en el servidor (`data/media/`); el JSON solo guarda su referencia, así que no viajan a otro servidor con él. Se incluye un concurso de ejemplo (`public/sample-pack.json`).

> Las puntuaciones y tiempos por defecto (5-3-2-1, 5-3-2, robo 1, 40 s en rondas 1-2, muro 2:30 con 1 punto por grupo, 1 por conexión y bonus de 2, vocales 1:30 con ±1) están puestos de memoria; compruébalos con las reglas que queráis seguir y cámbialos en **Reglas**.

## Estructura

```
server.js            servidor (salas, estado, acciones, recursos, persistencia)
build.js             genera las páginas autónomas de public/ a partir de src/
src/pages/*.html     plantillas de cada página (index, host, screen, play)
src/js/*.js          código del navegador (render, audio, host, editor…) + common.js (compartido con el servidor)
src/css/app.css      estilos
public/*.html        PÁGINAS FINALES: cada una es un único .html con su CSS y JavaScript incrustados (generadas con `node build.js`)
public/sample-pack.json   concurso de ejemplo
data/                partidas (rooms.json), recursos (assets/) y pistas multimedia (media/) — se crea solo
```

**Si modificas algo de `src/`, ejecuta `node build.js`** (o `npm run build`) para regenerar `public/*.html`. El servidor sirve solo lo que hay en `public/`.

## Notas

- Las salas se guardan en `data/rooms.json` y se borran tras 72 h sin uso.
- La clave del control va en el enlace `host.html?...&key=…` (y se guarda en tu navegador); no la compartas. Los jugadores y la pantalla no pueden ejecutar acciones de control.
- Pensado para partidas entre amigos; no hay cuentas ni límites de abuso.
