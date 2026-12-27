/* Service worker do Finanças Ap05.
   Estratégia "internet primeiro" para a página do app.
   Só guarda uma cópia do index.html (para quando faltar internet).
   NUNCA guarda dados, login ou respostas do Supabase. */
const CACHE = "ap05-pagina-v2";
const PAGINA = "/index.html";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith("ap05-") && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // Só trata a abertura da página do próprio app. Todo o resto passa direto.
  if (request.mode !== "navigate" || url.origin !== self.location.origin) return;
  if (url.pathname !== "/" && url.pathname !== PAGINA) return;

  event.respondWith((async () => {
    try {
      const resposta = await fetch(request, { cache: "no-store" });
      if (resposta.ok && !resposta.redirected) {
        const copia = resposta.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(PAGINA, copia)).catch(() => {}));
      }
      return resposta;
    } catch (erro) {
      const guardada = await caches.match(PAGINA);
      return guardada || new Response(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="font-family:sans-serif;background:#E8DDC4;color:#1F3D2B;padding:32px;text-align:center"><h2>Sem internet</h2><p>Conecte-se e abra o app novamente.</p>',
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
  })());
});

/* ---------- Notificações push (chegam mesmo com o app fechado) ---------- */
self.addEventListener("push", (event) => {
  let texto = "Lembrete Finanças Ap05: hora de registrar os lançamentos diários!";
  try {
    const dados = event.data?.json();
    if (typeof dados?.body === "string") texto = dados.body;
  } catch (erro) { /* mensagem sem formato: usa o texto padrão */ }
  event.waitUntil(self.registration.showNotification("Finanças Ap05", {
    body: texto,
    icon: "/icon-192.png", // mesmo desenho do icon.svg (celulares não aceitam SVG aqui)
    tag: "ap05-lembrete",  // um lembrete novo substitui o anterior
    renotify: true
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin);
    if (!aberta) return self.clients.openWindow("/");
    // App já aberto: só traz para a frente e vai para a tela inicial, sem recarregar
    aberta.postMessage({ type: "ap05-abrir-inicio" });
    return aberta.focus();
  })());
});
