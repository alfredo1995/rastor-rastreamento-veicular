// RASTOR Service Worker - KILL SWITCH (v3)
//
// O SW antigo (v1/v2) estava interceptando assets e devolvendo HTML como
// fallback offline em casos onde o cache-first miss + fetch sequence falhava.
// Resultado: 'Failed to load module script. Expected JS but got HTML'.
//
// Este SW substitui o anterior, se desregistra na ativacao, apaga todos os
// caches e forca reload das abas. Resultado: browser fica sem SW e o site
// passa a funcionar como SPA estatica normal. main.jsx tambem foi atualizado
// para nao registrar SW por enquanto, entao novos usuarios nao terao SW.
//
// Quando quisermos PWA de novo, criar sw.js novo com cache-version atrelada
// ao build hash (ex: 'rastor-' + __BUILD_HASH__) e registrar de volta.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => {
      try { c.navigate(c.url); } catch { /* algumas plataformas bloqueiam */ }
    });
  })());
});

// fetch: nao intercepta nada (passthrough total)
self.addEventListener('fetch', () => {});
