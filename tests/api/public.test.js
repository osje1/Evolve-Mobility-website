import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call } from '../helpers/http.js'
import { createBrand, createDealer, createDay, createLocation, insertBooking, bookingBody } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { MESSAGES } from '../../shared/validation.js'

const { bookings, bookingEvents, dealers, availabilityDays } = schema

// Fixed "now": Monday 1 February 2027, 10:00 in Amsterdam.
const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close
let ford, mercedes, a, b
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  ford = await createBrand(db, 'Ford')
  mercedes = await createBrand(db, 'Mercedes')
  a = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id], city: 'Aalsmeer' })
  b = await createDealer(db, { name: 'Gomes', brandIds: [mercedes.id], city: 'Utrecht' })
})

const ALL_SLOTS = ['09:00', '10:15', '11:30', '13:15', '14:30', '15:45']

describe('calendar', () => {
  it('shows only active days of this dealer with a free slot, and full days as full', async () => {
    const inactiveLocation = await createLocation(db, a.dealer.id, { active: false })
    await createDay(db, { date: '2027-02-10', locationId: a.location.id })
    await createDay(db, { date: '2027-02-11', locationId: a.location.id })
    for (const [index, time] of ALL_SLOTS.entries()) {
      await insertBooking(db, { date: '2027-02-11', startTime: time, locationId: a.location.id, dealerId: a.dealer.id, status: index % 2 ? 'goedgekeurd' : 'te_controleren' })
    }
    await createDay(db, { date: '2027-02-12', locationId: a.location.id, active: false })
    await createDay(db, { date: '2027-02-13', locationId: inactiveLocation.id })
    await createDay(db, { date: '2027-02-14', locationId: b.location.id })
    await createDay(db, { date: '2027-02-15', locationId: a.location.id, disabledSlots: ALL_SLOTS })
    await createDay(db, { date: '2027-02-02', locationId: a.location.id }) // partly within 24 hours
    await createDay(db, { date: '2027-05-03', locationId: a.location.id }) // beyond 90 days
    await createDay(db, { date: '2027-01-31', locationId: a.location.id }) // in the past

    const { status, data } = await call(app, 'GET', `/api/boeken/${a.code}`)
    expect(status).toBe(200)
    expect(data.dealer).toEqual({ name: 'Broekhuis' })
    expect(data.brands).toEqual([{ id: ford.id, name: 'Ford' }])
    expect(data.window).toEqual({ firstDate: '2027-02-01', lastDate: '2027-05-02' })
    expect(data.days).toEqual([
      // Now is 10:00 on 1 February, so 09:00 on 2 February is within 24 hours; 10:15 and later are not.
      { date: '2027-02-02', city: 'Aalsmeer', locationName: 'Broekhuis Aalsmeer', freeSlots: 5, full: false },
      { date: '2027-02-10', city: 'Aalsmeer', locationName: 'Broekhuis Aalsmeer', freeSlots: 6, full: false },
      { date: '2027-02-11', city: 'Aalsmeer', locationName: 'Broekhuis Aalsmeer', freeSlots: 0, full: true },
    ])
  })

  it('returns a plain 404 for unknown, malformed and deactivated codes', async () => {
    await db.update(dealers).set({ active: false }).where(eq(dealers.id, b.dealer.id))
    const unknown = await call(app, 'GET', `/api/boeken/${'x'.repeat(24)}`)
    const malformed = await call(app, 'GET', '/api/boeken/kort')
    const inactive = await call(app, 'GET', `/api/boeken/${b.code}`)
    const almost = await call(app, 'GET', `/api/boeken/${a.code.slice(0, -1)}${a.code.endsWith('A') ? 'B' : 'A'}`)
    for (const response of [unknown, malformed, inactive, almost]) {
      expect(response.status).toBe(404)
      expect(response.data).toEqual(unknown.data)
    }
  })
})

