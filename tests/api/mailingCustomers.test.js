import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, createMailingCustomer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox } from '../../server/mail/mailer.js'
import { emailHash } from '../../server/mailing/crypto.js'
import { customerTemplateValues } from '../../server/mailing/common.js'

const { mailingCustomers, mailingUnsubscribes } = schema

const NOW = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => NOW })

let db, close, cookie, cupra, vw, gomes, broekhuis
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  cupra = await createBrand(db, 'Cupra')
  vw = await createBrand(db, 'Volkswagen')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  broekhuis = await createDealer(db, { name: 'Broekhuis', brandIds: [vw.id] })
  cookie = await login(app)
  clearMemoryOutbox()
})
afterEach(() => {
  delete process.env.VEHICLE_LOOKUP_DOWN
})

const admin = (method, path, body) => call(app, method, `/api/beheer/mailing${path}`, { body, cookie })
const customer = (overrides = {}) => ({
  dealerId: gomes.dealer.id,
  merkId: cupra.id,
  voornaam: 'Jan',
  achternaam: 'de Vries',
  email: ' Jan@Voorbeeld.NL ',
  kenteken: 'cu-123-p',
  lijst: 'December',
  ...overrides,
})

describe('access', () => {
  it('requires a session for every mailing dashboard route, also unknown ones', async () => {
    const paths = [
      ['GET', '/overzicht'],
      ['GET', '/klanten'],
      ['POST', '/klanten'],
      ['GET', '/klanten/1'],
      ['PUT', '/klanten/1'],
      ['DELETE', '/klanten/1'],
      ['POST', '/klanten/1/stoppen'],
      ['POST', '/import/voorbeeld'],
      ['POST', '/import'],
      ['POST', '/rdw'],
      ['POST', '/verzenden'],
      ['POST', '/verwerken'],
      ['POST', '/noodrem'],
      ['GET', '/templates'],
      ['PUT', '/templates/standaard/uitnodiging'],
      ['GET', '/instellingen'],
      ['GET', '/log'],
      ['GET', '/klanten.csv'],
      ['GET', '/opruimen'],
      ['GET', '/bestaat-niet'],
    ]
    for (const [method, path] of paths) {
      const response = await call(app, method, `/api/beheer/mailing${path}`, { body: method === 'GET' ? undefined : {} })
      expect(response.status, `${method} ${path}`).toBe(401)
    }
  })

  it('refuses changes from another origin', async () => {
    const response = await call(app, 'POST', '/api/beheer/mailing/klanten', { body: customer(), cookie, headers: { origin: 'https://kwaadwillend.example' } })
    expect(response.status).toBe(403)
  })
})

