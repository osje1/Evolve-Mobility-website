import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { bookingBody, createBrand, createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'

const { plannings, contractors, contractorAvailability, planningNotices, bookings, bookingEvents, availabilityDays, presenceDays } = schema
// Monday 1 February 2027, 10:00 in Amsterdam.
let now = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => now })
const DATE = '2027-02-10'

let db, close, admin, ford, gomes, mossel
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  now = new Date('2027-02-01T09:00:00Z')
  admin = await login(app)
  ford = await createBrand(db, 'Ford')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  mossel = await createDealer(db, { name: 'Van Mossel', brandIds: [ford.id], city: 'Breda' })
})

const day = async (date = DATE) => (await call(app, 'GET', `/api/beheer/dag/${date}`, { cookie: admin })).data
const addLocation = (locationId, date = DATE) => call(app, 'POST', `/api/beheer/dag/${date}/locaties`, { cookie: admin, body: { vestigingId: locationId, pauzeAan: true } })
const planPerson = (body, date = DATE) => call(app, 'POST', `/api/beheer/dag/${date}/planningen`, { cookie: admin, body })
const confirm = (body = {}, date = DATE) => call(app, 'POST', `/api/beheer/dag/${date}/bevestigen`, { cookie: admin, body })

async function availableTrainer(dates = [DATE], overrides = {}) {
  const trainer = await newContractor(app, admin, overrides)
  for (const date of dates) await db.insert(contractorAvailability).values({ contractorId: trainer.id, date })
  return trainer
}

describe('locations of a day', () => {
  it('several dealers on one date, one location per dealer, and only for the dashboard', async () => {
    expect((await addLocation(gomes.location.id)).status).toBe(200)
    expect((await addLocation(mossel.location.id)).status).toBe(200)
    const again = await addLocation(gomes.location.id)
    expect(again.status).toBe(409)
    const data = await day()
    expect(data.locations.map((item) => item.dealer.name)).toEqual(['Gomes', 'Van Mossel'])
    // Adding a location opens the day for customers of that dealer.
    const calendar = await call(app, 'GET', `/api/boeken/${mossel.code}/dagen/${DATE}`)
    expect(calendar.status).toBe(200)
    expect((await call(app, 'GET', `/api/beheer/dag/${DATE}`)).status).toBe(401)
    expect((await call(app, 'POST', `/api/beheer/dag/2027-01-20/locaties`, { cookie: admin, body: { vestigingId: gomes.location.id } })).status).toBe(400)
  })

  it('a location with bookings or people cannot be removed', async () => {
    await addLocation(gomes.location.id)
    await insertBooking(db, { date: DATE, startTime: '09:00', endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id })
    expect((await call(app, 'DELETE', `/api/beheer/dag/${DATE}/locaties/${gomes.location.id}`, { cookie: admin })).status).toBe(409)
    await addLocation(mossel.location.id)
    await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: null })
    expect((await call(app, 'DELETE', `/api/beheer/dag/${DATE}/locaties/${mossel.location.id}`, { cookie: admin })).status).toBe(409)
  })

  it('the settings of one location can be changed in the day view', async () => {
    await addLocation(gomes.location.id)
    await addLocation(mossel.location.id)
    const saved = await call(app, 'PUT', `/api/beheer/dag/${DATE}/locaties/${mossel.location.id}`, { cookie: admin, body: { pauzeAan: true, uitgeschakeldeSloten: ['09:00'], actief: true } })
    expect(saved.status).toBe(200)
    const location = saved.data.locations.find((item) => item.location.id === mossel.location.id)
    expect(location.disabledSlots).toEqual(['09:00'])
    // The old agenda editor refuses a date with several locations and points to the day view.
    const old = await call(app, 'PUT', `/api/beheer/beschikbaarheid/${DATE}`, { cookie: admin, body: { vestigingId: gomes.location.id } })
    expect(old.status).toBe(409)
    expect(old.data.message).toContain('dagweergave')
  })
})

