import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { createBrand, createDealer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { clearMemoryOutbox } from '../../server/mail/mailer.js'
import { fetchPdf, pdfText } from '../helpers/pdf.js'

const { contractorAvailability, plannings, presence } = schema
const DATE = '2027-02-10'
// Wednesday 10 February 2027, 07:30 in Amsterdam: before the first time slot.
let now = new Date('2027-02-10T06:30:00Z')
const app = createApp({ now: () => now })
// A real (1 by 1 pixel) PNG.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const SIGNATURE = `data:image/png;base64,${PNG_BASE64}`

let db, close, admin, gomes, mossel, key = 0
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  // Planning happens before the day.
  now = new Date('2027-02-01T09:00:00Z')
  admin = await login(app)
  const ford = await createBrand(db, 'Ford')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  mossel = await createDealer(db, { name: 'Van Mossel', brandIds: [ford.id], city: 'Breda' })
})

const nextKey = () => `sleutel-${String(++key).padStart(12, '0')}`

async function plan(trainer, location = gomes.location) {
  await db.insert(contractorAvailability).values({ contractorId: trainer.id, date: DATE }).onConflictDoNothing()
  const day = await call(app, 'GET', `/api/beheer/dag/${DATE}`, { cookie: admin })
  if (!day.data.locations.some((item) => item.location.id === location.id)) {
    await call(app, 'POST', `/api/beheer/dag/${DATE}/locaties`, { cookie: admin, body: { vestigingId: location.id, pauzeAan: true } })
  }
  await call(app, 'POST', `/api/beheer/dag/${DATE}/planningen`, { cookie: admin, body: { vestigingId: location.id, opdrachtnemerId: trainer.id, vergoedingCenten: 30000 } })
  await call(app, 'POST', `/api/beheer/dag/${DATE}/bevestigen`, { cookie: admin, body: {} })
  const [row] = await db.select().from(plannings).where(eq(plannings.contractorId, trainer.id))
  return row
}

const customer = (dealer, startTime, firstName) =>
  insertBooking(db, { date: DATE, startTime, endTime: '00:00', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'goedgekeurd', firstName, lastName: 'Klant' })

const register = (trainer, bookingId, body) => call(app, 'POST', `/api/portal/presentie/${bookingId}`, { cookie: trainer.cookie, body: { sleutel: nextKey(), ...body } })

