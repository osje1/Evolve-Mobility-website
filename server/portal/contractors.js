// Contractors in the dashboard: overview, profile, standard fee, and the fees per month.
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { contractors, dealers, locations, planningNotices, plannings } from '../db/schema.js'
import { daysInMonth, formatDateParts } from '../../shared/time.js'
import { contractorName } from '../../shared/portal.js'
import { formatMobile } from '../../shared/validation.js'
import { failedMailCondition } from './notices.js'

export function formatPhone(phone) {
  if (!phone) return ''
  return phone.startsWith('06') ? formatMobile(phone) : `${phone.slice(0, 3)} ${phone.slice(3)}`
}

function toContractor(row) {
  return {
    id: row.id,
    name: contractorName(row),
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    phoneFormatted: formatPhone(row.phone),
    letter: row.letter,
    status: row.status,
    kind: row.kind,
    defaultFeeCents: row.defaultFeeCents,
    blockedAt: row.blockedAt,
    createdAt: row.createdAt,
    calendarConnected: Boolean(row.calendarFetchedAt),
    authenticator: Boolean(row.totpSecretEncrypted),
  }
}

export async function listContractors(db) {
  const rows = await db.select().from(contractors).orderBy(asc(contractors.number))
  return rows.map(toContractor)
}

export async function getContractor(db, id) {
  const [row] = await db.select().from(contractors).where(eq(contractors.id, id))
  return row ? toContractor(row) : null
}

// Changing the standard fee never touches existing plannings: they keep the amount they were given.
export async function updateContractor(db, id, input, now) {
  const values = { updatedAt: now }
  if (input.standaardVergoedingCenten !== undefined) values.defaultFeeCents = input.standaardVergoedingCenten
  if (input.soort !== undefined) values.kind = input.soort
  const [row] = await db.update(contractors).set(values).where(eq(contractors.id, id)).returning()
  return row ? toContractor(row) : null
}

export function monthRange(month) {
  const [year, number] = month.split('-').map(Number)
  return { first: formatDateParts(year, number, 1), last: formatDateParts(year, number, daysInMonth(year, number)) }
}

// Confirmed days per contractor in a month: project number, location, fee and the total in cents.
export async function feeOverview(db, { month, contractorId = null }) {
  const { first, last } = monthRange(month)
  const conditions = [eq(plannings.status, 'bevestigd'), eq(plannings.owner, false), gte(plannings.date, first), lte(plannings.date, last)]
  if (contractorId) conditions.push(eq(plannings.contractorId, contractorId))
  const rows = await db
    .select({ planning: plannings, contractor: contractors, locationName: locations.name, city: locations.city, dealerName: dealers.name })
    .from(plannings)
    .innerJoin(contractors, eq(contractors.id, plannings.contractorId))
    .innerJoin(locations, eq(locations.id, plannings.locationId))
    .innerJoin(dealers, eq(dealers.id, locations.dealerId))
    .where(and(...conditions))
    .orderBy(asc(contractors.number), asc(plannings.date))
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row.contractor.id)) {
      groups.set(row.contractor.id, { contractor: toContractor(row.contractor), days: [], totalCents: 0 })
    }
    const group = groups.get(row.contractor.id)
    group.days.push({
      planningId: row.planning.id,
      date: row.planning.date,
      projectNumber: row.planning.projectNumber,
      location: { name: row.locationName, city: row.city },
      dealerName: row.dealerName,
      feeCents: row.planning.feeCents,
    })
    group.totalCents += row.planning.feeCents
  }
  return { month, groups: [...groups.values()], totalCents: [...groups.values()].reduce((sum, group) => sum + group.totalCents, 0) }
}

// Mails and pushes to contractors that did not go out, for the warning in the dashboard.
export async function failedNotices(db, now, limit = 50) {
  const rows = await db
    .select({ notice: planningNotices, firstName: contractors.firstName, lastName: contractors.lastName, date: plannings.date })
    .from(planningNotices)
    .innerJoin(contractors, eq(contractors.id, planningNotices.contractorId))
    .innerJoin(plannings, eq(plannings.id, planningNotices.planningId))
    .where(failedMailCondition(now))
    .orderBy(desc(planningNotices.createdAt))
    .limit(limit)
  const [count] = await db
    .select({ count: sql`count(*)::int` })
    .from(planningNotices)
    .innerJoin(plannings, eq(plannings.id, planningNotices.planningId))
    .where(failedMailCondition(now))
  return {
    count: count.count,
    items: rows.map((row) => ({
      id: row.notice.id,
      type: row.notice.type,
      contractorName: [row.firstName, row.lastName].join(' '),
      date: row.date,
      error: row.notice.error,
      limitReached: /quota|rate_limit|429/.test(row.notice.error ?? ''),
      attempts: row.notice.attempts,
      createdAt: row.notice.createdAt,
    })),
  }
}
