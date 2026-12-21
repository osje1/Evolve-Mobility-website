// Mailing customers: list with filters and derived status, add, edit, delete, stop and resume,
// import (preview and save) and the RDW lookup (reusing the booking system's RDW connection).
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { brands, dealers, mailingCustomers, mailingSends, mailingUnsubscribes } from '../db/schema.js'
import { lookupVehicle, VehicleError } from '../services/vehicle.js'
import { mapRdwBrand, rdwVehicleDisplay } from '../../shared/brandAliases.js'
import { parseImportText } from '../../shared/mailingImport.js'
import { nextStepAfter, planSendAt } from '../../shared/mailingSchedule.js'
import { FUEL_LABELS } from '../../shared/vehicle.js'
import { formatLicensePlate, isValidLicensePlate, normalizeLicensePlate } from '../../shared/validation.js'
import { MAILING_STATUS_LABELS, MAILING_STEP_LABELS } from '../../shared/config.js'
import { formatInstant, todayInAmsterdam } from '../../shared/time.js'
import { toCsv } from '../lib/csv.js'
import { emailHash, normalizeMailingEmail } from './crypto.js'
import { bookedBySql, loadSettings, MailingError, statusSql } from './common.js'

const SORTS = {
  naam: sql`lower(coalesce(k.achternaam, '')), lower(coalesce(k.voornaam, '')), k.id`,
  nieuwste: sql`k.aangemaakt_op desc, k.id desc`,
  laatste_mail: sql`k.laatste_verzending_op desc nulls last, k.id desc`,
  volgende_mail: sql`k.volgende_verzending_op asc nulls last, k.id`,
  status: sql`status, k.id`,
  verwijderd: sql`k.verwijderd_op desc, k.id desc`,
}

export const LIST_LIMIT = 2000
export const PAGE_SIZE = 50

// Stop reasons that mean "uitnodigingen gestopt": by the admin, or by the customer (unsubscribe link or
// spam complaint). An unusable address has its own status.
export const STOPPED_REASONS = ['handmatig', 'afgemeld', 'klacht']
const SELF_UNSUBSCRIBED = ['afgemeld', 'klacht']

// filters: { dealer, merk, status, lijst, zoek, uitnodigingen, sort, ids }. offset and limit page the list.
export function readCustomerFilters(url) {
  const get = (name) => url.searchParams.get(name) ?? ''
  return {
    dealer: get('dealer'),
    merk: get('merk'),
    status: get('status'),
    lijst: get('lijst'),
    zoek: get('zoek'),
    uitnodigingen: get('uitnodigingen'),
    sort: get('sort'),
    offset: get('offset'),
    limit: get('limit'),
  }
}

// Customers under "Recent verwijderd" are kept for 30 days, then removed for good.
export const DELETED_RETENTION_DAYS = 30

// filters.deleted: true lists only removed customers ("Recent verwijderd"); otherwise they never count.
function whereClause(filters) {
  const parts = [filters.deleted ? sql`k.verwijderd_op is not null` : sql`k.verwijderd_op is null`]
  const dealerId = Number(filters.dealer)
  if (Number.isInteger(dealerId) && dealerId > 0) parts.push(sql`k.dealer_id = ${dealerId}`)
  const brandId = Number(filters.merk)
  if (Number.isInteger(brandId) && brandId > 0) parts.push(sql`k.merk_id = ${brandId}`)
  if (filters.lijst) parts.push(sql`k.lijst = ${String(filters.lijst)}`)
  if (filters.uitnodigingen === 'gestopt') parts.push(sql`k.gestopt_reden in ('handmatig', 'afgemeld', 'klacht')`)
  if (filters.uitnodigingen === 'actief') parts.push(sql`k.gestopt_reden is null`)
  if (Array.isArray(filters.ids)) parts.push(sql`k.id = any(${sql.param(filters.ids)}::int[])`)
  const search = String(filters.zoek ?? '').trim()
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
    const plate = normalizeLicensePlate(search)
    parts.push(sql`(coalesce(k.voornaam, '') || ' ' || coalesce(k.achternaam, '') ilike ${like} or k.email ilike ${like}
      ${plate ? sql`or k.kenteken like ${`%${plate}%`}` : sql``})`)
  }
  if (filters.anyState) parts.shift()
  return sql.join(parts, sql` and `)
}

