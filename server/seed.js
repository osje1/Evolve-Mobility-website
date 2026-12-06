// Initial data: brands Ford and Mercedes, dealers Broekhuis (Ford) and Gomes (Mercedes), each with one
// location with a placeholder address that Oscar replaces in the dashboard. Safe to run more than once:
// existing records (matched by name) are left alone. Never creates bookings.
import { eq, sql } from 'drizzle-orm'
import { brands, dealers, dealerBrands, locations } from './db/schema.js'
import { newAccessCodeColumns } from './lib/accessCode.js'

const SEED = [
  { dealer: 'Broekhuis', brand: 'Ford' },
  { dealer: 'Gomes', brand: 'Mercedes' },
]

export async function seed(db) {
  const created = []
  for (const { dealer: dealerName, brand: brandName } of SEED) {
    let [brand] = await db.select().from(brands).where(sql`lower(${brands.name}) = lower(${brandName})`)
    if (!brand) {
      ;[brand] = await db.insert(brands).values({ name: brandName }).returning()
      created.push(`merk ${brandName}`)
    }

    let [dealer] = await db.select().from(dealers).where(eq(dealers.name, dealerName))
    if (!dealer) {
      const { columns } = newAccessCodeColumns()
      ;[dealer] = await db.insert(dealers).values({ name: dealerName, ...columns }).returning()
      await db.insert(dealerBrands).values({ dealerId: dealer.id, brandId: brand.id })
      await db.insert(locations).values({
        dealerId: dealer.id,
        name: `${dealerName} (vestiging nog invullen)`,
        street: 'Adres nog invullen 1',
        postalCode: '1234 AB',
        city: 'Nog invullen',
      })
      created.push(`dealer ${dealerName} met vestiging`)
    }
  }
  return created
}
