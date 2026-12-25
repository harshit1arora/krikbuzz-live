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
self.addEventListener('push', (event) => {
  if (!event.data) return
  const { match, seq, body, silent } = event.data.json()
  if (
    !['demo', 'practice'].includes(match) ||
    !Number.isSafeInteger(seq) ||
    typeof body !== 'string'
  )
    return
  event.waitUntil(
    self.registration.showNotification(
      match === 'demo' ? 'Wicket · India vs Australia' : 'Wicket · Practice match',
      {
        body,
        silent: !!silent,
        tag: 'wicket-' + match + '-' + seq,
        icon: '/icon-192.png',
        data: { match },
      },
    ),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(
    event.notification.data?.match === 'practice' ? '/#practice' : '/#match',
    self.location.origin,
  )
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' })
      const open = tabs.find((tab) => tab.url === url.href)
      if (open) return open.focus()
      return self.clients.openWindow(url.href)
    })(),
  )
})
