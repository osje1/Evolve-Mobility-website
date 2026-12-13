import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { schema } from '../../server/db/client.js'
import { seed } from '../../server/seed.js'
import { CAR_BRANDS } from '../../shared/carBrands.js'
import { createDealer } from '../helpers/fixtures.js'
import { decryptAccessCode, hashAccessCode, isWellFormedAccessCode } from '../../server/lib/accessCode.js'
import { pgErrorCode, UNIQUE_VIOLATION, CHECK_VIOLATION } from '../../server/db/errors.js'

const { brands, dealers, dealerBrands, locations, availabilityDays, bookings } = schema

let db, close
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(() => truncateAll(db))

function bookingRow(overrides = {}) {
  return {
    date: '2027-01-15',
    startTime: '09:00',
    endTime: '10:15',
    locationId: 1,
    dealerId: 1,
    status: 'te_controleren',
    firstName: 'Test',
    lastName: 'Klant',
    licensePlate: 'AB123C',
    ...overrides,
  }
}

async function expectPgError(promise, code) {
  let error
  try {
    await promise
  } catch (caught) {
    error = caught
  }
  expect(error, 'expected the database to reject this').toBeDefined()
  expect(pgErrorCode(error)).toBe(code)
}

describe('seed', () => {
  it('adds the full list of car brands, only once, and never dealers or bookings', async () => {
    const first = await seed(db)
    expect(first).toHaveLength(CAR_BRANDS.length)
    expect(await seed(db)).toEqual([])
    const names = (await db.select().from(brands)).map((brand) => brand.name)
    expect(names).toHaveLength(CAR_BRANDS.length)
    for (const name of ['Ford', 'Mercedes-Benz', 'Ferrari', 'Škoda', 'Lynk & Co']) expect(names).toContain(name)
    expect(await db.select().from(dealers)).toHaveLength(0)
    expect(await db.select().from(locations)).toHaveLength(0)
    expect(await db.select().from(bookings)).toHaveLength(0)
  })

  it('keeps existing and custom brands and only adds what is missing', async () => {
    await db.insert(brands).values([{ name: 'FORD', active: false }, { name: 'Eigen merk' }])
    const added = await seed(db)
    expect(added).toHaveLength(CAR_BRANDS.length - 1)
    const rows = await db.select().from(brands)
    expect(rows.filter((brand) => brand.name.toLowerCase() === 'ford')).toEqual([expect.objectContaining({ name: 'FORD', active: false })])
    expect(rows.map((brand) => brand.name)).toContain('Eigen merk')
  })
})

describe('access codes of dealers', () => {
  it('are stored as a hash for lookups and encrypted for the dashboard', async () => {
    const first = await createDealer(db, { name: 'Een' })
    const second = await createDealer(db, { name: 'Twee' })
    for (const { dealer, code } of [first, second]) {
      expect(isWellFormedAccessCode(code)).toBe(true)
      expect(decryptAccessCode(dealer.accessCodeEncrypted)).toBe(code)
      expect(hashAccessCode(code)).toBe(dealer.accessCodeHash)
      expect(dealer.accessCodeEncrypted).not.toContain(code)
    }
    expect(first.dealer.accessCodeHash).not.toBe(second.dealer.accessCodeHash)
  })
})

describe('constraints', () => {
  // Dealer 1 with location 1 and dealer 2 with location 2 (ids restart after every truncate).
  beforeEach(async () => {
    await seed(db)
    await createDealer(db, { name: 'Een' })
    await createDealer(db, { name: 'Twee' })
  })

  it('allows only one holding booking per date and start time', async () => {
    await db.insert(bookings).values(bookingRow())
    await expectPgError(db.insert(bookings).values(bookingRow({ status: 'goedgekeurd' })), UNIQUE_VIOLATION)
  })

  it('frees the slot when the booking is rejected or cancelled', async () => {
    const [first] = await db.insert(bookings).values(bookingRow()).returning()
    await db.update(bookings).set({ status: 'afgewezen' }).where(eq(bookings.id, first.id))
    const [second] = await db.insert(bookings).values(bookingRow()).returning()
    await db.update(bookings).set({ status: 'geannuleerd' }).where(eq(bookings.id, second.id))
    await db.insert(bookings).values(bookingRow())
    expect(await db.select().from(bookings)).toHaveLength(3)
  })

  it('rejects unknown statuses', async () => {
    await expectPgError(db.insert(bookings).values(bookingRow({ status: 'onbekend' })), CHECK_VIOLATION)
  })

  // Changed with the portal (Oscar, answer 1a): several locations per day, at most one per dealer.
  it('allows several dealers on one date, but only one location per dealer per date', async () => {
    await db.insert(availabilityDays).values({ date: '2027-01-15', locationId: 1 })
    await db.insert(availabilityDays).values({ date: '2027-01-15', locationId: 2 })
    const [second] = await db.insert(locations).values({ dealerId: 1, name: 'Een Tweede', street: 'Weg 1', postalCode: '1234 AB', city: 'Ergens' }).returning()
    await expectPgError(db.insert(availabilityDays).values({ date: '2027-01-15', locationId: second.id }), UNIQUE_VIOLATION)
    await expectPgError(db.insert(availabilityDays).values({ date: '2027-01-15', locationId: 1 }), UNIQUE_VIOLATION)
    const rows = await db.select().from(availabilityDays)
    expect(rows.map((row) => row.dealerId).sort()).toEqual([1, 2])
  })

  // Changed with the portal (Oscar, answer 2b): one holding booking per seat; another location is free.
  it('allows the same time at another location and a second seat, never the same seat twice', async () => {
    await db.insert(bookings).values(bookingRow())
    await db.insert(bookings).values(bookingRow({ locationId: 2, dealerId: 2 }))
    await db.insert(bookings).values(bookingRow({ seat: 2 }))
    await expectPgError(db.insert(bookings).values(bookingRow({ seat: 2, status: 'goedgekeurd' })), UNIQUE_VIOLATION)
    await expectPgError(db.insert(bookings).values(bookingRow({ seat: 0 })), CHECK_VIOLATION)
  })

  it('treats brand names case insensitively', async () => {
    await expectPgError(db.insert(brands).values({ name: 'FORD' }), UNIQUE_VIOLATION)
  })

  it('returns DATE and TIME as plain strings', async () => {
    const [row] = await db.insert(bookings).values(bookingRow({ date: '2027-03-28', startTime: '15:45' })).returning()
    expect(row.date).toBe('2027-03-28')
    expect(row.startTime).toBe('15:45:00')
  })
})
