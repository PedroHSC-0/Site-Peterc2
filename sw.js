// =========================================================
// PIGPENFAN - SERVICE WORKER (PWA & OFFLINE CACHE)
// =========================================================

const CACHE_NAME = 'pigpenfan-cache-v5';

// Recursos essenciais para pré-cache imediato
const PRECACHE_URLS = [
  './',
  './index.html',
  './artistas/index.html',
  './projetos/index.html',
  './projetos/musicas/index.html',
  './sobre/index.html',
  './assets/css/style.css?v=10',
  './assets/js/site-data.js?v=10',
  './assets/js/render-engine.js?v=10',
  './assets/js/analytics.js?v=10',
  './content/data.json',
  './manifest.webmanifest',
  './assets/imagens/icones/pwa-icon-192.png',
  './assets/imagens/icones/pwa-icon-512.png',
  './assets/imagens/icones/peterc2-icon.webp'
];

// Instalação do Service Worker
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn('[SW] Falha ao pré-cachear alguns itens:', err);
      });
    })
  );
});

// Ativação e limpeza de versões antigas de cache
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[SW] Removendo cache antigo:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

async function matchOfflineHtml(url) {
  const path = url.pathname.toLowerCase();
  if (path.includes('/projetos/musicas')) {
    return (await caches.match('./projetos/musicas/index.html')) || caches.match('./index.html');
  }
  if (path.includes('/projetos')) {
    return (await caches.match('./projetos/index.html')) || caches.match('./index.html');
  }
  if (path.includes('/artistas')) {
    return (await caches.match('./artistas/index.html')) || caches.match('./index.html');
  }
  if (path.includes('/sobre')) {
    return (await caches.match('./sobre/index.html')) || caches.match('./index.html');
  }
  return caches.match('./index.html');
}

// Interceptação de requisições
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Ignora requisições não-GET, origens externas ou o próprio Service Worker
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/sw.js')) {
    return;
  }

  // Para páginas HTML, JSON de dados, JS e CSS: Network-First com fallback para Cache
  const isHTML = req.headers.get('accept')?.includes('text/html') || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  const isDataJson = url.pathname.endsWith('data.json');
  const isAppAsset = url.pathname.endsWith('.js') || url.pathname.endsWith('.css');

  if (isHTML || isDataJson || isAppAsset) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const resClone = networkRes.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone)));
          }
          return networkRes;
        })
        .catch(async () => {
          const cachedRes = await caches.match(req);
          if (cachedRes) return cachedRes;

          if (isHTML) {
            const withoutQuery = await caches.match(req, { ignoreSearch: true });
            if (withoutQuery) return withoutQuery;

            const offlinePage = await matchOfflineHtml(url);
            if (offlinePage) return offlinePage;
          }

          return new Response('Offline', {
            status: 503,
            statusText: 'Offline',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Para assets estáticos (imagens, fontes, manifesto): Cache-First com atualização em background
  event.respondWith(
    caches.match(req).then((cachedRes) => {
      if (cachedRes) {
        // Busca atualização em segundo plano para manter o cache atualizado
        event.waitUntil(
          fetch(req).then((networkRes) => {
            if (networkRes && networkRes.ok && networkRes.type === 'basic') {
              return caches.open(CACHE_NAME).then((cache) => cache.put(req, networkRes));
            }
          }).catch(() => {})
        );
        return cachedRes;
      }

      // Se não estava no cache, busca na rede e salva
      return fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok && networkRes.type === 'basic') {
          const resClone = networkRes.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone)));
        }
        return networkRes;
      }).catch(() => {
        console.warn('[SW] Falha de rede para recurso:', req.url);
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
