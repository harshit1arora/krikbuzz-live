/* global self, caches, URL, __SHELL__, __VERSION__ */
// Generated into the production bundle with a content-specific allowlist.
const name = 'krikbuzz-shell-' + __VERSION__
const paths = new Set(__SHELL__)
self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(name)
      await cache.addAll([...paths].map((url) => new globalThis.Request(url, { cache: 'reload' })))
    })(),
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('krikbuzz-shell-') && key !== name) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('authorization')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const key = url.pathname === '/index.html' ? '/' : url.pathname
  if (!paths.has(key)) return
  event.respondWith(
    caches.open(name).then(async (cache) => (await cache.match(key)) || self.fetch(request)),
  )
})
