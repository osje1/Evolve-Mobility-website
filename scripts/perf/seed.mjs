// Fills the TEST database (evolve_test only) with a realistic amount of fictitious data for speed
// measurements: 2,000 mailing customers, a year of training days and bookings, mailing sends, 35 trainers
// with plannings and presence. Everything is fictitious. Remove it again with: node scripts/perf/seed.mjs --clear
//
// Usage: node scripts/perf/seed.mjs          (empties the test database first, then fills it)
//        node scripts/perf/seed.mjs --clear  (only empties the test database)
import { sql } from 'drizzle-orm'
import { assertTestDatabase, useTestDatabase } from '../env.mjs'

useTestDatabase()
assertTestDatabase(process.env.DATABASE_URL)
assertTestDatabase(process.env.DATABASE_URL_UNPOOLED)

const { createDb, schema } = await import('../../server/db/client.js')
const { truncateAll } = await import('../../tests/helpers/db.js')
const { newAccessCodeColumns } = await import('../../server/lib/accessCode.js')
const { emailHash } = await import('../../server/mailing/crypto.js')
const { ensureMailingDefaults } = await import('../../server/mailing/defaults.js')
const { daySlots } = await import('../../shared/slots.js')
const { addDays, todayInAmsterdam, weekdayIndex, amsterdamToInstant } = await import('../../shared/time.js')
const { letterForNumber } = await import('../../shared/portal.js')

const { db, close } = createDb(process.env.DATABASE_URL_UNPOOLED)

