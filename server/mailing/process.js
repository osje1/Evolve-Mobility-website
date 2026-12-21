// processDueMailings: sends the mailing mails that are due. Idempotent and safe to run many times at once.
//
// How a mail is sent exactly once:
// 1. Claim (one transaction, serialised with an advisory lock): due customers are selected with
//    FOR UPDATE SKIP LOCKED and get a row in mailing_verzendingen with status "bezig" and a snapshot of the
//    mail. Unique indexes allow only one such row per customer and step, and one per address per day.
// 2. Send, outside the transaction, with the row id as Resend idempotency key.
// 3. Record: "verzonden" and the next step, or "mislukt" when the mail service refused it.
// Right before each send the customer is checked again (pause, unsubscribed, stopped, booked, step).
// No answer from the mail service (timeout, server error): the row stays "bezig" and is sent again by a later
// run, at least 10 minutes after the claim, with the same idempotency key, so Resend never delivers it
// twice. Such a row is never released or marked "mislukt" on a refusal that says nothing about the first
// attempt (401, 403, 429). 23 hours after the claim the key may be about to expire: then the row becomes
// "onbekend" and counts as sent, because a missed reminder is better than a double one.
import { and, eq, inArray, sql } from 'drizzle-orm'
import { mailingCustomers, mailingSends, mailingSettings } from '../db/schema.js'
import { sendMail } from '../mail/mailer.js'
import { MAILING_FROM, MAILING_REPLY_TO } from '../../shared/config.js'
import { afterSend, isStepEnabled, isWeekend, nextStepAfter, planSendAt } from '../../shared/mailingSchedule.js'
import { checkTemplate, renderTemplate } from '../../shared/mailingTemplate.js'
import { todayInAmsterdam } from '../../shared/time.js'
import { logError, logInfo } from '../lib/log.js'
import { bookedByEmail, bookedByPlate, customerTemplateValues, dealerLink, loadSettings, loadTemplates, resolveTemplate } from './common.js'
import { mailingTarget, processingAllowed } from './delivery.js'
import { buildMailingMail, unsubscribeUrls } from './render.js'
import { recordSentMail } from './sentMails.js'

const LOCK_KEY = 72430001
const BATCH_SIZE = 10
const RETRY_AFTER_MS = 10 * 60 * 1000
const UNKNOWN_AFTER_MS = 23 * 60 * 60 * 1000
const MAX_FAILURE_STREAK = 3
const HOLDING = ['bezig', 'verzonden', 'onbekend']

// Mail service refusals that are not about one customer (key, domain, rate limit): stop the run.
const SERVICE_PROBLEM = new Set([401, 403, 429])

export async function sentToday(db, today) {
  const [row] = await db
    .select({ count: sql`count(*)::int` })
    .from(mailingSends)
    .where(and(eq(mailingSends.day, today), inArray(mailingSends.status, HOLDING)))
  return row.count
}

// Customers whose address was unsubscribed get the stop reason, also when they were added later.
async function applyUnsubscribes(tx, now) {
  await tx.execute(sql`update mailing_klanten k set gestopt_reden = 'afgemeld', gestopt_door = 'klant', gestopt_op = ${now}, volgende_stap = null,
    volgende_verzending_op = null, bijgewerkt_op = ${now}
    where (k.gestopt_reden is null or k.gestopt_reden in ('handmatig', 'onbruikbaar'))
    and exists (select 1 from mailing_afmeldingen a where a.email_hash = k.email_hash)`)
}

// The step a customer waits for is switched off: move to the next enabled step or end the series.
async function skipDisabledStep(tx, customer, settings, now) {
  const next = customer.lastStep ? nextStepAfter(customer.lastStep, settings) : 'uitnodiging'
  await tx
    .update(mailingCustomers)
    .set({ nextStep: next, nextSendAt: next ? planSendAt(customer.lastSentAt, next, settings) : null, updatedAt: now })
    .where(eq(mailingCustomers.id, customer.id))
}

