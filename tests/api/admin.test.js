import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { randomBytes } from 'node:crypto'
import { desc, eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, createDay, createMailingCustomer, insertBooking, bookingBody } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'

const { bookings, bookingEvents, availabilityDays, dealers, bookingMails, mailingSends } = schema

// Monday 1 February 2027, 10:00 in Amsterdam.
const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close, cookie, ford, mercedes, a, b
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  setMemoryFailure(false)
  ford = await createBrand(db, 'Ford')
  mercedes = await createBrand(db, 'Mercedes')
  a = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id], city: 'Aalsmeer' })
  b = await createDealer(db, { name: 'Gomes', brandIds: [mercedes.id], city: 'Utrecht' })
  cookie = await login(app)
  clearMemoryOutbox()
})

const admin = (method, path, body) => call(app, method, path, { body, cookie })

async function book(dealer, overrides = {}) {
  const response = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody(overrides) })
  expect(response.status, JSON.stringify(response.data)).toBe(201)
  const [row] = await db.select().from(bookings).orderBy(desc(bookings.id)).limit(1)
  return row
}

async function publicSlots(dealer, date) {
  const response = await call(app, 'GET', `/api/boeken/${dealer.code}/dagen/${date}`)
  return response.data.slots.map((slot) => slot.start)
}

describe('home', () => {
  it('shows a little of everything: counts, the next days, the next and latest bookings and the mailing', async () => {
    await createDay(db, { date: '2027-01-29', locationId: a.location.id })
    await createDay(db, { date: '2027-02-01', locationId: a.location.id })
    await createDay(db, { date: '2027-02-02', locationId: b.location.id })
    await createDay(db, { date: '2027-02-05', locationId: a.location.id, active: false })
    const old = await insertBooking(db, { date: '2027-01-29', startTime: '09:00', endTime: '10:15', locationId: a.location.id, dealerId: a.dealer.id, status: 'goedgekeurd', createdAt: new Date('2027-01-10T09:00:00Z') })
    const today = await insertBooking(db, { date: '2027-02-01', startTime: '13:15', endTime: '14:30', locationId: a.location.id, dealerId: a.dealer.id, status: 'goedgekeurd', firstName: 'Anna', licensePlate: 'AB123C', createdAt: new Date('2027-01-30T09:00:00Z') })
    const pending = await insertBooking(db, { date: '2027-02-02', startTime: '09:00', endTime: '10:15', locationId: b.location.id, dealerId: b.dealer.id, firstName: 'Bert', licensePlate: 'XX99XX', createdAt: new Date('2027-01-31T09:00:00Z') })
    await insertBooking(db, { date: '2027-02-02', startTime: '10:15', endTime: '11:30', locationId: b.location.id, dealerId: b.dealer.id, status: 'geannuleerd', createdAt: new Date('2027-01-31T10:00:00Z') })
    await db.insert(bookingMails).values({ bookingId: pending.id, type: 'bevestiging_klant', status: 'mislukt', attempts: 1 })

    const customer = await createMailingCustomer(db, { dealerId: a.dealer.id, brandId: ford.id, firstName: 'Carla', email: 'carla@voorbeeld.nl', licensePlate: 'FO123D' })
    const send = { customerId: customer.id, subject: 'Onderwerp', body: 'Tekst', buttonText: 'Knop', link: 'https://example.com', emailHash: customer.emailHash }
    await db.insert(mailingSends).values([
      { ...send, step: 'uitnodiging', status: 'verzonden', claimedAt: new Date('2027-01-28T09:00:00Z'), sentAt: new Date('2027-01-28T09:00:05Z'), day: '2027-01-28' },
      { ...send, step: 'herinnering_1', status: 'mislukt', error: 'Fout', claimedAt: new Date('2027-01-29T09:00:00Z'), day: '2027-01-29' },
    ])

    const { status, data } = await admin('GET', '/api/beheer/home')
    expect(status).toBe(200)
    expect(data).toMatchObject({ today: '2027-02-01', tomorrow: '2027-02-02' })
    expect(data.bookings).toMatchObject({ pendingReview: 1, upcomingApproved: 1, createdLastWeek: 3, failedMails: 1 })
    // Only active days from today on.
    expect(data.days.map((day) => [day.date, day.approved, day.pending])).toEqual([
      ['2027-02-01', 1, 0],
      ['2027-02-02', 0, 1],
    ])
    expect(data.bookings.next.map((booking) => booking.id)).toEqual([today.id, pending.id])
    expect(data.bookings.next[1]).toMatchObject({ licensePlateFormatted: 'XX-99-XX', firstName: 'Bert', dealer: { name: 'Gomes' }, mailFailed: true })
    expect(data.bookings.recent).toHaveLength(4)
    expect(data.bookings.recent[0].status).toBe('geannuleerd')
    expect(data.bookings.recent.at(-1).id).toBe(old.id)
    expect(data.mailing).toMatchObject({ paused: false, dailyLimit: 80, usedToday: 0, failed: 1, lastRun: { day: '2027-01-28', sent: 1 } })
    expect(data.mailing.recent.map((item) => [item.customerName, item.stepLabel, item.status])).toEqual([
      ['Carla Test', 'Herinnering 1', 'mislukt'],
      ['Carla Test', 'Uitnodiging', 'verzonden'],
    ])
    expect(data.mailing.counts).toHaveProperty('wachtrij')
  })
})

