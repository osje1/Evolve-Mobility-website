// DEMO ONLY (remove before going live, see docs/portal-opdracht.md step 8a).
// Creates (once) the separate database "evolve_demo", empties it and fills it with fictive data through the
// real API, so project numbers, fees and presence follow the same rules as in the live system.
// Usage: node scripts/demo/seed.mjs
// Refuses to run against any database that is not called evolve_demo. neondb is never opened.
import { randomUUID } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import { eq } from 'drizzle-orm'
import { runMigrations } from '../migrate.mjs'
import { withDatabaseName } from '../env.mjs'
import { assertDemoDatabase, DEMO_DATABASE_NAME, useDemoDatabase, useDemoMail } from './env.mjs'
import { signaturePng } from './signature.mjs'

useDemoDatabase()
useDemoMail()

const { createApp } = await import('../../server/app.js')
const { withDb, schema } = await import('../../server/db/client.js')
const { seed: seedBrands } = await import('../../server/seed.js')
const { ensureMailingDefaults } = await import('../../server/mailing/defaults.js')
const { createSession } = await import('../../server/services/auth.js')
const { addDays, amsterdamToInstant, todayInAmsterdam } = await import('../../shared/time.js')
const { SESSION_COOKIE } = await import('../../shared/config.js')
const { newAccessCodeColumns } = await import('../../server/lib/accessCode.js')

export const DEMO_PASSWORD = 'DemoTrainer2027'

async function resetDemoDatabase() {
  const url = process.env.DATABASE_URL_UNPOOLED
  assertDemoDatabase(url)
  // Creating a database needs a connection to another one: the test database, never neondb.
  const maintenance = neon(withDatabaseName(url, 'evolve_test'))
  const rows = await maintenance`select 1 from pg_database where datname = ${DEMO_DATABASE_NAME}`
  if (rows.length === 0) await maintenance.query(`create database "${DEMO_DATABASE_NAME}"`)
  const sql = neon(url)
  await sql.query('drop schema if exists drizzle cascade')
  await sql.query('drop schema if exists public cascade')
  await sql.query('create schema public')
  await runMigrations(url)
}

const T = todayInAmsterdam()
const day = (offset) => addDays(T, offset)
let clock = new Date()
const at = (date, time) => amsterdamToInstant(date, time)
const app = createApp({ now: () => clock, afterBookingCreated: async () => {} })

