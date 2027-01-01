// The offline copy of the app itself. Never holds anything about a person: /api is left alone.
// scripts/make-sw.mjs fills in the two values below after each build
const CACHE = '__CACHE__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('propack-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const saved = (key) => caches.open(CACHE).then((c) => c.match(key))

/** The newest page when the internet is good; the saved one when it is slow, gone or the site is in trouble */
async function page(request) {
  const copy = await saved('/')
  if (!copy) return fetch(request)
  const slow = new Promise((done) => setTimeout(done, 3000, copy))
  const fresh = fetch(request).then((r) => (r.status >= 500 ? copy : r), () => copy)
  return Promise.race([fresh, slow])
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') e.respondWith(page(e.request))
  // Files with a fingerprint in the name never change. Fonts do not either
  else if (/^\/(assets|fonts)\//.test(url.pathname)) e.respondWith(saved(url.pathname).then((r) => r ?? fetch(e.request)))
  else if (FILES.includes(url.pathname)) e.respondWith(fetch(e.request).catch(() => saved(url.pathname)))
})
