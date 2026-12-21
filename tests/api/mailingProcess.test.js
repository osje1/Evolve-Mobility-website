// The send logic: time travel through a series, everything that stops a series, concurrency, limits,
// redirection outside production, the cron and the handling of mail service errors.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { emailHash, unsubscribeToken } from '../../server/mailing/crypto.js'
import { processDueMailings } from '../../server/mailing/process.js'
import { DEFAULT_TEMPLATES } from '../../server/mailing/defaults.js'

const { mailingCustomers, mailingSends, mailingSettings, mailingUnsubscribes, bookings } = schema

let clock = new Date('2027-02-01T09:30:00Z') // Monday 1 February 2027, 10:30 in Amsterdam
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
  delete process.env.VERCEL_ENV
  process.env.CRON_SECRET = 'cron-secret-for-tests-0123456789'
  cupra = await createBrand(db, 'Cupra')
  dealer = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  cookie = await login(app)
  await makeTemplatesSendable()
  clearMemoryOutbox()
})
afterEach(() => {
  setMemoryFailure(false)
  delete process.env.VERCEL_ENV
  delete process.env.CRON_SECRET
})

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })
const cron = (secret = process.env.CRON_SECRET) => call(app, 'GET', '/api/mailing/cron', { headers: secret === null ? {} : { authorization: `Bearer ${secret}` } })

// The default templates contain a bracketed sentence that blocks sending: replace it, as Oscar will.
async function makeTemplatesSendable() {
  for (const template of DEFAULT_TEMPLATES) {
    const body = template.body.replace(/\[[^\]]*\]/g, 'Dit aanbod is drie maanden geldig.')
    const { status } = await admin('PUT', `/templates/standaard/${template.step}`, { subject: template.subject, body, buttonText: template.buttonText })
    expect(status).toBe(200)
  }
}

let plateCounter = 0
async function addCustomer(overrides = {}) {
  plateCounter++
  const { status, data } = await admin('POST', '/klanten', {
    dealerId: dealer.dealer.id,
    merkId: cupra.id,
    voornaam: `Klant${plateCounter}`,
    achternaam: 'Test',
    email: `klant${plateCounter}@voorbeeld.nl`,
    kenteken: `CU${String(100 + (plateCounter % 900)).padStart(3, '0')}P`,
    ...overrides,
  })
  expect(status, JSON.stringify(data)).toBe(201)
  return data.customer
}

const customerRow = async (id) => (await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id)))[0]
const status = async (id) => (await admin('GET', `/klanten/${id}`)).data.status
const sendsOf = async (id) => db.select().from(mailingSends).where(eq(mailingSends.customerId, id))