// offset/total: with { count: true } every row carries the total number of matches (one query, no second
// round trip for the count).
async function queryCustomers(db, filters, { limit = LIST_LIMIT, offset = 0, count = false } = {}) {
  const sort = SORTS[filters.sort] ?? SORTS.naam
  const statusFilter = filters.status && MAILING_STATUS_LABELS[filters.status] ? sql`where status = ${filters.status}` : sql``
  const { rows } = await db.execute(sql`
    select *${count ? sql`, count(*) over ()::int as totaal` : sql``} from (
      select k.*, b.naam as merk_naam, d.naam as dealer_naam, ${statusSql('k')} as status, ${bookedBySql('k')} as ingepland_op
      from mailing_klanten k join merken b on b.id = k.merk_id join dealers d on d.id = k.dealer_id
      where ${whereClause(filters)}
    ) k ${statusFilter}
    order by ${sort}
    limit ${limit + 1} offset ${offset}`)
  return { rows: rows.slice(0, limit), truncated: rows.length > limit, total: count ? (rows[0]?.totaal ?? null) : null }
}

export function toCustomer(row) {
  const vehicle =
    row.rdw_status === 'gevonden'
      ? { ...rdwVehicleDisplay({ brand: row.rdw_merk, model: row.rdw_model }), fuel: row.rdw_brandstof, fuelLabel: FUEL_LABELS[row.rdw_brandstof] ?? null }
      : null
  return {
    id: row.id,
    dealer: { id: row.dealer_id, name: row.dealer_naam },
    brand: { id: row.merk_id, name: row.merk_naam },
    firstName: row.voornaam,
    lastName: row.achternaam,
    name: [row.voornaam, row.achternaam].filter(Boolean).join(' '),
    email: row.email,
    licensePlate: row.kenteken,
    licensePlateFormatted: formatLicensePlate(row.kenteken),
    list: row.lijst,
    model: row.model ?? vehicle?.model ?? null,
    rdw: {
      status: row.rdw_status,
      brand: vehicle?.brand ?? null,
      model: vehicle?.model ?? null,
      fuel: row.rdw_brandstof,
      fuelLabel: vehicle?.fuelLabel ?? null,
      electric: row.rdw_elektrisch,
      registeredOn: row.rdw_datum_tenaamstelling,
    },
    status: row.status,
    statusLabel: MAILING_STATUS_LABELS[row.status],
    bookedBy: row.ingepland_op,
    nextStep: row.volgende_stap,
    nextSendAt: row.volgende_verzending_op,
    lastStep: row.laatste_stap,
    lastSentAt: row.laatste_verzending_op,
    stopReason: row.gestopt_reden,
    stoppedAt: row.gestopt_op ?? null,
    stoppedBy: row.gestopt_door ?? null,
    invitationsStopped: STOPPED_REASONS.includes(row.gestopt_reden),
    createdAt: row.aangemaakt_op,
    deletedAt: row.verwijderd_op ?? null,
  }
}

export async function listNames(db) {
  const { rows } = await db.execute(sql`select lijst, count(*)::int as aantal from mailing_klanten where verwijderd_op is null group by lijst order by lijst`)
  return rows.map((row) => ({ name: row.lijst, count: row.aantal }))
}

// Without a limit the first LIST_LIMIT customers (as before). The dashboard asks for PAGE_SIZE at a time
// with an offset, and gets the total of the filter, so "select all in this filter" still covers everything.
export async function listCustomers(db, filters) {
  const paged = filters.limit !== undefined && filters.limit !== ''
  const limit = paged ? Math.max(1, Math.min(LIST_LIMIT, Number.parseInt(filters.limit, 10) || PAGE_SIZE)) : LIST_LIMIT
  const offset = Math.max(0, Math.min(1000000, Number.parseInt(filters.offset ?? '0', 10) || 0))
  const [result, lists] = await Promise.all([queryCustomers(db, filters, { limit, offset, count: true }), offset === 0 ? listNames(db) : null])
  let total = result.total
  if (total === null) total = offset > 0 ? await countCustomers(db, filters) : 0
  return {
    customers: result.rows.map(toCustomer),
    truncated: !paged && result.truncated,
    total,
    offset,
    hasMore: offset + result.rows.length < total,
    ...(lists ? { lists } : {}),
  }
}

async function countCustomers(db, filters) {
  const statusFilter = filters.status && MAILING_STATUS_LABELS[filters.status] ? sql`where status = ${filters.status}` : sql``
  const { rows } = await db.execute(sql`select count(*)::int as totaal from (select ${statusSql('k')} as status from mailing_klanten k where ${whereClause(filters)}) k ${statusFilter}`)
  return rows[0].totaal
}

