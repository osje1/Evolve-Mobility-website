import { schema } from '../../server/db/client.js'
import { newAccessCodeColumns } from '../../server/lib/accessCode.js'

const { brands, dealers, dealerBrands, locations, availabilityDays, bookings } = schema

let counter = 0

export async function createBrand(db, name) {
  const [brand] = await db.insert(brands).values({ name }).returning()
  return brand
}

export async function createDealer(db, { name = `Dealer ${++counter}`, brandIds = [], active = true, city = 'Aalsmeer' } = {}) {
  const { code, columns } = newAccessCodeColumns()
  const [dealer] = await db.insert(dealers).values({ name, active, ...columns }).returning()
  for (const brandId of brandIds) await db.insert(dealerBrands).values({ dealerId: dealer.id, brandId })
  const [location] = await db
    .insert(locations)
    .values({
      dealerId: dealer.id,
      name: `${name} ${city}`,
      street: 'Stationsweg 10',
      postalCode: '1431 AA',
      city,
      directions: 'Meld u bij de receptie.',
    })
    .returning()
  return { dealer, code, location }
}

export async function createLocation(db, dealerId, overrides = {}) {
  const [location] = await db
    .insert(locations)
    .values({ dealerId, name: 'Tweede vestiging', street: 'Weg 1', postalCode: '1000 AA', city: 'Amsterdam', ...overrides })
    .returning()
  return location
}

export async function createDay(db, { date, locationId, breakEnabled = true, disabledSlots = [], active = true }) {
  const [day] = await db.insert(availabilityDays).values({ date, locationId, breakEnabled, disabledSlots, active }).returning()
  return day
}

export async function insertBooking(db, { date, startTime, endTime = '00:00', locationId, dealerId, status = 'te_controleren', ...rest }) {
  const [booking] = await db
    .insert(bookings)
    .values({ date, startTime, endTime, locationId, dealerId, status, firstName: 'Bestaand', lastName: 'Klant', licensePlate: 'ZZ999Z', ...rest })
    .returning()
  return booking
}

export function bookingBody(overrides = {}) {
  return {
    date: '2027-02-10',
    startTime: '09:00',
    firstName: 'Jan',
    lastName: 'de Vries',
    street: 'Dorpsstraat 1',
    postalCode: '1234ab',
    city: 'Aalsmeer',
    email: 'delivered@resend.dev',
    mobile: '06-12345678',
    licensePlate: 'ab-123-c',
    model: 'Explorer',
    note: '',
    privacyAccepted: true,
    website: '',
    ...overrides,
  }
}
