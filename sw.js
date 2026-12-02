/**
 * CampoFoto - Service Worker
 * Permite uso offline básico y carga rápida
 */

const CACHE_NAME = 'campofoto-v2';

// Archivos de la app. Están todos en la raíz del repositorio, sin subcarpetas.
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './piexif.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// Con señal mala no se espera la red más que esto antes de usar la copia guardada
const NETWORK_TIMEOUT_MS = 3000;

// Si un archivo ya tardó demasiado, los siguientes salen directo de la copia
// durante este rato (si no, cada archivo sumaría su propia espera)
const SLOW_NETWORK_HOLD_MS = 30000;
let slowUntil = 0;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;

  // Solo los archivos propios de la app. Todo lo de Google (inicio de sesión,
  // Drive) va siempre directo a la red.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) {
    return;
  }

  event.respondWith(networkFirst(event));
});

// Red primero: si hay conexión se entrega la versión publicada, así un cambio
// subido al repositorio llega a los teléfonos sin tocar este archivo.
// Sin conexión (o con señal muy lenta) se entrega la copia guardada.
async function networkFirst(event) {
  const req = event.request;
  const cache = await caches.open(CACHE_NAME);

  const fromNetwork = fetch(req, { cache: 'no-cache' });

  // Guarda la respuesta nueva aunque llegue después de haber entregado la copia
  event.waitUntil(
    fromNetwork
      .then(res => (res.ok ? cache.put(req, res.clone()) : undefined))
      .catch(() => {})
  );

  const cached = await cache.match(req, { ignoreSearch: true });

  if (!cached) {
    return fromNetwork.catch(() => new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    }));
  }

  if (Date.now() < slowUntil) return cached;

  const timeout = new Promise(resolve => setTimeout(() => resolve('timeout'), NETWORK_TIMEOUT_MS));
  const res = await Promise.race([fromNetwork.catch(() => null), timeout]);
  if (res === 'timeout') {
    slowUntil = Date.now() + SLOW_NETWORK_HOLD_MS;
    return cached;
  }
  return (res && res.ok) ? res : cached;
}
