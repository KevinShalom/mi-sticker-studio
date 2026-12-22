"""
Descargador de YouTube, TikTok e Instagram con yt-dlp.
Te pregunta si quieres MP3, MP4 o ambos. Siempre baja la maxima calidad.
En TikTok elige la version sin marca de agua cuando TikTok la ofrece.

Requisitos (una sola vez, en PowerShell normal):
    pip install -U yt-dlp
    winget install --id Gyan.FFmpeg -e

Uso (en PowerShell normal, dentro de la carpeta del script):
    python yt.py                          # te pide el enlace y el formato
    python yt.py "URL"                    # te pide el formato
    python yt.py "URL" --mp3              # directo MP3
    python yt.py "URL" --mp4              # directo MP4
    python yt.py "URL" --ambos            # MP3 y MP4
    python yt.py "URL" --mp4 --calidad 1080
    python yt.py "URL" --playlist         # toda la playlist de YouTube
    python yt.py "URL" --cookies firefox  # Instagram privado o historias (usa tu sesion de ese navegador)
    python yt.py "URL" --carpeta "D:\\Musica"

Se guarda en Descargas\\YouTube, Descargas\\TikTok o Descargas\\Instagram segun el enlace.
"""

import argparse
import os
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse

try:
    import yt_dlp
except ImportError:
    yt_dlp = None

DESCARGAS = Path.home() / "Downloads"
PLATAFORMAS = {
    "youtube": ("youtube.com", "youtu.be", "music.youtube.com"),
    "tiktok": ("tiktok.com",),
    "instagram": ("instagram.com",),
}
NOMBRES = {"youtube": "YouTube", "tiktok": "TikTok", "instagram": "Instagram", "otro": "Otros"}


def plataforma(url):
    host = (urlparse(url).hostname or "").lower()
    for nombre, dominios in PLATAFORMAS.items():
        if any(host == d or host.endswith("." + d) for d in dominios):
            return nombre
    return "otro"


def carpeta_para(url):
    return DESCARGAS / NOMBRES[plataforma(url)]


def buscar_ffmpeg():
    """Busca ffmpeg en el PATH, junto al script o donde lo deja winget.
    Regresa la carpeta donde esta ffmpeg.exe, o None si no lo encuentra."""
    en_path = shutil.which("ffmpeg")
    if en_path:
        return str(Path(en_path).parent)
    candidatos = [Path(__file__).resolve().parent]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        winget = Path(local) / "Microsoft" / "WinGet"
        candidatos.append(winget / "Links")
        paquetes = winget / "Packages"
        if paquetes.exists():
            candidatos += [p.parent for p in paquetes.glob("*FFmpeg*/**/bin/ffmpeg.exe")]
    for carpeta in candidatos:
        if (carpeta / "ffmpeg.exe").exists():
            return str(carpeta)
    return None


class _Silencio:
    """Registro de yt-dlp que no escribe en la terminal (la extension usa la salida estandar)."""
    def __init__(self, avisar=None):
        self.avisar = avisar
    def debug(self, msg):
        pass
    def info(self, msg):
        pass
    def warning(self, msg):
        pass
    def error(self, msg):
        if self.avisar:
            self.avisar(msg)


def _barra_terminal(d):
    if d["status"] == "downloading":
        pct = d.get("_percent_str", "").strip()
        vel = d.get("_speed_str", "").strip()
        eta = d.get("_eta_str", "").strip()
        print(f"\r  Descargando {pct}  |  {vel}  |  faltan {eta}   ", end="", flush=True)
    elif d["status"] == "finished":
        print("\n  Descarga lista, procesando...")


def _opciones(carpeta, ffmpeg, url, playlist, cookies, progreso, silencioso):
    sitio = plataforma(url)
    op = {
        "outtmpl": str(carpeta / "%(title).150B [%(id)s].%(ext)s"),
        "windowsfilenames": True,
        # YouTube: solo el video del enlace salvo --playlist. Instagram: todas las partes del post.
        "noplaylist": not playlist and sitio != "instagram",
        "ignoreerrors": False,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "ffmpeg_location": ffmpeg,
        "progress_hooks": [progreso] if progreso else ([] if silencioso else [_barra_terminal]),
    }
    if silencioso:
        op["logger"] = _Silencio()
    if cookies:
        if Path(cookies).is_file():
            op["cookiefile"] = cookies
        else:
            op["cookiesfrombrowser"] = (cookies,)
    return op, sitio


def _bajar(opciones, url):
    archivos = []
    with yt_dlp.YoutubeDL(opciones) as ydl:
        ydl.add_post_hook(lambda ruta: archivos.append(Path(ruta)))
        ydl.download([url])
    return archivos


