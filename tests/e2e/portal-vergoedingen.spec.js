import { test, expect, futureDate } from './fixtures.js'
import { createDealer } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'
import { formatMonth } from '../../shared/time.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

test('my fees: the days of the month, the total, copying a project number and the PDF', async ({ page, db }) => {
  const trainer = await createTrainer(db)
  const other = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl' })
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  // Two days in the current month (today and tomorrow may cross into the next month: use the 1st and 2nd).
  const month = futureDate(0).slice(0, 7)
  const first = await confirmedPlanning(db, { contractorId: trainer.id, date: `${month}-01`, locationId: dealer.location.id, feeCents: 32050 })
  await confirmedPlanning(db, { contractorId: trainer.id, date: `${month}-02`, locationId: dealer.location.id, feeCents: 16000 })
  const foreign = await confirmedPlanning(db, { contractorId: other.id, date: `${month}-02`, locationId: dealer.location.id, feeCents: 99900 })

  await loginAsTrainer(page)
  await page.getByRole('navigation', { name: 'Snel naar' }).getByRole('link', { name: 'Mijn vergoedingen' }).click()
  await expect(page.getByRole('heading', { name: 'Mijn vergoedingen' })).toBeVisible()
  const [year, number] = month.split('-').map(Number)
  await expect(page.getByTestId('maand')).toHaveText(formatMonth(year, number))
  await expect(page.getByTestId('totaal')).toHaveText('€ 480,50')
  await expect(page.getByText('excl. btw').first()).toBeVisible()
  const days = page.getByRole('list', { name: /^Dagen in / })
  await expect(days.getByRole('listitem')).toHaveCount(2)
  await expect(days).toContainText(first.projectNumber)
  await expect(days).not.toContainText(foreign.projectNumber)
  await page.screenshot({ path: `screenshots/portal-vergoedingen-${test.info().project.name}.png`, fullPage: true })

  // The PDF of the month downloads with the session of the trainer.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: /^Download PDF van / }).click()])
  expect(download.suggestedFilename()).toBe(`vergoedingen-${trainer.letter}-${month}.pdf`)

  // An empty month.
  await page.getByRole('button', { name: 'Volgende maand' }).click()
  await expect(page.getByTestId('totaal')).toHaveText('€ 0,00')
  await expect(page.getByText('In deze maand heb je geen bevestigde dagen.')).toBeVisible()
})