describe('presence by the contractor', () => {
  it('any customer of his location, at any moment of the day and in any order, also before the time slot', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer)
    const late = await customer(gomes, '15:15', 'Laat')
    const early = await customer(gomes, '09:00', 'Vroeg')
    now = new Date('2027-02-10T06:30:00Z')
    const first = await register(trainer, late.id, { status: 'aanwezig', handtekening: SIGNATURE })
    expect(first.status).toBe(200)
    expect(first.data.presence).toMatchObject({ status: 'aanwezig', hasSignature: true })
    expect((await register(trainer, early.id, { status: 'niet_aanwezig' })).status).toBe(200)
    const [row] = await db.select().from(presence).where(eq(presence.bookingId, late.id))
    // The real moment is stored next to the planned slot.
    expect(row.registeredAt.toISOString()).toBe('2027-02-10T06:30:00.000Z')
  })

  it('needs a signature for "aanwezig"; "niet aanwezig" can become "aanwezig"; a signature is final', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer)
    const booking = await customer(gomes, '10:15', 'Anna')
    now = new Date('2027-02-10T10:00:00Z')
    expect((await register(trainer, booking.id, { status: 'aanwezig' })).status).toBe(422)
    // Something that only looks like a PNG data URL is refused.
    expect((await register(trainer, booking.id, { status: 'aanwezig', handtekening: `data:image/png;base64,${Buffer.from('geen afbeelding').toString('base64')}` })).status).toBe(422)
    expect((await register(trainer, booking.id, { status: 'niet_aanwezig' })).status).toBe(200)
    expect((await register(trainer, booking.id, { status: 'aanwezig', handtekening: SIGNATURE })).status).toBe(200)
    const again = await register(trainer, booking.id, { status: 'niet_aanwezig' })
    expect(again.status).toBe(409)
    expect(again.data.message).toContain('al als aanwezig')
  })

  it('the same key twice is stored once (double tap or a resend after a lost connection)', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer)
    const booking = await customer(gomes, '10:15', 'Anna')
    now = new Date('2027-02-10T10:00:00Z')
    const body = { sleutel: 'dubbel-tikken-0000001', status: 'aanwezig', handtekening: SIGNATURE }
    const [one, two] = await Promise.all([
      call(app, 'POST', `/api/portal/presentie/${booking.id}`, { cookie: trainer.cookie, body }),
      call(app, 'POST', `/api/portal/presentie/${booking.id}`, { cookie: trainer.cookie, body }),
    ])
    expect([one.status, two.status].sort()).toEqual([200, 200])
    expect(await db.select().from(presence).where(eq(presence.bookingId, booking.id))).toHaveLength(1)
  })

  it('a registration made offline on the day is accepted later with the time of the phone', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer)
    const booking = await customer(gomes, '10:15', 'Anna')
    now = new Date('2027-02-11T08:00:00Z')
    const result = await register(trainer, booking.id, { status: 'niet_aanwezig', tijdstip: '2027-02-10T10:20:00+01:00' })
    expect(result.status).toBe(200)
    // A registration claiming a time on another day is refused.
    expect((await register(trainer, booking.id, { status: 'niet_aanwezig' })).status).toBe(409)
  })

  it('never for another day, another location or someone else', async () => {
    const trainer = await newContractor(app, admin)
    const other = await newContractor(app, admin)
    await plan(trainer)
    await plan(other, mossel.location)
    const own = await customer(gomes, '10:15', 'Eigen')
    const foreign = await customer(mossel, '10:15', 'Ander')
    now = new Date('2027-02-09T10:00:00Z')
    expect((await register(trainer, own.id, { status: 'niet_aanwezig' })).status).toBe(409)
    now = new Date('2027-02-10T10:00:00Z')
    expect((await register(trainer, foreign.id, { status: 'niet_aanwezig' })).status).toBe(404)
    expect((await call(app, 'POST', `/api/portal/presentie/${own.id}`, { body: { sleutel: nextKey(), status: 'niet_aanwezig' } })).status).toBe(401)
  })

  it('after "Dag afronden" the contractor can change nothing, Oscar can (marked as adjusted)', async () => {
    const trainer = await newContractor(app, admin)
    const planning = await plan(trainer)
    const anna = await customer(gomes, '10:15', 'Anna')
    const bert = await customer(gomes, '11:30', 'Bert')
    now = new Date('2027-02-10T10:00:00Z')
    await register(trainer, anna.id, { status: 'niet_aanwezig' })
    const finished = await call(app, 'POST', `/api/portal/dagen/${planning.id}/afronden`, { cookie: trainer.cookie, body: {} })
    expect(finished.status).toBe(200)
    expect(finished.data.finalized.by).toBe(`${trainer.firstName} ${trainer.lastName}`)
    expect(finished.data.canRegister).toBe(false)
    const refused = await register(trainer, bert.id, { status: 'niet_aanwezig' })
    expect(refused.status).toBe(409)
    expect(refused.data.message).toContain('afgerond')

    const byOwner = await call(app, 'POST', `/api/beheer/presentie/${anna.id}`, { cookie: admin, body: { status: 'aanwezig', handtekening: SIGNATURE } })
    expect(byOwner.status).toBe(200)
    const line = byOwner.data.locations[0].customers.find((item) => item.id === anna.id)
    expect(line.presence).toMatchObject({ status: 'aanwezig', adjusted: true, registeredBy: 'Oscar Spermon' })
    const image = await app(new Request(`http://localhost:5173/api/beheer/presentie/${anna.id}/handtekening`, { headers: { cookie: admin, host: 'localhost:5173' } }))
    expect(image.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await image.arrayBuffer()).toString('base64')).toBe(PNG_BASE64)
    // A contractor never gets a signature from the dashboard.
    expect((await call(app, 'GET', `/api/beheer/presentie/${anna.id}/handtekening`, { cookie: trainer.cookie })).status).toBe(401)

    // Oscar can open the day again.
    await call(app, 'POST', `/api/beheer/dag/${DATE}/locaties/${gomes.location.id}/heropenen`, { cookie: admin, body: {} })
    expect((await register(trainer, bert.id, { status: 'niet_aanwezig' })).status).toBe(200)
  })

  it('a day cannot be finished before it starts', async () => {
    const trainer = await newContractor(app, admin)
    const planning = await plan(trainer)
    const early = await call(app, 'POST', `/api/portal/dagen/${planning.id}/afronden`, { cookie: trainer.cookie, body: {} })
    expect(early.status).toBe(409)
  })
})

