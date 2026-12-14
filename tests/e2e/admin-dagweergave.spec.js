import { and, eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin, readMails } from './fixtures.js'
import { createBrand, createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer } from './portalFixtures.js'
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

// The planning form of a day: dealers first, a dealer folds open to its locations.
async function openLocation(page, dealer) {
  const form = page.getByRole('form', { name: 'Vestiging inplannen' })
  await form.getByRole('list', { name: 'Dealers' }).getByRole('button', { name: new RegExp(`^${dealer}`) }).click()
  return form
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

  // First location: the form is open on an empty day. Dealer, then the contractor: only people available
  // that day and Oscar himself are offered. Bevestigen confirms right away, after the zero fee question.
  const addForm = await openLocation(page, 'Gomes')
  await addForm.getByRole('button', { name: /Opdrachtnemer selecteren/ }).click()
  const names = await addForm.getByRole('group').last().getByRole('radio').evaluateAll((items) => items.map((item) => item.closest('label').textContent.trim()))
  expect(names).toEqual(['Nog niemand', 'Oscar Spermon (uzelf)', `${sanne.letter}. Sanne de Boer`, `${bram.letter}. Bram Jansen (loondienst)`])
  await addForm.getByRole('radio', { name: `${sanne.letter}. Sanne de Boer` }).check()
  await expect(addForm.getByLabel(/Vergoeding voor deze dag \(excl\. btw\)/)).toHaveValue('0,00')
  await addForm.getByRole('button', { name: 'Bevestigen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Vergoeding is € 0,00, klopt dat?' })
  await expect(dialog.getByText('Geen vergoeding voor: Sanne de Boer.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Ja, bevestigen' }).click()
  await expect(page.getByText('Gomes, Aalsmeer opengezet en Sanne de Boer is ingepland. 1 melding verstuurd.')).toBeVisible()
  // Folded: the dealer and who is planned there, no planning forms or customers.
  const gomesBlock = page.getByRole('region', { name: /^Gomes,/ })
  await expect(gomesBlock.getByRole('list', { name: 'Ingepland' })).toContainText('Sanne de Boer')
  await expect(gomesBlock.getByRole('button', { name: /Klanten en details tonen/ })).toHaveAttribute('aria-expanded', 'false')

  // Second location without a person: Gomes is already on this day, so only Van Dijk is offered.
  await page.getByRole('button', { name: 'Nog een vestiging inplannen' }).click()
  const second = page.getByRole('form', { name: 'Vestiging inplannen' })
  await expect(second.getByRole('list', { name: 'Dealers' }).getByRole('button')).toHaveCount(1)
  await openLocation(page, 'Van Dijk')
  await second.getByRole('button', { name: 'Openzetten zonder opdrachtnemer' }).click()
  await expect(page.getByRole('heading', { name: 'Van Dijk', level: 2 })).toBeVisible()

  // Plan Bram at Van Dijk from the unfolded location: a concept until Bevestigen.
  const vanDijkBlock = page.getByRole('region', { name: /^Van Dijk,/ })
  await expect(vanDijkBlock.getByText('Nog niemand ingepland.')).toBeVisible()
  await vanDijkBlock.getByRole('button', { name: /Klanten en details tonen/ }).click()
  const vanDijk = page.getByRole('form', { name: 'Iemand inplannen bij Van Dijk' })
  // Sanne is planned already: only Bram and Oscar are left.
  await expect(vanDijk.getByLabel('Iemand inplannen').locator('option')).toHaveText(['Kies wie...', 'Oscar Spermon (uzelf)', `${bram.letter}. Bram Jansen (loondienst)`])
  await vanDijk.getByLabel('Iemand inplannen').selectOption({ label: `${bram.letter}. Bram Jansen (loondienst)` })
  await expect(vanDijk.getByLabel('Vergoeding voor deze dag', { exact: true })).toHaveValue('250,00')
  await vanDijk.getByRole('button', { name: 'Inplannen' }).click()
  await expect(page.getByText('1 planning is nog niet bevestigd.')).toBeVisible()
  const beforeBram = (await readMails()).slice(mailsBefore).map((mail) => JSON.stringify(mail.to))
  expect(beforeBram.filter((to) => to.includes('bram@voorbeeld.nl'))).toHaveLength(0)

  await page.screenshot({ path: `screenshots/beheer-dagweergave-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Bevestigen', exact: true }).click()
  await expect(page.getByText('Bevestigd. 1 melding verstuurd.')).toBeVisible()
  const sent = (await readMails()).slice(mailsBefore).map((mail) => JSON.stringify(mail.to))
  expect(sent.filter((to) => to.includes('sanne@voorbeeld.nl'))).toHaveLength(1)
  expect(sent.filter((to) => to.includes('bram@voorbeeld.nl'))).toHaveLength(1)
  await gomesBlock.getByRole('button', { name: /Klanten en details tonen/ }).click()
  await expect(page.getByText(new RegExp(`^Projectnummer ${sanne.letter}\\d{8}$`))).toBeVisible()
  await expect(page.getByText(new RegExp(`^Projectnummer ${bram.letter}\\d{8}$`))).toBeVisible()
  await expect(page.getByText('nog niet bevestigd.')).toHaveCount(0)

  const rows = await db.select().from(plannings).where(and(eq(plannings.date, date), eq(plannings.status, 'bevestigd')))
  expect(rows.map((row) => row.feeCents).sort((a, b) => a - b)).toEqual([0, 25000])

  // The agenda shows both locations on that date, each as its own card in the panel.
  await page.getByRole('link', { name: 'Terug naar de agenda' }).click()
  const cell = await showMonthOf(page, date)
  await expect(cell).toHaveAccessibleName(/2 locaties: Gomes, Van Dijk/)
  await cell.click()
  await expect(page.getByRole('region', { name: /^Gomes,/ }).getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Sanne de Boer')
  await expect(page.getByRole('region', { name: /^Van Dijk,/ }).getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Bram Jansen')
})

test('day view: locations are folded, unfold to see the customers and open one', async ({ page, db }) => {
  const ford = await createBrand(db, 'Ford')
  const gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  const vanDijk = await createDealer(db, { name: 'Van Dijk', brandIds: [ford.id], city: 'Utrecht' })
  const sanne = await createTrainer(db, { firstName: 'Sanne', lastName: 'de Boer', email: 'sanne@voorbeeld.nl' })
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl' })
  const date = futureDate(12)
  for (const [dealer, trainer] of [[gomes, sanne], [vanDijk, bram]]) {
    await createDay(db, { date, locationId: dealer.location.id })
    await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id })
  }
  await insertBooking(db, { date, startTime: '09:00', endTime: '10:00', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Fenna', lastName: 'Gomeskant', licensePlate: 'GG111G' })
  await insertBooking(db, { date, startTime: '10:15', endTime: '11:15', locationId: vanDijk.location.id, dealerId: vanDijk.dealer.id, status: 'goedgekeurd', firstName: 'Joost', lastName: 'Dijkkant', licensePlate: 'HH222H' })

  await loginAsAdmin(page, `/beheer/dag/${date}`)
  const gomesBlock = page.getByRole('region', { name: /^Gomes,/ })
  const vanDijkBlock = page.getByRole('region', { name: /^Van Dijk,/ })
  await expect(gomesBlock.getByRole('list', { name: 'Ingepland' })).toContainText('Sanne de Boer')
  await expect(vanDijkBlock.getByRole('list', { name: 'Ingepland' })).toContainText('Bram Jansen')
  // Folded: no customers in view.
  await expect(page.getByRole('link', { name: 'Fenna Gomeskant' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Joost Dijkkant' })).toHaveCount(0)
  await page.screenshot({ path: `screenshots/beheer-dag-ingeklapt-${test.info().project.name}.png`, fullPage: true })

  const toggle = vanDijkBlock.getByRole('button', { name: /Klanten en details tonen/ })
  await expect(toggle).toContainText('1 klant')
  await toggle.click()
  await expect(vanDijkBlock.getByRole('button', { name: /Klanten en details verbergen/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: 'Fenna Gomeskant' })).toHaveCount(0)
  await page.screenshot({ path: `screenshots/beheer-dag-uitgeklapt-${test.info().project.name}.png`, fullPage: true })

  // The customer opens the booking; back returns to the day with the same location unfolded.
  await vanDijkBlock.getByRole('link', { name: 'Joost Dijkkant' }).click()
  await expect(page).toHaveURL(/\/beheer\/boekingen\/\d+$/)
  await expect(page.getByText('Joost Dijkkant').first()).toBeVisible()
  await page.getByRole('link', { name: 'Terug naar de dag' }).click()
  await expect(page).toHaveURL(new RegExp(`/beheer/dag/${date}$`))
  await expect(vanDijkBlock.getByRole('link', { name: 'Joost Dijkkant' })).toBeVisible()
  await expect(gomesBlock.getByRole('button', { name: /Klanten en details tonen/ })).toHaveAttribute('aria-expanded', 'false')
})
