// "Te controleren" shows whether a booking is on the dealer's mailing list. Display only.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createBrand, createDealer, createMailingCustomer, insertBooking } from '../helpers/fixtures.js'
import { createApp } from '../../server/app.js'

const app = createApp({ now: () => new Date('2027-02-01T09:30:00Z') })
let db, close, cookie, cupra, gomes, broekhuis
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  cupra = await createBrand(db, 'Cupra')
  gomes = await createDealer(db, { name: 'Gomes', brandIds: [cupra.id] })
  broekhuis = await createDealer(db, { name: 'Broekhuis', brandIds: [cupra.id] })
  cookie = await login(app)
})

describe('mailing list in Te controleren', () => {
  it('shows list, name match, an e-mail only match, and nothing for dealers without a list', async () => {
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, firstName: 'Anna', lastName: 'de Vries', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P', list: 'December' })
    await createMailingCustomer(db, { dealerId: gomes.dealer.id, brandId: cupra.id, firstName: 'Piet', lastName: 'Jansen', email: 'piet@voorbeeld.nl', licensePlate: 'CU456P' })
    const base = { date: '2027-02-10', locationId: gomes.location.id, dealerId: gomes.dealer.id }
    const plate = await insertBooking(db, { ...base, startTime: '09:00', licensePlate: 'CU123P', firstName: 'anna', lastName: 'De Vries', email: 'x@voorbeeld.nl' })
    const email = await insertBooking(db, { ...base, startTime: '10:15', licensePlate: 'ZZ111Z', firstName: 'Klaas', lastName: 'Jansen', email: 'Piet@voorbeeld.nl' })
    const none = await insertBooking(db, { ...base, startTime: '13:15', licensePlate: 'ZZ222Z', email: 'y@voorbeeld.nl' })
    const other = await insertBooking(db, { date: '2027-02-11', startTime: '09:00', locationId: broekhuis.location.id, dealerId: broekhuis.dealer.id, licensePlate: 'CU123P', email: 'z@voorbeeld.nl' })
    const { data } = await call(app, 'GET', '/api/beheer/te-controleren', { cookie })
    const byId = new Map(data.groups.flatMap((group) => group.bookings).map((booking) => [booking.id, booking.mailing]))
    expect(byId.get(plate.id)).toMatchObject({ found: true, by: 'kenteken', name: 'Anna de Vries', list: 'December', nameMatches: true })
    expect(byId.get(email.id)).toMatchObject({ found: true, by: 'email', name: 'Piet Jansen', nameMatches: false })
    expect(byId.get(none.id)).toEqual({ found: false })
    expect(byId.get(other.id)).toBeNull()
    // Nothing was approved or rejected.
    expect(data.total).toBe(4)
  })
})
