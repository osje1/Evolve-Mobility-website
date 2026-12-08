import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, createDay, insertBooking, bookingBody } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox } from '../../server/mail/mailer.js'

const { bookings } = schema
const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close, dealer, ford
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  process.env.ADDRESS_LOOKUP = 'fake'
  delete process.env.VEHICLE_LOOKUP_DOWN
  ford = await createBrand(db, 'Ford')
  dealer = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id] })
  await createDay(db, { date: '2027-02-10', locationId: dealer.location.id })
})
afterEach(() => {
  delete process.env.ADDRESS_LOOKUP
  delete process.env.VEHICLE_LOOKUP_DOWN
})

describe('license plate lookup in the booking form', () => {
  it('shows brand, model and colour, and never the fuel type', async () => {
    const response = await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=ab-123-c`)
    expect(response.status).toBe(200)
    expect(response.data).toEqual({ status: 'gevonden', brand: 'Ford', model: 'Mustang Mach-E', brandId: ford.id, color: 'WIT' })
    expect(JSON.stringify(response.data)).not.toMatch(/elektri|brandstof|fuel/i)
  })

  it('uses readable names and leaves the brand empty when the dealer does not carry it', async () => {
    const response = await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=XX99XX`)
    expect(response.data).toMatchObject({ brand: 'Mitsubishi', model: 'Outlander', brandId: null })
  })

  it('reports unknown plates, unreachable RDW and invalid input calmly', async () => {
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=ZZ999Z`)).data).toEqual({ status: 'niet_gevonden' })
    process.env.VEHICLE_LOOKUP_DOWN = '1'
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=AB123C`)).data).toEqual({ status: 'niet_bereikbaar' })
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=ABC`)).status).toBe(422)
  })

  it('works only with a valid dealer link', async () => {
    expect((await call(app, 'GET', `/api/boeken/${'x'.repeat(24)}/voertuig?kenteken=AB123C`)).status).toBe(404)
    expect((await call(app, 'GET', `/api/boeken/${'x'.repeat(24)}/adres?postcode=1071XX&huisnummer=1`)).status).toBe(404)
  })
})

describe('address lookup in the booking form', () => {
  it('fills in street and city', async () => {
    const response = await call(app, 'GET', `/api/boeken/${dealer.code}/adres?postcode=1071xx&huisnummer=1`)
    expect(response.data).toEqual({ status: 'gevonden', street: 'Museumstraat', city: 'Amsterdam', postalCode: '1071 XX', number: '1' })
  })

  it('lets the customer continue when the address is unknown or the service is down', async () => {
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/adres?postcode=1234AB&huisnummer=1`)).data).toEqual({ status: 'niet_gevonden' })
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/adres?postcode=12&huisnummer=1`)).status).toBe(422)
    delete process.env.ADDRESS_LOOKUP
    const realFetch = globalThis.fetch
    globalThis.fetch = async (url, options) => (String(url).startsWith('https://api.pdok.nl/') ? Promise.reject(new TypeError('down')) : realFetch(url, options))
    try {
      expect((await call(app, 'GET', `/api/boeken/${dealer.code}/adres?postcode=1071XX&huisnummer=1`)).data).toEqual({ status: 'niet_bereikbaar' })
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('limits lookups to 60 per hour per IP address', async () => {
    const ip = '203.0.113.50'
    for (let i = 0; i < 60; i++) {
      const route = i % 2 ? `voertuig?kenteken=AB123C` : `adres?postcode=1071XX&huisnummer=1`
      expect((await call(app, 'GET', `/api/boeken/${dealer.code}/${route}`, { ip })).data.status).toBe('gevonden')
    }
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=AB123C`, { ip })).data).toEqual({ status: 'niet_bereikbaar' })
    expect((await call(app, 'GET', `/api/boeken/${dealer.code}/voertuig?kenteken=AB123C`, { ip: '203.0.113.51' })).data.status).toBe('gevonden')
  }, 120000)
})