describe('planning people', () => {
  it('only available, active contractors; Oscar always; one location per person per day', async () => {
    await addLocation(gomes.location.id)
    await addLocation(mossel.location.id)
    const available = await availableTrainer()
    const notAvailable = await newContractor(app, admin)
    const data = await day()
    expect(data.available.map((item) => item.id)).toEqual([available.id])

    expect((await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: notAvailable.id })).status).toBe(409)
    expect((await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: available.id })).status).toBe(200)
    const twice = await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: available.id })
    expect(twice.status).toBe(409)
    expect(twice.data.message).toContain('al op een locatie')
    expect((await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: null })).status).toBe(200)
    expect((await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: null })).status).toBe(409)

    const blocked = await availableTrainer()
    await call(app, 'POST', `/api/beheer/opdrachtnemers/${blocked.id}/blokkeren`, { cookie: admin })
    expect((await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: blocked.id })).status).toBe(409)

    const people = (await day()).locations.flatMap((location) => location.people)
    expect(people.map((person) => [person.name, person.status, person.projectNumber])).toEqual([
      [`${available.firstName} ${available.lastName}`, 'concept', null],
      ['Oscar Spermon', 'concept', null],
    ])
    // A concept is invisible for the contractor: no mail, nothing in the portal.
    expect(memoryOutbox.filter((mail) => mail.to === available.email && mail.subject.startsWith('Ingepland'))).toHaveLength(0)
    expect((await call(app, 'GET', '/api/portal/overzicht', { cookie: available.cookie })).data.upcoming).toEqual([])
  })

  it('fee: the default is filled in, can be changed for the day and made the new default', async () => {
    await addLocation(gomes.location.id)
    const trainer = await availableTrainer([DATE, '2027-02-11'])
    await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 32000 } })
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    let person = (await day()).locations[0].people[0]
    expect(person.feeCents).toBe(32000)

    await call(app, 'PATCH', `/api/beheer/planningen/${person.planningId}`, { cookie: admin, body: { vergoedingCenten: 16000 } })
    person = (await day()).locations[0].people[0]
    expect(person.feeCents).toBe(16000)
    expect((await db.select().from(contractors).where(eq(contractors.id, trainer.id)))[0].defaultFeeCents).toBe(32000)

    await addLocation(mossel.location.id, '2027-02-11')
    await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: trainer.id, vergoedingCenten: 35000, alsStandaard: true }, '2027-02-11')
    expect((await db.select().from(contractors).where(eq(contractors.id, trainer.id)))[0].defaultFeeCents).toBe(35000)
    // A new default changes nothing on days already planned.
    expect((await day()).locations[0].people[0].feeCents).toBe(16000)
  })
})

describe('confirming', () => {
  it('makes project numbers in the order of confirming, per contractor per month, and sends the mails', async () => {
    await addLocation(gomes.location.id)
    await addLocation(mossel.location.id)
    const a = await availableTrainer([DATE, '2027-02-03', '2027-03-01'])
    const b = await availableTrainer([DATE])
    for (const trainer of [a, b]) await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 32000 } })
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: a.id })
    await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: b.id })
    await planPerson({ vestigingId: mossel.location.id, opdrachtnemerId: null })
    clearMemoryOutbox()
    const result = await confirm()
    expect(result.status).toBe(200)
    expect(result.data.delivery).toEqual({ sent: 2, failed: 0 })
    const people = result.data.locations.flatMap((location) => location.people)
    expect(people.map((person) => [person.letter, person.status, person.projectNumber])).toEqual([
      ['A', 'bevestigd', 'A02012027'],
      ['B', 'bevestigd', 'B02012027'],
      [null, 'bevestigd', null],
    ])
    const mail = memoryOutbox.find((item) => item.to === a.email)
    expect(mail.subject).toBe('Ingepland: woensdag 10 februari 2027, Gomes, Aalsmeer')
    expect(mail.from).toBe('Evolve Mobility <planning@mail.evolvemobility.nl>')
    expect(mail.text).toContain('Projectnummer: A02012027')
    expect(mail.text).toContain('Vergoeding: € 320,00 (excl. btw)')
    expect(mail.attachments[0].content).toContain('UID:planning-')
    expect(mail.attachments[0].content).not.toContain('Klant')

    // Confirmed later but for an earlier day in February: number 2, not renumbered.
    await addLocation(gomes.location.id, '2027-02-03')
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: a.id }, '2027-02-03')
    await confirm({}, '2027-02-03')
    // March starts again at 01.
    await addLocation(gomes.location.id, '2027-03-01')
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: a.id }, '2027-03-01')
    await confirm({}, '2027-03-01')
    const numbers = (await db.select().from(plannings).where(eq(plannings.contractorId, a.id))).map((row) => [row.date, row.projectNumber]).sort()
    expect(numbers).toEqual([
      ['2027-02-03', 'A02022027'],
      ['2027-02-10', 'A02012027'],
      ['2027-03-01', 'A03012027'],
    ])
    expect((await confirm()).status).toBe(400)
  })

  it('asks "Vergoeding is € 0,00, klopt dat?" for a fee of zero', async () => {
    await addLocation(gomes.location.id)
    const trainer = await availableTrainer()
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    const asked = await confirm()
    expect(asked.status).toBe(409)
    expect(asked.data).toMatchObject({ error: 'zero_fee', message: 'Vergoeding is € 0,00, klopt dat?', names: [`${trainer.firstName} ${trainer.lastName}`] })
    expect((await day()).locations[0].people[0].status).toBe('concept')
    expect((await confirm({ nulBevestigd: true })).status).toBe(200)
  })

  it('two confirmations at the same time never get the same number', async () => {
    const trainer = await availableTrainer([DATE, '2027-02-11'])
    await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 1000 } })
    await addLocation(gomes.location.id)
    await addLocation(gomes.location.id, '2027-02-11')
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id }, '2027-02-11')
    const results = await Promise.all([confirm(), confirm({}, '2027-02-11')])
    expect(results.map((result) => result.status)).toEqual([200, 200])
    const numbers = (await db.select().from(plannings)).map((row) => row.projectNumber).sort()
    expect(numbers).toEqual(['A02012027', 'A02022027'])
  })
})

