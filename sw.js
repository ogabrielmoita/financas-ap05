/* Service worker do Finanças Ap05.
   Não guarda NADA em cache: nem páginas, nem dados do Supabase. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  // Só trata a abertura da própria página. Todo o resto (Supabase, login) passa direto.
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(() => new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="font-family:sans-serif;background:#E8DDC4;color:#1F3D2B;padding:32px;text-align:center"><h2>Sem internet</h2><p>Conecte-se e abra o app novamente.</p>',
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    ))
  );
});
