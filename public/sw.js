const CACHE_PREFIX = 'gla-static-'
const CACHE_NAME = 'gla-static-assets-v1'
const MAX_CACHED_ASSETS = 80
const STATIC_ASSET_PATTERN = /^\/assets\/[^/]+\.(?:js|css|woff2?)$/i

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name)),
    )
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.mode === 'navigate') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !STATIC_ASSET_PATTERN.test(url.pathname)) return

  // Network-first for versioned build assets: new deployments are used as soon
  // as they are available. Cache is only a fallback for previously loaded files.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    try {
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') {
        await cache.put(request, response.clone())
        const keys = await cache.keys()
        const excess = keys.length - MAX_CACHED_ASSETS
        if (excess > 0) {
          await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)))
        }
      }
      return response
    } catch (error) {
      const cached = await cache.match(request)
      if (cached) return cached
      throw error
    }
  })())
})
