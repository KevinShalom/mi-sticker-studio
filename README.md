# Mi Sticker Studio

Extensión para Chrome y Edge que crea **stickers animados con sonido** para WhatsApp a partir de videos, GIF o imágenes, y los envía por WhatsApp Web. Incluye un descargador de **YouTube, TikTok e Instagram** con Python y yt-dlp.

Todo se procesa en tu computadora: los videos, el audio y la IA para quitar el fondo no se suben a ningún servidor.

> Proyecto personal y no oficial. No tiene relación con WhatsApp, Meta, YouTube, TikTok ni Instagram.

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
