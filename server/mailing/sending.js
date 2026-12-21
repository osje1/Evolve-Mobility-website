// Selecting customers and sending the invitation: the preview for the confirmation window, the send itself,
// the send log and its CSV export.
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { mailingCustomers, mailingSends } from '../db/schema.js'
import { sendMail } from '../mail/mailer.js'
import { MAILING_FROM, MAILING_REPLY_TO, MAILING_STATUS_LABELS, MAILING_STEP_LABELS } from '../../shared/config.js'
import { blockerMessage, checkTemplate, renderTemplate } from '../../shared/mailingTemplate.js'
import { addDays, formatInstant, todayInAmsterdam } from '../../shared/time.js'
import { isWeekend } from '../../shared/mailingSchedule.js'
import { formatLicensePlate } from '../../shared/validation.js'
import { toCsv } from '../lib/csv.js'
import { customerTemplateValues, dealerLink, loadSettings, loadTemplates, MailingError, resolveTemplate } from './common.js'
import { customerIdsForFilters, toCustomer } from './customers.js'
import { emailHash } from './crypto.js'
import { selfTestTarget, processingAllowed } from './delivery.js'
import { sentToday } from './process.js'
import { buildMailingMail, unsubscribeUrls } from './render.js'

const SKIP_REASONS = {
  wachtrij: 'staat al in de wachtrij',
  uitnodiging: 'heeft de uitnodiging al gekregen',
  herinnering_1: 'heeft de uitnodiging al gekregen',
  herinnering_2: 'heeft de uitnodiging al gekregen',
  afgelopen: 'heeft de uitnodiging al gekregen',
  ingepland: 'heeft al een afspraak ingepland',
  afgemeld: 'heeft zich afgemeld (uitnodigingen gestopt door de klant)',
  gestopt: 'uitnodigingen gestopt door u',
  onbruikbaar: 'e-mailadres is onbruikbaar',
}

// selection: { ids: [..] } or { filters: {...} }
async function selectedRows(db, selection) {
  if (Array.isArray(selection.ids)) return customerIdsForFilters(db, { ids: selection.ids })
  return customerIdsForFilters(db, selection.filters ?? {})
}

// Working days (or all days) needed to send `count` mails with the daily limit, counting today's room.
export function throughput(count, { dailyLimit, weekdaysOnly }, today, usedToday) {
  if (count === 0) return { days: 0, lastDate: today }
  let remaining = count
  let date = today
  let days = 0
  let room = Math.max(0, dailyLimit - usedToday)
  for (;;) {
    if (!(weekdaysOnly && isWeekend(date) && days > 0)) {
      days++
      remaining -= room
      if (remaining <= 0) return { days, lastDate: date }
    }
    date = addDays(date, 1)
    room = dailyLimit
  }
}

export async function sendPreview(db, selection, now) {
  const rows = await selectedRows(db, selection)
  const customers = rows.map(toCustomer)
  const eligible = customers.filter((customer) => customer.status === 'nieuw')
  const skipped = {}
  for (const customer of customers.filter((item) => item.status !== 'nieuw')) {
    const reason = SKIP_REASONS[customer.status] ?? MAILING_STATUS_LABELS[customer.status]
    skipped[reason] = (skipped[reason] ?? 0) + 1
  }
  const templates = await loadTemplates(db)
  const brandIds = [...new Set(eligible.map((customer) => customer.brand.id))]
  const perBrand = brandIds.map((brandId) => {
    const brandName = eligible.find((customer) => customer.brand.id === brandId).brand.name
    const { template, own } = resolveTemplate(templates, brandId, 'uitnodiging')
    const check = checkTemplate(template)
    return {
      brand: { id: brandId, name: brandName },
      count: eligible.filter((customer) => customer.brand.id === brandId).length,
      own,
      sendable: check.sendable,
      problem: check.ok ? blockerMessage(check.blockers) : 'De template bevat fouten.',
    }
  })
  const settings = await loadSettings(db)
  const today = todayInAmsterdam(now)
  const usedToday = await sentToday(db, today)
  let example = null
  const first = rows.find((row) => row.status === 'nieuw')
  if (first) {
    const { template } = resolveTemplate(templates, first.merk_id, 'uitnodiging')
    const link = dealerLink((await dealerCode(db, first.dealer_id)) ?? '') ?? ''
    const rendered = renderTemplate(template, customerTemplateValues(camel(first), { brandName: first.merk_naam, dealerName: first.dealer_naam, link }))
    example = { customer: toCustomer(first), subject: rendered.subject, body: rendered.body, blocks: rendered.blocks, buttonText: rendered.buttonText, dealerName: first.dealer_naam }
  }
  return {
    total: customers.length,
    eligible: eligible.length,
    // Skipped because their invitations are stopped (by the admin or by the customer). A stopped customer
    // who booked anyway counts as "ingepland".
    stoppedSkipped: customers.filter((customer) => customer.status === 'gestopt' || customer.status === 'afgemeld').length,
    eligibleIds: eligible.map((customer) => customer.id),
    skipped: Object.entries(skipped).map(([reason, count]) => ({ reason, count })),
    perBrand,
    blocked: perBrand.some((entry) => !entry.sendable),
    example,
    paused: settings.paused,
    processingAllowed: processingAllowed(),
    dailyLimit: settings.dailyLimit,
    usedToday,
    throughput: throughput(eligible.length, settings, today, usedToday),
  }
}