def descargar(url, modo="mp3", calidad=None, carpeta=None, playlist=False, cookies=None,
              progreso=None, silencioso=False):
    """Descarga y regresa la lista de archivos creados.
    modo: "mp3", "mp4" o "ambos". calidad: altura maxima del video (ej. 720) o None.
    progreso: funcion que recibe el diccionario de progreso de yt-dlp."""
    if yt_dlp is None:
        raise RuntimeError("Falta yt-dlp. Instalalo con:  pip install -U yt-dlp")
    ffmpeg = buscar_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("No encontre ffmpeg. Instalalo con:  winget install --id Gyan.FFmpeg -e")
    carpeta = Path(carpeta).expanduser() if carpeta else carpeta_para(url)
    carpeta.mkdir(parents=True, exist_ok=True)
    archivos = []
    try:
        if modo in ("mp3", "ambos"):
            if not silencioso:
                print("\n== MP3 (320 kbps) ==")
            op, _ = _opciones(carpeta, ffmpeg, url, playlist, cookies, progreso, silencioso)
            op["format"] = "bestaudio/best"
            op["postprocessors"] = [
                {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "320"},
                {"key": "FFmpegThumbnailsConvertor", "format": "jpg", "when": "before_dl"},
                {"key": "FFmpegMetadata"},
                {"key": "EmbedThumbnail"},
            ]
            op["writethumbnail"] = True
            archivos += _bajar(op, url)
        if modo in ("mp4", "ambos"):
            if not silencioso:
                print("\n== MP4 (maxima calidad) ==")
            op, sitio = _opciones(carpeta, ffmpeg, url, playlist, cookies, progreso, silencioso)
            limite = f"[height<={calidad}]" if calidad else ""
            # Sin marca de agua: TikTok marca esa version como "watermarked" y aqui se descarta.
            sin_marca = "[format_note!*=watermark]"
            op["format"] = (f"bv*{limite}{sin_marca}+ba/b{limite}{sin_marca}/"
                            f"bv*{limite}+ba/b{limite}/b")
            # A igual resolucion prefiere H.264, que abre en cualquier reproductor y en el editor de stickers.
            op["format_sort"] = ["res", "vcodec:h264", "ext:mp4:m4a"] if sitio == "youtube" else ["vcodec:h264", "res", "ext:mp4:m4a"]
            op["merge_output_format"] = "mp4"
            archivos += _bajar(op, url)
    finally:
        limpiar(carpeta, conservar=archivos)
    return [a for a in archivos if a.exists()]


def limpiar(carpeta, conservar=()):
    """Borra archivos que sobran si algun paso se interrumpio (.temp, portadas, audio sin convertir)."""
    mp3s = {p.stem for p in carpeta.glob("*.mp3") if not p.stem.endswith(".temp")}
    conservar = {Path(c).resolve() for c in conservar}
    borrados = 0
    for p in carpeta.iterdir():
        sobra = ".temp." in p.name or p.suffix in (".part", ".ytdl")
        if p.suffix.lower() in (".webp", ".jpg", ".png", ".webm", ".m4a", ".opus") and p.stem in mp3s:
            sobra = True
        if sobra and p.resolve() not in conservar:
            try:
                p.unlink()
                borrados += 1
            except OSError:
                pass
    return borrados


def preguntar_formato():
    print("\nQue quieres descargar?")
    print("  1) MP3 (solo audio)")
    print("  2) MP4 (video)")
    print("  3) Ambos")
    while True:
        r = input("Elige 1, 2 o 3: ").strip()
        if r in ("1", "2", "3"):
            return {"1": "mp3", "2": "mp4", "3": "ambos"}[r]
        print("Opcion no valida.")


def main():
    parser = argparse.ArgumentParser(description="Descarga MP3, MP4 o ambos de YouTube, TikTok o Instagram.")
    parser.add_argument("url", nargs="?", help="Enlace del video")
    grupo = parser.add_mutually_exclusive_group()
    grupo.add_argument("--mp3", action="store_const", const="mp3", dest="modo", help="Solo MP3")
    grupo.add_argument("--mp4", action="store_const", const="mp4", dest="modo", help="Solo MP4")
    grupo.add_argument("--ambos", action="store_const", const="ambos", dest="modo", help="MP3 y MP4")
    parser.add_argument("--playlist", action="store_true", help="Bajar toda la playlist del enlace (YouTube)")
    parser.add_argument("--calidad", type=int, help="Resolucion maxima del MP4, ej. 1080, 720")
    parser.add_argument("--cookies", help="Navegador (firefox, edge, chrome) o archivo cookies.txt para Instagram")
    parser.add_argument("--carpeta", help="Carpeta destino (default: Descargas\\<plataforma>)")
    args = parser.parse_args()

    if yt_dlp is None:
        sys.exit("Falta yt-dlp. Instalalo con:  pip install -U yt-dlp")
    ffmpeg = buscar_ffmpeg()
    if not ffmpeg:
        sys.exit("No encontre ffmpeg. Instalalo con:  winget install --id Gyan.FFmpeg -e")
    print(f"ffmpeg: {ffmpeg}")

    url = args.url or input("Pega el enlace (YouTube, TikTok o Instagram): ").strip()
    if not url:
        sys.exit("No pusiste enlace.")
    print(f"Plataforma: {NOMBRES[plataforma(url)]}")
    modo = args.modo or preguntar_formato()

    try:
        archivos = descargar(url, modo, args.calidad, args.carpeta, args.playlist, args.cookies)
        print("\nListo:")
        for a in archivos:
            print(f"  {a}")
    except KeyboardInterrupt:
        print("\nCancelado.")
    except Exception as e:
        print(f"\nError: {e}")
        if plataforma(url) == "instagram":
            print("Tip: si es privado o una historia, prueba con  --cookies firefox  (con tu sesion iniciada ahi).")
        print("Tip: actualiza yt-dlp con  pip install -U yt-dlp  (las plataformas cambian seguido).")


if __name__ == "__main__":
    main()
