// Verzonden: every mail to a customer of the last month, stored exactly as sent. Mail goes to memory.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { bookingBody, createBrand, createDay, createDealer } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { DEFAULT_TEMPLATES } from '../../server/mailing/defaults.js'

const { sentMails, mailingCustomers } = schema

let clock = new Date('2027-02-01T09:30:00Z')
const app = createApp({ now: () => clock })
const at = (value) => {
  clock = new Date(value)
}

let db, close, cookie, cupra, dealer
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  at('2027-02-01T09:30:00Z')
  await truncateAll(db)
  setMemoryFailure(false)
  cupra = await createBrand(db, 'Cupra')
  dealer = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  cookie = await login(app)
  for (const template of DEFAULT_TEMPLATES) {
    const body = template.body.replace(/\[[^\]]*\]/g, 'Dit aanbod is drie maanden geldig.')
    await admin('PUT', `/templates/standaard/${template.step}`, { subject: template.subject, body, buttonText: template.buttonText })
  }
  clearMemoryOutbox()
})
afterEach(() => setMemoryFailure(false))

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })

async function addCustomer(overrides = {}) {
  const { data } = await admin('POST', '/klanten', { dealerId: dealer.dealer.id, merkId: cupra.id, voornaam: 'Anna', achternaam: 'Jansen', email: 'anna@voorbeeld.nl', kenteken: 'CU123P', ...overrides })
  return data.customer
}

const html = (id) => call(app, 'GET', `/api/beheer/mailing/verzonden/${id}/html`, { cookie })
const BASE = '<base target="_blank">'

function fakeMail(overrides = {}) {
  return {
    kind: 'uitnodiging',
    status: 'verzonden',
    recipientEmail: 'iemand@voorbeeld.nl',
    recipientName: 'Iemand',
    sender: 'Evolve Mobility <training@mail.evolvemobility.nl>',
    subject: 'Onderwerp',
    html: '<html><head></head><body>Hallo</body></html>',
    text: 'Hallo',
    sentAt: clock,
    ...overrides,
  }
}

