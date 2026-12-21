// Stop uitnodigingen and Hervat uitnodigingen (per customer and in bulk), the unsubscribe link (its effect and
// whether it can be abused) and the send preview. Mail goes to memory; nothing reaches a real address.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { bookingBody, createBrand, createDay, createDealer } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { emailHash, unsubscribeToken } from '../../server/mailing/crypto.js'
import { unsubscribeHash } from '../../server/mailing/unsubscribe.js'
import { DEFAULT_TEMPLATES } from '../../server/mailing/defaults.js'

const { mailingCustomers, mailingUnsubscribes } = schema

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
  process.env.CRON_SECRET = 'cron-secret-for-tests-0123456789'
  cupra = await createBrand(db, 'Cupra')
  dealer = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  cookie = await login(app)
  for (const template of DEFAULT_TEMPLATES) {
    const body = template.body.replace(/\[[^\]]*\]/g, 'Dit aanbod is drie maanden geldig.')
    expect((await admin('PUT', `/templates/standaard/${template.step}`, { subject: template.subject, body, buttonText: template.buttonText })).status).toBe(200)
  }
  clearMemoryOutbox()
})
afterEach(() => {
  setMemoryFailure(false)
  delete process.env.CRON_SECRET
})

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })
const cron = () => call(app, 'GET', '/api/mailing/cron', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
const row = async (id) => (await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id)))[0]
const detail = async (id) => (await admin('GET', `/klanten/${id}`)).data

let plate = 0
async function addCustomer(overrides = {}) {
  plate++
  const { status, data } = await admin('POST', '/klanten', {
    dealerId: dealer.dealer.id,
    merkId: cupra.id,
    voornaam: `Klant${plate}`,
    achternaam: 'Test',
    email: `klant${plate}@voorbeeld.nl`,
    kenteken: `CU${String(100 + plate).padStart(3, '0')}P`,
    ...overrides,
  })
  expect(status, JSON.stringify(data)).toBe(201)
  return data.customer
}

async function invite(...customers) {
  const { data } = await admin('POST', '/verzenden', { ids: customers.map((customer) => customer.id) })
  expect(data.run.sent).toBe(customers.length)
}

const mailsTo = (customer) => memoryOutbox.filter((mail) => mail.text.includes(`Beste ${customer.firstName},`))

