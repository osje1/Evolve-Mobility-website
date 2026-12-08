// Dashboard: booking lists, details, status changes, notes, mails, CSV export and day plan.
import { mailingMatches } from '../../mailing/review.js'
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm'
import { bookingEvents, bookingMails, bookings, brands, dealers, locations } from '../../db/schema.js'
import { sendBookingMail } from '../notifications.js'
import { BOOKING_STATUS, HOLDING_STATUSES, MAIL_TYPES } from '../../../shared/config.js'
import { normalizeTime } from '../../../shared/time.js'
import { formatLicensePlate, formatMobile, normalizeLicensePlate } from '../../../shared/validation.js'
import { FUEL_LABELS, vehicleDisplay } from '../../../shared/vehicle.js'
import { toCsv } from '../../lib/csv.js'

export class AdminError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const STATUS_LABELS = {
  te_controleren: 'Te controleren',
  goedgekeurd: 'Goedgekeurd',
  afgewezen: 'Afgewezen',
  geannuleerd: 'Geannuleerd',
}

const bookingColumns = {
  booking: bookings,
  dealerName: dealers.name,
  brandName: brands.name,
  locationName: locations.name,
  locationCity: locations.city,
  locationStreet: locations.street,
  locationPostalCode: locations.postalCode,
  locationDirections: locations.directions,
}

function baseQuery(db) {
  return db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(dealers, eq(dealers.id, bookings.dealerId))
    .innerJoin(locations, eq(locations.id, bookings.locationId))
    .leftJoin(brands, eq(brands.id, bookings.brandId))
}

function toAdminBooking(row, failedMailIds = new Set()) {
  const b = row.booking
  return {
    id: b.id,
    status: b.status,
    statusLabel: STATUS_LABELS[b.status],
    date: b.date,
    startTime: normalizeTime(b.startTime),
    endTime: normalizeTime(b.endTime),
    dealer: { id: b.dealerId, name: row.dealerName },
    brand: row.brandName,
    location: {
      id: b.locationId,
      name: row.locationName,
      city: row.locationCity,
      street: row.locationStreet,
      postalCode: row.locationPostalCode,
      directions: row.locationDirections,
    },
    firstName: b.firstName,
    lastName: b.lastName,
    street: b.street,
    postalCode: b.postalCode,
    city: b.city,
    email: b.email,
    mobile: b.mobile,
    mobileFormatted: b.mobile ? formatMobile(b.mobile) : null,
    licensePlate: b.licensePlate,
    licensePlateFormatted: b.licensePlate ? formatLicensePlate(b.licensePlate) : null,
    model: b.model,
    customerNote: b.customerNote,
    internalNote: b.internalNote,
    reason: b.reason,
    createdAt: b.createdAt,
    checkedAt: b.checkedAt,
    cancelledAt: b.cancelledAt,
    anonymizedAt: b.anonymizedAt,
    mailFailed: failedMailIds.has(b.id),
    vehicle: vehicleOf(b, row.brandName),
  }
}

// RDW data of a booking for the dashboard: brand and model in readable spelling, plus the fuel class.
function vehicleOf(b, bookingBrandName) {
  if (!b.rdwStatus) return null
  if (b.rdwStatus !== 'gevonden') return { status: b.rdwStatus }
  const display = vehicleDisplay({ brand: b.rdwBrand, model: b.rdwModel }, bookingBrandName ? [{ id: 0, name: bookingBrandName }] : [])
  return {
    status: 'gevonden',
    brand: display.brand,
    model: display.model,
    color: b.rdwColor ? b.rdwColor.charAt(0) + b.rdwColor.slice(1).toLowerCase() : null,
    fuel: b.rdwFuel,
    fuelLabel: b.rdwFuel ? FUEL_LABELS[b.rdwFuel] : null,
  }
}

async function failedMailBookingIds(db, ids) {
  if (ids.length === 0) return new Set()
  const rows = await db
    .select({ bookingId: bookingMails.bookingId })
    .from(bookingMails)
    .where(and(inArray(bookingMails.bookingId, ids), eq(bookingMails.status, 'mislukt')))
  return new Set(rows.map((row) => row.bookingId))
}

