// For "Te controleren": is the plate of a booking on the dealer's mailing list? A new booking with a plate
// from the list is approved at once (see createBooking), so here it mostly says that the plate is not on it.
import { sql } from 'drizzle-orm'

// bookings: [{ id, dealerId, licensePlate }]. Returns Map(bookingId => { found, list }); dealers without a
// mailing list are left out.
export async function mailingMatches(db, bookings) {
  const result = new Map()
  if (bookings.length === 0) return result
  const dealerIds = [...new Set(bookings.map((booking) => booking.dealerId))]
  const { rows } = await db.execute(sql`select dealer_id, kenteken, lijst
    from mailing_klanten where dealer_id = any(${sql.param(dealerIds)}::int[]) and verwijderd_op is null`)
  for (const booking of bookings) {
    const candidates = rows.filter((row) => row.dealer_id === booking.dealerId)
    if (candidates.length === 0) continue
    const row = candidates.find((candidate) => candidate.kenteken === booking.licensePlate)
    result.set(booking.id, row ? { found: true, list: row.lijst } : { found: false })
  }
  return result
}
