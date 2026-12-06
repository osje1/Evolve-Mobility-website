import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { schema } from '../../server/db/client.js'
import { seed } from '../../server/seed.js'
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
  it('creates Ford/Broekhuis and Mercedes/Gomes with a location each, and is idempotent', async () => {
    const first = await seed(db)
    expect(first).toHaveLength(4)
    const second = await seed(db)
    expect(second).toEqual([])

    const allDealers = await db.select().from(dealers).orderBy(dealers.id)
    expect(allDealers.map((d) => d.name)).toEqual(['Broekhuis', 'Gomes'])
    const links = await db
      .select({ dealer: dealers.name, brand: brands.name })
      .from(dealerBrands)
      .innerJoin(dealers, eq(dealers.id, dealerBrands.dealerId))
      .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
      .orderBy(dealers.id)
    expect(links).toEqual([
      { dealer: 'Broekhuis', brand: 'Ford' },
      { dealer: 'Gomes', brand: 'Mercedes' },
    ])
    expect(await db.select().from(locations)).toHaveLength(2)
    expect(await db.select().from(bookings)).toHaveLength(0)

    for (const dealer of allDealers) {
      const code = decryptAccessCode(dealer.accessCodeEncrypted)
      expect(isWellFormedAccessCode(code)).toBe(true)
      expect(code.length).toBeGreaterThanOrEqual(20)
      expect(hashAccessCode(code)).toBe(dealer.accessCodeHash)
    }
    expect(allDealers[0].accessCodeHash).not.toBe(allDealers[1].accessCodeHash)
  })
})

describe('constraints', () => {
  beforeEach(() => seed(db))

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

  it('allows only one availability day per date', async () => {
    await db.insert(availabilityDays).values({ date: '2027-01-15', locationId: 1 })
    await expectPgError(db.insert(availabilityDays).values({ date: '2027-01-15', locationId: 2 }), UNIQUE_VIOLATION)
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
