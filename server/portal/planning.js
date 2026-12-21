// Day view in the dashboard: locations of a day, who is available, planning people (contractors and Oscar),
// fees, confirming (project numbers and messages), changing and cancelling.
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm'
import { availabilityDays, bookingEvents, bookings, brands, contractorAvailability, contractors, locations, plannings, presenceDays, projectCounters } from '../db/schema.js'
import { getDaysOfDate, locationsByDealer } from '../services/admin/availability.js'
import { AdminError, vehicleOf } from '../services/admin/bookings.js'
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from '../db/errors.js'
import { daySlots } from '../../shared/slots.js'
import { BOOKING_STATUS, HOLDING_STATUSES, MAIL_TYPES } from '../../shared/config.js'
import { normalizeTime, parseDate, todayInAmsterdam } from '../../shared/time.js'
import { OWNER_NAME, contractorName, formatEuro, formatProjectNumber } from '../../shared/portal.js'
import { formatLicensePlate } from '../../shared/validation.js'
import { mailGapMs } from '../mail/mailer.js'
import { sendBookingMail } from '../services/notifications.js'
import { deliverNotices, queueNotice } from './notices.js'
import { presenceForBookings, presenceDaysOf } from './presence.js'

const conflict = (message, extra) => Object.assign(new AdminError(409, 'conflict', message), extra ?? {})

function personName(planning, contractor) {
  return planning.owner ? OWNER_NAME : contractorName(contractor)
}

export async function dayView(db, date, now) {
  const today = todayInAmsterdam(now)
  const days = await getDaysOfDate(db, date)
  const rows = await db
    .select({ planning: plannings, contractor: contractors })
    .from(plannings)
    .leftJoin(contractors, eq(contractors.id, plannings.contractorId))
    .where(and(eq(plannings.date, date), ne(plannings.status, 'geannuleerd')))
    .orderBy(asc(plannings.id))
  const available = await db
    .select({ contractor: contractors })
    .from(contractorAvailability)
    .innerJoin(contractors, eq(contractors.id, contractorAvailability.contractorId))
    .where(and(eq(contractorAvailability.date, date), eq(contractors.status, 'actief')))
    .orderBy(asc(contractors.number))
  const availableIds = new Set(available.map((row) => row.contractor.id))
  const plannedAt = new Map(rows.filter((row) => row.planning.contractorId).map((row) => [row.planning.contractorId, row.planning.locationId]))
  const ownerPlanned = rows.find((row) => row.planning.owner)

  const bookingRows = days.length
    ? await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.date, date), inArray(bookings.status, HOLDING_STATUSES)))
        .orderBy(asc(bookings.startTime), asc(bookings.seat))
    : []
  const presence = await presenceForBookings(db, bookingRows.map((booking) => booking.id))
  const brandIds = [...new Set(bookingRows.map((booking) => booking.brandId).filter(Boolean))]
  const brandNames = new Map(brandIds.length ? (await db.select({ id: brands.id, name: brands.name }).from(brands).where(inArray(brands.id, brandIds))).map((row) => [row.id, row.name]) : [])
  const reports = await presenceDaysOf(db, date)

  const locationsOfDay = days.map((day) => {
    const people = rows
      .filter((row) => row.planning.locationId === day.location.id)
      .map(({ planning, contractor }) => ({
        planningId: planning.id,
        owner: planning.owner,
        contractorId: planning.contractorId,
        name: personName(planning, contractor),
        letter: contractor?.letter ?? null,
        kind: contractor?.kind ?? null,
        status: planning.status,
        feeCents: planning.feeCents,
        defaultFeeCents: contractor?.defaultFeeCents ?? 0,
        projectNumber: planning.projectNumber,
        stillAvailable: planning.owner || availableIds.has(planning.contractorId),
        blocked: contractor?.status === 'geblokkeerd',
      }))
    const confirmed = people.filter((person) => person.status === 'bevestigd').length
    const dayBookings = bookingRows.filter((booking) => booking.locationId === day.location.id)
    const overbooked = day.slots.filter((slot) => slot.bookedCount > Math.max(1, confirmed)).map((slot) => slot.start)
    const report = reports.get(day.location.id)
    return {
      ...day,
      people,
      overbooked,
      customers: dayBookings.map((booking) => ({
        id: booking.id,
        startTime: normalizeTime(booking.startTime),
        endTime: normalizeTime(booking.endTime),
        firstName: booking.firstName,
        lastName: booking.lastName,
        licensePlateFormatted: booking.licensePlate ? formatLicensePlate(booking.licensePlate) : null,
        brand: brandNames.get(booking.brandId) ?? null,
        model: booking.model,
        vehicle: vehicleOf(booking, brandNames.get(booking.brandId) ?? null),
        status: booking.status,
        pending: booking.status === BOOKING_STATUS.PENDING,
        presence: presence.get(booking.id) ?? null,
      })),
      report: report ? { finalizedAt: report.finalizedAt, finalizedBy: report.finalizedBy } : null,
    }
  })

  const candidates = available.map(({ contractor }) => ({
    id: contractor.id,
    name: contractorName(contractor),
    letter: contractor.letter,
    kind: contractor.kind,
    defaultFeeCents: contractor.defaultFeeCents,
    plannedLocationId: plannedAt.get(contractor.id) ?? null,
  }))
  const usedDealers = new Set(days.map((day) => day.dealer.id))
  const dealerOptions = (await locationsByDealer(db)).filter((dealer) => dealer.active && !usedDealers.has(dealer.id))
  return {
    date,
    today,
    past: date < today,
    locations: locationsOfDay,
    available: candidates,
    owner: { name: OWNER_NAME, plannedLocationId: ownerPlanned?.planning.locationId ?? null },
    concepts: rows.filter((row) => row.planning.status === 'concept').length,
    dealerOptions,
  }
}

