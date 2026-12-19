// Customer side: everything is scoped to the dealer that belongs to the access code.
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { availabilityDays, bookingEvents, bookings, brands, dealerBrands, dealers, locations } from '../db/schema.js'
import { codesEqual, hashAccessCode, isWellFormedAccessCode } from '../lib/accessCode.js'
import { availableSlots, bookingWindow, findSlot, isDateInWindow } from '../../shared/slots.js'
import { HOLDING_STATUSES, BOOKING_STATUS } from '../../shared/config.js'
import { normalizeTime } from '../../shared/time.js'
import { MESSAGES } from '../../shared/validation.js'
import { pgErrorCode, UNIQUE_VIOLATION } from '../db/errors.js'
import { capacities, capacityOf, dayKey } from '../portal/capacity.js'

export class BookingError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

// Returns the active dealer for an access code, or null. Malformed, unknown and inactive codes are
// indistinguishable to the caller.
export async function findDealerByCode(db, code) {
  if (!isWellFormedAccessCode(code)) return null
  const hash = hashAccessCode(code)
  const [dealer] = await db
    .select({ id: dealers.id, name: dealers.name, accessCodeHash: dealers.accessCodeHash, active: dealers.active })
    .from(dealers)
    .where(eq(dealers.accessCodeHash, hash))
  if (!dealer || !codesEqual(dealer.accessCodeHash, hash) || !dealer.active) return null
  return { id: dealer.id, name: dealer.name }
}

export async function activeBrandsForDealer(db, dealerId) {
  return db
    .select({ id: brands.id, name: brands.name })
    .from(dealerBrands)
    .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
    .where(and(eq(dealerBrands.dealerId, dealerId), eq(brands.active, true)))
    .orderBy(asc(brands.name))
}

// Availability days of this dealer's active locations within a date range.
// lock: inside the booking transaction the day row is share locked, so a booking waits for a cancellation
// of that day (which deletes the row) and then sees the day is gone.
async function dealerDays(db, dealerId, fromDate, toDate, { lock = false } = {}) {
  const query = db
    .select({
      date: availabilityDays.date,
      breakEnabled: availabilityDays.breakEnabled,
      disabledSlots: availabilityDays.disabledSlots,
      locationId: locations.id,
      locationName: locations.name,
      street: locations.street,
      postalCode: locations.postalCode,
      city: locations.city,
      directions: locations.directions,
    })
    .from(availabilityDays)
    .innerJoin(locations, eq(locations.id, availabilityDays.locationId))
    .where(
      and(
        eq(locations.dealerId, dealerId),
        eq(locations.active, true),
        eq(availabilityDays.active, true),
        gte(availabilityDays.date, fromDate),
        lte(availabilityDays.date, toDate),
      ),
    )
    .orderBy(asc(availabilityDays.date))
  return lock ? query.for('share', { of: availabilityDays }) : query
}

// Holding bookings on the given days, grouped by date and location. Since the portal there can be several
// locations on one date (at most one per dealer), so occupancy is counted per location.
async function holdingBookingsByDay(db, days) {
  const byDay = new Map(days.map((day) => [dayKey(day.date, day.locationId), []]))
  if (days.length === 0) return byDay
  const rows = await db
    .select({ date: bookings.date, locationId: bookings.locationId, startTime: bookings.startTime, status: bookings.status, seat: bookings.seat })
    .from(bookings)
    .where(and(inArray(bookings.date, [...new Set(days.map((day) => day.date))]), inArray(bookings.status, HOLDING_STATUSES)))
  for (const row of rows) byDay.get(dayKey(row.date, row.locationId))?.push(row)
  return byDay
}

function publicLocation(day) {
  return {
    name: day.locationName,
    street: day.street,
    postalCode: day.postalCode,
    city: day.city,
    directions: day.directions,
  }
}

export async function getCalendar(db, dealer, now) {
  const window = bookingWindow(now)
  const days = await dealerDays(db, dealer.id, window.firstDate, window.lastDate)
  const booked = await holdingBookingsByDay(db, days)
  const seats = await capacities(db, days)
  const result = []
  for (const day of days) {
    const key = dayKey(day.date, day.locationId)
    const base = { date: day.date, breakEnabled: day.breakEnabled, disabledSlots: day.disabledSlots, now, capacity: seats.get(key) }
    // Days without any slot left regardless of bookings (all disabled or within 24 hours) are not shown.
    if (availableSlots(base).length === 0) continue
    const free = availableSlots({ ...base, bookings: booked.get(key) }).length
    result.push({ date: day.date, city: day.city, locationName: day.locationName, freeSlots: free, full: free === 0 })
  }
  return {
    dealer: { name: dealer.name },
    brands: await activeBrandsForDealer(db, dealer.id),
    window,
    days: result,
  }
}

async function findDealerDay(db, dealerId, date, options) {
  const [day] = await dealerDays(db, dealerId, date, date, options)
  return day ?? null
}

