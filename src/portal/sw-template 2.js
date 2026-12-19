// Service worker of the trainer portal. Built into /portal-sw.js by vite.config.js, which fills in the
// version and the list of files of this version. Not a module of the app itself.
//
// - The app (page, scripts, styles, fonts, icons) is stored per version and served from the phone, so the
//   app opens almost instantly and also without internet.
// - A new version is downloaded in the background and waits until the trainer taps "Vernieuwen". Old and new
//   files are never mixed: every version has its own complete store.
// - API calls always go to the server and are never stored here.
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const PREFIX = 'evolve-trainer-'
const CACHE = `${PREFIX}${VERSION}`
const SHELL = '/portal/index.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener('message', (event) => {
  if (event.data === 'vernieuwen') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') {
    if (url.pathname !== '/portal' && !url.pathname.startsWith('/portal/')) return
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        return (await cache.match(SHELL, { ignoreVary: true })) ?? fetch(request)
      })(),
    )
    return
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // ignoreVary: a server may answer with "Vary: Origin", and a script loaded later (dynamic import) is
      // requested with other headers than when it was stored. The file names contain a hash, so the stored
      // file is always the right one.
      return (await cache.match(request, { ignoreVary: true })) ?? fetch(request)
    })(),
  )
})

// Push messages: ingepland, gewijzigd, geannuleerd, vergoeding gewijzigd and the reminder.
self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data ? event.data.json() : {}
  } catch {
    message = { title: 'Evolve Trainer', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Evolve Trainer', {
      body: message.body || '',
      icon: '/portal/icons/icon-192.png',
      badge: '/portal/icons/icon-192.png',
      tag: message.tag || undefined,
      data: { url: message.url || '/portal' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/portal', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (new URL(client.url).pathname.startsWith('/portal')) {
          await client.focus()
          if ('navigate' in client) await client.navigate(target)
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