export async function customerIdsForFilters(db, filters) {
  const { rows } = await queryCustomers(db, filters, { limit: 100000 })
  return rows
}

// Counts per status, for the top of the Mailing page.
export async function statusCounts(db) {
  const { rows } = await db.execute(sql`select status, count(*)::int as aantal from (select ${statusSql('k')} as status from mailing_klanten k where k.verwijderd_op is null) s group by status`)
  const counts = Object.fromEntries(Object.keys(MAILING_STATUS_LABELS).map((status) => [status, 0]))
  for (const row of rows) counts[row.status] = row.aantal
  return counts
}

export async function getCustomer(db, id) {
  const { rows } = await queryCustomers(db, { ids: [id], anyState: true }, { limit: 1 })
  if (!rows[0]) return null
  const unsubscribedAddress = await isUnsubscribed(db, rows[0].email_hash)
  const sends = await db
    .select({
      id: mailingSends.id,
      step: mailingSends.step,
      status: mailingSends.status,
      subject: mailingSends.subject,
      error: mailingSends.error,
      redirected: mailingSends.redirected,
      plannedFor: mailingSends.plannedFor,
      claimedAt: mailingSends.claimedAt,
      sentAt: mailingSends.sentAt,
    })
    .from(mailingSends)
    .where(eq(mailingSends.customerId, id))
    .orderBy(asc(mailingSends.claimedAt), asc(mailingSends.id))
  const bookings = await db.execute(sql`select bo.id, bo.datum, bo.starttijd, bo.status, bo.kenteken = k.kenteken as zelfde_kenteken
    from boekingen bo join mailing_klanten k on k.id = ${id}
    where bo.dealer_id = k.dealer_id and (bo.kenteken = k.kenteken or lower(bo.email) = k.email)
    order by bo.datum desc`)
  return {
    ...toCustomer(rows[0]),
    unsubscribedAddress,
    sends: sends.map((send) => ({ ...send, stepLabel: MAILING_STEP_LABELS[send.step] })),
    bookings: bookings.rows.map((row) => ({ id: row.id, date: row.datum, startTime: String(row.starttijd).slice(0, 5), status: row.status, samePlate: row.zelfde_kenteken })),
  }
}

// RDW data for a plate, mapped to our brands. Never throws for an unreachable RDW.
export async function rdwForPlate(db, plate, brandList) {
  const list = brandList ?? (await db.select({ id: brands.id, name: brands.name }).from(brands))
  try {
    const result = await lookupVehicle(plate)
    if (result.status !== 'gevonden') return { status: result.status }
    const display = rdwVehicleDisplay(result)
    const mapped = mapRdwBrand(result.brand, list)
    return {
      status: 'gevonden',
      rawBrand: result.brand,
      rawModel: result.model,
      brand: display.brand,
      model: display.model,
      fuel: result.fuel,
      fuelLabel: FUEL_LABELS[result.fuel] ?? null,
      electric: result.fuel === 'elektrisch',
      registeredOn: result.registeredOn ?? null,
      brandId: mapped?.id ?? null,
      brandName: mapped?.name ?? null,
    }
  } catch (error) {
    if (error instanceof VehicleError && error.status === 422) return { status: 'ongeldig' }
    return { status: 'niet_bereikbaar' }
  }
}

export async function rdwForPlates(db, plates) {
  const list = await db.select({ id: brands.id, name: brands.name }).from(brands)
  return Promise.all(plates.map(async (plate) => ({ plate: normalizeLicensePlate(plate), ...(await rdwForPlate(db, plate, list)) })))
}

function rdwColumns(rdw, now) {
  if (!rdw) return {}
  if (rdw.status !== 'gevonden') {
    return { rdwStatus: rdw.status === 'niet_gevonden' ? 'niet_gevonden' : 'niet_bereikbaar', rdwBrand: null, rdwModel: null, rdwFuel: null, rdwElectric: null, rdwRegisteredOn: null, rdwCheckedAt: now }
  }
  return {
    rdwStatus: 'gevonden',
    rdwBrand: rdw.rawBrand ?? rdw.brand ?? null,
    rdwModel: rdw.rawModel ?? rdw.model ?? null,
    rdwFuel: rdw.fuel ?? null,
    rdwElectric: rdw.fuel ? rdw.fuel === 'elektrisch' : null,
    rdwRegisteredOn: rdw.registeredOn ?? null,
    rdwCheckedAt: now,
  }
}