function assertNotPast(date, now, message = 'Deze dag ligt in het verleden.') {
  if (date < todayInAmsterdam(now)) throw new AdminError(400, 'past_date', message)
}

// Adding a location to a day is the same as opening the day for customer bookings at that dealer.
export async function addLocation(db, date, input, now) {
  assertNotPast(date, now, 'Een dag in het verleden kan geen locatie meer krijgen.')
  const [location] = await db.select().from(locations).where(eq(locations.id, input.vestigingId))
  if (!location) throw new AdminError(400, 'invalid_location', 'Kies een bestaande vestiging.')
  if (!location.active) throw new AdminError(400, 'inactive_location', 'Deze vestiging is niet actief.')
  try {
    await db.insert(availabilityDays).values({ date, locationId: location.id, breakEnabled: input.pauzeAan })
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) {
      throw conflict(
        pgConstraint(error) === 'beschikbaarheidsdagen_datum_dealer_uniek'
          ? 'Deze dealer staat al met een locatie op deze dag. Per dealer kan er één locatie per dag zijn.'
          : 'Deze locatie staat al op deze dag.',
      )
    }
    throw error
  }
  return dayView(db, date, now)
}

export async function removeLocation(db, date, locationId, now) {
  assertNotPast(date, now)
  return db.transaction(async (tx) => {
    const [day] = await tx.select().from(availabilityDays).where(and(eq(availabilityDays.date, date), eq(availabilityDays.locationId, locationId))).for('update')
    if (!day) throw new AdminError(404, 'not_found', 'Deze locatie staat niet op deze dag.')
    const [held] = await tx
      .select({ count: sql`count(*)::int` })
      .from(bookings)
      .where(and(eq(bookings.date, date), eq(bookings.locationId, locationId), inArray(bookings.status, HOLDING_STATUSES)))
    if (held.count > 0) throw conflict(`Op deze locatie ${held.count === 1 ? 'staat nog 1 boeking' : `staan nog ${held.count} boekingen`}. Annuleer die eerst.`)
    const [planned] = await tx
      .select({ count: sql`count(*)::int` })
      .from(plannings)
      .where(and(eq(plannings.date, date), eq(plannings.locationId, locationId), ne(plannings.status, 'geannuleerd')))
    if (planned.count > 0) throw conflict('Op deze locatie is nog iemand ingepland. Haal die eerst weg.')
    await tx.delete(availabilityDays).where(eq(availabilityDays.id, day.id))
  }).then(() => dayView(db, date, now))
}