function camel(row) {
  return { firstName: row.voornaam, lastName: row.achternaam, licensePlate: row.kenteken, rdwBrand: row.rdw_merk, rdwModel: row.rdw_model, model: row.model }
}

async function dealerCode(db, dealerId) {
  const { rows } = await db.execute(sql`select toegangscode_versleuteld from dealers where id = ${dealerId}`)
  return rows[0]?.toegangscode_versleuteld ?? null
}

// Queues the invitation for the selected customers that are still "Nieuw". Clicking twice queues nothing
// twice: only customers without a step and without any mail are updated.
export async function queueInvitations(db, selection, now) {
  const preview = await sendPreview(db, selection, now)
  if (preview.blocked) {
    const problems = preview.perBrand.filter((entry) => !entry.sendable).map((entry) => `${entry.brand.name}: ${entry.problem}`)
    throw new MailingError(422, 'template', `Verzenden kan nog niet. ${problems.join(' ')}`)
  }
  if (preview.eligibleIds.length === 0) return { queued: 0, preview }
  const rows = await db
    .update(mailingCustomers)
    .set({ nextStep: 'uitnodiging', nextSendAt: now, updatedAt: now })
    .where(
      and(
        inArray(mailingCustomers.id, preview.eligibleIds),
        sql`${mailingCustomers.nextStep} is null and ${mailingCustomers.lastStep} is null and ${mailingCustomers.stopReason} is null and ${mailingCustomers.deletedAt} is null`,
      ),
    )
    .returning({ id: mailingCustomers.id })
  return { queued: rows.length, preview }
}

// Test of the invitation for the first selected customer, to the admin address with [TEST].
export async function sendSelectionTest(db, selection) {
  const target = selfTestTarget()
  if (!target) throw new MailingError(503, 'admin_email_not_set', 'Er is geen beheeradres ingesteld (ADMIN_EMAIL).')
  const rows = await selectedRows(db, selection)
  const first = rows.find((row) => row.status === 'nieuw') ?? rows[0]
  if (!first) throw new MailingError(422, 'validation', 'Er is geen klant geselecteerd.')
  const templates = await loadTemplates(db)
  const { template } = resolveTemplate(templates, first.merk_id, 'uitnodiging')
  const link = dealerLink((await dealerCode(db, first.dealer_id)) ?? '')
  if (!link) throw new MailingError(422, 'dealerlink', 'De klantlink van deze dealer kan niet worden gemaakt. Vernieuw de code bij Dealers en merken.')
  const rendered = renderTemplate(template, customerTemplateValues(camel(first), { brandName: first.merk_naam, dealerName: first.dealer_naam, link }))
  const mail = buildMailingMail(
    { subject: rendered.subject, body: rendered.body, buttonText: rendered.buttonText, link },
    { dealerName: first.dealer_naam, unsubscribe: unsubscribeUrls(emailHash(target.to.toLowerCase())) },
  )
  const sent = await sendMail({ ...mail, to: target.to, subject: `${target.subjectPrefix}${mail.subject}`, from: MAILING_FROM, replyTo: MAILING_REPLY_TO })
  if (!sent.ok) throw new MailingError(502, 'mail_failed', 'De testmail kon niet worden verstuurd. Probeer het later opnieuw.')
  return { ok: true, to: target.to, customer: toCustomer(first).name || formatLicensePlate(first.kenteken) }
}

const LOG_LIMIT = 500
export const LOG_PAGE_SIZE = 50

export async function sendLog(db, { status, limit = LOG_LIMIT, offset = 0 } = {}) {
  const query = db
    .select({
      send: mailingSends,
      firstName: mailingCustomers.firstName,
      lastName: mailingCustomers.lastName,
      licensePlate: mailingCustomers.licensePlate,
    })
    .from(mailingSends)
    .innerJoin(mailingCustomers, eq(mailingCustomers.id, mailingSends.customerId))
    .where(status ? eq(mailingSends.status, status) : undefined)
    .orderBy(desc(mailingSends.claimedAt), desc(mailingSends.id))
    .limit(limit)
    .offset(offset)
  return (await query).map((row) => ({
    id: row.send.id,
    customerId: row.send.customerId,
    customerName: [row.firstName, row.lastName].filter(Boolean).join(' '),
    licensePlateFormatted: formatLicensePlate(row.licensePlate),
    step: row.send.step,
    stepLabel: MAILING_STEP_LABELS[row.send.step],
    subject: row.send.subject,
    status: row.send.status,
    error: row.send.error,
    redirected: row.send.redirected,
    plannedFor: row.send.plannedFor,
    claimedAt: row.send.claimedAt,
    sentAt: row.send.sentAt,
  }))
}

export async function exportLogCsv(db) {
  const rows = await sendLog(db, { limit: 100000 })
  return toCsv(
    ['Tijdstip', 'Klant', 'Kenteken', 'Stap', 'Onderwerp', 'Status', 'Omgeleid naar beheer', 'Fout'],
    rows.map((row) => [formatInstant(row.sentAt ?? row.claimedAt), row.customerName, row.licensePlateFormatted, row.stepLabel, row.subject, row.status, row.redirected ? 'ja' : 'nee', row.error ?? '']),
  )
}
