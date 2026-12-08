import { eq } from 'drizzle-orm'
import { test, expect, futureDate, selectDate, fillDetails, revealDate, waitForCalendar } from './fixtures.js'
import { createBrand, createDealer, createDay, insertBooking } from '../helpers/fixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong } from '../../shared/time.js'

const { bookings } = schema

async function setup(db, { brands = ['Ford'], days = [7] } = {}) {
  const brandRows = []
  for (const name of brands) brandRows.push(await createBrand(db, name))
  const dealer = await createDealer(db, { name: 'Gomes', brandIds: brandRows.map((brand) => brand.id), city: 'Aalsmeer' })
  const dates = []
  for (const offset of days) {
    const date = futureDate(offset)
    await createDay(db, { date, locationId: dealer.location.id })
    dates.push(date)
  }
  return { ...dealer, brands: brandRows, dates }
}

test('complete booking from link to confirmation', async ({ page, db }) => {
  const { code, dates, location, dealer } = await setup(db)
  const [date] = dates
  const dayRequests = []
  page.on('request', (request) => {
    if (request.url().includes('/dagen/')) dayRequests.push(request.url())
  })

  await page.goto(`/datuminplannen/${code}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training Elektrisch rijden voor klanten van Gomes')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await expect(page).toHaveTitle('Afspraak inplannen | Evolve Mobility')
  await expect(page.getByText('Stap 1 van 3: Datum')).toBeVisible()

  await selectDate(page, date)
  await expect(page.getByText('Stap 2 van 3: Tijd')).toBeVisible()
  await expect(page.getByText('Stationsweg 10')).toBeVisible()
  await expect(page.getByText('1431 AA Aalsmeer')).toBeVisible()
  await expect(page.getByText('Meld u bij de receptie.')).toBeVisible()
  await expect(page.getByRole('button', { name: /tot/ })).toHaveCount(6)

  await page.getByRole('button', { name: '10:15 tot 11:30' }).click()
  await expect(page.getByText('Stap 3 van 3: Gegevens')).toBeVisible()
  // Moving from step 2 to step 3 must not reload the day (that would flash a loading state).
  expect(dayRequests).toHaveLength(1)
  // Single brand dealer: no brand field.
  await expect(page.getByLabel('Merk', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Vul hier uw mobiele telefoonnummer in. Mocht er onverhoopt iets veranderen in de reservering, dan laten we u dat zo snel mogelijk weten.')).toBeVisible()
  await expect(page.getByText('Wij controleren uw kenteken bij de dealer.')).toBeVisible()

  await fillDetails(page)
  await page.getByLabel('Model (optioneel)').fill('Mustang Mach-E')
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()

  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const confirmation = page.locator('dl')
  await expect(confirmation).toContainText(formatDateLong(date))
  await expect(confirmation).toContainText('10:15 tot 11:30 (1 uur en 15 minuten)')
  await expect(confirmation).toContainText(location.name)
  await expect(confirmation).toContainText('AB-123-C')
  await expect(page.getByText('U ontvangt een bevestiging per e-mail op delivered@resend.dev.')).toBeVisible()

  const rows = await db.select().from(bookings)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    date,
    startTime: '10:15:00',
    status: 'te_controleren',
    dealerId: dealer.id,
    postalCode: '1234 AB',
    mobile: '0612345678',
    licensePlate: 'AB123C',
    model: 'Mustang Mach-E',
  })
})

test('a landline number shows the mobile number message at the field', async ({ page, db }) => {
  const { code, dates } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await fillDetails(page, { 'Mobiel telefoonnummer': '020 123 4567' })
  await page.getByLabel(/Ik ga akkoord met de/).check()

  const mobile = page.getByLabel('Mobiel telefoonnummer')
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  const message = page.getByText('Dit lijkt geen mobiel nummer. Vul een nummer in dat met 06 begint.')
  await expect(message).toBeVisible()
  await expect(mobile).toBeFocused()
  await expect(mobile).toHaveAttribute('aria-invalid', 'true')
  const describedBy = await mobile.getAttribute('aria-describedby')
  expect(describedBy.split(' ')).toContain(await message.getAttribute('id'))
  expect(await db.select().from(bookings)).toHaveLength(0)

  await mobile.fill('+31 6 1234 5678')
  await expect(message).toHaveCount(0)
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
})

test('a slot taken in the meantime sends the customer back without losing their details', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 409/)
  const { code, dates, location, dealer } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await fillDetails(page)
  await page.getByLabel(/Ik ga akkoord met de/).check()

  // Someone else books 09:00 while this customer is still filling in the form.
  await insertBooking(db, { date: dates[0], startTime: '09:00', locationId: location.id, dealerId: dealer.id })
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()

  await expect(page.getByRole('alert')).toHaveText('Dit tijdstip is zojuist door iemand anders gereserveerd. Kies een ander tijdstip.')
  await expect(page.getByText('Stap 2 van 3: Tijd')).toBeVisible()
  await expect(page.getByRole('button', { name: '09:00 tot 10:15' })).toHaveCount(0)
  await page.getByRole('button', { name: '11:30 tot 12:45' }).click()

  await expect(page.getByLabel('Voornaam')).toHaveValue('Jan')
  await expect(page.getByLabel('Kenteken van uw nieuwe auto')).toHaveValue('AB-123-C')
  await expect(page.getByLabel(/Ik ga akkoord met de/)).toBeChecked()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const rows = await db.select().from(bookings).where(eq(bookings.firstName, 'Jan'))
  expect(rows.map((row) => row.startTime)).toEqual(['11:30:00'])
})

test('a wrong code shows a plain 404 page', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 404/)
  await setup(db)
  await page.goto(`/datuminplannen/${'x'.repeat(24)}`)
  await expect(page.getByRole('heading', { name: 'Pagina niet gevonden' })).toBeVisible()
  await expect(page.getByText('Gomes')).toHaveCount(0)
})

test('without dates the customer is asked to get in touch', async ({ page, db }) => {
  const { code } = await setup(db, { days: [] })
  await page.goto(`/datuminplannen/${code}`)
  await expect(page.getByText('Er zijn op dit moment geen datums beschikbaar')).toBeVisible()
  await expect(page.getByRole('link', { name: 'info@evolvemobility.nl' }).first()).toBeVisible()
})

test('full days are shown as full and cannot be chosen', async ({ page, db }) => {
  const { code, dates, location, dealer } = await setup(db, { days: [6, 8] })
  for (const time of ['09:00', '10:15', '11:30', '13:15', '14:30', '15:45']) {
    await insertBooking(db, { date: dates[0], startTime: time, locationId: location.id, dealerId: dealer.id, status: 'goedgekeurd' })
  }
  await page.goto(`/datuminplannen/${code}`)
  const full = page.getByRole('img', { name: new RegExp(`^${formatDateLong(dates[0])}, Aalsmeer, vol$`) })
  // The full day may be in the next month on desktop; the list on mobile shows everything.
  await revealDate(page, full)
  await expect(page.getByRole('button', { name: new RegExp(`^${formatDateLong(dates[0])},`) })).toHaveCount(0)
})

test('a dealer with several brands asks for the brand', async ({ page, db }) => {
  const { code, dates, brands } = await setup(db, { brands: ['Ford', 'Skoda'] })
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '13:15 tot 14:30' }).click()
  // A Volkswagen (from the RDW) is not one of this dealer's brands, so the brand still has to be chosen.
  await fillDetails(page, { 'Kenteken van uw nieuwe auto': 'gb-xx-12' })
  await expect(page.getByText('Volkswagen Golf')).toBeVisible()
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByText('Kies het merk van uw auto.')).toBeVisible()
  await expect(page.getByLabel('Merk', { exact: true })).toBeFocused()
  await page.getByLabel('Merk', { exact: true }).selectOption({ label: 'Skoda' })
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const [row] = await db.select().from(bookings)
  expect(row.brandId).toBe(brands[1].id)
})

test('the browser back button moves between steps', async ({ page, db }) => {
  const { code, dates } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await page.getByLabel('Voornaam').fill('Petra')
  await page.goBack()
  await expect(page.getByText('Stap 2 van 3: Tijd')).toBeVisible()
  await page.goBack()
  await expect(page.getByText('Stap 1 van 3: Datum')).toBeVisible()
  await page.goForward()
  await page.goForward()
  await expect(page.getByLabel('Voornaam')).toHaveValue('Petra')
})

test('the flow can be completed with the keyboard only', async ({ page, db }, testInfo) => {
  test.skip(testInfo.project.name === 'mobiel', 'Keyboard use is tested on desktop')
  const { code, dates } = await setup(db, { days: [3] })
  await page.goto(`/datuminplannen/${code}`)
  await waitForCalendar(page)
  const dateButton = page.getByRole('button', { name: new RegExp(`^${formatDateLong(dates[0])},`) })
  for (let attempt = 0; attempt < 4 && !(await dateButton.isVisible()); attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).focus()
    await page.keyboard.press('Enter')
  }
  await dateButton.focus()
  await expect(dateButton).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Stap 2 van 3: Tijd')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kies een tijd' })).toBeFocused()
  await page.getByRole('button', { name: '09:00 tot 10:15' }).focus()
  await page.keyboard.press('Enter')
  // Focus moves to the heading of the new step; from there Tab reaches the form.
  await expect(page.getByRole('heading', { name: 'Uw gegevens' })).toBeFocused()
  await page.getByLabel('Voornaam').focus()
  for (const value of ['Kees', 'Bakker', '2000 AB', '2', '', 'Kerkweg', 'Haarlem', 'kees@voorbeeld.nl', '0698765432', 'XX99XX']) {
    await page.keyboard.type(value)
    await page.keyboard.press('Tab')
  }
  await expect(page.getByLabel('Model (optioneel)')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel(/Ik ga akkoord met de/)).toBeFocused()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Afspraak reserveren' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
})

test('the privacy statement is reachable and not indexed', async ({ page }) => {
  await page.goto('/privacyverklaring')
  await expect(page.getByRole('heading', { name: 'Privacyverklaring', level: 1 })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
})

test('address and car are filled in automatically, without showing the fuel type to the customer', async ({ page, db }) => {
  const { code, dates } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await page.getByLabel('Voornaam').fill('Jan')
  await page.getByLabel('Achternaam').fill('de Vries')
  await page.getByLabel('Postcode').fill('1071xx')
  await page.getByLabel('Huisnummer').fill('1')
  await expect(page.getByLabel('Straat')).toHaveValue('Museumstraat')
  await expect(page.getByLabel('Woonplaats')).toHaveValue('Amsterdam')
  await expect(page.getByLabel('Postcode')).toHaveValue('1071 XX')

  await page.getByLabel('E-mailadres').fill('delivered@resend.dev')
  await page.getByLabel('Mobiel telefoonnummer').fill('0612345678')
  const plate = page.getByLabel('Kenteken van uw nieuwe auto')
  await plate.fill('ab123c')
  await expect(page.getByText('Ford Mustang Mach-E')).toBeVisible()
  await expect(page.getByText(', wit')).toBeVisible()
  await expect(page.getByLabel('Model (optioneel)')).toHaveValue('Mustang Mach-E')
  // The customer sees brand, model and colour, never the fuel type.
  await expect(page.locator('form')).not.toContainText(/hybride|benzine|plug-in|diesel/i)
  await expect(page.getByText('Ford Mustang Mach-E').locator('xpath=..')).toHaveText('Ford Mustang Mach-E, wit')

  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const [row] = await db.select().from(bookings)
  expect(row).toMatchObject({ street: 'Museumstraat 1', postalCode: '1071 XX', city: 'Amsterdam', model: 'Mustang Mach-E', rdwStatus: 'gevonden', rdwFuel: 'elektrisch' })
})

test('an unknown address or plate does not stop the customer', async ({ page, db }) => {
  const { code, dates } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await fillDetails(page, { 'Kenteken van uw nieuwe auto': 'zz999z' })
  await expect(page.getByText('We konden dit adres niet vinden.', { exact: false })).toBeVisible()
  await expect(page.getByText('Dit kenteken staat (nog) niet bij de RDW.', { exact: false })).toBeVisible()
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const [row] = await db.select().from(bookings)
  expect(row).toMatchObject({ street: 'Dorpsstraat 1', rdwStatus: 'niet_gevonden' })
})

test('a missing house number is reported at the field', async ({ page, db }) => {
  const { code, dates } = await setup(db)
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await fillDetails(page, { Huisnummer: '' })
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByText('Vul uw huisnummer in.')).toBeVisible()
  await expect(page.getByLabel('Huisnummer')).toBeFocused()
  expect(await db.select().from(bookings)).toHaveLength(0)
})

test('the brand is chosen automatically when the RDW brand is one of the dealer\'s brands', async ({ page, db }) => {
  const { code, dates } = await setup(db, { brands: ['Ford', 'Skoda'] })
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, dates[0])
  await page.getByRole('button', { name: '13:15 tot 14:30' }).click()
  await page.getByLabel('Kenteken van uw nieuwe auto').fill('ab123c')
  await expect(page.getByText('Ford Mustang Mach-E')).toBeVisible()
  await expect(page.getByLabel('Merk', { exact: true })).toHaveValue(/\d+/)
  await expect(page.getByLabel('Merk', { exact: true }).locator('option:checked')).toHaveText('Ford')
})