describe('te controleren', () => {
  it('groups pending bookings per dealer, oldest first, with what is needed to check them', async () => {
    await createDay(db, { date: '2027-02-10', locationId: a.location.id })
    await createDay(db, { date: '2027-02-11', locationId: b.location.id })
    const first = await book(a, { startTime: '13:15', licensePlate: 'ab123c' })
    await book(b, { date: '2027-02-11', licensePlate: 'gbxx12', model: 'EQA' })
    await book(a, { startTime: '09:00', licensePlate: '1abc23' })
    await admin('POST', `/api/beheer/boekingen/${first.id}/goedkeuren`)
    await book(a, { startTime: '10:15', licensePlate: 'xx99xx' })

    const { status, data } = await admin('GET', '/api/beheer/te-controleren')
    expect(status).toBe(200)
    expect(data.total).toBe(3)
    expect(data.groups.map((group) => group.dealer.name)).toEqual(['Gomes', 'Broekhuis'])
    expect(data.groups[1].bookings.map((item) => item.licensePlateFormatted)).toEqual(['1-ABC-23', 'XX-99-XX'])
    expect(data.groups[0].bookings[0]).toMatchObject({
      licensePlateFormatted: 'GB-XX-12',
      firstName: 'Jan',
      lastName: 'de Vries',
      brand: 'Mercedes',
      model: 'EQA',
      date: '2027-02-11',
      startTime: '09:00',
      endTime: '10:15',
      location: { name: 'Gomes Utrecht', city: 'Utrecht' },
      mailFailed: false,
    })
  })
})

