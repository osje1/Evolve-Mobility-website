import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { schema } from '../../server/db/client.js'
import { createBrand, createDealer } from '../helpers/fixtures.js'
import { DEFAULT_TEMPLATES, ensureMailingDefaults } from '../../server/mailing/defaults.js'
import { pgErrorCode, UNIQUE_VIOLATION, CHECK_VIOLATION } from '../../server/db/errors.js'

const { mailingCustomers, mailingTemplates, mailingSends, mailingSettings } = schema

let db, close, dealer, brand
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  brand = await createBrand(db, 'Cupra')
  ;({ dealer } = await createDealer(db, { name: 'Gomes', brandIds: [brand.id] }))
})

async function expectPgError(promise, code) {
  let error
  try {
    await promise
  } catch (caught) {
    error = caught
  }
  expect(error, 'expected the database to reject this').toBeDefined()
  expect(pgErrorCode(error)).toBe(code)
}

const customer = (overrides = {}) => ({
  dealerId: dealer.id,
  brandId: brand.id,
  firstName: 'Jan',
  lastName: 'de Vries',
  email: 'jan@voorbeeld.nl',
  emailHash: 'hash-jan',
  licensePlate: 'AB123C',
  list: 'December',
  ...overrides,
})

const send = (customerId, overrides = {}) => ({
  customerId,
  step: 'uitnodiging',
  subject: 'Onderwerp',
  body: 'Tekst',
  buttonText: 'Knop',
  link: 'https://example.nl',
  status: 'bezig',
  claimedAt: new Date(),
  day: '2027-02-01',
  emailHash: 'hash-jan',
  ...overrides,
})

describe('mailing defaults (seed)', () => {
  it('creates the settings row and the three Standaard templates once, and no customers', async () => {
    expect(await ensureMailingDefaults(db)).toHaveLength(3)
    expect(await ensureMailingDefaults(db)).toEqual([])
    const [settings] = await db.select().from(mailingSettings)
    expect(settings).toMatchObject({ id: 1, paused: false, reminder1Days: 7, reminder2Days: 14, sendTime: '10:00', weekdaysOnly: true, dailyLimit: 80, cleanupMonths: 6 })
    const templates = await db.select().from(mailingTemplates)
    expect(templates.map((row) => row.step).sort()).toEqual(['herinnering_1', 'herinnering_2', 'uitnodiging'])
    expect(templates.every((row) => row.brandId === null && row.buttonText === 'Plan uw training in')).toBe(true)
    expect(await db.select().from(mailingCustomers)).toHaveLength(0)
  })

  it('never overwrites a template Oscar has changed', async () => {
    await db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: null, subject: 'Eigen onderwerp' })
    expect(await ensureMailingDefaults(db)).toEqual(['template herinnering_1', 'template herinnering_2'])
    const rows = await db.select().from(mailingTemplates)
    expect(rows.find((row) => row.step === 'uitnodiging').subject).toBe('Eigen onderwerp')
  })

  it('has the validity sentence as plain text, so the default templates can be sent as they are', () => {
    for (const template of DEFAULT_TEMPLATES) {
      expect(template.body).toContain('Let op: dit aanbod is geldig tot 3 maanden na de tenaamstelling van uw {{merk}}.')
      expect(template.body).not.toContain('[')
    }
  })

  it('replaces the old opening sentence in saved templates, also in own brand texts', async () => {
    const cupra = await createBrand(db, 'Eigen merk')
    await db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: cupra.id, body: 'Beste {{aanhef}},\n\nU heeft gekozen voor een elektrische {{merk}}. Eigen zin.' })
    await ensureMailingDefaults(db)
    const [own] = (await db.select().from(mailingTemplates)).filter((row) => row.brandId === cupra.id)
    expect(own.body).toBe('Beste {{aanhef}},\n\nNamens Evolve Mobility van harte gefeliciteerd met uw nieuwe {{auto}}. Eigen zin.')
  })

  it('drops the brackets around the old placeholder in saved templates and leaves other text alone', async () => {
    const old = '[Let op: dit aanbod is geldig tot 3 maanden na de tenaamstelling van uw {{merk}}.]'
    await db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: null, body: `Eigen tekst.\n\n${old}\n\n[nog invullen]` })
    await ensureMailingDefaults(db)
    const rows = await db.select().from(mailingTemplates)
    expect(rows.find((row) => row.step === 'uitnodiging').body).toBe(
      'Eigen tekst.\n\nLet op: dit aanbod is geldig tot 3 maanden na de tenaamstelling van uw {{merk}}.\n\n[nog invullen]',
    )
  })
})

describe('mailing constraints', () => {
  it('allows a license plate only once per dealer, but at another dealer', async () => {
    await db.insert(mailingCustomers).values(customer())
    await expectPgError(db.insert(mailingCustomers).values(customer({ email: 'ander@voorbeeld.nl' })), UNIQUE_VIOLATION)
    const { dealer: other } = await createDealer(db, { name: 'Broekhuis' })
    await db.insert(mailingCustomers).values(customer({ dealerId: other.id }))
  })

  it('allows one template per brand and step, also for Standaard', async () => {
    await ensureMailingDefaults(db)
    await expectPgError(db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: null }), UNIQUE_VIOLATION)
    await db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: brand.id })
    await expectPgError(db.insert(mailingTemplates).values({ ...DEFAULT_TEMPLATES[0], brandId: brand.id }), UNIQUE_VIOLATION)
  })

  it('holds a step only once per customer, a failed attempt does not count', async () => {
    const [row] = await db.insert(mailingCustomers).values(customer()).returning()
    await db.insert(mailingSends).values(send(row.id, { status: 'mislukt' }))
    await db.insert(mailingSends).values(send(row.id))
    await expectPgError(db.insert(mailingSends).values(send(row.id, { day: '2027-02-02' })), UNIQUE_VIOLATION)
  })

  it('allows one mailing mail per address per day', async () => {
    const [first] = await db.insert(mailingCustomers).values(customer()).returning()
    const [second] = await db.insert(mailingCustomers).values(customer({ licensePlate: 'XX99XX' })).returning()
    await db.insert(mailingSends).values(send(first.id))
    await expectPgError(db.insert(mailingSends).values(send(second.id)), UNIQUE_VIOLATION)
    await db.insert(mailingSends).values(send(second.id, { day: '2027-02-02' }))
  })

  it('rejects unknown steps, statuses and stop reasons, and a second settings row', async () => {
    await expectPgError(db.insert(mailingCustomers).values(customer({ nextStep: 'herinnering_3' })), CHECK_VIOLATION)
    await expectPgError(db.insert(mailingCustomers).values(customer({ stopReason: 'zomaar' })), CHECK_VIOLATION)
    const [row] = await db.insert(mailingCustomers).values(customer()).returning()
    await expectPgError(db.insert(mailingSends).values(send(row.id, { status: 'klaar' })), CHECK_VIOLATION)
    await expectPgError(db.insert(mailingSettings).values({ id: 2 }), CHECK_VIOLATION)
  })
})
