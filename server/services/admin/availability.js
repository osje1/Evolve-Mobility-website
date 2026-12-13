// Dashboard: availability days for the agenda.
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { availabilityDays, bookings, brands, dealerBrands, dealers, locations, plannings } from '../../db/schema.js'
import { capacities, dayKey } from '../../portal/capacity.js'
import { AdminError } from './bookings.js'
import { daySlots } from '../../../shared/slots.js'
import { HOLDING_STATUSES, BOOKING_STATUS } from '../../../shared/config.js'
import { daysInMonth, formatDateParts, normalizeTime, todayInAmsterdam } from '../../../shared/time.js'

// Holding bookings per date and location (several locations per date are possible since the portal).
async function holdingBookings(db, dates) {
  const byDay = new Map()
  if (dates.length === 0) return byDay
  const rows = await db
    .select({ date: bookings.date, locationId: bookings.locationId, startTime: bookings.startTime, status: bookings.status })
    .from(bookings)
    .where(and(inArray(bookings.date, dates), inArray(bookings.status, HOLDING_STATUSES)))
  for (const row of rows) {
    const key = dayKey(row.date, row.locationId)
    if (!byDay.has(key)) byDay.set(key, [])
    byDay.get(key).push({ startTime: normalizeTime(row.startTime), status: row.status })
  }
  return byDay
}

// Days with their bookings and capacity, ready for describeDay.
async function describeDays(db, days) {
  const held = await holdingBookings(db, [...new Set(days.map((day) => day.date))])
  const seats = await capacities(db, days)
  return days.map((day) => describeDay(day, held.get(dayKey(day.date, day.locationId)) ?? [], seats.get(dayKey(day.date, day.locationId))))
}

const dayColumns = {
  id: availabilityDays.id,
  date: availabilityDays.date,
  breakEnabled: availabilityDays.breakEnabled,
  disabledSlots: availabilityDays.disabledSlots,
  active: availabilityDays.active,
  locationId: locations.id,
  locationName: locations.name,
  locationCity: locations.city,
  locationActive: locations.active,
  dealerId: dealers.id,
  dealerName: dealers.name,
}

function daysQuery(db) {
  return db
    .select(dayColumns)
    .from(availabilityDays)
    .innerJoin(locations, eq(locations.id, availabilityDays.locationId))
    .innerJoin(dealers, eq(dealers.id, locations.dealerId))
}

function describeDay(day, held, capacity = 1) {
  const slots = daySlots({ breakEnabled: day.breakEnabled })
  const disabled = new Set(day.disabledSlots)
  const count = new Map()
  for (const booking of held) count.set(booking.startTime, (count.get(booking.startTime) ?? 0) + 1)
  return {
    id: day.id,
    date: day.date,
    active: day.active,
    breakEnabled: day.breakEnabled,
    disabledSlots: day.disabledSlots,
    location: { id: day.locationId, name: day.locationName, city: day.locationCity, active: day.locationActive },
    dealer: { id: day.dealerId, name: day.dealerName },
    capacity,
    slots: slots.map((slot) => ({ ...slot, disabled: disabled.has(slot.start), booked: count.has(slot.start), bookedCount: count.get(slot.start) ?? 0 })),
    pending: held.filter((booking) => booking.status === BOOKING_STATUS.PENDING).length,
    approved: held.filter((booking) => booking.status === BOOKING_STATUS.APPROVED).length,
    free: slots.filter((slot) => !disabled.has(slot.start) && (count.get(slot.start) ?? 0) < capacity).length,
  }
}

export async function locationsByDealer(db) {
  const rows = await db
    .select({
      dealerId: dealers.id,
      dealerName: dealers.name,
      dealerActive: dealers.active,
      id: locations.id,
      name: locations.name,
      street: locations.street,
      postalCode: locations.postalCode,
      city: locations.city,
      active: locations.active,
    })
    .from(locations)
    .innerJoin(dealers, eq(dealers.id, locations.dealerId))
    .orderBy(asc(dealers.name), asc(locations.name))
  // Brands per dealer, so the agenda can filter dealers by brand.
  const brandRows = await db
    .select({ dealerId: dealerBrands.dealerId, id: brands.id, name: brands.name })
    .from(dealerBrands)
    .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
    .where(eq(brands.active, true))
    .orderBy(asc(brands.name))
  const groups = []
  for (const row of rows) {
    let group = groups.find((entry) => entry.id === row.dealerId)
    if (!group) {
      group = {
        id: row.dealerId,
        name: row.dealerName,
        active: row.dealerActive,
        brands: brandRows.filter((brand) => brand.dealerId === row.dealerId).map(({ id, name }) => ({ id, name })),
        locations: [],
      }
      groups.push(group)
    }
    group.locations.push({ id: row.id, name: row.name, street: row.street, postalCode: row.postalCode, city: row.city, active: row.active })
  }
  return groups
}

