import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { bookingBody, createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { addDays, addMonths } from '../../shared/time.js'

const { plannings, presence } = schema
// 10:00 in Amsterdam on Wednesday 3 February 2027.
let now = new Date('2027-02-03T09:00:00Z')
const TODAY = '2027-02-03'
const app = createApp({ now: () => now })

let db, close, admin
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  now = new Date('2027-02-03T09:00:00Z')
  admin = await login(app)
})

let projectCounter = 0
async function plan(contractorId, date, locationId, { status = 'bevestigd', feeCents = 32000 } = {}) {
  projectCounter += 1
  const [row] = await db
    .insert(plannings)
    .values({ date, locationId, contractorId, feeCents, status, projectNumber: status === 'concept' ? null : `T${String(projectCounter).padStart(8, '0')}`, confirmedAt: now })
    .returning()
  return row
}

async function dayWithCustomers(date, dealer, customers) {
  await createDay(db, { date, locationId: dealer.location.id })
  const rows = []
  for (const [index, customer] of customers.entries()) {
    rows.push(
      await insertBooking(db, {
        date,
        startTime: ['09:00', '10:15', '11:30'][index],
        endTime: ['10:15', '11:30', '12:45'][index],
        locationId: dealer.location.id,
        dealerId: dealer.dealer.id,
        status: 'goedgekeurd',
        email: `${customer.toLowerCase()}@voorbeeld.nl`,
        mobile: '0612345678',
        licensePlate: 'AB123C',
        firstName: customer,
        lastName: 'Klant',
        street: 'Kerkstraat 1',
        postalCode: '1234 AB',
        city: 'Utrecht',
      }),
    )
  }
  return rows
}

describe('home screen', () => {
  it('shows today, the coming days and the past month of the own confirmed plannings only', async () => {
    const trainer = await newContractor(app, admin)
    const other = await newContractor(app, admin)
    const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
    const second = await createDealer(db, { name: 'Van Mossel', city: 'Breda' })
    const [first] = await dayWithCustomers(TODAY, dealer, ['Anna', 'Bram'])
    await dayWithCustomers(addDays(TODAY, 3), second, ['Cas'])
    const past = await dayWithCustomers(addDays(TODAY, -2), dealer, ['Dirk', 'Eva', 'Fien'])
    await db.insert(presence).values([
      { bookingId: past[0].id, status: 'aanwezig', registeredAt: now, contractorId: trainer.id, signature: 'data:image/png;base64,AAAA' },
      { bookingId: past[1].id, status: 'niet_aanwezig', registeredAt: now, contractorId: trainer.id },
    ])
    await db.insert(presence).values({ bookingId: first.id, status: 'aanwezig', registeredAt: now, contractorId: trainer.id, signature: 'data:image/png;base64,AAAA' })

    const today = await plan(trainer.id, TODAY, dealer.location.id)
    await plan(trainer.id, addDays(TODAY, 3), second.location.id)
    await plan(trainer.id, addDays(TODAY, -2), dealer.location.id)
    // Not shown: a concept, a cancelled day, a day more than a month ago and another trainer's day.
    await plan(trainer.id, addDays(TODAY, 5), dealer.location.id, { status: 'concept' })
    await plan(trainer.id, addDays(TODAY, 6), dealer.location.id, { status: 'geannuleerd' })
    await createDay(db, { date: addDays(addMonths(TODAY, -1), -1), locationId: dealer.location.id })
    await plan(trainer.id, addDays(addMonths(TODAY, -1), -1), dealer.location.id)
    await plan(other.id, addDays(TODAY, 3), dealer.location.id)

    const response = await call(app, 'GET', '/api/portal/overzicht', { cookie: trainer.cookie })
    expect(response.status).toBe(200)
    const data = response.data
    expect(data.todayPlanning).toMatchObject({
      id: today.id,
      date: TODAY,
      dealerName: 'Gomes',
      startTime: '09:00',
      endTime: '17:00',
      firstAppointment: '09:00',
      feeCents: 32000,
      customerCount: 2,
      present: 1,
    })
    expect(data.todayPlanning.customers).toEqual([
      { id: first.id, startTime: '09:00', endTime: '10:15', name: 'Anna Klant', presence: 'aanwezig' },
      expect.objectContaining({ name: 'Bram Klant', presence: 'open' }),
    ])
    // The home list has no contact details.
    expect(JSON.stringify(data.todayPlanning.customers)).not.toContain('voorbeeld.nl')
    expect(data.upcoming.map((day) => [day.date, day.dealerName, day.customerCount])).toEqual([[addDays(TODAY, 3), 'Van Mossel', 1]])
    expect(data.past.map((day) => [day.date, day.present, day.absent])).toEqual([[addDays(TODAY, -2), 1, 1]])
    expect(data.showCalendarNotice).toBe(true)
    expect(data.kind).toBe('zzp')
  })

  it('without plannings today the block is left out', async () => {
    const trainer = await newContractor(app, admin)
    const data = (await call(app, 'GET', '/api/portal/overzicht', { cookie: trainer.cookie })).data
    expect(data).toMatchObject({ todayPlanning: null, upcoming: [], past: [] })
  })

  it('the calendar notice can be closed', async () => {
    const trainer = await newContractor(app, admin)
    await call(app, 'POST', '/api/portal/agenda-melding/weg', { cookie: trainer.cookie, body: {} })
    expect((await call(app, 'GET', '/api/portal/overzicht', { cookie: trainer.cookie })).data.showCalendarNotice).toBe(false)
  })
})

