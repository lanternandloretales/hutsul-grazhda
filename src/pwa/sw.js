const scope = self.registration.scope
const prefix = `grazhda-shell:${scope}:`
const cacheName = prefix + REVISION
const urls = new Set(SHELL.map(path => new URL(path, scope).href))
const index = new URL('./index.html', scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...urls])))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(index)))
    return
  }
  if (!urls.has(request.url)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return (await cache.match(request)) ?? fetch(request)
  })())
})
