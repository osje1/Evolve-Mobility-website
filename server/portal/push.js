// Web Push to the portal app (Android, and iPhone/iPad from iOS 16.4 when the app is on the home screen).
// Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT. Without them push is skipped quietly; the
// mail always goes out.
import webpush from 'web-push'
import { eq } from 'drizzle-orm'
import { pushSubscriptions } from '../db/schema.js'

// Tests replace the sender to see what would be pushed.
let testSender = null
export const pushOutbox = []
export function usePushTestSender(enabled) {
  testSender = enabled ? async (subscription, payload) => pushOutbox.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) }) : null
  pushOutbox.length = 0
}

export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) || Boolean(testSender)
}

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? null
}

export async function savePushSubscription(db, contractorId, input) {
  await db
    .insert(pushSubscriptions)
    .values({ contractorId, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { contractorId, p256dh: input.keys.p256dh, auth: input.keys.auth } })
}

export async function removePushSubscription(db, contractorId, endpoint) {
  const rows = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))
  for (const row of rows) if (row.contractorId === contractorId) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, row.id))
}

export async function hasPushSubscription(db, contractorId) {
  const rows = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.contractorId, contractorId)).limit(1)
  return rows.length > 0
}

// Sends one message to every device of the contractor. Returns { sent, failed, error }.
export async function pushToContractor(db, contractorId, message) {
  const devices = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.contractorId, contractorId))
  if (devices.length === 0) return { sent: 0, failed: 0, error: 'geen_apparaat' }
  if (!pushConfigured()) return { sent: 0, failed: devices.length, error: 'push_niet_ingesteld' }
  const payload = JSON.stringify(message)
  let sent = 0
  let failed = 0
  let error = null
  for (const device of devices) {
    const subscription = { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }
    try {
      if (testSender) await testSender(subscription, payload)
      else {
        await webpush.sendNotification(subscription, payload, {
          vapidDetails: { subject: process.env.VAPID_SUBJECT ?? 'mailto:info@evolvemobility.nl', publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY },
          TTL: 24 * 3600,
          timeout: 8000,
        })
      }
      sent += 1
    } catch (caught) {
      failed += 1
      error = `push_${caught?.statusCode ?? 'fout'}`
      // The device unsubscribed or the subscription expired: forget it.
      if (caught?.statusCode === 404 || caught?.statusCode === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, device.id))
    }
  }
  return { sent, failed, error }
}
