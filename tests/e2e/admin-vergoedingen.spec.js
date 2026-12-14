import { test, expect, futureDate, loginAsAdmin } from './fixtures.js'
import { createDealer } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer } from './portalFixtures.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

test('fees in the dashboard: per contractor per month, filtered on one contractor', async ({ page, db }) => {
  const sanne = await createTrainer(db)
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl', kind: 'loondienst' })
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  const month = futureDate(0).slice(0, 7)
  await confirmedPlanning(db, { contractorId: sanne.id, date: `${month}-01`, locationId: dealer.location.id, feeCents: 32000 })
  await confirmedPlanning(db, { contractorId: sanne.id, date: `${month}-02`, locationId: dealer.location.id, feeCents: 16050 })
  await confirmedPlanning(db, { contractorId: bram.id, date: `${month}-02`, locationId: dealer.location.id, feeCents: 25000 })

  await loginAsAdmin(page, '/beheer/opdrachtnemers')
  await page.getByRole('link', { name: 'Vergoedingen per maand' }).click()
  await expect(page.getByRole('heading', { name: 'Vergoedingen', level: 1 })).toBeVisible()
  await expect(page.getByText('€ 730,50')).toBeVisible()
  const sannePanel = page.getByRole('region', { name: 'Sanne de Boer' })
  await expect(sannePanel.getByRole('row')).toHaveCount(4)
  await expect(sannePanel.getByRole('row').last()).toContainText('€ 480,50')
  await page.screenshot({ path: `screenshots/beheer-vergoedingen-${test.info().project.name}.png`, fullPage: true })

  await page.getByLabel('Opdrachtnemer').selectOption({ label: `${bram.letter}. Bram Jansen` })
  await expect(page).toHaveURL(new RegExp(`opdrachtnemer=${bram.id}`))
  await expect(page.getByRole('region', { name: 'Sanne de Boer' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Bram Jansen' })).toContainText('€ 250,00')
})
