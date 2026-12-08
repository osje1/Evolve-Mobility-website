// Dashboard: dealers, their brands and locations, and brands.
import { asc, eq, inArray, sql } from 'drizzle-orm'
import { brands, dealerBrands, dealers, locations } from '../../db/schema.js'
import { AdminError } from './bookings.js'
import { decryptAccessCode, newAccessCodeColumns } from '../../lib/accessCode.js'
import { appBaseUrl } from '../../lib/baseUrl.js'
import { pgErrorCode, UNIQUE_VIOLATION } from '../../db/errors.js'

function customerLink(encrypted) {
  const code = decryptAccessCode(encrypted)
  return code ? `${appBaseUrl()}/datuminplannen/${code}` : null
}

export async function listBrands(db) {
  return db.select({ id: brands.id, name: brands.name, active: brands.active }).from(brands).orderBy(asc(brands.name))
}

export async function listDealers(db) {
  const rows = await db.select().from(dealers).orderBy(asc(dealers.name))
  const links = await db
    .select({ dealerId: dealerBrands.dealerId, id: brands.id, name: brands.name, active: brands.active })
    .from(dealerBrands)
    .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
    .orderBy(asc(brands.name))
  const allLocations = await db.select().from(locations).orderBy(asc(locations.name))
  return rows.map((dealer) => ({
    id: dealer.id,
    name: dealer.name,
    active: dealer.active,
    contactPerson: dealer.contactPerson,
    contactEmail: dealer.contactEmail,
    notes: dealer.notes,
    link: customerLink(dealer.accessCodeEncrypted),
    codeRenewedAt: dealer.accessCodeRenewedAt,
    brands: links.filter((link) => link.dealerId === dealer.id).map(({ id, name, active }) => ({ id, name, active })),
    locations: allLocations
      .filter((location) => location.dealerId === dealer.id)
      .map((location) => ({
        id: location.id,
        name: location.name,
        street: location.street,
        postalCode: location.postalCode,
        city: location.city,
        directions: location.directions,
        active: location.active,
      })),
  }))
}

async function getDealer(db, id) {
  return (await listDealers(db)).find((dealer) => dealer.id === id) ?? null
}

async function assertBrands(db, brandIds) {
  if (brandIds.length === 0) return
  const found = await db.select({ id: brands.id }).from(brands).where(inArray(brands.id, brandIds))
  if (found.length !== new Set(brandIds).size) throw new AdminError(400, 'invalid_brand', 'Een gekozen merk bestaat niet.')
}

async function setDealerBrands(db, dealerId, brandIds) {
  await db.delete(dealerBrands).where(eq(dealerBrands.dealerId, dealerId))
  const unique = [...new Set(brandIds)]
  if (unique.length) await db.insert(dealerBrands).values(unique.map((brandId) => ({ dealerId, brandId })))
}

function locationValues(input) {
  return {
    name: input.naam,
    street: input.straat,
    postalCode: input.postcode,
    city: input.plaats,
    directions: input.aanwijzingen,
    ...(input.actief === undefined ? {} : { active: input.actief }),
  }
}

export async function createDealer(db, input) {
  await assertBrands(db, input.merkIds)
  const id = await db.transaction(async (tx) => {
    const { columns } = newAccessCodeColumns()
    const [dealer] = await tx
      .insert(dealers)
      .values({ name: input.naam, contactPerson: input.contactpersoon, contactEmail: input.contactEmail, notes: input.notities, active: input.actief ?? true, ...columns })
      .returning({ id: dealers.id })
    await setDealerBrands(tx, dealer.id, input.merkIds)
    const newLocations = [...(input.vestiging ? [input.vestiging] : []), ...(input.vestigingen ?? [])]
    if (newLocations.length > 0) {
      await tx.insert(locations).values(newLocations.map((location) => ({ dealerId: dealer.id, ...locationValues(location) })))
    }
    return dealer.id
  })
  return getDealer(db, id)
}

export async function updateDealer(db, id, input) {
  await assertBrands(db, input.merkIds)
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(dealers)
      .set({
        name: input.naam,
        contactPerson: input.contactpersoon,
        contactEmail: input.contactEmail,
        notes: input.notities,
        ...(input.actief === undefined ? {} : { active: input.actief }),
      })
      .where(eq(dealers.id, id))
      .returning({ id: dealers.id })
    if (!row) throw new AdminError(404, 'not_found', 'Dealer niet gevonden.')
    await setDealerBrands(tx, id, input.merkIds)
  })
  return getDealer(db, id)
}

// A new code invalidates the old customer link immediately.
export async function renewDealerCode(db, id) {
  const { columns } = newAccessCodeColumns()
  const [row] = await db
    .update(dealers)
    .set({ ...columns, accessCodeRenewedAt: sql`now()` })
    .where(eq(dealers.id, id))
    .returning({ id: dealers.id })
  if (!row) throw new AdminError(404, 'not_found', 'Dealer niet gevonden.')
  return getDealer(db, id)
}

export async function createLocation(db, dealerId, input) {
  const [dealer] = await db.select({ id: dealers.id }).from(dealers).where(eq(dealers.id, dealerId))
  if (!dealer) throw new AdminError(404, 'not_found', 'Dealer niet gevonden.')
  await db.insert(locations).values({ dealerId, ...locationValues(input) })
  return getDealer(db, dealerId)
}

export async function updateLocation(db, id, input) {
  const [row] = await db.update(locations).set(locationValues(input)).where(eq(locations.id, id)).returning({ dealerId: locations.dealerId })
  if (!row) throw new AdminError(404, 'not_found', 'Vestiging niet gevonden.')
  return getDealer(db, row.dealerId)
}

async function brandWrite(operation) {
  try {
    return await operation()
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) throw new AdminError(409, 'duplicate', 'Er bestaat al een merk met deze naam.')
    throw error
  }
}

export async function createBrand(db, input) {
  return brandWrite(async () => {
    const [brand] = await db.insert(brands).values({ name: input.naam, active: input.actief ?? true }).returning()
    return { id: brand.id, name: brand.name, active: brand.active }
  })
}

export async function updateBrand(db, id, input) {
  return brandWrite(async () => {
    const [brand] = await db
      .update(brands)
      .set({ name: input.naam, ...(input.actief === undefined ? {} : { active: input.actief }) })
      .where(eq(brands.id, id))
      .returning()
    if (!brand) throw new AdminError(404, 'not_found', 'Merk niet gevonden.')
    return { id: brand.id, name: brand.name, active: brand.active }
  })
}
