import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { fetchPdf, pdfText } from '../helpers/pdf.js'
import { createBrand, createDealer } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { clearMemoryOutbox } from '../../server/mail/mailer.js'

const { contractors, contractorAvailability, plannings } = schema
// Monday 1 February 2027, 10:00 in Amsterdam.
let now = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => now })

let db, close, admin, gomes, mossel
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  now = new Date('2027-02-01T09:00:00Z')
  admin = await login(app)
  const ford = await createBrand(db, 'Ford')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  mossel = await createDealer(db, { name: 'Van Mossel', brandIds: [ford.id], city: 'Breda' })
})

// Plans and confirms a contractor on a date through the dashboard API.
async function work(trainer, date, location, feeCents) {
  await db.insert(contractorAvailability).values({ contractorId: trainer.id, date }).onConflictDoNothing()
  const days = await call(app, 'GET', `/api/beheer/dag/${date}`, { cookie: admin })
  if (!days.data.locations.some((item) => item.location.id === location.id)) {
    await call(app, 'POST', `/api/beheer/dag/${date}/locaties`, { cookie: admin, body: { vestigingId: location.id, pauzeAan: true } })
  }
  const planned = await call(app, 'POST', `/api/beheer/dag/${date}/planningen`, { cookie: admin, body: { vestigingId: location.id, opdrachtnemerId: trainer.id, vergoedingCenten: feeCents } })
  expect(planned.status).toBe(200)
  const confirmed = await call(app, 'POST', `/api/beheer/dag/${date}/bevestigen`, { cookie: admin, body: { nulBevestigd: true } })
  expect(confirmed.status).toBe(200)
}

describe('my fees', () => {
  it('lists only the confirmed days of the month with a total to the cent', async () => {
    const trainer = await newContractor(app, admin, { voornaam: 'Sanne', achternaam: 'de Boer' })
    await work(trainer, '2027-02-10', gomes.location, 32050)
    await work(trainer, '2027-02-03', mossel.location, 16025)
    await work(trainer, '2027-03-02', gomes.location, 32000)
    // A concept and a cancelled day do not count.
    await db.insert(contractorAvailability).values({ contractorId: trainer.id, date: '2027-02-11' })
    await call(app, 'POST', '/api/beheer/dag/2027-02-11/locaties', { cookie: admin, body: { vestigingId: gomes.location.id, pauzeAan: true } })
    await call(app, 'POST', '/api/beheer/dag/2027-02-11/planningen', { cookie: admin, body: { vestigingId: gomes.location.id, opdrachtnemerId: trainer.id, vergoedingCenten: 99900 } })
    await work(trainer, '2027-02-12', gomes.location, 50000)
    const [cancelled] = await db.select().from(plannings).where(eq(plannings.date, '2027-02-12'))
    await call(app, 'DELETE', `/api/beheer/planningen/${cancelled.id}`, { cookie: admin })

    const fees = await call(app, 'GET', '/api/portal/vergoedingen?maand=2027-02', { cookie: trainer.cookie })
    expect(fees.status).toBe(200)
    expect(fees.data.days.map((item) => [item.date, item.feeCents, item.dealerName])).toEqual([
      ['2027-02-03', 16025, 'Van Mossel'],
      ['2027-02-10', 32050, 'Gomes'],
    ])
    expect(fees.data.totalCents).toBe(48075)
    expect(fees.data.days.map((item) => item.projectNumber)).toEqual([`${trainer.letter}02022027`, `${trainer.letter}02012027`])
    expect(fees.data.kind).toBe('zzp')
    // Without a month: the current month.
    expect((await call(app, 'GET', '/api/portal/vergoedingen', { cookie: trainer.cookie })).data.month).toBe('2027-02')
    expect((await call(app, 'GET', '/api/portal/vergoedingen?maand=2027-13', { cookie: trainer.cookie })).status).toBe(422)
  })

  it('a contractor never sees the fees or project numbers of another one', async () => {
    const sanne = await newContractor(app, admin)
    const bram = await newContractor(app, admin)
    await work(sanne, '2027-02-10', gomes.location, 32000)
    await work(bram, '2027-02-10', mossel.location, 45000)
    const mine = await call(app, 'GET', `/api/portal/vergoedingen?maand=2027-02&opdrachtnemer=${sanne.id}`, { cookie: bram.cookie })
    expect(mine.data.days).toHaveLength(1)
    expect(mine.data.totalCents).toBe(45000)
    expect(JSON.stringify(mine.data)).not.toContain(sanne.letter + '02')
    const pdf = await fetchPdf(app, '/api/portal/vergoedingen.pdf?maand=2027-02', bram.cookie)
    expect(pdfText(pdf.bytes)).not.toContain(`${sanne.letter}02012027`)
    // Without a session: nothing.
    expect((await call(app, 'GET', '/api/portal/vergoedingen?maand=2027-02')).status).toBe(401)
    expect((await fetchPdf(app, '/api/portal/vergoedingen.pdf?maand=2027-02', '')).status).toBe(401)
  })

  it('a changed default fee does not change days that are already planned', async () => {
    const trainer = await newContractor(app, admin)
    await work(trainer, '2027-02-10', gomes.location, 30000)
    await call(app, 'PATCH', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin, body: { standaardVergoedingCenten: 40000 } })
    const [row] = await db.select().from(contractors).where(eq(contractors.id, trainer.id))
    expect(row.defaultFeeCents).toBe(40000)
    const fees = await call(app, 'GET', '/api/portal/vergoedingen?maand=2027-02', { cookie: trainer.cookie })
    expect(fees.data.days[0].feeCents).toBe(30000)
  })

  it('the month as PDF: days, project numbers, total and excl. btw for zzp', async () => {
    const trainer = await newContractor(app, admin, { voornaam: 'Zoë', achternaam: 'Łukasz' })
    await work(trainer, '2027-02-10', gomes.location, 32050)
    await work(trainer, '2027-02-17', mossel.location, 100000)
    const pdf = await fetchPdf(app, '/api/portal/vergoedingen.pdf?maand=2027-02', trainer.cookie)
    expect(pdf.status).toBe(200)
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    expect(pdf.headers.get('content-disposition')).toBe(`attachment; filename="vergoedingen-${trainer.letter}-2027-02.pdf"`)
    expect(pdf.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(pdf.bytes.subarray(0, 5)).toString()).toBe('%PDF-')
    const text = pdfText(pdf.bytes)
    expect(text).toContain('Vergoedingen februari 2027')
    // A character outside the standard PDF font does not break the PDF.
    expect(text).toContain(`Zoë Lukasz (${trainer.letter})`)
    expect(text).toContain('Bedragen exclusief btw.')
    expect(text).toContain('10 februari 2027')
    expect(text).toContain(`${trainer.letter}02012027`)
    expect(text).toContain(`${trainer.letter}02022027`)
    expect(text).toContain('€ 320,50')
    expect(text).toContain('€ 1.000,00')
    expect(text).toContain('Totaal (2 dagen)')
    expect(text).toContain('€ 1.320,50')
    // An empty month still gives a PDF.
    const empty = await fetchPdf(app, '/api/portal/vergoedingen.pdf?maand=2027-05', trainer.cookie)
    expect(pdfText(empty.bytes)).toContain('In deze maand zijn geen bevestigde dagen.')
  })
})

