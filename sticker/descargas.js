// Vista "Descargar": habla con descargador/yt_host.py (Python + yt-dlp) por native messaging.
const HOST = "com.mistickerstudio.descargador";
let modoDl = "mp4", bajando = false;

function detectar() {
  let host = "";
  try { host = new URL($("url").value.trim()).hostname.toLowerCase(); } catch {}
  const es = d => host === d || host.endsWith("." + d);
  const plat = es("youtube.com") || es("youtu.be") ? "youtube" : es("tiktok.com") ? "tiktok" : es("instagram.com") ? "instagram" : "";
  $$("[data-plat]").forEach(s => s.classList.toggle("activo", s.dataset.plat === plat));
  return plat;
}

// Abre el descargador, manda un pedido y llama a alMensaje con cada respuesta hasta "fin" o "error".
function pedir(pedido, alMensaje) {
  return new Promise((ok, mal) => {
    if (!chrome.runtime?.connectNative) return mal(new Error("Abre el editor desde el ícono de la extensión"));
    let terminado = false;
    const puerto = chrome.runtime.connectNative(HOST);
    puerto.onMessage.addListener(m => {
      if (m.tipo === "fin") { terminado = true; puerto.disconnect(); ok(); }
      else if (m.tipo === "error") { terminado = true; puerto.disconnect(); mal(new Error(m.texto)); }
      else alMensaje?.(m);
    });
    puerto.onDisconnect.addListener(() => {
      if (terminado) return;
      const e = chrome.runtime.lastError?.message || "El descargador se cerró";
      mal(Object.assign(new Error(e), { sinHost: /not found|not registered|forbidden|Specified native messaging host/i.test(e) }));
    });
    puerto.postMessage(pedido);
  });
}

async function revisarDescargador() {
  try {
    let info = null;
    await pedir({ accion: "info" }, m => { if (m.tipo === "info") info = m; });
    $("instalarDl").hidden = true;
    $("infoDl").textContent = `Descargador listo · yt-dlp ${info.ytdlp || "no instalado"} · Python ${info.python}` + (info.ffmpeg ? "" : " · falta ffmpeg");
    if (!info.ytdlp || !info.ffmpeg) { $("instalarDl").hidden = false; $("detalleDl").textContent = !info.ytdlp ? "Falta yt-dlp." : "Falta ffmpeg."; }
    return true;
  } catch (e) {
    $("instalarDl").hidden = false;
    $("detalleDl").textContent = e.sinHost ? "No encuentro el descargador instalado." : "Detalle: " + e.message;
    $("infoDl").textContent = "";
    return false;
  }
}

function tamaño(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.round(b / 1024) + " KB"; }
function historial() { try { return JSON.parse(localStorage.getItem("descargas") || "[]"); } catch { return []; } }
function pintarHistorial() {
  const h = historial();
  if (!h.length) return $("historial").replaceChildren(Object.assign(document.createElement("small"), { textContent: "Aún no descargas nada." }));
  $("historial").replaceChildren(...h.map(d => {
    const fila = document.createElement("div"); fila.className = "descarga";
    const ico = Object.assign(document.createElement("span"), { className: "icono-grande", textContent: /\.mp3$/i.test(d.nombre) ? "🎵" : "🎬" });
    const txt = document.createElement("span"); txt.className = "archivo";
    txt.append(Object.assign(document.createElement("b"), { textContent: d.nombre }), Object.assign(document.createElement("small"), { textContent: `${d.plataforma} · ${tamaño(d.tam)} · ${new Date(d.fecha).toLocaleString()}` }));
    fila.append(ico, txt, boton("📂 Mostrar", "", () => pedir({ accion: "abrir", ruta: d.ruta }).catch(e => aviso(e.message))));
    return fila;
  }));
}