describe('customer data of a day', () => {
  async function arrangeDay(date) {
    const trainer = await newContractor(app, admin)
    const dealer = await createDealer(db, { name: 'Gomes' })
    const bookings = await dayWithCustomers(date, dealer, ['Anna', 'Bram'])
    const planning = await plan(trainer.id, date, dealer.location.id)
    return { trainer, dealer, bookings, planning }
  }

  it('is complete from confirmation until 7 days after the day', async () => {
    const { trainer, planning } = await arrangeDay(addDays(TODAY, 10))
    const day = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    expect(day.visibility).toBe('volledig')
    expect(day.customers[0]).toMatchObject({ name: 'Anna Klant', licensePlate: 'AB-123-C', mobile: '0612345678', email: 'anna@voorbeeld.nl', street: 'Kerkstraat 1' })

    now = new Date(`${addDays(TODAY, 17)}T20:00:00Z`)
    const later = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    expect(later.visibility).toBe('volledig')
  })

  it('shows names and presence only from day 8 until one month after the day', async () => {
    const { trainer, planning } = await arrangeDay(addDays(TODAY, -8))
    const day = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    expect(day.visibility).toBe('namen')
    expect(day.customers[0]).toEqual({ id: expect.any(Number), startTime: '09:00', endTime: '10:15', name: 'Anna Klant', presence: 'open' })
    const text = JSON.stringify(day)
    for (const hidden of ['voorbeeld.nl', '0612345678', 'AB-123-C', 'Kerkstraat']) expect(text).not.toContain(hidden)
  })

  it('shows no customers after one month, but keeps project number and fee', async () => {
    const date = addDays(addMonths(TODAY, -1), -1)
    const { trainer, planning } = await arrangeDay(date)
    const day = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    expect(day.visibility).toBe('geen')
    expect(day.customers).toEqual([])
    expect(day.projectNumber).toBe(planning.projectNumber)
    expect(day.feeCents).toBe(32000)
    expect(JSON.stringify(day)).not.toContain('Anna')
  })

  it('is never shown for a day of someone else, a concept or a cancelled day', async () => {
    const { planning } = await arrangeDay(TODAY)
    const stranger = await newContractor(app, admin)
    expect((await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: stranger.cookie })).status).toBe(404)
    const concept = await plan(stranger.id, addDays(TODAY, 1), planning.locationId, { status: 'concept' })
    expect((await call(app, 'GET', `/api/portal/dagen/${concept.id}`, { cookie: stranger.cookie })).status).toBe(404)
    const cancelled = await plan(stranger.id, addDays(TODAY, 2), planning.locationId, { status: 'geannuleerd' })
    expect((await call(app, 'GET', `/api/portal/dagen/${cancelled.id}`, { cookie: stranger.cookie })).status).toBe(410)
    expect((await call(app, 'GET', `/api/portal/dagen/${planning.id}`)).status).toBe(401)
  })

  it('shows unchecked bookings with a label, and no cancelled or rejected ones', async () => {
    const { trainer, dealer, planning } = await arrangeDay(TODAY)
    await insertBooking(db, { date: TODAY, startTime: '13:30', endTime: '14:45', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'te_controleren', firstName: 'Nieuw' })
    await insertBooking(db, { date: TODAY, startTime: '15:00', endTime: '16:15', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'geannuleerd', firstName: 'Weg' })
    const day = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    expect(day.customers.map((customer) => [customer.name, customer.unchecked])).toEqual([
      ['Anna Klant', false],
      ['Bram Klant', false],
      ['Nieuw Klant', true],
    ])
    expect(day.canRegister).toBe(true)
  })

  it('everyone at the location sees the same list and the colleagues', async () => {
    const { trainer, dealer, planning } = await arrangeDay(TODAY)
    const colleague = await newContractor(app, admin)
    const second = await plan(colleague.id, TODAY, dealer.location.id)
    const mine = (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data
    const theirs = (await call(app, 'GET', `/api/portal/dagen/${second.id}`, { cookie: colleague.cookie })).data
    expect(mine.customers.map((customer) => customer.id)).toEqual(theirs.customers.map((customer) => customer.id))
    expect(mine.colleagues).toEqual([`${colleague.firstName} ${colleague.lastName}`])
  })
})

