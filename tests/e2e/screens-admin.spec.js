// Dashboard screenshots for visual review. Only runs with SCREENSHOTS=1.
import { test, expect, futureDate, loginAsAdmin } from './fixtures.js'
import { createBrand, createDealer, createDay, insertBooking } from '../helpers/fixtures.js'

test.skip(!process.env.SCREENSHOTS, 'Screenshots only on request')

test('dashboard pages', async ({ page, db, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop')
  consoleGuard.allow(/status of 401/)
  const ford = await createBrand(db, 'Ford')
  const mercedes = await createBrand(db, 'Mercedes')
  const a = await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id], city: 'Alphen aan den Rijn' })
  const b = await createDealer(db, { name: 'Gomes', brandIds: [mercedes.id], city: 'Aalsmeer' })
  const dates = [futureDate(5), futureDate(6), futureDate(12)]
  await createDay(db, { date: dates[0], locationId: a.location.id })
  await createDay(db, { date: dates[1], locationId: b.location.id })
  await createDay(db, { date: dates[2], locationId: b.location.id })
  const base = { email: 'christiaan.van-den-heuvel@voorbeeld.nl', mobile: '0612345678', street: 'Dorpsstraat 1', postalCode: '1234 AB', city: 'Aalsmeer', model: 'Mustang Mach-E' }
  const first = await insertBooking(db, { ...base, date: dates[0], startTime: '09:00', endTime: '10:15', locationId: a.location.id, dealerId: a.dealer.id, brandId: ford.id, firstName: 'Christiaan', lastName: 'van den Heuvel-Janssen', licensePlate: 'AB123C', customerNote: 'Graag uitleg over laden.' })
  await insertBooking(db, { ...base, date: dates[1], startTime: '10:15', endTime: '11:30', locationId: b.location.id, dealerId: b.dealer.id, brandId: mercedes.id, firstName: 'Anna', lastName: 'Bakker', licensePlate: 'XX99XX', model: 'EQA' })
  await insertBooking(db, { ...base, date: dates[1], startTime: '13:15', endTime: '14:30', locationId: b.location.id, dealerId: b.dealer.id, brandId: mercedes.id, firstName: 'Bert', lastName: 'Visser', licensePlate: 'GBXX12', status: 'goedgekeurd' })

  await loginAsAdmin(page)
  const pages = {
    controleren: ['/beheer', 'Te controleren'],
    overzicht: ['/beheer/overzicht', 'Overzicht'],
    beschikbaarheid: ['/beheer/beschikbaarheid', 'Beschikbaarheid'],
    boekingen: ['/beheer/boekingen', 'Boekingen'],
    detail: [`/beheer/boekingen/${first.id}`, 'AB-123-C'],
    dagplanning: [`/beheer/dagplanning/${dates[1]}`, /Dagplanning/],
    dealers: ['/beheer/dealers', 'Dealers en merken'],
    opruimen: ['/beheer/opruimen', 'Persoonsgegevens opruimen'],
  }
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const [name, [url, heading]] of Object.entries(pages)) {
      await page.goto(url)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect.soft(overflow, `horizontal overflow on ${name} at ${width}`).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `screenshots/beheer-${name}-${width}.png`, fullPage: true })
    }
  }
})
