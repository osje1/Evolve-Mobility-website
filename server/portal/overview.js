// What a contractor sees: the home screen (today, the coming days, the past month) and one planned day with
// its customers. Customer data is filtered here, in the backend, by the privacy rules:
// - only customers of days and locations the contractor is confirmed for;
// - full data from confirmation until 7 days after the day;
// - then names and presence only, until one month after the day;
// - after that no customer data at all (own project numbers and fees stay visible in Mijn vergoedingen).
import { and, asc, desc, eq, gte, inArray, ne } from 'drizzle-orm'
import { bookings, brands, contractors, plannings } from '../db/schema.js'
import { planningQuery, toPlanningView } from './planningData.js'
import { capacityOf } from './capacity.js'
import { finalizeDay, presenceForBookings, presenceDaysOf } from './presence.js'
import { HOLDING_STATUSES, BOOKING_STATUS } from '../../shared/config.js'
import { OWNER_NAME, contractorName, customerVisibility, pastWindowStart } from '../../shared/portal.js'
import { daySlots } from '../../shared/slots.js'
import { normalizeTime, todayInAmsterdam } from '../../shared/time.js'
import { formatLicensePlate, formatMobile } from '../../shared/validation.js'

export class OverviewError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const dayKey = (date, locationId) => `${date}|${locationId}`

function publicPlanning(view) {
  return {
    id: view.id,
    date: view.date,
    startTime: view.startTime,
    endTime: view.endTime,
    dealerName: view.dealerName,
    location: view.location,
    projectNumber: view.projectNumber,
    feeCents: view.feeCents,
  }
}

async function bookingsAt(db, days) {
  if (days.length === 0) return []
  const dates = [...new Set(days.map((day) => day.date))]
  const locationIds = [...new Set(days.map((day) => day.location.id))]
  const rows = await db
    .select({ booking: bookings, brandName: brands.name })
    .from(bookings)
    .leftJoin(brands, eq(brands.id, bookings.brandId))
    .where(and(inArray(bookings.date, dates), inArray(bookings.locationId, locationIds), inArray(bookings.status, HOLDING_STATUSES)))
    .orderBy(asc(bookings.date), asc(bookings.startTime), asc(bookings.seat), asc(bookings.id))
  const wanted = new Set(days.map((day) => dayKey(day.date, day.location.id)))
  return rows.filter((row) => wanted.has(dayKey(row.booking.date, row.booking.locationId)))
}

// Every time slot of the day, from the same settings the booking page uses, so a trainer also sees the slots
// nobody has booked yet. A slot Oscar switched off is "closed"; when customers cannot book this location on
// this day at all (no availability day, or switched off) every slot is closed.
function slotsOf(row) {
  const opened = row.bookingOpen === true
  const disabled = new Set((row.disabledSlots ?? []).map(normalizeTime))
  return daySlots({ breakEnabled: row.breakEnabled ?? true }).map((slot) => ({ ...slot, closed: !opened || disabled.has(slot.start) }))
}

function customerName(booking) {
  return booking.anonymizedAt ? 'Gegevens opgeruimd' : [booking.firstName, booking.lastName].filter(Boolean).join(' ')
}

// One customer, with only the fields the visibility allows.
function toCustomer(row, presence, visibility) {
  const booking = row.booking
  const base = {
    id: booking.id,
    startTime: normalizeTime(booking.startTime),
    endTime: normalizeTime(booking.endTime),
    name: customerName(booking),
    presence: presence?.status ?? 'open',
  }
  if (visibility !== 'volledig' || booking.anonymizedAt) return base
  return {
    ...base,
    firstName: booking.firstName,
    lastName: booking.lastName,
    licensePlate: booking.licensePlate ? formatLicensePlate(booking.licensePlate) : null,
    mobile: booking.mobile,
    mobileFormatted: booking.mobile ? formatMobile(booking.mobile) : null,
    email: booking.email,
    street: booking.street,
    postalCode: booking.postalCode,
    city: booking.city,
    brand: booking.rdwBrand || row.brandName || null,
    model: booking.model || booking.rdwModel || null,
    note: booking.customerNote,
    // "Te controleren": the booking has not been checked against the dealer list yet.
    unchecked: booking.status === BOOKING_STATUS.PENDING,
    registeredAt: presence?.registeredAt ?? null,
    registeredBy: presence?.registeredBy ?? null,
    hasSignature: presence?.hasSignature ?? false,
  }
}

