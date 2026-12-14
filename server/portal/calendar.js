// The personal calendar feed of a contractor: a long secret link that works without logging in. The token is
// stored as a keyed hash (for the lookup) and encrypted (so the portal can show the same link again).
// Renewing replaces it (the old link stops at once); blocking removes it.
import { and, eq, gte, isNull } from 'drizzle-orm'
import { contractors, plannings } from '../db/schema.js'
import { keyedHash, randomToken } from '../lib/crypto.js'
import { decryptAccessCode, encryptAccessCode } from '../lib/accessCode.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { addDays, todayInAmsterdam } from '../../shared/time.js'
import { buildFeed, subscribeLinks } from './ics.js'
import { planningQuery, toPlanningView } from './planningData.js'

const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/
// Days in the past that stay in the feed, so a contractor can look back a little in his own calendar.
export const FEED_PAST_DAYS = 90
// Recording "the calendar fetched the feed" at most once an hour keeps the database quiet.
const FETCH_RECORD_MS = 3600 * 1000

export function feedUrl(token) {
  return `${appBaseUrl()}/api/portal/agenda/${token}.ics`
}

async function storeToken(db, contractorId, now) {
  const token = randomToken(32)
  await db
    .update(contractors)
    .set({ calendarTokenHash: keyedHash(token), calendarTokenEncrypted: encryptAccessCode(token), calendarFetchedAt: null, updatedAt: now })
    .where(eq(contractors.id, contractorId))
  return token
}

// The first token, only when there is none yet. Two first visits at the same time (two tabs, a double load)
// get the same token: the one that is stored first wins and the other reads it.
async function firstToken(db, contractorId, now) {
  const token = randomToken(32)
  const [created] = await db
    .update(contractors)
    .set({ calendarTokenHash: keyedHash(token), calendarTokenEncrypted: encryptAccessCode(token), calendarFetchedAt: null, updatedAt: now })
    .where(and(eq(contractors.id, contractorId), isNull(contractors.calendarTokenEncrypted)))
    .returning({ id: contractors.id })
  if (created) return token
  const [row] = await db.select({ encrypted: contractors.calendarTokenEncrypted }).from(contractors).where(eq(contractors.id, contractorId))
  return decryptAccessCode(row.encrypted)
}

// The links for "Agenda koppelen". The first visit makes the token.
export async function calendarLinks(db, contractor, now) {
  let token = contractor.calendarTokenEncrypted ? decryptAccessCode(contractor.calendarTokenEncrypted) : null
  if (!token) token = await firstToken(db, contractor.id, now)
  const [fresh] = await db.select({ fetchedAt: contractors.calendarFetchedAt }).from(contractors).where(eq(contractors.id, contractor.id))
  return { ...subscribeLinks(feedUrl(token)), connected: Boolean(fresh?.fetchedAt), fetchedAt: fresh?.fetchedAt ?? null }
}

export async function renewCalendarToken(db, contractor, now) {
  await storeToken(db, contractor.id, now)
  const [row] = await db.select().from(contractors).where(eq(contractors.id, contractor.id))
  return calendarLinks(db, row, now)
}

// The feed for a token, or null (unknown, renewed or blocked). Only confirmed days; cancelled ones disappear.
export async function feedForToken(db, token, now) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null
  const [contractor] = await db.select().from(contractors).where(eq(contractors.calendarTokenHash, keyedHash(token)))
  if (!contractor || contractor.status !== 'actief') return null
  if (!contractor.calendarFetchedAt || now.getTime() - contractor.calendarFetchedAt.getTime() > FETCH_RECORD_MS) {
    await db.update(contractors).set({ calendarFetchedAt: now }).where(eq(contractors.id, contractor.id))
  }
  const from = addDays(todayInAmsterdam(now), -FEED_PAST_DAYS)
  const rows = await planningQuery(db)
    .where(and(eq(plannings.contractorId, contractor.id), eq(plannings.status, 'bevestigd'), gte(plannings.date, from)))
    .orderBy(plannings.date)
  return buildFeed(rows.map(toPlanningView), now)
}