describe('status changes', () => {
  beforeEach(() => createDay(db, { date: '2027-02-10', locationId: a.location.id }))

  it('approving keeps the slot occupied and sends no mail', async () => {
    const booking = await book(a)
    clearMemoryOutbox()
    const response = await admin('POST', `/api/beheer/boekingen/${booking.id}/goedkeuren`)
    expect(response.status).toBe(200)
    expect(response.data.booking.status).toBe('goedgekeurd')
    expect(response.data.mail).toBeNull()
    expect(memoryOutbox).toHaveLength(0)
    const [row] = await db.select().from(bookings)
    expect(row.checkedAt.toISOString()).toBe(NOW.toISOString())
    expect(await publicSlots(a, '2027-02-10')).not.toContain('09:00')
    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/goedkeuren`)).status).toBe(409)
    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/afwijzen`, {})).status).toBe(409)
  })

  it('rejecting frees the slot and mails the customer with the optional explanation', async () => {
    const booking = await book(a)
    clearMemoryOutbox()
    const response = await admin('POST', `/api/beheer/boekingen/${booking.id}/afwijzen`, { toelichting: 'Kenteken staat niet op de lijst van <Broekhuis>.' })
    expect(response.status).toBe(200)
    expect(response.data.booking).toMatchObject({ status: 'afgewezen', reason: 'Kenteken staat niet op de lijst van <Broekhuis>.' })
    expect(response.data.mail).toEqual({ ok: true })
    expect(memoryOutbox).toHaveLength(1)
    expect(memoryOutbox[0].to).toBe('delivered@resend.dev')
    expect(memoryOutbox[0].subject).toBe('Uw reservering kon niet worden bevestigd')
    expect(memoryOutbox[0].text).toContain('Kenteken staat niet op de lijst van <Broekhuis>.')
    expect(memoryOutbox[0].html).toContain('&lt;Broekhuis&gt;')
    expect(await publicSlots(a, '2027-02-10')).toContain('09:00')
    // The freed slot can be booked again.
    await book(a, { licensePlate: 'xx99xx' })
  })

  it('cancelling works for pending and approved bookings, frees the slot and mails the customer', async () => {
    const booking = await book(a)
    await admin('POST', `/api/beheer/boekingen/${booking.id}/goedkeuren`)
    clearMemoryOutbox()
    const response = await admin('POST', `/api/beheer/boekingen/${booking.id}/annuleren`, { toelichting: '' })
    expect(response.status).toBe(200)
    expect(response.data.booking).toMatchObject({ status: 'geannuleerd', reason: null })
    expect(response.data.booking.cancelledAt).not.toBeNull()
    expect(memoryOutbox.map((mail) => mail.subject)).toEqual(['Uw afspraak is geannuleerd'])
    expect(memoryOutbox[0].text).not.toContain('Toelichting')
    expect(await publicSlots(a, '2027-02-10')).toContain('09:00')
    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/annuleren`, {})).status).toBe(409)
    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/goedkeuren`)).status).toBe(409)

    const pending = await book(a, { startTime: '10:15' })
    expect((await admin('POST', `/api/beheer/boekingen/${pending.id}/annuleren`, {})).data.booking.status).toBe('geannuleerd')
  })

  it('records the history without personal data', async () => {
    const booking = await book(a)
    await admin('POST', `/api/beheer/boekingen/${booking.id}/goedkeuren`)
    await admin('POST', `/api/beheer/boekingen/${booking.id}/annuleren`, { toelichting: 'Ziek' })
    const detail = await admin('GET', `/api/beheer/boekingen/${booking.id}`)
    expect(detail.data.events.map((event) => [event.actor, event.type])).toEqual([
      ['klant', 'aangemaakt'],
      ['systeem', 'mail_verzonden'],
      ['systeem', 'mail_verzonden'],
      ['beheerder', 'goedgekeurd'],
      ['beheerder', 'geannuleerd'],
      ['systeem', 'mail_verzonden'],
    ])
    expect(JSON.stringify(detail.data.events)).not.toMatch(/Ziek|Jan|delivered@/)
    expect(detail.data.mails.map((mail) => [mail.type, mail.status])).toEqual([
      ['bevestiging_klant', 'verzonden'],
      ['melding_beheer', 'verzonden'],
      ['annulering', 'verzonden'],
    ])
  })

  it('still changes the status when the mail fails, shows it, and can resend', async () => {
    const booking = await book(a)
    setMemoryFailure(true)
    const response = await admin('POST', `/api/beheer/boekingen/${booking.id}/afwijzen`, { toelichting: 'Onbekend kenteken' })
    expect(response.status).toBe(200)
    expect(response.data.booking.status).toBe('afgewezen')
    expect(response.data.mail).toEqual({ ok: false })
    expect(response.data.booking.mailFailed).toBe(true)
    const list = await admin('GET', '/api/beheer/boekingen?status=afgewezen')
    expect(list.data.bookings[0].mailFailed).toBe(true)

    setMemoryFailure(false)
    clearMemoryOutbox()
    const resend = await admin('POST', `/api/beheer/boekingen/${booking.id}/mail-opnieuw`, { type: 'afwijzing' })
    expect(resend.status).toBe(200)
    expect(resend.data.ok).toBe(true)
    expect(resend.data.booking.mailFailed).toBe(false)
    expect(memoryOutbox[0].text).toContain('Onbekend kenteken')
    expect(resend.data.booking.mails.find((mail) => mail.type === 'afwijzing')).toMatchObject({ status: 'verzonden', attempts: 2 })

    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/mail-opnieuw`, { type: 'bevestiging_klant' })).status).toBe(409)
    expect((await admin('POST', `/api/beheer/boekingen/${booking.id}/mail-opnieuw`, { type: 'iets' })).status).toBe(422)
  })

  it('saves an internal note and handles unknown bookings', async () => {
    const booking = await book(a)
    const response = await admin('PATCH', `/api/beheer/boekingen/${booking.id}`, { interneNotitie: 'Gebeld, komt met partner.' })
    expect(response.data.internalNote).toBe('Gebeld, komt met partner.')
    expect(response.data.events.at(-1).type).toBe('notitie_gewijzigd')
    expect((await admin('GET', '/api/beheer/boekingen/99999')).status).toBe(404)
    expect((await admin('POST', '/api/beheer/boekingen/99999/goedkeuren')).status).toBe(404)
    expect((await admin('POST', '/api/beheer/boekingen/99999999999/goedkeuren')).status).toBe(404)
  })
})

describe('booking list, CSV and day plan', () => {
  beforeEach(async () => {
    await createDay(db, { date: '2027-02-10', locationId: a.location.id })
    await createDay(db, { date: '2027-02-12', locationId: b.location.id })
    await book(a, { firstName: 'Anna', lastName: 'Jansen', licensePlate: 'ab123c', startTime: '10:15' })
    const second = await book(a, { firstName: 'Bert', lastName: 'Visser', licensePlate: 'xx99xx', startTime: '09:00' })
    await book(b, { date: '2027-02-12', firstName: 'Carla', lastName: 'de Boer', licensePlate: '1abc23' })
    await admin('POST', `/api/beheer/boekingen/${second.id}/afwijzen`, {})
  })

  it('filters on status, dealer, location, date and searches name or license plate', async () => {
    const names = async (query) => (await admin('GET', `/api/beheer/boekingen${query}`)).data.bookings.map((item) => item.firstName)
    expect(await names('')).toEqual(['Carla', 'Bert', 'Anna'])
    expect(await names('?status=afgewezen')).toEqual(['Bert'])
    expect(await names(`?dealer=${b.dealer.id}`)).toEqual(['Carla'])
    expect(await names(`?vestiging=${a.location.id}`)).toEqual(['Bert', 'Anna'])
    expect(await names('?van=2027-02-11&tot=2027-02-28')).toEqual(['Carla'])
    expect(await names('?q=jansen')).toEqual(['Anna'])
    expect(await names('?q=anna%20jan')).toEqual(['Anna'])
    expect(await names('?q=XX-99')).toEqual(['Bert'])
    expect(await names('?q=1-abc')).toEqual(['Carla'])
    expect(await names('?q=%25')).toEqual([])
  })

  it('exports CSV for Dutch Excel, per day or per dealer, safe against formulas', async () => {
    await db.update(bookings).set({ lastName: '=HYPERLINK("x")' }).where(eq(bookings.firstName, 'Anna'))
    const response = await call(app, 'GET', '/api/beheer/export.csv?datum=2027-02-10', { cookie })
    expect(response.status).toBe(200)
    // Response.text() strips a byte order mark, so check the raw bytes for it.
    const raw = await app(new Request('http://localhost:5173/api/beheer/export.csv?datum=2027-02-10', { headers: { cookie, host: 'localhost:5173' } }))
    expect([...new Uint8Array(await raw.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="boekingen-2027-02-10.csv"')
    const lines = response.data.split('\r\n')
    expect(lines[0]).toBe('voornaam;achternaam;kenteken;mobiel;e-mail;datum;tijd;vestiging;status')
    expect(lines[1]).toBe('Bert;Visser;XX-99-XX;06 12345678;delivered@resend.dev;2027-02-10;09:00 tot 10:15;Broekhuis Aalsmeer;Afgewezen')
    expect(lines[2]).toBe(`Anna;"'=HYPERLINK(""x"")";AB-123-C;06 12345678;delivered@resend.dev;2027-02-10;10:15 tot 11:30;Broekhuis Aalsmeer;Te controleren`)
    expect(lines).toHaveLength(4)

    const perDealer = await call(app, 'GET', `/api/beheer/export.csv?dealer=${b.dealer.id}&status=te_controleren`, { cookie })
    expect(perDealer.data.split('\r\n').filter(Boolean)).toHaveLength(2)
    expect(perDealer.data).toContain('Carla')
  })

  it('builds a day plan of the bookings that hold a slot', async () => {
    const response = await admin('GET', '/api/beheer/dagplanning/2027-02-10')
    expect(response.status).toBe(200)
    expect(response.data.location.name).toBe('Broekhuis Aalsmeer')
    expect(response.data.bookings.map((item) => [item.startTime, item.firstName, item.licensePlateFormatted])).toEqual([['10:15', 'Anna', 'AB-123-C']])
    const empty = await admin('GET', '/api/beheer/dagplanning/2027-02-20')
    expect(empty.data.bookings).toEqual([])
    expect((await admin('GET', '/api/beheer/dagplanning/geen-datum')).status).toBe(404)
  })
})

describe('availability', () => {
  const put = (date, body) => admin('PUT', `/api/beheer/beschikbaarheid/${date}`, body)

  it('creates and updates a day, and lists a month with locations grouped by dealer', async () => {
    const created = await put('2027-02-10', { vestigingId: a.location.id, pauzeAan: true, uitgeschakeldeSloten: ['14:30'] })
    expect(created.status).toBe(200)
    expect(created.data).toMatchObject({ date: '2027-02-10', breakEnabled: true, disabledSlots: ['14:30'], free: 5, location: { id: a.location.id } })
    expect(await publicSlots(a, '2027-02-10')).toEqual(['09:00', '10:15', '11:30', '13:15', '15:45'])

    const updated = await put('2027-02-10', { vestigingId: b.location.id, pauzeAan: false, uitgeschakeldeSloten: [] })
    expect(updated.data).toMatchObject({ breakEnabled: false, location: { id: b.location.id }, dealer: { name: 'Gomes' } })
    expect((await call(app, 'GET', `/api/boeken/${a.code}/dagen/2027-02-10`)).status).toBe(404)
    expect(await publicSlots(b, '2027-02-10')).toEqual(['09:00', '10:15', '11:30', '12:45', '14:00', '15:15'])

    const month = await admin('GET', '/api/beheer/beschikbaarheid?maand=2027-02')
    expect(month.data.month).toBe('2027-02')
    expect(month.data.days.map((day) => day.date)).toEqual(['2027-02-10'])
    expect(month.data.dealers.map((dealer) => [dealer.name, dealer.locations.map((location) => location.id)])).toEqual([
      ['Broekhuis', [a.location.id]],
      ['Gomes', [b.location.id]],
    ])
  })

  it('rejects invalid input', async () => {
    expect((await put('2027-02-10', { vestigingId: a.location.id, uitgeschakeldeSloten: ['12:45'] })).status).toBe(400)
    expect((await put('2027-01-20', { vestigingId: a.location.id })).status).toBe(400)
    expect((await put('2027-02-10', { vestigingId: 99999 })).status).toBe(400)
    expect((await put('2027-02-10', { vestigingId: 'abc' })).status).toBe(422)
    expect((await put('2027-02-30', { vestigingId: a.location.id })).status).toBe(404)
  })

  it('protects a day with active bookings', async () => {
    await put('2027-02-10', { vestigingId: a.location.id })
    const booking = await book(a, { startTime: '13:15' })

    const changeLocation = await put('2027-02-10', { vestigingId: b.location.id })
    expect(changeLocation.status).toBe(409)
    expect(changeLocation.data.message).toContain('1 actieve boeking')
    expect((await put('2027-02-10', { vestigingId: a.location.id, actief: false })).status).toBe(409)
    // With the break off there is no 13:15 slot, so the booking would fall outside the slots.
    expect((await put('2027-02-10', { vestigingId: a.location.id, pauzeAan: false })).status).toBe(409)
    expect((await put('2027-02-10', { vestigingId: a.location.id, uitgeschakeldeSloten: ['13:15'] })).status).toBe(409)
    const deletion = await admin('DELETE', '/api/beheer/beschikbaarheid/2027-02-10')
    expect(deletion.status).toBe(409)
    expect(deletion.data.message).toBe('Op deze dag staat nog 1 actieve boeking. Annuleer die eerst.')

    // Other changes are fine.
    expect((await put('2027-02-10', { vestigingId: a.location.id, uitgeschakeldeSloten: ['09:00'] })).status).toBe(200)

    await admin('POST', `/api/beheer/boekingen/${booking.id}/annuleren`, {})
    expect((await admin('DELETE', '/api/beheer/beschikbaarheid/2027-02-10')).status).toBe(200)
    expect(await db.select().from(availabilityDays)).toHaveLength(0)
  })

  it('a pause change is allowed when bookings are only in the morning', async () => {
    await put('2027-02-10', { vestigingId: a.location.id })
    await book(a, { startTime: '10:15' })
    expect((await put('2027-02-10', { vestigingId: a.location.id, pauzeAan: false })).status).toBe(200)
  })

  it('opens several dates at once and skips existing or past ones', async () => {
    await put('2027-02-10', { vestigingId: b.location.id })
    const response = await admin('POST', '/api/beheer/beschikbaarheid/meerdere', {
      datums: ['2027-02-12', '2027-02-10', '2027-01-15', '2027-02-11', '2027-02-12'],
      vestigingId: a.location.id,
      pauzeAan: false,
    })
    expect(response.status).toBe(200)
    expect(response.data.created).toEqual(['2027-02-11', '2027-02-12'])
    expect(response.data.skipped.map((item) => item.date)).toEqual(['2027-01-15', '2027-02-10'])
    expect(await publicSlots(a, '2027-02-11')).toEqual(['09:00', '10:15', '11:30', '12:45', '14:00', '15:15'])
    expect((await admin('POST', '/api/beheer/beschikbaarheid/meerdere', { datums: [], vestigingId: a.location.id })).status).toBe(422)
  })

  it('shows per day in the agenda how many bookings are pending, approved and free', async () => {
    await put('2027-02-10', { vestigingId: a.location.id, uitgeschakeldeSloten: ['15:45'] })
    const first = await book(a, { startTime: '09:00' })
    await book(a, { startTime: '10:15' })
    await admin('POST', `/api/beheer/boekingen/${first.id}/goedkeuren`)
    const response = await admin('GET', '/api/beheer/beschikbaarheid?maand=2027-02')
    expect(response.data.days).toHaveLength(1)
    expect(response.data.days[0]).toMatchObject({ date: '2027-02-10', pending: 1, approved: 1, free: 3, location: { name: 'Broekhuis Aalsmeer' }, dealer: { name: 'Broekhuis' } })
    expect((await admin('GET', '/api/beheer/overzicht')).status).toBe(404)
  })
})

describe('dealers and brands', () => {
  it('creates a dealer with a location whose link works immediately', async () => {
    const skoda = await admin('POST', '/api/beheer/merken', { naam: 'Skoda' })
    expect(skoda.status).toBe(201)
    const response = await admin('POST', '/api/beheer/dealers', {
      naam: 'Autobedrijf Nieuw',
      merkIds: [skoda.data.id, ford.id],
      contactEmail: 'planning@nieuw.example',
      vestiging: { naam: 'Nieuw Haarlem', straat: 'Weg 1', postcode: '2000ab', plaats: 'Haarlem', aanwijzingen: 'Achterom' },
    })
    expect(response.status).toBe(201)
    const dealer = response.data
    expect(dealer.brands.map((brand) => brand.name)).toEqual(['Ford', 'Skoda'])
    expect(dealer.locations[0]).toMatchObject({ name: 'Nieuw Haarlem', postalCode: '2000 AB', active: true })
    expect(dealer.link).toMatch(/^http:\/\/localhost:5173\/datuminplannen\/[A-Za-z0-9_-]{24}$/)

    const code = dealer.link.split('/').at(-1)
    await admin('PUT', '/api/beheer/beschikbaarheid/2027-02-15', { vestigingId: dealer.locations[0].id })
    const calendar = await call(app, 'GET', `/api/boeken/${code}`)
    expect(calendar.status).toBe(200)
    expect(calendar.data.dealer.name).toBe('Autobedrijf Nieuw')
    expect(calendar.data.days.map((day) => day.date)).toEqual(['2027-02-15'])
    const booked = await call(app, 'POST', `/api/boeken/${code}/boekingen`, { body: bookingBody({ date: '2027-02-15', brandId: skoda.data.id }) })
    expect(booked.status).toBe(201)
  })

  it('renews a code so the old link stops working', async () => {
    const before = (await admin('GET', '/api/beheer/dealers')).data.dealers.find((dealer) => dealer.id === a.dealer.id)
    expect(before.link).toBe(`http://localhost:5173/datuminplannen/${a.code}`)
    const renewed = await admin('POST', `/api/beheer/dealers/${a.dealer.id}/code-vernieuwen`)
    expect(renewed.status).toBe(200)
    expect(renewed.data.link).not.toBe(before.link)
    expect((await call(app, 'GET', `/api/boeken/${a.code}`)).status).toBe(404)
    expect((await call(app, 'GET', `/api/boeken/${renewed.data.link.split('/').at(-1)}`)).status).toBe(200)
  })

  it('updates and deactivates dealers and locations', async () => {
    const updated = await admin('PATCH', `/api/beheer/dealers/${a.dealer.id}`, { naam: 'Broekhuis Ford', merkIds: [ford.id, mercedes.id], actief: false })
    expect(updated.data).toMatchObject({ name: 'Broekhuis Ford', active: false })
    expect(updated.data.brands).toHaveLength(2)
    expect((await call(app, 'GET', `/api/boeken/${a.code}`)).status).toBe(404)

    const location = await admin('PATCH', `/api/beheer/vestigingen/${b.location.id}`, { naam: 'Gomes Utrecht', straat: 'Laan 5', postcode: '3511 AA', plaats: 'Utrecht', aanwijzingen: '', actief: false })
    expect(location.data.locations[0]).toMatchObject({ street: 'Laan 5', directions: null, active: false })
    expect((await admin('PUT', '/api/beheer/beschikbaarheid/2027-02-10', { vestigingId: b.location.id })).status).toBe(400)

    const added = await admin('POST', `/api/beheer/dealers/${b.dealer.id}/vestigingen`, { naam: 'Gomes Amersfoort', straat: 'Plein 2', postcode: '3811 AB', plaats: 'Amersfoort' })
    expect(added.status).toBe(201)
    expect(added.data.locations.map((item) => item.name)).toEqual(['Gomes Amersfoort', 'Gomes Utrecht'])
  })

  it('validates input and refuses duplicate brands', async () => {
    const bad = await admin('POST', '/api/beheer/dealers', { naam: '', vestiging: { naam: 'X', straat: 'Y', postcode: '12', plaats: 'Z' }, contactEmail: 'geen' })
    expect(bad.status).toBe(422)
    expect(Object.keys(bad.data.fields).sort()).toEqual(['contactEmail', 'naam', 'vestiging'])
    expect((await admin('POST', '/api/beheer/dealers', { naam: 'X', merkIds: [99999] })).status).toBe(400)
    expect((await admin('POST', '/api/beheer/merken', { naam: 'ford' })).status).toBe(409)
    expect((await admin('PATCH', `/api/beheer/merken/${mercedes.id}`, { naam: 'FORD' })).status).toBe(409)
    expect((await admin('PATCH', `/api/beheer/merken/${mercedes.id}`, { naam: 'Mercedes-Benz' })).data.name).toBe('Mercedes-Benz')
    expect((await admin('PATCH', '/api/beheer/dealers/99999', { naam: 'X' })).status).toBe(404)
  })

  it('shows that a link cannot be read when the encryption key changed, instead of failing', async () => {
    const saved = process.env.ACCESS_CODE_KEY
    process.env.ACCESS_CODE_KEY = randomBytes(32).toString('base64url')
    try {
      const response = await admin('GET', '/api/beheer/dealers')
      expect(response.status).toBe(200)
      expect(response.data.dealers.every((dealer) => dealer.link === null)).toBe(true)
      // The customer link keeps working: lookups use the hash, not the encrypted value.
      expect((await call(app, 'GET', `/api/boeken/${a.code}`)).status).toBe(200)
    } finally {
      process.env.ACCESS_CODE_KEY = saved
    }
  })
})

