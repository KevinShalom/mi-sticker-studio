// Corre dentro de WhatsApp Web (mundo de la página) y usa sus módulos internos para enviar
// stickers con sonido al chat abierto. Adaptado de whatsapp-audio-stickers de Mohammad
// KaraBala (licencia MIT, ver LICENCIAS.txt). Son funciones no públicas: una actualización
// de WhatsApp puede romperlo.
(() => {
  if (window.__miStickerStudio) return;
  window.__miStickerStudio = true;

  const PROPS_SONIDO = ["sound_stickers_consumption_enabled", "sound_stickers_creation_enabled", "sound_stickers_audio_playing_enabled"];
  const hayCargador = () => typeof window.require === "function";
  function ns(nombre) {
    if (typeof window.importNamespace === "function") {
      try { const m = window.importNamespace(nombre); if (m) return m; } catch {}
    }
    return window.require(nombre);
  }
  const def = n => { const m = ns(n); return m && m.default !== undefined ? m.default : m; };

  function listo() {
    try { return hayCargador() && !!ns("WAWebChatCollection").ChatCollection; } catch { return false; }
  }
  function nombreChat(c) {
    try { return String(c.formattedTitle || c.name || c.contact?.pushname || "chat").slice(0, 60); } catch { return "chat"; }
  }
  function chatAbierto() { return ns("WAWebChatCollection").ChatCollection.getActive() || null; }
  const idDe = c => { try { return String(c.id?._serialized || c.id); } catch { return ""; } };
  function todosLosChats() {
    const CC = ns("WAWebChatCollection").ChatCollection;
    const lista = (typeof CC.getModelsArray === "function" ? CC.getModelsArray() : CC.models || CC._models || []);
    return [...lista].filter(c => { const id = idDe(c); return id && !id.endsWith("@broadcast") && !id.endsWith("@newsletter"); });
  }

  async function chatPropio() {
    const Yo = ns("WAWebUserPrefsMeUser"), CC = ns("WAWebChatCollection").ChatCollection;
    let primero = null;
    for (const g of ["getMaybeMePnUser", "getMeUserOrThrow", "getMaybeMeLidUser"]) {
      try {
        const wid = Yo[g] && Yo[g]();
        if (!wid) continue;
        primero = primero || wid;
        const c = CC.get(wid) || CC.get(String(wid._serialized || wid));
        if (c) return c;
      } catch {}
    }
    if (!primero) throw new Error("No encontré tu propio número");
    const r = await ns("WAWebFindChatAction").findOrCreateLatestChat(primero, "forwardSelectedModals");
    return r && (r.chat || r);
  }

  // Activa localmente los stickers con sonido si la cuenta todavía no los tiene.
  function activarSonido() {
    try {
      const G = ns("WAWebSoundStickerGating");
      const ok = () => { try { return G.isSoundStickerCreationEnabled() === true && G.isSoundStickerConsumptionEnabled() === true; } catch { return false; } };
      if (ok()) return true;
      try {
        const AB = ns("WAWebABProps"), orig = AB.getABPropConfigValue;
        if (!orig.__mss) {
          const nuevo = function (n) { return PROPS_SONIDO.includes(n) ? true : orig.apply(this, arguments); };
          nuevo.__mss = true;
          AB.getABPropConfigValue = nuevo;
        }
      } catch {}
      if (!ok()) {
        G.isSoundStickerConsumptionEnabled = () => true;
        G.isSoundStickerCreationEnabled = () => true;
        G.isSoundStickerPlaybackEnabled = () => true;
      }
      return ok();
    } catch { return false; }
  }

  const aB64 = v => {
    if (v == null || typeof v === "string") return v;
    const b = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer || v);
    let s = ""; for (const x of b) s += String.fromCharCode(x);
    return btoa(s);
  };
  async function sha256b64(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))));
  }
  const qplVacio = new Proxy({}, { get: () => () => undefined });

  async function subirAudio(ogg, segundos, chat) {
    const blob = new Blob([ogg], { type: "audio/ogg; codecs=opus" });
    let origen = 1;
    try { origen = def("WAWebMediaGetUploadOriginForChat")(chat); } catch {}
    const p = { blob, type: ns("WAWebMmsMediaTypes").MEDIA_TYPES.AUDIO, signal: new AbortController().signal, uploadQpl: qplVacio,
      uploadOrigin: origen, fileOrigin: undefined, userUploadAttemptCount: 0, forwardedFromWeb: false, isViewOnce: false, isHdPhoto: false };
    let r;
    try { r = await def("WAWebUploadManagerMainThread").encryptAndUpload(p, def("WAWebCreateMediaUploadMetrics")(p)); }
    catch { r = await def("WAWebUploadManager").encryptAndUpload(p); }
    const audio = {
      deprecatedMms3Url: r.url || undefined, directPath: r.directPath, mediaKey: aB64(r.mediaKey),
      mediaKeyTimestamp: r.mediaKeyTimestamp, filehash: await sha256b64(ogg), encFilehash: aB64(r.encFilehash),
      size: ogg.length, mimetype: "audio/ogg; codecs=opus", duration: segundos
    };
    let completo = true;
    try { completo = ns("WAWebSoundStickerUtils").isCompleteStickerAudio(audio); } catch {}
    if (completo !== true) throw new Error("WhatsApp no aceptó el audio subido");
    return audio;
  }

  async function enviarSticker(chat, webp, animado, audio) {
    const blob = new Blob([webp], { type: "image/webp" });
    const opaco = await def("WAWebMediaOpaqueData").createFromData(blob, "image/webp");
    const MediaPrep = def("WAWebMediaPrep");
    const prep = new MediaPrep("sticker", Promise.resolve({
      type: "sticker", mediaBlob: opaco, mimetype: "image/webp", size: blob.size,
      fullWidth: 512, fullHeight: 512, isAnimated: animado, emojis: [audio ? "🔊" : "😀"]
    }));
    const r = await prep.sendToChat({ chat, options: audio ? { stickerAudio: audio } : {} });
    const OK = ns("WAWebSendMsgResultAction").SendMsgResult.OK;
    if (!r || r.messageSendResult !== OK) throw new Error("WhatsApp no pudo enviar el sticker (" + (r && r.messageSendResult) + ")");
    return r.msg;
  }

  async function atender(p) {
    if (p.tipo === "estado") {
      if (!listo()) return { listo: false };
      let chat = null;
      try { const c = chatAbierto(); chat = c ? nombreChat(c) : null; } catch {}
      return { listo: true, chat };
    }
    if (p.tipo === "chats") {
      if (!listo()) throw new Error("WhatsApp Web todavía está cargando");
      const chats = todosLosChats().sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 400)
        .map(c => ({ id: idDe(c), nombre: nombreChat(c), grupo: !!(c.isGroup || idDe(c).endsWith("@g.us")) }));
      return { chats };
    }
    if (p.tipo === "enviar") {
      if (!listo()) throw new Error("WhatsApp Web todavía está cargando");
      let chat;
      if (p.destino === "propio") chat = await chatPropio();
      else if (String(p.destino).startsWith("chat:")) {
        const id = p.destino.slice(5);
        chat = ns("WAWebChatCollection").ChatCollection.get(id) || todosLosChats().find(c => idDe(c) === id);
        if (!chat) throw new Error("No encontré ese chat en WhatsApp Web");
      } else chat = chatAbierto();
      if (!chat) throw new Error("Abre un chat en WhatsApp Web primero");
      let audio = null, sonidoActivo = null;
      if (p.ogg) {
        sonidoActivo = activarSonido();
        audio = await subirAudio(p.ogg, p.segundos, chat);
      }
      await enviarSticker(chat, p.webp, p.animado, audio);
      return { ok: true, chat: nombreChat(chat), conSonido: !!audio, sonidoActivo };
    }
    throw new Error("Pedido desconocido");
  }

  window.addEventListener("message", async ev => {
    const d = ev.source === window && ev.data;
    if (!d || d.__mss !== "pedido") return;
    let resultado;
    try { resultado = await atender(d.pedido); }
    catch (e) { resultado = { error: String(e && e.message || e) }; }
    window.postMessage({ __mss: "respuesta", id: d.id, resultado }, location.origin);
  });
})();
