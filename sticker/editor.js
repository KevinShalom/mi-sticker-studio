const $ = id => document.getElementById(id);
const $$ = s => [...document.querySelectorAll(s)];
const lienzo = $("lienzo"), ctx = lienzo.getContext("2d");
const onda = $("onda"), octx = onda.getContext("2d");
const num = id => Number($(id).value) || 0;
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const estado = t => { $("estado").textContent = t; };
const esExtension = !!(globalThis.chrome && chrome.tabs && chrome.runtime?.id);
const URL_WA = "https://web.whatsapp.com/";

let fuente = null;         // { tipo, el, cuadros, ancho, alto, duracion, audio }
let audioOtro = null;      // AudioBuffer elegido en "Otro audio"
let origen = "video", efecto = "normal", forma = "cuadrado", filtro = "none", maximo = 10;
let elementos = [], elegido = null, mover = { x: 0, y: 0 }, giro = 0, espejo = false;
let llenar = false, recorte = null, enviarAuto = false;  // recorte: estado del modo de recorte con el mouse
let play = null, ocupado = false, urlArchivo = null, picos = [], ultimo = null;

function aviso(t) {
  const a = $("aviso"); a.textContent = t; a.classList.add("ver");
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove("ver"), 2600);
}

// ================= carga =================
async function decodificar(archivo) {
  const ac = new AudioContext();
  try { return await ac.decodeAudioData(await archivo.arrayBuffer()); }
  catch { return null; }
  finally { ac.close(); }
}

async function cargar(archivo) {
  if (!archivo || ocupado) return;
  if (archivo.type.startsWith("audio/")) return cargarAudio(archivo);
  detener(); estado("Cargando…");
  try {
    if (urlArchivo) URL.revokeObjectURL(urlArchivo);
    urlArchivo = URL.createObjectURL(archivo);
    if (archivo.type.startsWith("video/")) {
      const v = document.createElement("video");
      v.muted = true; v.preload = "auto"; v.playsInline = true; v.src = urlArchivo;
      await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error("No pude abrir ese video")); });
      fuente = { tipo: "video", archivo, el: v, ancho: v.videoWidth, alto: v.videoHeight, duracion: v.duration, audio: await decodificar(archivo), fps: await medirFps(v) };
    } else if (archivo.type === "image/gif" && "ImageDecoder" in window) {
      const dec = new ImageDecoder({ data: await archivo.arrayBuffer(), type: "image/gif" });
      await dec.tracks.ready; await dec.completed;
      const cuadros = []; let t = 0;
      for (let i = 0; i < dec.tracks.selectedTrack.frameCount && t < 60; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        t += (image.duration || 100000) / 1e6;
        cuadros.push({ img: await createImageBitmap(image), fin: t });
        image.close();
      }
      fuente = { tipo: "gif", cuadros, ancho: cuadros[0].img.width, alto: cuadros[0].img.height, duracion: t, fps: Math.min(60, Math.max(1, Math.round(cuadros.length / t))) };
    } else {
      const img = await createImageBitmap(archivo);
      fuente = { tipo: "imagen", el: img, ancho: img.width, alto: img.height, duracion: 0 };
    }
    $("nombre").textContent = archivo.name || "imagen pegada";
    const tipoTxt = { video: "Video", gif: "GIF", imagen: "Imagen" }[fuente.tipo];
    $("datos").textContent = `${tipoTxt}${fuente.duracion ? " · " + fuente.duracion.toFixed(2) + " s" : ""} · ${fuente.ancho}×${fuente.alto}`;
    $("sinArchivo").hidden = true; $("conArchivo").hidden = false;
    centrar();
    ponerOrigen(fuente.tipo === "video" && fuente.audio ? "video" : audioOtro ? "otro" : "nada");
    $("inicio").value = 0; $("fin").value = Math.min(maximo, total()).toFixed(2);
    tramo(); estado("Listo para editar.");
    reiniciarHist(); generarMiniaturas();
  } catch (e) { fuente = null; estado("Error: " + e.message); }
}

// Mide los cuadros por segundo reales del video reproduciéndolo un momento sin sonido.
function medirFps(v) {
  if (!v.requestVideoFrameCallback) return Promise.resolve(30);
  return new Promise(ok => {
    const tiempos = []; let hecho = false;
    const fin = () => {
      if (hecho) return; hecho = true; v.pause(); v.currentTime = 0;
      const d = tiempos.slice(1).map((x, i) => x - tiempos[i]).filter(x => x > 0.001).sort((a, b) => a - b);
      const m = d[Math.floor(d.length / 2)];
      const medido = m ? 1 / m : 30;
      const comun = [24, 25, 30, 48, 50, 60].find(f => Math.abs(f - medido) < 1.6);
      ok(limitar(Math.round(comun || medido), 5, 60));
    };
    const cb = (_, meta) => { tiempos.push(meta.mediaTime); if (tiempos.length < 14) v.requestVideoFrameCallback(cb); else fin(); };
    v.requestVideoFrameCallback(cb);
    v.play().catch(fin);
    setTimeout(fin, 1500);
  });
}
function fpsBase() {
  const elegido = $("fps").value;
  if (elegido !== "orig") return Number(elegido);
  return fuente?.fps ? Math.min(60, fuente.fps * Math.min(1, vel())) : 30;  // en cámara lenta no hay más cuadros distintos que esos
}

async function cargarAudio(archivo) {
  detener();
  const b = await decodificar(archivo);
  if (!b) return estado("No pude leer ese audio.");
  audioOtro = b;
  $("nombreAudio").textContent = `${archivo.name} · ${b.duration.toFixed(1)} s`;
  ponerOrigen("otro");
  if (fuente?.tipo !== "video") { $("inicio").value = 0; $("fin").value = Math.min(maximo, b.duration).toFixed(2); }
  tramo(); aviso("Audio cargado");
}

function quitar() {
  if (recorte) cerrarRecorte(false);
  detener(); fuente = null; ultimo = null; $("archivo").value = "";
  $("sinArchivo").hidden = false; $("conArchivo").hidden = true;
  $("resultado").replaceChildren(); tramo(); estado("Primero elige un archivo."); reiniciarHist();
}
function centrar() { mover = { x: 0, y: 0 }; $("zoom").value = 1; pintarZoom(); }
function reiniciar() {
  elementos = []; elegido = null; giro = 0; espejo = false; llenar = false; $("llenar").checked = false; centrar();
  ponerForma("cuadrado"); ponerFiltro("none");
  for (const id of ["cArriba", "cAbajo", "cIzq", "cDer", "bordeSticker", "tono"]) $(id).value = 0;
  for (const id of ["brillo", "contraste", "saturacion"]) $(id).value = 100;
  $("velocidad").value = 1; $("reversa").checked = false;
  refrescarSalidas(); tramo(); aviso("Ediciones borradas");
}

// ================= tiempo =================
function total() {
  if (fuente?.tipo === "video") return fuente.duracion;
  if (fuente?.tipo === "gif") return Math.max(fuente.duracion, origen === "otro" && audioOtro ? audioOtro.duration : 0);
  if (origen === "otro" && audioOtro) return audioOtro.duration;
  return maximo;
}
const largo = () => num("fin") - num("inicio");
const vel = () => Number($("velocidad").value) || 1;
const salida = () => Math.min(60, largo() / vel());
// tiempo del archivo que se ve en el segundo tau del sticker
const mapa = tau => $("reversa").checked ? num("fin") - tau * vel() : num("inicio") + tau * vel();

