// Versión = un deploy (inyectada en build: mismo id que native-version.json y meta nequi-build-id)
const CACHE_VERSION = 'deploy-20261226-000001'
const CACHE_NAME = `nequi-${CACHE_VERSION}`

const NETWORK_ONLY = [
  '/sw.js',
  '/native-version.json',
  '/manifest.json',
]

function sameOrigin(url) {
  return url.origin === self.location.origin
}

function mustUseNetwork(url, request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return true
  if (!sameOrigin(url)) return true
  if (NETWORK_ONLY.some((p) => url.pathname === p || url.pathname.endsWith(p))) return true
  if (url.pathname.includes('/api/')) return true
  return false
}

function isHtmlNavigation(request) {
  if (request.mode === 'navigate') return true
  return (request.headers.get('accept') || '').includes('text/html')
}

function okToCache(response) {
  if (!response || !response.ok) return false
  const ct = (response.headers.get('content-type') || '').toLowerCase()
  return !ct.includes('text/html')
}

async function fromCache(request) {
  const cache = await caches.open(CACHE_NAME)
  return cache.match(request)
}

async function fetchStatic(request) {
  let response = await fetch(request)
  const ct = ((response && response.headers.get('content-type')) || '').toLowerCase()
  // CDN a veces devolvió index.html en la URL del .js (fallback SPA cacheado).
  if (response && ct.includes('text/html')) {
    response = await fetch(request, { cache: 'reload' })
  }
  return response
}

async function networkFirstStatic(request) {
  try {
    const response = await fetchStatic(request)
    const ct = ((response && response.headers.get('content-type')) || '').toLowerCase()
    if (ct.includes('text/html')) {
      const hit = await fromCache(request)
      if (hit && okToCache(hit)) return hit
      return new Response('Asset unavailable', { status: 502, headers: { 'Content-Type': 'text/plain' } })
    }
    if (okToCache(response)) {
      const cache = await caches.open(CACHE_NAME)
      await cache.put(request, response.clone())
    }
    return response
  } catch (err) {
    const hit = await fromCache(request)
    if (hit && okToCache(hit)) return hit
    throw err
  }
}

/** HTML siempre por red si hay conexión (no guardar shell: evita morado por HTML/JS mezclados). */
async function navigationNetworkOnly(request) {
  try {
    return await fetch(request)
  } catch (_) {
    const shell =
      (await fromCache(request)) ||
      (await fromCache('/index.html')) ||
      (await fromCache('/200.html'))
    if (shell) return shell
    return new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  let url
  try {
    url = new URL(event.request.url)
  } catch {
    return
  }
  if (mustUseNetwork(url, event.request)) return

  if (isHtmlNavigation(event.request)) {
    event.respondWith(navigationNetworkOnly(event.request))
    return
  }

  if (/\.(js|css|woff2?|ttf|otf|png|jpe?g|gif|webp|svg|ico|wasm|lottie)$/i.test(url.pathname) || url.pathname.includes('/assets/')) {
    event.respondWith(networkFirstStatic(event.request))
  }
})

self.addEventListener('message', (event) => {
  const data = event.data
  if (data && data.type === 'SKIP_WAITING') self.skipWaiting()
  if (data && data.type === 'SHOW_NOTIFICATION') {
    const { title, body, data: notifData, delay = 0 } = data
    setTimeout(() => {
      self.registration
        .showNotification(title || 'Nequi', {
          body: body || 'Tienes una nueva notificación',
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: notifData || {},
          tag: 'nequi-local-notification',
          vibrate: [200, 100, 200],
        })
        .catch(() => {})
    }, delay)
  }
})

self.addEventListener('push', (event) => {
  let data = {}
  if (event.data) {
    try {
      data = event.data.json()
    } catch {
      data = { title: 'Nequi', body: event.data.text() }
    }
  }
  const fcmData = data?.data && typeof data.data === 'object' ? data.data : data || {}
  const clickUrl = fcmData.url || data.url || ''
  event.waitUntil(
    self.registration.showNotification(data.title || 'Nequi', {
      body: data.body || fcmData.body || 'Tienes una nueva notificación',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      image: data.image,
      data: { ...fcmData, url: clickUrl },
      tag: data.tag || 'nequi-notification',
      vibrate: [200, 100, 200],
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  let urlToOpen = data.url || data.action_url || '/'

  if (event.action === 'transaction_received') urlToOpen = '/movements'
  else if (event.action === 'payment_reminder') urlToOpen = '/payments'
  else if (event.action === 'security_alert') urlToOpen = '/security'

  const external = /^https?:\/\//i.test(urlToOpen)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (external && self.clients.openWindow) return self.clients.openWindow(urlToOpen)
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(urlToOpen)
          }
          return client.focus()
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(urlToOpen)
    })
  )
})