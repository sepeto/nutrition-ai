// Service worker de Nutrition AI. Hace dos cosas:
//  1. Sin conexión: guarda la última respuesta buena de la página, de sus recursos y de las LECTURAS de datos (día,
//     semana, ejercicio, peso, calidad…) y las sirve cuando no hay red. Nunca guarda escrituras ni el chat en curso:
//     registrar algo nuevo necesita conexión.
//  2. Avisos: recibe los push del servidor y abre la app en el sitio indicado al tocarlos.
// Los cachés se llaman `nai-*`: al cerrar sesión la web los borra (son datos de quien tenía la sesión).
const VERSION = 'v1';
const PAGES = `nai-pages-${VERSION}`;
const STATIC = `nai-static-${VERSION}`;
const DATA = `nai-data-${VERSION}`;
const PHOTOS = `nai-photos-${VERSION}`;
const CURRENT = [PAGES, STATIC, DATA, PHOTOS];
const MAX_PHOTOS = 80;

/** Lecturas que se pueden ver sin conexión (por prefijo). Lo demás de /api/ va siempre a la red. */
const DATA_PATHS = [
  '/api/meta', '/api/auth/me', '/api/day', '/api/range', '/api/quality', '/api/goal', '/api/profile', '/api/weights', '/api/wellbeing',
  '/api/exercise/day', '/api/exercise/week', '/api/exercise/catalog', '/api/exercise/recent', '/api/exercise/routine', '/api/exercise/workouts/',
  '/api/meals/', '/api/chat/messages', '/api/push',
];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('nai-') && !CURRENT.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

const offlineJson = () => new Response(JSON.stringify({ error: 'Sin conexión' }), { status: 503, headers: { 'content-type': 'application/json', 'x-offline': '1' } });

/** Red primero; si responde bien se guarda una copia, y si no hay red se sirve la última copia. */
async function networkFirst(request, cacheName, key, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) await cache.put(key ?? request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(key ?? request);
    if (cached) return cached;
    if (fallback) return fallback();
    throw err;
  }
}

/** Fotos de comidas: no cambian nunca, así que copia primero. Se conservan las últimas MAX_PHOTOS. */
async function photo(request) {
  const cache = await caches.open(PHOTOS);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PHOTOS)).map((k) => cache.delete(k)));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (path.startsWith('/api/uploads/')) return event.respondWith(photo(request));
  if (path.startsWith('/api/')) {
    if (!DATA_PATHS.some((p) => path.startsWith(p))) return; // eventos, logs, administración: siempre a la red
    return event.respondWith(networkFirst(request, DATA, undefined, offlineJson));
  }
  if (request.mode === 'navigate') {
    if (path !== '/') return; // /login y demás: a la red
    return event.respondWith(networkFirst(request, PAGES, '/'));
  }
  if (path.startsWith('/_next/static/') || /\.(png|svg|ico|webmanifest)$/.test(path)) {
    return event.respondWith(networkFirst(request, STATIC));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Nutrition AI', {
    body: data.body || '', tag: data.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      if ('navigate' in open) await open.navigate(target).catch(() => undefined);
      return;
    }
    await self.clients.openWindow(target);
  })());
});
