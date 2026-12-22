# Mi Sticker Studio

Extensión para Chrome y Edge que crea **stickers animados con sonido** para WhatsApp a partir de videos, GIF o imágenes, y los envía por WhatsApp Web. Incluye un descargador de **YouTube, TikTok e Instagram** con Python y yt-dlp.

Todo se procesa en tu computadora: los videos, el audio y la IA para quitar el fondo no se suben a ningún servidor.

> Proyecto personal y no oficial. No tiene relación con WhatsApp, Meta, YouTube, TikTok ni Instagram.

![Editor de Mi Sticker Studio](docs/img/02-editor.png)

## Funciones

**Editor**
- Video, GIF o imagen (clic, arrastrar o Ctrl+V).
- Recorte con el mouse estilo iPhone: zoom automático al soltar, mover la imagen bajo el marco, proporciones 1:1, 9:16, 16:9, 3:4 y 4:3, y quitar franjas negras automático.
- Zoom, mover, girar, espejo y llenar el sticker.
- Texto con 6 letras, contorno y animaciones (pulso, temblar, rebote, aparecer, girar, arcoíris). Emojis.
- Formas (círculo, corazón, estrella, hexágono, burbuja…) con borde tipo sticker.
- Filtros y ajustes de brillo, contraste, saturación y tono. Marca de agua.
- **Quitar fondo con IA** local (U²-Net), con contorno estilo sticker. Usa la tarjeta de video (WebGPU) o el procesador.
- Deshacer y rehacer (Ctrl+Z / Ctrl+Y).

**Tiempo y sonido**
- Línea de tiempo con miniaturas del video, onda de audio y bordes arrastrables. Duración de 10 a 60 s.
- Velocidad de 0.5× a 2× y reversa.
- Sonido del video, de otro archivo o sin sonido. Volumen, entrada y salida suave, y nivelar volumen.
- 10 efectos de voz: ardilla, grave, robot, eco, radio, cueva, alien, teléfono, saturado.

**Crear y enviar**
- WebP de 512 px con audio Ogg/Opus en el formato de WhatsApp, sin pasar del peso máximo.
- Respeta los fps originales del video (hasta 60).
- Creación rápida con WebCodecs para MP4.
- Envío a WhatsApp Web: chat abierto, tu propio chat o cualquier chat con buscador. Envío automático opcional.
- Biblioteca "Mis stickers" para reenviar o descargar.

**Descargas**
- YouTube, TikTok (sin marca de agua cuando la plataforma la ofrece) e Instagram en MP4, MP3 o ambos.
- "Descargar y hacer sticker" abre el video directo en el editor.
- Botón para actualizar yt-dlp.

## Requisitos

- Windows 10 u 11.
- Google Chrome o Microsoft Edge.
- Python 3.10 o más nuevo (solo para la pestaña Descargar).
- ffmpeg (el instalador lo pone con winget si falta).

## Instalación

### 1. Cargar la extensión
1. Descarga o clona este repositorio en una carpeta fija.
2. Abre `chrome://extensions` (en Edge: `edge://extensions`) y activa **Modo de desarrollador**.
3. Dale **Cargar descomprimida** y elige la carpeta `sticker`.
4. El ID debe ser `nejkamcolnkjikkihfjomilbdklfedhh` (fijo gracias a la clave en `manifest.json`).

### 2. Conectar el descargador (opcional)
Si no tienes Python, en **PowerShell**:
```powershell
winget install Python.Python.3.12
```
Luego entra a `sticker\descargador` y dale doble clic a **instalar.bat**. Instala o actualiza yt-dlp, ffmpeg si falta, y registra el descargador en Chrome y Edge. Recarga la extensión.

Solo se corre una vez. Si mueves la carpeta, córrelo de nuevo. Para desconectarlo usa `desinstalar.bat`.

### 3. WhatsApp Web
Abre `web.whatsapp.com` en el mismo navegador. Si ya estaba abierto antes de instalar la extensión, recarga la pestaña.

## Cómo usarlo

Abre el editor con el ícono de la extensión en la barra de Chrome (fíjalo con 🧩 → 📌).

### 1. Elegir el video
Haz clic en **Elegir video, GIF o imagen**, arrástralo a la ventana o pégalo con **Ctrl+V**. También puedes traerlo desde la pestaña **Descargar** (paso 8).

![Pantalla inicial](docs/img/01-inicio.png)

### 2. Recortar
Dale **✂ Recortar** arriba del video. Arrastra las esquinas o los bordes del marco; al soltar, el recorte se centra y se acerca solo. Arrastrar por dentro mueve la imagen y la rueda del mouse hace zoom. **Quitar franjas negras** las detecta solo. Para stickers usa la proporción **1:1** y luego **✓ Aplicar** (Enter). **Cancelar** (Esc) deja todo como estaba.

<img src="docs/img/03-recorte.png" alt="Recorte con el mouse" width="560">

### 3. Texto, emojis, forma y efectos
En la pestaña **Editar** (o la barra de la izquierda):
- **Texto:** escribe, elige letra, tamaño, colores y animación, y dale **Agregar texto**. Arrástralo sobre la vista previa.
- **Emojis:** clic para agregarlos; usan el mismo tamaño y animaciones que el texto.
- **Forma:** círculo, corazón, estrella… y un borde tipo sticker.
- **Efectos:** filtros, brillo, contraste, saturación y tono.
- **Marca:** tu firma en una esquina.

Si te equivocas: **Ctrl+Z** deshace y **Ctrl+Y** rehace (también los botones ↶ ↷).