describe('changing and cancelling', () => {
  async function confirmedTrainer() {
    await addLocation(gomes.location.id)
    await addLocation(mossel.location.id)
    const trainer = await availableTrainer([DATE, '2027-02-12'])
    await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 32000 } })
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    await confirm()
    const person = (await day()).locations[0].people[0]
    clearMemoryOutbox()
    return { trainer, person }
  }

  it('moving to another location on the same day keeps the project number', async () => {
    const { trainer, person } = await confirmedTrainer()
    const moved = await call(app, 'PATCH', `/api/beheer/planningen/${person.planningId}`, { cookie: admin, body: { vestigingId: mossel.location.id } })
    expect(moved.status).toBe(200)
    const after = moved.data.locations.find((item) => item.location.id === mossel.location.id).people[0]
    expect(after.projectNumber).toBe(person.projectNumber)
    const mail = memoryOutbox.find((item) => item.to === trainer.email)
    expect(mail.subject).toBe('Wijziging: woensdag 10 februari 2027, Van Mossel, Breda')
    const [row] = await db.select().from(plannings).where(eq(plannings.id, person.planningId))
    expect(row.version).toBe(2)
  })

  it('a changed fee gives a message, also for a day that was worked', async () => {
    const { trainer, person } = await confirmedTrainer()
    now = new Date('2027-02-20T09:00:00Z')
    const changed = await call(app, 'PATCH', `/api/beheer/planningen/${person.planningId}`, { cookie: admin, body: { vergoedingCenten: 33000 } })
    expect(changed.status).toBe(200)
    const mail = memoryOutbox.find((item) => item.to === trainer.email)
    expect(mail.subject).toBe('Vergoeding aangepast: woensdag 10 februari 2027')
    expect(mail.text).toContain('€ 330,00')
    // A move in the past is refused.
    expect((await call(app, 'PATCH', `/api/beheer/planningen/${person.planningId}`, { cookie: admin, body: { vestigingId: mossel.location.id } })).status).toBe(400)
  })

  it('cancelling keeps the number, never reuses it and sends a cancellation', async () => {
    const { trainer, person } = await confirmedTrainer()
    const cancelled = await call(app, 'DELETE', `/api/beheer/planningen/${person.planningId}`, { cookie: admin })
    expect(cancelled.status).toBe(200)
    expect(cancelled.data.locations[0].people).toEqual([])
    const mail = memoryOutbox.find((item) => item.to === trainer.email)
    expect(mail.subject).toBe('Geannuleerd: woensdag 10 februari 2027, Gomes, Aalsmeer')
    expect(mail.attachments[0].content).toContain('METHOD:CANCEL')
    const [row] = await db.select().from(plannings).where(eq(plannings.id, person.planningId))
    expect(row).toMatchObject({ status: 'geannuleerd', projectNumber: 'A02012027' })

    // Another date in the same month: the next number, the cancelled one is never given again.
    await addLocation(gomes.location.id, '2027-02-12')
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id }, '2027-02-12')
    await confirm({}, '2027-02-12')
    const [next] = await db.select().from(plannings).where(eq(plannings.date, '2027-02-12'))
    expect(next.projectNumber).toBe('A02022027')
    // The cancelled day is gone from the portal.
    expect((await call(app, 'GET', `/api/portal/dagen/${person.planningId}`, { cookie: trainer.cookie })).status).toBe(410)
  })

  it('a concept simply disappears without a message', async () => {
    await addLocation(gomes.location.id)
    const trainer = await availableTrainer()
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    const person = (await day()).locations[0].people[0]
    clearMemoryOutbox()
    await call(app, 'DELETE', `/api/beheer/planningen/${person.planningId}`, { cookie: admin })
    expect(await db.select().from(plannings)).toHaveLength(0)
    expect(memoryOutbox).toHaveLength(0)
    expect(await db.select().from(planningNotices)).toHaveLength(0)
  })
})