function tramo(cambiado) {
  const t = total();
  let a = limitar(num("inicio"), 0, Math.max(0, t - 0.1));
  let b = limitar(num("fin"), 0.1, t);
  const tope = maximo * vel();
  if (cambiado === "fin") a = limitar(a, Math.max(0, b - tope), b - 0.1);
  else b = limitar(b, a + 0.1, Math.min(t, a + tope));
  $("inicio").value = a.toFixed(2); $("fin").value = b.toFixed(2);
  const sal = salida();
  $("dura").textContent = `dura ${sal.toFixed(2)} s${sal >= maximo - 0.01 ? " (máx.)" : ""}`;
  $("limite").textContent = `máx. ${Math.round(num("pesoMax") / 1024 * 10) / 10} MB · ${maximo} s`;
  $("calidad").textContent = `Calidad automática: 512 px · ${$("fps").value === "orig" ? `fps originales (${Math.round(fpsBase())})` : $("fps").value + " fps"}. Cámbiala en ⚙ Ajustes.`;
  $("marcas").replaceChildren(...[0, .25, .5, .75, 1].map(f => Object.assign(document.createElement("small"), { textContent: (t * f).toFixed(2) + " s" })));
  calcularPicos(); dibujarOnda(); irAlInicio();
}
function irAlInicio() {
  if (fuente?.tipo === "video" && !play && !ocupado) { fuente.el.pause(); fuente.el.currentTime = num("inicio"); }
}
function bufferOnda() { return fuente?.tipo === "video" && origen !== "otro" ? fuente.audio : origen === "otro" && fuente?.tipo !== "video" ? audioOtro : fuente?.audio; }
function calcularPicos() {
  const b = bufferOnda(); picos = [];
  if (!b) return;
  const d = b.getChannelData(0), n = 700, paso = Math.max(1, Math.floor(d.length / n));
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * paso; j < (i + 1) * paso && j < d.length; j += 6) m = Math.max(m, Math.abs(d[j]));
    picos.push(m);
  }
  const max = Math.max(...picos, 0.01);
  picos = picos.map(p => p / max);
}
// Miniaturas de la línea de tiempo: se generan aparte con otro reproductor para no estorbar la vista previa.
async function generarMiniaturas() {
  const f = fuente; if (!f) return;
  f.minis = null;
  const N = Math.min(30, Math.max(6, Math.round(14 * (onda.getBoundingClientRect().width / 900) * (f.alto / f.ancho) ** 0.5)));
  const alto = 120, ancho = Math.round(alto * f.ancho / f.alto);
  const minis = [];
  const guardar = img => { const c = new OffscreenCanvas(ancho, alto); c.getContext("2d").drawImage(img, 0, 0, ancho, alto); return c.transferToImageBitmap(); };
  try {
    if (f.tipo === "video") {
      const v = document.createElement("video");
      v.muted = true; v.preload = "auto"; v.src = urlArchivo;
      await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = mal; });
      for (let i = 0; i < N; i++) {
        if (fuente !== f) return;
        await buscar(v, (i + 0.5) / N * f.duracion);
        minis.push(guardar(v));
        if (i % 4 === 3 || i === N - 1) { f.minis = [...minis]; dibujarOnda(); }
      }
      v.removeAttribute("src"); v.load();
    } else {
      for (let i = 0; i < N; i++) minis.push(guardar(f.tipo === "gif" ? imagenEn((i + 0.5) / N * f.duracion) : f.el));
      f.minis = minis; dibujarOnda();
    }
  } catch (e) { console.info("Sin miniaturas:", e); }
}
function dibujarMiniaturas(W, H, n) {
  const minis = fuente?.minis; if (!minis?.length) return false;
  const r = onda.getBoundingClientRect(), escala = r.width && r.height ? (W / r.width) / (H / r.height) : 1;
  const tile = W / n, aspectoTile = tile / (H * escala);   // proporción real del cuadrito en pantalla
  minis.forEach((img, i) => {
    let sw = img.width, sh = img.height;
    if (sw / sh > aspectoTile) sw = sh * aspectoTile; else sh = sw / aspectoTile;
    octx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, i * tile, 0, tile + 1, H);
  });
  return true;
}
function color(v) { return getComputedStyle(document.body).getPropertyValue(v).trim(); }
function dibujarOnda(cursor) {
  const W = onda.width, H = onda.height, t = total();
  const x1 = num("inicio") / t * W, x2 = num("fin") / t * W, acento = color("--acento");
  octx.clearRect(0, 0, W, H);
  const conMinis = dibujarMiniaturas(W, H, fuente?.minis?.length || 0);
  if (conMinis) {
    // fuera del tramo se oscurece; la onda va abajo, encima de las miniaturas
    octx.fillStyle = "rgba(0,0,0,.6)"; octx.fillRect(0, 0, x1, H); octx.fillRect(x2, 0, W - x2, H);
    const g = octx.createLinearGradient(0, H * .35, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.65)");
    octx.fillStyle = g; octx.fillRect(0, 0, W, H);
  }
  octx.fillStyle = color("--borde");
  if (!picos.length && !conMinis) for (let x = 0; x < W; x += 14) octx.fillRect(x, H / 2 - 1, 7, 2);
  picos.forEach((p, i) => {
    const x = i * W / picos.length, dentro = x >= x1 && x <= x2;
    if (conMinis) {
      const h = Math.max(2, p * H * 0.42);
      octx.fillStyle = dentro ? acento : "rgba(255,255,255,.55)"; octx.globalAlpha = dentro ? 0.95 : 0.6;
      octx.fillRect(x, H - 4 - h, Math.max(1, W / picos.length - 1), h);
    } else {
      const h = Math.max(3, p * (H - 16));
      octx.fillStyle = dentro ? acento : color("--borde"); octx.globalAlpha = dentro ? 0.85 : 0.7;
      octx.fillRect(x, (H - h) / 2, Math.max(1, W / picos.length - 1), h);
    }
  });
  octx.globalAlpha = 1;
  if (!conMinis) { octx.fillStyle = "rgba(255,180,84,.10)"; octx.fillRect(x1, 0, x2 - x1, H); }
  octx.strokeStyle = acento; octx.lineWidth = 4; octx.strokeRect(x1 + 2, 2, x2 - x1 - 4, H - 4);
  octx.fillStyle = acento;
  for (const x of [x1, x2 - 12]) { octx.beginPath(); octx.roundRect(x, 0, 12, H, 6); octx.fill(); }
  if (cursor === undefined) return;
  const x = limitar(cursor / t * W, 0, W);
  octx.fillStyle = "#fff"; octx.shadowColor = "rgba(0,0,0,.6)"; octx.shadowBlur = 6;
  octx.fillRect(x - 2, 0, 4, H); octx.shadowBlur = 0;
  octx.beginPath(); octx.arc(x, 10, 9, 0, Math.PI * 2); octx.fill();
  octx.font = "700 22px system-ui"; const der = x > W - 100;
  octx.textAlign = der ? "right" : "left";
  octx.shadowColor = "rgba(0,0,0,.9)"; octx.shadowBlur = 6;
  octx.fillText(cursor.toFixed(1) + " s", x + (der ? -16 : 16), 26); octx.shadowBlur = 0;
}
let tirando = null;
const tiempoEn = e => { const r = onda.getBoundingClientRect(); return limitar((e.clientX - r.left) / r.width, 0, 1) * total(); };
onda.onpointerdown = e => {
  detener(); const t = tiempoEn(e);
  tirando = Math.abs(t - num("inicio")) < Math.abs(t - num("fin")) ? "inicio" : "fin";
  onda.setPointerCapture(e.pointerId); $(tirando).value = t.toFixed(2); tramo(tirando);
};
onda.onpointermove = e => { if (tirando) { $(tirando).value = tiempoEn(e).toFixed(2); tramo(tirando); } };
onda.onpointerup = () => { tirando = null; };