export async function getDay(db, dealer, date, now) {
  if (!isDateInWindow(date, now)) return null
  const day = await findDealerDay(db, dealer.id, date)
  if (!day) return null
  const booked = await holdingBookingsByDay(db, [day])
  return {
    date,
    location: publicLocation(day),
    slots: availableSlots({
      date,
      breakEnabled: day.breakEnabled,
      disabledSlots: day.disabledSlots,
      bookings: booked.get(dayKey(date, day.locationId)),
      now,
      capacity: await capacityOf(db, date, day.locationId),
    }),
  }
}

const SLOT_TAKEN_MESSAGE = 'Dit tijdstip is zojuist door iemand anders gereserveerd. Kies een ander tijdstip.'
const DAY_UNAVAILABLE_MESSAGE = 'Deze datum is niet meer beschikbaar. Kies een andere datum.'

// Whether the plate is on the dealer's mailing list (customers under "Recent verwijderd" do not count).
async function plateInMailingList(tx, dealerId, plate) {
  const { rows } = await tx.execute(sql`select 1 from mailing_klanten where dealer_id = ${dealerId} and kenteken = ${plate} and verwijderd_op is null limit 1`)
  return rows.length > 0
}

// Creates a booking for a validated request. Throws BookingError for business rule failures.
export async function createBooking(db, dealer, input, now) {
  const brandList = await activeBrandsForDealer(db, dealer.id)
  let brandId = null
  if (brandList.length === 1) {
    brandId = brandList[0].id
  } else if (brandList.length > 1) {
    if (!brandList.some((brand) => brand.id === input.brandId)) {
      throw new BookingError(422, 'validation', MESSAGES.brandRequired, { brandId: MESSAGES.brandRequired })
    }
    brandId = input.brandId
  }

  if (!isDateInWindow(input.date, now)) throw new BookingError(409, 'day_unavailable', DAY_UNAVAILABLE_MESSAGE)

  try {
    return await db.transaction(async (tx) => {
      const day = await findDealerDay(tx, dealer.id, input.date, { lock: true })
      if (!day) throw new BookingError(409, 'day_unavailable', DAY_UNAVAILABLE_MESSAGE)

      const slot = findSlot(input.startTime, { breakEnabled: day.breakEnabled })
      const held = (await holdingBookingsByDay(tx, [day])).get(dayKey(input.date, day.locationId))
      const capacity = await capacityOf(tx, input.date, day.locationId)
      const stillFree = availableSlots({
        date: input.date,
        breakEnabled: day.breakEnabled,
        disabledSlots: day.disabledSlots,
        bookings: held,
        now,
        capacity,
      }).some((free) => free.start === normalizeTime(input.startTime))
      // The lowest free seat in this slot. The unique index on (date, location, start, seat) makes a
      // simultaneous booking of the same seat impossible.
      const usedSeats = new Set(held.filter((booking) => slot && normalizeTime(booking.startTime) === slot.start).map((booking) => booking.seat))
      let seat = 1
      while (usedSeats.has(seat)) seat += 1
      if (!slot || !stillFree) {
        // Distinguish "taken by someone" from "never offered" only by message; both send the customer back.
        throw new BookingError(409, 'slot_taken', SLOT_TAKEN_MESSAGE)
      }

      // The plate comes from the dealer's own list: no need to check it, so the booking is approved at once.
      // Any other plate waits under "Te controleren".
      const inList = await plateInMailingList(tx, dealer.id, input.licensePlate)

      const [booking] = await tx
        .insert(bookings)
        .values({
          date: input.date,
          startTime: slot.start,
          endTime: slot.end,
          locationId: day.locationId,
          seat,
          dealerId: dealer.id,
          brandId,
          status: inList ? BOOKING_STATUS.APPROVED : BOOKING_STATUS.PENDING,
          checkedAt: inList ? now : null,
          firstName: input.firstName,
          lastName: input.lastName,
          street: input.street,
          postalCode: input.postalCode,
          city: input.city,
          email: input.email,
          mobile: input.mobile,
          licensePlate: input.licensePlate,
          model: input.model,
          customerNote: input.note,
        })
        .returning({ id: bookings.id })

      await tx.insert(bookingEvents).values({ bookingId: booking.id, actor: 'klant', type: 'aangemaakt' })
      if (inList) {
        await tx.insert(bookingEvents).values({
          bookingId: booking.id,
          actor: 'systeem',
          type: 'goedgekeurd',
          details: { van: BOOKING_STATUS.PENDING, reden: 'kenteken_in_mailinglijst' },
        })
      }

      return {
        id: booking.id,
        date: input.date,
        startTime: slot.start,
        endTime: slot.end,
        location: publicLocation(day),
        licensePlate: input.licensePlate,
        email: input.email,
        // True when the plate is on the dealer's mailing list: no check needed.
        approved: inList,
      }
    })
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) throw new BookingError(409, 'slot_taken', SLOT_TAKEN_MESSAGE)
    throw error
  }
}

