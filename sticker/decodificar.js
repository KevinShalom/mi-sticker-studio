// Decodifica videos MP4/MOV de corrido con WebCodecs. Es mucho más rápido que saltar
// cuadro por cuadro con el reproductor. Usa mp4box.js (BSD-3, ver LICENCIAS.txt) para leer el MP4.
function leerMp4(bytes) {
  const f = MP4Box.createFile();
  let pista = null, error = null;
  const muestras = [];
  f.onError = e => { error = e; };
  f.onReady = info => {
    pista = info.videoTracks[0] || null;
    if (pista) { f.setExtractionOptions(pista.id, null, { nbSamples: 1e9 }); f.start(); }
  };
  f.onSamples = (_id, _u, ss) => { for (const s of ss) muestras.push(s); };
  const buf = bytes.slice(0); buf.fileStart = 0;
  f.appendBuffer(buf); f.flush();
  if (error || !pista || !muestras.length) throw new Error("No es un MP4 que pueda leer");
  // videos con rotación guardada (comunes del celular): mejor usar el método normal
  const m = pista.matrix;
  if (m && !(m[0] === 65536 && m[1] === 0 && m[3] === 0 && m[4] === 65536)) throw new Error("Video con rotación");
  let desc;
  for (const e of f.getTrackById(pista.id).mdia.minf.stbl.stsd.entries) {
    const caja = e.avcC || e.hvcC || e.vpcC || e.av1C;
    if (caja) {
      const s = new MP4Box.DataStream(undefined, 0, MP4Box.Endianness.BIG_ENDIAN);
      caja.write(s); desc = new Uint8Array(s.buffer, 8); break;
    }
  }
  const ts = pista.timescale, inicio = Math.min(...muestras.map(s => s.cts)) / ts;
  return { codec: pista.codec, ancho: pista.video.width, alto: pista.video.height, desc, muestras, ts, inicio };
}

// tiempos: [{ j, t }] segundos del video que hacen falta. alCuadro(frame, j) se llama una vez por cada j
// con el cuadro que se vería en ese segundo. esperar() se llama entre muestras (para no llenar la memoria).
async function decodificarEn(fuente, tiempos, alCuadro, esperar) {
  if (typeof VideoDecoder === "undefined" || typeof MP4Box === "undefined") throw new Error("Sin WebCodecs");
  if (!fuente.mp4) fuente.mp4 = fuente.archivo.arrayBuffer().then(leerMp4);
  const d = await fuente.mp4;
  if (d.ancho !== fuente.ancho || d.alto !== fuente.alto) throw new Error("Tamaño distinto al del reproductor");
  const config = { codec: d.codec, codedWidth: d.ancho, codedHeight: d.alto, description: d.desc };
  if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error("Códec no soportado: " + d.codec);

  const orden = [...tiempos].sort((a, b) => a.t - b.t);
  const tMin = orden[0].t, tMax = orden.at(-1).t, seg = s => s.cts / d.ts - d.inicio;
  let desde = 0;
  d.muestras.forEach((s, i) => { if (s.is_sync && seg(s) <= tMin + 1e-3) desde = i; });

  let k = 0, previo = null, error = null;
  const entregar = frame => {
    const tf = frame ? frame.timestamp / 1e6 : Infinity;
    while (k < orden.length && orden[k].t < tf - 1e-4) {
      alCuadro(previo || frame, orden[k].j); k++;
    }
    if (previo) previo.close();
    previo = frame;
  };
  const dec = new VideoDecoder({
    output: f => { try { entregar(f); } catch (e) { error = e; f.close(); } },
    error: e => { error = e; }
  });
  dec.configure(config);
  try {
    for (let i = desde; i < d.muestras.length; i++) {
      const s = d.muestras[i];
      if (s.dts / d.ts - d.inicio > tMax + 0.6) break;
      dec.decode(new EncodedVideoChunk({ type: s.is_sync ? "key" : "delta", timestamp: Math.round(seg(s) * 1e6),
        duration: Math.round(s.duration / d.ts * 1e6), data: s.data }));
      while (dec.decodeQueueSize > 8 && !error) await new Promise(ok => dec.addEventListener("dequeue", ok, { once: true }));
      if (error) throw error;
      await esperar();
    }
    await dec.flush();
    entregar(null);
  } finally {
    if (previo) previo.close();
    if (dec.state !== "closed") dec.close();
  }
  if (error) throw error;
  if (k < orden.length) throw new Error("Faltaron cuadros");
}
