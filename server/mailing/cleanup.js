// Cleanup of mailing data: customers (and their log) whose last activity lies more than N months back.
// Last activity is the latest of: added to the list, the last mail, the last matching booking.
// The hashes of unsubscribed addresses are kept, so an unsubscribe stays respected after cleanup.
import { sql } from 'drizzle-orm'
import { amsterdamToInstant } from '../../shared/time.js'
import { cleanupCutoff } from '../services/admin/cleanup.js'

function eligibleSql(cutoffInstant) {
  return sql`greatest(k.aangemaakt_op, coalesce(k.laatste_verzending_op, k.aangemaakt_op),
    coalesce((select max(bo.aangemaakt_op) from boekingen bo where bo.dealer_id = k.dealer_id
      and (bo.kenteken = k.kenteken or lower(bo.email) = k.email)), k.aangemaakt_op)) < ${cutoffInstant}`
}

export async function previewMailingCleanup(db, months, now) {
  const cutoff = cleanupCutoff(months, now)
  const instant = amsterdamToInstant(cutoff, '00:00')
  const { rows } = await db.execute(sql`select count(*)::int as aantal from mailing_klanten k where ${eligibleSql(instant)}`)
  const logs = await db.execute(sql`select count(*)::int as aantal from mailing_verzendingen where geclaimd_op < ${instant}`)
  return { months, cutoff, customers: rows[0].aantal, logRows: logs.rows[0].aantal }
}

export async function runMailingCleanup(db, months, now) {
  const cutoff = cleanupCutoff(months, now)
  const instant = amsterdamToInstant(cutoff, '00:00')
  return db.transaction(async (tx) => {
    const customers = await tx.execute(sql`delete from mailing_klanten k where ${eligibleSql(instant)}`)
    // Log rows older than the cutoff of customers that stay. A "bezig" row is never removed.
    const logs = await tx.execute(sql`delete from mailing_verzendingen where geclaimd_op < ${instant} and status <> 'bezig'`)
    return { months, cutoff, customers: customers.rowCount ?? 0, logRows: logs.rowCount ?? 0 }
  })
}
