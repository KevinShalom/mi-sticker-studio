// Corre en WhatsApp Web (mundo aislado). Pasa los pedidos del editor a wa.js y regresa la respuesta.
let siguiente = 0;
const pendientes = new Map();

window.addEventListener("message", ev => {
  const d = ev.source === window && ev.data;
  if (!d || d.__mss !== "respuesta" || !pendientes.has(d.id)) return;
  pendientes.get(d.id)(d.resultado);
  pendientes.delete(d.id);
});

function aLaPagina(pedido, espera) {
  return new Promise(ok => {
    const id = ++siguiente;
    const t = setTimeout(() => { pendientes.delete(id); ok({ error: "WhatsApp Web no respondió. Recarga su pestaña" }); }, espera);
    pendientes.set(id, r => { clearTimeout(t); ok(r); });
    window.postMessage({ __mss: "pedido", id, pedido }, location.origin);
  });
}

const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

chrome.runtime.onMessage.addListener((msg, _de, responder) => {
  if (!msg || msg.mss !== true) return;
  const pedido = { ...msg };
  if (msg.webp) pedido.webp = deB64(msg.webp);
  if (msg.ogg) pedido.ogg = deB64(msg.ogg);
  aLaPagina(pedido, msg.tipo === "enviar" ? 120000 : 4000).then(responder);
  return true;
});
