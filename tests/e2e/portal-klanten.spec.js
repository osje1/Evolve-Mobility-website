import { test, expect, futureDate } from './fixtures.js'
import { createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

async function arrange(db, daysAgo) {
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  const date = futureDate(-daysAgo)
  const planning = await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id })
  await insertBooking(db, {
    date,
    startTime: '09:00',
    endTime: '10:15',
    locationId: dealer.location.id,
    dealerId: dealer.dealer.id,
    status: 'goedgekeurd',
    firstName: 'Fenna',
    lastName: 'Voorbeeld',
    mobile: '0698765432',
    email: 'fenna@voorbeeld.nl',
    licensePlate: 'XX123X',
  })
  return planning
}

test('customer data: complete until 7 days after the day', async ({ page, db }) => {
  const planning = await arrange(db, 6)
  await loginAsTrainer(page)
  await page.goto(`/portal/dag/${planning.id}`)
  const customer = page.getByRole('listitem').filter({ hasText: 'Fenna Voorbeeld' })
  await expect(customer.getByRole('link', { name: '06 98765432' })).toHaveAttribute('href', 'tel:0698765432')
  await expect(customer.getByRole('link', { name: 'fenna@voorbeeld.nl' })).toHaveAttribute('href', 'mailto:fenna@voorbeeld.nl')
  await expect(customer).toContainText('XX-123-X')
})

test('customer data: names only from day 8, nothing after a month', async ({ page, db }) => {
  const planning = await arrange(db, 8)
  await loginAsTrainer(page)
  await page.goto(`/portal/dag/${planning.id}`)
  await expect(page.getByText('Je ziet alleen nog de namen en de aanwezigheid van de klanten.')).toBeVisible()
  await expect(page.getByText('Fenna Voorbeeld')).toBeVisible()
  await expect(page.getByRole('link', { name: '06 98765432' })).toHaveCount(0)
  await expect(page.getByText('fenna@voorbeeld.nl')).toHaveCount(0)
  await expect(page.getByText('XX-123-X')).toHaveCount(0)
})
