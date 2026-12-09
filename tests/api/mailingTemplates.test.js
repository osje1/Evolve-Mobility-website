import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { DEFAULT_TEMPLATES } from '../../server/mailing/defaults.js'

const { mailingTemplates, mailingCustomers } = schema
const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close, cookie, cupra, vw, gomes
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  setMemoryFailure(false)
  cupra = await createBrand(db, 'Cupra')
  vw = await createBrand(db, 'Volkswagen')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  cookie = await login(app)
  clearMemoryOutbox()
})

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })
const sendable = { subject: 'Training voor uw {{merk}}', body: 'Beste {{aanhef}},\n\n## Kop\n• punt\n\nTot ziens.', buttonText: 'Plan uw training in' }

describe('template matrix', () => {
  it('seeds the three Standaard templates lazily and shows every brand on Standaard', async () => {
    const { status, data } = await admin('GET', '/templates')
    expect(status).toBe(200)
    expect(data.standard.map((cell) => cell.step)).toEqual(['uitnodiging', 'herinnering_1', 'herinnering_2'])
    for (const cell of data.standard) {
      const expected = DEFAULT_TEMPLATES.find((template) => template.step === cell.step)
      expect(cell.template).toMatchObject({ subject: expected.subject, body: expected.body, buttonText: 'Plan uw training in' })
      // The default texts can be sent as they are (Oscar chose to keep the validity sentence).
      expect(cell.check).toMatchObject({ ok: true, sendable: true })
    }
    expect(data.rows.map((row) => row.brand.name)).toEqual(['Cupra', 'Volkswagen'])
    expect(data.rows[0].cells.every((cell) => !cell.own)).toBe(true)
    // Calling again does not create duplicates.
    await admin('GET', '/templates')
    expect(await db.select().from(mailingTemplates)).toHaveLength(3)
  })
})

describe('saving, fallback and reset', () => {
  it('saves a brand template and falls back to Standaard for the other brand and steps', async () => {
    const saved = await admin('PUT', `/templates/${cupra.id}/uitnodiging`, sendable)
    expect(saved.status).toBe(200)
    expect(saved.data).toMatchObject({ own: true, check: { sendable: true } })

    const { data } = await admin('GET', '/templates')
    const cupraRow = data.rows.find((row) => row.brand.id === cupra.id)
    expect(cupraRow.cells.map((cell) => cell.own)).toEqual([true, false, false])
    expect(cupraRow.cells[0].check.sendable).toBe(true)
    expect(data.rows.find((row) => row.brand.id === vw.id).cells.every((cell) => !cell.own)).toBe(true)

    const cupraInvite = await admin('GET', `/templates/${cupra.id}/uitnodiging`)
    expect(cupraInvite.data).toMatchObject({ own: true, template: { subject: sendable.subject } })
    const vwInvite = await admin('GET', `/templates/${vw.id}/uitnodiging`)
    expect(vwInvite.data.own).toBe(false)
    expect(vwInvite.data.template.subject).toBe(DEFAULT_TEMPLATES[0].subject)

    // Saving again updates the same row.
    await admin('PUT', `/templates/${cupra.id}/uitnodiging`, { ...sendable, subject: 'Nieuw onderwerp' })
    expect(await db.select().from(mailingTemplates)).toHaveLength(4)

    const reset = await admin('DELETE', `/templates/${cupra.id}/uitnodiging`)
    expect(reset.data).toMatchObject({ own: false, template: { subject: DEFAULT_TEMPLATES[0].subject } })
    expect(await db.select().from(mailingTemplates)).toHaveLength(3)
  })

  it('refuses unknown variables and empty fields, and keeps the old text', async () => {
    const unknown = await admin('PUT', '/templates/standaard/uitnodiging', { ...sendable, body: 'Beste {{klant}}' })
    expect(unknown.status).toBe(422)
    expect(unknown.data.fields.body).toContain('{{klant}}')
    const empty = await admin('PUT', '/templates/standaard/uitnodiging', { ...sendable, buttonText: '' })
    expect(empty.status).toBe(422)
    expect(empty.data.fields.buttonText).toBeTruthy()
    const { data } = await admin('GET', '/templates/standaard/uitnodiging')
    expect(data.template.subject).toBe(DEFAULT_TEMPLATES[0].subject)
  })

  it('saves text in square brackets but reports that it blocks sending', async () => {
    const { status, data } = await admin('PUT', '/templates/standaard/herinnering_1', { ...sendable, body: 'Geldig tot [datum].' })
    expect(status).toBe(200)
    expect(data.check.sendable).toBe(false)
    expect(data.check.blockerMessage).toContain('[datum]')
  })

  it('cannot reset Standaard, and rejects unknown steps and brands', async () => {
    expect((await admin('DELETE', '/templates/standaard/uitnodiging')).status).toBe(422)
    expect((await admin('GET', '/templates/standaard/herinnering_3')).status).toBe(404)
    expect((await admin('PUT', '/templates/999999/uitnodiging', sendable)).status).toBe(404)
  })
})

describe('preview values and test mail', () => {
  it('uses example values without customers and a real customer when there is one', async () => {
    const example = await admin('GET', `/templates/${cupra.id}/uitnodiging`)
    expect(example.data.example).toMatchObject({ example: true, dealerName: 'Voorbeelddealer', values: { aanhef: 'Jan', merk: 'Cupra' } })

    await db.insert(mailingCustomers).values({ dealerId: gomes.dealer.id, brandId: cupra.id, firstName: null, lastName: 'Jansen', email: 'p@voorbeeld.nl', emailHash: 'x'.repeat(64), licensePlate: 'CU123P' })
    const real = await admin('GET', `/templates/${cupra.id}/uitnodiging`)
    expect(real.data.example).toMatchObject({ example: false, dealerName: 'Gomes', values: { aanhef: 'klant', kenteken: 'CU-123-P' } })
    expect(real.data.example.values.link).toMatch(/^http:\/\/localhost:5173\/datuminplannen\//)
  })

  it('sends an unsaved template to the admin address with [TEST], also when it still has brackets', async () => {
    const before = (await db.select().from(mailingTemplates)).length
    const { status, data } = await admin('POST', `/templates/${cupra.id}/uitnodiging/test`, { ...sendable, body: 'Beste {{aanhef}},\n\nGeldig tot [datum].' })
    expect(status).toBe(200)
    expect(data.to).toBe('info@evolvemobility.nl')
    expect(memoryOutbox).toHaveLength(1)
    const mail = memoryOutbox[0]
    expect(mail.to).toBe('info@evolvemobility.nl')
    expect(mail.subject).toBe('[TEST] Training voor uw Cupra')
    expect(mail.from).toBe('Evolve Mobility <training@mail.evolvemobility.nl>')
    expect(mail.replyTo).toBe('info@evolvemobility.nl')
    expect(mail.headers['List-Unsubscribe']).toMatch(/^<http:\/\/localhost:5173\/api\/mailing\/afmelden\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+>$/)
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(mail.text).toContain('Beste Jan,')
    expect(mail.text).toContain('U ontvangt deze e-mail in opdracht van uw dealer Voorbeelddealer')
    // Nothing was saved by the test mail.
    expect(await db.select().from(mailingTemplates)).toHaveLength(before)
  })

  it('refuses a test mail with an unknown variable and reports a failing mail service', async () => {
    expect((await admin('POST', '/templates/standaard/uitnodiging/test', { ...sendable, subject: '{{onbekend}}' })).status).toBe(422)
    setMemoryFailure(true)
    const failed = await admin('POST', '/templates/standaard/uitnodiging/test', sendable)
    expect(failed.status).toBe(502)
  })
})
