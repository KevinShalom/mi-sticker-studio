// Quitar fondo con el modelo U²-Net pequeño (Apache-2.0) corriendo en tu PC con onnxruntime-web (MIT).
// Nada sale de tu computadora. Ver LICENCIAS.txt.
const Fondo = (() => {
  const L = 320, MEDIA = [0.485, 0.456, 0.406], DESV = [0.229, 0.224, 0.225];
  let sesion = null, cargando = null, cola = Promise.resolve(), motor = "";
  const peq = new OffscreenCanvas(L, L), pctx = peq.getContext("2d", { willReadFrequently: true });
  const masc = new OffscreenCanvas(L, L), mctx = masc.getContext("2d");
  const base = new URL("ia/", location.href).href;

  function cargar() {
    if (!cargando) cargando = (async () => {
      ort.env.wasm.wasmPaths = base;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 2) : 1;
      const modelo = await (await fetch(base + "u2netp.onnx")).arrayBuffer();
      // primero la tarjeta de video (WebGPU); si no hay, el procesador
      let adaptador = null;
      try { adaptador = navigator.gpu && localStorage.getItem("sinWebgpu") !== "1" ? await navigator.gpu.requestAdapter() : null; } catch {}
      if (adaptador) {
        try {
          sesion = await ort.InferenceSession.create(modelo, { executionProviders: ["webgpu"], graphOptimizationLevel: "all" });
          motor = "tarjeta de video";
          return sesion;
        } catch (e) {
          // si WebGPU falla a medias el motor ya no arranca en esta página: se recuerda y se pide recargar
          localStorage.setItem("sinWebgpu", "1");
          throw new Error("Tu tarjeta de video no funcionó con la IA. Recarga el editor (F5) y usará el procesador");
        }
      }
      sesion = await ort.InferenceSession.create(modelo, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      motor = `procesador, ${ort.env.wasm.numThreads} hilos`;
      return sesion;
    })().catch(e => { cargando = null; throw e; });
    return cargando;
  }

  async function predecir(img, w, h) {
    const s = await cargar();
    pctx.clearRect(0, 0, L, L);
    pctx.drawImage(img, 0, 0, w, h, 0, 0, L, L);
    const d = pctx.getImageData(0, 0, L, L).data;
    let max = 1;
    for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]);
    const t = new Float32Array(3 * L * L);
    for (let i = 0, p = 0; i < L * L; i++, p += 4)
      for (let c = 0; c < 3; c++) t[c * L * L + i] = (d[p + c] / max - MEDIA[c]) / DESV[c];
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, L, L]) });
    return r[s.outputNames[0]].data;
  }

  // img: imagen o cuadro de w×h. op: { umbral, suave, borde, color }. Regresa un lienzo w×h sin fondo.
  function aplicar(img, w, h, op) {
    const tarea = cola.then(async () => {
      const m = await predecir(img, w, h);
      let mi = Infinity, ma = -Infinity;
      for (const v of m) { if (v < mi) mi = v; if (v > ma) ma = v; }
      const rango = ma - mi || 1, lo = op.umbral - op.suave, hi = op.umbral + op.suave;
      const id = mctx.createImageData(L, L), a = id.data;
      for (let i = 0; i < L * L; i++) {
        let v = (m[i] - mi) / rango;
        v = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : (v >= op.umbral ? 1 : 0);
        v = v * v * (3 - 2 * v);
        a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = 255; a[i * 4 + 3] = v * 255;
      }
      mctx.putImageData(id, 0, 0);
      const out = new OffscreenCanvas(w, h), o = out.getContext("2d");
      if (op.borde > 0) {      // silueta del color elegido, agrandada, detrás del recorte (estilo sticker)
        const sil = new OffscreenCanvas(w, h), sc = sil.getContext("2d");
        sc.drawImage(masc, 0, 0, L, L, 0, 0, w, h);
        sc.globalCompositeOperation = "source-in"; sc.fillStyle = op.color; sc.fillRect(0, 0, w, h);
        const rr = op.borde * Math.max(w, h) / 512;
        for (let k = 0; k < 16; k++) o.drawImage(sil, Math.cos(k * Math.PI / 8) * rr, Math.sin(k * Math.PI / 8) * rr);
        o.drawImage(sil, 0, 0);
      }
      const rec = new OffscreenCanvas(w, h), rc = rec.getContext("2d");
      rc.drawImage(img, 0, 0, w, h);
      rc.globalCompositeOperation = "destination-in"; rc.drawImage(masc, 0, 0, L, L, 0, 0, w, h);
      o.drawImage(rec, 0, 0);
      return out;
    });
    cola = tarea.catch(() => {});
    return tarea;
  }

  return { cargar, aplicar, lista: () => !!sesion, motor: () => motor };
})();