describe('customers', () => {
  it('adds a customer with normalised address and plate and the car from the RDW', async () => {
    const { status, data } = await admin('POST', '/klanten', customer())
    expect(status).toBe(201)
    expect(data.warnings).toEqual([])
    expect(data.customer).toMatchObject({
      name: 'Jan de Vries',
      email: 'jan@voorbeeld.nl',
      licensePlate: 'CU123P',
      licensePlateFormatted: 'CU-123-P',
      list: 'December',
      status: 'nieuw',
      statusLabel: 'Nieuw',
      dealer: { name: 'Gomes' },
      brand: { name: 'Cupra' },
      rdw: { status: 'gevonden', brand: 'Cupra', model: 'Born', fuel: 'elektrisch', electric: true, registeredOn: '2026-11-12' },
    })
    const [row] = await db.select().from(mailingCustomers)
    expect(row.emailHash).toBe(emailHash('jan@voorbeeld.nl'))
    expect(row.emailHash).not.toContain('jan')
    expect(memoryOutbox).toHaveLength(0)
  })

  it('keeps a model corrected by hand, falls back to the RDW model when empty, and uses it in the mail', async () => {
    const created = await admin('POST', '/klanten', customer({ model: '  Born VZ  ' }))
    expect(created.status).toBe(201)
    expect(created.data.customer.model).toBe('Born VZ')
    expect(created.data.customer.rdw.model).toBe('Born')
    const { id } = created.data.customer
    const cleared = await admin('PUT', `/klanten/${id}`, customer({ model: '' }))
    expect(cleared.status).toBe(200)
    expect(cleared.data.customer.model).toBe('Born')
    const [row] = await db.select().from(mailingCustomers)
    expect(row.model).toBeNull()
    expect(customerTemplateValues({ ...row, model: 'Born VZ' }, { brandName: 'Cupra', dealerName: 'Gomes', link: 'x' }).model).toBe('Born VZ')
    expect(customerTemplateValues(row, { brandName: 'Cupra', dealerName: 'Gomes', link: 'x' }).model).toBe('Born')
  })

  it('marks a car that is not electric, without blocking', async () => {
    const { status, data } = await admin('POST', '/klanten', customer({ kenteken: 'GB-XX-12' }))
    expect(status).toBe(201)
    expect(data.customer.rdw).toMatchObject({ status: 'gevonden', brand: 'Volkswagen', fuel: 'benzine', electric: false })
  })

  it('continues when the RDW cannot be reached', async () => {
    process.env.VEHICLE_LOOKUP_DOWN = '1'
    const { status, data } = await admin('POST', '/klanten', customer())
    expect(status).toBe(201)
    expect(data.customer.rdw.status).toBe('niet_bereikbaar')
  })

  it('validates the fields', async () => {
    const { status, data } = await admin('POST', '/klanten', customer({ email: 'geen adres', kenteken: '12', dealerId: '' }))
    expect(status).toBe(422)
    expect(data.fields).toMatchObject({ email: 'Vul een geldig e-mailadres in.', kenteken: expect.stringContaining('geldig kenteken'), dealerId: 'Maak een keuze.' })
  })

  it('refuses a plate twice at the same dealer, allows it at another dealer, and warns about a shared address', async () => {
    await admin('POST', '/klanten', customer())
    const twice = await admin('POST', '/klanten', customer({ email: 'ander@voorbeeld.nl' }))
    expect(twice.status).toBe(409)
    expect(twice.data.fields.kenteken).toBe('Dit kenteken staat al in de lijst van deze dealer.')
    const otherDealer = await admin('POST', '/klanten', customer({ dealerId: broekhuis.dealer.id, merkId: vw.id }))
    expect(otherDealer.status).toBe(201)
    const sameMail = await admin('POST', '/klanten', customer({ kenteken: 'CU456P' }))
    expect(sameMail.status).toBe(201)
    expect(sameMail.data.warnings).toEqual(['Dit e-mailadres staat ook bij kenteken CU-123-P.'])
  })

  it('refuses an address that has unsubscribed', async () => {
    await db.insert(mailingUnsubscribes).values({ emailHash: emailHash('jan@voorbeeld.nl'), source: 'afmelding' })
    const { status, data } = await admin('POST', '/klanten', customer())
    expect(status).toBe(409)
    expect(data.message).toContain('afgemeld')
  })

  it('edits, refreshes the RDW for a new plate, and deletes', async () => {
    const { data } = await admin('POST', '/klanten', customer())
    const id = data.customer.id
    const edited = await admin('PUT', `/klanten/${id}`, customer({ voornaam: 'Johan', kenteken: 'VW789E', merkId: vw.id }))
    expect(edited.status).toBe(200)
    expect(edited.data.customer).toMatchObject({ firstName: 'Johan', licensePlate: 'VW789E', brand: { name: 'Volkswagen' }, rdw: { brand: 'Volkswagen', model: 'ID.3' } })
    // Deleting moves the customer to Recent verwijderd (Oscar's choice); removing twice changes nothing.
    expect((await admin('DELETE', `/klanten/${id}`)).status).toBe(200)
    expect((await admin('GET', `/klanten/${id}`)).data.deletedAt).not.toBeNull()
    expect((await admin('DELETE', `/klanten/${id}`)).status).toBe(200)
    expect((await admin('DELETE', '/klanten/999999')).status).toBe(404)
  })

  it('stops and resumes a series, but never resumes after an unsubscribe', async () => {
    const { data } = await admin('POST', '/klanten', customer())
    const id = data.customer.id
    expect((await admin('POST', `/klanten/${id}/stoppen`)).data.status).toBe('gestopt')
    expect((await admin('POST', `/klanten/${id}/hervatten`)).data.status).toBe('nieuw')
    await db.update(mailingCustomers).set({ stopReason: 'afgemeld' }).where(eq(mailingCustomers.id, id))
    const refused = await admin('POST', `/klanten/${id}/hervatten`)
    expect(refused.status).toBe(409)
    expect((await admin('POST', `/klanten/${id}/stoppen`)).status).toBe(409)
  })
})