async function assertDealerAndBrand(db, dealerId, brandId) {
  const [dealer] = await db.select({ id: dealers.id }).from(dealers).where(eq(dealers.id, dealerId))
  if (!dealer) throw new MailingError(422, 'validation', 'Kies een dealer.', { fields: { dealerId: 'Kies een dealer.' } })
  const [brand] = await db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId))
  if (!brand) throw new MailingError(422, 'validation', 'Kies een merk.', { fields: { merkId: 'Kies een merk.' } })
}

async function isUnsubscribed(db, hash) {
  const [row] = await db.select({ hash: mailingUnsubscribes.emailHash }).from(mailingUnsubscribes).where(eq(mailingUnsubscribes.emailHash, hash))
  return Boolean(row)
}

// Other customers (any dealer) with the same address but another plate (allowed, with a warning).
async function sameEmailOthers(db, { email, plate, excludeId }) {
  const rows = await db
    .select({ id: mailingCustomers.id, plate: mailingCustomers.licensePlate })
    .from(mailingCustomers)
    .where(and(eq(mailingCustomers.email, email), sql`${mailingCustomers.licensePlate} <> ${plate}`, excludeId ? sql`${mailingCustomers.id} <> ${excludeId}` : sql`true`))
  return [...new Set(rows.map((row) => formatLicensePlate(row.plate)))]
}

// input: { dealerId, merkId, voornaam, achternaam, email, kenteken, lijst, model?, rdw? } (validated by the schema)
export async function createCustomer(db, input, now) {
  await assertDealerAndBrand(db, input.dealerId, input.merkId)
  const hash = emailHash(input.email)
  if (await isUnsubscribed(db, hash)) {
    throw new MailingError(409, 'afgemeld', 'Dit e-mailadres heeft zich afgemeld en kan niet worden toegevoegd.', { fields: { email: 'Dit adres heeft zich afgemeld.' } })
  }
  const [existing] = await db
    .select({ id: mailingCustomers.id, deletedAt: mailingCustomers.deletedAt })
    .from(mailingCustomers)
    .where(and(eq(mailingCustomers.dealerId, input.dealerId), eq(mailingCustomers.licensePlate, input.kenteken)))
  if (existing?.deletedAt) {
    throw new MailingError(409, 'dubbel', `Kenteken ${formatLicensePlate(input.kenteken)}: ${DELETED_DUPLICATE}`, {
      fields: { kenteken: DELETED_DUPLICATE },
      existingId: existing.id,
    })
  }
  if (existing) {
    throw new MailingError(409, 'dubbel', `Kenteken ${formatLicensePlate(input.kenteken)} staat al in de lijst van deze dealer.`, {
      fields: { kenteken: 'Dit kenteken staat al in de lijst van deze dealer.' },
      existingId: existing.id,
    })
  }
  const rdw = input.rdw ?? (await rdwForPlate(db, input.kenteken))
  const warnings = (await sameEmailOthers(db, { email: input.email, plate: input.kenteken })).map(
    (plate) => `Dit e-mailadres staat ook bij kenteken ${plate}.`,
  )
  const [row] = await db
    .insert(mailingCustomers)
    .values({
      dealerId: input.dealerId,
      brandId: input.merkId,
      firstName: input.voornaam,
      lastName: input.achternaam,
      email: input.email,
      emailHash: hash,
      licensePlate: input.kenteken,
      list: input.lijst ?? '',
      model: input.model || null,
      ...rdwColumns(rdw, now),
    })
    .returning({ id: mailingCustomers.id })
  return { customer: await getCustomer(db, row.id), warnings }
}

