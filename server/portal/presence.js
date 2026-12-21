// Presence with signature. A contractor can register every customer of his location on the day itself, at
// any moment and in any order (also before the time slot). "Niet aanwezig" can become "Aanwezig" until
// "Dag afronden"; a signature can never be changed by the contractor. Oscar can change everything,
// which is marked as "aangepast door beheer".
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, sql } from 'drizzle-orm'
import { bookings, contractors, dealers, locations, plannings, presence, presenceDays, presenceKeys } from '../db/schema.js'
import { HOLDING_STATUSES } from '../../shared/config.js'
import { OWNER_NAME, contractorName } from '../../shared/portal.js'
import { addDays, normalizeTime, todayInAmsterdam } from '../../shared/time.js'
import { formatLicensePlate } from '../../shared/validation.js'

export class PresenceError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

// How long after the day a registration made offline on the day itself is still accepted.
const OFFLINE_GRACE_DAYS = 2

function registeredBy(row) {
  if (row.byOwner) return OWNER_NAME
  if (row.firstName) return [row.firstName, row.lastName].join(' ')
  return null
}

export async function presenceForBookings(db, bookingIds, { withSignature = false } = {}) {
  const result = new Map()
  if (bookingIds.length === 0) return result
  const rows = await db
    .select({
      bookingId: presence.bookingId,
      status: presence.status,
      registeredAt: presence.registeredAt,
      byOwner: presence.byOwner,
      adjustedByAdminAt: presence.adjustedByAdminAt,
      updatedAt: presence.updatedAt,
      // The signature itself only when asked for: it is the largest part by far.
      signature: withSignature ? presence.signature : sql`null`,
      hasSignature: sql`${presence.signature} is not null`,
      firstName: contractors.firstName,
      lastName: contractors.lastName,
    })
    .from(presence)
    .leftJoin(contractors, eq(contractors.id, presence.contractorId))
    .where(inArray(presence.bookingId, bookingIds))
  for (const row of rows) {
    result.set(row.bookingId, {
      status: row.status,
      registeredAt: row.registeredAt,
      registeredBy: registeredBy(row),
      adjusted: Boolean(row.adjustedByAdminAt),
      hasSignature: Boolean(row.hasSignature),
      version: row.updatedAt ? new Date(row.updatedAt).getTime() : null,
      ...(withSignature ? { signature: row.signature } : {}),
    })
  }
  return result
}

// Map locationId -> report state of a date.
export async function presenceDaysOf(db, date) {
  const rows = await db
    .select({ day: presenceDays, firstName: contractors.firstName, lastName: contractors.lastName })
    .from(presenceDays)
    .leftJoin(contractors, eq(contractors.id, presenceDays.finalizedByContractorId))
    .where(eq(presenceDays.date, date))
  return new Map(
    rows
      .filter((row) => row.day.finalizedAt)
      .map((row) => [
        row.day.locationId,
        { finalizedAt: row.day.finalizedAt, finalizedBy: row.day.finalizedByOwner ? OWNER_NAME : [row.firstName, row.lastName].filter(Boolean).join(' ') },
      ]),
  )
}

async function isFinalized(tx, date, locationId) {
  const [row] = await tx.select().from(presenceDays).where(and(eq(presenceDays.date, date), eq(presenceDays.locationId, locationId)))
  return Boolean(row?.finalizedAt)
}

async function confirmedPlanning(tx, contractorId, date, locationId) {
  const [row] = await tx
    .select()
    .from(plannings)
    .where(and(eq(plannings.contractorId, contractorId), eq(plannings.date, date), eq(plannings.locationId, locationId), eq(plannings.status, 'bevestigd')))
  return row ?? null
}

// The moment of the registration: the time on the phone when it was made offline, otherwise now.
function effectiveTime(input, now) {
  if (!input.tijdstip) return now
  const claimed = new Date(input.tijdstip)
  if (Number.isNaN(claimed.getTime()) || claimed > now) return now
  return claimed
}