export async function monthAvailability(db, month, now) {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? '')
  const today = todayInAmsterdam(now)
  const [year, monthNumber] = match ? [Number(match[1]), Number(match[2])] : today.split('-').map(Number)
  if (monthNumber < 1 || monthNumber > 12) throw new AdminError(400, 'invalid_month', 'Ongeldige maand.')
  const first = formatDateParts(year, monthNumber, 1)
  const last = formatDateParts(year, monthNumber, daysInMonth(year, monthNumber))
  const days = await daysQuery(db)
    .where(and(gte(availabilityDays.date, first), lte(availabilityDays.date, last)))
    .orderBy(asc(availabilityDays.date), asc(dealers.name))
  return {
    month: `${year}-${String(monthNumber).padStart(2, '0')}`,
    today,
    days: await describeDays(db, days),
    dealers: await locationsByDealer(db),
  }
}

// The next active training days from a date on, with booked and free slots (for the dashboard home page).
export async function upcomingDays(db, from, limit) {
  const days = await daysQuery(db)
    .where(and(gte(availabilityDays.date, from), eq(availabilityDays.active, true)))
    .orderBy(asc(availabilityDays.date), asc(dealers.name))
    .limit(limit)
  return describeDays(db, days)
}

// The day of a date, for the agenda editor and the day plan. With several locations on the date this is
// the first one by dealer name; the agenda then sends Oscar to the day view.
export async function getDayInfo(db, date) {
  const [day] = await daysQuery(db).where(eq(availabilityDays.date, date)).orderBy(asc(dealers.name)).limit(1)
  if (!day) return null
  return (await describeDays(db, [day]))[0]
}

// All locations of a date (day view).
export async function getDaysOfDate(db, date) {
  const days = await daysQuery(db).where(eq(availabilityDays.date, date)).orderBy(asc(dealers.name), asc(locations.name))
  return describeDays(db, days)
}

const MULTIPLE_LOCATIONS_MESSAGE = 'Op deze dag staan meerdere locaties. Pas ze aan in de dagweergave.'

async function activePlanningCount(tx, date, locationId) {
  const [row] = await tx
    .select({ count: sql`count(*)::int` })
    .from(plannings)
    .where(and(eq(plannings.date, date), eq(plannings.locationId, locationId), sql`${plannings.status} <> 'geannuleerd'`))
  return row.count
}

function planningsMessage(count) {
  return `Op deze locatie ${count === 1 ? 'is 1 persoon' : `zijn ${count} personen`} ingepland. Verplaats of annuleer die eerst in de dagweergave.`
}

function conflict(message) {
  return new AdminError(409, 'conflict', message)
}

function bookingsMessage(count) {
  return `Op deze dag ${count === 1 ? 'staat nog 1 actieve boeking' : `staan nog ${count} actieve boekingen`}. Annuleer die eerst.`
}

async function assertLocation(db, locationId) {
  const [location] = await db.select({ id: locations.id, active: locations.active }).from(locations).where(eq(locations.id, locationId))
  if (!location) throw new AdminError(400, 'invalid_location', 'Kies een bestaande vestiging.')
  if (!location.active) throw new AdminError(400, 'inactive_location', 'Deze vestiging is niet actief.')
}

// Creates or updates the availability of one date.
export async function saveDay(db, date, input, now) {
  if (date < todayInAmsterdam(now)) throw new AdminError(400, 'past_date', 'Een datum in het verleden kan niet worden aangepast.')
  const slots = daySlots({ breakEnabled: input.pauzeAan })
  const validStarts = new Set(slots.map((slot) => slot.start))
  const disabled = [...new Set(input.uitgeschakeldeSloten)]
  if (disabled.some((start) => !validStarts.has(start))) {
    throw new AdminError(400, 'invalid_slot', 'Een uitgeschakeld tijdslot bestaat niet op deze dag.')
  }

  return db.transaction(async (tx) => {
    await assertLocation(tx, input.vestigingId)
    const rows = await tx.select().from(availabilityDays).where(eq(availabilityDays.date, date)).for('update')
    if (rows.length > 1) throw conflict(MULTIPLE_LOCATIONS_MESSAGE)
    const [existing] = rows
    if (existing) {
      const held = (await holdingBookings(tx, [date])).get(dayKey(date, existing.locationId)) ?? []
      if (existing.locationId !== input.vestigingId || !input.actief) {
        const planned = await activePlanningCount(tx, date, existing.locationId)
        if (planned > 0) throw conflict(planningsMessage(planned))
      }
      if (held.length > 0) {
        if (existing.locationId !== input.vestigingId) {
          throw conflict(`${bookingsMessage(held.length)} De vestiging kan daarom niet worden gewijzigd.`)
        }
        if (!input.actief) throw conflict(bookingsMessage(held.length))
        const lost = held.filter((booking) => !validStarts.has(booking.startTime))
        if (lost.length > 0) {
          throw conflict(`Met deze pauze-instelling vallen ${lost.length === 1 ? 'een boeking' : `${lost.length} boekingen`} buiten de tijdsloten. Annuleer die eerst.`)
        }
        const disabledBooked = held.filter((booking) => disabled.includes(booking.startTime))
        if (disabledBooked.length > 0) {
          throw conflict(`Het tijdslot ${disabledBooked.map((b) => b.startTime).join(', ')} is geboekt en kan niet worden uitgezet. Annuleer de boeking eerst.`)
        }
      }
      await tx
        .update(availabilityDays)
        .set({ locationId: input.vestigingId, breakEnabled: input.pauzeAan, disabledSlots: disabled, active: input.actief, updatedAt: now })
        .where(eq(availabilityDays.id, existing.id))
    } else {
      await tx.insert(availabilityDays).values({ date, locationId: input.vestigingId, breakEnabled: input.pauzeAan, disabledSlots: disabled, active: input.actief })
    }
    return getDayInfo(tx, date)
  })
}