export async function updateCustomer(db, id, input, now) {
  const [current] = await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id))
  if (!current) return null
  await assertDealerAndBrand(db, input.dealerId, input.merkId)
  const [clash] = await db
    .select({ id: mailingCustomers.id, deletedAt: mailingCustomers.deletedAt })
    .from(mailingCustomers)
    .where(and(eq(mailingCustomers.dealerId, input.dealerId), eq(mailingCustomers.licensePlate, input.kenteken), sql`${mailingCustomers.id} <> ${id}`))
  if (clash) {
    const text = clash.deletedAt ? DELETED_DUPLICATE : 'Dit kenteken staat al in de lijst van deze dealer.'
    throw new MailingError(409, 'dubbel', clash.deletedAt ? `Kenteken ${formatLicensePlate(input.kenteken)}: ${DELETED_DUPLICATE}` : `Kenteken ${formatLicensePlate(input.kenteken)} staat al in de lijst van deze dealer.`, {
      fields: { kenteken: text },
    })
  }
  const hash = emailHash(input.email)
  if (hash !== current.emailHash && (await isUnsubscribed(db, hash))) {
    throw new MailingError(409, 'afgemeld', 'Dit e-mailadres heeft zich afgemeld.', { fields: { email: 'Dit adres heeft zich afgemeld.' } })
  }
  const plateChanged = input.kenteken !== current.licensePlate
  const rdw = plateChanged ? (input.rdw ?? (await rdwForPlate(db, input.kenteken))) : null
  await db
    .update(mailingCustomers)
    .set({
      dealerId: input.dealerId,
      brandId: input.merkId,
      firstName: input.voornaam,
      lastName: input.achternaam,
      email: input.email,
      emailHash: hash,
      licensePlate: input.kenteken,
      list: input.lijst ?? current.list,
      model: input.model === undefined ? current.model : input.model || null,
      ...rdwColumns(rdw, now),
      updatedAt: now,
    })
    .where(eq(mailingCustomers.id, id))
  const warnings = (await sameEmailOthers(db, { email: input.email, plate: input.kenteken, excludeId: id })).map(
    (plate) => `Dit e-mailadres staat ook bij kenteken ${plate}.`,
  )
  return { customer: await getCustomer(db, id), warnings }
}

export async function refreshRdw(db, id, now) {
  const [current] = await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id))
  if (!current) return null
  const rdw = await rdwForPlate(db, current.licensePlate)
  await db.update(mailingCustomers).set({ ...rdwColumns(rdw, now), updatedAt: now }).where(eq(mailingCustomers.id, id))
  return getCustomer(db, id)
}

const DELETED_DUPLICATE = 'Dit kenteken staat in Recent verwijderd. Zet de klant daar terug.'

// Moves customers to "Recent verwijderd". No mail goes out to them; their series stays as it was, so
// putting them back continues where they were.
export async function deleteCustomers(db, ids, now) {
  if (ids.length === 0) return { count: 0 }
  const rows = await db
    .update(mailingCustomers)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(inArray(mailingCustomers.id, ids), sql`${mailingCustomers.deletedAt} is null`))
    .returning({ id: mailingCustomers.id })
  return { count: rows.length }
}

export async function deleteCustomer(db, id, now) {
  const [row] = await db.select({ id: mailingCustomers.id }).from(mailingCustomers).where(eq(mailingCustomers.id, id))
  if (!row) return false
  await deleteCustomers(db, [id], now)
  return true
}

export async function restoreCustomers(db, ids, now) {
  if (ids.length === 0) return { count: 0 }
  const rows = await db
    .update(mailingCustomers)
    .set({ deletedAt: null, updatedAt: now })
    .where(and(inArray(mailingCustomers.id, ids), sql`${mailingCustomers.deletedAt} is not null`))
    .returning({ id: mailingCustomers.id })
  return { count: rows.length }
}

// Removes customers for good once they have been under "Recent verwijderd" for 30 days (their log goes
// with them). Runs with the daily cron and whenever the Mailing page or Recent verwijderd is opened.
export async function purgeDeletedCustomers(db, now) {
  const cutoff = new Date(now.getTime() - DELETED_RETENTION_DAYS * 86400000)
  const rows = await db
    .delete(mailingCustomers)
    .where(sql`${mailingCustomers.deletedAt} is not null and ${mailingCustomers.deletedAt} <= ${cutoff}`)
    .returning({ id: mailingCustomers.id })
  return { count: rows.length }
}

// Removes the selected customers for good, but only those already under "Recent verwijderd" (their log
// goes with them). Used for the manual "Definitief verwijderen" there.
export async function purgeCustomers(db, ids) {
  if (ids.length === 0) return { count: 0 }
  const rows = await db
    .delete(mailingCustomers)
    .where(and(inArray(mailingCustomers.id, ids), sql`${mailingCustomers.deletedAt} is not null`))
    .returning({ id: mailingCustomers.id })
  return { count: rows.length }
}

export async function listDeletedCustomers(db, now) {
  await purgeDeletedCustomers(db, now)
  const { rows } = await queryCustomers(db, { deleted: true, sort: 'verwijderd' })
  return {
    customers: rows.map((row) => {
      const customer = toCustomer(row)
      const deletedAt = new Date(row.verwijderd_op)
      const purgeAt = new Date(deletedAt.getTime() + DELETED_RETENTION_DAYS * 86400000)
      // Calendar dates in Amsterdam, for display.
      return { ...customer, deletedAt, purgeAt, deletedOn: todayInAmsterdam(deletedAt), purgeOn: todayInAmsterdam(purgeAt) }
    }),
  }
}

