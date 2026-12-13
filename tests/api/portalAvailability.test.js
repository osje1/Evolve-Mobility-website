import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { newContractor } from '../helpers/portal.js'
import { createDealer } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'

const { plannings, contractorAvailability } = schema
let now = new Date('2027-02-03T09:00:00Z')
const app = createApp({ now: () => now })

let db, close, admin
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  now = new Date('2027-02-03T09:00:00Z')
  admin = await login(app)
})

const set = (trainer, body) => call(app, 'POST', '/api/portal/beschikbaarheid', { cookie: trainer.cookie, body })
const month = async (trainer, value) => (await call(app, 'GET', `/api/portal/beschikbaarheid?maand=${value}`, { cookie: trainer.cookie })).data

describe('availability', () => {
  it('opens and closes single days, a period and a weekly rule', async () => {
    const trainer = await newContractor(app, admin)
    expect((await set(trainer, { soort: 'datums', open: true, datums: ['2027-02-05', '2027-02-10'] })).data.changed).toBe(2)
    expect((await set(trainer, { soort: 'periode', open: true, van: '2027-02-10', tot: '2027-02-12' })).data.changed).toBe(2)
    // Every Saturday and Sunday in March.
    await set(trainer, { soort: 'herhalend', open: true, van: '2027-03-01', tot: '2027-03-31', weekdagen: [5, 6] })
    expect((await month(trainer, '2027-02')).available).toEqual(['2027-02-05', '2027-02-10', '2027-02-11', '2027-02-12'])
    expect((await month(trainer, '2027-03')).available).toHaveLength(8)

    await set(trainer, { soort: 'herhalend', open: false, van: '2027-03-01', tot: '2027-03-31', weekdagen: [6] })
    expect((await month(trainer, '2027-03')).available).toEqual(['2027-03-06', '2027-03-13', '2027-03-20', '2027-03-27'])
    await set(trainer, { soort: 'datums', open: false, datums: ['2027-02-11'] })
    expect((await month(trainer, '2027-02')).available).toEqual(['2027-02-05', '2027-02-10', '2027-02-12'])
  })

  it('refuses days in the past, too far ahead and reversed periods', async () => {
    const trainer = await newContractor(app, admin)
    expect((await set(trainer, { soort: 'datums', open: true, datums: ['2027-02-02'] })).status).toBe(422)
    expect((await set(trainer, { soort: 'datums', open: true, datums: ['2028-04-01'] })).status).toBe(422)
    expect((await set(trainer, { soort: 'periode', open: true, van: '2027-02-10', tot: '2027-02-09' })).status).toBe(422)
    expect((await set(trainer, { soort: 'herhalend', open: true, van: '2027-02-10', tot: '2027-02-20', weekdagen: [] })).status).toBe(422)
    expect((await set(trainer, { soort: 'datums', open: true, datums: ['2027-02-30'] })).status).toBe(422)
    // Today is allowed.
    expect((await set(trainer, { soort: 'datums', open: true, datums: ['2027-02-03'] })).status).toBe(200)
  })

  it('cannot be withdrawn for a planned day', async () => {
    const trainer = await newContractor(app, admin)
    const dealer = await createDealer(db)
    await set(trainer, { soort: 'periode', open: true, van: '2027-02-10', tot: '2027-02-12' })
    await db.insert(plannings).values({ date: '2027-02-11', locationId: dealer.location.id, contractorId: trainer.id, status: 'bevestigd', projectNumber: 'A02012027' })
    await db.insert(plannings).values({ date: '2027-02-12', locationId: dealer.location.id, contractorId: trainer.id, status: 'concept' })

    const single = await set(trainer, { soort: 'datums', open: false, datums: ['2027-02-11'] })
    expect(single.status).toBe(409)
    expect(single.data.message).toContain('Neem contact op met Evolve Mobility')
    const period = await set(trainer, { soort: 'periode', open: false, van: '2027-02-10', tot: '2027-02-12' })
    expect(period.status).toBe(200)
    expect(period.data).toMatchObject({ changed: 1, blocked: ['2027-02-11', '2027-02-12'] })
    const data = await month(trainer, '2027-02')
    expect(data.available).toEqual(['2027-02-11', '2027-02-12'])
    // Only the confirmed day is shown as planned.
    expect(data.planned.map((day) => day.date)).toEqual(['2027-02-11'])
  })

  it('is only about the own account', async () => {
    const trainer = await newContractor(app, admin)
    const other = await newContractor(app, admin)
    await set(trainer, { soort: 'datums', open: true, datums: ['2027-02-05'] })
    expect((await month(other, '2027-02')).available).toEqual([])
    await set(other, { soort: 'datums', open: false, datums: ['2027-02-05'] })
    expect(await db.select().from(contractorAvailability)).toHaveLength(1)
    expect((await call(app, 'GET', '/api/portal/beschikbaarheid?maand=2027-13', { cookie: trainer.cookie })).status).toBe(422)
  })
})