let ip = 0
async function call(method, path, { body, cookie } = {}) {
  ip += 1
  const headers = { host: 'localhost:5173', origin: 'http://localhost:5173', 'x-forwarded-for': `10.9.${Math.floor(ip / 250)}.${(ip % 250) + 1}` }
  if (cookie) headers.cookie = cookie
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await app(new Request(`http://localhost:5173${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }))
  const text = await response.text()
  const data = text ? JSON.parse(text) : null
  if (response.status >= 400) throw new Error(`${method} ${path}: ${response.status} ${text}`)
  return { data, headers: response.headers }
}

const DEALERS = [
  { name: 'Autohuis Kempen', city: 'Eindhoven', street: 'Voorbeeldlaan 12', postalCode: '5611 AA', directions: 'Parkeer achter de showroom en meld u bij de receptie.' },
  { name: 'Autogroep Vliet', city: 'Leiden', street: 'Proefweg 4', postalCode: '2312 AB', directions: 'Ingang aan de zijkant, bij de werkplaats.' },
  { name: 'Garage Hoogland', city: 'Amersfoort', street: 'Demostraat 8', postalCode: '3811 CD', directions: null },
]

const TRAINERS = [
  { voornaam: 'Sanne', achternaam: 'Verbeek', email: 'sanne.verbeek@voorbeeld.nl', telefoon: '06 1234 5601', soort: 'zzp', standaardVergoedingCenten: 32000 },
  { voornaam: 'Daan', achternaam: 'Kuipers', email: 'daan.kuipers@voorbeeld.nl', telefoon: '06 1234 5602', soort: 'loondienst', standaardVergoedingCenten: 25000 },
  { voornaam: 'Lotte', achternaam: 'Smit', email: 'lotte.smit@voorbeeld.nl', telefoon: '06 1234 5603', soort: 'zzp', standaardVergoedingCenten: 30000 },
]

// Fictive customers. Dutch number plates never contain a Q, so these can never belong to a real car.
const FIRST = ['Anna', 'Bram', 'Carlijn', 'Dirk', 'Esmee', 'Freek', 'Gijs', 'Hanna', 'Iris', 'Joost', 'Kim', 'Luuk', 'Maud', 'Niels', 'Olga', 'Pim', 'Roos', 'Stijn', 'Tess', 'Vera', 'Wout', 'Yara', 'Bas', 'Fleur', 'Jesse', 'Noor', 'Ruben', 'Sophie', 'Thijs', 'Lieke', 'Mees', 'Puck']
const LAST = ['de Vries', 'Jansen', 'Bakker', 'Visser', 'Smits', 'Meijer', 'de Boer', 'Mulder', 'de Groot', 'Bos', 'Vos', 'Peters', 'Hendriks', 'van Leeuwen', 'Dekker', 'Brouwer']
const MODELS = ['ID.4', 'EV6', 'Model Y', 'Enyaq', 'Ioniq 5', 'XC40 Recharge', 'e-208', 'Born', 'Mustang Mach-E', 'iX3']
let customerCount = 0
function customer() {
  const n = customerCount++
  const firstName = FIRST[n % FIRST.length]
  const lastName = LAST[(n * 7) % LAST.length]
  return {
    firstName,
    lastName,
    email: `${firstName.toLowerCase()}.${lastName.toLowerCase().replace(/\s+/g, '')}@voorbeeld.nl`,
    mobile: `061234${String(5700 + n).padStart(4, '0')}`,
    licensePlate: `Q${String.fromCharCode(66 + (n % 20))}${String(100 + n).slice(-3)}Q`,
    model: MODELS[n % MODELS.length],
    street: `Voorbeeldstraat ${n + 1}`,
    postalCode: '1234 AB',
    city: 'Utrecht',
  }
}

const SLOTS = [
  ['09:00', '10:15'],
  ['10:15', '11:30'],
  ['11:30', '12:45'],
  ['13:15', '14:30'],
  ['14:30', '15:45'],
  ['15:45', '17:00'],
]

await resetDemoDatabase()
console.log(`Database "${DEMO_DATABASE_NAME}" reset and migrated.`)

await withDb(async (db) => {
  await seedBrands(db)
  await ensureMailingDefaults(db)
  const brandRows = await db.select().from(schema.brands)
  const brand = (name) => brandRows.find((row) => row.name === name)?.id ?? brandRows[0].id

  // Everything was arranged a month ago.
  clock = at(day(-30), '10:00')
  const admin = `${SESSION_COOKIE}=${await createSession(db, clock)}`

  const dealers = []
  for (const [index, item] of DEALERS.entries()) {
    const [dealer] = await db.insert(schema.dealers).values({ name: item.name, active: true, ...newAccessCodeColumns().columns }).returning()
    await db.insert(schema.dealerBrands).values({ dealerId: dealer.id, brandId: brand(['Volkswagen', 'Kia', 'Skoda'][index]) })
    const [location] = await db
      .insert(schema.locations)
      .values({ dealerId: dealer.id, name: `${item.name} ${item.city}`, street: item.street, postalCode: item.postalCode, city: item.city, directions: item.directions })
      .returning()
    dealers.push({ dealer, location })
  }
  const [kempen, vliet, hoogland] = dealers

  // Contractors A, B and C through the real invitation and sign up.
  const trainers = []
  for (const trainer of TRAINERS) {
    const invite = await call('POST', '/api/beheer/opdrachtnemers/uitnodigingen', { cookie: admin, body: { notitie: `${trainer.voornaam}, regio ${['Brabant', 'Zuid-Holland', 'Utrecht'][trainers.length]}` } })
    const token = invite.data.url.split('#')[1]
    const signup = await call('POST', '/api/portal/aanmelden', {
      body: { token, voornaam: trainer.voornaam, achternaam: trainer.achternaam, email: trainer.email, telefoon: trainer.telefoon, wachtwoord: DEMO_PASSWORD, wachtwoordHerhalen: DEMO_PASSWORD },
    })
    const cookie = /em_portal=([^;]+)/.exec(signup.headers.get('set-cookie'))[0]
    const me = await call('GET', '/api/portal/ik', { cookie })
    await call('PATCH', `/api/beheer/opdrachtnemers/${me.data.id}`, { cookie: admin, body: { soort: trainer.soort, standaardVergoedingCenten: trainer.standaardVergoedingCenten } })
    trainers.push({ ...trainer, id: me.data.id, letter: me.data.letter, cookie })
  }
  const [a, b, c] = trainers

  // Availability: single days, a period and a weekly rule (every Saturday, and Monday and Wednesday for B).
  const available = (trainer, body) => call('POST', '/api/portal/beschikbaarheid', { cookie: trainer.cookie, body })
  await available(a, { soort: 'datums', open: true, datums: [-10, -4, -2, 0, 2, 3, 6, 9].map(day) })
  await available(a, { soort: 'periode', open: true, van: day(13), tot: day(17) })
  await available(a, { soort: 'herhalend', open: true, van: day(0), tot: day(70), weekdagen: [5] })
  await available(b, { soort: 'datums', open: true, datums: [-4, 3, 6, 11].map(day) })
  await available(b, { soort: 'herhalend', open: true, van: day(0), tot: day(42), weekdagen: [0, 2] })
  await available(c, { soort: 'datums', open: true, datums: [4, 5, 11].map(day) })

  // Planning, in date order so the project numbers follow the order of the days.
  const plan = async (date, location, people) => {
    await call('POST', `/api/beheer/dag/${date}/locaties`, { cookie: admin, body: { vestigingId: location.location.id, pauzeAan: true } }).catch((error) => {
      if (!String(error.message).includes('409')) throw error
    })
    for (const person of people) {
      await call('POST', `/api/beheer/dag/${date}/planningen`, { cookie: admin, body: { vestigingId: location.location.id, opdrachtnemerId: person?.id ?? null } })
    }
  }
  const confirm = (date) => call('POST', `/api/beheer/dag/${date}/bevestigen`, { cookie: admin, body: { nulBevestigd: true } })
  await plan(day(-10), hoogland, [a])
  await confirm(day(-10))
  await plan(day(-4), kempen, [a])
  await plan(day(-4), vliet, [b])
  await confirm(day(-4))
  await plan(day(-2), vliet, [a])
  await confirm(day(-2))
  await plan(day(0), kempen, [a])
  await confirm(day(0))
  await plan(day(2), hoogland, [a])
  await confirm(day(2))
  // The day with two locations and more than one person.
  await plan(day(3), kempen, [a, null])
  await plan(day(3), vliet, [b])
  await confirm(day(3))
  await plan(day(6), hoogland, [a, b])
  await confirm(day(6))
  await plan(day(9), kempen, [a])
  await confirm(day(9))

  // Customers. Two trainers on a location means two customers per time slot.
  const book = async (date, location, count, { seats = 1, unchecked = [] } = {}) => {
    const rows = []
    for (let index = 0; index < count; index++) {
      const slot = SLOTS[Math.floor(index / seats)]
      const [row] = await db
        .insert(schema.bookings)
        .values({ date, startTime: slot[0], endTime: slot[1], seat: (index % seats) + 1, locationId: location.location.id, dealerId: location.dealer.id, status: unchecked.includes(index) ? 'te_controleren' : 'goedgekeurd', ...customer() })
        .returning()
      rows.push(row)
    }
    return rows
  }
  const old = await book(day(-10), hoogland, 4)
  const fourAgo = await book(day(-4), kempen, 6)
  const fourAgoVliet = await book(day(-4), vliet, 3)
  const twoAgo = await book(day(-2), vliet, 5)
  const today = await book(day(0), kempen, 6, { unchecked: [5] })
  await book(day(2), hoogland, 4)
  await book(day(3), kempen, 5, { seats: 2 })
  await book(day(3), vliet, 3)
  await book(day(6), hoogland, 6, { seats: 2 })
  await book(day(9), kempen, 2)

  // Presence, registered by the trainer on the day itself, and "Dag afronden".
  let signatures = 0
  const register = async (date, time, booking, status, trainer = a) => {
    clock = at(date, time)
    await call('POST', `/api/portal/presentie/${booking.id}`, {
      cookie: trainer.cookie,
      body: { sleutel: randomUUID().replaceAll('-', ''), status, handtekening: status === 'aanwezig' ? signaturePng(++signatures) : null },
    })
  }
  const planningOf = async (date, trainer) => (await db.select().from(schema.plannings).where(eq(schema.plannings.date, date))).find((row) => row.contractorId === trainer.id)
  const finish = async (date, time, trainer = a) => {
    clock = at(date, time)
    await call('POST', `/api/portal/dagen/${(await planningOf(date, trainer)).id}/afronden`, { cookie: trainer.cookie, body: {} })
  }
  const REGISTERED_AT = ['09:05', '10:20', '11:35', '13:20', '14:35', '15:50']
  const registerDay = async (date, rows, absent, trainer = a) => {
    for (const [index, booking] of rows.entries()) await register(date, REGISTERED_AT[index], booking, absent.includes(index) ? 'niet_aanwezig' : 'aanwezig', trainer)
  }
  await registerDay(day(-10), old, [2])
  await finish(day(-10), '16:00')
  await registerDay(day(-4), fourAgo, [3])
  await finish(day(-4), '17:05')
  await registerDay(day(-4), fourAgoVliet, [], b)
  await finish(day(-4), '14:50', b)
  await registerDay(day(-2), twoAgo, [1])
  await finish(day(-2), '16:40')
  // Today: two present with a signature, one not present, three still open.
  await register(day(0), '09:04', today[0], 'aanwezig')
  await register(day(0), '10:19', today[1], 'aanwezig')
  await register(day(0), '11:40', today[2], 'niet_aanwezig')

  // A week ago Oscar raised the fee of B for the day with two people at one location.
  clock = at(day(-7), '11:00')
  const [bSix] = (await db.select().from(schema.plannings).where(eq(schema.plannings.date, day(6)))).filter((row) => row.contractorId === b.id)
  await call('PATCH', `/api/beheer/planningen/${bSix.id}`, { cookie: admin, body: { vergoedingCenten: 27500 } })

  // C is blocked; one invitation is still open.
  clock = new Date()
  await call('POST', `/api/beheer/opdrachtnemers/${c.id}/blokkeren`, { cookie: admin, body: {} })
  await call('POST', '/api/beheer/opdrachtnemers/uitnodigingen', { cookie: admin, body: { notitie: 'Nieuwe trainer regio Zwolle' } })

  // B has a planned day that is still a concept (not confirmed, so B sees nothing of it yet).
  await plan(day(11), hoogland, [b])
}, process.env.DATABASE_URL_UNPOOLED)

console.log(`Demo data ready. Contractors A, B and C (C blocked); password for A and B: ${DEMO_PASSWORD}`)
