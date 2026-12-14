// Plannings with their location, dealer and fixed day hours, as used by mails, the calendar feed and the portal.
import { and, asc, eq } from 'drizzle-orm'
import { availabilityDays, contractors, dealers, locations, plannings } from '../db/schema.js'
import { dayHours } from '../../shared/slots.js'

export function planningQuery(db) {
  return db
    .select({
      planning: plannings,
      contractor: contractors,
      location: locations,
      dealerName: dealers.name,
      dealerId: dealers.id,
      breakEnabled: availabilityDays.breakEnabled,
      disabledSlots: availabilityDays.disabledSlots,
      bookingOpen: availabilityDays.active,
    })
    .from(plannings)
    .innerJoin(locations, eq(locations.id, plannings.locationId))
    .innerJoin(dealers, eq(dealers.id, locations.dealerId))
    .leftJoin(contractors, eq(contractors.id, plannings.contractorId))
    .leftJoin(availabilityDays, and(eq(availabilityDays.date, plannings.date), eq(availabilityDays.locationId, plannings.locationId)))
}

export function toPlanningView(row) {
  const hours = dayHours({ breakEnabled: row.breakEnabled ?? true, disabledSlots: row.disabledSlots ?? [] })
  return {
    id: row.planning.id,
    date: row.planning.date,
    status: row.planning.status,
    startTime: hours.start,
    endTime: hours.end,
    dealerId: row.dealerId,
    dealerName: row.dealerName,
    location: {
      id: row.location.id,
      name: row.location.name,
      street: row.location.street,
      postalCode: row.location.postalCode,
      city: row.location.city,
      directions: row.location.directions,
    },
    projectNumber: row.planning.projectNumber,
    feeCents: row.planning.feeCents,
    owner: row.planning.owner,
    contractorId: row.planning.contractorId,
    kind: row.contractor?.kind ?? null,
    firstName: row.contractor?.firstName ?? null,
    email: row.contractor?.email ?? null,
    version: row.planning.version,
    updatedAt: row.planning.updatedAt,
    confirmedAt: row.planning.confirmedAt,
  }
}

export async function getPlanningView(db, id) {
  const [row] = await planningQuery(db).where(eq(plannings.id, id))
  return row ? toPlanningView(row) : null
}

export async function confirmedPlanningsOf(db, contractorId) {
  const rows = await planningQuery(db)
    .where(and(eq(plannings.contractorId, contractorId), eq(plannings.status, 'bevestigd')))
    .orderBy(asc(plannings.date))
  return rows.map(toPlanningView)
}
