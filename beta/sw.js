// ══════════════════════════════════════════════════════
//  Service Worker — modo sin internet (parte 2 de 2, junto con la
//  persistencia de Firestore en initFirebase() dentro de index.html).
//
//  Qué hace:
//  1) Guarda una copia de la página (index.html) la primera vez que carga,
//     y la va actualizando cada vez que hay conexión — así, si después
//     abres la app sin internet, se sirve esa última copia guardada en vez
//     de fallar. "Red primero, caché de respaldo": SIEMPRE se intenta la
//     versión más nueva primero; el caché es solo el plan B.
//  2) Hace lo mismo con los recursos externos que no cambian casi nunca
//     (Google Fonts, Chart.js, los archivos del SDK de Firebase) — "caché
//     primero", porque cargarlos de ahí es más rápido y de todas formas casi
//     nunca cambian (la versión va en la URL).
//  3) Todo lo demás (Firestore, Firebase Auth, cualquier otro dominio) NO
//     se toca para nada — nunca se intercepta ni se cachea, para no
//     arriesgarse a romper la sincronización en vivo con datos viejos.
//
//  Este archivo vive en /beta/, así que el navegador lo registra con alcance
//  (scope) solo dentro de /beta/ — nunca afecta a la app real en la raíz del
//  sitio. Producción tiene su propia copia en la raíz (sw.js), con su propio
//  nombre de caché, completamente aparte.
// ══════════════════════════════════════════════════════
const CACHE_NAME = 'dbfinance-beta-shell-v1';
const PAGINA = './index.html';
const HOSTS_ESTATICOS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com', 'www.gstatic.com'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(PAGINA)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // nunca intercepta escrituras; Firestore tampoco usa fetch normal para las suyas

  const url = new URL(req.url);

  // 1) La página misma: red primero, caché de respaldo si no hay conexión.
  if (req.mode === 'navigate' || url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copia = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(PAGINA, copia)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(PAGINA).then((r) => r || Response.error()))
    );
    return;
  }

  // 2) Recursos externos conocidos y estables: caché primero, red de respaldo.
  if (HOSTS_ESTATICOS.includes(url.hostname)) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => {
        const copia = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copia)).catch(() => {});
        return res;
      }))
    );
    return;
  }

  // 3) Cualquier otro dominio (Firestore, Firebase Auth, Gemini, etc.): se
  //    deja pasar sin tocar — no se llama a respondWith(), así que el
  //    navegador lo maneja exactamente como si este Service Worker no existiera.
});