describe('RDW lookup in groups', () => {
  it('returns brand, model, fuel, electric and registration date, mapped to our brands', async () => {
    const { status, data } = await admin('POST', '/rdw', { kentekens: ['cu-123-p', 'VW789E', 'XX99XX', 'ZZ999Z', '12'] })
    expect(status).toBe(200)
    const [born, id3, outlander, unknown, invalid] = data.results
    expect(born).toMatchObject({ plate: 'CU123P', status: 'gevonden', brand: 'Cupra', model: 'Born', electric: true, registeredOn: '2026-11-12', brandId: cupra.id })
    expect(id3).toMatchObject({ brandId: vw.id, brandName: 'Volkswagen' })
    expect(outlander).toMatchObject({ fuel: 'plugin_hybride', electric: false, brandId: null })
    expect(unknown.status).toBe('niet_gevonden')
    expect(invalid.status).toBe('ongeldig')
  })

  it('allows at most 10 plates per request', async () => {
    expect((await admin('POST', '/rdw', { kentekens: Array.from({ length: 11 }, () => 'AB123C') })).status).toBe(422)
  })
})

describe('list, filters and statuses', () => {
  it('filters on dealer, brand, list, status and search, and derives the status', async () => {
    const jan = (await admin('POST', '/klanten', customer())).data.customer
    const piet = (await admin('POST', '/klanten', customer({ voornaam: 'Piet', achternaam: 'Bakker', email: 'piet@voorbeeld.nl', kenteken: 'CU456P', lijst: 'Januari' }))).data.customer
    await admin('POST', '/klanten', customer({ dealerId: broekhuis.dealer.id, merkId: vw.id, voornaam: 'Kees', email: 'kees@voorbeeld.nl', kenteken: 'VW789E' }))
    // Piet booked with the same plate at the same dealer: ingepland.
    await insertBooking(db, { date: '2027-02-10', startTime: '09:00', locationId: gomes.location.id, dealerId: gomes.dealer.id, licensePlate: 'CU456P', email: 'iets@anders.nl' })

    const names = async (query) => (await admin('GET', `/klanten${query}`)).data.customers.map((item) => item.firstName)
    // Sorted on last name, then first name: Bakker, de Vries (Jan), de Vries (Kees).
    expect(await names('')).toEqual(['Piet', 'Jan', 'Kees'])
    expect(await names(`?dealer=${gomes.dealer.id}`)).toEqual(['Piet', 'Jan'])
    expect(await names(`?merk=${vw.id}`)).toEqual(['Kees'])
    expect(await names('?lijst=Januari')).toEqual(['Piet'])
    expect(await names('?status=ingepland')).toEqual(['Piet'])
    expect(await names('?status=nieuw')).toEqual(['Jan', 'Kees'])
    expect(await names('?zoek=bakk')).toEqual(['Piet'])
    expect(await names('?zoek=cu-456')).toEqual(['Piet'])
    expect(await names('?zoek=kees@')).toEqual(['Kees'])

    const detail = (await admin('GET', `/klanten/${piet.id}`)).data
    expect(detail).toMatchObject({ status: 'ingepland', bookedBy: 'kenteken' })
    expect(detail.bookings).toHaveLength(1)
    expect((await admin('GET', `/klanten/${jan.id}`)).data.bookings).toEqual([])

    const overview = (await admin('GET', '/overzicht')).data
    expect(overview.counts).toMatchObject({ nieuw: 2, ingepland: 1, wachtrij: 0 })
    expect(overview.dealers.map((dealer) => dealer.name)).toEqual(['Broekhuis', 'Gomes'])
    expect(overview.production).toBe(false)
  })

  it('counts a booking with only the same address as ingepland, marked as such; rejected bookings do not count', async () => {
    const jan = (await admin('POST', '/klanten', customer())).data.customer
    const booking = await insertBooking(db, { date: '2027-02-10', startTime: '09:00', locationId: gomes.location.id, dealerId: gomes.dealer.id, licensePlate: 'ZZ999Z', email: 'JAN@voorbeeld.nl' })
    expect((await admin('GET', `/klanten/${jan.id}`)).data).toMatchObject({ status: 'ingepland', bookedBy: 'email' })
    await db.update(schema.bookings).set({ status: 'afgewezen' }).where(eq(schema.bookings.id, booking.id))
    expect((await admin('GET', `/klanten/${jan.id}`)).data).toMatchObject({ status: 'nieuw', bookedBy: null })
  })

  it('exports the list as CSV for Excel', async () => {
    await admin('POST', '/klanten', customer())
    const response = await app(new Request('http://localhost:5173/api/beheer/mailing/klanten.csv', { headers: { cookie } }))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('mailing-klanten.csv')
    const text = await response.text()
    expect(text).toContain('Dealer;Merk;Lijst;Voornaam;Achternaam;E-mail;Kenteken;Status')
    expect(text).toContain('Gomes;Cupra;December;Jan;de Vries;jan@voorbeeld.nl;CU-123-P;Nieuw')
  })
})

