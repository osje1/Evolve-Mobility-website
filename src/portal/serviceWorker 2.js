// Registers the service worker (production only) and reports when a new version is ready.
let waiting = null
const listeners = new Set()

function setWaiting(worker) {
  waiting = worker
  for (const listener of listeners) listener(Boolean(worker))
}

export function onUpdateReady(listener) {
  listeners.add(listener)
  listener(Boolean(waiting))
  return () => listeners.delete(listener)
}

// "Nieuwe versie, tik om te vernieuwen": activate the waiting version and reload once it controls the page.
export function applyUpdate() {
  if (!waiting) {
    window.location.reload()
    return
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting.postMessage('vernieuwen')
}

export async function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null
  try {
    const registration = await navigator.serviceWorker.register('/portal-sw.js', { scope: '/portal' })
    if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting)
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing
      worker?.addEventListener('statechange', () => {
        // Only an update waits; the very first install takes over without a message.
        if (worker.state === 'installed' && navigator.serviceWorker.controller) setWaiting(worker)
      })
    })
    // Check for a new version when the app comes back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {})
    })
    return registration
  } catch {
    return null
  }
}
