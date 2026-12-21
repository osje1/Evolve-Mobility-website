// Dashboard screenshots for visual review. Only runs with SCREENSHOTS=1.
import { test, expect, futureDate, loginAsAdmin } from './fixtures.js'
import { createBrand, createDealer, createDay, createLocation, insertBooking } from '../helpers/fixtures.js'
import { formatDateLong } from '../../shared/time.js'

test.skip(!process.env.SCREENSHOTS, 'Screenshots only on request')

test('dashboard pages', async ({ page, db, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop')
  test.setTimeout(300000)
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
  const first = await insertBooking(db, { ...base, date: dates[0], startTime: '09:00', endTime: '10:15', locationId: a.location.id, dealerId: a.dealer.id, brandId: ford.id, firstName: 'Christiaan', lastName: 'van den Heuvel-Janssen', licensePlate: 'AB123C', customerNote: 'Graag uitleg over laden.', rdwStatus: 'gevonden', rdwBrand: 'FORD', rdwModel: 'MUSTANG MACH-E', rdwColor: 'WIT', rdwFuel: 'elektrisch' })
  await insertBooking(db, { ...base, date: dates[1], startTime: '10:15', endTime: '11:30', locationId: b.location.id, dealerId: b.dealer.id, brandId: mercedes.id, firstName: 'Anna', lastName: 'Bakker', licensePlate: 'XX99XX', model: 'EQA', rdwStatus: 'gevonden', rdwBrand: 'MITSUBISHI', rdwModel: 'MITSUBISHI OUTLANDER', rdwColor: 'GRIJS', rdwFuel: 'plugin_hybride' })
  await insertBooking(db, { ...base, date: dates[1], startTime: '13:15', endTime: '14:30', locationId: b.location.id, dealerId: b.dealer.id, brandId: mercedes.id, firstName: 'Bert', lastName: 'Visser', licensePlate: 'GBXX12', status: 'goedgekeurd', rdwStatus: 'gevonden', rdwBrand: 'VOLKSWAGEN', rdwModel: 'GOLF', rdwColor: 'ZWART', rdwFuel: 'benzine' })

  await loginAsAdmin(page)
  const pages = {
    home: ['/beheer', 'Home'],
    controleren: ['/beheer/te-controleren', 'Te controleren'],
    agenda: ['/beheer/agenda', 'Agenda'],
    boekingen: ['/beheer/boekingen', 'Boekingen'],
    detail: [`/beheer/boekingen/${first.id}`, 'AB-123-C'],
    dagplanning: [`/beheer/dagplanning/${dates[1]}`, /Dagplanning/],
    dealers: ['/beheer/dealers', 'Dealers en merken'],
    opruimen: ['/beheer/opruimen', 'Persoonsgegevens opruimen'],
    opdrachtnemers: ['/beheer/opdrachtnemers', 'Opdrachtnemers'],
    presentie: ['/beheer/presentie', 'Presentie'],
    vergoedingen: ['/beheer/vergoedingen', 'Vergoedingen'],
    beveiliging: ['/beheer/beveiliging', 'Beveiliging'],
  }
  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const [name, [url, heading]] of Object.entries(pages)) {
      await page.goto(url)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.locator('[data-skeleton]')).toHaveCount(0)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect.soft(overflow, `horizontal overflow on ${name} at ${width}`).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `screenshots/beheer-${name}-${width}.png`, fullPage: true })
    }
  }

  // Open states: a day in the agenda, and the new dealer form with the brand list open.
  await createLocation(db, b.dealer.id, { name: 'Gomes Almere', street: 'Stadhuisplein 1', postalCode: '1315 RA', city: 'Almere' })
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/beheer/agenda')
    await page.getByRole('button', { name: new RegExp(`^${formatDateLong(dates[1])},`) }).click()
    await expect(page.getByRole('region', { name: /^Gomes,/ })).toContainText('2/6 ingeschreven')
    await page.screenshot({ path: `screenshots/beheer-agenda-dag-${width}.png`, fullPage: true })
    const later = page.getByRole('button', { name: new RegExp(`^${formatDateLong(dates[2])},`) })
    // The date may be in the next month.
    if (!(await later.isVisible())) await page.getByRole('button', { name: 'Volgende maand' }).click()
    await later.click()
    await page.screenshot({ path: `screenshots/beheer-agenda-keuze-${width}.png`, fullPage: true })

    await page.goto('/beheer/dealers')
    await page.getByRole('button', { name: 'Nieuwe dealer toevoegen' }).click()
    const form = page.getByRole('form', { name: 'Nieuwe dealer' })
    await form.getByLabel('Naam van de dealer').fill('Autohuis Voorbeeld')
    await form.getByRole('group', { name: 'Vestiging 1' }).getByLabel('Postcode').fill('1071XX')
    await form.getByRole('group', { name: 'Vestiging 1' }).getByLabel('Huisnummer').fill('1')
    await expect(form.getByText('Gevonden: Museumstraat 1, Amsterdam')).toBeVisible()
    await form.getByRole('combobox', { name: 'Merken' }).fill('f')
    await page.screenshot({ path: `screenshots/beheer-dealer-nieuw-${width}.png`, fullPage: true })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect.soft(overflow, `horizontal overflow on new dealer form at ${width}`).toBeLessThanOrEqual(0)
  }

  // Security page during setup, and the login page with e-mail address and code.
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/beheer/beveiliging')
    await page.getByRole('button', { name: /Authenticator instellen|Opnieuw instellen/ }).click()
    await expect(page.getByRole('img', { name: 'QR-code voor de authenticator-app' })).toBeVisible()
    await page.screenshot({ path: `screenshots/beheer-beveiliging-${width}.png`, fullPage: true })
  }
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/beheer/inloggen')
    await expect(page.getByRole('form', { name: 'Inloggen met code' })).toBeVisible()
    await page.screenshot({ path: `screenshots/beheer-inloggen-${width}.png`, fullPage: true })
  }
})

