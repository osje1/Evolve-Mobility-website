import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { createBrand, createDealer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { clearMemoryOutbox, memoryOutbox, setMemoryFailure } from '../../server/mail/mailer.js'
import { pushOutbox, usePushTestSender } from '../../server/portal/push.js'

const { contractorAvailability, plannings, planningNotices } = schema
// Monday 1 February 2027, 10:00 in Amsterdam.
let now = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => now })
const DATE = '2027-02-10'
const SECRET = 'portal-cron-secret-for-tests-0123456789'

let db, close, admin, gomes, mossel
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  setMemoryFailure(false)
  usePushTestSender(true)
  process.env.CRON_SECRET = SECRET
  now = new Date('2027-02-01T09:00:00Z')
  admin = await login(app)
  const ford = await createBrand(db, 'Ford')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  mossel = await createDealer(db, { name: 'Van Mossel', brandIds: [ford.id], city: 'Breda' })
})
afterEach(() => {
  usePushTestSender(false)
  setMemoryFailure(false)
  delete process.env.CRON_SECRET
})

async function plan(trainer, { date = DATE, location = gomes.location, feeCents = 32000, confirm = true } = {}) {
  await db.insert(contractorAvailability).values({ contractorId: trainer.id, date }).onConflictDoNothing()
  const day = await call(app, 'GET', `/api/beheer/dag/${date}`, { cookie: admin })
  if (!day.data.locations.some((item) => item.location.id === location.id)) {
    await call(app, 'POST', `/api/beheer/dag/${date}/locaties`, { cookie: admin, body: { vestigingId: location.id, pauzeAan: true } })
  }
  await call(app, 'POST', `/api/beheer/dag/${date}/planningen`, { cookie: admin, body: { vestigingId: location.id, opdrachtnemerId: trainer.id, vergoedingCenten: feeCents } })
  if (confirm) expect((await call(app, 'POST', `/api/beheer/dag/${date}/bevestigen`, { cookie: admin, body: {} })).status).toBe(200)
  const [row] = await db.select().from(plannings).where(eq(plannings.contractorId, trainer.id)).orderBy(plannings.id)
  return row
}

const links = async (trainer) => (await call(app, 'GET', '/api/portal/agenda', { cookie: trainer.cookie })).data
const feed = (url) => call(app, 'GET', new URL(url).pathname)
const cron = (secret = SECRET) => call(app, 'GET', '/api/portal/cron', { headers: secret === null ? {} : { authorization: `Bearer ${secret}` } })

describe('calendar feed', () => {
  it('two first visits at the same time get the same working link', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer)
    const results = await Promise.all([links(trainer), links(trainer), links(trainer)])
    expect(new Set(results.map((item) => item.feed)).size).toBe(1)
    expect((await feed(results[0].feed)).status).toBe(200)
  })

  it('works without logging in, with address and times, and without customer data, fee or concepts', async () => {
    const trainer = await newContractor(app, admin)
    await plan(trainer, { feeCents: 32123 })
    await plan(trainer, { date: '2027-02-11', confirm: false })
    await insertBooking(db, { date: DATE, startTime: '09:00', endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id, firstName: 'Klaasje', lastName: 'Geheim', email: 'klaasje@voorbeeld.nl', mobile: '0611111111', licensePlate: 'GG111G' })
    const data = await links(trainer)
    expect(data.feed).toMatch(/^http:\/\/localhost:\d+\/api\/portal\/agenda\/[A-Za-z0-9_-]{43}\.ics$/)
    expect(data.apple.startsWith('webcal://')).toBe(true)
    expect(data.google).toContain('calendar.google.com')
    expect(data.outlook).toContain('outlook.live.com')
    expect(data.connected).toBe(false)
    // The same link when the page is opened again.
    expect((await links(trainer)).feed).toBe(data.feed)

    const response = await feed(data.feed)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/calendar; charset=utf-8')
    const ics = response.data
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).toContain('DTSTART;TZID=Europe/Amsterdam:20270210T090000')
    expect(ics).toContain('DTEND;TZID=Europe/Amsterdam:20270210T170000')
    expect(ics).toContain('Stationsweg 10')
    expect(ics).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H')
    expect(ics).toContain('/portal/dag/')
    for (const secret of ['Klaasje', 'Geheim', 'klaasje@', '0611111111', 'GG111G', 'GG-111-G', '321,23', '32123']) expect(ics).not.toContain(secret)

    // Fetching marks the calendar as linked: the notice on the home screen goes away.
    expect((await links(trainer)).connected).toBe(true)
    expect((await call(app, 'GET', '/api/portal/overzicht', { cookie: trainer.cookie })).data.showCalendarNotice).toBe(false)
  })

  it('a change updates the same item and a cancellation removes it', async () => {
    const trainer = await newContractor(app, admin)
    const planning = await plan(trainer)
    const { feed: url } = await links(trainer)
    const before = (await feed(url)).data
    expect(before).toContain(`UID:planning-${planning.id}@evolvemobility.nl`)
    expect(before).toContain('SEQUENCE:1')

    await call(app, 'POST', `/api/beheer/dag/${DATE}/locaties`, { cookie: admin, body: { vestigingId: mossel.location.id, pauzeAan: true } })
    await call(app, 'PATCH', `/api/beheer/planningen/${planning.id}`, { cookie: admin, body: { vestigingId: mossel.location.id } })
    const moved = (await feed(url)).data
    expect(moved.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(moved).toContain(`UID:planning-${planning.id}@evolvemobility.nl`)
    expect(moved).toContain('SEQUENCE:2')
    expect(moved).toContain('Breda')

    await call(app, 'DELETE', `/api/beheer/planningen/${planning.id}`, { cookie: admin })
    expect((await feed(url)).data).not.toContain('BEGIN:VEVENT')
  })

  it('stops after renewing the link and after blocking; never shows another contractor', async () => {
    const trainer = await newContractor(app, admin)
    const other = await newContractor(app, admin)
    await plan(trainer)
    await plan(other, { location: mossel.location })
    const first = (await links(trainer)).feed
    expect((await feed(first)).data).not.toContain('Breda')

    const renewed = await call(app, 'POST', '/api/portal/agenda/vernieuwen', { cookie: trainer.cookie, body: {} })
    expect(renewed.data.feed).not.toBe(first)
    expect((await feed(first)).status).toBe(404)
    expect((await feed(renewed.data.feed)).status).toBe(200)

    await call(app, 'POST', `/api/beheer/opdrachtnemers/${trainer.id}/blokkeren`, { cookie: admin, body: {} })
    expect((await feed(renewed.data.feed)).status).toBe(404)
    await call(app, 'POST', `/api/beheer/opdrachtnemers/${trainer.id}/deblokkeren`, { cookie: admin, body: {} })
    expect((await feed(renewed.data.feed)).status).toBe(404)
    // A made up token never works.
    expect((await call(app, 'GET', `/api/portal/agenda/${'a'.repeat(43)}.ics`)).status).toBe(404)
    expect((await call(app, 'GET', '/api/portal/agenda')).status).toBe(401)
  })
})

