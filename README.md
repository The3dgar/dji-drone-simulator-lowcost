# Simulador de drone para jugar en familia 🚁

Un juego para practicar con el control del DJI Mini 2 (RC-N1) conectado a la PC, o con el teclado. Funciona en tu compu, sin cuentas ni créditos: **chocar siempre es gratis**.

> **El drone real va apagado y guardado.** Solo se conecta el control. Es un proyecto personal, sin relación con DJI.

![El drone volando junto a una manada de velociraptors de colores](image.png)

<p align="center">
  <img src="image_menu.png" width="42%" alt="Menú de inicio para elegir drone, avioncito o carrito, y parque o montaña nevada, con cuatro velocidades, la opción de mostrar dinosaurios, paseo libre y circuito de aros">
  <img src="image_rings.png" width="56%" alt="El avioncito despega en el circuito: el siguiente aro es amarillo y los demás son azules">
</p>

## Instalar (una sola vez)

1. Instala [Node.js](https://nodejs.org) 24 y Chrome o Edge.
2. Abre PowerShell en esta carpeta y ejecuta `npm install`.
3. Para usar el control, instala **DJI Assistant 2 (Consumer Drones Series)**, que trae el driver. Después, cierra esa app.

Para instalar necesitas internet; para jugar, no.

## Jugar

1. Ejecuta `npm run dev` y abre <http://localhost:5173>. Deja la terminal abierta.
2. Conecta el **USB-C de abajo** del control con un cable de datos y enciéndelo.
3. Toca **Conectar control** y elige el puerto que diga **VCOM For Protocol**, no «For Debug». Puede que Chrome lo recuerde para la próxima vez.
4. Elige **Drone**, **Avioncito** o **Carrito**, el mapa (**Parque** o **Montaña nevada**), la velocidad, si quieres **Mostrar dinosaurios**, y **Paseo libre** o **Circuito de aros**. Suelta los sticks para empezar.

Para jugar en grande, toca **Pantalla completa** en el menú de inicio. Conecta primero el control, porque la lista de puertos puede sacarte de la pantalla completa. Si sales con Esc mientras juegas, el juego se pausa.

Para cerrar el servidor, presiona `Ctrl + C` en la terminal.

### Controles del drone (Mode 2)

| Acción | Control | Teclado |
|---|---|---|
| Subir / bajar | Stick izquierdo, vertical | W / S |
| Girar | Stick izquierdo, horizontal | A / D |
| Adelante / atrás | Stick derecho, vertical | ↑ / ↓ |
| Izquierda / derecha | Stick derecho, horizontal | ← / → |
| Inclinar la cámara del drone | Rueda | Q / E |
| Despegar | Stick izquierdo arriba, 1 segundo | Espacio, o W por 1 segundo |
| Aterrizar | Cerca del suelo, stick izquierdo abajo, 2 segundos | Espacio, o S por 2 segundos cerca del suelo |
| Cambiar de cámara | Botón 📷 en pantalla | V |
| Volver a un lugar seguro | Botón 🔄 en pantalla | R |
| Pausa | Botón ⏸️ en pantalla | Esc |

La inclinación se nota en la cámara del drone (V). Si la rueda va al revés, cámbiala en **Para papá**. Los botones del control (C/N/S, Fn y foto) no se usan: la velocidad se elige en el menú.

### Avioncito 🛩️

Es un avión de ala fija del tamaño del drone, con ruedas. Necesita velocidad para volar: si va lento, **anda como un carrito**. Al chocar en C, N o S reaparece volando.

| Acción | Control | Teclado |
|---|---|---|
| Acelerar / frenar y marcha atrás | Stick izquierdo, vertical | W / S |
| Inclinarse y doblar (alerones) | Stick derecho, horizontal | ← / → |
| Girar la nariz (timón): dobla más suave | Stick izquierdo, horizontal | A / D |
| Doblar en el suelo | Cualquier stick, horizontal | A / D o ← / → |
| Subir / bajar la nariz (elevador) | Stick derecho atrás / adelante | ↓ / ↑ |
| Despegar o aterrizar solo | — | Espacio |

- **Para despegar:** acelera y, cuando tengas velocidad, sube la nariz. En Peque se levanta solo.
- **En el aire:** si sueltas todo, sigue volando derecho. Si frenas del todo, baja la nariz y planea.
- **Subir cuesta velocidad y bajar la devuelve.** Para subir mucho rato, acelera.
- **Pérdida (C, N y S):** si va muy lento, tiembla y aparece un aviso. Si sigue así, suenan tres pitidos y se le caen la nariz y un ala. Suelta el stick derecho (o ↓) y acelera: al bajar recupera velocidad y vuelve a volar. Cerca del suelo no hay lugar para recuperarlo. En Peque no entra en pérdida.
- **Para aterrizar:** frena cerca del suelo y mantén la nariz derecha, o presiona Espacio.
- **Las superficies se mueven:** mira la cola y las alas, y verás el elevador, el timón y los alerones.
- **Al soltar la flecha o el stick** nivela las alas y sigue derecho.
- **En el borde del parque** dobla solo, lo justo para no salirse. En Peque también esquiva obstáculos.
- **R** en el suelo lo devuelve a la plataforma. Tiene sus propios récords.

### Carrito 🚙

Anda por el suelo, salta si pasa rápido por una loma y nunca se rompe.

| Acción | Control | Teclado |
|---|---|---|
| Acelerar | Cualquier stick, arriba | ↑ o W |
| Frenar y marcha atrás | Cualquier stick, abajo | ↓ o S |
| Doblar | Cualquier stick, horizontal | ← / → o A / D |
| Bocina | — | Espacio |
| Volver a la salida | Botón 🔄 en pantalla | R |

- Llega a 4 m/s en Peque, 7 en C, 9,5 en N y 12 en S.
- El circuito tiene arcos en el suelo en vez de aros en el aire. El tiempo empieza al arrancar.
- En Peque frena cerca de las cosas y no sale de la zona del centro.
- Con el control real todavía no lo probamos.

### Velocidades

| Modo | Velocidad máxima | Para quién |
|---|---|---|
| 🐣 Peque | 2 m/s | Frena cerca de los obstáculos, rebota al chocar, y tiene límites de altura (8 m) y de zona. Sin cronómetro. |
| 🐢 C | 6 m/s | Para empezar sin ayudas. |
| 🚁 N | 10 m/s | Vuelo normal. |
| 🚀 S | 16 m/s | Para pilotos con práctica. |

En C, N y S, un choque fuerte tira el drone, que vuelve en 2 segundos. El mejor tiempo del circuito se guarda en el navegador, por separado para cada modo, vehículo y mapa. La tabla es del drone; el avioncito vuela a unos 4, 6,5, 9 y 12 m/s sin tocar el acelerador.

### Montaña nevada 🏔️

Un mapa con montañas que se pueden subir volando o con el carrito, bosques de pinos, una cabaña, un muñeco de nieve y un lago congelado donde el carrito derrapa.

- **Giganotosaurio (1):** el más grande, de unos 14 m de largo. Pasea alrededor del lago. En C, N y S, si te ve, ruge y te persigue sin tocarte: se queda a unos 8 m. Va a 5 m/s. Para perderlo, aléjate, métete en un bosque o sube una montaña: ahí no entra.
- **Raptors azul oscuro y gris (8):** una manada de seis da vueltas por el oeste, y una pareja con colmillos, entre las dos montañas, te persigue si te ve.
- **Voladores:** dos pterosaurios y un ornitoqueiro gigante que persigue.

En Peque nadie persigue.

### Dinosaurios del parque 🦖🦕

En el menú de inicio, **Mostrar dinosaurios** los prende o apaga todos juntos. El juego recuerda lo que elegiste.

- **T-rex (2):** recorren el norte y el este del parque. Si te acercas, rugen suave una vez; para que vuelvan a rugir, hay que alejarse.
- **Espinosaurio (1):** verde, con una vela naranja en el lomo. Es más chico que un cuello largo y va rápido, por el noroeste.
- **Cuellos largos (3):** mueven el cuello y la cola. Uno está en medio del circuito de Peque.
- **Velociraptors (11):** dos manadas con recorridos largos, una por el oeste y otra por el sur. Aceleran y aflojan por ratos. Si te acercas a uno, se detiene toda su manada.
- **Pterosaurios (3):** vuelan en círculos, por encima del límite de altura de las ayudas de Peque.
- **Raptors negros (3):** con colmillos. Uno pasea por el claro del este, y una pareja, por el suroeste. En C, N y S, si uno te ve, chilla y corre detrás de ti por todo el parque; la pareja sale junta. No atacan: se quedan a unos 3 m de ti. Son más lentos que el drone a fondo; para perderlo, aléjate, escóndete o sube a más de 12 m. En Peque solo pasean.
- **Ornitoqueiros gigantes (2):** negros y con colmillos, de unos 12 a 13 m de punta a punta de las alas. Uno da vueltas por todo el parque a unos 19 m de altura, y el otro, por el sureste, a unos 12 m. En C, N y S, si le pasas a menos de 16 m a uno, te persigue sin tocarte. Para perderlo, aléjate o baja a menos de 5 m por un rato: no pueden meterse entre los árboles. En Peque solo dan vueltas.

Los demás no persiguen, y se detienen cuando el drone está cerca (a menos de 2,5 m). Son sólidos: se puede chocar con ellos, pero no aterrizar encima. Los caminos directos entre los aros quedan libres.

### Voz 📣

Una voz avisa y anima: «¡Despegando!», «¡Elévate!», «¡Corre del raptor!» o «¡Guau! ¡Qué grandote!» al pasar cerca de un dinosaurio grande. Se apaga en **Para papá** o con 🔊.

**Con acento latino:** la forma más fácil es agregar en Windows la voz de **español (México)**; el juego la elige solo. Otra opción es grabar las frases una sola vez con Google:

1. En Google Cloud, crea un proyecto con facturación, activa **Cloud Text-to-Speech API** y crea una clave limitada a esa API.
2. Escribe `GOOGLE_TTS_KEY=tu_clave` en un archivo `.env` de esta carpeta. Ese archivo no se sube al repositorio.
3. Ejecuta `npm run voces`. Los audios quedan en `src/voz` y desde ahí el juego los usa sin internet. Si cambias una frase, ejecútalo de nuevo.

Sin grabaciones, usa solo voces en español instaladas en la compu, para no enviar nada a internet. Si no hay ninguna, el juego sigue sin voz. En Windows se agregan en **Configuración → Hora e idioma → Voz**; después, reinicia Chrome.

### Ruido del motor 🔈

Para jugar sin el ruido del motor, apágalo en **Para papá → Ruido del motor**. También se puede cambiar en la pausa. La voz, los dinosaurios y los demás sonidos siguen; para apagar todo, usa 🔊.

### El parque 🏡🐦

- **Casas:** hay cuatro distintas: de ladrillo, de madera con porche, colonial y moderna. Todas tienen un pasillo de unos 2 m para pasar volando: un túnel en la de ladrillo, el porche en la de madera, la galería bajo el balcón en la colonial y un paso techado en la moderna. Puedes aterrizar en el techo plano de la moderna y en el balcón de la colonial.
- **Círculo de árboles:** a la derecha de la salida, dos círculos de árboles forman un camino redondo para recorrer volando. Hay lugar para pasar, pero justo.
- **Aire del drone:** si vuelas bajo, el pasto se dobla y las hojas salen volando.
- **Pájaros:** hay tres bandadas en el cielo. Se apartan si te acercas y no se puede chocar con ellas.
- **Desenfoque:** el fondo se difumina un poco al ir rápido. Si marea, apágalo en **Para papá**. Viene apagado si tu sistema pide reducir el movimiento.

## Después de jugar y antes de volar de verdad

El juego pone el control en modo simulador, y no sabemos si sale solo de ese modo.

1. Cierra la página y desconecta el cable.
2. Apaga el control y vuelve a encenderlo.
3. Antes de volar, comprueba en DJI Fly que el control responda normal.

Recuerda que **el Mini 2 real no esquiva obstáculos**: las ayudas de Peque son solo del juego. El despegue y el aterrizaje están simplificados. Las velocidades y la inclinación máximas de C, N y S siguen los [datos de DJI](https://www.dji.com/support/product/mini-2), pero la respuesta está ajustada a mano. No es una copia exacta del vuelo real ni reemplaza la práctica con supervisión.

## Jugar en otra compu

1. En GitHub, toca **Code → Download ZIP** y descomprímelo. También puedes clonar el repositorio o copiar la carpeta **sin `node_modules` ni `dist`**, pero con `package-lock.json`.
2. En la otra compu, instala Node.js 24 y Chrome o Edge.
3. Abre PowerShell en la carpeta y ejecuta `npm ci` (una sola vez, con internet). Después, `npm run dev`.
4. Para usar el control, instala también el driver y conéctalo como se explica en **Jugar**.

El driver va en **cada compu**. Los récords, los ajustes y el permiso del puerto no se copian: se guardan en cada navegador. Con el control solo lo probamos en Windows.

## Publicarlo en Vercel (opcional)

Es una página estática: no necesita servidor propio, base de datos ni variables de entorno. Los datos del control se leen en el navegador y el juego no los envía a internet.

1. Crea una cuenta en [Vercel](https://vercel.com). El plan Hobby es gratis para [uso personal no comercial](https://vercel.com/docs/plans/hobby).
2. En esta carpeta, ejecuta `npx vercel login` y después `npx vercel`. Vercel [reconoce los proyectos de Vite](https://vercel.com/docs/frameworks/vite). Si pide la configuración, usa `npm run build` como comando y `dist` como carpeta de salida. En los ajustes del proyecto, elige Node.js 24.
3. Prueba el enlace. Si todo está bien, publica con `npx vercel --prod`.

Cualquiera que tenga acceso al enlace puede jugar con teclado, sin instalar nada. **Para usar el control** hacen falta una compu con Chrome o Edge, el driver de DJI, un cable de datos y abrir el enlace con `https://`. En cada compu hay que tocar **Conectar control** y elegir el puerto. El control se conecta a la compu donde se juega.

- Para jugar en el enlace se necesita internet. Los récords de `localhost` no pasan a la página publicada.
- No tiene controles táctiles, así que no está pensado para celulares ni tablets.
- El enlace puede ser público. No pongas nombres de tu familia en el nombre del proyecto.

## Si algo falla

| Problema | Qué probar |
|---|---|
| No aparece el puerto | Usa el USB-C de abajo y otro cable de datos. Reinicia la PC después de instalar el driver. |
| No se puede abrir el puerto | Cierra DJI Assistant 2 y las otras pestañas del juego. |
| El puerto no responde | Enciende el control y elige «For Protocol». Si falla con un puerto recordado, vuelve a tocar **Conectar control** para ver la lista. |
| Se conecta y se desconecta | **Prueba otro puerto USB de la PC**: eso lo resolvió en nuestro caso. También prueba sin hub, con otro cable o con el control cargado. No actualices el control mientras se desconecte. |
| Un stick no responde bien | Usa **Para papá → Probar control**. Ahí también puedes copiar el diagnóstico. |
| Va lento | Enchufa la laptop y activa **Para papá → Gráficos livianos**: quita el desenfoque, las hojas, las sombras y parte del pasto y de los pájaros. |
| No aparece **Pantalla completa** o no funciona | Presiona F11. Esa opción la maneja el navegador: al salir con F11, el juego no se pausa solo. |
| El puerto 5173 está ocupado | El juego ya está abierto en otra terminal: usa esa o ciérrala con `Ctrl + C`. |

Si se corta el control durante el vuelo, el juego se pausa. Reconéctalo y suelta los sticks para seguir, o continúa con el teclado.

## Para desarrollar

- `npm test`: pruebas automáticas. Úsalo en PowerShell; en Git Bash, Vitest puede fallar si la ruta empieza con `c:` en minúscula.
- `npm run build`: revisa TypeScript y genera `dist/`.
- `src/input`: control y teclado. `src/sim`: física, choques y movimiento de los dinosaurios. `src/world`: gráficos y cámaras. `src/game`: reglas, sonido y récords. `src/ui`: pantallas.

La app solo le envía dos comandos al control: activar el modo simulador y pedir la posición de los sticks.

## Créditos

La comunicación con el control es una implementación propia, basada en lo que documentaron estos proyectos (Apache 2.0):

- [usatenko/DjiMini2RCasJoystick](https://github.com/usatenko/DjiMini2RCasJoystick)
- [IvanYaky/DJI_RC-N1_SIMULATOR_FLY_DCL](https://github.com/IvanYaky/DJI_RC-N1_SIMULATOR_FLY_DCL)

Los gráficos usan [Three.js](https://threejs.org) (MIT).
