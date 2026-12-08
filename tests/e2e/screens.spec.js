// Screenshots for visual review (CLAUDE.md quality check). Only runs with SCREENSHOTS=1:
//   SCREENSHOTS=1 npx playwright test screens --project desktop
import { test, expect, futureDate, selectDate, fillDetails } from './fixtures.js'
import { createBrand, createDealer, createDay, insertBooking } from '../helpers/fixtures.js'

const WIDTHS = [375, 768, 1440]

test.skip(!process.env.SCREENSHOTS, 'Screenshots only on request')

test('customer pages', async ({ page, db, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop')
  consoleGuard.allow(/status of 404/)
  const ford = await createBrand(db, 'Ford')
  const skoda = await createBrand(db, 'Skoda')
  const dealer = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id, skoda.id], city: 'Alphen aan den Rijn' })
  const dates = [5, 6, 9, 12, 13, 20, 26, 33, 40].map(futureDate)
  for (const date of dates) await createDay(db, { date, locationId: dealer.location.id })
  for (const time of ['09:00', '10:15', '11:30', '13:15', '14:30', '15:45']) {
    await insertBooking(db, { date: dates[1], startTime: time, locationId: dealer.location.id, dealerId: dealer.dealer.id })
  }
  await insertBooking(db, { date: dates[0], startTime: '10:15', locationId: dealer.location.id, dealerId: dealer.dealer.id })

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`/datuminplannen/${dealer.code}`)
    await expect(page.getByText('Stap 1 van 3: Datum')).toBeVisible()
    await page.screenshot({ path: `screenshots/boeking-1-datum-${width}.png`, fullPage: true })
    await selectDate(page, dates[0])
    await expect(page.getByRole('button', { name: '09:00 tot 10:15' })).toBeVisible()
    await page.screenshot({ path: `screenshots/boeking-2-tijd-${width}.png`, fullPage: true })
    await page.getByRole('button', { name: '09:00 tot 10:15' }).click()
    await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
    await page.screenshot({ path: `screenshots/boeking-3-fouten-${width}.png`, fullPage: true })
    await fillDetails(page, { 'Mobiel telefoonnummer': '020 1234567', Postcode: '1071 XX', Huisnummer: '1', Straat: '', Woonplaats: '' })
    await expect(page.getByLabel('Straat')).toHaveValue('Museumstraat')
    await expect(page.getByText('Ford Mustang Mach-E')).toBeVisible()
    await page.getByLabel('Merk', { exact: true }).selectOption({ label: 'Ford' })
    await page.getByLabel(/Ik ga akkoord met de/).check()
    await page.getByLabel('Woonplaats').focus()
    await page.screenshot({ path: `screenshots/boeking-3-gegevens-${width}.png`, fullPage: true })
    await page.getByLabel('Mobiel telefoonnummer').fill('0612345678')
    await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
    await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
    await page.screenshot({ path: `screenshots/boeking-4-bevestiging-${width}.png`, fullPage: true })
    await db.delete((await import('../../server/db/client.js')).schema.bookings)
    for (const time of ['09:00', '10:15', '11:30', '13:15', '14:30', '15:45']) {
      await insertBooking(db, { date: dates[1], startTime: time, locationId: dealer.location.id, dealerId: dealer.dealer.id })
    }
    await insertBooking(db, { date: dates[0], startTime: '10:15', locationId: dealer.location.id, dealerId: dealer.dealer.id })
  }

  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/privacyverklaring')
  await page.screenshot({ path: 'screenshots/boeking-privacy-375.png', fullPage: true })
  await page.goto(`/datuminplannen/${'x'.repeat(24)}`)
  await expect(page.getByText('Pagina niet gevonden')).toBeVisible()
  await page.screenshot({ path: 'screenshots/boeking-404-375.png', fullPage: true })
})