describe('presence reports in the dashboard', () => {
  async function finishedDay() {
    const trainer = await newContractor(app, admin, { voornaam: 'Tessa', achternaam: 'Trainer' })
    const other = await newContractor(app, admin, { voornaam: 'Bas', achternaam: 'Breda' })
    const planning = await plan(trainer)
    await plan(other, mossel.location)
    const anna = await insertBooking(db, { date: DATE, startTime: '09:00', endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Anna', lastName: 'Aanwezig', licensePlate: 'AB123C', mobile: '0612121212', email: 'anna@voorbeeld.nl' })
    const bert = await insertBooking(db, { date: DATE, startTime: '10:15', endTime: '11:30', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Bert', lastName: 'Weg' })
    await insertBooking(db, { date: DATE, startTime: '09:00', endTime: '10:15', locationId: mossel.location.id, dealerId: mossel.dealer.id, status: 'goedgekeurd', firstName: 'Carla', lastName: 'Breda' })
    now = new Date('2027-02-10T10:00:00Z')
    await register(trainer, anna.id, { status: 'aanwezig', handtekening: SIGNATURE })
    await register(trainer, bert.id, { status: 'niet_aanwezig' })
    await call(app, 'POST', `/api/portal/dagen/${planning.id}/afronden`, { cookie: trainer.cookie, body: {} })
    return { trainer, anna, planning }
  }

  it('shows only finished days, filtered on period, dealer and trainer', async () => {
    const { trainer } = await finishedDay()
    const all = await call(app, 'GET', '/api/beheer/presentie?van=2027-02-01&tot=2027-02-28', { cookie: admin })
    expect(all.status).toBe(200)
    // Van Mossel was not finished.
    expect(all.data.days.map((day) => day.dealer.name)).toEqual(['Gomes'])
    expect(all.data.present).toBe(1)
    const [day] = all.data.days
    expect(day.lines.map((line) => [line.customerName, line.status, line.hasSignature])).toEqual([
      ['Anna Aanwezig', 'aanwezig', true],
      ['Bert Weg', 'niet_aanwezig', false],
    ])
    expect(JSON.stringify(all.data.days)).not.toContain('base64')
    expect((await call(app, 'GET', `/api/beheer/presentie?van=2027-02-01&tot=2027-02-28&dealer=${mossel.dealer.id}`, { cookie: admin })).data.days).toHaveLength(0)
    expect((await call(app, 'GET', `/api/beheer/presentie?van=2027-02-01&tot=2027-02-28&opdrachtnemer=${trainer.id}`, { cookie: admin })).data.days).toHaveLength(1)
    expect((await call(app, 'GET', '/api/beheer/presentie?van=2027-02-11', { cookie: admin })).data.days).toHaveLength(0)
    expect((await call(app, 'GET', '/api/beheer/presentie?van=gisteren', { cookie: admin })).status).toBe(422)
    expect((await call(app, 'GET', '/api/beheer/presentie', { cookie: trainer.cookie })).status).toBe(401)
  })

  it('gives the signatures of one day in one request, never to a trainer and never cached', async () => {
    const { trainer, anna } = await finishedDay()
    const [day] = (await call(app, 'GET', '/api/beheer/presentie?van=2027-02-01&tot=2027-02-28', { cookie: admin })).data.days
    const ids = day.lines.map((line) => line.bookingId ?? line.id)
    const batch = await call(app, 'GET', `/api/beheer/presentie/handtekeningen?ids=${ids.join(',')},abc,-1`, { cookie: admin })
    expect(batch.status).toBe(200)
    expect(batch.headers.get('cache-control')).toContain('no-store')
    // Only Anna signed; Bert (niet aanwezig) has no signature.
    expect(Object.keys(batch.data.signatures)).toEqual([String(anna.id)])
    expect(batch.data.signatures[anna.id]).toBe(SIGNATURE)
    expect((await call(app, 'GET', '/api/beheer/presentie/handtekeningen?ids=', { cookie: admin })).data).toEqual({ signatures: {} })
    expect((await call(app, 'GET', `/api/beheer/presentie/handtekeningen?ids=${anna.id}`, { cookie: trainer.cookie })).status).toBe(401)
  })

  it('the PDF has the dealer, period, total and lines, and no phone, e-mail, fee or project number', async () => {
    const { planning } = await finishedDay()
    const pdf = await fetchPdf(app, `/api/beheer/presentie.pdf?van=2027-02-01&tot=2027-02-28&dealer=${gomes.dealer.id}`, admin)
    expect(pdf.status).toBe(200)
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    const text = pdfText(pdf.bytes)
    for (const expected of ['Presentielijst trainingen', 'Dealer: Gomes', 'Periode: 01-02-2027 tot en met 28-02-2027', 'Totaal aanwezige klanten: 1', 'Anna Aanwezig', 'AB-123-C', 'Tessa Trainer', 'Aanwezig', 'Bert Weg', 'Niet aanwezig', '10-02-2027', '11:00']) {
      expect(text).toContain(expected)
    }
    for (const secret of ['0612121212', '06 12121212', 'anna@voorbeeld.nl', '300,00', planning.projectNumber, 'Carla']) expect(text).not.toContain(secret)

    // Downloaded: Opruimen no longer warns about this day.
    now = new Date('2027-09-01T10:00:00Z')
    // Months later the old session has expired.
    admin = await login(app)
    expect((await call(app, 'GET', '/api/beheer/presentie/opruimen?maanden=6', { cookie: admin })).data.undownloaded).toBe(0)
  })

  it('Opruimen warns about lists never downloaded and wipes the signatures of cleaned bookings', async () => {
    const { anna } = await finishedDay()
    now = new Date('2027-09-01T10:00:00Z')
    admin = await login(app)
    const check = await call(app, 'GET', '/api/beheer/presentie/opruimen?maanden=6', { cookie: admin })
    expect(check.data).toEqual({ cutoff: '2027-03-01', undownloaded: 1 })
    await call(app, 'POST', '/api/beheer/opruimen', { cookie: admin, body: { maanden: 6 } })
    const [row] = await db.select().from(presence).where(eq(presence.bookingId, anna.id))
    expect(row.status).toBe('aanwezig')
    expect(row.signature).toBeNull()
  })
})
