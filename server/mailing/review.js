// For "Te controleren": does a booking match a customer on the dealer's mailing list? Display only; the
// system never approves or rejects a booking by itself.
import { sql } from 'drizzle-orm'
import { normalizeSearch } from '../../shared/search.js'

const sameName = (a, b) => normalizeSearch(a).replace(/\s+/g, ' ') === normalizeSearch(b).replace(/\s+/g, ' ')

// bookings: [{ id, dealerId, licensePlate, email, firstName, lastName }]. Returns Map(bookingId => match).
export async function mailingMatches(db, bookings) {
  const result = new Map()
  if (bookings.length === 0) return result
  const dealerIds = [...new Set(bookings.map((booking) => booking.dealerId))]
  const { rows } = await db.execute(sql`select id, dealer_id, voornaam, achternaam, email, kenteken, lijst
    from mailing_klanten where dealer_id = any(${sql.param(dealerIds)}::int[])`)
  for (const booking of bookings) {
    const candidates = rows.filter((row) => row.dealer_id === booking.dealerId)
    // A dealer without a mailing list: nothing to show.
    if (candidates.length === 0) continue
    const byPlate = candidates.find((row) => row.kenteken === booking.licensePlate)
    const byEmail = byPlate ? null : candidates.find((row) => booking.email && row.email === String(booking.email).toLowerCase())
    const row = byPlate ?? byEmail
    if (!row) {
      result.set(booking.id, { found: false })
      continue
    }
    const listName = [row.voornaam, row.achternaam].filter(Boolean).join(' ')
    const bookedName = [booking.firstName, booking.lastName].filter(Boolean).join(' ')
    // Without a first name on the list only the last name can be compared.
    const nameMatches = row.voornaam ? sameName(listName, bookedName) : sameName(row.achternaam ?? '', booking.lastName ?? '')
    result.set(booking.id, { found: true, by: byPlate ? 'kenteken' : 'email', customerId: row.id, name: listName, list: row.lijst, nameMatches })
  }
  return result
}
