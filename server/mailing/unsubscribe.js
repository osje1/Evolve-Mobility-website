// Unsubscribing: by the link in the mail (a page with a button that POSTs), by the one click header of the
// mail program (RFC 8058, also a POST), and by a spam complaint through the webhook. A GET never changes
// anything, because mail scanners open links. Afterwards only the hash of the address is kept in
// mailing_afmeldingen; the customer rows of that address stop for good.
import { eq, sql } from 'drizzle-orm'
import { mailingUnsubscribes } from '../db/schema.js'
import { readUnsubscribeToken } from './crypto.js'

export async function unsubscribeHash(db, hash, source, now) {
  await db.insert(mailingUnsubscribes).values({ emailHash: hash, source }).onConflictDoNothing()
  if (source === 'klacht') {
    await db.update(mailingUnsubscribes).set({ source: 'klacht' }).where(eq(mailingUnsubscribes.emailHash, hash))
  }
  const reason = source === 'klacht' ? 'klacht' : 'afgemeld'
  const { rowCount } = await db.execute(sql`update mailing_klanten set gestopt_reden = ${reason}, gestopt_door = 'klant', gestopt_op = ${now},
    volgende_stap = null, volgende_verzending_op = null, bijgewerkt_op = ${now}
    where email_hash = ${hash} and (gestopt_reden is null or gestopt_reden in ('handmatig', 'onbruikbaar', 'afgemeld'))`)
  return { stopped: rowCount ?? 0 }
}

export async function unsubscribeStatus(db, token) {
  const hash = readUnsubscribeToken(token)
  if (!hash) return { valid: false, unsubscribed: false }
  const [row] = await db.select({ hash: mailingUnsubscribes.emailHash }).from(mailingUnsubscribes).where(eq(mailingUnsubscribes.emailHash, hash))
  return { valid: true, unsubscribed: Boolean(row) }
}

export async function unsubscribeByToken(db, token, now) {
  const hash = readUnsubscribeToken(token)
  if (!hash) return null
  await unsubscribeHash(db, hash, 'afmelding', now)
  return { unsubscribed: true }
}