async function requireDay(tx, date, locationId) {
  const [day] = await tx.select().from(availabilityDays).where(and(eq(availabilityDays.date, date), eq(availabilityDays.locationId, locationId)))
  if (!day) throw new AdminError(400, 'invalid_location', 'Voeg deze locatie eerst toe aan de dag.')
  return day
}

// Plans a contractor (only when available that day) or Oscar (always). The planning stays a concept until
// "Bevestigen": the contractor sees nothing and gets no message before that.
export async function planPerson(db, date, input, now) {
  assertNotPast(date, now, 'Op een dag in het verleden kan niemand meer worden ingepland.')
  try {
    await db.transaction(async (tx) => {
      await requireDay(tx, date, input.vestigingId)
      if (input.opdrachtnemerId === null) {
        await tx.insert(plannings).values({ date, locationId: input.vestigingId, owner: true, feeCents: 0 })
        return
      }
      const [contractor] = await tx.select().from(contractors).where(eq(contractors.id, input.opdrachtnemerId)).for('update')
      if (!contractor) throw new AdminError(400, 'invalid_contractor', 'Kies een opdrachtnemer.')
      if (contractor.status !== 'actief') throw conflict(`${contractorName(contractor)} is geblokkeerd en kan niet worden ingepland.`)
      const [available] = await tx
        .select()
        .from(contractorAvailability)
        .where(and(eq(contractorAvailability.contractorId, contractor.id), eq(contractorAvailability.date, date)))
      if (!available) throw conflict(`${contractorName(contractor)} is op deze dag niet beschikbaar.`)
      const feeCents = input.vergoedingCenten ?? contractor.defaultFeeCents
      await tx.insert(plannings).values({ date, locationId: input.vestigingId, contractorId: contractor.id, feeCents })
      if (input.alsStandaard) await tx.update(contractors).set({ defaultFeeCents: feeCents, updatedAt: now }).where(eq(contractors.id, contractor.id))
    })
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) {
      throw conflict(input.opdrachtnemerId === null ? 'U staat op deze dag al ingepland.' : 'Deze persoon staat op deze dag al op een locatie. Per dag kan iemand op één locatie staan.')
    }
    throw error
  }
  return dayView(db, date, now)
}

async function loadPlanning(tx, id) {
  const [planning] = await tx.select().from(plannings).where(eq(plannings.id, id)).for('update')
  if (!planning || planning.status === 'geannuleerd') throw new AdminError(404, 'not_found', 'Deze planning bestaat niet (meer).')
  return planning
}

// Moving to another location on the same day keeps the project number. Fee changes are possible later too,
// also for days that were worked; the contractor gets a message when the planning was confirmed.
export async function updatePlanning(db, id, input, now) {
  let noticeIds = []
  let date
  await db.transaction(async (tx) => {
    const planning = await loadPlanning(tx, id)
    date = planning.date
    const values = { updatedAt: now }
    let moved = false
    let feeChanged = false
    if (input.vestigingId !== undefined && input.vestigingId !== planning.locationId) {
      assertNotPast(planning.date, now, 'Een dag in het verleden kan niet meer naar een andere locatie.')
      await requireDay(tx, planning.date, input.vestigingId)
      values.locationId = input.vestigingId
      moved = true
    }
    if (input.vergoedingCenten !== undefined && !planning.owner && input.vergoedingCenten !== planning.feeCents) {
      values.feeCents = input.vergoedingCenten
      feeChanged = true
    }
    if (input.alsStandaard && !planning.owner && input.vergoedingCenten !== undefined) {
      await tx.update(contractors).set({ defaultFeeCents: input.vergoedingCenten, updatedAt: now }).where(eq(contractors.id, planning.contractorId))
    }
    if (!moved && !feeChanged) return
    if (planning.status === 'bevestigd' && moved) values.version = planning.version + 1
    await tx.update(plannings).set(values).where(eq(plannings.id, id))
    if (planning.status === 'bevestigd') {
      noticeIds = await queueNotice(tx, { planningId: id, contractorId: planning.contractorId, type: moved ? 'gewijzigd' : 'vergoeding' })
    }
  })
  await deliverNotices(db, noticeIds, now)
  return dayView(db, date, now)
}

