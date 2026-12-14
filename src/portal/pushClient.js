// Push messages on this device: asking permission, subscribing and telling the server.
import { portalApi } from './portalApi.js'

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
}

// 'ready': can be turned on. 'aan': already on. 'installeren': iPhone/iPad, only from the home screen app.
// 'geweigerd': blocked in the settings. 'niet': this browser cannot.
export async function pushState() {
  if (isIos() && !isStandalone()) return 'installeren'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'niet'
  if (Notification.permission === 'denied') return 'geweigerd'
  const registration = await navigator.serviceWorker.getRegistration('/portal')
  if (!registration) return 'niet'
  const subscription = await registration.pushManager.getSubscription()
  return subscription && Notification.permission === 'granted' ? 'aan' : 'ready'
}

function keyBytes(base64) {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
}

// Asks permission (must follow a tap) and subscribes. Returns the new state.
export async function enablePush(publicKey) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'geweigerd' : 'ready'
  const registration = await navigator.serviceWorker.getRegistration('/portal')
  if (!registration) return 'niet'
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }))
  await portalApi('/push', { method: 'POST', body: subscription.toJSON() })
  return 'aan'
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.getRegistration('/portal')
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) {
    await portalApi('/push/uit', { method: 'POST', body: { endpoint: subscription.endpoint } })
    await subscription.unsubscribe()
  }
  return 'ready'
}