export async function deletedCount(db) {
  const { rows } = await db.execute(sql`select count(*)::int as aantal from mailing_klanten where verwijderd_op is not null`)
  return rows[0]?.aantal ?? 0
}

export async function deleteList(db, list) {
  const rows = await db.delete(mailingCustomers).where(eq(mailingCustomers.list, list)).returning({ id: mailingCustomers.id })
  return { count: rows.length }
}

// Rows of a selection ({ ids } or { filters }) with only what stopping and resuming need.
async function selectionRows(db, selection) {
  if (Array.isArray(selection.ids)) {
    if (selection.ids.length === 0) return []
    return db.select().from(mailingCustomers).where(and(inArray(mailingCustomers.id, selection.ids), sql`${mailingCustomers.deletedAt} is null`))
  }
  const ids = (await customerIdsForFilters(db, selection.filters ?? {})).map((row) => row.id)
  if (ids.length === 0) return []
  return db.select().from(mailingCustomers).where(inArray(mailingCustomers.id, ids))
}

// "Stop uitnodigingen": no invitation and no reminder any more, also not automatically. A mail that was
// already claimed is withdrawn by the check right before sending. Booking mails are not affected.
// Customers who unsubscribed themselves stay as they are. Returns { stopped, alreadyStopped, unsubscribed }.
export async function stopCustomers(db, selection, now) {
  const rows = await selectionRows(db, selection)
  const ids = rows.filter((row) => row.stopReason === null || row.stopReason === 'onbruikbaar').map((row) => row.id)
  const updated = ids.length
    ? await db
        .update(mailingCustomers)
        .set({ stopReason: 'handmatig', stoppedBy: 'beheer', stoppedAt: now, nextStep: null, nextSendAt: null, updatedAt: now })
        .where(and(inArray(mailingCustomers.id, ids), sql`(${mailingCustomers.stopReason} is null or ${mailingCustomers.stopReason} = 'onbruikbaar')`))
        .returning({ id: mailingCustomers.id })
    : []
  return {
    stopped: updated.length,
    alreadyStopped: rows.filter((row) => row.stopReason === 'handmatig').length,
    unsubscribed: rows.filter((row) => SELF_UNSUBSCRIBED.includes(row.stopReason)).length,
  }
}

export async function stopCustomer(db, id, now) {
  const [current] = await db.select({ reason: mailingCustomers.stopReason }).from(mailingCustomers).where(eq(mailingCustomers.id, id))
  if (!current) return null
  if (SELF_UNSUBSCRIBED.includes(current.reason)) throw new MailingError(409, 'afgemeld', 'Deze klant heeft zich afgemeld.')
  await stopCustomers(db, { ids: [id] }, now)
  return getCustomer(db, id)
}

async function unsubscribedHashes(db, hashes) {
  if (hashes.length === 0) return new Set()
  const rows = await db.select({ hash: mailingUnsubscribes.emailHash }).from(mailingUnsubscribes).where(inArray(mailingUnsubscribes.emailHash, [...new Set(hashes)]))
  return new Set(rows.map((row) => row.hash))
}

// What "Hervat uitnodigingen" would do for a selection: { total, resumable, selfUnsubscribed, notStopped }.
// selfUnsubscribed: stopped by the customer (unsubscribe link or spam complaint); they are only resumed
// after an explicit confirmation that the customer asked for it.
export async function resumePreview(db, selection) {
  const rows = await selectionRows(db, selection)
  const unsubscribed = await unsubscribedHashes(db, rows.map((row) => row.emailHash))
  const self = (row) => SELF_UNSUBSCRIBED.includes(row.stopReason) || unsubscribed.has(row.emailHash)
  return {
    total: rows.length,
    resumable: rows.filter((row) => row.stopReason && !self(row)).length,
    selfUnsubscribed: rows.filter((row) => self(row)).length,
    notStopped: rows.filter((row) => !row.stopReason && !self(row)).length,
  }
}

