const CACHE_NAME = 'g360-calculadora-v3'
const STATIC_ASSETS = [
  './',
  './index.html',
  './g360-manifest.json',
  './feriados.json',
  './favicon.svg',
  './g360-signature.js'
]

// g360-precache:build — en dev queda vacío; el build inyecta la lista real de assets hasheados
const BUILD_ASSETS = ["./","./favicon.svg","./feriados.json","./g360-assets/index-Cwr6m9H2.js","./g360-assets/index-DlVbbkVk.css","./g360-manifest.json","./g360-signature.js","./index.html"] // g360-precache:build
const BUILD_ASSETS = ["./","./favicon.svg","./feriados.json","./g360-assets/index-Cwr6m9H2.js","./g360-assets/index-DlVbbkVk.css","./g360-manifest.json","./g360-signature.js","./index.html"] // g360-precache:build

// Fallback autocontenido cuando la red falla y el caché está borrado.
// Nunca resuelve undefined: si caches.match devuelve undefined, sirve este DOC.
const DOC = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sin conexión y sin caché</title></head><body style="font-family:system-ui,sans-serif;padding:1rem"><h1>Sin conexión y sin caché</h1><p>No hay red ni caché de <b>g360-day-calculator</b>. Conectá a internet y recargá la página.</p></body></html>`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(
        ASSETS.map((url) => new Request(url, { cache: 'reload' }))
      )
    })
  )
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (cacheNames) => {
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
      // Purga dentro de CACHE_NAME: borra lo que ya no está en ASSETS.
      // './' y './index.html' son keys distintas (no se canonicaliza la barra final).
      const base = self.location.href
      const want = new Set(ASSETS.map((a) => new URL(a, base).href))
      const cache = await caches.open(CACHE_NAME)
      for (const k of await cache.keys()) {
        if (!want.has(k.url)) await cache.delete(k)
      }
    })
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  // Guard de esquema: solo atiendo http/https (evita chrome-extension://,
  // file://, etc.). Cualquier otro esquema lo maneja el navegador por defecto.
  const proto = new URL(event.request.url).protocol
  if (proto !== 'http:' && proto !== 'https:') return

  // Navegación: network-first con fallback a cache (HTML fresco con red,
  // index.html cacheado sin red). Los subrecursos hasheados siguen cache-first.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match('./index.html').then((r) => r || new Response(DOC, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
      )
    )
    return
  }

  event.respondWith(
    caches.match(event.request).then((response) => {
      if (response) {
        return response
      }

      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response
        }

        const responseToCache = response.clone()
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache)
        })

        return response
      })
    })
  )
})