describe('Stop uitnodigingen', () => {
  it('stops invitations and reminders, also the automatic ones, in bulk and per customer', async () => {
    const anna = await addCustomer({ voornaam: 'Anna' })
    const bert = await addCustomer({ voornaam: 'Bert' })
    const cees = await addCustomer({ voornaam: 'Cees' })
    await invite(anna, bert, cees)

    at('2027-02-03T09:30:00Z')
    const stopped = await admin('POST', '/klanten/stoppen', { ids: [anna.id, bert.id] })
    expect(stopped.data).toEqual({ stopped: 2, alreadyStopped: 0, unsubscribed: 0 })
    expect(await row(anna.id)).toMatchObject({ stopReason: 'handmatig', stoppedBy: 'beheer', nextStep: null, nextSendAt: null, lastStep: 'uitnodiging' })
    expect((await row(anna.id)).stoppedAt.toISOString()).toBe('2027-02-03T09:30:00.000Z')
    // Stopping again changes nothing.
    expect((await admin('POST', '/klanten/stoppen', { ids: [anna.id] })).data).toEqual({ stopped: 0, alreadyStopped: 1, unsubscribed: 0 })

    // Day 7 (cron) and later: only Cees gets reminders.
    for (const day of ['2027-02-08', '2027-02-22', '2027-03-08']) {
      at(`${day}T09:15:00Z`)
      await cron()
    }
    // An admin session lasts 30 days: log in again after the jump in time.
    cookie = await login(app)
    expect(mailsTo(anna)).toHaveLength(1)
    expect(mailsTo(bert)).toHaveLength(1)
    expect(mailsTo(cees)).toHaveLength(3)
    expect(await detail(anna.id)).toMatchObject({ status: 'gestopt', invitationsStopped: true, stoppedBy: 'beheer' })

    // Also with the button per customer (same status).
    const dirk = await addCustomer({ voornaam: 'Dirk' })
    expect((await admin('POST', `/klanten/${dirk.id}/stoppen`, {})).data).toMatchObject({ status: 'gestopt', stopReason: 'handmatig', stoppedBy: 'beheer' })
  })

  it('withdraws a mail that was already waiting or claimed when the invitations are stopped', async () => {
    const anna = await addCustomer({ voornaam: 'Anna' })
    const bert = await addCustomer({ voornaam: 'Bert' })
    await invite(anna, bert)
    // Both reminders are due in the same run. While the first goes out, the second customer is stopped:
    // the check right before sending withdraws that mail.
    at('2027-02-08T09:15:00Z')
    const first = await row(anna.id)
    const second = first.nextSendAt <= (await row(bert.id)).nextSendAt ? bert : anna
    let once = false
    setMemoryFailure(async () => {
      if (!once) {
        once = true
        await admin('POST', '/klanten/stoppen', { ids: [second.id] })
      }
      return null
    })
    const run = await admin('POST', '/verwerken')
    expect(run.data).toMatchObject({ sent: 1, skipped: { gestopt: 1 } })
    expect(mailsTo(second)).toHaveLength(1)

    // A customer in the queue (invitation waiting) who is stopped gets nothing either.
    const cees = await addCustomer({ voornaam: 'Cees' })
    await db.update(mailingCustomers).set({ nextStep: 'uitnodiging', nextSendAt: clock }).where(eq(mailingCustomers.id, cees.id))
    expect((await admin('GET', `/klanten/${cees.id}`)).data.status).toBe('wachtrij')
    await admin('POST', '/klanten/stoppen', { filters: { zoek: 'Cees' } })
    setMemoryFailure(false)
    expect((await admin('POST', '/verwerken')).data.sent).toBe(0)
    expect(mailsTo(cees)).toHaveLength(0)
  })

  it('still sends the booking confirmation when a stopped customer books', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl', kenteken: 'CU123P' })
    await invite(anna)
    await admin('POST', '/klanten/stoppen', { ids: [anna.id] })
    await createDay(db, { date: '2027-02-10', locationId: dealer.location.id })
    clearMemoryOutbox()
    const booked = await call(app, 'POST', `/api/boeken/${dealer.code}/boekingen`, { body: bookingBody({ firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'cu-123-p' }) })
    expect(booked.status).toBe(201)
    const confirmation = memoryOutbox.find((mail) => mail.to === 'anna@voorbeeld.nl')
    expect(confirmation.subject).toMatch(/afspraak/i)
    expect(confirmation.attachments.map((item) => item.filename)).toEqual(['afspraak-elektrisch-rijden.ics'])
    // The list shows that she booked, and that her invitations were stopped (with the date).
    expect(await detail(anna.id)).toMatchObject({ status: 'ingepland', invitationsStopped: true, stoppedBy: 'beheer' })
  })

  it('filters on active and stopped invitations, and shows who stopped them', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl' })
    const bert = await addCustomer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl' })
    const cees = await addCustomer({ voornaam: 'Cees', email: 'cees@voorbeeld.nl' })
    const dirk = await addCustomer({ voornaam: 'Dirk', email: 'dirk@voorbeeld.nl' })
    await admin('POST', '/klanten/stoppen', { ids: [anna.id] })
    await unsubscribeHash(db, emailHash('bert@voorbeeld.nl'), 'afmelding', clock)
    await db.update(mailingCustomers).set({ stopReason: 'onbruikbaar', stoppedBy: 'systeem', stoppedAt: clock }).where(eq(mailingCustomers.id, dirk.id))

    const stopped = (await admin('GET', '/klanten?uitnodigingen=gestopt&limit=50')).data
    expect(stopped.customers.map((customer) => [customer.firstName, customer.stoppedBy]).sort()).toEqual([
      ['Anna', 'beheer'],
      ['Bert', 'klant'],
    ])
    expect(stopped.total).toBe(2)
    const active = (await admin('GET', '/klanten?uitnodigingen=actief&limit=50')).data
    expect(active.customers.map((customer) => customer.firstName)).toEqual(['Cees'])
    expect(cees.id).toBe(active.customers[0].id)
    // "E-mail onbruikbaar" is its own status, outside both.
    expect((await admin('GET', '/klanten?status=onbruikbaar&limit=50')).data.customers.map((customer) => customer.firstName)).toEqual(['Dirk'])
  })
})