describe('daily job: reminders, retries and push', () => {
  it('refuses a missing or wrong secret', async () => {
    expect((await cron(null)).status).toBe(401)
    expect((await cron(`${SECRET}x`)).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await cron('')).status).toBe(401)
  })

  it('sends one reminder per planning for tomorrow, by mail and push, also when it runs twice', async () => {
    const trainer = await newContractor(app, admin)
    const blocked = await newContractor(app, admin)
    const planning = await plan(trainer)
    await plan(blocked, { location: mossel.location })
    await call(app, 'POST', '/api/portal/push', { cookie: trainer.cookie, body: { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } } })
    await call(app, 'POST', `/api/beheer/opdrachtnemers/${blocked.id}/blokkeren`, { cookie: admin, body: {} })
    clearMemoryOutbox()
    pushOutbox.length = 0

    // Tuesday 9 February, 17:00 in Amsterdam (16:00 UTC).
    now = new Date('2027-02-09T16:00:00Z')
    const first = await cron()
    expect(first.status).toBe(200)
    expect(first.data.reminders.reminders).toBe(1)
    await cron()
    const reminders = memoryOutbox.filter((mail) => mail.subject.startsWith('Morgen'))
    expect(reminders).toHaveLength(1)
    expect(reminders[0].to).toBe(trainer.email)
    expect(reminders[0].text).toContain('09:00')
    expect(reminders[0].text).toContain('Stationsweg 10')
    expect(reminders[0].text).not.toContain('320,00')
    expect(pushOutbox).toHaveLength(1)
    expect(pushOutbox[0]).toMatchObject({ url: `/portal/dag/${planning.id}` })
    expect(pushOutbox[0].body).toContain('Morgen om 09:00')
  })

  it('a mail that fails stays visible in the dashboard and is sent again later', async () => {
    const trainer = await newContractor(app, admin)
    setMemoryFailure({ ok: false, error: 'rate_limit_exceeded', outcome: 'refused' })
    await plan(trainer)
    const failed = await call(app, 'GET', '/api/beheer/planning-meldingen', { cookie: admin })
    expect(failed.data.count).toBe(1)
    expect(failed.data.items[0]).toMatchObject({ type: 'ingepland', limitReached: true })

    setMemoryFailure(false)
    const retried = await call(app, 'POST', '/api/beheer/planning-meldingen/opnieuw', { cookie: admin, body: {} })
    expect(retried.data.sent).toBe(1)
    expect(retried.data.count).toBe(0)
    expect(memoryOutbox.filter((mail) => mail.to === trainer.email)).toHaveLength(1)
    const [notice] = await db.select().from(planningNotices).where(eq(planningNotices.channel, 'mail'))
    expect(notice.status).toBe('verzonden')
    expect((await call(app, 'GET', '/api/beheer/planning-meldingen', { cookie: trainer.cookie })).status).toBe(401)
  })

  it('push subscriptions belong to the contractor and can be turned off', async () => {
    const trainer = await newContractor(app, admin)
    const body = { endpoint: 'https://push.example.com/xyz', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } }
    expect((await call(app, 'POST', '/api/portal/push', { cookie: trainer.cookie, body })).status).toBe(200)
    expect((await links(trainer)).push.subscribed).toBe(true)
    expect((await call(app, 'POST', '/api/portal/push', { cookie: trainer.cookie, body: { ...body, endpoint: 'http://insecure.example.com' } })).status).toBe(422)
    await call(app, 'POST', '/api/portal/push/uit', { cookie: trainer.cookie, body: { endpoint: body.endpoint } })
    expect((await links(trainer)).push.subscribed).toBe(false)
  })
})