describe('time slots of a day', () => {
  const dayOf = async (trainer, planning) => (await call(app, 'GET', `/api/portal/dagen/${planning.id}`, { cookie: trainer.cookie })).data

  it('shows every slot of the day, also the ones nobody booked, and marks switched off slots as closed', async () => {
    const trainer = await newContractor(app, admin)
    const dealer = await createDealer(db, { name: 'Gomes' })
    const date = addDays(TODAY, 7)
    await createDay(db, { date, locationId: dealer.location.id, disabledSlots: ['14:30'] })
    await insertBooking(db, { date, startTime: '10:15', endTime: '11:30', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'goedgekeurd', firstName: 'Anna' })
    const planning = await plan(trainer.id, date, dealer.location.id)
    const day = await dayOf(trainer, planning)
    expect(day.slots).toEqual([
      { start: '09:00', end: '10:15', closed: false },
      { start: '10:15', end: '11:30', closed: false },
      { start: '11:30', end: '12:45', closed: false },
      { start: '13:15', end: '14:30', closed: false },
      { start: '14:30', end: '15:45', closed: true },
      { start: '15:45', end: '17:00', closed: false },
    ])
    expect(day.seatsPerSlot).toBe(1)
    expect(day.customers.map((customer) => customer.startTime)).toEqual(['10:15'])
  })

  it('without booking opened at the location every slot is closed; after a month no slots are shown', async () => {
    const trainer = await newContractor(app, admin)
    const dealer = await createDealer(db, { name: 'Gomes' })
    const unopened = await plan(trainer.id, addDays(TODAY, 4), dealer.location.id)
    expect((await dayOf(trainer, unopened)).slots.every((slot) => slot.closed)).toBe(true)
    const date = addDays(addMonths(TODAY, -1), -1)
    await createDay(db, { date, locationId: dealer.location.id })
    const old = await plan(trainer.id, date, dealer.location.id)
    expect((await dayOf(trainer, old)).slots).toEqual([])
  })

  it('a booking through the customer link shows up at once for the trainer and in the dashboard, with a place per trainer', async () => {
    const trainer = await newContractor(app, admin)
    const colleague = await newContractor(app, admin)
    const dealer = await createDealer(db, { name: 'Gomes' })
    const date = addDays(TODAY, 7)
    await createDay(db, { date, locationId: dealer.location.id })
    const mine = await plan(trainer.id, date, dealer.location.id)
    const slotsForCustomers = async () => (await call(app, 'GET', `/api/boeken/${dealer.code}/dagen/${date}`)).data.slots.map((slot) => slot.start)

    // One trainer: one place per slot.
    let day = await dayOf(trainer, mine)
    expect(day.seatsPerSlot).toBe(1)
    expect(day.customers).toEqual([])
    const booked = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ date, startTime: '09:00', firstName: 'Fenna', lastName: 'Voorbeeld' }) })
    expect(booked.status, JSON.stringify(booked.data)).toBe(201)
    day = await dayOf(trainer, mine)
    expect(day.customers.map((customer) => [customer.startTime, customer.name])).toEqual([['09:00', 'Fenna Voorbeeld']])
    expect(await slotsForCustomers()).not.toContain('09:00')
    expect(JSON.stringify((await call(app, 'GET', `/api/beheer/dag/${date}`, { cookie: admin })).data)).toContain('Fenna')

    // A second trainer at the location: two places per slot, for the customers and in both portals.
    const theirs = await plan(colleague.id, date, dealer.location.id)
    expect(await slotsForCustomers()).toContain('09:00')
    expect((await dayOf(trainer, mine)).seatsPerSlot).toBe(2)
    expect((await dayOf(colleague, theirs)).customers.map((customer) => customer.name)).toEqual(['Fenna Voorbeeld'])

    // A cancelled booking frees the slot everywhere.
    await db.update(schema.bookings).set({ status: 'geannuleerd' })
    expect((await dayOf(trainer, mine)).customers).toEqual([])
  })
})
