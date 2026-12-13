import { test, expect, futureDate } from './fixtures.js'
import { createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong } from '../../shared/time.js'

const { presence } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

async function arrange(db) {
  const trainer = await createTrainer(db)
  const gomes = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  const mossel = await createDealer(db, { name: 'Van Mossel', city: 'Breda' })
  const today = futureDate(0)
  await createDay(db, { date: today, locationId: gomes.location.id })
  const customers = []
  for (const [index, name] of ['Anna', 'Bram', 'Cas'].entries()) {
    customers.push(
      await insertBooking(db, {
        date: today,
        startTime: ['09:00', '10:15', '11:30'][index],
        endTime: ['10:15', '11:30', '12:45'][index],
        locationId: gomes.location.id,
        dealerId: gomes.dealer.id,
        status: index === 2 ? 'te_controleren' : 'goedgekeurd',
        firstName: name,
        lastName: 'Jansen',
        mobile: '0612345678',
        email: `${name.toLowerCase()}@voorbeeld.nl`,
        licensePlate: 'AB123C',
      }),
    )
  }
  await db.insert(presence).values({ bookingId: customers[0].id, status: 'aanwezig', registeredAt: new Date(), contractorId: trainer.id, signature: 'data:image/png;base64,AAAA' })
  const todayPlanning = await confirmedPlanning(db, { contractorId: trainer.id, date: today, locationId: gomes.location.id })
  const later = futureDate(5)
  await createDay(db, { date: later, locationId: mossel.location.id })
  await confirmedPlanning(db, { contractorId: trainer.id, date: later, locationId: mossel.location.id, feeCents: 16050 })
  const before = futureDate(-3)
  await createDay(db, { date: before, locationId: gomes.location.id })
  await confirmedPlanning(db, { contractorId: trainer.id, date: before, locationId: gomes.location.id })
  return { trainer, todayPlanning, later, before }
}

test('home screen with today, the coming days and the past, and the day with customers', async ({ page, db }) => {
  const { todayPlanning, later } = await arrange(db)
  await loginAsTrainer(page)

  await expect(page.getByRole('heading', { name: 'Koppel je agenda' })).toBeVisible()
  // On phones and tablets: how to put the app on the home screen, with the steps for the own device.
  const project = test.info().project.name
  if (project === 'desktop') {
    await expect(page.getByRole('heading', { name: 'Zet de app op je beginscherm' })).toHaveCount(0)
  } else {
    await expect(page.getByText(project === 'portal-iphone' ? 'Kies "Zet op beginscherm"' : 'Kies "App installeren"', { exact: false })).toBeVisible()
  }
  const today = page.getByRole('region', { name: 'Vandaag' })
  await expect(today.getByText('Gomes, Aalsmeer')).toBeVisible()
  await expect(today.getByText('€ 320,00 excl. btw')).toBeVisible()
  await expect(today.getByText(todayPlanning.projectNumber)).toBeVisible()
  await expect(today.getByRole('link', { name: /Anna Jansen/ })).toContainText('Aanwezig')
  await expect(today.getByRole('link', { name: /Bram Jansen/ })).toContainText('Nog open')
  const upcoming = page.getByRole('region', { name: /Vooruitblik/ })
  await expect(upcoming.getByRole('link', { name: new RegExp(formatDateLong(later)) })).toContainText('€ 160,50 excl. btw')
  await expect(page.getByRole('region', { name: /Verleden/ }).getByRole('link')).toHaveCount(1)
  await page.screenshot({ path: `screenshots/portal-home-${test.info().project.name}.png`, fullPage: true })

  // The calendar notice can be closed and stays away.
  await page.getByRole('button', { name: 'Niet nu' }).click()
  await expect(page.getByRole('heading', { name: 'Koppel je agenda' })).toHaveCount(0)
  if (project !== 'desktop') await page.getByRole('button', { name: 'Sluiten' }).click()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Vandaag' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Koppel je agenda' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Zet de app op je beginscherm' })).toHaveCount(0)

  await today.getByRole('link', { name: 'Open het dagoverzicht' }).click()
  await expect(page.getByRole('heading', { name: 'Gomes, Aalsmeer' })).toBeVisible()
  const cas = page.locator('li', { hasText: 'Cas Jansen' })
  await expect(cas.getByText('Nog niet gecontroleerd')).toBeVisible()
  await expect(cas.getByRole('link', { name: '06 12345678' })).toHaveAttribute('href', 'tel:0612345678')
  await expect(cas.getByText('AB-123-C')).toBeVisible()
  await page.screenshot({ path: `screenshots/portal-dag-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('link', { name: 'Terug' }).click()
  await expect(page.getByRole('region', { name: 'Vandaag' })).toBeVisible()
})

test('without any planning the home screen points to availability', async ({ page, db }) => {
  await createTrainer(db)
  await loginAsTrainer(page)
  await expect(page.getByText('Je bent nog niet ingepland voor de komende tijd.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Vandaag' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Beschikbaarheid doorgeven' })).toBeVisible()
})
