// Customers per time slot at a location on a day: one per confirmed trainer (contractors and Oscar),
// at least one. Without any planning this is 1, exactly as before the portal existed.
import { and, eq, inArray, sql } from 'drizzle-orm'
import { plannings } from '../db/schema.js'

export const dayKey = (date, locationId) => `${date}|${locationId}`

// Map of dayKey -> capacity for the given { date, locationId } pairs.
export async function capacities(db, days) {
  const result = new Map(days.map((day) => [dayKey(day.date, day.locationId), 1]))
  if (days.length === 0) return result
  const dates = [...new Set(days.map((day) => day.date))]
  const rows = await db
    .select({ date: plannings.date, locationId: plannings.locationId, count: sql`count(*)::int` })
    .from(plannings)
    .where(and(inArray(plannings.date, dates), eq(plannings.status, 'bevestigd')))
    .groupBy(plannings.date, plannings.locationId)
  for (const row of rows) {
    const key = dayKey(row.date, row.locationId)
    if (result.has(key)) result.set(key, Math.max(1, row.count))
  }
  return result
}

export async function capacityOf(db, date, locationId) {
  return (await capacities(db, [{ date, locationId }])).get(dayKey(date, locationId))
}