### 4. Quitar el fondo
En **🪄 Fondo** activa **Quitar el fondo**. La primera vez tarda unos segundos en cargar la IA. Ajusta **Precisión** si se come bordes o deja fondo, y sube **Contorno** para el borde blanco de sticker. El panel dice si usa la tarjeta de video o el procesador; con procesador, el sticker tarda bastante más.

![Quitar fondo](docs/img/04-quitar-fondo.png)

### 5. Elegir el tramo
En la línea de tiempo arrastra los bordes naranjas o usa **Inicio / Fin** con − y +. **Duración máx.** limita el largo. **Velocidad** y **Reversa** cambian video y audio juntos. **▶ Reproducir vista previa** muestra cómo quedará (Espacio).

![Línea de tiempo](docs/img/05-linea-de-tiempo.png)

### 6. Sonido
En la pestaña **Sonido** elige **Sonido del video**, **Otro audio** (MP3, WAV, OGG o el audio de otro video) o **Sin sonido**. Ajusta volumen, entrada y salida suave, y prueba los efectos de voz con **▶ Reproducir audio**.

<img src="docs/img/06-sonido.png" alt="Panel de sonido" width="360">

### 7. Crear y enviar
1. Abre `web.whatsapp.com` en el mismo navegador. Arriba a la derecha el indicador debe estar en verde.
2. En **Enviar a** elige **Chat abierto**, **Mi propio chat** o **🔍 Buscar otro chat…** (los que elijas quedan en *Recientes*).
3. Deja marcado **Enviar en automático al terminar** si quieres que se mande solo.
4. Dale **Crear sticker** (Ctrl+Enter). También puedes descargar el `.webp` y el `.ogg`.

<img src="docs/img/07-crear-y-enviar.png" alt="Crear y enviar" width="360">

### 8. Descargar de YouTube, TikTok o Instagram
En la pestaña **⬇ Descargar** pega el enlace, elige **Video MP4**, **Audio MP3** o **Ambos** y la calidad. **Descargar** lo guarda en `Descargas\YouTube`, `Descargas\TikTok` o `Descargas\Instagram`; **Descargar y hacer sticker** lo abre directo en el editor. Si una plataforma deja de descargar, usa **⟳ Actualizar yt-dlp**.

![Pestaña Descargar](docs/img/08-descargar.png)

### 9. Mis stickers
Todo lo que creas se guarda en **Mis stickers** para reenviarlo o descargarlo. Se guarda dentro del navegador: si quitas la extensión o borras los datos de navegación, se pierde, así que descarga los que quieras conservar.

![Mis stickers](docs/img/09-mis-stickers.png)

### Atajos de teclado

| Tecla | Acción |
|---|---|
| Espacio | Reproducir o detener la vista previa |
| Ctrl + Enter | Crear sticker |
| Ctrl + Z / Ctrl + Y | Deshacer / rehacer |
| Supr | Borrar el texto o emoji seleccionado |
| Ctrl + V | Pegar archivo |
| Enter / Esc | Aplicar / cancelar el recorte |

### Si algo falla

| Mensaje o problema | Solución |
|---|---|
| `Specified native messaging host not found` | Corre `sticker\descargador\instalar.bat` y recarga la extensión. |
| "No encontré Python" al instalar | Instala Python (`winget install Python.Python.3.12`) y abre PowerShell de nuevo. |
| El indicador de WhatsApp dice "Recarga WhatsApp" | Recarga la pestaña de WhatsApp Web. |
| No baja de TikTok o YouTube | **⟳ Actualizar yt-dlp** en la pestaña Descargar. |
| Instagram privado o historias no bajan | En Descargar → opciones de Instagram, elige el navegador donde tienes tu sesión (Firefox es el más confiable). |
| Crear el sticker tarda mucho | Acorta el tramo o baja los fps en ⚙ Ajustes. Con quitar fondo en procesador es normal que tarde. |
| "Tu tarjeta de video no funcionó con la IA" | Recarga el editor (F5); usará el procesador. |
| Moví la carpeta y ya no descarga | Corre `instalar.bat` otra vez. |

## Uso desde la terminal

El descargador también funciona solo. En **PowerShell**, dentro de `sticker\descargador`:
```powershell
python yt.py "URL"                    # pregunta MP3, MP4 o ambos
python yt.py "URL" --mp4 --calidad 1080
python yt.py "URL" --cookies firefox  # Instagram privado o historias
```

## Estructura

```
sticker/
├── manifest.json        Extensión (Manifest V3)
├── editor.html/.css/.js Editor principal
├── descargas.js         Pestaña Descargar
├── formatos.js          Armado de WebP animado y Ogg/Opus con metadatos de WhatsApp
├── decodificar.js       Lectura rápida de MP4 con WebCodecs
├── fondo.js             Quitar fondo con IA
├── mp4box.min.js        Lector de MP4 (mp4box.js)
├── ia/                  Motor ONNX Runtime Web y modelo U²-Net pequeño
├── whatsapp/            Scripts que se inyectan en WhatsApp Web
└── descargador/         yt.py, puente native messaging e instalador para Windows
```

## Avisos

- El envío a WhatsApp usa funciones internas de WhatsApp Web que no son públicas. Una actualización puede romperlo, y su uso va contra los términos de WhatsApp. Úsalo bajo tu propio riesgo.
- Descarga solo contenido tuyo o que tengas permiso de usar, y da crédito a los creadores.

## Licencia

El código propio está bajo licencia MIT (ver [LICENSE](LICENSE)). Las librerías y el modelo de terceros conservan sus licencias (ver [sticker/LICENCIAS.txt](sticker/LICENCIAS.txt)): whatsapp-audio-stickers (MIT), mp4box.js (BSD-3-Clause), ONNX Runtime Web (MIT) y U²-Net (Apache 2.0).