// actor: { contractor } or { owner: true }. Returns the presence of the booking after the change.
export async function registerPresence(db, actor, bookingId, input, now) {
  return db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update')
    const notFound = new PresenceError(404, 'not_found', 'Deze klant staat niet (meer) op je lijst.')
    if (!booking || !HOLDING_STATUSES.includes(booking.status) || booking.anonymizedAt) throw notFound

    if (input.sleutel) {
      const [known] = await tx.select().from(presenceKeys).where(eq(presenceKeys.key, input.sleutel))
      if (known) {
        if (known.bookingId !== bookingId) throw new PresenceError(409, 'key_reused', 'Er ging iets mis. Probeer het opnieuw.')
        return (await presenceForBookings(tx, [bookingId])).get(bookingId) ?? null
      }
    }

    const at = effectiveTime(input, now)
    const finalized = await isFinalized(tx, booking.date, booking.locationId)
    const [existing] = await tx.select().from(presence).where(eq(presence.bookingId, bookingId))

    if (!actor.owner) {
      if (!(await confirmedPlanning(tx, actor.contractor.id, booking.date, booking.locationId))) throw notFound
      const today = todayInAmsterdam(now)
      const onTheDay = todayInAmsterdam(at) === booking.date && today <= addDays(booking.date, OFFLINE_GRACE_DAYS)
      if (!onTheDay) throw new PresenceError(409, 'wrong_day', 'Je kunt de aanwezigheid alleen op de dag zelf registreren.')
      if (finalized) throw new PresenceError(409, 'finalized', 'Deze dag is afgerond. Neem contact op met Evolve Mobility om iets te wijzigen.')
      if (existing?.status === 'aanwezig') throw new PresenceError(409, 'already_present', 'Deze klant is al als aanwezig geregistreerd met handtekening.')
      if (input.status === 'open') throw notFound
    }

    if (input.status === 'aanwezig' && !input.handtekening && !(actor.owner && existing?.signature)) {
      throw new PresenceError(422, 'signature_required', 'Laat de klant eerst tekenen.')
    }

    const adjusted = actor.owner && (Boolean(existing) || finalized) ? now : null
    if (input.status === 'open') {
      await tx.delete(presence).where(eq(presence.bookingId, bookingId))
    } else {
      const values = {
        bookingId,
        status: input.status,
        registeredAt: at,
        receivedAt: now,
        contractorId: actor.owner ? null : actor.contractor.id,
        byOwner: Boolean(actor.owner),
        signature: input.status === 'aanwezig' ? (input.handtekening ?? existing?.signature ?? null) : null,
        adjustedByAdminAt: adjusted ?? existing?.adjustedByAdminAt ?? null,
        updatedAt: now,
      }
      if (existing) await tx.update(presence).set(values).where(eq(presence.id, existing.id))
      else await tx.insert(presence).values(values)
    }
    if (input.sleutel) await tx.insert(presenceKeys).values({ key: input.sleutel, bookingId })
    return (await presenceForBookings(tx, [bookingId])).get(bookingId) ?? null
  })
}

// "Dag afronden" for one location. Contractors only on their own confirmed day, from the day itself on.
export async function finalizeDay(db, actor, date, locationId, now) {
  if (!actor.owner) {
    if (!(await confirmedPlanning(db, actor.contractor.id, date, locationId))) throw new PresenceError(404, 'not_found', 'Deze dag staat niet in je planning.')
    if (date > todayInAmsterdam(now)) throw new PresenceError(409, 'too_early', 'Je kunt de dag pas afronden op de dag zelf.')
  }
  await db
    .insert(presenceDays)
    .values({ date, locationId, finalizedAt: now, finalizedByContractorId: actor.owner ? null : actor.contractor.id, finalizedByOwner: Boolean(actor.owner) })
    .onConflictDoUpdate({
      target: [presenceDays.date, presenceDays.locationId],
      set: { finalizedAt: sql`coalesce(${presenceDays.finalizedAt}, ${now})`, finalizedByContractorId: sql`coalesce(${presenceDays.finalizedByContractorId}, excluded.afgerond_door_opdrachtnemer_id)`, finalizedByOwner: sql`${presenceDays.finalizedByOwner} or excluded.afgerond_door_eigenaar` },
    })
  return (await presenceDaysOf(db, date)).get(locationId)
}

// Oscar can open a finished day again.
export async function reopenDay(db, date, locationId) {
  await db
    .update(presenceDays)
    .set({ finalizedAt: null, finalizedByContractorId: null, finalizedByOwner: false })
    .where(and(eq(presenceDays.date, date), eq(presenceDays.locationId, locationId)))
}