describe('cleanup of personal data', () => {
  it('anonymises bookings older than the chosen number of months and keeps the rest', async () => {
    // Now is 1 February 2027: with 6 months, appointments before 1 August 2026 are cleaned up.
    const old = await insertBooking(db, { date: '2026-07-31', startTime: '09:00', locationId: a.location.id, dealerId: a.dealer.id, status: 'goedgekeurd', email: 'oud@voorbeeld.nl', mobile: '0611111111', internalNote: 'notitie' })
    const boundary = await insertBooking(db, { date: '2026-08-01', startTime: '09:00', locationId: a.location.id, dealerId: a.dealer.id, status: 'goedgekeurd' })
    const recent = await insertBooking(db, { date: '2027-01-10', startTime: '09:00', locationId: a.location.id, dealerId: a.dealer.id, status: 'afgewezen' })

    const preview = await admin('GET', '/api/beheer/opruimen?maanden=6')
    expect(preview.data).toEqual({ months: 6, cutoff: '2026-08-01', count: 1 })
    const run = await admin('POST', '/api/beheer/opruimen', { maanden: 6 })
    expect(run.data).toEqual({ months: 6, cutoff: '2026-08-01', count: 1 })

    const [row] = await db.select().from(bookings).where(eq(bookings.id, old.id))
    expect(row).toMatchObject({ date: '2026-07-31', startTime: '09:00:00', status: 'goedgekeurd', locationId: a.location.id, dealerId: a.dealer.id })
    for (const field of ['firstName', 'lastName', 'street', 'postalCode', 'city', 'email', 'mobile', 'licensePlate', 'model', 'customerNote', 'internalNote', 'reason']) {
      expect(row[field], field).toBeNull()
    }
    expect(row.anonymizedAt).not.toBeNull()
    const kept = await db.select().from(bookings).where(eq(bookings.id, boundary.id))
    expect(kept[0].firstName).toBe('Bestaand')
    expect((await db.select().from(bookings).where(eq(bookings.id, recent.id)))[0].firstName).toBe('Bestaand')
    const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, old.id))
    expect(events.map((event) => event.type)).toEqual(['geanonimiseerd'])

    expect((await admin('POST', '/api/beheer/opruimen', { maanden: 6 })).data.count).toBe(0)
    expect((await admin('POST', '/api/beheer/opruimen', { maanden: 1 })).data.count).toBe(1)
    expect((await admin('POST', '/api/beheer/opruimen', { maanden: 0 })).status).toBe(422)

    // Anonymised bookings can no longer receive mails, and still show up in the list.
    expect((await admin('POST', `/api/beheer/boekingen/${old.id}/mail-opnieuw`, { type: 'melding_beheer' })).status).toBe(409)
    expect((await admin('GET', `/api/beheer/boekingen/${old.id}`)).data.anonymizedAt).not.toBeNull()
  })
})