async function descargar(paraSticker) {
  const url = $("url").value.trim();
  if (!url) return aviso("Pega un enlace primero");
  if (bajando) return;
  bajando = true; $("descargarBtn").disabled = $("descargarSticker").disabled = true;
  $("progresoDl").value = 0; $("estadoDl").textContent = "Conectando con el descargador…";
  const trozos = []; let nombre = "video.mp4";
  try {
    await pedir({ accion: "descargar", url, modo: modoDl, calidad: paraSticker && !$("calidadDl").value ? "720" : $("calidadDl").value, cookies: $("cookies").value, paraSticker }, m => {
      if (m.tipo === "progreso") { $("progresoDl").value = m.pct; $("estadoDl").textContent = m.texto; }
      if (m.tipo === "listo") {
        const h = historial();
        for (const a of m.archivos) h.unshift({ ...a, plataforma: m.plataforma, fecha: Date.now() });
        localStorage.setItem("descargas", JSON.stringify(h.slice(0, 30)));
        pintarHistorial();
        $("estadoDl").textContent = paraSticker ? "Pasando el archivo al editor…" : `Listo: ${m.archivos.map(a => a.nombre).join(", ")}`;
      }
      if (m.tipo === "trozo") {
        nombre = m.nombre; trozos[m.i] = Uint8Array.from(atob(m.datos), c => c.charCodeAt(0));
        $("progresoDl").value = Math.round((m.i + 1) / m.total * 100);
      }
    });
    if (paraSticker && trozos.length) {
      const ext = nombre.split(".").pop().toLowerCase();
      const tipo = { mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", mov: "video/quicktime", mp3: "audio/mpeg" }[ext] || "video/mp4";
      const archivo = new File(trozos, nombre, { type: tipo });
      document.querySelector('[data-vista="crear"]').click();
      if (tipo.startsWith("audio/")) await cargarAudio(archivo); else await cargar(archivo);
      $("estadoDl").textContent = `Listo: ${nombre} se abrió en el editor.`;
      aviso("Listo, ya está en el editor");
    } else aviso("Descarga terminada");
  } catch (e) {
    $("estadoDl").textContent = "Error: " + e.message;
    if (e.sinHost) revisarDescargador();
  }
  $("progresoDl").value = 0; bajando = false; $("descargarBtn").disabled = $("descargarSticker").disabled = false;
}

$$("[data-modo]").forEach(b => b.onclick = () => { modoDl = b.dataset.modo; $$("[data-modo]").forEach(x => x.classList.toggle("activo", x === b)); });
$("url").addEventListener("input", detectar);
$("url").addEventListener("keydown", e => { if (e.key === "Enter") descargar(false); });
$("pegarUrl").onclick = async () => {
  try { $("url").value = (await navigator.clipboard.readText()).trim(); detectar(); }
  catch { aviso("No pude leer el portapapeles, usa Ctrl+V"); }
};
$("descargarBtn").onclick = () => descargar(false);
$("descargarSticker").onclick = () => descargar(true);
$("revisarDl").onclick = revisarDescargador;
$("actualizarDl").onclick = async e => {
  const b = e.currentTarget; if (bajando) return;
  b.disabled = true; b.textContent = "Actualizando…"; $("estadoDl").textContent = "Actualizando yt-dlp, puede tardar un minuto…";
  try {
    let r = null;
    await pedir({ accion: "actualizar" }, m => { if (m.tipo === "actualizado") r = m; });
    const t = r.antes === r.despues ? `yt-dlp ya estaba en la última versión (${r.despues})` : `yt-dlp actualizado: ${r.antes || "?"} → ${r.despues}`;
    $("estadoDl").textContent = t; aviso(t); revisarDescargador();
  } catch (err) { $("estadoDl").textContent = "Error: " + err.message; }
  b.disabled = false; b.textContent = "⟳ Actualizar yt-dlp";
};
$("limpiarHist").onclick = () => { localStorage.removeItem("descargas"); pintarHistorial(); };
document.querySelector('[data-vista="descargar"]').addEventListener("click", () => { revisarDescargador(); setTimeout(() => $("url").focus(), 50); });
pintarHistorial();