// Marks a long unanswered claim as "onbekend" (counted as sent) and moves the customer on.
async function settleUnknown(tx, send, settings, now) {
  await tx.update(mailingSends).set({ status: 'onbekend', error: 'geen_antwoord' }).where(eq(mailingSends.id, send.id))
  const next = afterSend(send.step, send.claimedAt, settings)
  await tx
    .update(mailingCustomers)
    .set({ lastStep: send.step, lastSentAt: send.claimedAt, nextStep: next.nextStep, nextSendAt: next.nextSendAt, updatedAt: now })
    .where(and(eq(mailingCustomers.id, send.customerId), eq(mailingCustomers.nextStep, send.step)))
}

// Claims up to BATCH_SIZE mails. Returns { items, stop } where stop explains why nothing more can be sent.
async function claimBatch(db, { now, skipIds, retriedIds }) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`)
    const [settings] = await tx.select().from(mailingSettings)
    if (settings.paused) return { items: [], stop: 'gepauzeerd' }
    await applyUnsubscribes(tx, now)
    const today = todayInAmsterdam(now)
    const capacity = settings.dailyLimit - (await sentToday(tx, today))
    const items = []

    // Earlier claims without an answer: send again with the same idempotency key, or settle them. The
    // claim time is kept, so the 23 hours count from the first attempt. Each row is tried once per run.
    const notRetried = retriedIds.length ? sql`and ${mailingSends.id} <> all(${sql.param(retriedIds)}::int[])` : sql``
    const stale = await tx
      .select()
      .from(mailingSends)
      .where(and(eq(mailingSends.status, 'bezig'), sql`${mailingSends.claimedAt} < ${new Date(now.getTime() - RETRY_AFTER_MS)} ${notRetried}`))
      .limit(BATCH_SIZE)
      .for('update', { skipLocked: true })
    for (const send of stale) {
      if (now.getTime() - send.claimedAt.getTime() > UNKNOWN_AFTER_MS) {
        await settleUnknown(tx, send, settings, now)
        continue
      }
      retriedIds.push(send.id)
      items.push({ sendId: send.id, retry: true })
    }
    if (capacity <= 0) return { items, stop: items.length ? null : 'dagelijkse_limiet', settings }

    const limit = Math.min(BATCH_SIZE, capacity)
    const skip = skipIds.length ? sql`and k.id <> all(${sql.param(skipIds)}::int[])` : sql``
    const { rows } = await tx.execute(sql`
      select k.id, k.volgende_stap, k.laatste_stap, k.laatste_verzending_op, k.volgende_verzending_op, k.email_hash
      from mailing_klanten k
      join dealers d on d.id = k.dealer_id
      where k.volgende_stap is not null and k.gestopt_reden is null and k.verwijderd_op is null and k.volgende_verzending_op <= ${now}
        and d.actief ${skip}
        and not exists (select 1 from mailing_verzendingen v where v.klant_id = k.id and v.stap = k.volgende_stap
          and v.status in ('bezig', 'verzonden', 'onbekend'))
        and not exists (select 1 from mailing_verzendingen v where v.email_hash = k.email_hash and v.dag = ${today}
          and v.status in ('bezig', 'verzonden', 'onbekend'))
        and not ${bookedByPlate('k')} and not ${bookedByEmail('k')}
      order by (k.volgende_stap <> 'uitnodiging'), k.volgende_verzending_op, k.id
      limit ${limit}
      for update of k skip locked`)
    if (rows.length === 0) return { items, stop: null, settings, empty: items.length === 0 }

    const templates = await loadTemplates(tx)
    const ids = rows.map((row) => row.id)
    const details = await tx.execute(sql`
      select k.*, b.naam as merk_naam, d.naam as dealer_naam, d.toegangscode_versleuteld
      from mailing_klanten k join merken b on b.id = k.merk_id join dealers d on d.id = k.dealer_id
      where k.id = any(${sql.param(ids)}::int[])`)
    const byId = new Map(details.rows.map((row) => [row.id, row]))
    const hashesInBatch = new Set()
    const skipped = []

    for (const row of rows) {
      const customer = byId.get(row.id)
      const step = customer.volgende_stap
      const base = { id: customer.id, lastStep: customer.laatste_stap, lastSentAt: customer.laatste_verzending_op }
      if (!isStepEnabled(step, settings)) {
        await skipDisabledStep(tx, base, settings, now)
        skipped.push({ id: customer.id, reason: 'stap_uit' })
        continue
      }
      if (hashesInBatch.has(customer.email_hash)) {
        skipped.push({ id: customer.id, reason: 'adres_vandaag' })
        continue
      }
      const { template } = resolveTemplate(templates, customer.merk_id, step)
      if (!template || !checkTemplate(template).sendable) {
        skipped.push({ id: customer.id, reason: 'template' })
        continue
      }
      const link = dealerLink(customer.toegangscode_versleuteld)
      if (!link) {
        skipped.push({ id: customer.id, reason: 'dealerlink' })
        continue
      }
      const values = customerTemplateValues(
        { firstName: customer.voornaam, lastName: customer.achternaam, licensePlate: customer.kenteken, rdwBrand: customer.rdw_merk, rdwModel: customer.rdw_model, model: customer.model },
        { brandName: customer.merk_naam, dealerName: customer.dealer_naam, link },
      )
      const rendered = renderTemplate(template, values)
      const [send] = await tx
        .insert(mailingSends)
        .values({
          customerId: customer.id,
          step,
          subject: rendered.subject,
          body: rendered.body,
          buttonText: rendered.buttonText,
          link,
          status: 'bezig',
          // Raw query rows carry timestamps as text.
          plannedFor: customer.volgende_verzending_op ? new Date(customer.volgende_verzending_op) : null,
          claimedAt: now,
          day: today,
          emailHash: customer.email_hash,
        })
        .onConflictDoNothing()
        .returning({ id: mailingSends.id })
      if (!send) {
        skipped.push({ id: customer.id, reason: 'al_geclaimd' })
        continue
      }
      hashesInBatch.add(customer.email_hash)
      items.push({ sendId: send.id, retry: false })
    }
    return { items, stop: null, settings, skipped }
  })
}

// The state of the customer right before sending. Returns null when the mail may go, or the reason it may not.
async function recheck(db, send) {
  const { rows } = await db.execute(sql`
    select s.gepauzeerd, k.gestopt_reden, k.volgende_stap, k.verwijderd_op,
      exists (select 1 from mailing_afmeldingen a where a.email_hash = k.email_hash) as afgemeld,
      (${bookedByPlate('k')} or ${bookedByEmail('k')}) as ingepland
    from mailing_klanten k cross join mailing_instellingen s
    where k.id = ${send.klant_id} and s.id = 1`)
  const state = rows[0]
  if (!state || state.verwijderd_op) return 'verwijderd'
  if (state.gepauzeerd) return 'gepauzeerd'
  if (state.afgemeld) return 'afgemeld'
  if (state.gestopt_reden) return 'gestopt'
  if (state.ingepland) return 'ingepland'
  if (state.volgende_stap !== send.stap) return 'stap_gewijzigd'
  return null
}

// Sends one claimed mail and records the outcome. Never throws.
// item: { sendId, retry }. retry: an earlier attempt got no answer, so the mail may already have been delivered.
async function deliver(db, item, { now, settings }) {
  const { sendId, retry } = item
  try {
    const { rows } = await db.execute(sql`
      select v.*, k.email, k.voornaam, k.achternaam, d.naam as dealer_naam
      from mailing_verzendingen v join mailing_klanten k on k.id = v.klant_id join dealers d on d.id = k.dealer_id
      where v.id = ${sendId}`)
    const send = rows[0]
    if (!send || send.status !== 'bezig') return { kind: 'skipped' }

    const reason = await recheck(db, send)
    if (reason === 'gepauzeerd') return { kind: 'paused' }
    if (reason) {
      // A fresh claim is simply withdrawn. A retry may have been delivered before: it is closed as
      // "onbekend" (counts as sent) instead of being sent again.
      if (retry) {
        await db.update(mailingSends).set({ status: 'onbekend', error: `niet_herhaald_${reason}` }).where(and(eq(mailingSends.id, sendId), eq(mailingSends.status, 'bezig')))
      } else {
        await db.delete(mailingSends).where(and(eq(mailingSends.id, sendId), eq(mailingSends.status, 'bezig')))
      }
      return { kind: 'skipped', reason, customerId: send.klant_id }
    }

    const target = mailingTarget(send.email)
    if (!target) {
      if (!retry) await db.delete(mailingSends).where(and(eq(mailingSends.id, sendId), eq(mailingSends.status, 'bezig')))
      return { kind: 'service', error: 'admin_email_not_set' }
    }
    const mail = buildMailingMail(
      { subject: send.onderwerp, body: send.tekst, buttonText: send.knoptekst, link: send.link },
      { dealerName: send.dealer_naam, unsubscribe: unsubscribeUrls(send.email_hash) },
    )
    const message = {
      ...mail,
      to: target.to,
      subject: `${target.subjectPrefix}${mail.subject}`,
      from: MAILING_FROM,
      replyTo: MAILING_REPLY_TO,
      idempotencyKey: `mailing-${sendId}`,
    }
    const result = await sendMail(message)
    // Verzonden: the mail exactly as sent, also when it was refused. Without an answer the row stays
    // "bezig" and is recorded when a later run settles it.
    const record = (status, error = null) =>
      recordSentMail(db, {
        kind: send.stap,
        status,
        recipientEmail: send.email,
        recipientName: [send.voornaam, send.achternaam].filter(Boolean).join(' '),
        sender: MAILING_FROM,
        replyTo: MAILING_REPLY_TO,
        subject: message.subject,
        html: message.html,
        text: message.text,
        sentAt: now,
        redirected: target.redirected,
        error,
        customerId: send.klant_id,
        sendId,
      })

    if (result.ok) {
      const next = afterSend(send.stap, now, settings)
      await db.transaction(async (tx) => {
        await tx
          .update(mailingSends)
          .set({ status: 'verzonden', sentAt: now, resendId: result.id ?? null, redirected: target.redirected, error: null })
          .where(eq(mailingSends.id, sendId))
        await tx
          .update(mailingCustomers)
          .set({ lastStep: send.stap, lastSentAt: now, nextStep: next.nextStep, nextSendAt: next.nextSendAt, updatedAt: now })
          .where(and(eq(mailingCustomers.id, send.klant_id), eq(mailingCustomers.nextStep, send.stap)))
      })
      await record('verzonden')
      return { kind: 'sent', step: send.stap, redirected: target.redirected }
    }
    if (result.outcome === 'unknown') {
      // Left as "bezig": a later run sends it again with the same idempotency key. A server error also
      // stops this run.
      logInfo('mailing_unknown', { sendId, error: result.error })
      return { kind: 'unknown', error: result.error, stopRun: result.status >= 500, customerId: send.klant_id }
    }
    if (SERVICE_PROBLEM.has(result.status) || result.error === 'resend_no_api_key') {
      // Says nothing about an earlier attempt of a retry: that row stays "bezig".
      if (!retry) {
        await db.update(mailingSends).set({ status: 'mislukt', error: result.error }).where(eq(mailingSends.id, sendId))
        await record('mislukt', result.error)
      }
      return { kind: 'service', error: result.error }
    }
    await db.update(mailingSends).set({ status: 'mislukt', error: result.error }).where(eq(mailingSends.id, sendId))
    await record('mislukt', result.error)
    // 422: Resend refused this message (in practice the recipient address). Customer stops.
    if (result.status === 422) {
      await db
        .update(mailingCustomers)
        .set({ stopReason: 'onbruikbaar', stoppedBy: 'systeem', stoppedAt: now, nextStep: null, nextSendAt: null, updatedAt: now })
        .where(eq(mailingCustomers.id, send.klant_id))
      return { kind: 'permanent', error: result.error, customerId: send.klant_id, step: send.stap }
    }
    return { kind: 'failed', error: result.error, customerId: send.klant_id }
  } catch (error) {
    logError('mailing_deliver', error)
    return { kind: 'failed', error: 'exception' }
  }
}

// Fresh claims that were never attempted (the run stopped): release, so the next run picks them up again.
// Retries stay "bezig": their earlier attempt may have been delivered.
async function release(db, items) {
  const sendIds = items.filter((item) => !item.retry).map((item) => item.sendId)
  if (sendIds.length === 0) return
  await db.delete(mailingSends).where(and(inArray(mailingSends.id, sendIds), eq(mailingSends.status, 'bezig')))
}

// Undo the "onbruikbaar" marks of a failure streak: many refusals in a row point at the mail service or the
// configuration, not at the addresses.
async function undoStreak(db, streak, now) {
  for (const item of streak.filter((entry) => entry.kind === 'permanent')) {
    await db
      .update(mailingCustomers)
      .set({ stopReason: null, stoppedBy: null, stoppedAt: null, nextStep: item.step, nextSendAt: now, updatedAt: now })
      .where(and(eq(mailingCustomers.id, item.customerId), eq(mailingCustomers.stopReason, 'onbruikbaar')))
  }
}

// options: now (Date), budgetMs (time for this run), trigger ('cron', 'handmatig', 'verzenden').
// Returns a summary: { sent, failed, unknown, skipped: { reason: count }, stopped, redirected }.
export async function processDueMailings(db, { now = new Date(), budgetMs = 20000, trigger = 'handmatig' } = {}) {
  const started = Date.now()
  const summary = { sent: 0, failed: 0, unknown: 0, unusable: 0, redirected: 0, skipped: {}, stopped: null, trigger }
  if (!processingAllowed()) return { ...summary, stopped: 'preview' }
  const settings = await loadSettings(db)
  if (settings.paused) return { ...summary, stopped: 'gepauzeerd' }
  if (trigger === 'cron' && settings.weekdaysOnly && isWeekend(todayInAmsterdam(now))) return { ...summary, stopped: 'weekend' }

  const skipIds = []
  const retriedIds = []
  let streak = []
  outer: for (;;) {
    if (Date.now() - started > budgetMs) {
      summary.stopped = 'tijd'
      break
    }
    const batch = await claimBatch(db, { now, skipIds, retriedIds })
    for (const item of batch.skipped ?? []) {
      skipIds.push(item.id)
      if (item.reason !== 'stap_uit') summary.skipped[item.reason] = (summary.skipped[item.reason] ?? 0) + 1
    }
    if (batch.stop) {
      summary.stopped = batch.stop
      break
    }
    if (batch.items.length === 0) {
      if ((batch.skipped ?? []).length > 0) continue
      break
    }
    const queue = [...batch.items]
    while (queue.length) {
      if (Date.now() - started > budgetMs) {
        await release(db, queue)
        summary.stopped = 'tijd'
        break outer
      }
      const item = queue.shift()
      const result = await deliver(db, item, { now, settings: batch.settings ?? settings })
      if (result.kind === 'sent') {
        summary.sent++
        if (result.redirected) summary.redirected++
        streak = []
        continue
      }
      if (result.kind === 'paused') {
        await release(db, [item, ...queue])
        summary.stopped = 'gepauzeerd'
        break outer
      }
      if (result.kind === 'skipped') {
        if (result.reason) summary.skipped[result.reason] = (summary.skipped[result.reason] ?? 0) + 1
        if (result.customerId) skipIds.push(result.customerId)
        continue
      }
      if (result.kind === 'unknown') summary.unknown++
      else if (result.kind === 'permanent') summary.unusable++
      else summary.failed++
      // A failed customer waits for the next run, so one customer can never use up this run.
      if (result.customerId) skipIds.push(result.customerId)
      streak.push(result)
      if (result.kind === 'service' || result.stopRun || streak.length >= MAX_FAILURE_STREAK) {
        if (streak.length >= MAX_FAILURE_STREAK) await undoStreak(db, streak, now)
        await release(db, queue)
        summary.stopped = 'mailservice'
        summary.error = result.error
        break outer
      }
    }
  }
  logInfo('mailing_run', { ...summary })
  return summary
}
