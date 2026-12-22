// Armado de stickers WebP (animados o fijos) y audio Ogg/Opus en el formato de WhatsApp.
// El bloque EXIF y la configuración de Opus siguen a whatsapp-audio-stickers (MIT, ver LICENCIAS.txt).
const te = new TextEncoder();
const ascii = s => te.encode(s);
const le = (v, n) => Uint8Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** i) & 255);
function unir(partes) {
  const out = new Uint8Array(partes.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}
const chunk = (id, datos) => unir([ascii(id), le(datos.length, 4), datos, new Uint8Array(datos.length & 1)]);

// Saca los datos de imagen (ALPH/VP8/VP8L) de un WebP simple que hizo el navegador.
function datosDeImagen(webp) {
  const v = new DataView(webp.buffer, webp.byteOffset);
  const partes = [];
  let alfa = false;
  for (let o = 12; o + 8 <= webp.length;) {
    const id = String.fromCharCode(...webp.subarray(o, o + 4));
    const n = v.getUint32(o + 4, true);
    const fin = o + 8 + n + (n & 1);
    if (id === "ALPH" || id === "VP8 " || id === "VP8L") partes.push(webp.subarray(o, fin));
    if (id === "ALPH" || id === "VP8L") alfa = true;
    o = fin;
  }
  return { datos: unir(partes), alfa };
}

// Metadatos que WhatsApp lee del sticker: paquete, autor, emojis y huella del audio.
function exifWhatsApp(meta) {
  const js = te.encode(JSON.stringify(meta));
  const out = new Uint8Array(26 + js.length);
  const dv = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0x00, 0x2a], 0);
  dv.setUint32(4, 8); dv.setUint16(8, 1); dv.setUint16(10, 0x5741); dv.setUint16(12, 7);
  dv.setUint32(14, js.length); dv.setUint32(18, 26); dv.setUint32(22, 0);
  out.set(js, 26);
  return out;
}

// cuadros: WebP simples de 512x512; ms: duración de cada cuadro
function armarWebp(cuadros, lado, ms, exif) {
  const partes = cuadros.map(datosDeImagen);
  const alfa = partes.some(p => p.alfa);
  const animado = partes.length > 1;
  const vp8x = unir([Uint8Array.of((animado ? 0x02 : 0) | (alfa ? 0x10 : 0) | (exif ? 0x08 : 0), 0, 0, 0), le(lado - 1, 3), le(lado - 1, 3)]);
  const cuerpo = [ascii("WEBP"), chunk("VP8X", vp8x)];
  if (animado) {
    cuerpo.push(chunk("ANIM", new Uint8Array(6)));
    for (const p of partes) cuerpo.push(chunk("ANMF", unir([le(0, 3), le(0, 3), le(lado - 1, 3), le(lado - 1, 3), le(Math.max(1, ms), 3), Uint8Array.of(0x02), p.datos])));
  } else cuerpo.push(partes[0].datos);
  if (exif) cuerpo.push(chunk("EXIF", exif));
  const todo = unir(cuerpo);
  return unir([ascii("RIFF"), le(todo.length, 4), todo]);
}

async function sha256b64(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return btoa(String.fromCharCode(...h));
}

async function idPaquete(nombre, autor) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode("mi-sticker-studio|" + nombre + "|" + autor)));
  const x = Array.from(h.subarray(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

async function metaSticker({ nombre = "", autor = "", oggBytes = null }) {
  const meta = { "sticker-pack-id": await idPaquete(nombre, autor), emojis: [oggBytes ? "🔊" : "😀"] };
  if (nombre) meta["sticker-pack-name"] = nombre.slice(0, 128);
  if (autor) meta["sticker-pack-publisher"] = autor.slice(0, 128);
  if (oggBytes) meta["sound-sha256"] = await sha256b64(oggBytes);
  return meta;
}

// ---------- Ogg / Opus ----------
const TABLA_CRC = Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
function paginaOgg(paquetes, granulo, serie, secuencia, tipo) {
  const lacing = [];
  for (const p of paquetes) {
    let n = p.length;
    while (n >= 255) { lacing.push(255); n -= 255; }
    lacing.push(n);
  }
  const pagina = unir([ascii("OggS"), Uint8Array.of(0, tipo), le(granulo, 8), le(serie, 4),
    le(secuencia, 4), le(0, 4), Uint8Array.of(lacing.length, ...lacing), ...paquetes]);
  let crc = 0;
  for (const b of pagina) crc = ((crc << 8) ^ TABLA_CRC[((crc >>> 24) ^ b) & 255]) >>> 0;
  pagina.set(le(crc, 4), 22);
  return pagina;
}

async function aOgg(buffer) {
  if (typeof AudioEncoder === "undefined") throw new Error("Tu navegador no puede codificar Opus. Usa Chrome o Edge actualizados");
  const base = { codec: "opus", sampleRate: 48000, numberOfChannels: 1, bitrate: 32000 };
  let config = base;
  for (const c of [{ ...base, bitrateMode: "variable", opus: { frameDuration: 20000, complexity: 10, application: "voip", signal: "voice" } }, { ...base, opus: { frameDuration: 20000 } }]) {
    try { if ((await AudioEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch {}
  }
  const paquetes = [];
  let error = null, descripcion = null;
  const enc = new AudioEncoder({
    output: (c, meta) => {
      const d = new Uint8Array(c.byteLength); c.copyTo(d); paquetes.push(d);
      const desc = meta?.decoderConfig?.description;
      if (desc && !descripcion) descripcion = desc instanceof ArrayBuffer ? new Uint8Array(desc) : new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
    },
    error: e => { error = e; }
  });
  enc.configure(config);
  const muestras = buffer.getChannelData(0), BLOQUE = 960 * 50;
  for (let i = 0; i < muestras.length; i += BLOQUE) {
    const n = Math.min(BLOQUE, muestras.length - i);
    const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfChannels: 1, numberOfFrames: n,
      timestamp: Math.round(i / 48000 * 1e6), data: new Float32Array(muestras.subarray(i, i + n)) });
    enc.encode(ad); ad.close();
  }
  await enc.flush(); enc.close();
  if (error) throw error;
  let preskip = 312;
  if (descripcion?.length >= 12 && String.fromCharCode(...descripcion.subarray(0, 8)) === "OpusHead") preskip = descripcion[10] | (descripcion[11] << 8);
  const serie = (Math.random() * 0xffffffff) >>> 0;
  const head = unir([ascii("OpusHead"), Uint8Array.of(1, 1), le(preskip, 2), le(48000, 4), le(0, 2), Uint8Array.of(0)]);
  const vendor = ascii("MiStickerStudio");
  const tags = unir([ascii("OpusTags"), le(vendor.length, 4), vendor, le(0, 4)]);
  const paginas = [paginaOgg([head], 0, serie, 0, 2), paginaOgg([tags], 0, serie, 1, 0)];
  const granuloFinal = preskip + muestras.length;
  let seq = 2;
  for (let i = 0; i < paquetes.length; i += 50) {
    const grupo = paquetes.slice(i, i + 50), ultimo = i + 50 >= paquetes.length;
    paginas.push(paginaOgg(grupo, ultimo ? granuloFinal : Math.min(granuloFinal, preskip + (i + grupo.length) * 960), serie, seq++, ultimo ? 4 : 0));
  }
  return new Blob(paginas, { type: "audio/ogg; codecs=opus" });
}