// "Te controleren": grouped per dealer, oldest booking first.
export async function pendingReview(db) {
  const rows = await baseQuery(db).where(eq(bookings.status, BOOKING_STATUS.PENDING)).orderBy(asc(bookings.createdAt), asc(bookings.id))
  const failed = await failedMailBookingIds(
    db,
    rows.map((row) => row.booking.id),
  )
  const items = rows.map((row) => toAdminBooking(row, failed))
  // Display only: whether the booking is on the dealer's mailing list. Never approves or rejects anything.
  const matches = await mailingMatches(
    db,
    items.map((item) => ({ id: item.id, dealerId: item.dealer.id, licensePlate: item.licensePlate, email: item.email, firstName: item.firstName, lastName: item.lastName })),
  )
  const groups = []
  for (const item of items) {
    item.mailing = matches.get(item.id) ?? null
    let group = groups.find((entry) => entry.dealer.id === item.dealer.id)
    if (!group) {
      group = { dealer: item.dealer, bookings: [] }
      groups.push(group)
    }
    group.bookings.push(item)
  }
  return { total: rows.length, groups }
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

// Filters: status, dealer, vestiging, van, tot, datum, q (name or license plate).
function listConditions(filters) {
  const conditions = []
  if (filters.status && STATUS_LABELS[filters.status]) conditions.push(eq(bookings.status, filters.status))
  if (filters.dealer && Number(filters.dealer) > 0) conditions.push(eq(bookings.dealerId, Number(filters.dealer)))
  if (filters.vestiging && Number(filters.vestiging) > 0) conditions.push(eq(bookings.locationId, Number(filters.vestiging)))
  if (filters.datum) conditions.push(eq(bookings.date, filters.datum))
  if (filters.van) conditions.push(gte(bookings.date, filters.van))
  if (filters.tot) conditions.push(lte(bookings.date, filters.tot))
  const query = String(filters.q ?? '').trim().slice(0, 100)
  if (query) {
    const pattern = `%${escapeLike(query)}%`
    const plate = normalizeLicensePlate(query)
    const nameMatch = or(
      ilike(bookings.firstName, pattern),
      ilike(bookings.lastName, pattern),
      ilike(sql`${bookings.firstName} || ' ' || ${bookings.lastName}`, pattern),
    )
    conditions.push(plate ? or(nameMatch, ilike(bookings.licensePlate, `%${escapeLike(plate)}%`)) : nameMatch)
  }
  return conditions
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function readFilters(url) {
  const get = (name) => url.searchParams.get(name) ?? ''
  const date = (name) => (DATE_RE.test(get(name)) ? get(name) : '')
  return { status: get('status'), dealer: get('dealer'), vestiging: get('vestiging'), van: date('van'), tot: date('tot'), datum: date('datum'), q: get('q') }
}

const LIST_LIMIT = 500

export async function listBookings(db, filters) {
  const conditions = listConditions(filters)
  const rows = await baseQuery(db)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(bookings.date), asc(bookings.startTime), asc(bookings.id))
    .limit(LIST_LIMIT + 1)
  const failed = await failedMailBookingIds(
    db,
    rows.map((row) => row.booking.id),
  )
  return {
    bookings: rows.slice(0, LIST_LIMIT).map((row) => toAdminBooking(row, failed)),
    truncated: rows.length > LIST_LIMIT,
  }
}

export async function getBooking(db, id) {
  const [row] = await baseQuery(db).where(eq(bookings.id, id))
  if (!row) return null
  const events = await db
    .select({ occurredAt: bookingEvents.occurredAt, actor: bookingEvents.actor, type: bookingEvents.type, details: bookingEvents.details })
    .from(bookingEvents)
    .where(eq(bookingEvents.bookingId, id))
    .orderBy(asc(bookingEvents.occurredAt), asc(bookingEvents.id))
  const mails = await db
    .select({ type: bookingMails.type, status: bookingMails.status, attempts: bookingMails.attempts, lastAttemptAt: bookingMails.lastAttemptAt, sentAt: bookingMails.sentAt, error: bookingMails.error })
    .from(bookingMails)
    .where(eq(bookingMails.bookingId, id))
    .orderBy(asc(bookingMails.id))
  const failed = new Set(mails.some((mail) => mail.status === 'mislukt') ? [id] : [])
  return { ...toAdminBooking(row, failed), events, mails }
}

const TRANSITIONS = {
  approve: { from: [BOOKING_STATUS.PENDING], to: BOOKING_STATUS.APPROVED, event: 'goedgekeurd', mail: null },
  reject: { from: [BOOKING_STATUS.PENDING], to: BOOKING_STATUS.REJECTED, event: 'afgewezen', mail: MAIL_TYPES.REJECTION },
  cancel: { from: [BOOKING_STATUS.PENDING, BOOKING_STATUS.APPROVED], to: BOOKING_STATUS.CANCELLED, event: 'geannuleerd', mail: MAIL_TYPES.CANCELLATION },
}

// Changes the status atomically (only from an allowed status) and sends the matching mail afterwards.
export async function changeStatus(db, id, action, { explanation = null, now }) {
  const transition = TRANSITIONS[action]
  const changes = { status: transition.to }
  if (action === 'approve' || action === 'reject') changes.checkedAt = now
  if (action === 'cancel') changes.cancelledAt = now
  if (action !== 'approve') changes.reason = explanation

  const updated = await db.transaction(async (tx) => {
    const [current] = await tx.select({ status: bookings.status, anonymizedAt: bookings.anonymizedAt }).from(bookings).where(eq(bookings.id, id))
    if (!current) throw new AdminError(404, 'not_found', 'Boeking niet gevonden.')
    const [row] = await tx
      .update(bookings)
      .set(changes)
      .where(and(eq(bookings.id, id), inArray(bookings.status, transition.from)))
      .returning({ id: bookings.id })
    if (!row) {
      throw new AdminError(409, 'invalid_status', `Deze boeking heeft al de status "${STATUS_LABELS[current.status].toLowerCase()}".`)
    }
    await tx.insert(bookingEvents).values({
      bookingId: id,
      actor: 'beheerder',
      type: transition.event,
      details: { van: current.status, toelichting: Boolean(explanation) },
    })
    return row
  })

  const mail = transition.mail ? await sendBookingMail(db, updated.id, transition.mail) : null
  return { booking: await getBooking(db, id), mail: mail ? { ok: mail.ok } : null }
}

export async function updateNote(db, id, note) {
  const [row] = await db.update(bookings).set({ internalNote: note }).where(eq(bookings.id, id)).returning({ id: bookings.id })
  if (!row) throw new AdminError(404, 'not_found', 'Boeking niet gevonden.')
  await db.insert(bookingEvents).values({ bookingId: id, actor: 'beheerder', type: 'notitie_gewijzigd' })
  return getBooking(db, id)
}

const RESEND_ALLOWED = {
  bevestiging_klant: HOLDING_STATUSES,
  melding_beheer: Object.values(BOOKING_STATUS),
  afwijzing: [BOOKING_STATUS.REJECTED],
  annulering: [BOOKING_STATUS.CANCELLED],
}

export async function resendMail(db, id, type) {
  const [row] = await db.select({ status: bookings.status, anonymizedAt: bookings.anonymizedAt }).from(bookings).where(eq(bookings.id, id))
  if (!row) throw new AdminError(404, 'not_found', 'Boeking niet gevonden.')
  if (row.anonymizedAt) throw new AdminError(409, 'anonymized', 'De gegevens van deze boeking zijn opgeruimd.')
  if (!RESEND_ALLOWED[type].includes(row.status)) {
    throw new AdminError(409, 'invalid_status', 'Deze mail past niet bij de huidige status van de boeking.')
  }
  const result = await sendBookingMail(db, id, type)
  return { ok: result.ok, booking: await getBooking(db, id) }
}

export async function exportCsv(db, filters) {
  const conditions = listConditions(filters)
  const rows = await baseQuery(db)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(bookings.date), asc(bookings.startTime), asc(bookings.id))
  return toCsv(
    ['voornaam', 'achternaam', 'kenteken', 'mobiel', 'e-mail', 'datum', 'tijd', 'vestiging', 'status'],
    rows.map(({ booking: b, locationName }) => [
      b.firstName,
      b.lastName,
      b.licensePlate ? formatLicensePlate(b.licensePlate) : '',
      b.mobile ? formatMobile(b.mobile) : '',
      b.email,
      b.date,
      `${normalizeTime(b.startTime)} tot ${normalizeTime(b.endTime)}`,
      locationName,
      STATUS_LABELS[b.status],
    ]),
  )
}

// Bookings that hold a slot on a date, for the printable day plan.
export async function dayPlan(db, date) {
  const rows = await baseQuery(db)
    .where(and(eq(bookings.date, date), inArray(bookings.status, HOLDING_STATUSES)))
    .orderBy(asc(bookings.startTime))
  const items = rows.map((row) => toAdminBooking(row))
  return { date, location: items[0]?.location ?? null, bookings: items }
}
