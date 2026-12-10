// Unsubscribing (page, one click header), Resend webhooks (bounces, complaints) and cleanup of mailing data.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { createHmac, randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, createMailingCustomer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { clearMemoryOutbox } from '../../server/mail/mailer.js'
import { emailHash, unsubscribeToken } from '../../server/mailing/crypto.js'
import { verifyWebhook } from '../../server/mailing/webhook.js'

const { mailingCustomers, mailingSends, mailingUnsubscribes } = schema
let clock = new Date('2027-02-01T09:30:00Z')
const app = createApp({ now: () => clock })

let db, close, cookie, cupra, gomes, broekhuis
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  clock = new Date('2027-02-01T09:30:00Z')
  await truncateAll(db)
  cupra = await createBrand(db, 'Cupra')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  broekhuis = await createDealer(db, { name: 'Broekhuis', brandIds: [cupra.id] })
  cookie = await login(app)
  clearMemoryOutbox()
})
afterEach(() => {
  delete process.env.RESEND_WEBHOOK_SECRET
})

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })
const customerRow = async (id) => (await db.select().from(mailingCustomers).where(eq(mailingCustomers.id, id)))[0]
const status = async (id) => (await admin('GET', `/klanten/${id}`)).data.status

describe('unsubscribe', () => {
  it('GET only reports the state and never unsubscribes', async () => {
    const customer = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'jan@voorbeeld.nl', licensePlate: 'CU123P' })
    const token = unsubscribeToken(emailHash('jan@voorbeeld.nl'))
    for (let index = 0; index < 3; index++) {
      const { status: code, data } = await call(app, 'GET', `/api/mailing/afmelden/${token}`)
      expect(code).toBe(200)
      expect(data).toEqual({ valid: true, unsubscribed: false })
    }
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(0)
    expect(await status(customer.id)).toBe('nieuw')
  })

  it('the one click POST from a mail program works without Origin and stops every row of the address', async () => {
    const one = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'jan@voorbeeld.nl', licensePlate: 'CU123P', nextStep: 'herinnering_1', nextSendAt: clock, lastStep: 'uitnodiging', lastSentAt: clock })
    const two = await createMailingCustomer(db, { dealerId: broekhuis.dealer.id, brandId: cupra.id, email: 'jan@voorbeeld.nl', licensePlate: 'CU456P' })
    const other = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'piet@voorbeeld.nl', licensePlate: 'CU789P' })
    const token = unsubscribeToken(emailHash('jan@voorbeeld.nl'))
    const response = await call(app, 'POST', `/api/mailing/afmelden/${token}`, {
      rawBody: 'List-Unsubscribe=One-Click',
      headers: { origin: null, 'content-type': 'application/x-www-form-urlencoded' },
    })
    expect(response.status).toBe(200)
    expect(await status(one.id)).toBe('afgemeld')
    expect(await status(two.id)).toBe('afgemeld')
    expect(await status(other.id)).toBe('nieuw')
    expect(await customerRow(one.id)).toMatchObject({ nextStep: null, nextSendAt: null, stopReason: 'afgemeld' })
    // Only the hash is kept, no address.
    const rows = await db.select().from(mailingUnsubscribes)
    expect(rows).toEqual([expect.objectContaining({ emailHash: emailHash('jan@voorbeeld.nl'), source: 'afmelding' })])
    expect(JSON.stringify(rows)).not.toContain('jan@')
    // Twice is fine.
    expect((await call(app, 'POST', `/api/mailing/afmelden/${token}`, { body: {} })).status).toBe(200)
    expect((await call(app, 'GET', `/api/mailing/afmelden/${token}`)).data).toEqual({ valid: true, unsubscribed: true })
  })

  it('refuses invalid or changed tokens', async () => {
    const token = unsubscribeToken(emailHash('jan@voorbeeld.nl'))
    const forged = `${token.split('.')[0]}.${unsubscribeToken(emailHash('x@voorbeeld.nl')).split('.')[1]}`
    for (const bad of ['abc', forged, `${token}A`]) {
      expect((await call(app, 'GET', `/api/mailing/afmelden/${bad}`)).status).toBe(404)
      expect((await call(app, 'POST', `/api/mailing/afmelden/${bad}`, { body: {} })).status).toBe(404)
    }
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(0)
  })

  it('an unsubscribed address cannot be added, imported or resumed again', async () => {
    const customer = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'jan@voorbeeld.nl', licensePlate: 'CU123P' })
    await call(app, 'POST', `/api/mailing/afmelden/${unsubscribeToken(emailHash('jan@voorbeeld.nl'))}`, { body: {} })
    expect((await admin('POST', `/klanten/${customer.id}/hervatten`)).status).toBe(409)
    const add = await admin('POST', '/klanten', { dealerId: broekhuis.dealer.id, merkId: cupra.id, email: 'JAN@voorbeeld.nl', kenteken: 'CU999P' })
    expect(add.status).toBe(409)
    const preview = await admin('POST', '/import/voorbeeld', { dealerId: broekhuis.dealer.id, tekst: 'Jan Jansen\tjan@voorbeeld.nl\tCU999P' })
    expect(preview.data.rows[0]).toMatchObject({ state: 'afgemeld' })
    const imported = await admin('POST', '/import', { dealerId: broekhuis.dealer.id, merkId: cupra.id, rijen: [{ email: 'jan@voorbeeld.nl', kenteken: 'CU999P' }] })
    expect(imported.data).toEqual({ added: 0, skipped: [{ licensePlate: 'CU-999-P', reason: 'afgemeld' }] })
  })
})

