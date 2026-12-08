import { sql } from 'drizzle-orm'
import { createDb } from '../../server/db/client.js'
import { assertTestDatabase } from '../../scripts/env.mjs'

export function testDb() {
  assertTestDatabase(process.env.DATABASE_URL)
  return createDb(process.env.DATABASE_URL)
}

export async function truncateAll(db) {
  assertTestDatabase(process.env.DATABASE_URL)
  await db.execute(sql`truncate table boeking_gebeurtenissen, boeking_mails, boekingen, beschikbaarheidsdagen,
    vestigingen, dealer_merken, dealers, merken, inloglinks, sessies, ratelimits, beheer_authenticator restart identity cascade`)
}
