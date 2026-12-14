// Messages to contractors about their plannings: mail (always) and push (when the app allows it).
// Every message is a row in planning_meldingen first, so a mail that fails (for example because the daily
// limit of Resend is reached) stays visible in the dashboard and is tried again; nothing disappears silently.
import { and, asc, eq, gte, inArray, ne, or, sql } from 'drizzle-orm'
import { contractors, planningNotices, plannings } from '../db/schema.js'
import { amsterdamToInstant, addDays, todayInAmsterdam } from '../../shared/time.js'
import { SHORT_NOTICE_HOURS } from '../../shared/portal.js'
import { getPlanningView } from './planningData.js'
import { planningMail, pushMessage } from './mailTemplates.js'
import { sendPortalMail } from './mail.js'
import { hasPushSubscription, pushToContractor } from './push.js'

// A change for a day from today on, within 48 hours before its start. Never for a day in the past (for example
// a fee changed afterwards).
export function isShortNotice(planning, now) {
  if (planning.date < todayInAmsterdam(now)) return false
  const start = amsterdamToInstant(planning.date, planning.startTime)
  return start.getTime() - now.getTime() < SHORT_NOTICE_HOURS * 3600 * 1000
}

// Records the messages for a planning (inside the caller's transaction). Older unsent mails about the same
// planning are replaced: the new message describes the current situation.
export async function queueNotice(tx, { planningId, contractorId, type, dedupeKey = null, withPush = true }) {
  if (!contractorId) return []
  await tx
    .update(planningNotices)
    .set({ status: 'vervangen' })
    .where(and(eq(planningNotices.planningId, planningId), inArray(planningNotices.status, ['wachtrij', 'mislukt'])))
  const rows = [{ planningId, contractorId, type, channel: 'mail', dedupeKey }]
  if (withPush && (await hasPushSubscription(tx, contractorId))) rows.push({ planningId, contractorId, type, channel: 'push', dedupeKey: dedupeKey ? `${dedupeKey}:push` : null })
  const inserted = await tx.insert(planningNotices).values(rows).onConflictDoNothing().returning({ id: planningNotices.id })
  return inserted.map((row) => row.id)
}

// Sends the given messages. Never throws; the result of each is stored on its row.
export async function deliverNotices(db, ids, now) {
  if (ids.length === 0) return { sent: 0, failed: 0 }
  const rows = await db
    .select({ notice: planningNotices, email: contractors.email, status: contractors.status })
    .from(planningNotices)
    .innerJoin(contractors, eq(contractors.id, planningNotices.contractorId))
    .where(and(inArray(planningNotices.id, ids), inArray(planningNotices.status, ['wachtrij', 'mislukt'])))
    .orderBy(asc(planningNotices.id))
  let sent = 0
  let failed = 0
  for (const { notice, email } of rows) {
    const planning = await getPlanningView(db, notice.planningId)
    if (!planning) continue
    const shortNotice = notice.type !== 'herinnering' && isShortNotice(planning, now)
    let result
    if (notice.channel === 'mail') {
      const mail = planningMail(notice.type, planning, { shortNotice, now })
      // The same key on a retry: Resend sends a mail with a known key only once.
      result = await sendPortalMail(db, { to: email, ...mail, idempotencyKey: `planning-melding-${notice.id}` })
    } else {
      const push = await pushToContractor(db, notice.contractorId, pushMessage(notice.type, planning, { shortNotice }))
      result = push.sent > 0 ? { ok: true } : { ok: false, error: push.error }
    }
    await db
      .update(planningNotices)
      .set({
        status: result.ok ? 'verzonden' : 'mislukt',
        error: result.ok ? null : String(result.error ?? 'onbekend').slice(0, 80),
        attempts: sql`${planningNotices.attempts} + 1`,
        lastAttemptAt: now,
        sentAt: result.ok ? now : null,
      })
      .where(eq(planningNotices.id, notice.id))
    if (result.ok) sent += 1
    else failed += 1
  }
  return { sent, failed }
}

// Failed mails that still matter: everything except a reminder for a day that has passed (a changed fee
// afterwards still has to reach the contractor).
export function failedMailCondition(now) {
  return and(
    eq(planningNotices.status, 'mislukt'),
    eq(planningNotices.channel, 'mail'),
    or(gte(plannings.date, todayInAmsterdam(now)), ne(planningNotices.type, 'herinnering')),
  )
}

// Failed mails are tried again (cron and the button in the dashboard).
export async function retryFailedNotices(db, now) {
  const rows = await db
    .select({ id: planningNotices.id })
    .from(planningNotices)
    .innerJoin(plannings, eq(plannings.id, planningNotices.planningId))
    .where(failedMailCondition(now))
  return deliverNotices(
    db,
    rows.map((row) => row.id),
    now,
  )
}

// Reminders for tomorrow: one per planning (the unique key prevents doubles when the cron runs twice).
export async function sendReminders(db, now) {
  const tomorrow = addDays(todayInAmsterdam(now), 1)
  const due = await db
    .select({ id: plannings.id, contractorId: plannings.contractorId })
    .from(plannings)
    .innerJoin(contractors, eq(contractors.id, plannings.contractorId))
    .where(and(eq(plannings.date, tomorrow), eq(plannings.status, 'bevestigd'), eq(contractors.status, 'actief')))
  const ids = []
  for (const planning of due) {
    const key = `herinnering:${planning.id}:${tomorrow}`
    const rows = []
    rows.push({ planningId: planning.id, contractorId: planning.contractorId, type: 'herinnering', channel: 'mail', dedupeKey: key })
    if (await hasPushSubscription(db, planning.contractorId)) {
      rows.push({ planningId: planning.id, contractorId: planning.contractorId, type: 'herinnering', channel: 'push', dedupeKey: `${key}:push` })
    }
    const inserted = await db.insert(planningNotices).values(rows).onConflictDoNothing().returning({ id: planningNotices.id })
    ids.push(...inserted.map((row) => row.id))
  }
  return { reminders: due.length, ...(await deliverNotices(db, ids, now)) }
}