describe('Resend webhook', () => {
  const secret = `whsec_${randomBytes(24).toString('base64')}`
  function signed(event, { at = clock, key = secret, id = `msg_${randomBytes(6).toString('hex')}` } = {}) {
    const body = JSON.stringify(event)
    const timestamp = String(Math.floor(at.getTime() / 1000))
    const signature = createHmac('sha256', Buffer.from(key.slice(6), 'base64')).update(`${id}.${timestamp}.${body}`).digest('base64')
    return { rawBody: body, headers: { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}`, 'content-type': 'application/json', origin: null } }
  }
  const hook = (options) => call(app, 'POST', '/api/mailing/webhook/resend', options)

  async function sentMail(email, plate, { redirected = false, resendId = `re_${plate}` } = {}) {
    const customer = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email, licensePlate: plate, lastStep: 'uitnodiging', lastSentAt: clock, nextStep: 'herinnering_1', nextSendAt: new Date('2027-02-08T09:00:00Z') })
    await db.insert(mailingSends).values({ customerId: customer.id, step: 'uitnodiging', subject: 's', body: 'b', buttonText: 'k', link: 'l', status: 'verzonden', resendId, redirected, claimedAt: clock, sentAt: clock, day: '2027-02-01', emailHash: emailHash(email) })
    return customer
  }

  it('refuses requests without the secret, without headers, with a wrong signature or too old', async () => {
    const event = { type: 'email.bounced', data: { email_id: 're_x', bounce: { type: 'Permanent' } } }
    expect((await hook(signed(event))).status).toBe(401) // RESEND_WEBHOOK_SECRET not set
    process.env.RESEND_WEBHOOK_SECRET = secret
    expect((await hook({ rawBody: JSON.stringify(event), headers: { 'content-type': 'application/json' } })).status).toBe(401)
    expect((await hook(signed(event, { key: `whsec_${randomBytes(24).toString('base64')}` }))).status).toBe(401)
    expect((await hook(signed(event, { at: new Date(clock.getTime() - 10 * 60000) }))).status).toBe(401)
    const tampered = signed(event)
    tampered.rawBody = tampered.rawBody.replace('Permanent', 'Temporary')
    expect((await hook(tampered)).status).toBe(401)
    expect((await hook(signed(event))).status).toBe(200)
  })

  it('verifies a signature list with several entries', () => {
    const body = '{"a":1}'
    const key = Buffer.from(secret.slice(6), 'base64')
    const good = createHmac('sha256', key).update(`id1.1800000000.${body}`).digest('base64')
    const headers = new Headers({ 'svix-id': 'id1', 'svix-timestamp': '1800000000', 'svix-signature': `v1,AAAA v1,${good}` })
    expect(verifyWebhook(secret, headers, body, new Date(1800000000 * 1000))).toBe(true)
    expect(verifyWebhook('', headers, body, new Date(1800000000 * 1000))).toBe(false)
  })

  it('a hard bounce makes the address unusable, a soft bounce changes nothing', async () => {
    process.env.RESEND_WEBHOOK_SECRET = secret
    const hard = await sentMail('weg@voorbeeld.nl', 'CU111P')
    const soft = await sentMail('vol@voorbeeld.nl', 'CU222P')
    const soft1 = await hook(signed({ type: 'email.bounced', data: { email_id: 're_CU222P', bounce: { type: 'Temporary' } } }))
    expect(soft1.data).toEqual({ handled: false })
    expect(await status(soft.id)).toBe('uitnodiging')
    const result = await hook(signed({ type: 'email.bounced', data: { email_id: 're_CU111P', bounce: { type: 'Permanent' } } }))
    expect(result.data).toEqual({ handled: true, action: 'onbruikbaar' })
    expect(await status(hard.id)).toBe('onbruikbaar')
    expect(await customerRow(hard.id)).toMatchObject({ nextStep: null, nextSendAt: null })
  })

  it('a spam complaint stops the series and counts as an unsubscribe', async () => {
    process.env.RESEND_WEBHOOK_SECRET = secret
    const customer = await sentMail('boos@voorbeeld.nl', 'CU333P')
    const result = await hook(signed({ type: 'email.complained', data: { email_id: 're_CU333P' } }))
    expect(result.data).toEqual({ handled: true, action: 'klacht' })
    expect(await status(customer.id)).toBe('afgemeld')
    expect(await db.select().from(mailingUnsubscribes)).toEqual([expect.objectContaining({ emailHash: emailHash('boos@voorbeeld.nl'), source: 'klacht' })])
  })

  it('ignores booking mails, test mails to the admin address and other events', async () => {
    process.env.RESEND_WEBHOOK_SECRET = secret
    const redirected = await sentMail('test@voorbeeld.nl', 'CU444P', { redirected: true })
    expect((await hook(signed({ type: 'email.bounced', data: { email_id: 're_CU444P', bounce: { type: 'Permanent' } } }))).data).toEqual({ handled: false })
    expect((await hook(signed({ type: 'email.bounced', data: { email_id: 're_boeking', bounce: { type: 'Permanent' } } }))).data).toEqual({ handled: false })
    expect((await hook(signed({ type: 'email.delivered', data: { email_id: 're_CU444P' } }))).data).toEqual({ handled: false })
    expect(await status(redirected.id)).toBe('uitnodiging')
  })
})

describe('cleanup and deleting', () => {
  it('previews and removes customers without activity for the chosen months, keeping unsubscribes', async () => {
    const old = new Date('2026-06-01T10:00:00Z')
    const stale = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'oud@voorbeeld.nl', licensePlate: 'CU111P', createdAt: old, lastStep: 'herinnering_2', lastSentAt: old })
    await db.insert(mailingSends).values({ customerId: stale.id, step: 'uitnodiging', subject: 's', body: 'b', buttonText: 'k', link: 'l', status: 'verzonden', claimedAt: old, sentAt: old, day: '2026-06-01', emailHash: emailHash('oud@voorbeeld.nl') })
    const recent = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'nieuw@voorbeeld.nl', licensePlate: 'CU222P' })
    const oldButBooked = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'geboekt@voorbeeld.nl', licensePlate: 'CU333P', createdAt: old })
    await insertBooking(db, { date: '2027-02-10', startTime: '09:00', locationId: gomes.location.id, dealerId: gomes.dealer.id, licensePlate: 'CU333P' })
    await db.insert(mailingUnsubscribes).values({ emailHash: emailHash('oud@voorbeeld.nl'), source: 'afmelding' })

    const preview = await admin('GET', '/opruimen?maanden=6')
    expect(preview.data).toMatchObject({ months: 6, customers: 1, logRows: 1 })
    expect((await admin('GET', '/opruimen?maanden=0')).status).toBe(422)
    const done = await admin('POST', '/opruimen', { maanden: 6 })
    expect(done.data).toMatchObject({ customers: 1 })
    const left = (await db.select().from(mailingCustomers)).map((row) => row.id).sort()
    expect(left).toEqual([recent.id, oldButBooked.id].sort())
    expect(await db.select().from(mailingSends)).toHaveLength(0)
    expect(await db.select().from(mailingUnsubscribes)).toHaveLength(1)
  })

  it('deletes one customer or a whole list', async () => {
    const a = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'a@voorbeeld.nl', licensePlate: 'CU111P', list: 'December' })
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'b@voorbeeld.nl', licensePlate: 'CU222P', list: 'December' })
    const c = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'c@voorbeeld.nl', licensePlate: 'CU333P', list: 'Januari' })
    // One customer goes to Recent verwijderd (Oscar's choice); removing a list under Opruimen is final.
    expect((await admin('DELETE', `/klanten/${c.id}`)).data).toEqual({ deleted: true })
    expect((await admin('DELETE', '/klanten/999999')).status).toBe(404)
    expect((await admin('POST', '/lijsten/verwijderen', { lijst: 'December' })).data).toEqual({ count: 2 })
    const left = await db.select().from(mailingCustomers)
    expect(left.map((row) => [row.id, row.deletedAt !== null])).toEqual([[c.id, true]])
    expect(a.id).toBeTruthy()
  })
})