describe('a series in time', () => {
  it('sends the invitation on day 0, reminder 1 on day 7, reminder 2 on day 21 and then nothing', async () => {
    const customer = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl', kenteken: 'CU123P' })
    expect(await status(customer.id)).toBe('nieuw')

    const sent = await admin('POST', '/verzenden', { ids: [customer.id] })
    expect(sent.data).toMatchObject({ queued: 1, run: { sent: 1, redirected: 1, trigger: 'verzenden' } })
    expect(memoryOutbox).toHaveLength(1)
    const invitation = memoryOutbox[0]
    // Outside production: to the admin address with [TEST], never to the customer.
    expect(invitation.to).toBe('info@evolvemobility.nl')
    expect(invitation.subject).toBe('[TEST] Uw gratis training Elektrisch Rijden voor uw Cupra')
    expect(invitation.from).toBe('Evolve Mobility <training@mail.evolvemobility.nl>')
    expect(invitation.replyTo).toBe('info@evolvemobility.nl')
    expect(invitation.text).toContain('Beste Anna,')
    expect(invitation.text).toMatch(/Plan uw training in: http:\/\/localhost:5173\/datuminplannen\/[A-Za-z0-9_-]+/)
    expect(invitation.text).toContain('U ontvangt deze e-mail in opdracht van uw dealer Gomes')
    const token = unsubscribeToken(emailHash('anna@voorbeeld.nl'))
    expect(invitation.headers).toEqual({
      'List-Unsubscribe': `<http://localhost:5173/api/mailing/afmelden/${token}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    })
    expect(invitation.idempotencyKey).toMatch(/^mailing-\d+$/)
    expect(await status(customer.id)).toBe('uitnodiging')
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-08T09:00:00.000Z')

    // A second click on Verzenden queues nothing and sends nothing.
    const again = await admin('POST', '/verzenden', { ids: [customer.id] })
    expect(again.data).toMatchObject({ queued: 0, run: null })
    expect(again.data.skipped).toEqual([{ reason: 'heeft de uitnodiging al gekregen', count: 1 }])

    // Day 6 and the morning of day 7 before 10:00: nothing.
    at('2027-02-07T09:15:00Z')
    expect((await cron()).data.sent).toBe(0)
    at('2027-02-08T08:30:00Z')
    expect((await admin('POST', '/verwerken')).data.sent).toBe(0)

    // Day 7, cron.
    at('2027-02-08T09:15:00Z')
    expect((await cron()).data).toMatchObject({ sent: 1, trigger: 'cron' })
    expect(memoryOutbox.at(-1).subject).toBe('[TEST] Herinnering: plan uw training Elektrisch Rijden voor uw Cupra')
    expect(await status(customer.id)).toBe('herinnering_1')
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-22T09:00:00.000Z')

    // Day 21.
    at('2027-02-22T09:20:00Z')
    expect((await cron()).data.sent).toBe(1)
    expect(memoryOutbox.at(-1).subject).toBe('[TEST] Laatste herinnering: plan uw training Elektrisch Rijden')
    expect(await status(customer.id)).toBe('herinnering_2')
    expect(await customerRow(customer.id)).toMatchObject({ nextStep: null, nextSendAt: null, lastStep: 'herinnering_2' })

    // Never a fourth mail.
    for (const day of ['2027-03-01', '2027-03-08', '2027-04-05']) {
      at(`${day}T09:30:00Z`)
      expect((await cron()).data.sent).toBe(0)
    }
    expect(memoryOutbox).toHaveLength(3)
    expect((await sendsOf(customer.id)).map((send) => [send.step, send.status])).toEqual([
      ['uitnodiging', 'verzonden'],
      ['herinnering_1', 'verzonden'],
      ['herinnering_2', 'verzonden'],
    ])
  })

  it('skips the weekend on the cron and moves weekend reminders to Monday', async () => {
    await admin('PUT', '/instellingen', { reminder1Enabled: true, reminder1Days: 4, reminder2Enabled: true, reminder2Days: 14, sendTime: '10:00', weekdaysOnly: true, dailyLimit: 80, cleanupMonths: 6 })
    at('2027-02-04T09:30:00Z') // Thursday
    const customer = await addCustomer()
    await admin('POST', '/verzenden', { ids: [customer.id] })
    // Thursday + 4 = Monday 8 February (a Monday already); with 3 days it would move from Sunday to Monday.
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-08T09:00:00.000Z')
    at('2027-02-06T09:30:00Z') // Saturday
    expect((await cron()).data).toMatchObject({ sent: 0, stopped: 'weekend' })
  })

  it('applies a changed interval to reminders not yet sent, from the last mail', async () => {
    const customer = await addCustomer()
    await admin('POST', '/verzenden', { ids: [customer.id] })
    const changed = await admin('PUT', '/instellingen', { reminder1Enabled: true, reminder1Days: 3, reminder2Enabled: true, reminder2Days: 10, sendTime: '10:00', weekdaysOnly: true, dailyLimit: 80, cleanupMonths: 6 })
    expect(changed.data.replanned).toBe(1)
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-04T09:00:00.000Z')

    // Reminder 1 switched off: the series continues with reminder 2, counted from the invitation.
    await admin('PUT', '/instellingen', { reminder1Enabled: false, reminder1Days: 3, reminder2Enabled: true, reminder2Days: 10, sendTime: '10:00', weekdaysOnly: true, dailyLimit: 80, cleanupMonths: 6 })
    expect(await customerRow(customer.id)).toMatchObject({ nextStep: 'herinnering_2' })
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-11T09:00:00.000Z')
    at('2027-02-11T09:10:00Z')
    expect((await cron()).data.sent).toBe(1)
    expect(memoryOutbox.at(-1).subject).toContain('Laatste herinnering')
    expect(memoryOutbox).toHaveLength(2)
  })
})

describe('what stops a series', () => {
  async function invited(overrides) {
    const customer = await addCustomer(overrides)
    await admin('POST', '/verzenden', { ids: [customer.id] })
    expect(memoryOutbox).toHaveLength(1)
    at('2027-02-08T09:15:00Z')
    return customer
  }

  it('a booking with the same plate at the same dealer', async () => {
    const customer = await invited({ kenteken: 'CU123P' })
    const booking = await insertBooking(db, { date: '2027-02-20', startTime: '09:00', locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate: 'CU123P', email: 'ander@voorbeeld.nl' })
    expect(await status(customer.id)).toBe('ingepland')
    expect((await cron()).data.sent).toBe(0)
    // A cancelled booking does not count: the series continues.
    await db.update(bookings).set({ status: 'geannuleerd' }).where(eq(bookings.id, booking.id))
    expect(await status(customer.id)).toBe('uitnodiging')
    expect((await cron()).data.sent).toBe(1)
  })

  it('a booking with only the same e-mail address, marked separately', async () => {
    const customer = await invited({ email: 'zelfde@voorbeeld.nl' })
    await insertBooking(db, { date: '2027-02-20', startTime: '09:00', locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate: 'ZZ999Z', email: 'Zelfde@Voorbeeld.nl', status: 'goedgekeurd' })
    const detail = (await admin('GET', `/klanten/${customer.id}`)).data
    expect(detail).toMatchObject({ status: 'ingepland', bookedBy: 'email' })
    expect((await cron()).data.sent).toBe(0)
  })

  it('a rejected booking or one at another dealer does not count', async () => {
    const customer = await invited({ kenteken: 'CU123P' })
    const other = await createDealer(db, { name: 'Ander', brandIds: [cupra.id] })
    await insertBooking(db, { date: '2027-02-20', startTime: '09:00', locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate: 'CU123P', status: 'afgewezen' })
    await insertBooking(db, { date: '2027-02-20', startTime: '10:15', locationId: other.location.id, dealerId: other.dealer.id, licensePlate: 'CU123P' })
    expect(await status(customer.id)).toBe('uitnodiging')
    expect((await cron()).data.sent).toBe(1)
  })

  it('an unsubscribe through the link in the mail', async () => {
    const customer = await invited({ email: 'weg@voorbeeld.nl' })
    const token = unsubscribeToken(emailHash('weg@voorbeeld.nl'))
    expect((await call(app, 'POST', `/api/mailing/afmelden/${token}`, { body: {} })).status).toBe(200)
    expect(await status(customer.id)).toBe('afgemeld')
    expect((await cron()).data.sent).toBe(0)
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(1)
  })

  it('a manual stop, and resuming continues with the next step from the moment of resuming', async () => {
    const customer = await invited()
    await admin('POST', `/klanten/${customer.id}/stoppen`)
    expect(await status(customer.id)).toBe('gestopt')
    expect((await cron()).data.sent).toBe(0)
    await admin('POST', `/klanten/${customer.id}/hervatten`)
    expect(await status(customer.id)).toBe('uitnodiging')
    // The missed reminder is not sent at once: it is planned 7 days after resuming (Monday 8 February).
    expect((await cron()).data.sent).toBe(0)
    expect((await customerRow(customer.id)).nextSendAt.toISOString()).toBe('2027-02-15T09:00:00.000Z')
    at('2027-02-15T09:15:00Z')
    expect((await cron()).data.sent).toBe(1)
  })

  it('the emergency stop, for the cron, Nu verwerken and Verzenden', async () => {
    const customer = await invited()
    const fresh = await addCustomer()
    expect((await admin('POST', '/noodrem', { gepauzeerd: true })).data.paused).toBe(true)
    expect((await cron()).data).toMatchObject({ sent: 0, stopped: 'gepauzeerd' })
    expect((await admin('POST', '/verwerken')).data).toMatchObject({ sent: 0, stopped: 'gepauzeerd' })
    const queued = await admin('POST', '/verzenden', { ids: [fresh.id] })
    expect(queued.data).toMatchObject({ queued: 1, run: { sent: 0, stopped: 'gepauzeerd' } })
    expect(memoryOutbox).toHaveLength(1)
    expect(await status(customer.id)).toBe('uitnodiging')
    expect(await status(fresh.id)).toBe('wachtrij')

    await admin('POST', '/noodrem', { gepauzeerd: false })
    expect((await cron()).data.sent).toBe(2)
  })

  it('a pause or unsubscribe between claiming and sending is seen right before each send', async () => {
    const customers = [await addCustomer(), await addCustomer(), await addCustomer()]
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock })
    let calls = 0
    setMemoryFailure(async () => {
      calls++
      if (calls === 1) await db.update(mailingSettings).set({ paused: true })
      return null
    })
    const run = await processDueMailings(db, { now: clock })
    expect(run).toMatchObject({ sent: 1, stopped: 'gepauzeerd' })
    expect(memoryOutbox).toHaveLength(1)
    // The two that were claimed but not sent are released, not lost.
    expect((await db.select().from(mailingSends)).map((send) => send.status)).toEqual(['verzonden'])

    // Unsubscribe of the other waiting customer while the first of them is being sent.
    await db.update(mailingSettings).set({ paused: false })
    const waiting = customers.filter((customer) => !memoryOutbox[0].text.includes(`Beste ${customer.firstName},`))
    expect(waiting).toHaveLength(2)
    let other = null
    setMemoryFailure(async (message) => {
      if (other) return null
      other = waiting.find((customer) => !message.text.includes(`Beste ${customer.firstName},`))
      await db.insert(mailingUnsubscribes).values({ emailHash: emailHash(other.email), source: 'afmelding' })
      return null
    })
    const run2 = await processDueMailings(db, { now: clock })
    expect(run2).toMatchObject({ sent: 1, skipped: { afgemeld: 1 } })
    expect(memoryOutbox).toHaveLength(2)
    expect(memoryOutbox.some((mail) => mail.text.includes(`Beste ${other.firstName},`))).toBe(false)
    expect(await status(other.id)).toBe('afgemeld')
  })
})

describe('limits', () => {
  it('never sends a mail twice with ten runs at the same time', async () => {
    const created = []
    for (let index = 0; index < 25; index++) created.push(await addCustomer())
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock })
    const keys = []
    setMemoryFailure(async (message) => {
      keys.push(message.idempotencyKey)
      await new Promise((resolve) => setTimeout(resolve, 5))
      return null
    })
    const runs = await Promise.all(Array.from({ length: 10 }, () => processDueMailings(db, { now: clock })))
    expect(runs.reduce((total, run) => total + run.sent, 0)).toBe(25)
    expect(keys).toHaveLength(25)
    expect(new Set(keys).size).toBe(25)
    expect(memoryOutbox).toHaveLength(25)
    const firstNames = memoryOutbox.map((mail) => /Beste (Klant\d+),/.exec(mail.text)[1])
    expect(new Set(firstNames).size).toBe(25)
    const sends = await db.select().from(mailingSends)
    expect(sends).toHaveLength(25)
    expect(sends.every((send) => send.status === 'verzonden')).toBe(true)
  })

  it('respects the daily limit and continues the next day', async () => {
    await admin('PUT', '/instellingen', { reminder1Enabled: true, reminder1Days: 7, reminder2Enabled: true, reminder2Days: 14, sendTime: '10:00', weekdaysOnly: true, dailyLimit: 5, cleanupMonths: 6 })
    const ids = []
    for (let index = 0; index < 8; index++) ids.push((await addCustomer()).id)
    const preview = await admin('POST', '/verzenden/voorbeeld', { ids })
    expect(preview.data).toMatchObject({ eligible: 8, dailyLimit: 5, usedToday: 0, throughput: { days: 2, lastDate: '2027-02-02' } })
    const first = await admin('POST', '/verzenden', { ids })
    expect(first.data).toMatchObject({ queued: 8, run: { sent: 5, stopped: 'dagelijkse_limiet' } })
    expect((await admin('POST', '/verwerken')).data).toMatchObject({ sent: 0, stopped: 'dagelijkse_limiet' })
    at('2027-02-02T09:10:00Z')
    expect((await cron()).data.sent).toBe(3)
    expect(memoryOutbox).toHaveLength(8)
  })

  it('sends at most one mailing mail per address per day', async () => {
    const one = await addCustomer({ email: 'gezin@voorbeeld.nl', kenteken: 'CU111P' })
    const two = await addCustomer({ email: 'gezin@voorbeeld.nl', kenteken: 'CU222P' })
    const run = await admin('POST', '/verzenden', { ids: [one.id, two.id] })
    expect(run.data.run).toMatchObject({ sent: 1, skipped: { adres_vandaag: 1 } })
    at('2027-02-02T09:10:00Z')
    expect((await cron()).data.sent).toBe(1)
    expect(memoryOutbox).toHaveLength(2)
  })

  it('does not send when the template of the brand is still blocked', async () => {
    const customer = await addCustomer()
    await admin('PUT', '/templates/standaard/uitnodiging', { subject: 'Training', body: 'Beste {{aanhef}}, geldig tot [datum].', buttonText: 'Plan uw training in' })
    const refused = await admin('POST', '/verzenden', { ids: [customer.id] })
    expect(refused.status).toBe(422)
    expect(refused.data.message).toContain('[datum]')
    expect(await status(customer.id)).toBe('nieuw')
    // Already queued customers are held back by the claim as well.
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock })
    expect((await admin('POST', '/verwerken')).data).toMatchObject({ sent: 0, skipped: { template: 1 } })
  })
})

describe('environments', () => {
  it('a preview never processes, also not after Verzenden or through the cron', async () => {
    const customer = await addCustomer()
    process.env.VERCEL_ENV = 'preview'
    expect((await cron()).data).toMatchObject({ sent: 0, stopped: 'preview' })
    expect((await admin('POST', '/verwerken')).data).toMatchObject({ sent: 0, stopped: 'preview' })
    const queued = await admin('POST', '/verzenden', { ids: [customer.id] })
    expect(queued.data).toMatchObject({ queued: 1, run: { sent: 0, stopped: 'preview' } })
    expect((await admin('GET', '/overzicht')).data).toMatchObject({ production: false, processingAllowed: false })
    expect(memoryOutbox).toHaveLength(0)
  })

  it('in production the mail goes to the customer, without [TEST]', async () => {
    const customer = await addCustomer({ email: 'echt@voorbeeld.nl' })
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock })
    process.env.VERCEL_ENV = 'production'
    const run = await processDueMailings(db, { now: clock })
    expect(run).toMatchObject({ sent: 1, redirected: 0 })
    expect(memoryOutbox[0]).toMatchObject({ to: 'echt@voorbeeld.nl', subject: 'Uw gratis training Elektrisch Rijden voor uw Cupra' })
    expect((await sendsOf(customer.id))[0].redirected).toBe(false)
  })

  it('the injectable test clock is refused in production', () => {
    process.env.VERCEL_ENV = 'production'
    expect(() => createApp({ now: () => new Date() })).toThrow()
    expect(() => createApp({ extraRoutes: [] })).toThrow()
    expect(() => createApp()).not.toThrow()
  })
})

describe('cron', () => {
  it('refuses a missing or wrong secret, and refuses everything without CRON_SECRET', async () => {
    expect((await cron(null)).status).toBe(401)
    expect((await cron('verkeerd')).status).toBe(401)
    expect((await cron(`${process.env.CRON_SECRET}x`)).status).toBe(401)
    expect((await cron()).status).toBe(200)
    const secret = process.env.CRON_SECRET
    delete process.env.CRON_SECRET
    expect((await cron(secret)).status).toBe(401)
    expect((await cron('undefined')).status).toBe(401)
  })
})

describe('mail service errors', () => {
  async function queued(count) {
    const ids = []
    for (let index = 0; index < count; index++) ids.push((await addCustomer()).id)
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock })
    return ids
  }

  it('no answer: retried later with the same idempotency key, never as a new mail', async () => {
    const [id] = await queued(1)
    setMemoryFailure({ ok: false, error: 'resend_timeout', outcome: 'unknown' })
    expect(await processDueMailings(db, { now: clock })).toMatchObject({ sent: 0, unknown: 1 })
    const [send] = await sendsOf(id)
    expect(send.status).toBe('bezig')
    // Within ten minutes nothing happens, and the customer is not claimed again.
    setMemoryFailure(false)
    expect(await processDueMailings(db, { now: new Date(clock.getTime() + 5 * 60000) })).toMatchObject({ sent: 0 })
    expect(await sendsOf(id)).toHaveLength(1)
    // After ten minutes: the same row, the same key.
    const run = await processDueMailings(db, { now: new Date(clock.getTime() + 11 * 60000) })
    expect(run.sent).toBe(1)
    expect(memoryOutbox).toHaveLength(1)
    expect(memoryOutbox[0].idempotencyKey).toBe(`mailing-${send.id}`)
    expect((await sendsOf(id)).map((row) => row.status)).toEqual(['verzonden'])
  })

  it('no answer for 23 hours: counted as sent ("onbekend"), the series moves on, nothing is sent twice', async () => {
    const [id] = await queued(1)
    setMemoryFailure({ ok: false, error: 'resend_timeout', outcome: 'unknown' })
    await processDueMailings(db, { now: clock })
    // Retries keep failing; the 23 hours count from the first attempt.
    await processDueMailings(db, { now: new Date(clock.getTime() + 60 * 60000) })
    await processDueMailings(db, { now: new Date(clock.getTime() + 22 * 3600000) })
    setMemoryFailure(false)
    await processDueMailings(db, { now: new Date(clock.getTime() + 23 * 3600000 + 60000) })
    expect((await sendsOf(id)).map((row) => row.status)).toEqual(['onbekend'])
    expect(await customerRow(id)).toMatchObject({ lastStep: 'uitnodiging', nextStep: 'herinnering_1' })
    expect(memoryOutbox).toHaveLength(0)
  })

  it('a server error (5xx) counts as no answer and stops the run', async () => {
    const ids = await queued(3)
    setMemoryFailure({ ok: false, error: 'resend_http_500', status: 500, outcome: 'unknown' })
    const run = await processDueMailings(db, { now: clock })
    expect(run).toMatchObject({ sent: 0, unknown: 1, stopped: 'mailservice' })
    const rows = await db.select().from(mailingSends)
    expect(rows.map((row) => row.status)).toEqual(['bezig'])
    for (const id of ids) expect(await status(id)).toBe('wachtrij')
  })

  it('a refused API key stops the run, releases the rest and keeps a retry "bezig"', async () => {
    const [first] = await queued(1)
    setMemoryFailure({ ok: false, error: 'resend_timeout', outcome: 'unknown' })
    await processDueMailings(db, { now: clock })
    await queued(2)
    setMemoryFailure({ ok: false, error: 'resend_http_401', status: 401, outcome: 'refused' })
    const run = await processDueMailings(db, { now: new Date(clock.getTime() + 11 * 60000) })
    expect(run).toMatchObject({ sent: 0, stopped: 'mailservice', error: 'resend_http_401' })
    // The retry of the first customer stays "bezig" (its first attempt may have arrived); nothing else is held.
    expect((await sendsOf(first)).map((row) => row.status)).toEqual(['bezig'])
    expect((await db.select().from(mailingSends)).filter((row) => row.status === 'bezig')).toHaveLength(1)

    setMemoryFailure(false)
    const later = await processDueMailings(db, { now: new Date(clock.getTime() + 30 * 60000) })
    expect(later.sent).toBe(3)
    expect(memoryOutbox).toHaveLength(3)
  })

  it('a refused address (422) makes that customer "E-mail onbruikbaar" without failing the run', async () => {
    const ids = await queued(3)
    let calls = 0
    setMemoryFailure(() => (++calls === 1 ? { ok: false, error: 'resend_http_422_validation_error', status: 422, outcome: 'refused' } : null))
    const run = await processDueMailings(db, { now: clock })
    expect(run).toMatchObject({ sent: 2, unusable: 1, stopped: null })
    const statuses = await Promise.all(ids.map(status))
    expect(statuses.filter((value) => value === 'onbruikbaar')).toHaveLength(1)
    expect(statuses.filter((value) => value === 'uitnodiging')).toHaveLength(2)
  })

  it('three refusals in a row stop the run and undo the "onbruikbaar" marks', async () => {
    const ids = await queued(5)
    setMemoryFailure({ ok: false, error: 'resend_http_422_validation_error', status: 422, outcome: 'refused' })
    const run = await processDueMailings(db, { now: clock })
    expect(run).toMatchObject({ sent: 0, stopped: 'mailservice' })
    const statuses = await Promise.all(ids.map(status))
    expect(statuses.every((value) => value === 'wachtrij')).toBe(true)
    setMemoryFailure(false)
    expect((await processDueMailings(db, { now: clock })).sent).toBe(5)
  })

  it('one failing customer never fails the whole run', async () => {
    const ids = await queued(4)
    let calls = 0
    setMemoryFailure(() => (++calls === 2 ? { ok: false, error: 'resend_http_400_validation_error', status: 400, outcome: 'refused' } : null))
    const run = await processDueMailings(db, { now: clock })
    // The failed customer is not tried again in the same run.
    expect(run).toMatchObject({ sent: 3, failed: 1, stopped: null })
    // It is tried again in a later run.
    expect((await processDueMailings(db, { now: clock })).sent).toBe(1)
    expect(memoryOutbox).toHaveLength(4)
    expect(ids).toHaveLength(4)
  })
})
