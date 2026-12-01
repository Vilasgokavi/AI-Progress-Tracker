const PREFIX = 'progressflow-app-'
const CACHE = PREFIX + 'v2'
const ROOT = new URL('./', self.location.href).pathname
const hashedAsset = (url) =>
  url.origin === self.location.origin &&
  url.pathname.startsWith(ROOT + 'assets/')

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const response = await fetch(ROOT, { cache: 'reload' })
      if (!response.ok) throw new Error('App shell unavailable')
      const html = await response.clone().text()
      const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => new URL(match[1], self.location.origin + ROOT))
        .filter((url) => hashedAsset(url))
        .map((url) => url.href)
      await cache.addAll(files)
      await cache.put(ROOT, response)
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const workspace = url.pathname === '/app' || url.pathname.startsWith('/app/')
  if (request.mode === 'navigate' && (url.pathname === ROOT || workspace)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const response = await fetch(request)
          if (response.ok && url.pathname === ROOT) {
            const html = await response.clone().text()
            if (html.includes('id="root"'))
              await cache.put(ROOT, response.clone())
          }
          return response
        } catch (error) {
          return (await cache.match(ROOT)) ?? Promise.reject(error)
        }
      })(),
    )
  } else if (hashedAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        const cached = await cache.match(request)
        if (cached) return cached
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      })(),
    )
  }
})