// ================= dibujo =================
function imagenEn(t) {
  if (fuente.tipo !== "gif") return fuente.el;
  const x = ((t % fuente.duracion) + fuente.duracion) % fuente.duracion;
  return (fuente.cuadros.find(c => x < c.fin) || fuente.cuadros[0]).img;
}
function trazarForma(f, margen) {
  const L = 512, e = (L - 2 * margen) / L;
  ctx.save(); ctx.translate(256, 256); ctx.scale(e, e); ctx.translate(-256, -256);
  ctx.beginPath();
  if (f === "redondo") ctx.roundRect(0, 0, L, L, 96);
  else if (f === "circulo") ctx.arc(256, 256, 256, 0, Math.PI * 2);
  else if (f === "corazon") { ctx.moveTo(256, 490); ctx.bezierCurveTo(-110, 260, 40, -50, 256, 120); ctx.bezierCurveTo(472, -50, 622, 260, 256, 490); }
  else if (f === "estrella") for (let i = 0; i < 10; i++) { const r = i % 2 ? 125 : 268, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(256 + r * Math.cos(a), 276 + r * Math.sin(a)); }
  else if (f === "hexagono") for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; ctx.lineTo(256 + 256 * Math.cos(a), 256 + 256 * Math.sin(a)); }
  else if (f === "burbuja") { ctx.roundRect(0, 0, L, 430, 90); ctx.moveTo(120, 420); ctx.lineTo(90, 512); ctx.lineTo(220, 420); }
  else ctx.rect(0, 0, L, L);
  ctx.closePath(); ctx.restore();
}
function filtroCss() {
  const base = filtro === "none" ? "" : filtro + " ";
  return base + `brightness(${num("brillo")}%) contrast(${num("contraste")}%) saturate(${num("saturacion")}%) hue-rotate(${num("tono")}deg)`;
}
const fuenteDe = el => `900 ${el.tam}px "${el.letra}", "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
function dibujar(img, tau = 0) {
  ctx.clearRect(0, 0, 512, 512);
  if (!fuente) {
    ctx.fillStyle = color("--suave"); ctx.font = "16px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Aquí verás tu sticker mientras lo editas.", 256, 256);
    return;
  }
  const borde = num("bordeSticker");
  ctx.save(); trazarForma(forma, borde); ctx.clip();
  const sx = fuente.ancho * num("cIzq") / 100, sy = fuente.alto * num("cArriba") / 100;
  const sw = Math.max(1, fuente.ancho - sx - fuente.ancho * num("cDer") / 100), sh = Math.max(1, fuente.alto - sy - fuente.alto * num("cAbajo") / 100);
  const vuelto = giro % 2 === 1;
  const e = (llenar ? Math.max : Math.min)(512 / (vuelto ? sh : sw), 512 / (vuelto ? sw : sh)) * num("zoom");
  ctx.filter = filtroCss();
  ctx.translate(256 + mover.x, 256 + mover.y); ctx.rotate(giro * Math.PI / 2); if (espejo) ctx.scale(-1, 1);
  ctx.drawImage(img, sx, sy, sw, sh, -sw * e / 2, -sh * e / 2, sw * e, sh * e);
  ctx.restore();
  if (borde) { trazarForma(forma, borde / 2); ctx.lineWidth = borde; ctx.strokeStyle = $("colorSticker").value; ctx.lineJoin = "round"; ctx.stroke(); }
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  for (const el of elementos) {
    ctx.save();
    let dx = 0, dy = 0, esc = 1, rot = 0, alfa = 1, relleno = el.color;
    if (el.anim === "pulso") esc = 1 + 0.12 * Math.sin(tau * Math.PI * 4);
    if (el.anim === "temblar") { dx = Math.sin(tau * 61) * 5; dy = Math.cos(tau * 47) * 5; rot = Math.sin(tau * 53) * 0.05; }
    if (el.anim === "rebote") dy = -Math.abs(Math.sin(tau * Math.PI * 2)) * 30;
    if (el.anim === "aparecer") { alfa = limitar(tau / 0.6, 0, 1); esc = 0.6 + 0.4 * alfa; }
    if (el.anim === "girar") rot = tau * Math.PI;
    if (el.anim === "arcoiris") relleno = `hsl(${(tau * 240) % 360} 95% 60%)`;
    ctx.globalAlpha = alfa; ctx.translate(el.x + dx, el.y + dy); ctx.rotate(rot); ctx.scale(esc, esc);
    ctx.font = fuenteDe(el); ctx.fillStyle = relleno;
    if (!el.emoji && el.grosor) { ctx.lineWidth = el.grosor; ctx.strokeStyle = el.borde; ctx.strokeText(el.txt, 0, 0); }
    ctx.fillText(el.txt, 0, 0);
    if (el === elegido && !ocupado) {
      const w = ctx.measureText(el.txt).width;
      ctx.setLineDash([8, 6]); ctx.lineWidth = 2 / esc; ctx.strokeStyle = color("--acento");
      ctx.strokeRect(-w / 2 - 8, -el.tam / 2 - 6, w + 16, el.tam + 12);
    }
    ctx.restore();
  }
  const marca = $("marca").value;
  if (marca) {
    const t = num("tamMarca"), [v, h] = $("posMarca").value.split("-");
    ctx.save(); ctx.globalAlpha = num("opacidad"); ctx.font = `700 ${t}px system-ui`;
    ctx.textAlign = h === "der" ? "right" : "left"; ctx.textBaseline = v === "ab" ? "bottom" : "top";
    const x = h === "der" ? 498 : 14, y = v === "ab" ? 498 : 14;
    ctx.lineWidth = t / 6; ctx.strokeStyle = "#000"; ctx.strokeText(marca, x, y);
    ctx.fillStyle = "#fff"; ctx.fillText(marca, x, y); ctx.restore();
  }
}

function bucle(ahora) {
  if (!ocupado) {
    if (!fuente) dibujar();
    else {
      let tau = (ahora / 1000) % Math.max(0.5, salida()), t = num("inicio");
      if (play) {
        tau = (ahora - play.t0) / 1000;
        if (tau >= play.dur) { detener(); tau = 0; }
        else {
          t = play.mapa(tau);
          if (fuente.tipo === "video") {
            const v = fuente.el;
            if (play.nativo) { if (v.paused) v.play().catch(() => {}); }
            else if (!v.seeking && Math.abs(v.currentTime - t) > 0.04) v.currentTime = limitar(t, 0, fuente.duracion - 0.01);
          }
          dibujarOnda(t);
        }
      }
      if (recorte) dibujarRecorte(imagenEn(t)); else dibujar(imagenPrevia(imagenEn(t), t), tau);
    }
  }
  requestAnimationFrame(bucle);
}

// arrastrar textos, emojis o la imagen
let arrastre = null;
const punto = e => { const r = lienzo.getBoundingClientRect(); return { x: (e.clientX - r.left) * 512 / r.width, y: (e.clientY - r.top) * 512 / r.height }; };
lienzo.onpointerdown = e => {
  if (recorte) return recorteAbajo(e);
  const p = punto(e);
  elegido = [...elementos].reverse().find(el => {
    ctx.font = fuenteDe(el);
    return Math.abs(p.x - el.x) <= ctx.measureText(el.txt).width / 2 + 8 && Math.abs(p.y - el.y) <= el.tam / 2 + 6;
  }) || null;
  if (elegido) mostrarElegido();
  arrastre = p; lienzo.setPointerCapture(e.pointerId);
};
lienzo.onpointermove = e => {
  if (recorte) return recorteMover(e);
  if (!arrastre) return;
  const p = punto(e), obj = elegido || mover;
  obj.x += p.x - arrastre.x; obj.y += p.y - arrastre.y; arrastre = p;
};
lienzo.onpointerup = () => {
  arrastre = null;
  if (recorte?.accion) { const fue = recorte.accion; recorte.accion = null; if (fue !== "mover") enfocar(); }
};
lienzo.onwheel = e => {
  e.preventDefault();
  if (recorte) return zoomRecorte(e);
  if (elegido) { elegido.tam = limitar(elegido.tam - e.deltaY / 10, 16, 300); $("tam").value = elegido.tam; refrescarSalidas(); }
  else { $("zoom").value = limitar(num("zoom") - e.deltaY / 1000, 0.3, 4); pintarZoom(); }
};
function pintarZoom() { $("zoomVal").textContent = num("zoom").toFixed(2) + "×"; }
function nuevoElemento(txt, emoji) {
  elegido = { txt, emoji, x: 256, y: emoji ? 256 : 440, tam: emoji ? 110 : num("tam"), color: $("color").value, borde: $("colorBorde").value,
    grosor: num("grosor"), letra: $("letra").value, anim: $("anim").value };
  elementos.push(elegido); mostrarElegido();
}
function mostrarElegido() {
  if (!elegido) return;
  $("tam").value = elegido.tam; $("color").value = elegido.color; $("colorBorde").value = elegido.borde;
  $("grosor").value = elegido.grosor; $("letra").value = elegido.letra; $("anim").value = elegido.anim;
  $("txt").value = elegido.emoji ? "" : elegido.txt; refrescarSalidas();
}
function autoRecorte() {
  if (!fuente) return;
  const c = new OffscreenCanvas(fuente.ancho, fuente.alto), x = c.getContext("2d");
  x.drawImage(imagenEn(num("inicio")), 0, 0);
  const d = x.getImageData(0, 0, fuente.ancho, fuente.alto).data;
  const oscura = (fila, col) => { const i = (fila * fuente.ancho + col) * 4; return d[i] + d[i + 1] + d[i + 2] < 60; };
  const filaNegra = f => { for (let c2 = 0; c2 < fuente.ancho; c2 += 4) if (!oscura(f, c2)) return false; return true; };
  const colNegra = c2 => { for (let f = 0; f < fuente.alto; f += 4) if (!oscura(f, c2)) return false; return true; };
  let ar = 0, ab = 0, iz = 0, de = 0;
  while (ar < fuente.alto * .45 && filaNegra(ar)) ar++;
  while (ab < fuente.alto * .45 && filaNegra(fuente.alto - 1 - ab)) ab++;
  while (iz < fuente.ancho * .45 && colNegra(iz)) iz++;
  while (de < fuente.ancho * .45 && colNegra(fuente.ancho - 1 - de)) de++;
  $("cArriba").value = Math.floor(ar / fuente.alto * 100); $("cAbajo").value = Math.floor(ab / fuente.alto * 100);
  $("cIzq").value = Math.floor(iz / fuente.ancho * 100); $("cDer").value = Math.floor(de / fuente.ancho * 100);
  refrescarSalidas(); aviso(ar + ab + iz + de ? "Franjas quitadas" : "No encontré franjas negras");
}

// ================= quitar fondo =================
const fondoActivo = () => $("quitarFondo").checked;
const opcionesFondo = () => ({ umbral: num("umbralFondo"), suave: num("suaveFondo"), borde: num("bordeFondo"), color: $("colorFondo").value });
let cacheFondo = { clave: null, lienzo: null, calculando: null };
function copiaDe(img) {
  const c = new OffscreenCanvas(fuente.ancho, fuente.alto);
  c.getContext("2d").drawImage(img, 0, 0, fuente.ancho, fuente.alto);
  return c;
}
const sinFondo = img => Fondo.aplicar(img, fuente.ancho, fuente.alto, opcionesFondo());
// vista previa pausada: calcula el cuadro sin fondo en segundo plano y lo guarda
function imagenPrevia(img, t) {
  if (!fondoActivo() || play) return img;
  if (fuente.tipo === "video" && (fuente.el.seeking || Math.abs(fuente.el.currentTime - t) > 0.05)) return img;
  const clave = t.toFixed(3) + JSON.stringify(opcionesFondo()) + fuente.ancho;
  if (cacheFondo.clave === clave) return cacheFondo.lienzo;
  if (!cacheFondo.calculando) {
    cacheFondo.calculando = clave;
    $("estadoFondo").textContent = Fondo.lista() ? "Quitando fondo…" : "Cargando la IA (solo la primera vez)…";
    sinFondo(copiaDe(img)).then(c => { cacheFondo = { clave, lienzo: c, calculando: null }; $("estadoFondo").textContent = `Fondo quitado (usando ${Fondo.motor()}). Ajusta la precisión si se ve raro.`; })
      .catch(e => { cacheFondo.calculando = null; $("quitarFondo").checked = false; $("estadoFondo").textContent = "No pude cargar la IA: " + e.message; });
  }
  return cacheFondo.lienzo && cacheFondo.clave?.startsWith(t.toFixed(3)) ? cacheFondo.lienzo : img;
}

// ================= recorte con el mouse =================
// El rectángulo se guarda en fracciones (0 a 1) del cuadro tal como se ve (ya girado o en espejo)
// y al aplicar se convierte a los bordes del video original.
function tamañoPantalla() { return giro % 2 ? [fuente.alto, fuente.ancho] : [fuente.ancho, fuente.alto]; }
function aPantalla(u, v) {          // punto del video (centrado, -0.5..0.5) al cuadro que se ve
  let x = espejo ? -u : u, y = v;
  for (let i = 0; i < giro; i++) [x, y] = [-y, x];
  return [x, y];
}
function aFuente(x, y) {            // al revés
  for (let i = 0; i < giro; i++) [x, y] = [y, -x];
  return [espejo ? -x : x, y];
}
function rectPantallaDesdeFuente() {
  const a = num("cIzq") / 100, b = num("cArriba") / 100, c = 1 - num("cDer") / 100, d = 1 - num("cAbajo") / 100;
  const pts = [[a, b], [c, b], [a, d], [c, d]].map(([u, v]) => aPantalla(u - .5, v - .5));
  const xs = pts.map(p => p[0] + .5), ys = pts.map(p => p[1] + .5);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// Vista del recorte, como en el iPhone: k = píxeles del lienzo por píxel del video y (cx, cy) = punto
// del cuadro (en fracciones) que queda al centro. Al soltar, la vista se acerca sola al recorte.
function geometria() {
  const [W, H] = tamañoPantalla(), v = recorte.vista;
  return { W, H, k: v.k, ox: 256 - v.cx * W * v.k, oy: 256 - v.cy * H * v.k };
}
function vistaPara(r) {
  const [W, H] = tamañoPantalla(), k0 = Math.min(480 / W, 480 / H);
  const k = limitar(Math.min(440 / (r.w * W), 440 / (r.h * H)), k0 * 0.9, k0 * 14);
  return { k, cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
}
function enfocar(inmediato) {
  if (!recorte) return;
  const destino = vistaPara(recorte.r);
  if (inmediato) { recorte.vista = destino; recorte.anim = null; }
  else recorte.anim = { desde: { ...recorte.vista }, hasta: destino, t0: performance.now() };
}
function avanzarVista() {
  const a = recorte.anim; if (!a) return;
  const t = Math.min(1, (performance.now() - a.t0) / 320), e = 1 - (1 - t) ** 3;
  // el zoom se interpola en escala logarítmica para que se sienta parejo
  recorte.vista = {
    k: Math.exp(Math.log(a.desde.k) + (Math.log(a.hasta.k) - Math.log(a.desde.k)) * e),
    cx: a.desde.cx + (a.hasta.cx - a.desde.cx) * e, cy: a.desde.cy + (a.hasta.cy - a.desde.cy) * e
  };
  if (t >= 1) recorte.anim = null;
}
function abrirRecorte() {
  if (!fuente) return aviso("Primero elige un archivo");
  detener();
  recorte = { r: rectPantallaDesdeFuente(), vista: null, anim: null, prop: null, accion: null, antes: ["cArriba", "cAbajo", "cIzq", "cDer"].map(id => $(id).value), llenarAntes: llenar };
  enfocar(true);
  $$("#proporciones button").forEach((x, i) => x.classList.toggle("activo", i === 0));
  $("llenar").checked = llenar;
  $("barraRecorte").hidden = false; document.body.classList.add("recortando"); $("recortar").classList.add("activo");
  elegido = null;
}
function cerrarRecorte(aplicar) {
  if (!recorte) return;
  if (aplicar) {
    const { x, y, w, h } = recorte.r;
    const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => aFuente(a - .5, b - .5));
    const us = pts.map(p => p[0] + .5), vs = pts.map(p => p[1] + .5);
    $("cIzq").value = (Math.min(...us) * 100).toFixed(1); $("cDer").value = ((1 - Math.max(...us)) * 100).toFixed(1);
    $("cArriba").value = (Math.min(...vs) * 100).toFixed(1); $("cAbajo").value = ((1 - Math.max(...vs)) * 100).toFixed(1);
    mover = { x: 0, y: 0 }; $("zoom").value = 1; pintarZoom();
    aviso("Recorte aplicado");
  } else {
    ["cArriba", "cAbajo", "cIzq", "cDer"].forEach((id, i) => $(id).value = recorte.antes[i]);
    llenar = recorte.llenarAntes;
  }
  recorte = null; refrescarSalidas();
  $("barraRecorte").hidden = true; document.body.classList.remove("recortando"); $("recortar").classList.remove("activo");
}
function dibujarRecorte(img) {
  avanzarVista();
  const { W, H, k, ox, oy } = geometria(), r = recorte.r;
  ctx.clearRect(0, 0, 512, 512);
  ctx.save(); ctx.translate(ox + W * k / 2, oy + H * k / 2); ctx.rotate(giro * Math.PI / 2); if (espejo) ctx.scale(-1, 1);
  ctx.filter = filtroCss();
  ctx.drawImage(img, -fuente.ancho * k / 2, -fuente.alto * k / 2, fuente.ancho * k, fuente.alto * k);
  ctx.restore();
  const x = ox + r.x * W * k, y = oy + r.y * H * k, w = r.w * W * k, h = r.h * H * k;
  ctx.fillStyle = recorte.accion ? "rgba(0,0,0,.45)" : "rgba(0,0,0,.7)"; ctx.beginPath(); ctx.rect(0, 0, 512, 512); ctx.rect(x, y, w, h); ctx.fill("evenodd");
  ctx.strokeStyle = recorte.accion ? "rgba(255,255,255,.6)" : "rgba(255,255,255,.18)"; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x + w * i / 3, y); ctx.lineTo(x + w * i / 3, y + h); ctx.moveTo(x, y + h * i / 3); ctx.lineTo(x + w, y + h * i / 3); ctx.stroke();
  }
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.lineCap = "square";
  const L = Math.min(26, w / 3, h / 3);
  ctx.beginPath();
  for (const [px, py, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    ctx.moveTo(px + sx * L, py); ctx.lineTo(px, py); ctx.lineTo(px, py + sy * L);
  }
  for (const [px, py, hor] of [[x + w / 2, y, 1], [x + w / 2, y + h, 1], [x, y + h / 2, 0], [x + w, y + h / 2, 0]]) {
    if (hor) { ctx.moveTo(px - L / 2, py); ctx.lineTo(px + L / 2, py); } else { ctx.moveTo(px, py - L / 2); ctx.lineTo(px, py + L / 2); }
  }
  ctx.stroke(); ctx.lineCap = "butt";
  ctx.font = "600 13px system-ui"; ctx.textAlign = "left"; ctx.textBaseline = "top";
  const etiqueta = `${Math.round(r.w * W)} × ${Math.round(r.h * H)}`;
  ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(x + 6, y + 6, ctx.measureText(etiqueta).width + 12, 22);
  ctx.fillStyle = "#fff"; ctx.fillText(etiqueta, x + 12, y + 10);
}
const ASAS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
function puntosAsa(x, y, w, h) {
  return [[x, y], [x + w / 2, y], [x + w, y], [x + w, y + h / 2], [x + w, y + h], [x + w / 2, y + h], [x, y + h], [x, y + h / 2]];
}
function recorteAbajo(e) {
  const p = punto(e), { W, H, k, ox, oy } = geometria(), r = recorte.r;
  const x = ox + r.x * W * k, y = oy + r.y * H * k, w = r.w * W * k, h = r.h * H * k;
  const i = puntosAsa(x, y, w, h).findIndex(([px, py]) => Math.abs(p.x - px) < 16 && Math.abs(p.y - py) < 16);
  if (i >= 0) recorte.accion = ASAS[i];
  else if (p.x > x && p.x < x + w && p.y > y && p.y < y + h) recorte.accion = "mover";
  else return;
  recorte.anim = null;
  recorte.inicio = { p, r: { ...r }, vista: { ...recorte.vista } };
  lienzo.setPointerCapture(e.pointerId);
}
function recorteMover(e) {
  const p = punto(e), { W, H, k, ox, oy } = geometria();
  if (!recorte.accion) {        // cambia el cursor según lo que hay debajo
    const r = recorte.r, x = ox + r.x * W * k, y = oy + r.y * H * k, w = r.w * W * k, h = r.h * H * k;
    const i = puntosAsa(x, y, w, h).findIndex(([px, py]) => Math.abs(p.x - px) < 16 && Math.abs(p.y - py) < 16);
    lienzo.style.cursor = i >= 0 ? ASAS[i] + "-resize" : p.x > x && p.x < x + w && p.y > y && p.y < y + h ? "move" : "default";
    return;
  }
  const dx = (p.x - recorte.inicio.p.x) / (W * k), dy = (p.y - recorte.inicio.p.y) / (H * k), a = recorte.inicio.r, MIN = 0.05;
  let { x, y, w, h } = a;
  if (recorte.accion === "mover") {
    // como en el iPhone: el marco se queda quieto y la imagen se mueve debajo
    x = limitar(a.x - dx, 0, 1 - a.w); y = limitar(a.y - dy, 0, 1 - a.h);
    recorte.vista.cx = recorte.inicio.vista.cx + (x - a.x); recorte.vista.cy = recorte.inicio.vista.cy + (y - a.y);
  } else {
    const acc = recorte.accion;
    if (acc.includes("w")) { x = limitar(a.x + dx, 0, a.x + a.w - MIN); w = a.x + a.w - x; }
    if (acc.includes("e")) w = limitar(a.w + dx, MIN, 1 - a.x);
    if (acc.includes("n")) { y = limitar(a.y + dy, 0, a.y + a.h - MIN); h = a.y + a.h - y; }
    if (acc.includes("s")) h = limitar(a.h + dy, MIN, 1 - a.y);
  }
  Object.assign(recorte.r, { x, y, w, h });
  if (recorte.accion !== "mover") ajustarProporcion(recorte.accion === "n" || recorte.accion === "s" ? "h" : "w");
}
// Rueda del mouse en el recorte: zoom a la imagen con el marco fijo en pantalla.
function zoomRecorte(e) {
  if (recorte.accion) return;
  avanzarVista(); recorte.anim = null;
  const { W, H, k, ox, oy } = geometria(), r = recorte.r;
  const caja = { x: ox + r.x * W * k, y: oy + r.y * H * k, w: r.w * W * k, h: r.h * H * k };
  const p = punto(e), k0 = Math.min(480 / W, 480 / H);
  let k2 = limitar(k * Math.exp(-e.deltaY / 400), k0 * 0.9, k0 * 14);
  // no dejar que el marco quede más grande que la imagen
  k2 = Math.max(k2, caja.w / W, caja.h / H);
  const fx = (p.x - ox) / (W * k), fy = (p.y - oy) / (H * k);      // punto bajo el cursor
  const ox2 = p.x - fx * W * k2, oy2 = p.y - fy * H * k2;
  let nx = (caja.x - ox2) / (W * k2), ny = (caja.y - oy2) / (H * k2);
  const nw = caja.w / (W * k2), nh = caja.h / (H * k2);
  nx = limitar(nx, 0, 1 - nw); ny = limitar(ny, 0, 1 - nh);
  Object.assign(r, { x: nx, y: ny, w: nw, h: nh });
  // ajusta la vista para que el marco siga exactamente en el mismo lugar
  recorte.vista = { k: k2, cx: (256 - caja.x) / (W * k2) + nx, cy: (256 - caja.y) / (H * k2) + ny };
  clearTimeout(zoomRecorte.t); zoomRecorte.t = setTimeout(() => enfocar(), 450);
}

// Con una proporción fija, corrige el otro lado y lo mantiene dentro del cuadro.
function ajustarProporcion(manda, centrar) {
  const p = recorte?.prop; if (!p) return;
  const [W, H] = tamañoPantalla(), r = recorte.r, acc = recorte.accion || "";
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (manda === "w") r.h = r.w * W / (H * p); else r.w = r.h * H * p / W;
  const escala = Math.min(1, 1 / r.w, 1 / r.h); r.w *= escala; r.h *= escala;
  if (centrar) { r.x = cx - r.w / 2; r.y = cy - r.h / 2; }
  else {
    if (acc.includes("n")) r.y = recorte.inicio.r.y + recorte.inicio.r.h - r.h;
    if (acc.includes("w")) r.x = recorte.inicio.r.x + recorte.inicio.r.w - r.w;
    if (acc === "e" || acc === "w") r.y = cy - r.h / 2;
    if (acc === "n" || acc === "s") r.x = cx - r.w / 2;
  }
  r.x = limitar(r.x, 0, 1 - r.w); r.y = limitar(r.y, 0, 1 - r.h);
}

// ================= audio =================
function ponerOrigen(o) {
  origen = o;
  $$("[data-origen]").forEach(b => b.classList.toggle("activo", b.dataset.origen === o));
  $("cajaAudio").hidden = o !== "otro";
  $("cajaDesde").hidden = o !== "otro" || fuente?.tipo !== "video";
  $("ayudaOrigen").textContent = { video: "Se usa el sonido del mismo tramo del video.", otro: "Usa el sonido de otro archivo.", nada: "El sticker no tendrá sonido." }[o];
}
function impulso(c) {
  const b = c.createBuffer(1, 48000 * 1.8, 48000), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  return b;
}
async function hacerAudio() {
  if (origen === "nada") return null;
  let entrada = origen === "otro" ? audioOtro : fuente?.audio;
  if (!entrada) throw new Error(origen === "otro" ? "Falta elegir el audio" : "Este archivo no trae audio");
  const ve = { ardilla: 1.45, grave: 0.75 }[efecto] || 1, rate = vel() * ve;
  const desde = origen === "otro" && fuente?.tipo === "video" ? num("audioDesde") : num("inicio");
  if (desde >= entrada.duration - 0.05) throw new Error("El audio empieza después de que termina el archivo");
  let fuenteDesde = desde;
  const usado = Math.min(largo(), entrada.duration - desde);
  if ($("reversa").checked) {
    const n = Math.floor(usado * entrada.sampleRate), ini = Math.floor(desde * entrada.sampleRate);
    const rev = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: entrada.sampleRate });
    const d = rev.getChannelData(0), o = entrada.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = o[ini + n - 1 - i] || 0;
    entrada = rev; fuenteDesde = 0;
  }
  const dur = Math.min(60, usado / rate);
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dur * 48000)), 48000);
  const src = off.createBufferSource(); src.buffer = entrada; src.playbackRate.value = rate;
  const g = off.createGain();
  const v = num("volumen"), sube = Math.min(num("entrada"), dur / 2), baja = Math.min(num("salida"), dur / 2);
  g.gain.setValueAtTime(sube ? 0 : v, 0);
  if (sube) g.gain.linearRampToValueAtTime(v, sube);
  if (baja) { g.gain.setValueAtTime(v, dur - baja); g.gain.linearRampToValueAtTime(0, dur); }
  const osc = f => { const o = off.createOscillator(); o.frequency.value = f; o.start(); return o; };
  let nodo = src;
  if (efecto === "radio" || efecto === "telefono") for (const [type, f] of efecto === "radio" ? [["highpass", 500], ["lowpass", 2800]] : [["highpass", 900], ["lowpass", 1800]]) {
    const fl = off.createBiquadFilter(); fl.type = type; fl.frequency.value = f; nodo.connect(fl); nodo = fl;
  }
  if (efecto === "robot") { const a = off.createGain(); a.gain.value = 0; osc(50).connect(a.gain); src.connect(a); nodo = a; }
  if (efecto === "alien") {
    const d = off.createDelay(); d.delayTime.value = 0.008;
    const p = off.createGain(); p.gain.value = 0.004; osc(9).connect(p); p.connect(d.delayTime); src.connect(d); nodo = d;
  }
  if (efecto === "eco") {
    const r = off.createDelay(), f = off.createGain(); r.delayTime.value = 0.22; f.gain.value = 0.4;
    nodo.connect(r); r.connect(f); f.connect(r); r.connect(g);
  }
  if (efecto === "cueva") { const c = off.createConvolver(); c.buffer = impulso(off); const m = off.createGain(); m.gain.value = 0.8; nodo.connect(c); c.connect(m); m.connect(g); }
  if (efecto === "distorsion") {
    const w = off.createWaveShaper(), k = 40, curva = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curva[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    w.curve = curva; nodo.connect(w); nodo = w;
  }
  nodo.connect(g); g.connect(off.destination);
  src.start(0, fuenteDesde);
  const r = await off.startRendering();
  const d = r.getChannelData(0);
  let pico = 0; for (const x of d) pico = Math.max(pico, Math.abs(x));
  const objetivo = $("normalizar").checked ? 0.95 : Math.min(1, pico);
  if (pico > 0 && (pico > 1 || $("normalizar").checked)) for (let i = 0; i < d.length; i++) d[i] *= objetivo / pico;
  return r;
}

// ================= reproducción =================
function marcar(boton) {
  const texto = boton.textContent;
  boton.textContent = "■ Detener"; boton.classList.add("sonando");
  return { boton, texto };
}
function detener() {
  if (!play) return;
  const { ac, boton, texto } = play;
  ac?.close(); play = null;
  boton.textContent = texto; boton.classList.remove("sonando");
  if (fuente?.tipo === "video") fuente.el.pause();
  dibujarOnda(); irAlInicio();
}
async function reproducir(boton, modo) {
  const repetido = play?.boton === boton;
  detener();
  if (repetido || !fuente) return;
  try {
    let buffer = null, desde = num("inicio"), hasta = num("fin"), m = t => t, nativo = true, dur;
    if (modo === "previa" || modo === "audio") {
      buffer = await hacerAudio();
      if (modo === "audio" && !buffer) return estado("Está en \"Sin sonido\".");
      m = mapa; dur = salida(); nativo = vel() === 1 && !$("reversa").checked;
    } else {
      if (modo === "final") desde = Math.max(desde, hasta - 2);
      buffer = origen === "otro" && fuente.tipo !== "video" ? audioOtro : fuente.audio;
      m = t => desde + t; dur = hasta - desde;
    }
    const ac = buffer ? new AudioContext() : null;
    if (ac) {
      const s = ac.createBufferSource(); s.buffer = buffer; s.connect(ac.destination);
      if (modo === "previa" || modo === "audio") s.start(); else s.start(0, desde, dur);
    }
    if (fuente.tipo === "video") { fuente.el.currentTime = m(0); if (nativo) await fuente.el.play().catch(() => {}); }
    play = { ac, mapa: m, dur, nativo, t0: performance.now(), ...marcar(boton) };
  } catch (e) { estado("Error: " + e.message); }
}

// ================= exportar =================
function buscar(v, t) {
  return new Promise(ok => {
    if (Math.abs(v.currentTime - t) < 0.001 && !v.seeking) return ok();
    v.addEventListener("seeked", ok, { once: true }); v.currentTime = t;
  });
}
// Crea el WebP final. Primero mide con una muestra de cuadros qué calidad cabe en el peso máximo
// (así casi siempre basta una sola pasada) y luego comprime varios cuadros a la vez.
async function hacerSticker(exif) {
  const animado = fuente.tipo !== "imagen" || elementos.some(e => e.anim);
  const dur = salida(), base = fpsBase(), tope = num("pesoMax") * 1024;
  const pasos = ($("mantenerFps").checked
    ? [[1, .9], [1, .8], [1, .7], [1, .6], [1, .5], [1, .4], [1, .3], [1, .22], [1, .15], [1, .1], [1, .06], [1, .03], [.75, .03], [.5, .03], [.33, .03], [.2, .02]]
    : [[1, .9], [1, .8], [1, .7], [1, .6], [.8, .55], [.8, .45], [.66, .4], [.66, .3], [.5, .3], [.5, .2], [.4, .15], [.33, .1], [.25, .06], [.2, .03]])
    .map(([f, q]) => { const fps = animado ? Math.max(3, Math.round(base * f * 100) / 100) : 1; return { fps, q, n: animado ? Math.max(1, Math.round(dur * fps)) : 1 }; });

  const cuadroEn = async tau => {
    const t = mapa(tau);
    if (fuente.tipo === "video") await buscar(fuente.el, limitar(t, 0, fuente.duracion - 0.01));
    dibujar(fondoActivo() ? await sinFondo(copiaDe(imagenEn(t))) : imagenEn(t), tau);
  };
  if (fondoActivo()) { estado("Cargando la IA para quitar el fondo…"); await Fondo.cargar(); }

  // 1) muestra: unos cuadros repartidos en todo el tramo
  estado("Calculando la mejor calidad…");
  const nMuestra = Math.min(pasos[0].n, 12), muestra = [];
  for (let i = 0; i < nMuestra; i++) {
    await cuadroEn(nMuestra === 1 ? 0 : (i + 0.5) / nMuestra * dur);
    muestra.push(await createImageBitmap(lienzo));
  }
  const tmp = new OffscreenCanvas(512, 512), tctx = tmp.getContext("2d"), medidas = {};
  const promedio = async q => {
    if (medidas[q]) return medidas[q];
    let total = 0;
    for (const bm of muestra) { tctx.clearRect(0, 0, 512, 512); tctx.drawImage(bm, 0, 0); total += (await tmp.convertToBlob({ type: "image/webp", quality: q })).size; }
    return (medidas[q] = total / muestra.length);
  };
  // el peso baja conforme avanzan los pasos, así que se busca por mitades el primero que cabe
  const cabe = async i => (await promedio(pasos[i].q) + 40) * pasos[i].n + 200 <= tope * 0.92;
  let lo = 0, hi = pasos.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (await cabe(m)) hi = m; else lo = m + 1; }
  const i0 = lo;
  muestra.forEach(bm => bm.close());

  // 2) pasada completa; si por mala suerte se pasa, baja un escalón y repite
  const PASADO = new Error("pasado");
  for (let i = i0; i < pasos.length; i++) {
    const { fps, q, n } = pasos[i];
    estado(`Creando sticker (${Math.round(fps)} fps, ${n} cuadros, calidad ${Math.round(q * 100)}%)…`);
    const cuadros = new Array(n), pendientes = new Set();
    let bytes = 0, listos = 0, pasado = false;
    // dibuja un cuadro y lo manda a comprimir; toBlob copia el lienzo al instante,
    // así que se puede dibujar el siguiente mientras se comprime este
    const t0 = performance.now();
    const comprimir = (img, j) => {
      // con fondo quitado: se copia el cuadro al instante y la IA trabaja en orden mientras sigue leyendo
      const listo = fondoActivo()
        ? sinFondo(copiaDe(img)).then(c => { dibujar(c, j / fps); return new Promise(ok => lienzo.toBlob(ok, "image/webp", q)); })
        : (dibujar(img, j / fps), new Promise(ok => lienzo.toBlob(ok, "image/webp", q)));
      const p = listo.then(async blob => {
        cuadros[j] = new Uint8Array(await blob.arrayBuffer()); bytes += cuadros[j].length;
        if (bytes > tope) pasado = true;
        $("progreso").value = 0.15 + 0.85 * (++listos) / n;
        if (fondoActivo() && listos % 5 === 0) {
          const resta = (performance.now() - t0) / listos * (n - listos) / 1000;
          estado(`Quitando fondo y creando sticker: ${listos}/${n} cuadros · faltan ~${Math.ceil(resta)} s`);
        }
        pendientes.delete(p);
      });
      pendientes.add(p);
    };
    const esperar = async () => {
      while (pendientes.size >= 6) await Promise.race(pendientes);
      if (pasado) throw PASADO;
    };
    let hecho = false;
    if (fuente.tipo === "video" && fuente.archivo && !fuente.sinRapido) {
      try {
        const tiempos = Array.from({ length: n }, (_, j) => ({ j, t: limitar(mapa(j / fps), 0, fuente.duracion - 0.01) }));
        await decodificarEn(fuente, tiempos, comprimir, esperar);
        hecho = true;
      } catch (e) {
        await Promise.all(pendientes);
        if (e === PASADO) continue;
        console.info("Decodificación rápida no disponible, uso el método normal:", e.message);
        fuente.sinRapido = true; bytes = 0; listos = 0; pasado = false;
      }
    }
    if (!hecho) {
      for (let j = 0; j < n && !pasado; j++) {
        const t = mapa(j / fps);
        if (fuente.tipo === "video") await buscar(fuente.el, limitar(t, 0, fuente.duracion - 0.01));
        comprimir(imagenEn(t), j);
        try { await esperar(); } catch { break; }
      }
    }
    await Promise.all(pendientes);
    if (pasado) continue;
    const salidaBytes = armarWebp(cuadros, 512, Math.round(1000 / fps), exif);
    if (salidaBytes.length <= tope) return { webp: new Blob([salidaBytes], { type: "image/webp" }), animado: n > 1 };
  }
  throw new Error("Pesa demasiado, acorta el tramo o sube el peso máximo");
}
function enlace(blob, nombre) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre;
  a.textContent = `⬇ ${nombre} (${Math.round(blob.size / 1024)} KB)`;
  return a;
}
function boton(texto, clase, accion) {
  const b = document.createElement("button"); b.textContent = texto; if (clase) b.className = clase; b.onclick = accion; return b;
}
function piezas(s) {
  const img = document.createElement("img"); img.src = URL.createObjectURL(s.webp);
  const lista = [img, boton("Enviar a WhatsApp", "envio", e => enviar(s, e.currentTarget))];
  if (s.ogg) { const p = document.createElement("audio"); p.controls = true; p.src = URL.createObjectURL(s.ogg); lista.push(p); }
  lista.push(enlace(s.webp, "sticker.webp"));
  if (s.ogg) lista.push(enlace(s.ogg, "sticker.ogg"));
  return lista;
}
async function crear() {
  if (recorte) cerrarRecorte(true);
  if (!fuente) return estado("Primero elige un archivo.");
  if (ocupado) return;
  detener(); ocupado = true; $("crear").disabled = true; $("resultado").replaceChildren(); $("progreso").value = 0;
  try {
    if (fuente.tipo === "video") fuente.el.pause();
    estado("Preparando audio…");
    const buffer = await hacerAudio();
    const ogg = buffer ? await aOgg(buffer) : null;
    const oggBytes = ogg ? new Uint8Array(await ogg.arrayBuffer()) : null;
    $("progreso").value = 0.15;
    const exif = exifWhatsApp(await metaSticker({ nombre: $("paquete").value.trim(), autor: $("autor").value.trim(), oggBytes }));
    const { webp, animado } = await hacerSticker(exif);
    ultimo = { webp, ogg, animado, segundos: buffer ? Math.max(1, Math.round(buffer.duration)) : 0, fecha: Date.now() };
    $("resultado").append(...piezas(ultimo));
    ultimo.id = await tienda("readwrite", s => s.add({ ...ultimo }));
    await listar(); estado("¡Listo! Ya puedes enviarlo.");
    if ($("autoEnviar").checked && esExtension) enviarAuto = true;
  } catch (e) { estado("Error: " + e.message); }
  ocupado = false; $("crear").disabled = false; $("progreso").value = 0; irAlInicio();
  if (enviarAuto) { enviarAuto = false; const b = $("resultado").querySelector(".envio"); if (b) await enviar(ultimo, b); }
}

// ================= WhatsApp =================
async function aB64(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function pestañaWa() { return esExtension ? (await chrome.tabs.query({ url: URL_WA + "*" }))[0] : null; }
function aWa(tab, msg) {
  return new Promise(ok => chrome.tabs.sendMessage(tab.id, { mss: true, ...msg }, r => {
    if (chrome.runtime.lastError) ok({ sinPuente: true, error: "Recarga la pestaña de WhatsApp Web para conectar la extensión" });
    else ok(r || { error: "Sin respuesta de WhatsApp Web" });
  }));
}
async function enviar(s, b) {
  if (!esExtension) return aviso("Para enviar, abre el editor desde el ícono de la extensión");
  const tab = await pestañaWa();
  if (!tab) { await chrome.tabs.create({ url: URL_WA, active: false }); return aviso("Abrí WhatsApp Web. Entra a un chat y vuelve a darle Enviar"); }
  const texto = b.textContent; b.disabled = true; b.textContent = "Enviando…";
  try {
    const r = await aWa(tab, { tipo: "enviar", destino: $("destino").value, webp: await aB64(s.webp), ogg: s.ogg ? await aB64(s.ogg) : null, segundos: s.segundos, animado: s.animado });
    if (r.error) throw new Error(r.error);
    aviso(`Enviado a ${r.chat}${r.conSonido ? " con sonido 🔊" : ""}`);
    estado(`Enviado a ${r.chat}.`);
  } catch (e) { estado("No se envió: " + e.message); aviso(e.message); }
  b.disabled = false; b.textContent = texto;
}
async function revisarWa() {
  const b = $("waBtn"), t = b.querySelector("span");
  const poner = (clase, txt, title) => { b.className = "wa " + clase; t.textContent = txt; b.title = title || txt; };
  if (!esExtension) return poner("mal", "Sin conexión", "Abre el editor desde el ícono de la extensión");
  try {
    const tab = await pestañaWa();
    if (!tab) return poner("", "Abrir WhatsApp", "Clic para abrir WhatsApp Web");
    const r = await aWa(tab, { tipo: "estado" });
    if (r.sinPuente) return poner("mal", "Recarga WhatsApp", r.error);
    if (!r.listo) return poner("medio", "WhatsApp cargando…");
    poner("listo", r.chat ? `Chat: ${r.chat}` : "Listo · abre un chat");
  } catch { poner("mal", "WhatsApp sin respuesta"); }
}
$("waBtn").onclick = async () => {
  if (!esExtension) return aviso("Abre el editor desde el ícono de la extensión");
  const tab = await pestañaWa();
  if (!tab) return chrome.tabs.create({ url: URL_WA });
  if ($("waBtn").classList.contains("mal")) await chrome.tabs.reload(tab.id);
  await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true });
};

// buscador de chats
let chats = [];
const normal = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function recientes() { try { return JSON.parse(localStorage.getItem("chatsRecientes") || "[]"); } catch { return []; } }
function construirRecientes() {
  $("recientesChats").replaceChildren(...recientes().map(c => Object.assign(document.createElement("option"), { value: "chat:" + c.id, textContent: (c.grupo ? "👥 " : "👤 ") + c.nombre })));
  $("recientesChats").hidden = !recientes().length;
}
function pintarChats() {
  const q = normal($("filtroChat").value);
  const lista = chats.filter(c => normal(c.nombre).includes(q)).slice(0, 60);
  if (!lista.length) return $("listaChats").replaceChildren(Object.assign(document.createElement("small"), { textContent: chats.length ? "Sin resultados." : "Cargando chats…" }));
  $("listaChats").replaceChildren(...lista.map(c => boton((c.grupo ? "👥 " : "👤 ") + c.nombre, "", () => elegirChat(c))));
}
async function abrirBuscador() {
  $("buscarChat").hidden = false; $("filtroChat").value = ""; chats = []; pintarChats(); $("filtroChat").focus();
  if (!esExtension) return $("listaChats").replaceChildren(Object.assign(document.createElement("small"), { textContent: "Abre el editor desde el ícono de la extensión." }));
  const tab = await pestañaWa();
  if (!tab) return $("listaChats").replaceChildren(Object.assign(document.createElement("small"), { textContent: "Abre WhatsApp Web para ver tus chats." }));
  const r = await aWa(tab, { tipo: "chats" });
  if (r.error) return $("listaChats").replaceChildren(Object.assign(document.createElement("small"), { textContent: r.error }));
  chats = r.chats; pintarChats();
}
function elegirChat(c) {
  localStorage.setItem("chatsRecientes", JSON.stringify([c, ...recientes().filter(x => x.id !== c.id)].slice(0, 6)));
  construirRecientes(); $("destino").value = "chat:" + c.id; $("buscarChat").hidden = true; guardar();
  aviso(`Se enviará a ${c.nombre}`);
}
$("destino").addEventListener("change", () => {
  if ($("destino").value === "buscar") { $("destino").value = $("destino").dataset.antes || "abierto"; abrirBuscador(); }
  else { $("buscarChat").hidden = true; $("destino").dataset.antes = $("destino").value; }
});
$("destino").addEventListener("focus", () => { if ($("destino").value !== "buscar") $("destino").dataset.antes = $("destino").value; });
$("filtroChat").addEventListener("input", pintarChats);
$("filtroChat").addEventListener("keydown", e => { if (e.key === "Escape") $("buscarChat").hidden = true; if (e.key === "Enter") $("listaChats").querySelector("button")?.click(); });

// ================= mis stickers =================
const bd = new Promise((ok, mal) => {
  const r = indexedDB.open("studio", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("stickers", { keyPath: "id", autoIncrement: true });
  r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
});
async function tienda(modo, f) {
  const tx = (await bd).transaction("stickers", modo);
  const r = f(tx.objectStore("stickers"));
  return new Promise((ok, mal) => { tx.oncomplete = () => ok(r.result); tx.onerror = () => mal(tx.error); });
}
async function listar() {
  const todos = await tienda("readonly", s => s.getAll());
  $("cuenta").textContent = todos.length;
  if (!todos.length) return $("lista").replaceChildren(Object.assign(document.createElement("p"), { className: "vacio", textContent: "Todavía no has creado stickers." }));
  $("lista").replaceChildren(...todos.reverse().map(s => {
    const art = document.createElement("article");
    art.append(...piezas(s), boton("Eliminar", "peligro", async () => { await tienda("readwrite", st => st.delete(s.id)); listar(); }));
    return art;
  }));
}

// ================= interfaz =================
function rejilla(cont, items, clave, actual, alElegir) {
  for (const [id, txt] of items) {
    const b = document.createElement("button"); b.textContent = txt; b.dataset[clave] = id; b.classList.toggle("activo", id === actual);
    b.onclick = () => alElegir(id); $(cont).append(b);
  }
}
rejilla("efectos", [["normal", "Normal"], ["ardilla", "🐿 Ardilla"], ["grave", "👹 Grave"], ["robot", "🤖 Robot"], ["eco", "📣 Eco"], ["radio", "📻 Radio"], ["cueva", "🦇 Cueva"], ["alien", "👽 Alien"], ["telefono", "☎ Teléfono"], ["distorsion", "🔥 Saturado"]],
  "efecto", efecto, id => { efecto = id; $$("[data-efecto]").forEach(x => x.classList.toggle("activo", x.dataset.efecto === id)); });
function ponerForma(id) { forma = id; $$("[data-forma]").forEach(x => x.classList.toggle("activo", x.dataset.forma === id)); }
rejilla("formas", [["cuadrado", "▢ Cuadro"], ["redondo", "▢ Redondo"], ["circulo", "● Círculo"], ["corazon", "♥ Corazón"], ["estrella", "★ Estrella"], ["hexagono", "⬢ Hexágono"], ["burbuja", "💬 Burbuja"]], "forma", forma, ponerForma);
function ponerFiltro(id) { filtro = id; $$("[data-filtro]").forEach(x => x.classList.toggle("activo", x.dataset.filtro === id)); }
rejilla("filtros", [["none", "Ninguno"], ["grayscale(1)", "B y N"], ["sepia(1)", "Sepia"], ["saturate(2.5) contrast(1.3)", "Vivo"], ["invert(1)", "Invertir"], ["blur(4px)", "Borroso"], ["saturate(6) contrast(2.2) brightness(1.1)", "Frito"], ["sepia(.6) hue-rotate(-30deg) saturate(1.6)", "Retro"]], "filtro", filtro, ponerFiltro);
for (const s of [10, 20, 30, 40, 50, 60]) {
  const b = boton(s + " s", s === maximo ? "activo" : "", () => {
    maximo = s; $$("#maximos button").forEach(x => x.classList.toggle("activo", x === b));
    $("fin").value = Math.min(total(), num("inicio") + s * vel()); tramo();
  });
  $("maximos").append(b);
}
for (const e of "😂 🤣 😎 😭 😡 🥺 😱 🤔 🙄 😴 🤡 💀 🔥 💯 ❤️ 💔 👍 👎 👀 🙏 🎉 ✨ 💩 🐱 🐶 🗿 🤯 😈 👑 💸 🚀 ⚡ 🍕 🎵".split(" ")) {
  const b = boton(e, "", () => nuevoElemento(e, true)); $("listaEmojis").append(b);
}

function pestaña(t) {
  $$("[data-tab]").forEach(b => b.classList.toggle("activo", b.dataset.tab === t));
  $("tab-sonido").hidden = t !== "sonido"; $("tab-editar").hidden = t !== "editar";
}
function herramienta(id, forzar) {
  pestaña("editar");
  const panel = document.querySelector(`[data-panel="${id}"]`);
  const abrir = forzar || panel.hidden;
  $$("[data-panel]").forEach(p => p.hidden = !(abrir && p === panel));
  $$("[data-herr]").forEach(b => { const on = abrir && b.dataset.herr === id; b.classList.toggle("activo", on); b.querySelector("i").textContent = on ? "−" : "+"; });
  $$("[data-sec]").forEach(b => b.classList.toggle("activo", abrir && b.dataset.sec === id));
}
$$("[data-tab]").forEach(b => b.onclick = () => { pestaña(b.dataset.tab); $$("[data-sec]").forEach(x => x.classList.remove("activo")); });
$$("[data-herr]").forEach(b => b.onclick = () => herramienta(b.dataset.herr));
$$("[data-sec]").forEach(b => b.onclick = () => herramienta(b.dataset.sec, true));
$$("[data-vista]").forEach(b => b.onclick = () => {
  detener(); $$("[data-vista]").forEach(x => x.classList.toggle("activo", x === b));
  $$("main[id^=vista-]").forEach(m => m.hidden = m.id !== "vista-" + b.dataset.vista);
});
$$("[data-origen]").forEach(b => b.onclick = () => { detener(); ponerOrigen(b.dataset.origen); tramo(); });
$$("[data-paso]").forEach(b => b.onclick = () => { const [id, d] = b.dataset.paso.split(","); $(id).value = num(id) + Number(d); tramo(id); });
$("inicio").onchange = () => tramo("inicio");
$("fin").onchange = () => tramo("fin");
$("velocidad").onchange = () => { detener(); tramo(); };
$("reversa").onchange = () => detener();

// valores junto a cada deslizador
const formato = { umbralFondo: v => Math.round(v * 100) + "%", suaveFondo: v => Math.round(v * 100) + "%", bordeFondo: v => v + " px", volumen: v => Math.round(v * 100) + "%", entrada: v => (+v).toFixed(1) + " s", salida: v => (+v).toFixed(1) + " s", opacidad: v => Math.round(v * 100) + "%",
  brillo: v => v + "%", contraste: v => v + "%", saturacion: v => v + "%", tono: v => v + "°" };
function refrescarSalidas() {
  $$(".deslizador").forEach(l => { const r = l.querySelector("input"), o = l.querySelector("output"); o.textContent = (formato[r.id] || (v => v))(r.value); });
}
$$(".deslizador input").forEach(r => r.addEventListener("input", refrescarSalidas));

$("previa").onclick = e => reproducir(e.currentTarget, "previa");
$("verVideo").onclick = e => reproducir(e.currentTarget, "video");
$("verFinal").onclick = e => reproducir(e.currentTarget, "final");
$("oir").onclick = e => reproducir(e.currentTarget, "audio");
$("crear").onclick = crear;
$("agregar").onclick = () => { if ($("txt").value.trim()) nuevoElemento($("txt").value, false); else aviso("Escribe algo primero"); };
$("duplicar").onclick = () => { if (!elegido) return aviso("Selecciona un texto o emoji"); const c = { ...elegido, x: elegido.x + 20, y: elegido.y + 20 }; elementos.push(c); elegido = c; };
$("borrar").onclick = () => { elementos = elementos.filter(e => e !== elegido); elegido = null; };
$("txt").oninput = () => { if (elegido && !elegido.emoji) elegido.txt = $("txt").value; };
for (const [id, campo, n] of [["tam", "tam", 1], ["grosor", "grosor", 1], ["color", "color"], ["colorBorde", "borde"], ["letra", "letra"], ["anim", "anim"]])
  $(id).addEventListener("input", () => { if (elegido) elegido[campo] = n ? num(id) : $(id).value; });
$("zoom").oninput = pintarZoom;
$("girar").onclick = () => { giro = (giro + 1) % 4; };
$("espejo").onclick = e => { espejo = !espejo; e.currentTarget.classList.toggle("activo", espejo); };
$("centrar").onclick = centrar;
$("recortar").onclick = () => recorte ? cerrarRecorte(false) : abrirRecorte();
$("abrirRecorte").onclick = abrirRecorte;
$("recAplicar").onclick = () => cerrarRecorte(true);
$("recCancelar").onclick = () => cerrarRecorte(false);
$("recReset").onclick = () => { if (recorte) { Object.assign(recorte.r, { x: 0, y: 0, w: 1, h: 1 }); ajustarProporcion("w", true); enfocar(); } };
$("recAuto").onclick = () => { autoRecorte(); if (recorte) { recorte.r = rectPantallaDesdeFuente(); enfocar(); } };
$("llenar").onchange = e => { llenar = e.target.checked; };
$("quitarFondo").onchange = e => { if (e.target.checked) { detener(); Fondo.cargar().catch(() => {}); } };
for (const [id, txt] of [["libre", "Libre"], ["1", "1:1"], ["0.5625", "9:16"], ["1.7778", "16:9"], ["0.75", "3:4"], ["1.3333", "4:3"]]) {
  const b = boton(txt, id === "libre" ? "activo" : "", () => {
    $$("#proporciones button").forEach(x => x.classList.toggle("activo", x === b));
    if (recorte) { recorte.prop = id === "libre" ? null : Number(id); ajustarProporcion("w", true); enfocar(); }
  });
  $("proporciones").append(b);
}
$("autoRecorte").onclick = autoRecorte;
$("reiniciar").onclick = reiniciar;
$("quitar").onclick = quitar;
$("cambiar").onclick = () => $("archivo").click();
$("tema").onclick = () => { document.body.classList.toggle("claro"); guardar(); dibujarOnda(); };
$("pegar").onclick = async () => {
  try {
    for (const item of await navigator.clipboard.read()) {
      const tipo = item.types.find(t => t.startsWith("image/"));
      if (tipo) return cargar(new File([await item.getType(tipo)], "imagen pegada", { type: tipo }));
    }
    aviso("No hay imagen en el portapapeles");
  } catch { aviso("No pude leer el portapapeles, usa Ctrl+V"); }
};
$("archivo").onchange = e => cargar(e.target.files[0]);
$("audio").onchange = e => e.target.files[0] && cargarAudio(e.target.files[0]);
document.addEventListener("paste", e => { const f = e.clipboardData.files[0]; if (f) cargar(f); });
document.addEventListener("dragover", e => { e.preventDefault(); $("zona").classList.add("encima"); });
document.addEventListener("dragleave", () => $("zona").classList.remove("encima"));
document.addEventListener("drop", e => { e.preventDefault(); $("zona").classList.remove("encima"); cargar(e.dataTransfer.files[0]); });
document.addEventListener("keydown", e => {
  const escribiendo = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && document.activeElement.type !== "range" && document.activeElement.type !== "checkbox";
  if (recorte && e.key === "Escape") return cerrarRecorte(false);
  const enTexto = /INPUT|TEXTAREA/.test(document.activeElement?.tagName) && /text|search|url|number/.test(document.activeElement.type);
  if (e.ctrlKey && !enTexto && !recorte && $("vista-crear").hidden === false) {
    if (e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); return deshacer(); }
    if (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) { e.preventDefault(); return rehacer(); }
  }
  if (recorte && e.key === "Enter" && !e.ctrlKey) { e.preventDefault(); return cerrarRecorte(true); }
  if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); crear(); }
  else if (escribiendo) return;
  else if ($("vista-crear").hidden) return;
  else if (e.code === "Space" && fuente) { e.preventDefault(); $("previa").click(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && elegido) { $("borrar").click(); }
});

// ================= deshacer y rehacer =================
const CAMPOS_HIST = ["umbralFondo", "suaveFondo", "bordeFondo", "colorFondo", "zoom", "cArriba", "cAbajo", "cIzq", "cDer", "bordeSticker", "colorSticker", "brillo", "contraste", "saturacion", "tono",
  "marca", "posMarca", "tamMarca", "opacidad", "volumen", "entrada", "salida", "velocidad", "inicio", "fin", "audioDesde"];
const CASILLAS_HIST = ["reversa", "normalizar", "quitarFondo"];
let hist = [], futuro = [], restaurando = false;
function estadoEdicion() {
  return JSON.stringify({ el: elementos, mover, giro, espejo, llenar, forma, filtro, efecto, origen, maximo,
    v: CAMPOS_HIST.map(id => $(id).value), c: CASILLAS_HIST.map(id => $(id).checked) });
}
function pintarHist() { $("deshacer").disabled = hist.length < 2; $("rehacer").disabled = !futuro.length; }
function registrar() {
  if (restaurando || !fuente || recorte) return;
  const e = estadoEdicion();
  if (hist.at(-1) === e) return;
  hist.push(e); if (hist.length > 100) hist.shift();
  futuro = []; pintarHist();
}
function reiniciarHist() { hist = fuente ? [estadoEdicion()] : []; futuro = []; pintarHist(); }
function aplicarEstado(json) {
  restaurando = true;
  const e = JSON.parse(json);
  elementos = e.el; elegido = null; mover = e.mover; giro = e.giro; espejo = e.espejo; llenar = e.llenar;
  $("llenar").checked = llenar; $("espejo").classList.toggle("activo", espejo);
  ponerForma(e.forma); ponerFiltro(e.filtro);
  efecto = e.efecto; $$("[data-efecto]").forEach(x => x.classList.toggle("activo", x.dataset.efecto === efecto));
  maximo = e.maximo; $$("#maximos button").forEach(x => x.classList.toggle("activo", x.textContent === maximo + " s"));
  ponerOrigen(e.origen);
  CAMPOS_HIST.forEach((id, i) => $(id).value = e.v[i]);
  CASILLAS_HIST.forEach((id, i) => $(id).checked = e.c[i]);
  detener(); refrescarSalidas(); pintarZoom(); tramo();
  restaurando = false; pintarHist();
}
function deshacer() { if (hist.length < 2) return; futuro.push(hist.pop()); aplicarEstado(hist.at(-1)); aviso("Deshecho"); }
function rehacer() { if (!futuro.length) return; const e = futuro.pop(); hist.push(e); aplicarEstado(e); aviso("Rehecho"); }
const registrarLuego = () => setTimeout(registrar, 0);
["change", "pointerup", "click"].forEach(ev => document.addEventListener(ev, registrarLuego));
let pausaHist;
["input", "wheel"].forEach(ev => document.addEventListener(ev, () => { clearTimeout(pausaHist); pausaHist = setTimeout(registrar, 600); }, { passive: true }));
$("deshacer").onclick = deshacer;
$("rehacer").onclick = rehacer;

// ajustes que se recuerdan
const guardables = ["fps", "mantenerFps", "autoEnviar", "pesoMax", "marca", "paquete", "autor", "destino"];
function guardar() {
  try {
    const a = Object.fromEntries(guardables.map(id => [id, $(id).type === "checkbox" ? $(id).checked : $(id).value]));
    a.version = 3;
    a.claro = document.body.classList.contains("claro");
    localStorage.setItem("ajustes", JSON.stringify(a));
  } catch {}
}
construirRecientes();
try {
  const a = JSON.parse(localStorage.getItem("ajustes") || "{}");
  if (a.version !== 3) delete a.fps;  // las versiones anteriores guardaban 15 fps por defecto
  for (const id of guardables) if (a[id] != null) { if ($(id).type === "checkbox") $(id).checked = a[id]; else $(id).value = a[id]; }
  document.body.classList.toggle("claro", !!a.claro);
} catch {}
guardables.forEach(id => $(id).addEventListener("change", () => { guardar(); tramo(); }));

if (!$("destino").value) $("destino").value = "abierto";
refrescarSalidas(); pintarZoom(); ponerOrigen("video"); tramo(); listar(); revisarWa(); pintarHist();
setInterval(revisarWa, 3000);
requestAnimationFrame(bucle);