// Deterministic pseudo random numbers, so every run produces the same data set.
let seed = 42
function random() {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const pick = (list) => list[Math.floor(random() * list.length)]

async function insertChunked(table, rows, returning = false) {
  const result = []
  for (let index = 0; index < rows.length; index += 500) {
    const chunk = rows.slice(index, index + 500)
    if (returning) result.push(...(await db.insert(table).values(chunk).returning()))
    else await db.insert(table).values(chunk)
  }
  return result
}

const FIRST = ['Jan', 'Piet', 'Sanne', 'Lotte', 'Daan', 'Emma', 'Noah', 'Julia', 'Lucas', 'Sophie', 'Milan', 'Tess', 'Sem', 'Anna', 'Finn', 'Eva']
const LAST = ['de Vries', 'Jansen', 'Bakker', 'Visser', 'Smit', 'Meijer', 'de Boer', 'Mulder', 'de Groot', 'Bos', 'Vos', 'Peters', 'Hendriks', 'Dekker']
const BRANDS = ['Audi', 'BMW', 'BYD', 'Cupra', 'Fiat', 'Ford', 'Hyundai', 'Kia', 'Lynk & Co', 'Mercedes-Benz', 'MG', 'Mini', 'Nissan', 'Opel', 'Peugeot', 'Polestar', 'Renault', 'Skoda', 'Smart', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo', 'Xpeng', 'Zeekr']
const CITIES = ['Amsterdam', 'Utrecht', 'Rotterdam', 'Den Haag', 'Eindhoven', 'Groningen', 'Zwolle', 'Arnhem', 'Breda', 'Haarlem', 'Leiden', 'Amersfoort']
const SIGNATURE = `data:image/png;base64,${'iVBORw0KGgo'.repeat(300)}`

function plate(index) {
  const letters = 'BDFGHJKLNPRSTVXZ'
  const a = letters[index % 16] + letters[Math.floor(index / 16) % 16]
  const b = String(100 + (index % 900))
  const c = letters[Math.floor(index / 256) % 16]
  return `${a}${b}${c}`
}

async function fill() {
  const now = new Date()
  const today = todayInAmsterdam(now)
  await ensureMailingDefaults(db)

  const brands = await insertChunked(schema.brands, BRANDS.map((name) => ({ name })), true)
  const dealers = []
  const locations = []
  for (let index = 0; index < 25; index++) {
    const { columns } = newAccessCodeColumns()
    const [dealer] = await db.insert(schema.dealers).values({ name: `Autobedrijf ${LAST[index % LAST.length]} ${index + 1}`, active: index < 23, ...columns }).returning()
    dealers.push(dealer)
    const brandCount = 1 + (index % 2)
    for (let b = 0; b < brandCount; b++) await db.insert(schema.dealerBrands).values({ dealerId: dealer.id, brandId: brands[(index + b * 7) % brands.length].id })
    const locationCount = index % 3 === 0 ? 2 : 1
    for (let l = 0; l < locationCount; l++) {
      const city = CITIES[(index + l) % CITIES.length]
      const [location] = await db
        .insert(schema.locations)
        .values({ dealerId: dealer.id, name: `${dealer.name} ${city}`, street: `Industrieweg ${index + 1}`, postalCode: '1234 AB', city, directions: 'Meld u bij de receptie.' })
        .returning()
      locations.push({ ...location, dealerId: dealer.id, brandId: brands[index % brands.length].id })
    }
  }

  // 35 trainers.
  const contractors = []
  for (let index = 0; index < 35; index++) {
    const number = Number((await db.execute(sql`select nextval('opdrachtnemer_volgnummer_seq')::int as n`)).rows[0].n)
    const [row] = await db
      .insert(schema.contractors)
      .values({
        firstName: FIRST[index % FIRST.length],
        lastName: `${LAST[index % LAST.length]} ${index + 1}`,
        email: `trainer${index + 1}@voorbeeld.nl`,
        phone: '0612345678',
        passwordHash: 'scrypt$niet-bruikbaar',
        number,
        letter: letterForNumber(number),
        defaultFeeCents: 32000,
      })
      .returning()
    contractors.push(row)
  }

  // Training days: 9 months back, 3 months ahead, on weekdays, 1 to 3 locations per day.
  const days = []
  for (let offset = -270; offset <= 90; offset++) {
    const date = addDays(today, offset)
    const weekday = weekdayIndex(date)
    if (weekday >= 5) continue
    if (random() < 0.25) continue
    const count = 1 + Math.floor(random() * 3)
    const used = new Set()
    for (let n = 0; n < count; n++) {
      const location = pick(locations)
      if (used.has(location.dealerId)) continue
      used.add(location.dealerId)
      days.push({ date, location })
    }
  }
  await insertChunked(
    schema.availabilityDays,
    days.map((day) => ({ date: day.date, locationId: day.location.id, dealerId: day.location.dealerId, breakEnabled: true, disabledSlots: [], active: true })),
  )

  // Bookings: most slots of past days filled, fewer ahead. A few rejected and cancelled ones.
  const bookingRows = []
  for (const day of days) {
    const past = day.date < today
    for (const slot of daySlots({ breakEnabled: true })) {
      for (let seat = 1; seat <= 2; seat++) {
        if (random() > (past ? 0.75 : 0.35)) continue
        const roll = random()
        const status = roll < 0.05 ? 'geannuleerd' : roll < 0.08 ? 'afgewezen' : past || roll > 0.2 ? 'goedgekeurd' : 'te_controleren'
        const index = bookingRows.length
        bookingRows.push({
          date: day.date,
          startTime: slot.start,
          endTime: slot.end,
          locationId: day.location.id,
          dealerId: day.location.dealerId,
          brandId: day.location.brandId,
          status,
          seat: status === 'geannuleerd' || status === 'afgewezen' ? 1 : seat,
          firstName: pick(FIRST),
          lastName: pick(LAST),
          street: 'Dorpsstraat 1',
          postalCode: '1234AB',
          city: pick(CITIES),
          email: `klant${index}@voorbeeld.nl`,
          mobile: '0612345678',
          licensePlate: plate(index + 5000),
          model: 'Model',
          createdAt: amsterdamToInstant(addDays(day.date, -14), '12:00'),
        })
      }
    }
  }
  // Holding bookings must be unique per slot and seat: drop the clashes the random seats made.
  const seen = new Set()
  const unique = bookingRows.filter((row) => {
    if (!['te_controleren', 'goedgekeurd'].includes(row.status)) return true
    const key = `${row.date}|${row.locationId}|${row.startTime}|${row.seat}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const bookings = await insertChunked(schema.bookings, unique, true)
  await insertChunked(
    schema.bookingMails,
    bookings.flatMap((booking) => [
      { bookingId: booking.id, type: 'bevestiging_klant', status: 'verzonden', attempts: 1, sentAt: booking.createdAt },
      { bookingId: booking.id, type: 'melding_beheer', status: random() < 0.01 ? 'mislukt' : 'verzonden', attempts: 1, sentAt: booking.createdAt },
    ]),
  )
  await insertChunked(
    schema.bookingEvents,
    bookings.flatMap((booking) => [
      { bookingId: booking.id, actor: 'klant', type: 'aangemaakt', occurredAt: booking.createdAt },
      { bookingId: booking.id, actor: 'systeem', type: 'mail_verzonden', details: { mail: 'bevestiging_klant' }, occurredAt: booking.createdAt },
      { bookingId: booking.id, actor: 'beheerder', type: 'goedgekeurd', occurredAt: booking.createdAt },
    ]),
  )

  // Plannings: one or two trainers per training day, confirmed, with a project number.
  const planningRows = []
  const busy = new Set()
  let projectCounter = 0
  for (const day of days) {
    const trainers = 1 + Math.floor(random() * 2)
    for (let n = 0; n < trainers; n++) {
      const contractor = pick(contractors)
      const key = `${contractor.id}|${day.date}`
      if (busy.has(key)) continue
      busy.add(key)
      projectCounter++
      planningRows.push({
        date: day.date,
        locationId: day.location.id,
        contractorId: contractor.id,
        feeCents: 32000,
        status: 'bevestigd',
        projectNumber: `P${String(projectCounter).padStart(6, '0')}`,
        confirmedAt: amsterdamToInstant(addDays(day.date, -10), '12:00'),
        version: 1,
      })
    }
  }
  await insertChunked(schema.plannings, planningRows)

  // Presence of past approved bookings and closed presence days.
  const pastApproved = bookings.filter((booking) => booking.date < today && booking.status === 'goedgekeurd')
  await insertChunked(
    schema.presence,
    pastApproved.map((booking) => {
      const present = random() < 0.9
      return { bookingId: booking.id, status: present ? 'aanwezig' : 'niet_aanwezig', registeredAt: amsterdamToInstant(booking.date, '10:00'), byOwner: true, signature: present ? SIGNATURE : null }
    }),
  )
  await insertChunked(
    schema.presenceDays,
    days.filter((day) => day.date < today).map((day) => ({ date: day.date, locationId: day.location.id, finalizedAt: amsterdamToInstant(day.date, '17:00'), finalizedByOwner: true })),
  )

  // 2,000 mailing customers in several lists, in every stage of the series, with their sends.
  const customers = []
  for (let index = 0; index < 2000; index++) {
    const location = locations[index % locations.length]
    const email = `mailing${index}@voorbeeld.nl`
    const stage = random()
    const invitedAt = amsterdamToInstant(addDays(today, -Math.floor(random() * 60)), '10:00')
    const base = {
      dealerId: location.dealerId,
      brandId: location.brandId,
      firstName: pick(FIRST),
      lastName: pick(LAST),
      email,
      emailHash: emailHash(email),
      // Every fifth customer has the plate of a booking: shows as Ingepland.
      licensePlate: index % 5 === 0 && bookings[index] ? bookings[index].licensePlate : plate(index),
      list: `Lijst ${1 + (index % 8)}`,
      rdwStatus: 'gevonden',
      rdwBrand: 'MERK',
      rdwModel: 'MODEL',
      rdwFuel: 'elektrisch',
      rdwElectric: true,
    }
    if (index % 5 === 0 && bookings[index]) base.dealerId = bookings[index].dealerId
    if (stage < 0.3) customers.push(base)
    else if (stage < 0.6) customers.push({ ...base, lastStep: 'uitnodiging', lastSentAt: invitedAt, nextStep: 'herinnering_1', nextSendAt: new Date(invitedAt.getTime() + 7 * 86400000) })
    else if (stage < 0.8) customers.push({ ...base, lastStep: 'herinnering_1', lastSentAt: invitedAt, nextStep: 'herinnering_2', nextSendAt: new Date(invitedAt.getTime() + 14 * 86400000) })
    else if (stage < 0.95) customers.push({ ...base, lastStep: 'herinnering_2', lastSentAt: invitedAt })
    else customers.push({ ...base, stopReason: index % 2 ? 'handmatig' : 'afgemeld', stoppedAt: invitedAt, lastStep: 'uitnodiging', lastSentAt: invitedAt })
  }
  // Unique per dealer and plate.
  const plates = new Set()
  const insertedCustomers = await insertChunked(
    schema.mailingCustomers,
    customers.filter((row) => {
      const key = `${row.dealerId}|${row.licensePlate}`
      if (plates.has(key)) return false
      plates.add(key)
      return true
    }),
    true,
  )
  const steps = ['uitnodiging', 'herinnering_1', 'herinnering_2']
  const sendRows = []
  for (const customer of insertedCustomers) {
    if (!customer.lastStep) continue
    const until = steps.indexOf(customer.lastStep)
    for (let s = 0; s <= until; s++) {
      const at = new Date(customer.lastSentAt.getTime() - (until - s) * 7 * 86400000)
      sendRows.push({
        customerId: customer.id,
        step: steps[s],
        subject: 'Uw training Elektrisch rijden',
        body: 'Beste klant,\n\nNamens Evolve Mobility van harte gefeliciteerd met uw nieuwe auto.\n\nPlan uw training in via de knop.',
        buttonText: 'Plan uw training',
        link: 'https://www.evolvemobility.nl/datuminplannen/voorbeeld',
        status: 'verzonden',
        redirected: false,
        claimedAt: at,
        sentAt: at,
        day: todayInAmsterdam(at),
        emailHash: customer.emailHash,
      })
    }
  }
  // One mail per address per day: drop clashes.
  const perDay = new Set()
  const sends = await insertChunked(
    schema.mailingSends,
    sendRows.filter((row) => {
      const key = `${row.emailHash}|${row.day}`
      if (perDay.has(key)) return false
      perDay.add(key)
      return true
    }),
    true,
  )

  // Verzonden: every mail to a customer of the last month, as after the go-live, with a mail of a
  // realistic size (the HTML of an invitation is about 12 kB).
  const monthAgo = Date.now() - 30 * 86400000
  const html = `<!doctype html><html><body>${'<p style="margin:0 0 16px;font-family:Arial,sans-serif;font-size:16px;line-height:24px;color:#e5e7eb">Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe auto. Plan uw training in via de knop.</p>'.repeat(60)}</body></html>`
  const text = 'Beste klant,\n\nNamens Evolve Mobility van harte gefeliciteerd met uw nieuwe auto.\n\nPlan uw training in via de knop.'
  const customerById = new Map(insertedCustomers.map((customer) => [customer.id, customer]))
  const sentRows = [
    ...sends
      .filter((send) => send.sentAt.getTime() >= monthAgo)
      .map((send) => {
        const customer = customerById.get(send.customerId)
        return { kind: send.step, status: 'verzonden', recipientEmail: customer.email, recipientName: [customer.firstName, customer.lastName].filter(Boolean).join(' '), sender: 'Evolve Mobility <training@mail.evolvemobility.nl>', replyTo: 'info@evolvemobility.nl', subject: send.subject, html, text, sentAt: send.sentAt, customerId: customer.id, sendId: send.id }
      }),
    ...bookings
      .filter((booking) => booking.createdAt.getTime() >= monthAgo && booking.email)
      .map((booking) => ({ kind: 'bevestiging_klant', status: 'verzonden', recipientEmail: booking.email, recipientName: `${booking.firstName} ${booking.lastName}`, sender: 'Evolve Mobility <training@mail.evolvemobility.nl>', replyTo: 'info@evolvemobility.nl', subject: 'Uw afspraak voor de training', html, text, attachments: [{ filename: 'training.ics' }], sentAt: booking.createdAt, bookingId: booking.id })),
  ]
  await insertChunked(schema.sentMails, sentRows)

  const counts = (await db.execute(sql`select
    (select count(*) from mailing_klanten)::int as klanten, (select count(*) from boekingen)::int as boekingen,
    (select count(*) from beschikbaarheidsdagen)::int as dagen, (select count(*) from mailing_verzendingen)::int as verzendingen,
    (select count(*) from planningen)::int as planningen, (select count(*) from presentie)::int as presentie,
    (select count(*) from boeking_mails)::int as boekingmails, (select count(*) from verzonden_mails)::int as verzonden, (select count(*) from boeking_gebeurtenissen)::int as gebeurtenissen`)).rows[0]
  console.log('Test database filled:', counts)
}

try {
  await truncateAll(db)
  if (!process.argv.includes('--clear')) await fill()
  else console.log('Test database emptied.')
} finally {
  await close()
}