describe('import', () => {
  const paste = [
    'Naam\tE-mail\tKenteken',
    'Jan de Vries\tjan@voorbeeld.nl\tCU-123-P',
    'Piet Bakker\tpiet@voorbeeld\tCU456P',
    'Anna Smit\tanna@voorbeeld.nl\t12',
    'Kees Jansen\tkees@voorbeeld.nl\tVW789E',
    'Kees Jansen\tkees2@voorbeeld.nl\tvw-789-e',
    'Afgemeld Iemand\tweg@voorbeeld.nl\tXX12XX',
    'J. Visser\tjan@voorbeeld.nl\tXX99XX',
  ].join('\n')

  it('shows recognised rows, errors, duplicates and unsubscribed addresses, and saves nothing', async () => {
    await admin('POST', '/klanten', customer({ kenteken: 'GBXX12', email: 'bestaand@voorbeeld.nl' }))
    await db.insert(mailingUnsubscribes).values({ emailHash: emailHash('weg@voorbeeld.nl'), source: 'afmelding' })
    const { status, data } = await admin('POST', '/import/voorbeeld', { dealerId: gomes.dealer.id, tekst: paste })
    expect(status).toBe(200)
    expect(data.header).toBe(true)
    expect(data.totals).toEqual({ rows: 7, nieuw: 3, fout: 2, dubbel: 1, afgemeld: 1 })
    const byLine = Object.fromEntries(data.rows.map((row) => [row.line, row]))
    expect(byLine[2]).toMatchObject({ state: 'nieuw', firstName: 'Jan', lastName: 'de Vries', licensePlate: 'CU123P' })
    expect(byLine[3]).toMatchObject({ state: 'fout', errors: ['Geen geldig e-mailadres.'] })
    expect(byLine[4]).toMatchObject({ state: 'fout', errors: ['Geen geldig kenteken.'] })
    expect(byLine[6]).toMatchObject({ state: 'dubbel', errors: ['Kenteken staat ook op regel 5.'] })
    expect(byLine[7].state).toBe('afgemeld')
    expect(byLine[8]).toMatchObject({ state: 'nieuw', firstName: null })
    expect(byLine[8].warnings).toEqual(['Zelfde e-mailadres als CU-123-P.', 'Geen voornaam: de aanhef wordt "Beste klant".'])
    expect(await db.select().from(mailingCustomers)).toHaveLength(1)
    expect(memoryOutbox).toHaveLength(0)
  })

  it('marks plates that are already on the dealer list as duplicates', async () => {
    await admin('POST', '/klanten', customer())
    const { data } = await admin('POST', '/import/voorbeeld', { dealerId: gomes.dealer.id, tekst: 'Jan\tjan2@voorbeeld.nl\tCU123P' })
    expect(data.rows[0]).toMatchObject({ state: 'dubbel', errors: ['Kenteken staat al in de lijst van deze dealer.'] })
  })

  it('imports the checked rows with the chosen list and brand, skips duplicates, and sends nothing', async () => {
    await admin('POST', '/klanten', customer())
    const rows = [
      { voornaam: 'Jan', achternaam: 'de Vries', email: 'jan@voorbeeld.nl', kenteken: 'CU123P' },
      { voornaam: 'Kees', achternaam: 'Jansen', email: 'kees@voorbeeld.nl', kenteken: 'VW789E', merkId: vw.id, rdw: { status: 'gevonden', rawBrand: 'VW', rawModel: 'ID.3', fuel: 'elektrisch', registeredOn: '2026-11-25' } },
      { voornaam: null, achternaam: 'Visser', email: 'visser@voorbeeld.nl', kenteken: 'XX99XX', rdw: { status: 'niet_bereikbaar' } },
    ]
    const { status, data } = await admin('POST', '/import', { dealerId: gomes.dealer.id, merkId: cupra.id, lijst: 'Februari', rijen: rows })
    expect(status).toBe(200)
    expect(data).toEqual({ added: 2, skipped: [{ licensePlate: 'CU-123-P', reason: 'dubbel' }] })
    const list = (await admin('GET', '/klanten?lijst=Februari')).data.customers
    expect(list.map((item) => [item.licensePlate, item.brand.name, item.rdw.status, item.status])).toEqual([
      ['VW789E', 'Volkswagen', 'gevonden', 'nieuw'],
      ['XX99XX', 'Cupra', 'niet_bereikbaar', 'nieuw'],
    ])
    expect(list[0].rdw).toMatchObject({ electric: true, registeredOn: '2026-11-25', model: 'ID.3' })
    expect(memoryOutbox).toHaveLength(0)
  })

  it('deletes a whole list', async () => {
    await admin('POST', '/klanten', customer())
    await admin('POST', '/klanten', customer({ kenteken: 'CU456P', lijst: 'Januari' }))
    expect((await admin('POST', '/lijsten/verwijderen', { lijst: 'December' })).data).toEqual({ count: 1 })
    expect((await admin('GET', '/klanten')).data.customers.map((item) => item.list)).toEqual(['Januari'])
  })

  it('refuses an empty paste', async () => {
    expect((await admin('POST', '/import/voorbeeld', { dealerId: gomes.dealer.id, tekst: '' })).status).toBe(422)
  })
})