// "Hervat uitnodigingen". The series continues from the moment of resuming: the next step that was not sent
// yet is planned at now plus its number of days, so missed reminders are never sent at once and never more
// than one mail at a time. A customer who was never invited goes back to Nieuw. With confirmSelfUnsubscribed
// a customer who unsubscribed is resumed too and the address is taken off the unsubscribe list (the
// customer asked to receive the invitations again); without it they are skipped.
// Returns { resumed, skippedSelfUnsubscribed, notStopped }.
export async function resumeCustomers(db, selection, { confirmSelfUnsubscribed = false } = {}, now) {
  const rows = await selectionRows(db, selection)
  const unsubscribed = await unsubscribedHashes(db, rows.map((row) => row.emailHash))
  const settings = await loadSettings(db)
  const result = { resumed: 0, skippedSelfUnsubscribed: 0, notStopped: 0 }
  for (const row of rows) {
    const self = SELF_UNSUBSCRIBED.includes(row.stopReason) || unsubscribed.has(row.emailHash)
    if (!row.stopReason && !self) {
      result.notStopped++
      continue
    }
    if (self && !confirmSelfUnsubscribed) {
      result.skippedSelfUnsubscribed++
      continue
    }
    const next = row.lastStep ? nextStepAfter(row.lastStep, settings) : null
    await db.transaction(async (tx) => {
      if (self) await tx.delete(mailingUnsubscribes).where(eq(mailingUnsubscribes.emailHash, row.emailHash))
      await tx
        .update(mailingCustomers)
        .set({ stopReason: null, stoppedBy: null, stoppedAt: null, nextStep: next, nextSendAt: next ? planSendAt(now, next, settings) : null, updatedAt: now })
        .where(eq(mailingCustomers.id, row.id))
    })
    result.resumed++
  }
  return result
}

// One customer (customer page). A customer who unsubscribed needs { confirmSelfUnsubscribed: true }.
export async function resumeCustomer(db, id, now, { confirmSelfUnsubscribed = false } = {}) {
  const [current] = await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id))
  if (!current) return null
  const self = SELF_UNSUBSCRIBED.includes(current.stopReason) || (await isUnsubscribed(db, current.emailHash))
  if (self && !confirmSelfUnsubscribed) {
    throw new MailingError(409, 'bevestiging_nodig', 'Deze klant heeft zich zelf afgemeld. Hervat alleen als de klant zelf heeft gevraagd weer uitnodigingen te ontvangen, en bevestig dat.')
  }
  await resumeCustomers(db, { ids: [id] }, { confirmSelfUnsubscribed }, now)
  return getCustomer(db, id)
}

// Import preview: recognised rows with errors, duplicates, unsubscribed addresses and warnings.
// Nothing is saved and nothing is sent.
export async function previewImport(db, { text, dealerId }) {
  const parsed = parseImportText(text)
  const existing = await db
    .select({ plate: mailingCustomers.licensePlate, email: mailingCustomers.email, deletedAt: mailingCustomers.deletedAt })
    .from(mailingCustomers)
    .where(eq(mailingCustomers.dealerId, dealerId))
  const existingPlates = new Set(existing.filter((row) => !row.deletedAt).map((row) => row.plate))
  const deletedPlates = new Set(existing.filter((row) => row.deletedAt).map((row) => row.plate))
  const existingEmails = new Map()
  for (const row of existing) existingEmails.set(row.email, [...(existingEmails.get(row.email) ?? []), row.plate])
  const hashes = []
  const rows = parsed.rows.map((row) => {
    const email = normalizeMailingEmail(row.email)
    const plate = normalizeLicensePlate(row.plate)
    const errors = []
    if (!email) errors.push(row.email ? 'Geen geldig e-mailadres.' : 'E-mailadres ontbreekt.')
    if (!isValidLicensePlate(plate)) errors.push(row.plate ? 'Geen geldig kenteken.' : 'Kenteken ontbreekt.')
    const hash = email ? emailHash(email) : null
    if (hash) hashes.push(hash)
    return {
      line: row.line,
      name: row.name,
      firstName: row.firstName,
      lastName: row.lastName,
      nameUncertain: row.uncertain,
      email: email ?? row.email,
      licensePlate: isValidLicensePlate(plate) ? plate : row.plate,
      licensePlateFormatted: isValidLicensePlate(plate) ? formatLicensePlate(plate) : row.plate,
      errors,
      warnings: [],
      hash,
    }
  })
  const unsubscribed = new Set(
    hashes.length
      ? (await db.select({ hash: mailingUnsubscribes.emailHash }).from(mailingUnsubscribes).where(inArray(mailingUnsubscribes.emailHash, [...new Set(hashes)]))).map((row) => row.hash)
      : [],
  )
  const seenPlates = new Map()
  const seenEmails = new Map()
  for (const row of rows) {
    if (row.errors.length) {
      row.state = 'fout'
    } else if (existingPlates.has(row.licensePlate)) {
      row.state = 'dubbel'
      row.errors.push('Kenteken staat al in de lijst van deze dealer.')
    } else if (deletedPlates.has(row.licensePlate)) {
      row.state = 'dubbel'
      row.errors.push(DELETED_DUPLICATE)
    } else if (seenPlates.has(row.licensePlate)) {
      row.state = 'dubbel'
      row.errors.push(`Kenteken staat ook op regel ${seenPlates.get(row.licensePlate)}.`)
    } else if (unsubscribed.has(row.hash)) {
      row.state = 'afgemeld'
      row.errors.push('Dit e-mailadres heeft zich afgemeld.')
    } else {
      row.state = 'nieuw'
    }
    if (row.state !== 'fout') {
      const others = [...(existingEmails.get(row.email) ?? []).filter((plate) => plate !== row.licensePlate)]
      if (seenEmails.has(row.email)) others.push(seenEmails.get(row.email))
      if (others.length) row.warnings.push(`Zelfde e-mailadres als ${others.map(formatLicensePlate).join(', ')}.`)
      if (!seenPlates.has(row.licensePlate)) seenPlates.set(row.licensePlate, row.line)
      if (!seenEmails.has(row.email)) seenEmails.set(row.email, row.licensePlate)
    }
    if (!row.firstName) row.warnings.push('Geen voornaam: de aanhef wordt "Beste klant".')
    delete row.hash
  }
  const count = (state) => rows.filter((row) => row.state === state).length
  return {
    rows,
    header: parsed.header,
    tooMany: parsed.tooMany,
    totals: { rows: rows.length, nieuw: count('nieuw'), fout: count('fout'), dubbel: count('dubbel'), afgemeld: count('afgemeld') },
  }
}