describe('agenda data and dealers with several locations', () => {
  it('sends the brands of each dealer with the month, for the brand filter in the agenda', async () => {
    const skoda = await createBrand(db, 'Škoda')
    await admin('PATCH', `/api/beheer/dealers/${a.dealer.id}`, { naam: 'Broekhuis', merkIds: [ford.id, skoda.id] })
    const month = await admin('GET', '/api/beheer/beschikbaarheid?maand=2027-02')
    const broekhuis = month.data.dealers.find((dealer) => dealer.name === 'Broekhuis')
    expect(broekhuis.brands.map((brand) => brand.name)).toEqual(['Ford', 'Škoda'])
    expect(broekhuis.locations[0]).toMatchObject({ city: 'Aalsmeer', street: 'Stationsweg 10', postalCode: '1431 AA' })
    expect(month.data.dealers.find((dealer) => dealer.name === 'Gomes').brands.map((brand) => brand.name)).toEqual(['Mercedes'])
  })

  it('creates a dealer with several locations at once', async () => {
    const response = await admin('POST', '/api/beheer/dealers', {
      naam: 'Gomes Groep',
      merkIds: [mercedes.id],
      vestigingen: [
        { naam: 'Gomes Almere', straat: 'Stadhuisplein 1', postcode: '1315ra', plaats: 'Almere' },
        { naam: 'Gomes Amsterdam', straat: 'Museumstraat 1', postcode: '1071 XX', plaats: 'Amsterdam', aanwijzingen: 'Ingang aan de achterkant' },
      ],
    })
    expect(response.status).toBe(201)
    expect(response.data.locations.map((location) => [location.name, location.postalCode])).toEqual([
      ['Gomes Almere', '1315 RA'],
      ['Gomes Amsterdam', '1071 XX'],
    ])
    expect(response.data.link).toMatch(/\/datuminplannen\/[A-Za-z0-9_-]{24}$/)
  })

  it('creates nothing when one of the locations is invalid', async () => {
    const before = (await admin('GET', '/api/beheer/dealers')).data.dealers.length
    const response = await admin('POST', '/api/beheer/dealers', {
      naam: 'Half',
      vestigingen: [
        { naam: 'Goed', straat: 'Weg 1', postcode: '1000 AA', plaats: 'Amsterdam' },
        { naam: 'Fout', straat: 'Weg 2', postcode: '12', plaats: 'Amsterdam' },
      ],
    })
    expect(response.status).toBe(422)
    expect((await admin('GET', '/api/beheer/dealers')).data.dealers).toHaveLength(before)
  })
})