describe('removing and Recent verwijderd', () => {
  it('removes customers to Recent verwijderd, out of the list and counts, and puts them back', async () => {
    const anna = (await admin('POST', '/klanten', customer({ voornaam: 'Anna', email: 'anna@voorbeeld.nl', kenteken: 'CU123P' }))).data.customer
    const bert = (await admin('POST', '/klanten', customer({ voornaam: 'Bert', email: 'bert@voorbeeld.nl', kenteken: 'CU456P' }))).data.customer
    const removed = await admin('POST', '/klanten/verwijderen', { ids: [anna.id] })
    expect(removed.data).toEqual({ count: 1 })

    const list = await admin('GET', '/klanten')
    expect(list.data.customers.map((item) => item.id)).toEqual([bert.id])
    const overview = await admin('GET', '/overzicht')
    expect(overview.data.counts.nieuw).toBe(1)
    expect(overview.data.deletedCount).toBe(1)

    const deleted = await admin('GET', '/verwijderd')
    expect(deleted.data.customers).toHaveLength(1)
    expect(deleted.data.customers[0]).toMatchObject({ id: anna.id, deletedOn: '2027-02-01', purgeOn: '2027-03-03' })

    // The detail page still opens and says so.
    expect((await admin('GET', `/klanten/${anna.id}`)).data.deletedAt).not.toBeNull()

    // Adding the same plate again points to Recent verwijderd.
    const again = await admin('POST', '/klanten', customer({ email: 'anna@voorbeeld.nl', kenteken: 'CU123P' }))
    expect(again.status).toBe(409)
    expect(again.data.fields.kenteken).toBe('Dit kenteken staat in Recent verwijderd. Zet de klant daar terug.')
    const preview = await admin('POST', '/import/voorbeeld', { dealerId: gomes.dealer.id, tekst: 'Naam\tE-mail\tKenteken\nAnna\tanna@voorbeeld.nl\tCU-123-P' })
    expect(preview.data.rows[0]).toMatchObject({ state: 'dubbel', errors: ['Dit kenteken staat in Recent verwijderd. Zet de klant daar terug.'] })

    const restored = await admin('POST', '/verwijderd/terugzetten', { ids: [anna.id] })
    expect(restored.data).toEqual({ count: 1 })
    expect((await admin('GET', '/klanten')).data.customers).toHaveLength(2)
    expect((await admin('GET', '/verwijderd')).data.customers).toHaveLength(0)
  })

  it('DELETE on one customer also goes to Recent verwijderd, and nothing is sent to removed customers', async () => {
    const anna = (await admin('POST', '/klanten', customer({ email: 'anna@voorbeeld.nl', kenteken: 'CU123P' }))).data.customer
    expect((await admin('DELETE', `/klanten/${anna.id}`)).status).toBe(200)
    const [row] = await db.select().from(mailingCustomers)
    expect(row.deletedAt).not.toBeNull()
    const preview = await admin('POST', '/verzenden/voorbeeld', { ids: [anna.id] })
    expect(preview.data.eligible).toBe(0)
  })

  it('removes selected customers for good by hand, but only those under Recent verwijderd', async () => {
    const anna = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'anna@voorbeeld.nl', licensePlate: 'CU123P', deletedAt: new Date('2027-01-30T09:00:00Z') })
    const bert = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'bert@voorbeeld.nl', licensePlate: 'CU456P', deletedAt: new Date('2027-01-30T09:00:00Z') })
    const carla = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'carla@voorbeeld.nl', licensePlate: 'CU789P' })
    // Carla is still on the list: she is never removed this way, even when her id is sent along.
    const result = await admin('POST', '/verwijderd/definitief', { ids: [anna.id, carla.id] })
    expect(result.data).toEqual({ count: 1 })
    const rows = await db.select().from(mailingCustomers)
    expect(rows.map((item) => item.id).sort()).toEqual([bert.id, carla.id].sort())
    expect((await admin('GET', '/verwijderd')).data.customers.map((item) => item.id)).toEqual([bert.id])
    expect((await admin('POST', '/verwijderd/definitief', { ids: [] })).status).toBe(422)
  })

  it('removes customers for good after 30 days, also without the cron', async () => {
    const anna = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'anna@voorbeeld.nl', licensePlate: 'CU123P', deletedAt: new Date('2027-01-02T08:59:00Z') })
    const bert = await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, email: 'bert@voorbeeld.nl', licensePlate: 'CU456P', deletedAt: new Date('2027-01-03T09:00:00Z') })
    const deleted = await admin('GET', '/verwijderd')
    expect(deleted.data.customers.map((item) => item.id)).toEqual([bert.id])
    const rows = await db.select().from(mailingCustomers)
    expect(rows.map((item) => item.id)).toEqual([bert.id])
    expect(rows.some((item) => item.id === anna.id)).toBe(false)
  })
})