export async function deleteDay(db, date) {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(availabilityDays).where(eq(availabilityDays.date, date)).for('update')
    if (rows.length > 1) throw conflict(MULTIPLE_LOCATIONS_MESSAGE)
    const [existing] = rows
    if (!existing) throw new AdminError(404, 'not_found', 'Op deze datum is geen beschikbaarheid ingesteld.')
    const held = (await holdingBookings(tx, [date])).get(dayKey(date, existing.locationId)) ?? []
    if (held.length > 0) throw conflict(bookingsMessage(held.length))
    const planned = await activePlanningCount(tx, date, existing.locationId)
    if (planned > 0) throw conflict(planningsMessage(planned))
    await tx.delete(availabilityDays).where(eq(availabilityDays.id, existing.id))
    return { deleted: date }
  })
}

// Opens several dates at once for the same location. Dates that already have availability are skipped.
export async function createDays(db, input, now) {
  const today = todayInAmsterdam(now)
  await assertLocation(db, input.vestigingId)
  const dates = [...new Set(input.datums)].sort()
  const existing = await db.select({ date: availabilityDays.date }).from(availabilityDays).where(inArray(availabilityDays.date, dates))
  const taken = new Set(existing.map((row) => row.date))
  const created = []
  const skipped = []
  for (const date of dates) {
    if (date < today) skipped.push({ date, reason: 'Datum ligt in het verleden.' })
    else if (taken.has(date)) skipped.push({ date, reason: 'Op deze datum staat al een dag in de agenda.' })
    else created.push(date)
  }
  if (created.length > 0) {
    await db
      .insert(availabilityDays)
      .values(created.map((date) => ({ date, locationId: input.vestigingId, breakEnabled: input.pauzeAan })))
      .onConflictDoNothing()
  }
  return { created, skipped }
}

// Settings of one location on a date (day view): break, slots and visibility for customers. The same checks
// as saveDay, without changing the location.
export async function saveLocationDay(db, date, locationId, input, now) {
  if (date < todayInAmsterdam(now)) throw new AdminError(400, 'past_date', 'Een datum in het verleden kan niet worden aangepast.')
  const slots = daySlots({ breakEnabled: input.pauzeAan })
  const validStarts = new Set(slots.map((slot) => slot.start))
  const disabled = [...new Set(input.uitgeschakeldeSloten)]
  if (disabled.some((start) => !validStarts.has(start))) throw new AdminError(400, 'invalid_slot', 'Een uitgeschakeld tijdslot bestaat niet op deze dag.')
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(availabilityDays)
      .where(and(eq(availabilityDays.date, date), eq(availabilityDays.locationId, locationId)))
      .for('update')
    if (!existing) throw new AdminError(404, 'not_found', 'Deze locatie staat niet op deze dag.')
    const held = (await holdingBookings(tx, [date])).get(dayKey(date, locationId)) ?? []
    if (!input.actief) {
      const planned = await activePlanningCount(tx, date, locationId)
      if (planned > 0) throw conflict(planningsMessage(planned))
      if (held.length > 0) throw conflict(bookingsMessage(held.length))
    }
    const lost = held.filter((booking) => !validStarts.has(booking.startTime))
    if (lost.length > 0) throw conflict(`Met deze pauze-instelling vallen ${lost.length === 1 ? 'een boeking' : `${lost.length} boekingen`} buiten de tijdsloten. Annuleer die eerst.`)
    const disabledBooked = held.filter((booking) => disabled.includes(booking.startTime))
    if (disabledBooked.length > 0) {
      throw conflict(`Het tijdslot ${[...new Set(disabledBooked.map((b) => b.startTime))].join(', ')} is geboekt en kan niet worden uitgezet. Annuleer de boeking eerst.`)
    }
    await tx
      .update(availabilityDays)
      .set({ breakEnabled: input.pauzeAan, disabledSlots: disabled, active: input.actief, updatedAt: now })
      .where(eq(availabilityDays.id, existing.id))
  })
}
