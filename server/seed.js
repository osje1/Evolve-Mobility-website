// Initial data: the list of car brands (server/data/carBrands.js). Only brands that are missing are added
// (case insensitive), so this is safe to run more than once and never touches dealers, locations or bookings.
import { brands } from './db/schema.js'
import { CAR_BRANDS } from './data/carBrands.js'

export async function seed(db) {
  const existing = await db.select({ name: brands.name }).from(brands)
  const known = new Set(existing.map((row) => row.name.toLowerCase()))
  const missing = CAR_BRANDS.filter((name) => !known.has(name.toLowerCase()))
  if (missing.length > 0) {
    await db
      .insert(brands)
      .values(missing.map((name) => ({ name })))
      .onConflictDoNothing()
  }
  return missing.map((name) => `merk ${name}`)
}
