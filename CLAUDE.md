# CLAUDE.md

Simulador de drone, avioncito y carrito en el navegador, pensado para un niño de 4 a 6 años y su familia. Se juega con un control DJI RC-N1 (Web Serial) o con teclado. Las instrucciones de uso están en [README.md](README.md).

## Comandos

Usa Node.js 24 y PowerShell. En Git Bash, Vitest puede fallar al arrancar si la ruta empieza con `c:` en minúscula.

```powershell
npm ci                            # instalar
npm run dev                       # http://localhost:5173
npm test                          # todas las pruebas
npx vitest run tests/duml.test.ts # un solo archivo
npm run build                     # TypeScript + dist/
```

Antes de dar por terminado un cambio de código:

- **Cambio chico** (colores, frases, tamaños que no afectan choques): basta con `npm run build`.
- **Física, choques, parque, dinosaurios, reglas, guardado o control:** ejecuta `npm test` y `npm run build`. Las pruebas del control no se saltan nunca si se toca `src/input`.
- Si se ve en pantalla, revísalo también en Chrome. En un cambio chico alcanza con un vistazo.

Con la laptop en batería, algunas pruebas pueden pasar el límite de 5 s sin que haya un error: repítelas con `npx vitest run --testTimeout=60000`. El aviso de Vite por un archivo de más de 500 kB es esperable: casi todo es Three.js.

El puerto 5173 es fijo a propósito: los récords, los ajustes y el permiso del control dependen de la dirección de la página.

## Arquitectura

Vite + TypeScript + Three.js, sin framework ni backend. `Game` (`src/game/game.ts`) une todas las partes y maneja los estados (menú, juego, pausa, corte, espera de sticks y resultado).

- `src/input`: `duml.ts` (protocolo, sin APIs del navegador), `webSerialRc.ts` (conexión) e `inputManager.ts` (elige entre control y teclado).
- `src/sim`: vuelo, choques y movimiento de los dinosaurios. **No debe importar Three.js ni usar el DOM**, para poder probarlo en Node.
- `src/world`: gráficos y cámaras. `parkLayout.ts`, `snowLayout.ts` y `worlds.ts` son la excepción: solo tienen datos y choques, sin Three.js. `materials.ts` crea las texturas, `atmosphere.ts` el cielo y la bruma, y `wind.ts` el aire que mueve `grass.ts`, `leaves.ts` y las copas.
- `src/game`: reglas del juego, circuitos, sonido y guardado.
- `src/ui`: menú, datos en pantalla y diagnóstico del control.

### Física y coordenadas

- La física avanza en pasos fijos de 1/120 s (`FixedStepper`), y los gráficos se interpolan. No uses el tiempo entre cuadros en la física.
- Medidas en metros, segundos y radianes. `y` es arriba y, con `yaw = 0`, adelante es `-z`. Un `yaw` positivo gira a la izquierda.
- Si se mueve el drone de golpe, también hay que actualizar `previous`, para que no cuente como cruce de un aro.
- `PlaneModel` (`src/sim/planeModel.ts`) hereda de `FlightModel`. En fase `landed` puede estar andando sobre las ruedas. Sus velocidades (`PLANE_LIMITS`) se ajustaron a mano. Subir le quita velocidad y, si va muy lento, entra en pérdida (`stalled`), salvo en Peque y en las maniobras automáticas.
- `CarModel` (`src/sim/carModel.ts`) también hereda de `FlightModel`, pero siempre está en fase `landed`. No se rompe. Su máximo es 12 m/s, a pedido: no lo subas. En C tiene que ser más rápido que los que persiguen por el suelo.
- `surfaces` guarda cómo están el elevador, los alerones y el timón. Es para los gráficos: no cambia el vuelo.
- Los límites de C, N y S del drone salen de los datos publicados del Mini 2. La inercia y la respuesta se ajustaron a mano.

### Mapas

- `WORLDS` (`src/world/worlds.ts`) reúne lo que cambia entre mapas: suelo, choques, circuitos y animales. Los gráficos se arman la primera vez que se elige el mapa.
- El suelo es una función `Ground` (altura en `x, z`), nunca negativa. En la montaña es `snowGround`, y va también como choque `terrain`. Se calcula miles de veces por segundo: tiene que ser barata.
- `height` se mide desde el suelo, y `position.y`, desde cero. No los confundas.
- La salida, la cabaña y el lago son planos (`PLAINS`), y todo lo que está dentro del límite se puede subir con el carrito.
- El giganotosaurio es un `Hunter` con otras medidas (`GIANT`). Tiene su propio `GroundMap`, así que necesita lugares amplios. No entra en bosques, montañas ni en la ruta de la manada.
- En los bucles sobre todos los choques, descarta primero con `isFar`.

### Parque y dinosaurios