describe('day and slots', () => {
  it('lists free slots with the full location, without disabled or occupied ones', async () => {
    await createDay(db, { date: '2027-02-10', locationId: a.location.id, disabledSlots: ['14:30'] })
    await insertBooking(db, { date: '2027-02-10', startTime: '09:00', locationId: a.location.id, dealerId: a.dealer.id })
    await insertBooking(db, { date: '2027-02-10', startTime: '10:15', locationId: a.location.id, dealerId: a.dealer.id, status: 'afgewezen' })
    const { status, data } = await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-10`)
    expect(status).toBe(200)
    expect(data).toEqual({
      date: '2027-02-10',
      location: { name: 'Broekhuis Aalsmeer', street: 'Stationsweg 10', postalCode: '1431 AA', city: 'Aalsmeer', directions: 'Meld u bij de receptie.' },
      slots: [
        { start: '10:15', end: '11:30' },
        { start: '11:30', end: '12:45' },
        { start: '13:15', end: '14:30' },
        { start: '15:45', end: '17:00' },
      ],
    })
  })

  it('follows the pause setting of the day', async () => {
    await createDay(db, { date: '2027-02-10', locationId: a.location.id, breakEnabled: false })
    const { data } = await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-10`)
    expect(data.slots.map((slot) => slot.start)).toEqual(['09:00', '10:15', '11:30', '12:45', '14:00', '15:15'])
  })

  it('never reveals another dealer’s day', async () => {
    await createDay(db, { date: '2027-02-14', locationId: b.location.id })
    expect((await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-14`)).status).toBe(404)
    expect((await call(app, 'GET', `/api/boeken/${b.code}/dagen/2027-02-14`)).status).toBe(200)
    expect((await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-99`)).status).toBe(404)
    expect((await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-20`)).status).toBe(404)
  })
})

describe('booking', () => {
  beforeEach(() => createDay(db, { date: '2027-02-10', locationId: a.location.id }))

  it('creates a pending booking with normalised data and occupies the slot', async () => {
    const { status, data } = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody() })
    expect(status).toBe(201)
    expect(data.booking).toEqual({
      date: '2027-02-10',
      startTime: '09:00',
      endTime: '10:15',
      location: { name: 'Broekhuis Aalsmeer', street: 'Stationsweg 10', postalCode: '1431 AA', city: 'Aalsmeer', directions: 'Meld u bij de receptie.' },
      licensePlate: 'AB123C',
      email: 'delivered@resend.dev',
      // Not on a mailing list, so the booking waits for a check.
      approved: false,
    })

    const [row] = await db.select().from(bookings)
    expect(row).toMatchObject({
      status: 'te_controleren',
      dealerId: a.dealer.id,
      locationId: a.location.id,
      brandId: ford.id,
      startTime: '09:00:00',
      endTime: '10:15:00',
      firstName: 'Jan',
      lastName: 'de Vries',
      postalCode: '1234 AB',
      mobile: '0612345678',
      licensePlate: 'AB123C',
      model: 'Explorer',
      customerNote: null,
    })
    const events = await db.select().from(bookingEvents).orderBy(bookingEvents.id)
    expect(events[0]).toMatchObject({ bookingId: row.id, actor: 'klant', type: 'aangemaakt' })
    // Followed by the two mails (customer confirmation and admin notification), see mail.test.js.
    expect(events.slice(1).map((event) => [event.actor, event.type])).toEqual([
      ['systeem', 'mail_verzonden'],
      ['systeem', 'mail_verzonden'],
    ])

    const day = await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-10`)
    expect(day.data.slots.map((slot) => slot.start)).not.toContain('09:00')
    const again = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ licensePlate: 'XX99XX' }) })
    expect(again.status).toBe(409)
    expect(again.data.error).toBe('slot_taken')
  })

  it('allows exactly one of ten simultaneous bookings for the same slot', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ firstName: `Klant${index}` }) }),
      ),
    )
    const statuses = results.map((result) => result.status).sort()
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409, 409, 409, 409, 409])
    for (const result of results.filter((r) => r.status === 409)) expect(result.data.error).toBe('slot_taken')
    expect(await db.select().from(bookings)).toHaveLength(1)
  })

  it('frees the slot again after a rejection or cancellation', async () => {
    await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody() })
    await db.update(bookings).set({ status: 'afgewezen' })
    const second = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody() })
    expect(second.status).toBe(201)
    await db.update(bookings).set({ status: 'geannuleerd' }).where(eq(bookings.status, 'te_controleren'))
    expect((await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody() })).status).toBe(201)
  })

  it('refuses disabled slots, non existing times, slots within 24 hours and days outside the window', async () => {
    await db.update(availabilityDays).set({ disabledSlots: ['10:15'] })
    await createDay(db, { date: '2027-02-02', locationId: a.location.id })
    const tries = [
      bookingBody({ startTime: '10:15' }),
      bookingBody({ startTime: '12:00' }),
      bookingBody({ date: '2027-02-02', startTime: '09:00' }),
      bookingBody({ date: '2027-02-02', startTime: '09:45' }),
    ]
    for (const body of tries) {
      const result = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body })
      expect(result.status, JSON.stringify(body)).toBe(409)
      expect(result.data.error).toBe('slot_taken')
    }
    await createDay(db, { date: '2027-05-10', locationId: a.location.id })
    const far = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ date: '2027-05-10' }) })
    expect(far.status).toBe(409)
    expect(far.data.error).toBe('day_unavailable')
    // 10:15 on 2 February is more than 24 hours after now (10:00 on 1 February), so it can be booked.
    expect((await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ date: '2027-02-02', startTime: '10:15' }) })).status).toBe(201)
    expect(await db.select().from(bookings)).toHaveLength(1)
  })

  it('cannot book another dealer’s day, not even by changing the request', async () => {
    await createDay(db, { date: '2027-02-14', locationId: b.location.id })
    const result = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ date: '2027-02-14' }) })
    expect(result.status).toBe(409)
    expect(result.data.error).toBe('day_unavailable')
    expect(JSON.stringify(result.data)).not.toContain('Gomes')
    const wrongCode = await call(app, 'POST', `/api/boeken/${'y'.repeat(24)}/boekingen`, { body: bookingBody({ date: '2027-02-14' }) })
    expect(wrongCode.status).toBe(404)
    expect(await db.select().from(bookings)).toHaveLength(0)
  })

  it('validates on the server and reports per field', async () => {
    const result = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, {
      body: bookingBody({ mobile: '020 1234567', licensePlate: 'AB12', postalCode: '1234', email: 'x@', firstName: '', privacyAccepted: false }),
    })
    expect(result.status).toBe(422)
    expect(result.data.fields).toEqual({
      firstName: MESSAGES.firstName,
      postalCode: MESSAGES.postalCodeInvalid,
      email: MESSAGES.emailInvalid,
      mobile: 'Dit lijkt geen mobiel nummer. Vul een nummer in dat met 06 begint.',
      licensePlate: MESSAGES.plateInvalid,
      privacyAccepted: MESSAGES.privacy,
    })
    expect(await db.select().from(bookings)).toHaveLength(0)
  })

  it('requires a brand of this dealer when the dealer has more than one', async () => {
    const skoda = await createBrand(db, 'Skoda')
    const multi = await createDealer(db, { name: 'Multimerk', brandIds: [ford.id, skoda.id] })
    await createDay(db, { date: '2027-02-16', locationId: multi.location.id })
    const url = `/api/boeken/${multi.code}/boekingen`
    const calendar = await call(app, 'GET', `/api/boeken/${multi.code}`)
    expect(calendar.data.brands.map((brand) => brand.name)).toEqual(['Ford', 'Skoda'])

    const missing = await call(app, 'POST', url, { body: bookingBody({ date: '2027-02-16' }) })
    expect(missing.status).toBe(422)
    expect(missing.data.fields).toEqual({ brandId: MESSAGES.brandRequired })
    const foreign = await call(app, 'POST', url, { body: bookingBody({ date: '2027-02-16', brandId: mercedes.id }) })
    expect(foreign.status).toBe(422)
    const ok = await call(app, 'POST', url, { body: bookingBody({ date: '2027-02-16', brandId: skoda.id }) })
    expect(ok.status).toBe(201)
    const [row] = await db.select().from(bookings)
    expect(row.brandId).toBe(skoda.id)
  })

  it('ignores a brand sent for a single brand dealer and uses the dealer’s brand', async () => {
    await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ brandId: mercedes.id }) })
    const [row] = await db.select().from(bookings)
    expect(row.brandId).toBe(ford.id)
  })

  it('rejects the request when the honeypot field is filled', async () => {
    const result = await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body: bookingBody({ website: 'http://spam.example' }) })
    expect(result.status).toBe(400)
    expect(await db.select().from(bookings)).toHaveLength(0)
  })

  it('limits booking attempts to 10 per hour per IP address', async () => {
    const ip = '203.0.113.7'
    const statuses = []
    for (let index = 0; index < 11; index++) {
      const body = bookingBody({ startTime: index < 6 ? ['09:00', '10:15', '11:30', '13:15', '14:30', '15:45'][index] : '09:00' })
      statuses.push((await call(app, 'POST', `/api/boeken/${a.code}/boekingen`, { body, ip })).status)
    }
    expect(statuses.slice(0, 6)).toEqual([201, 201, 201, 201, 201, 201])
    expect(statuses.slice(6, 10)).toEqual([409, 409, 409, 409])
    expect(statuses[10]).toBe(429)
    // Wrong codes count too, and another address is not affected.
    expect((await call(app, 'POST', `/api/boeken/${'z'.repeat(24)}/boekingen`, { body: bookingBody(), ip })).status).toBe(429)
    expect((await call(app, 'POST', `/api/boeken/${'z'.repeat(24)}/boekingen`, { body: bookingBody(), ip: '203.0.113.8' })).status).toBe(404)
  })

  it('rejects malformed requests cleanly', async () => {
    const url = `/api/boeken/${a.code}/boekingen`
    expect((await call(app, 'POST', url, { rawBody: '{nope', headers: { 'content-type': 'application/json' } })).status).toBe(400)
    expect((await call(app, 'POST', url, { rawBody: '[]', headers: { 'content-type': 'application/json' } })).status).toBe(400)
    expect((await call(app, 'POST', url, { rawBody: 'a=b', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status).toBe(415)
    expect((await call(app, 'POST', url, { rawBody: JSON.stringify({ x: 'y'.repeat(30000) }), headers: { 'content-type': 'application/json' } })).status).toBe(413)
  })
})

describe('routing', () => {
  it('handles unknown routes, wrong methods and the Vercel rewrite form', async () => {
    expect((await call(app, 'GET', '/api/bestaat-niet')).status).toBe(404)
    expect((await call(app, 'DELETE', `/api/boeken/${a.code}`)).status).toBe(405)
    const rewritten = await call(app, 'GET', `/api/router?__route=boeken/${a.code}`)
    expect(rewritten.status).toBe(200)
    expect(rewritten.data.dealer.name).toBe('Broekhuis')
  })

  it('sends safe headers on API responses', async () => {
    const { headers } = await call(app, 'GET', `/api/boeken/${a.code}`)
    expect(headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('cache-control')).toBe('no-store')
  })
})