describe('fees in the dashboard', () => {
  it('per contractor per month, filtered on month and contractor', async () => {
    const sanne = await newContractor(app, admin)
    const bram = await newContractor(app, admin)
    await work(sanne, '2027-02-10', gomes.location, 32000)
    await work(sanne, '2027-02-11', gomes.location, 16000)
    await work(bram, '2027-02-10', mossel.location, 45000)
    await work(bram, '2027-03-10', mossel.location, 45000)
    // Oscar himself never appears.
    await call(app, 'POST', '/api/beheer/dag/2027-02-10/planningen', { cookie: admin, body: { vestigingId: gomes.location.id, opdrachtnemerId: null } })
    await call(app, 'POST', '/api/beheer/dag/2027-02-10/bevestigen', { cookie: admin, body: {} })

    const all = await call(app, 'GET', '/api/beheer/vergoedingen?maand=2027-02', { cookie: admin })
    expect(all.status).toBe(200)
    expect(all.data.groups.map((group) => [group.contractor.id, group.days.length, group.totalCents])).toEqual([
      [sanne.id, 2, 48000],
      [bram.id, 1, 45000],
    ])
    expect(all.data.totalCents).toBe(93000)
    expect(all.data.contractors.map((item) => item.id)).toEqual([sanne.id, bram.id])

    const one = await call(app, 'GET', `/api/beheer/vergoedingen?maand=2027-02&opdrachtnemer=${bram.id}`, { cookie: admin })
    expect(one.data.groups).toHaveLength(1)
    expect(one.data.totalCents).toBe(45000)
    expect((await call(app, 'GET', '/api/beheer/vergoedingen?maand=2027-02', { cookie: sanne.cookie })).status).toBe(401)
  })
})