describe('Hervat uitnodigingen', () => {
  it('continues from the moment of resuming: missed reminders are never sent at once', async () => {
    const anna = await addCustomer({ voornaam: 'Anna' })
    const nieuw = await addCustomer({ voornaam: 'Nina' })
    await invite(anna)
    at('2027-02-02T09:30:00Z')
    await admin('POST', '/klanten/stoppen', { ids: [anna.id, nieuw.id] })

    // Reminder 1 would have gone on 8 February, reminder 2 on 22 February. Resumed on Wednesday 17 February.
    at('2027-02-17T13:00:00Z')
    expect((await admin('POST', '/klanten/hervatten/voorbeeld', { ids: [anna.id, nieuw.id] })).data).toEqual({ total: 2, resumable: 2, selfUnsubscribed: 0, notStopped: 0 })
    const resumed = await admin('POST', '/klanten/hervatten', { ids: [anna.id, nieuw.id] })
    expect(resumed.data).toEqual({ resumed: 2, skippedSelfUnsubscribed: 0, notStopped: 0 })
    expect(await row(anna.id)).toMatchObject({ stopReason: null, stoppedBy: null, stoppedAt: null, nextStep: 'herinnering_1' })
    expect((await row(anna.id)).nextSendAt.toISOString()).toBe('2027-02-24T09:00:00.000Z')
    // Never invited: back to Nieuw, nothing planned.
    expect(await detail(nieuw.id)).toMatchObject({ status: 'nieuw', nextStep: null })

    expect((await cron()).data.sent).toBe(0)
    expect((await admin('POST', '/verwerken')).data.sent).toBe(0)
    at('2027-02-23T09:30:00Z')
    expect((await cron()).data.sent).toBe(0)
    at('2027-02-24T09:15:00Z')
    expect((await cron()).data.sent).toBe(1)
    expect(memoryOutbox.at(-1).subject).toContain('Herinnering: plan uw training')
    expect(mailsTo(anna)).toHaveLength(2)
    expect((await row(anna.id)).nextSendAt.toISOString()).toBe('2027-03-10T09:00:00.000Z')
  })

  it('a customer who unsubscribed is only resumed after confirming that the customer asked for it', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl' })
    const bert = await addCustomer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl' })
    await invite(anna, bert)
    const token = unsubscribeToken(emailHash('anna@voorbeeld.nl'))
    expect((await call(app, 'POST', `/api/mailing/afmelden/${token}`, { body: {} })).status).toBe(200)
    await unsubscribeHash(db, emailHash('bert@voorbeeld.nl'), 'klacht', clock)
    expect(await detail(anna.id)).toMatchObject({ status: 'afgemeld', stopReason: 'afgemeld', stoppedBy: 'klant', unsubscribedAddress: true })
    expect(await detail(bert.id)).toMatchObject({ stopReason: 'klacht', stoppedBy: 'klant' })

    // Without the confirmation: refused per customer, skipped in bulk. Nothing changes.
    const single = await admin('POST', `/klanten/${anna.id}/hervatten`, {})
    expect(single.status).toBe(409)
    expect(single.data.error).toBe('bevestiging_nodig')
    expect((await admin('POST', '/klanten/hervatten/voorbeeld', { ids: [anna.id, bert.id] })).data).toMatchObject({ resumable: 0, selfUnsubscribed: 2 })
    expect((await admin('POST', '/klanten/hervatten', { ids: [anna.id, bert.id] })).data).toEqual({ resumed: 0, skippedSelfUnsubscribed: 2, notStopped: 0 })
    expect((await admin('POST', '/klanten/hervatten', { ids: [anna.id], bevestigAfmelding: false })).data.resumed).toBe(0)
    expect(await row(anna.id)).toMatchObject({ stopReason: 'afgemeld' })
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(2)

    // With it: resumed, the address leaves the unsubscribe list, the series continues from now.
    at('2027-02-10T09:30:00Z')
    const confirmed = await admin('POST', `/klanten/${anna.id}/hervatten`, { bevestigAfmelding: true })
    expect(confirmed.status).toBe(200)
    expect(confirmed.data).toMatchObject({ status: 'uitnodiging', stopReason: null, unsubscribedAddress: false, nextStep: 'herinnering_1' })
    expect((await row(anna.id)).nextSendAt.toISOString()).toBe('2027-02-17T09:00:00.000Z')
    expect((await db.select().from(mailingUnsubscribes)).map((item) => item.source)).toEqual(['klacht'])
    expect((await admin('POST', '/klanten/hervatten', { ids: [bert.id], bevestigAfmelding: true })).data.resumed).toBe(1)
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(0)
  })
})

