// Resend webhooks (signed by Svix): bounces and spam complaints. Without RESEND_WEBHOOK_SECRET or without a
// valid signature the request is refused with 401. Everything also works without the webhook; it only
// stops a series sooner after a hard bounce or a complaint.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { mailingSends } from '../db/schema.js'
import { logInfo } from '../lib/log.js'
import { unsubscribeHash } from './unsubscribe.js'

const TOLERANCE_SECONDS = 5 * 60

// Checks the svix-id, svix-timestamp and svix-signature headers: HMAC-SHA256 over "id.timestamp.body"
// with the base64 part of the whsec_ secret. The header may list several "v1,<signature>" values.
export function verifyWebhook(secret, headers, body, now = new Date()) {
  if (!secret) return false
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatures = headers.get('svix-signature')
  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp)) return false
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false
  let key
  try {
    key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64')
  } catch {
    return false
  }
  if (key.length === 0) return false
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest()
  return signatures.split(' ').some((entry) => {
    const [version, value] = entry.split(',')
    if (version !== 'v1' || !value) return false
    const given = Buffer.from(value, 'base64')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

// Handles one verified event. Only mails of the mailing are looked at; booking mails are ignored.
export async function handleWebhookEvent(db, event, now) {
  const type = event?.type
  const resendId = event?.data?.email_id
  if (!resendId || !['email.bounced', 'email.complained', 'email.suppressed'].includes(type)) return { handled: false }
  const [send] = await db
    .select({ id: mailingSends.id, customerId: mailingSends.customerId, emailHash: mailingSends.emailHash, redirected: mailingSends.redirected })
    .from(mailingSends)
    .where(eq(mailingSends.resendId, resendId))
  // Unknown id (a booking mail) or a mail that went to the admin address instead of the customer.
  if (!send || send.redirected) return { handled: false }

  if (type === 'email.complained') {
    await unsubscribeHash(db, send.emailHash, 'klacht', now)
    logInfo('mailing_complaint', { sendId: send.id })
    return { handled: true, action: 'klacht' }
  }
  const bounceType = String(event.data?.bounce?.type ?? '').toLowerCase()
  // A temporary bounce (mailbox full and the like) does not stop the series. A hard bounce stops every
  // customer row with this address.
  if (type === 'email.bounced' && bounceType !== 'permanent') return { handled: false }
  await db.execute(sql`update mailing_klanten set gestopt_reden = 'onbruikbaar', gestopt_door = 'systeem', gestopt_op = ${now}, volgende_stap = null,
    volgende_verzending_op = null, bijgewerkt_op = ${now}
    where email_hash = ${send.emailHash} and gestopt_reden is null`)
  await db.update(mailingSends).set({ error: type === 'email.suppressed' ? 'onderdrukt' : 'bounce' }).where(eq(mailingSends.id, send.id))
  logInfo('mailing_bounce', { sendId: send.id })
  return { handled: true, action: 'onbruikbaar' }
}
