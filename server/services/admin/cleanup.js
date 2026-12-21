// Personal data cleanup: anonymises bookings whose appointment date lies more than N months in the past.
// Date, time, location, dealer, brand and status are kept for the administration. Signatures of the presence
// registration are wiped as well.
import { and, count, inArray, isNull, lt } from 'drizzle-orm'
import { bookingEvents, bookings, presence, sentMails } from '../../db/schema.js'
import { addMonths, todayInAmsterdam } from '../../../shared/time.js'

export function cleanupCutoff(months, now) {
  return addMonths(todayInAmsterdam(now), -months)
}

function eligible(cutoff) {
  return and(lt(bookings.date, cutoff), isNull(bookings.anonymizedAt))
}

export async function previewCleanup(db, months, now) {
  const cutoff = cleanupCutoff(months, now)
  const [row] = await db.select({ value: count() }).from(bookings).where(eligible(cutoff))
  return { months, cutoff, count: Number(row.value) }
}

export async function runCleanup(db, months, now) {
  const cutoff = cleanupCutoff(months, now)
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(bookings)
      .set({
        firstName: null,
        lastName: null,
        street: null,
        postalCode: null,
        city: null,
        email: null,
        mobile: null,
        licensePlate: null,
        model: null,
        customerNote: null,
        internalNote: null,
        reason: null,
        rdwBrand: null,
        rdwModel: null,
        rdwColor: null,
        rdwFuel: null,
        anonymizedAt: now,
      })
      .where(eligible(cutoff))
      .returning({ id: bookings.id })
    if (rows.length) {
      // Signatures are personal data too; the presence status itself stays.
      await tx.update(presence).set({ signature: null }).where(inArray(presence.bookingId, rows.map((row) => row.id)))
      // Mails in Verzonden carry the same personal data.
      await tx.delete(sentMails).where(inArray(sentMails.bookingId, rows.map((row) => row.id)))
      await tx.insert(bookingEvents).values(rows.map((row) => ({ bookingId: row.id, actor: 'beheerder', type: 'geanonimiseerd' })))
    }
    return { months, cutoff, count: rows.length, ids: rows.map((row) => row.id) }
  })
}