describe('customers per slot', () => {
  it('as many customers per slot as confirmed trainers at the location, at least one', async () => {
    await addLocation(gomes.location.id)
    const book = (plate) => call(app, 'POST', `/api/boeken/${gomes.code}/boekingen`, { body: bookingBody({ date: DATE, startTime: '09:00', licensePlate: plate, email: `${plate}@voorbeeld.nl` }) })
    expect((await book('AB123C')).status).toBe(201)
    expect((await book('AB124C')).status).toBe(409)

    const a = await availableTrainer()
    const b = await availableTrainer()
    for (const trainer of [a, b]) {
      await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 1000 } })
      await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    }
    // Concepts do not count yet.
    expect((await book('AB125C')).status).toBe(409)
    await confirm()
    expect((await book('AB126C')).status).toBe(201)
    expect((await book('AB127C')).status).toBe(409)
    const slot = (await day()).locations[0].slots.find((item) => item.start === '09:00')
    expect(slot.bookedCount).toBe(2)
  })
})

describe('cancelling a dealer on a day', () => {
  const cancelDay = (locationId, body = {}, date = DATE) => call(app, 'POST', `/api/beheer/dag/${date}/locaties/${locationId}/annuleren`, { cookie: admin, body })
  const customer = (startTime, status, email) =>
    insertBooking(db, { date: DATE, startTime, endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id, status, email, firstName: 'Klant', lastName: email.split('@')[0] })

  it('closes the day, cancels every booking and person, and mails customers and contractors', async () => {
    await addLocation(gomes.location.id)
    await addLocation(mossel.location.id)
    const trainer = await availableTrainer()
    const other = await availableTrainer()
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    await confirm({ nulBevestigd: true })
    // A concept made afterwards: it never reached the contractor, so it disappears silently.
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: other.id })
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: null })
    const first = await customer('09:00', 'te_controleren', 'eerste@voorbeeld.nl')
    const second = await customer('10:30', 'goedgekeurd', 'tweede@voorbeeld.nl')
    const done = await customer('13:00', 'afgewezen', 'afgewezen@voorbeeld.nl')
    // Another dealer on the same day stays as it is.
    const elsewhere = await insertBooking(db, { date: DATE, startTime: '09:00', endTime: '10:15', locationId: mossel.location.id, dealerId: mossel.dealer.id, status: 'goedgekeurd', email: 'elders@voorbeeld.nl' })
    clearMemoryOutbox()

    const result = await cancelDay(gomes.location.id, { toelichting: 'De dealer is die dag gesloten.' })
    expect(result.status).toBe(200)
    expect(result.data.cancelled).toEqual({ bookings: 2, people: 1 })
    expect(result.data.delivery).toEqual({ contractors: { sent: 1, failed: 0 }, customers: { sent: 2, failed: 0 } })
    expect(result.data.locations.map((item) => item.dealer.name)).toEqual(['Van Mossel'])

    const rows = new Map((await db.select().from(bookings)).map((row) => [row.id, row]))
    expect(rows.get(first.id)).toMatchObject({ status: 'geannuleerd', reason: 'De dealer is die dag gesloten.' })
    expect(rows.get(first.id).cancelledAt).not.toBeNull()
    expect(rows.get(second.id).status).toBe('geannuleerd')
    expect(rows.get(done.id).status).toBe('afgewezen')
    expect(rows.get(elsewhere.id).status).toBe('goedgekeurd')
    const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, first.id))
    expect(events.find((event) => event.type === 'geannuleerd').details).toEqual({ van: 'te_controleren', toelichting: true, dagGeannuleerd: true })

    const customerMails = memoryOutbox.filter((mail) => mail.subject === 'Uw afspraak is geannuleerd')
    expect(customerMails.map((mail) => mail.to).sort()).toEqual(['eerste@voorbeeld.nl', 'tweede@voorbeeld.nl'])
    expect(customerMails[0].text).toContain('De dealer is die dag gesloten.')
    const trainerMails = memoryOutbox.filter((mail) => mail.to === trainer.email)
    expect(trainerMails).toHaveLength(1)
    expect(trainerMails[0].subject).toBe('Geannuleerd: woensdag 10 februari 2027, Gomes, Aalsmeer')
    expect(trainerMails[0].attachments[0].content).toContain('METHOD:CANCEL')
    expect(memoryOutbox.filter((mail) => mail.to === other.email)).toHaveLength(0)
    expect(memoryOutbox).toHaveLength(3)

    const left = await db.select().from(plannings).where(eq(plannings.locationId, gomes.location.id))
    expect(left.map((row) => row.status)).toEqual(['geannuleerd'])
    // The trainer and Oscar are free again that day, and customers of Gomes can no longer pick the date.
    const data = await day()
    expect(data.available.find((item) => item.id === trainer.id).plannedLocationId).toBeNull()
    expect(data.owner.plannedLocationId).toBeNull()
    expect(data.dealerOptions.map((dealer) => dealer.name)).toContain('Gomes')
    expect((await call(app, 'GET', `/api/boeken/${gomes.code}/dagen/${DATE}`)).status).not.toBe(200)
    const late = await call(app, 'POST', `/api/boeken/${gomes.code}/boekingen`, { body: bookingBody({ date: DATE, startTime: '09:00', email: 'laat@voorbeeld.nl' }) })
    expect(late.status).toBe(409)
    expect(late.data.error).toBe('day_unavailable')
  })

  it('a dealer added by mistake is taken away without any message', async () => {
    await addLocation(gomes.location.id)
    const trainer = await availableTrainer()
    await planPerson({ vestigingId: gomes.location.id, opdrachtnemerId: trainer.id })
    clearMemoryOutbox()
    const result = await cancelDay(gomes.location.id)
    expect(result.status).toBe(200)
    expect(result.data.cancelled).toEqual({ bookings: 0, people: 0 })
    expect(result.data.locations).toEqual([])
    expect(memoryOutbox).toHaveLength(0)
    expect(await db.select().from(plannings)).toHaveLength(0)
    expect(await db.select().from(availabilityDays)).toHaveLength(0)
  })

  it('refuses a past day, an unknown location, a finished day and a visitor without login', async () => {
    await addLocation(gomes.location.id)
    expect((await call(app, 'POST', `/api/beheer/dag/${DATE}/locaties/${gomes.location.id}/annuleren`, { body: {} })).status).toBe(401)
    expect((await cancelDay(mossel.location.id)).status).toBe(404)
    expect((await cancelDay(gomes.location.id, { toelichting: 'x'.repeat(1001) })).status).toBe(422)
    await db.insert(presenceDays).values({ date: DATE, locationId: gomes.location.id, finalizedAt: now, finalizedByOwner: true })
    const finished = await cancelDay(gomes.location.id)
    expect(finished.status).toBe(409)
    expect(await db.select().from(availabilityDays)).toHaveLength(1)
    now = new Date('2027-02-11T09:00:00Z')
    expect((await cancelDay(gomes.location.id)).status).toBe(400)
  })

  it('a customer mail that fails does not stop the cancellation and is counted', async () => {
    await addLocation(gomes.location.id)
    await customer('09:00', 'goedgekeurd', 'eerste@voorbeeld.nl')
    await customer('10:30', 'goedgekeurd', 'tweede@voorbeeld.nl')
    setMemoryFailure((message) => (message.to === 'eerste@voorbeeld.nl' ? { ok: false, error: 'memory_simulated_failure', outcome: 'refused' } : null))
    try {
      const result = await cancelDay(gomes.location.id)
      expect(result.status).toBe(200)
      expect(result.data.delivery.customers).toEqual({ sent: 1, failed: 1 })
      expect((await db.select().from(bookings)).every((row) => row.status === 'geannuleerd')).toBe(true)
    } finally {
      setMemoryFailure(false)
    }
  })
})
