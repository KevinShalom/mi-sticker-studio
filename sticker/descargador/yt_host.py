"""
Puente entre Mi Sticker Studio (extension de Chrome/Edge) y yt.py usando native messaging.
Chrome lo abre solo. No lo ejecutes a mano.
Mensajes: 4 bytes con el largo (little-endian) + JSON en UTF-8, por la entrada y salida estandar.
"""
import base64
import json
import os
import struct
import subprocess
import sys
import traceback
from pathlib import Path

SALIDA = sys.stdout.buffer
sys.stdout = sys.stderr          # nada de yt-dlp debe escribirse donde Chrome lee
sys.path.insert(0, str(Path(__file__).resolve().parent))
import yt  # noqa: E402

TROZO = 700 * 1024               # Chrome acepta mensajes de hasta 1 MB desde aqui
MAX_STICKER = 200 * 1024 * 1024


def leer():
    largo = sys.stdin.buffer.read(4)
    if len(largo) < 4:
        return None
    n = struct.unpack("<I", largo)[0]
    return json.loads(sys.stdin.buffer.read(n).decode("utf-8"))


def enviar(msg):
    datos = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    SALIDA.write(struct.pack("<I", len(datos)))
    SALIDA.write(datos)
    SALIDA.flush()


def carpetas_permitidas():
    return [(yt.DESCARGAS / n).resolve() for n in yt.NOMBRES.values()]


def dentro_de_descargas(ruta):
    ruta = Path(ruta).resolve()
    return any(ruta == c or c in ruta.parents for c in carpetas_permitidas())


def info():
    version = None
    if yt.yt_dlp:
        version = yt.yt_dlp.version.__version__
    enviar({"tipo": "info", "ytdlp": version, "ffmpeg": yt.buscar_ffmpeg(), "python": sys.version.split()[0],
            "descargas": str(yt.DESCARGAS)})


def descargar(p):
    url = str(p.get("url", "")).strip()
    if not url.startswith(("http://", "https://")):
        raise ValueError("Ese no parece un enlace válido")
    modo = p.get("modo") if p.get("modo") in ("mp3", "mp4", "ambos") else "mp4"
    calidad = int(p["calidad"]) if str(p.get("calidad", "")).isdigit() else None
    cookies = p.get("cookies") or None
    ultimo = {"pct": -1}

    def progreso(d):
        if d.get("status") != "downloading":
            if d.get("status") == "finished":
                enviar({"tipo": "progreso", "pct": 100, "texto": "Procesando…"})
            return
        total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
        pct = int(d.get("downloaded_bytes", 0) * 100 / total) if total else 0
        if pct != ultimo["pct"]:
            ultimo["pct"] = pct
            vel = d.get("speed") or 0
            enviar({"tipo": "progreso", "pct": pct, "texto": f"Descargando {pct}%" + (f" · {vel / 1048576:.1f} MB/s" if vel else "")})

    enviar({"tipo": "progreso", "pct": 0, "texto": f"Buscando en {yt.NOMBRES[yt.plataforma(url)]}…"})
    archivos = yt.descargar(url, modo, calidad, None, False, cookies, progreso, silencioso=True)
    if not archivos:
        raise RuntimeError("No se descargó ningún archivo")
    enviar({"tipo": "listo", "plataforma": yt.NOMBRES[yt.plataforma(url)],
            "archivos": [{"ruta": str(a), "nombre": a.name, "tam": a.stat().st_size} for a in archivos]})

    if p.get("paraSticker"):
        # manda el video (o el audio si solo hay audio) de regreso al editor por partes
        video = next((a for a in archivos if a.suffix.lower() in (".mp4", ".webm", ".mkv", ".mov")), archivos[0])
        tam = video.stat().st_size
        if tam > MAX_STICKER:
            raise RuntimeError("El archivo pesa demasiado para abrirlo en el editor")
        partes = max(1, -(-tam // TROZO))
        with open(video, "rb") as f:
            for i in range(partes):
                enviar({"tipo": "trozo", "i": i, "total": partes, "nombre": video.name,
                        "datos": base64.b64encode(f.read(TROZO)).decode("ascii")})


def abrir(p):
    ruta = Path(str(p.get("ruta", "")))
    if not ruta.exists() or not dentro_de_descargas(ruta):
        raise ValueError("Solo puedo abrir archivos de tus carpetas de descargas")
    if os.name == "nt":
        subprocess.Popen(["explorer", "/select,", str(ruta)])
    else:
        subprocess.Popen(["xdg-open", str(ruta.parent)])
    enviar({"tipo": "abierto"})


def actualizar():
    """Actualiza yt-dlp con pip. Cada pedido abre un descargador nuevo, así que el siguiente ya usa la versión nueva."""
    antes = yt.yt_dlp.version.__version__ if yt.yt_dlp else None
    enviar({"tipo": "progreso", "pct": 30, "texto": "Actualizando yt-dlp…"})
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-U", "yt-dlp", "--disable-pip-version-check"],
                       capture_output=True, text=True, timeout=300,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode != 0:
        raise RuntimeError("pip no pudo actualizar yt-dlp: " + (r.stderr or r.stdout).strip()[-300:])
    v = subprocess.run([sys.executable, "-c", "import yt_dlp; print(yt_dlp.version.__version__)"],
                       capture_output=True, text=True, timeout=60,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    despues = v.stdout.strip() or None
    enviar({"tipo": "actualizado", "antes": antes, "despues": despues})


def main():
    while True:
        pedido = leer()
        if pedido is None:
            return
        try:
            accion = pedido.get("accion")
            if accion == "info":
                info()
            elif accion == "descargar":
                descargar(pedido)
            elif accion == "abrir":
                abrir(pedido)
            elif accion == "actualizar":
                actualizar()
            else:
                raise ValueError("Acción desconocida")
            enviar({"tipo": "fin"})
        except Exception as e:
            traceback.print_exc()
            texto = str(e).replace("ERROR: ", "")
            enviar({"tipo": "error", "texto": texto[:500]})


if __name__ == "__main__":
    main()