// A concept simply disappears. A confirmed planning is cancelled: its project number stays in the database
// (and is never used again), the calendar item disappears and the contractor gets a message.
async function cancelPlanningRow(tx, planning, now) {
  if (planning.status === 'concept') {
    await tx.delete(plannings).where(eq(plannings.id, planning.id))
    return []
  }
  await tx.update(plannings).set({ status: 'geannuleerd', cancelledAt: now, version: planning.version + 1, updatedAt: now }).where(eq(plannings.id, planning.id))
  return queueNotice(tx, { planningId: planning.id, contractorId: planning.contractorId, type: 'geannuleerd' })
}

export async function cancelPlanning(db, id, now) {
  let noticeIds = []
  let date
  await db.transaction(async (tx) => {
    const planning = await loadPlanning(tx, id)
    date = planning.date
    noticeIds = await cancelPlanningRow(tx, planning, now)
  })
  await deliverNotices(db, noticeIds, now)
  return dayView(db, date, now)
}

const pause = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve())

// Cancels a dealer on a day in one go: the day closes for customers, every booking still holding a slot is
// cancelled, concepts disappear and confirmed people are cancelled. Afterwards every contractor and every
// customer gets a message. Also used to take away a dealer added by mistake (then nobody gets a message).
export async function cancelLocationDay(db, date, locationId, { explanation = null } = {}, now) {
  assertNotPast(date, now, 'Een dag in het verleden kan niet meer worden geannuleerd.')
  let noticeIds = []
  let bookingIds = []
  let people = 0
  await db.transaction(async (tx) => {
    // Deleting the day row first waits for a booking that is just being made (it share locks the row) and
    // keeps new bookings out.
    const [day] = await tx
      .delete(availabilityDays)
      .where(and(eq(availabilityDays.date, date), eq(availabilityDays.locationId, locationId)))
      .returning({ id: availabilityDays.id })
    if (!day) throw new AdminError(404, 'not_found', 'Deze locatie staat niet (meer) op deze dag.')
    const [report] = await tx
      .select({ finalizedAt: presenceDays.finalizedAt })
      .from(presenceDays)
      .where(and(eq(presenceDays.date, date), eq(presenceDays.locationId, locationId)))
    if (report?.finalizedAt) throw conflict('Deze dag is al afgerond. Open de dag eerst opnieuw in de Dagweergave.')

    const held = await tx
      .select({ id: bookings.id, status: bookings.status })
      .from(bookings)
      .where(and(eq(bookings.date, date), eq(bookings.locationId, locationId), inArray(bookings.status, HOLDING_STATUSES)))
      .for('update')
    for (const booking of held) {
      await tx.update(bookings).set({ status: BOOKING_STATUS.CANCELLED, cancelledAt: now, reason: explanation }).where(eq(bookings.id, booking.id))
      await tx.insert(bookingEvents).values({
        bookingId: booking.id,
        actor: 'beheerder',
        type: 'geannuleerd',
        details: { van: booking.status, toelichting: Boolean(explanation), dagGeannuleerd: true },
      })
    }
    bookingIds = held.map((booking) => booking.id)

    const planned = await tx
      .select()
      .from(plannings)
      .where(and(eq(plannings.date, date), eq(plannings.locationId, locationId), ne(plannings.status, 'geannuleerd')))
      .for('update')
    for (const planning of planned) {
      if (planning.status === 'bevestigd' && !planning.owner) people += 1
      noticeIds.push(...(await cancelPlanningRow(tx, planning, now)))
    }
  })

  const contractorDelivery = await deliverNotices(db, noticeIds, now)
  const customerDelivery = { sent: 0, failed: 0 }
  for (const [index, bookingId] of bookingIds.entries()) {
    if (index > 0) await pause(mailGapMs())
    const result = await sendBookingMail(db, bookingId, MAIL_TYPES.CANCELLATION, { now })
    if (result.ok) customerDelivery.sent += 1
    else customerDelivery.failed += 1
  }
  return {
    ...(await dayView(db, date, now)),
    cancelled: { bookings: bookingIds.length, people },
    delivery: { contractors: contractorDelivery, customers: customerDelivery },
  }
}