// Presence report for the dashboard and the PDF: finished days in a period, optionally for one dealer,
// location or trainer. Only what the dealer needs: no phone numbers, e-mail addresses, fees or project numbers.
// withSignatures: the PDF needs the signatures themselves; the dashboard only whether there is one (and its
// version, so the browser may keep it until it changes). Four queries, whatever the number of days.
export async function presenceReport(db, { from, to, dealerId = null, locationId = null, trainer = null }, { withSignatures = true } = {}) {
  const conditions = [isNotNull(presenceDays.finalizedAt)]
  if (from) conditions.push(gte(presenceDays.date, from))
  if (to) conditions.push(lte(presenceDays.date, to))
  if (locationId) conditions.push(eq(presenceDays.locationId, locationId))
  if (dealerId) conditions.push(eq(locations.dealerId, dealerId))
  const days = await db
    .select({ date: presenceDays.date, locationId: presenceDays.locationId, finalizedAt: presenceDays.finalizedAt, pdfDownloadedAt: presenceDays.pdfDownloadedAt, locationName: locations.name, city: locations.city, dealerId: dealers.id, dealerName: dealers.name })
    .from(presenceDays)
    .innerJoin(locations, eq(locations.id, presenceDays.locationId))
    .innerJoin(dealers, eq(dealers.id, locations.dealerId))
    .where(and(...conditions))
    .orderBy(asc(presenceDays.date), asc(dealers.name))
  if (days.length === 0) return []
  const keyOf = (date, location) => `${date}|${location}`
  const dayKeys = days.map((day) => keyOf(day.date, day.locationId))
  const dates = [...new Set(days.map((day) => day.date))]
  const locationIds = [...new Set(days.map((day) => day.locationId))]
  const inDays = (dateColumn, locationColumn) => and(inArray(dateColumn, dates), inArray(locationColumn, locationIds))
  const [bookingRows, trainerRows] = await Promise.all([
    db
      .select()
      .from(bookings)
      .where(and(inDays(bookings.date, bookings.locationId), inArray(bookings.status, HOLDING_STATUSES)))
      .orderBy(asc(bookings.startTime), asc(bookings.seat)),
    db
      .select({ date: plannings.date, locationId: plannings.locationId, owner: plannings.owner, firstName: contractors.firstName, lastName: contractors.lastName, contractorId: plannings.contractorId })
      .from(plannings)
      .leftJoin(contractors, eq(contractors.id, plannings.contractorId))
      .where(and(inDays(plannings.date, plannings.locationId), eq(plannings.status, 'bevestigd')))
      .orderBy(asc(plannings.id)),
  ])
  const wanted = new Set(dayKeys)
  const dayBookings = bookingRows.filter((row) => wanted.has(keyOf(row.date, row.locationId)))
  const states = await presenceForBookings(
    db,
    dayBookings.map((row) => row.id),
    { withSignature: withSignatures },
  )
  const result = []
  for (const day of days) {
    const key = keyOf(day.date, day.locationId)
    const rows = dayBookings.filter((row) => keyOf(row.date, row.locationId) === key)
    const trainers = trainerRows.filter((row) => keyOf(row.date, row.locationId) === key)
    const trainerNames = trainers.map((row) => (row.owner ? OWNER_NAME : contractorName(row)))
    if (trainer === 'eigenaar' && !trainers.some((row) => row.owner)) continue
    if (typeof trainer === 'number' && !trainers.some((row) => row.contractorId === trainer)) continue
    const lines = rows.map((row) => {
      const state = states.get(row.id)
      return {
        bookingId: row.id,
        date: row.date,
        startTime: normalizeTime(row.startTime),
        customerName: row.anonymizedAt ? 'Gegevens opgeruimd' : [row.firstName, row.lastName].filter(Boolean).join(' '),
        licensePlateFormatted: row.licensePlate ? formatLicensePlate(row.licensePlate) : '',
        status: state?.status ?? 'open',
        registeredAt: state?.registeredAt ?? null,
        trainer: state?.registeredBy ?? trainerNames.join(', '),
        ...(withSignatures ? { signature: state?.signature ?? null } : { hasSignature: state?.hasSignature ?? false, signatureVersion: state?.version ?? null }),
        adjusted: state?.adjusted ?? false,
      }
    })
    result.push({
      date: day.date,
      location: { id: day.locationId, name: day.locationName, city: day.city },
      dealer: { id: day.dealerId, name: day.dealerName },
      trainers: trainerNames,
      finalizedAt: day.finalizedAt,
      pdfDownloadedAt: day.pdfDownloadedAt,
      present: lines.filter((line) => line.status === 'aanwezig').length,
      absent: lines.filter((line) => line.status === 'niet_aanwezig').length,
      open: lines.filter((line) => line.status === 'open').length,
      lines,
    })
  }
  return result
}

export async function markPdfDownloaded(db, days, now) {
  for (const day of days) {
    await db.update(presenceDays).set({ pdfDownloadedAt: now }).where(and(eq(presenceDays.date, day.date), eq(presenceDays.locationId, day.location.id)))
  }
}

// For "Opruimen": finished days with presence before the cutoff whose PDF was never downloaded.
export async function undownloadedBefore(db, cutoff) {
  const [row] = await db
    .select({ count: sql`count(*)::int` })
    .from(presenceDays)
    .where(and(isNotNull(presenceDays.finalizedAt), lt(presenceDays.date, cutoff), sql`${presenceDays.pdfDownloadedAt} is null`))
  return row.count
}

// Signatures of several bookings as data URLs (for the dashboard): { bookingId: dataUrl }.
export async function signaturesOf(db, bookingIds) {
  if (bookingIds.length === 0) return {}
  const rows = await db
    .select({ bookingId: presence.bookingId, signature: presence.signature })
    .from(presence)
    .where(and(inArray(presence.bookingId, bookingIds), isNotNull(presence.signature)))
  return Object.fromEntries(rows.filter((row) => /^data:image\/png;base64,/.test(row.signature)).map((row) => [row.bookingId, row.signature]))
}

// The signature of a booking as PNG bytes (for the dashboard), or null.
export async function signatureOf(db, bookingId) {
  const [row] = await db.select({ signature: presence.signature }).from(presence).where(eq(presence.bookingId, bookingId))
  if (!row?.signature) return null
  return Buffer.from(row.signature.replace(/^data:image\/png;base64,/, ''), 'base64')
}