// Saves the checked rows. Rows that turn out to be duplicates or unsubscribed are skipped, never overwritten.
export async function importCustomers(db, input, now) {
  await assertDealerAndBrand(db, input.dealerId, input.merkId)
  const result = { added: 0, skipped: [] }
  for (const row of input.rijen) {
    const hash = emailHash(row.email)
    const brandId = row.merkId ?? input.merkId
    if (await isUnsubscribed(db, hash)) {
      result.skipped.push({ licensePlate: formatLicensePlate(row.kenteken), reason: 'afgemeld' })
      continue
    }
    const [inserted] = await db
      .insert(mailingCustomers)
      .values({
        dealerId: input.dealerId,
        brandId,
        firstName: row.voornaam,
        lastName: row.achternaam,
        email: row.email,
        emailHash: hash,
        licensePlate: row.kenteken,
        list: input.lijst,
        ...rdwColumns(row.rdw, now),
      })
      .onConflictDoNothing()
      .returning({ id: mailingCustomers.id })
    if (inserted) result.added++
    else result.skipped.push({ licensePlate: formatLicensePlate(row.kenteken), reason: 'dubbel' })
  }
  return result
}

export async function exportCustomersCsv(db, filters) {
  const { rows } = await queryCustomers(db, filters, { limit: 100000 })
  return toCsv(
    ['Dealer', 'Merk', 'Lijst', 'Voornaam', 'Achternaam', 'E-mail', 'Kenteken', 'Status', 'Ingepland op', 'Laatste mail', 'Datum laatste mail', 'Volgende mail', 'Datum volgende mail', 'RDW merk en model', 'Elektrisch', 'Tenaamstelling'],
    rows.map((row) => {
      const customer = toCustomer(row)
      return [
        customer.dealer.name,
        customer.brand.name,
        customer.list,
        customer.firstName,
        customer.lastName,
        customer.email,
        customer.licensePlateFormatted,
        customer.statusLabel,
        customer.bookedBy ?? '',
        customer.lastStep ? MAILING_STEP_LABELS[customer.lastStep] : '',
        customer.lastSentAt ? formatInstant(customer.lastSentAt) : '',
        customer.nextStep ? MAILING_STEP_LABELS[customer.nextStep] : '',
        customer.nextSendAt ? formatInstant(customer.nextSendAt) : '',
        [customer.rdw.brand, customer.rdw.model].filter(Boolean).join(' '),
        customer.rdw.electric === null || customer.rdw.electric === undefined ? '' : customer.rdw.electric ? 'ja' : 'nee',
        customer.rdw.registeredOn ?? '',
      ]
    }),
  )
}