describe('vehicle data stored with a booking', () => {
  async function book(plate) {
    const response = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ licensePlate: plate }) })
    expect(response.status).toBe(201)
    const [row] = await db.select().from(bookings)
    return row
  }

  it('looks up the car after booking and shows it in the dashboard and the notification mail', async () => {
    const row = await book('ab-123-c')
    expect(row).toMatchObject({ rdwStatus: 'gevonden', rdwBrand: 'FORD', rdwModel: 'MUSTANG MACH-E', rdwColor: 'WIT', rdwFuel: 'elektrisch' })
    expect(row.rdwCheckedAt).not.toBeNull()
    const cookie = await login(app)
    const review = await call(app, 'GET', '/api/beheer/te-controleren', { cookie })
    expect(review.data.groups[0].bookings[0].vehicle).toEqual({
      status: 'gevonden',
      brand: 'Ford',
      model: 'Mustang Mach-E',
      color: 'Wit',
      fuel: 'elektrisch',
      fuelLabel: 'Elektrisch',
    })
    const notification = memoryOutbox.find((mail) => mail.to === 'info@evolvemobility.nl' && mail.subject.startsWith('Nieuwe reservering'))
    expect(notification.text).toContain('Auto (RDW): Ford Mustang Mach-E (elektrisch)')
  })

  it('distinguishes plug-in hybrids and normal hybrids', async () => {
    await book('XX99XX')
    expect((await db.select().from(bookings))[0].rdwFuel).toBe('plugin_hybride')
    await truncateAll(db)
    const brand = await createBrand(db, 'Ford')
    dealer = await createDealer(db, { name: 'Broekhuis', brandIds: [brand.id] })
    await createDay(db, { date: '2027-02-10', locationId: dealer.location.id })
    await book('1abc23')
    expect((await db.select().from(bookings))[0]).toMatchObject({ rdwFuel: 'hybride', rdwModel: 'TOYOTA AURIS' })
  })

  it('records an unknown plate, keeps the booking when the RDW is down, and can look it up again later', async () => {
    process.env.VEHICLE_LOOKUP_DOWN = '1'
    const row = await book('ab-123-c')
    expect(row.status).toBe('te_controleren')
    expect(row.rdwStatus).toBe('niet_bereikbaar')
    const notification = memoryOutbox.find((mail) => mail.to === 'info@evolvemobility.nl')
    expect(notification.text).toContain('Auto (RDW): Niet opgehaald (RDW niet bereikbaar)')

    delete process.env.VEHICLE_LOOKUP_DOWN
    const cookie = await login(app)
    const refreshed = await call(app, 'POST', `/api/beheer/boekingen/${row.id}/rdw`, { cookie, body: {} })
    expect(refreshed.status).toBe(200)
    expect(refreshed.data.vehicle).toMatchObject({ status: 'gevonden', brand: 'Ford', fuel: 'elektrisch' })
    expect((await call(app, 'POST', '/api/beheer/boekingen/99999/rdw', { cookie, body: {} })).status).toBe(404)

    const unknown = await insertBooking(db, { date: '2027-02-10', startTime: '10:15', locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate: 'ZZ999Z' })
    const checked = await call(app, 'POST', `/api/beheer/boekingen/${unknown.id}/rdw`, { cookie, body: {} })
    expect(checked.data.vehicle).toEqual({ status: 'niet_gevonden' })
  })

  it('clears the vehicle data when personal data is cleaned up', async () => {
    const old = await insertBooking(db, {
      date: '2026-01-10', startTime: '09:00', locationId: dealer.location.id, dealerId: dealer.dealer.id,
      rdwStatus: 'gevonden', rdwBrand: 'FORD', rdwModel: 'KUGA', rdwColor: 'ROOD', rdwFuel: 'plugin_hybride',
    })
    const cookie = await login(app)
    await call(app, 'POST', '/api/beheer/opruimen', { cookie, body: { maanden: 6 } })
    const [row] = await db.select().from(bookings).where(eq(bookings.id, old.id))
    expect(row).toMatchObject({ rdwBrand: null, rdwModel: null, rdwColor: null, rdwFuel: null })
  })
})