describe('Verzonden', () => {
  it('shows a mailing mail exactly as it was sent', async () => {
    const anna = await addCustomer()
    await admin('POST', '/verzenden', { ids: [anna.id] })
    expect(memoryOutbox).toHaveLength(1)
    const sent = memoryOutbox[0]

    const list = (await admin('GET', '/verzonden')).data
    expect(list).toMatchObject({ total: 1, hasMore: false })
    expect(list.mails[0]).toMatchObject({
      kind: 'uitnodiging',
      kindLabel: 'Uitnodiging',
      status: 'verzonden',
      recipientName: 'Anna Jansen',
      recipientEmail: 'anna@voorbeeld.nl',
      subject: sent.subject,
      redirected: true,
      rebuilt: false,
      customerId: anna.id,
    })
    expect(list.mails[0].sentAt).toBe('2027-02-01T09:30:00.000Z')

    const detail = (await admin('GET', `/verzonden/${list.mails[0].id}`)).data
    expect(detail).toMatchObject({ sender: sent.from, replyTo: 'info@evolvemobility.nl', text: sent.text, mailingCustomer: { id: anna.id, stopReason: null } })
    const page = await html(detail.id)
    expect(page.status).toBe(200)
    expect(page.data.replace(BASE, '')).toBe(sent.html)
    expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(page.headers.get('content-security-policy')).toContain('sandbox')
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(page.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(page.headers.get('cache-control')).toBe('no-store')

    // Only with a session.
    for (const path of ['/verzonden', `/verzonden/${detail.id}`, `/verzonden/${detail.id}/html`]) {
      expect((await call(app, 'GET', `/api/beheer/mailing${path}`)).status).toBe(401)
    }
  })

  it('records a refused mail as failed, with the reason', async () => {
    const anna = await addCustomer()
    setMemoryFailure({ ok: false, error: 'resend_http_422_validation_error', status: 422, outcome: 'refused' })
    await admin('POST', '/verzenden', { ids: [anna.id] })
    const [mail] = (await admin('GET', '/verzonden?status=mislukt')).data.mails
    expect(mail).toMatchObject({ status: 'mislukt', statusLabel: 'Mislukt', recipientEmail: 'anna@voorbeeld.nl' })
    expect((await admin('GET', `/verzonden/${mail.id}`)).data.error).toBe('resend_http_422_validation_error')
    expect((await admin('GET', '/verzonden?status=verzonden')).data.total).toBe(0)
  })

  it('keeps the booking mails to the customer, not the notification to the admin', async () => {
    const anna = await addCustomer({ kenteken: 'AB123C' })
    await createDay(db, { date: '2027-02-10', locationId: dealer.location.id })
    const booked = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ firstName: 'Anna', lastName: 'Jansen', email: 'anna@voorbeeld.nl' }) })
    expect(booked.status).toBe(201)
    const confirmation = memoryOutbox.find((mail) => mail.to === 'anna@voorbeeld.nl')
    const list = (await admin('GET', '/verzonden')).data
    expect(list.mails.map((mail) => mail.kind)).toEqual(['bevestiging_klant'])
    const detail = (await admin('GET', `/verzonden/${list.mails[0].id}`)).data
    expect(detail).toMatchObject({ subject: confirmation.subject, text: confirmation.text, attachments: ['afspraak-elektrisch-rijden.ics'], recipientName: 'Anna Jansen', redirected: false })
    expect((await html(detail.id)).data.replace(BASE, '')).toBe(confirmation.html)
    // The mailing customer with the same plate is linked, so Stop uitnodigingen works from here.
    expect(detail.mailingCustomer).toMatchObject({ id: anna.id })
    expect(detail.bookingId).toBeGreaterThan(0)
    expect((await admin('POST', `/klanten/${anna.id}/stoppen`, {})).status).toBe(200)
    expect((await admin('GET', `/verzonden/${detail.id}`)).data.mailingCustomer).toMatchObject({ stopReason: 'handmatig', stoppedBy: 'beheer' })

    // A cancellation by the admin is kept as well.
    const cancelled = await call(app, 'POST', `/api/beheer/boekingen/${detail.bookingId}/annuleren`, { body: { toelichting: 'Op verzoek van de klant' }, cookie })
    expect(cancelled.status).toBe(200)
    const kinds = (await admin('GET', '/verzonden')).data.mails.map((mail) => mail.kind)
    expect(kinds).toEqual(['annulering', 'bevestiging_klant'])
  })

  it('searches on name, e-mail and subject, filters on kind and status, and pages per 50', async () => {
    const rows = Array.from({ length: 55 }, (_, index) =>
      fakeMail({ recipientName: `Klant ${index}`, recipientEmail: `klant${index}@voorbeeld.nl`, subject: index === 7 ? 'Bijzonder onderwerp' : 'Onderwerp', sentAt: new Date(clock.getTime() - index * 60000) }),
    )
    rows[3] = { ...rows[3], kind: 'annulering', status: 'mislukt' }
    await db.insert(sentMails).values(rows)
    const first = (await admin('GET', '/verzonden')).data
    expect(first).toMatchObject({ total: 55, hasMore: true })
    expect(first.mails).toHaveLength(50)
    expect(first.mails[0].recipientName).toBe('Klant 0') // newest first
    const second = (await admin('GET', '/verzonden?offset=50')).data
    expect(second).toMatchObject({ total: 55, hasMore: false })
    expect(second.mails.map((mail) => mail.recipientName)).toEqual(['Klant 50', 'Klant 51', 'Klant 52', 'Klant 53', 'Klant 54'])
    expect((await admin('GET', '/verzonden?zoek=klant12%40')).data.mails.map((mail) => mail.recipientName)).toEqual(['Klant 12'])
    expect((await admin('GET', '/verzonden?zoek=Klant%2054')).data.total).toBe(1)
    expect((await admin('GET', '/verzonden?zoek=bijzonder')).data.mails.map((mail) => mail.recipientName)).toEqual(['Klant 7'])
    expect((await admin('GET', '/verzonden?soort=annulering')).data.mails.map((mail) => mail.recipientName)).toEqual(['Klant 3'])
    expect((await admin('GET', '/verzonden?status=mislukt&soort=annulering')).data.total).toBe(1)
    expect((await admin('GET', '/verzonden?status=mislukt&soort=uitnodiging')).data.total).toBe(0)
  })

  it('removes mails older than a month, on opening Verzonden and with the daily cron', async () => {
    const day = 86400000
    await db.insert(sentMails).values([
      fakeMail({ subject: 'Oud', sentAt: new Date(clock.getTime() - 32 * day) }),
      fakeMail({ subject: 'Recent', sentAt: new Date(clock.getTime() - 27 * day) }),
    ])
    const [old] = await db.select().from(sentMails).where(eq(sentMails.subject, 'Oud'))
    expect((await admin('GET', `/verzonden/${old.id}`)).status).toBe(404)
    expect((await admin('GET', '/verzonden')).data.mails.map((mail) => mail.subject)).toEqual(['Recent'])
    expect((await db.select().from(sentMails)).map((mail) => mail.subject)).toEqual(['Recent'])

    at('2027-03-02T09:30:00Z')
    process.env.CRON_SECRET = 'cron-secret-for-tests-0123456789'
    try {
      await call(app, 'GET', '/api/mailing/cron', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
    } finally {
      delete process.env.CRON_SECRET
    }
    expect(await db.select().from(sentMails)).toHaveLength(0)
  })

  it('rebuilds mailing mails sent before Verzonden existed, identical to what was sent, and never invents others', async () => {
    const anna = await addCustomer()
    await admin('POST', '/verzenden', { ids: [anna.id] })
    const sent = memoryOutbox[0]
    // As before the go-live: the mail is in the send log, but not in Verzonden.
    await db.delete(sentMails)
    const [mail] = (await admin('GET', '/verzonden')).data.mails
    expect(mail).toMatchObject({ rebuilt: true, subject: sent.subject, recipientEmail: 'anna@voorbeeld.nl', redirected: true })
    expect((await html(mail.id)).data.replace(BASE, '')).toBe(sent.html)
    expect((await admin('GET', `/verzonden/${mail.id}`)).data.text).toBe(sent.text)
    // Opening again adds nothing; a send older than a month is not rebuilt; booking mails never are.
    expect((await admin('GET', '/verzonden')).data.total).toBe(1)
    await db.delete(sentMails)
    at('2027-03-05T09:30:00Z')
    // An admin session lasts 30 days: log in again after the jump in time.
    cookie = await login(app)
    expect((await admin('GET', '/verzonden')).data.total).toBe(0)
  })

  it('goes together with the customer or the booking', async () => {
    const anna = await addCustomer()
    await admin('POST', '/verzenden', { ids: [anna.id] })
    expect(await db.select().from(sentMails)).toHaveLength(1)
    await db.delete(mailingCustomers).where(eq(mailingCustomers.id, anna.id))
    expect(await db.select().from(sentMails)).toHaveLength(0)
  })
})
