// Arranging portal data straight in the test database, for the end to end tests.
import { sql } from 'drizzle-orm'
import { expect } from './fixtures.js'
import { schema } from '../../server/db/client.js'
import { hashPassword } from '../../server/portal/password.js'
import { letterForNumber } from '../../shared/portal.js'

const { contractors, plannings } = schema
export const TRAINER_PASSWORD = 'eenGoedWachtwoord1'

let passwordHash = null

export async function createTrainer(db, { firstName = 'Sanne', lastName = 'de Boer', email = 'sanne@voorbeeld.nl', kind = 'zzp', defaultFeeCents = 0 } = {}) {
  passwordHash ??= await hashPassword(TRAINER_PASSWORD)
  const [{ number }] = (await db.execute(sql`select nextval('opdrachtnemer_volgnummer_seq')::int as number`)).rows
  const [row] = await db
    .insert(contractors)
    .values({ firstName, lastName, email, phone: '0612345678', passwordHash, number, letter: letterForNumber(number), kind, defaultFeeCents })
    .returning()
  return row
}

let counter = 0
export async function confirmedPlanning(db, { contractorId, date, locationId, feeCents = 32000 }) {
  counter += 1
  const [row] = await db
    .insert(plannings)
    .values({ contractorId, date, locationId, feeCents, status: 'bevestigd', projectNumber: `A${String(counter).padStart(2, '0')}01${date.slice(0, 4)}`, confirmedAt: new Date(), version: 1 })
    .returning()
  return row
}

export async function loginAsTrainer(page, email = 'sanne@voorbeeld.nl') {
  await page.goto('/portal/inloggen')
  await page.getByLabel('E-mailadres').fill(email)
  await page.getByLabel('Wachtwoord').fill(TRAINER_PASSWORD)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: /^Hoi / })).toBeVisible()
}