- El parque usa una semilla fija. Si cambias aros, casas, cercas o dinosaurios, pueden moverse los árboles.
- Los caminos rectos de los circuitos deben quedar libres. Las pruebas lo verifican.
- `SPECIES` (`src/sim/dinosaurs.ts`) define las medidas del cuerpo para los gráficos y los choques. Los detalles, como ojos y garras, están en `src/world/dinosaurs.ts` y pueden necesitar ajustes si cambian esas medidas.
- `HOUSE_PLANS` (`parkLayout.ts`) define las medidas de cada estilo de casa para los gráficos y los choques. Los detalles están en `houses.ts`. Ninguna casa debe salir de `HOUSE_FOOTPRINT`, y todas tienen que conservar un pasillo de unos 2 m para pasar volando.
- `GROVE` (`parkLayout.ts`) es el círculo de árboles. Entre los demás árboles hay al menos `TREE_GAP` metros.
- Los raptors negros (`Hunter`, en `src/sim/hunter.ts`) y los ornitoqueiros gigantes (`SkyHunter`, en `skyHunter.ts`) son los únicos que persiguen, y nunca en Peque. El raptor no sigue una ruta al perseguir: busca el camino con `GroundMap`. Se queda a `KEEP_DISTANCE` del drone y no ataca. Los que comparten `pack` salen juntos. El volador se mantiene por encima de `SKY_FLOOR` para no tocar árboles ni casas. `DinoHerd` está en `herd.ts`.
- Los dinosaurios que caminan siguen una `Route` larga y cerrada. Las rutas no se deben cruzar entre sí: cada uno se detiene por su cuenta cerca del drone.
- Los dinosaurios con el mismo `pack` comparten ruta y se detienen juntos. Si se detuviera uno solo, los demás lo atravesarían.
- El pasto, las hojas, los pájaros y el viento son solo visuales: no cambian la física ni los choques.
- Las cápsulas (`type: 'capsule'`) son solo para dinosaurios, y no se puede aterrizar sobre ellas. Se actualizan en el mismo objeto: no las reemplaces en cada paso.
- Todo movimiento que cambie los choques depende del reloj del dinosaurio (`clock`), que se detiene cerca del drone. El aleteo y la mandíbula son solo visuales.

## Reglas que no se deben romper

### Seguridad del control

- Envía **solo** los dos comandos de `duml.ts`: `ENABLE_SIMULATOR` y `POLL_STICKS`. No agregues comandos de firmware, calibración, vinculación o vuelo.
- Descarta las respuestas con CRC8 o CRC16 incorrecto.
- Después de 300 ms sin datos, los ejes vuelven a cero y la partida se pausa. Para seguir con el control, los sticks tienen que estar centrados. Pasar al teclado siempre es decisión del usuario.
- `requestPort()` tiene que salir de un clic. «For Protocol» y «For Debug» tienen el mismo identificador USB, así que no se pueden distinguir por ese dato.
- Conserva los avisos: el drone real va apagado y, después de jugar, hay que reiniciar el control y comprobarlo en DJI Fly. No se sabe si el modo simulador se apaga solo.
- Las pruebas usan un control simulado. No digas que algo funciona con un control real si nadie lo probó.

### El juego

- Chocar siempre es gratis: sin vidas, créditos, pagos, anuncios ni cuentas.
- El juego no hace solicitudes a otros sitios ni envía datos. Los récords y ajustes se guardan en `localStorage`, y debe funcionar aunque el navegador no permita guardar.
- Las frases están en `phrases.ts`. `npm run voces` las graba con Google en `src/voz`: ese envío lo hace quien desarrolla, nunca el juego. La clave va solo en `.env`.
- Sin grabaciones, la voz (`voice.ts`) usa solo voces con `localService`: las demás mandan el texto a internet. Qué decir lo decide `copilot.ts`.
- Peque tiene que ser amable: sin cronómetro ni castigos, y con estrellas al terminar. Los dinosaurios no atacan en ningún modo, y en Peque tampoco persiguen.
- Los gráficos y sonidos se generan con código. No agregues logos, modelos ni marcas de DJI.
- La meta es no bajar de 30 a 45 fps a 1080p en una Intel Iris Xe. Si agregas muchos objetos iguales, usa `InstancedMesh`. No compartas un material entre mallas instanciadas y normales: Three.js vuelve a preparar el shader en cada cuadro.
- El desenfoque trabaja sobre la pantalla ya dibujada. Guardar la escena con su profundidad costaba entre 5 y 7 ms por cuadro en esa GPU.
- Los textos, comentarios y nombres de pruebas van en español sencillo; los nombres del código, en inglés.

## Repositorio público

- No subas credenciales, datos personales, números de serie, rutas locales ni archivos `.env`. Revisa los diagnósticos, capturas y metadatos antes de agregarlos.
- Si cambian los controles, los modos o la instalación, actualiza el README.
- Conserva los créditos de los proyectos de referencia. Si copias código de ellos, conserva también su licencia Apache 2.0 y sus avisos.