describe('the unsubscribe link', () => {
  it('confirms, stops every row of the address, and no invitation or reminder follows', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl' })
    const other = await createDealer(db, { name: 'Ander', brandIds: [cupra.id] })
    const annaElsewhere = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl', dealerId: other.dealer.id })
    const bert = await addCustomer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl' })
    await invite(anna, bert)
    const token = unsubscribeToken(emailHash('anna@voorbeeld.nl'))

    // Opening the page changes nothing (mail scanners open links).
    expect((await call(app, 'GET', `/api/mailing/afmelden/${token}`)).data).toEqual({ valid: true, unsubscribed: false })
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(0)

    const done = await call(app, 'POST', `/api/mailing/afmelden/${token}`, { body: {} })
    expect(done).toMatchObject({ status: 200, data: { unsubscribed: true } })
    expect((await call(app, 'GET', `/api/mailing/afmelden/${token}`)).data).toEqual({ valid: true, unsubscribed: true })
    for (const customer of [anna, annaElsewhere]) expect(await row(customer.id)).toMatchObject({ stopReason: 'afgemeld', stoppedBy: 'klant', nextStep: null })
    // The never invited row at the other dealer cannot be invited any more.
    const send = await admin('POST', '/verzenden/voorbeeld', { ids: [annaElsewhere.id] })
    expect(send.data).toMatchObject({ eligible: 0, stoppedSkipped: 1 })

    for (const day of ['2027-02-08', '2027-02-22']) {
      at(`${day}T09:15:00Z`)
      await cron()
    }
    expect(mailsTo(anna)).toHaveLength(1)
    expect(mailsTo(bert)).toHaveLength(3)
    // The one-click header of mail programs works the same (form encoded body).
    const bertToken = unsubscribeToken(emailHash('bert@voorbeeld.nl'))
    const oneClick = await call(app, 'POST', `/api/mailing/afmelden/${bertToken}`, { rawBody: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: null } })
    expect(oneClick.status).toBe(200)
    expect(await row(bert.id)).toMatchObject({ stopReason: 'afgemeld' })
  })

  it('cannot be used to unsubscribe someone else', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl' })
    const bert = await addCustomer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl' })
    const annaToken = unsubscribeToken(emailHash('anna@voorbeeld.nl'))
    const [hashPart, signature] = annaToken.split('.')
    const bertHashPart = unsubscribeToken(emailHash('bert@voorbeeld.nl')).split('.')[0]
    const flip = (value) => value.slice(0, -2) + (value.at(-2) === 'A' ? 'B' : 'A') + value.at(-1)
    const forged = [
      `${bertHashPart}.${signature}`, // Bert's address with Anna's signature
      `${hashPart}.${flip(signature)}`, // a changed signature
      `${flip(hashPart)}.${signature}`, // a changed address
      `${bertHashPart}.${'A'.repeat(22)}`,
      `${emailHash('bert@voorbeeld.nl')}.${signature}`, // the raw hash
      'ongeldig.token',
    ]
    for (const token of forged) {
      expect((await call(app, 'POST', `/api/mailing/afmelden/${token}`, { body: {} })).status, token).toBe(404)
      expect((await call(app, 'GET', `/api/mailing/afmelden/${token}`)).status, token).toBe(404)
    }
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(0)
    expect(await row(bert.id)).toMatchObject({ stopReason: null })
    // Anna's own link only touches Anna.
    await call(app, 'POST', `/api/mailing/afmelden/${annaToken}`, { body: {} })
    expect(await row(anna.id)).toMatchObject({ stopReason: 'afgemeld' })
    expect(await row(bert.id)).toMatchObject({ stopReason: null })
  })
})

describe('the send window', () => {
  it('shows how many customers are skipped because their invitations are stopped', async () => {
    const anna = await addCustomer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl' })
    await addCustomer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl' })
    await addCustomer({ voornaam: 'Cees', email: 'cees@voorbeeld.nl' })
    await admin('POST', '/klanten/stoppen', { ids: [anna.id] })
    await unsubscribeHash(db, emailHash('bert@voorbeeld.nl'), 'afmelding', clock)
    const preview = (await admin('POST', '/verzenden/voorbeeld', { filters: {} })).data
    expect(preview).toMatchObject({ total: 3, eligible: 1, stoppedSkipped: 2 })
    expect(preview.skipped).toEqual(
      expect.arrayContaining([
        { reason: 'uitnodigingen gestopt door u', count: 1 },
        { reason: 'heeft zich afgemeld (uitnodigingen gestopt door de klant)', count: 1 },
      ]),
    )
  })
})

describe('fresh data', () => {
  it('every Mailing view shows a change at once and is never cached', async () => {
    const anna = await addCustomer({ voornaam: 'Anna' })
    const before = await admin('GET', '/kengetallen')
    expect(before.headers.get('cache-control')).toBe('no-store')
    expect(before.data.figures.stoppedByAdmin).toBe(0)
    await admin('POST', '/klanten/stoppen', { ids: [anna.id] })
    for (const path of ['/kengetallen', '/overzicht', '/status', '/keuzes', '/klanten?limit=50', '/verzonden', `/klanten/${anna.id}`]) {
      expect((await admin('GET', path)).headers.get('cache-control'), path).toBe('no-store')
    }
    expect((await admin('GET', '/kengetallen')).data.figures.stoppedByAdmin).toBe(1)
    expect((await admin('GET', '/kengetallen')).data.counts.gestopt).toBe(1)
    expect((await admin('GET', '/overzicht')).data.counts.gestopt).toBe(1)
    expect((await admin('GET', '/klanten?limit=50')).data.customers[0]).toMatchObject({ invitationsStopped: true })
    await admin('POST', '/klanten/hervatten', { ids: [anna.id] })
    expect((await admin('GET', '/kengetallen')).data.figures.stoppedByAdmin).toBe(0)
    expect((await admin('GET', '/klanten?limit=50')).data.customers[0]).toMatchObject({ invitationsStopped: false })
  })
})