export async function contractorOverview(db, contractor, now) {
  const today = todayInAmsterdam(now)
  const rows = await planningQuery(db)
    .where(and(eq(plannings.contractorId, contractor.id), eq(plannings.status, 'bevestigd'), gte(plannings.date, pastWindowStart(today))))
    .orderBy(asc(plannings.date))
  const views = rows.map(toPlanningView)
  const booked = await bookingsAt(db, views)
  const presence = await presenceForBookings(
    db,
    booked.map((row) => row.booking.id),
  )
  const byDay = new Map()
  for (const row of booked) {
    const key = dayKey(row.booking.date, row.booking.locationId)
    if (!byDay.has(key)) byDay.set(key, [])
    byDay.get(key).push(row)
  }
  const counts = (view) => {
    const list = byDay.get(dayKey(view.date, view.location.id)) ?? []
    const states = list.map((row) => presence.get(row.booking.id)?.status ?? 'open')
    return {
      customerCount: list.length,
      present: states.filter((state) => state === 'aanwezig').length,
      absent: states.filter((state) => state === 'niet_aanwezig').length,
    }
  }

  const todayView = views.find((view) => view.date === today) ?? null
  let todayBlock = null
  if (todayView) {
    const list = byDay.get(dayKey(today, todayView.location.id)) ?? []
    const reports = await presenceDaysOf(db, today)
    todayBlock = {
      ...publicPlanning(todayView),
      ...counts(todayView),
      firstAppointment: list[0] ? normalizeTime(list[0].booking.startTime) : null,
      finalized: Boolean(reports.get(todayView.location.id)),
      customers: list.map((row) => toCustomer(row, presence.get(row.booking.id), 'namen')),
    }
  }
  return {
    today,
    kind: contractor.kind,
    showCalendarNotice: !contractor.calendarFetchedAt && !contractor.calendarNoticeDismissedAt,
    todayPlanning: todayBlock,
    upcoming: views.filter((view) => view.date > today).map((view) => ({ ...publicPlanning(view), customerCount: counts(view).customerCount })),
    past: views
      .filter((view) => view.date < today)
      .reverse()
      .map((view) => {
        const { present, absent } = counts(view)
        return { ...publicPlanning(view), present, absent }
      }),
  }
}

// One planned day of the contractor, with the customers of that location as far as the rules allow.
// Everyone planned at the location sees the same list (answer 3a).
export async function contractorDay(db, contractor, planningId, now) {
  const today = todayInAmsterdam(now)
  const [row] = await planningQuery(db).where(and(eq(plannings.id, planningId), eq(plannings.contractorId, contractor.id)))
  if (!row || row.planning.status === 'concept') throw new OverviewError(404, 'not_found', 'Deze dag staat niet (meer) in je planning.')
  if (row.planning.status === 'geannuleerd') throw new OverviewError(410, 'cancelled', 'Deze dag is geannuleerd en staat niet meer in je planning.')
  const view = toPlanningView(row)
  const visibility = customerVisibility(view.date, today)
  const colleagues = await db
    .select({ owner: plannings.owner, firstName: contractors.firstName, lastName: contractors.lastName })
    .from(plannings)
    .leftJoin(contractors, eq(contractors.id, plannings.contractorId))
    .where(and(eq(plannings.date, view.date), eq(plannings.locationId, view.location.id), eq(plannings.status, 'bevestigd'), ne(plannings.id, view.id)))
    .orderBy(desc(plannings.owner), asc(plannings.id))
  const reports = await presenceDaysOf(db, view.date)
  const report = reports.get(view.location.id) ?? null

  let customers = []
  let slots = []
  let seatsPerSlot = 1
  if (visibility !== 'geen') {
    slots = slotsOf(row)
    seatsPerSlot = await capacityOf(db, view.date, view.location.id)
    const list = await bookingsAt(db, [view])
    const presence = await presenceForBookings(
      db,
      list.map((item) => item.booking.id),
    )
    customers = list.map((item) => toCustomer(item, presence.get(item.booking.id), visibility))
  }
  return {
    ...publicPlanning(view),
    kind: contractor.kind,
    today,
    isToday: view.date === today,
    past: view.date < today,
    visibility,
    colleagues: colleagues.map((colleague) => (colleague.owner ? OWNER_NAME : contractorName(colleague))),
    firstAppointment: customers[0]?.startTime ?? null,
    finalized: report ? { at: report.finalizedAt, by: report.finalizedBy } : null,
    // Presence can be registered on the day itself until "Dag afronden".
    canRegister: view.date === today && !report,
    slots,
    seatsPerSlot,
    customers,
  }
}

export async function dismissCalendarNotice(db, contractor, now) {
  await db.update(contractors).set({ calendarNoticeDismissedAt: now }).where(eq(contractors.id, contractor.id))
}

// "Dag afronden" by the contractor: only his own confirmed day, from the day itself on. Returns the day.
export async function finalizeContractorDay(db, contractor, planningId, now) {
  const [row] = await db.select().from(plannings).where(and(eq(plannings.id, planningId), eq(plannings.contractorId, contractor.id), eq(plannings.status, 'bevestigd')))
  if (!row) throw new OverviewError(404, 'not_found', 'Deze dag staat niet (meer) in je planning.')
  await finalizeDay(db, { contractor }, row.date, row.locationId, now)
  return contractorDay(db, contractor, planningId, now)
}
