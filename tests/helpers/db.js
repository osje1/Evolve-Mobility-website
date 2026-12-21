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
    vestigingen, dealer_merken, dealers, merken, inloglinks, sessies, ratelimits, beheer_authenticator,
    mailing_verzendingen, mailing_klanten, mailing_templates, mailing_instellingen, mailing_afmeldingen,
    planning_meldingen, presentie_sleutels, presentie, presentie_dagen, projectnummer_tellers, planningen,
    opdrachtnemer_beschikbaarheid, opdrachtnemer_tokens, opdrachtnemer_sessies, opdrachtnemer_uitnodigingen,
    push_abonnementen, opdrachtnemers, verzonden_mails restart identity cascade`)
  // The letter sequence is not part of a table; start it again so every test sees A, B, C.
  await db.execute(sql`alter sequence opdrachtnemer_volgnummer_seq restart with 1`)
}
