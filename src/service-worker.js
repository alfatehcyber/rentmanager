// Built into /sw.js by vite.config.js, which fills in the version and the list of files.
// It only stores the pages of the site. The data is in IndexedDB (src/lib/sync.js).
const CACHE = 'pages-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()))
})

// The previous version stays: a tab that is still open may need its files.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith('pages-') && name !== CACHE)
    await Promise.all(old.slice(0, -1).map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

// Online the newest page wins; a slow or missing connection gets the stored one.
async function page(request) {
  const stored = caches.open(CACHE).then(cache => cache.match('/'))
  const fresh = fetch(request).then(response => (response.ok ? response : Promise.reject(new Error(response.status))))
  const late = new Promise((_, reject) => { setTimeout(() => reject(), 4000) })
  return Promise.race([fresh, late]).catch(async () => (await stored) || fresh)
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  if (request.mode === 'navigate') event.respondWith(page(request))
  else event.respondWith(caches.match(request).then(stored => stored || fetch(request)))
})
