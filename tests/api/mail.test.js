import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call } from '../helpers/http.js'
import { createBrand, createDealer, createDay, bookingBody } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { sendBookingMail } from '../../server/services/notifications.js'

const { bookings, bookingMails, bookingEvents } = schema
const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close, dealer
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  setMemoryFailure(false)
  const ford = await createBrand(db, 'Ford')
  dealer = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id] })
  await createDay(db, { date: '2027-03-28', locationId: dealer.location.id })
})

describe('mails after booking', () => {
  it('sends a confirmation with calendar file to the customer and a notification to the admin', async () => {
    const result = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ date: '2027-03-28', startTime: '13:15' }) })
    expect(result.status).toBe(201)
    expect(memoryOutbox).toHaveLength(2)

    const customer = memoryOutbox.find((mail) => mail.to === 'delivered@resend.dev')
    expect(customer.subject).toBe('Bevestiging van uw afspraak Elektrisch rijden')
    expect(customer.from).toBe('Evolve Mobility <afspraken@mail.evolvemobility.nl>')
    expect(customer.replyTo).toBe('info@evolvemobility.nl')
    expect(customer.text).toContain('zondag 28 maart 2027')
    expect(customer.attachments).toHaveLength(1)
    expect(customer.attachments[0].filename).toBe('afspraak-elektrisch-rijden.ics')
    expect(customer.attachments[0].content).toContain('DTSTART;TZID=Europe/Amsterdam:20270328T131500')
    expect(customer.attachments[0].content).toContain('DTEND;TZID=Europe/Amsterdam:20270328T143000')

    const [row] = await db.select().from(bookings)
    const admin = memoryOutbox.find((mail) => mail.to === 'info@evolvemobility.nl')
    expect(admin.subject).toBe('Nieuwe reservering te controleren: AB-123-C, 28-03-2027')
    expect(admin.text).toContain('Dealer: Broekhuis')
    expect(admin.text).toContain(`http://localhost:5173/beheer/boekingen/${row.id}`)

    const mails = await db.select().from(bookingMails)
    expect(mails.map((mail) => [mail.type, mail.status, mail.attempts]).sort()).toEqual([
      ['bevestiging_klant', 'verzonden', 1],
      ['melding_beheer', 'verzonden', 1],
    ])
    const events = await db.select().from(bookingEvents)
    expect(events.filter((event) => event.type === 'mail_verzonden')).toHaveLength(2)
    expect(JSON.stringify(events)).not.toContain('delivered@resend.dev')
  })

  it('keeps the booking when mails fail, records the failure and can resend', async () => {
    setMemoryFailure(true)
    const result = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ date: '2027-03-28' }) })
    expect(result.status).toBe(201)
    const [row] = await db.select().from(bookings)
    expect(row.status).toBe('te_controleren')
    let mails = await db.select().from(bookingMails)
    expect(mails.map((mail) => mail.status)).toEqual(['mislukt', 'mislukt'])
    expect(mails.every((mail) => mail.error === 'memory_simulated_failure')).toBe(true)

    setMemoryFailure(false)
    const resend = await sendBookingMail(db, row.id, 'bevestiging_klant')
    expect(resend.ok).toBe(true)
    mails = await db.select().from(bookingMails)
    const customer = mails.find((mail) => mail.type === 'bevestiging_klant')
    expect(customer).toMatchObject({ status: 'verzonden', attempts: 2, error: null })
    expect(customer.sentAt).not.toBeNull()
  })

  it('does not fail the booking when the admin address is missing', async () => {
    const saved = process.env.ADMIN_EMAIL
    delete process.env.ADMIN_EMAIL
    try {
      const result = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ date: '2027-03-28' }) })
      expect(result.status).toBe(201)
      const mails = await db.select().from(bookingMails)
      expect(mails.find((mail) => mail.type === 'melding_beheer')).toMatchObject({ status: 'mislukt', error: 'admin_email_not_set' })
      expect(mails.find((mail) => mail.type === 'bevestiging_klant').status).toBe('verzonden')
    } finally {
      process.env.ADMIN_EMAIL = saved
    }
  })
})