describe('address lookup', () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  function fakePdok(docs, { ok = true, fail = false } = {}) {
    const calls = []
    globalThis.fetch = async (url, options) => {
      if (!String(url).startsWith('https://api.pdok.nl/')) return realFetch(url, options)
      calls.push(String(url))
      if (fail) throw new TypeError('fetch failed')
      return new Response(JSON.stringify({ response: { docs } }), { status: ok ? 200 : 500 })
    }
    return calls
  }

  it('fills in street and city from postal code and house number', async () => {
    const calls = fakePdok([{ straatnaam: 'Museumstraat', woonplaatsnaam: 'Amsterdam' }])
    const response = await admin('GET', '/api/beheer/adres?postcode=1071xx&huisnummer=1')
    expect(response.status).toBe(200)
    expect(response.data).toEqual({ street: 'Museumstraat', city: 'Amsterdam', postalCode: '1071 XX', number: '1' })
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]).searchParams.get('q')).toBe('postcode:1071XX and huisnummer:1')
  })

  it('prefers the matching house letter', async () => {
    fakePdok([
      { straatnaam: 'Laan', woonplaatsnaam: 'Utrecht' },
      { straatnaam: 'Laan', woonplaatsnaam: 'Utrecht', huisletter: 'A' },
    ])
    const response = await admin('GET', '/api/beheer/adres?postcode=3511AA&huisnummer=5&toevoeging=a')
    expect(response.data).toMatchObject({ street: 'Laan', number: '5a' })
  })

  it('reports unknown addresses, invalid input and an unreachable service clearly', async () => {
    fakePdok([])
    expect((await admin('GET', '/api/beheer/adres?postcode=1071XX&huisnummer=999')).status).toBe(404)
    expect((await admin('GET', '/api/beheer/adres?postcode=12&huisnummer=1')).status).toBe(422)
    expect((await admin('GET', '/api/beheer/adres?postcode=1071XX&huisnummer=abc')).status).toBe(422)
    fakePdok([], { fail: true })
    const down = await admin('GET', '/api/beheer/adres?postcode=1071XX&huisnummer=1')
    expect(down.status).toBe(503)
    expect(down.data.message).toContain('Vul straat en plaats zelf in')
    fakePdok([], { ok: false })
    expect((await admin('GET', '/api/beheer/adres?postcode=1071XX&huisnummer=1')).status).toBe(503)
  })

  it('requires a session', async () => {
    expect((await call(app, 'GET', '/api/beheer/adres?postcode=1071XX&huisnummer=1')).status).toBe(401)
  })
})
