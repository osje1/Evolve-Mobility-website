import { and, eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin, readMails } from './fixtures.js'
import { createBrand, createDealer } from '../helpers/fixtures.js'
import { createTrainer } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong, formatMonth } from '../../shared/time.js'

const { contractorAvailability, plannings } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

// Moves the dashboard calendar to the month of a date, waiting for each month to load.
async function showMonthOf(page, date) {
  const [year, month] = date.split('-').map(Number)
  const label = page.getByTestId('maand')
  await expect(label).toBeVisible()
  for (let attempt = 0; attempt < 3 && (await label.textContent()) !== formatMonth(year, month); attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).click()
  }
  await expect(label).toHaveText(formatMonth(year, month))
  return page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)},`) })
}

async function pickLocation(scope, { brand, dealer }) {
  const combo = scope.getByRole('combobox', { name: 'Merk' })
  await combo.click()
  await combo.fill(brand.slice(0, 3))
  await scope.getByRole('option', { name: brand, exact: true }).click()
  if (dealer) await scope.getByRole('radio', { name: new RegExp(`^${dealer}`) }).check()
}

test('day view: two locations, planning people with fees, confirming with the zero fee question', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 409/)
  const ford = await createBrand(db, 'Ford')
  await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  await createDealer(db, { name: 'Van Dijk', brandIds: [ford.id], city: 'Utrecht' })
  const sanne = await createTrainer(db, { firstName: 'Sanne', lastName: 'de Boer', email: 'sanne@voorbeeld.nl', defaultFeeCents: 0 })
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl', kind: 'loondienst', defaultFeeCents: 25000 })
  const date = futureDate(9)
  await db.insert(contractorAvailability).values([
    { contractorId: sanne.id, date },
    { contractorId: bram.id, date },
  ])

  await loginAsAdmin(page, '/beheer/agenda')
  const mailsBefore = (await readMails()).length
  await (await showMonthOf(page, date)).click()
  await page.getByRole('link', { name: 'Dagweergave' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(formatDateLong(date), 'i'))

  // First location: the form is open on an empty day.
  const addForm = page.getByRole('form', { name: 'Locatie toevoegen' })
  await pickLocation(addForm, { brand: 'Ford', dealer: 'Gomes' })
  await addForm.getByRole('button', { name: 'Toevoegen' }).click()
  await expect(page.getByText('Locatie toegevoegd.')).toBeVisible()
  // Second location: Gomes is already on this day, so only Van Dijk is left for Ford.
  await page.getByRole('button', { name: 'Locatie toevoegen' }).click()
  await pickLocation(page.getByRole('form', { name: 'Locatie toevoegen' }), { brand: 'Ford' })
  await page.getByRole('form', { name: 'Locatie toevoegen' }).getByRole('button', { name: 'Toevoegen' }).click()
  await expect(page.getByRole('heading', { name: 'Van Dijk', level: 2 })).toBeVisible()

  // Plan Sanne at Gomes (her default fee is 0) and Bram at Van Dijk.
  const gomes = page.getByRole('form', { name: 'Iemand inplannen bij Gomes' })
  await gomes.getByLabel('Iemand inplannen').selectOption({ label: `${sanne.letter}. Sanne de Boer` })
  await expect(gomes.getByLabel(/Vergoeding voor deze dag \(excl\. btw\)/)).toHaveValue('0,00')
  await gomes.getByRole('button', { name: 'Inplannen' }).click()
  await expect(page.getByText('Ingepland. Klik op Bevestigen')).toBeVisible()
  const vanDijk = page.getByRole('form', { name: 'Iemand inplannen bij Van Dijk' })
  // Sanne is planned already: only Bram and Oscar are left.
  await expect(vanDijk.getByLabel('Iemand inplannen').locator('option')).toHaveText(['Kies wie...', 'Oscar Spermon (uzelf)', `${bram.letter}. Bram Jansen (loondienst)`])
  await vanDijk.getByLabel('Iemand inplannen').selectOption({ label: `${bram.letter}. Bram Jansen (loondienst)` })
  await expect(vanDijk.getByLabel('Vergoeding voor deze dag', { exact: true })).toHaveValue('250,00')
  await vanDijk.getByRole('button', { name: 'Inplannen' }).click()
  await expect(page.getByText('2 planningen zijn nog niet bevestigd.')).toBeVisible()
  // Nothing goes out before confirming.
  expect((await readMails()).slice(mailsBefore)).toEqual([])

  await page.screenshot({ path: `screenshots/beheer-dagweergave-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Bevestigen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Vergoeding is € 0,00, klopt dat?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Geen vergoeding voor: Sanne de Boer.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Ja, bevestigen' }).click()
  await expect(page.getByText('Bevestigd. 2 meldingen verstuurd.')).toBeVisible()
  const sent = (await readMails()).slice(mailsBefore).map((mail) => JSON.stringify(mail.to))
  expect(sent.filter((to) => to.includes('sanne@voorbeeld.nl'))).toHaveLength(1)
  expect(sent.filter((to) => to.includes('bram@voorbeeld.nl'))).toHaveLength(1)
  await expect(page.getByText(new RegExp(`^Projectnummer ${sanne.letter}\\d{8}$`))).toBeVisible()
  await expect(page.getByText(new RegExp(`^Projectnummer ${bram.letter}\\d{8}$`))).toBeVisible()
  await expect(page.getByText('nog niet bevestigd.')).toHaveCount(0)

  const rows = await db.select().from(plannings).where(and(eq(plannings.date, date), eq(plannings.status, 'bevestigd')))
  expect(rows.map((row) => row.feeCents).sort((a, b) => a - b)).toEqual([0, 25000])

  // The agenda shows both locations on that date and sends changes to the day view.
  await page.getByRole('link', { name: 'Terug naar de agenda' }).click()
  const cell = await showMonthOf(page, date)
  await expect(cell).toHaveAccessibleName(/2 locaties: Gomes, Van Dijk/)
  await cell.click()
  await expect(page.getByText('Op deze dag staan meerdere locaties. Pas ze aan in de dagweergave.')).toBeVisible()
})
