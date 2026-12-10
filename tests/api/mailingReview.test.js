// A booking with a plate from the dealer's mailing list is approved at once; any other plate waits under
// "Te controleren", which says the plate is not on the list.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { bookingBody, createBrand, createDay, createDealer, createMailingCustomer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox } from '../../server/mail/mailer.js'

const { bookings, bookingEvents } = schema
const app = createApp({ now: () => new Date('2027-02-01T09:30:00Z') })
let db, close, cookie, cupra, gomes, broekhuis
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  cupra = await createBrand(db, 'Cupra')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  broekhuis = await createDealer(db, { name: 'Broekhuis', brandIds: [cupra.id] })
  await createDay(db, { date: '2027-02-10', locationId: gomes.location.id })
  cookie = await login(app)
  clearMemoryOutbox()
})

const book = (dealer, overrides) => call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody(overrides) })

describe('booking with a plate from the mailing list', () => {
  it('is approved at once, without the check sentence, and does not show in Te controleren', async () => {
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P' })
    // Another name than on the list does not matter: the plate decides.
    const result = await book(gomes, { licensePlate: 'cu-123-p', firstName: 'Klaas', startTime: '09:00' })
    expect(result.status).toBe(201)
    const [row] = await db.select().from(bookings)
    expect(row.status).toBe('goedgekeurd')
    expect(row.checkedAt).not.toBeNull()
    const events = await db.select().from(bookingEvents)
    expect(events.find((event) => event.type === 'goedgekeurd')).toMatchObject({ actor: 'systeem', details: { reden: 'kenteken_in_mailinglijst' } })

    const customerMail = memoryOutbox.find((mail) => mail.to === 'delivered@resend.dev')
    expect(customerMail.text).not.toContain('Wij controleren uw kenteken')
    const adminMail = memoryOutbox.find((mail) => mail.to === 'info@evolvemobility.nl')
    expect(adminMail.subject).toBe('Nieuwe reservering (automatisch goedgekeurd): CU-123-P, 10-02-2027')
    expect(adminMail.text).toContain('Kenteken staat in de mailinglijst van Gomes.')

    const { data } = await call(app, 'GET', '/api/beheer/te-controleren', { cookie })
    expect(data.total).toBe(0)
    const detail = await call(app, 'GET', `/api/beheer/boekingen/${row.id}`, { cookie })
    expect(detail.data.events.map((event) => event.type)).toContain('goedgekeurd')
  })

  it('waits for a check with another plate, a plate of another dealer, or a customer under Recent verwijderd', async () => {
    await createMailingCustomer(db, { dealerId: broekhuis.dealer.id, brandId: cupra.id, email: 'b@voorbeeld.nl', licensePlate: 'CU123P' })
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'weg@voorbeeld.nl', licensePlate: 'CU456P', deletedAt: new Date('2027-01-30T10:00:00Z') })
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'c@voorbeeld.nl', licensePlate: 'CU789P' })
    expect((await book(gomes, { licensePlate: 'ZZ111Z', startTime: '09:00' })).status).toBe(201)
    expect((await book(gomes, { licensePlate: 'CU123P', startTime: '10:15' })).status).toBe(201)
    expect((await book(gomes, { licensePlate: 'CU456P', startTime: '13:15' })).status).toBe(201)
    const rows = await db.select().from(bookings)
    expect(rows.map((row) => row.status)).toEqual(['te_controleren', 'te_controleren', 'te_controleren'])
    const customerMail = memoryOutbox.find((mail) => mail.to === 'delivered@resend.dev')
    expect(customerMail.text).toContain('Wij controleren uw kenteken')
    expect(memoryOutbox.find((mail) => mail.to === 'info@evolvemobility.nl').subject).toMatch(/^Nieuwe reservering te controleren:/)

    const { data } = await call(app, 'GET', '/api/beheer/te-controleren', { cookie })
    expect(data.total).toBe(3)
    for (const booking of data.groups.flatMap((group) => group.bookings)) expect(booking.mailing).toEqual({ found: false })
  })

  it('shows nothing about a list for a dealer without a mailing list', async () => {
    const other = await insertBooking(db, { date: '2027-02-11', startTime: '09:00', locationId: broekhuis.location.id, dealerId: broekhuis.dealer.id, licensePlate: 'CU123P', email: 'z@voorbeeld.nl' })
    const { data } = await call(app, 'GET', '/api/beheer/te-controleren', { cookie })
    const booking = data.groups.flatMap((group) => group.bookings).find((item) => item.id === other.id)
    expect(booking.mailing).toBeNull()
  })
})
