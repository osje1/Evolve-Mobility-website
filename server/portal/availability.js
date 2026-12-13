// Availability of a contractor: whole days, open or closed. A contractor never chooses a location or dealer.
// A day on which he is planned (confirmed or not yet confirmed) cannot be withdrawn; he has to contact Oscar.
import { and, asc, eq, gte, inArray, lte, ne } from 'drizzle-orm'
import { contractorAvailability, plannings } from '../db/schema.js'
import { monthRange } from './contractors.js'
import { OverviewError } from './overview.js'
import { AVAILABILITY_MAX_DAYS, expandAvailability } from '../../shared/portal.js'
import { addDays, todayInAmsterdam } from '../../shared/time.js'

export async function monthOfAvailability(db, contractor, month, now) {
  const { first, last } = monthRange(month)
  const available = await db
    .select({ date: contractorAvailability.date })
    .from(contractorAvailability)
    .where(and(eq(contractorAvailability.contractorId, contractor.id), gte(contractorAvailability.date, first), lte(contractorAvailability.date, last)))
    .orderBy(asc(contractorAvailability.date))
  // Only confirmed days are shown as planned; a concept is not visible to the contractor yet.
  const planned = await db
    .select({ date: plannings.date, id: plannings.id })
    .from(plannings)
    .where(and(eq(plannings.contractorId, contractor.id), eq(plannings.status, 'bevestigd'), gte(plannings.date, first), lte(plannings.date, last)))
  const today = todayInAmsterdam(now)
  return {
    month,
    today,
    lastDate: addDays(today, AVAILABILITY_MAX_DAYS),
    available: available.map((row) => row.date),
    planned: planned.map((row) => ({ date: row.date, planningId: row.id })),
  }
}

const CONTACT = 'Je bent op deze dag ingepland. Neem contact op met Evolve Mobility als je toch niet kunt.'

export async function changeAvailability(db, contractor, input, now) {
  const today = todayInAmsterdam(now)
  const dates = expandAvailability(input)
  if (dates === null) throw new OverviewError(422, 'validation', 'Kies een einddatum die na de begindatum ligt, binnen ruim een jaar.')
  const lastDate = addDays(today, AVAILABILITY_MAX_DAYS)
  if (dates.some((date) => date < today)) throw new OverviewError(422, 'validation', 'Je kunt geen dagen in het verleden wijzigen.')
  if (dates.some((date) => date > lastDate)) throw new OverviewError(422, 'validation', 'Je kunt je beschikbaarheid tot ruim een jaar vooruit doorgeven.')
  if (dates.length === 0) return { changed: 0, blocked: [] }

  if (input.open) {
    const rows = await db
      .insert(contractorAvailability)
      .values(dates.map((date) => ({ contractorId: contractor.id, date })))
      .onConflictDoNothing()
      .returning({ date: contractorAvailability.date })
    return { changed: rows.length, blocked: [] }
  }

  return db.transaction(async (tx) => {
    const planned = await tx
      .select({ date: plannings.date })
      .from(plannings)
      .where(and(eq(plannings.contractorId, contractor.id), ne(plannings.status, 'geannuleerd'), inArray(plannings.date, dates)))
    const blocked = [...new Set(planned.map((row) => row.date))].sort()
    const free = dates.filter((date) => !blocked.includes(date))
    if (blocked.length > 0 && free.length === 0) throw new OverviewError(409, 'planned', CONTACT)
    const rows = free.length
      ? await tx
          .delete(contractorAvailability)
          .where(and(eq(contractorAvailability.contractorId, contractor.id), inArray(contractorAvailability.date, free)))
          .returning({ date: contractorAvailability.date })
      : []
    return { changed: rows.length, blocked, message: blocked.length ? 'Een of meer dagen zijn niet ingetrokken omdat je daar bent ingepland. Neem contact op met Evolve Mobility als je toch niet kunt.' : null }
  })
}
