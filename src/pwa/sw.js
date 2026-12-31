const scope = self.registration.scope
const prefix = `grazhda-shell:${scope}:`
const cacheName = prefix + REVISION
const urls = new Set(SHELL.map(path => new URL(path, scope).href))
const index = new URL('./index.html', scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => (key.startsWith(prefix) && key !== cacheName) || key === 'grazhda-sprites-v2:' + new URL(scope).pathname).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      try {
        const response = await fetch(request, { cache: 'no-cache' })
        if (response.ok) return response
        return await cache.match(index) ?? response
      } catch { return await cache.match(index) ?? Response.error() }
    })())
    return
  }
  if (!urls.has(request.url) && !request.url.startsWith(scope + 'assets/')) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    // Module preloads send Origin even on the same host. Our static files are identical.
    const hit = await cache.match(request, { ignoreVary: true })
    if (hit) return hit
    const response = await fetch(request, { cache: 'no-cache' })
    if (response.ok && !response.headers.get('Content-Type')?.includes('text/html'))
      await cache.put(request, response.clone()).catch(() => {})
    return response
  })())
})