// Next sequence number for a contractor in the month of the work day. Raised in one statement, so two
// confirmations at the same time never get the same number, and a number is never handed out again.
async function nextSequence(tx, contractorId, date) {
  const { year, month } = parseDate(date)
  const { rows } = await tx.execute(sql`insert into projectnummer_tellers (opdrachtnemer_id, jaar, maand, laatste)
    values (${contractorId}, ${year}, ${month}, 1)
    on conflict (opdrachtnemer_id, jaar, maand) do update set laatste = projectnummer_tellers.laatste + 1
    returning laatste`)
  return rows[0].laatste
}

// Confirms every concept of the day: project numbers are made (in the order of confirming) and the
// messages go out. A fee of 0 needs an explicit yes.
export async function confirmDay(db, date, input, now) {
  assertNotPast(date, now, 'Een dag in het verleden kan niet meer worden bevestigd.')
  let noticeIds = []
  await db.transaction(async (tx) => {
    const concepts = await tx
      .select({ planning: plannings, contractor: contractors })
      .from(plannings)
      .leftJoin(contractors, eq(contractors.id, plannings.contractorId))
      .where(and(eq(plannings.date, date), eq(plannings.status, 'concept')))
      .orderBy(asc(plannings.id))
      .for('update', { of: plannings })
    if (concepts.length === 0) throw new AdminError(400, 'nothing_to_confirm', 'Er is niets om te bevestigen.')
    const zero = concepts.filter((row) => !row.planning.owner && row.planning.feeCents === 0)
    if (zero.length > 0 && !input.nulBevestigd) {
      throw Object.assign(new AdminError(409, 'zero_fee', `Vergoeding is ${formatEuro(0)}, klopt dat?`), {
        extra: { names: zero.map((row) => contractorName(row.contractor)) },
      })
    }
    for (const { planning, contractor } of concepts) {
      if (planning.owner) {
        await tx.update(plannings).set({ status: 'bevestigd', confirmedAt: now, updatedAt: now }).where(eq(plannings.id, planning.id))
        continue
      }
      if (contractor.status !== 'actief') throw conflict(`${contractorName(contractor)} is geblokkeerd. Haal deze persoon eerst weg.`)
      const projectNumber = planning.projectNumber ?? formatProjectNumber(contractor.letter, planning.date, await nextSequence(tx, contractor.id, planning.date))
      await tx
        .update(plannings)
        .set({ status: 'bevestigd', confirmedAt: now, projectNumber, version: planning.version + 1, updatedAt: now })
        .where(eq(plannings.id, planning.id))
      noticeIds.push(...(await queueNotice(tx, { planningId: planning.id, contractorId: contractor.id, type: 'ingepland' })))
    }
  })
  const delivery = await deliverNotices(db, noticeIds, now)
  return { ...(await dayView(db, date, now)), delivery }
}

// Default slots of a day, for the dashboard (used when adding a location).
export function defaultSlots(breakEnabled = true) {
  return daySlots({ breakEnabled })
}
