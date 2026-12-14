import { eq } from 'drizzle-orm'
import { test, expect, futureDate } from './fixtures.js'
import { createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong } from '../../shared/time.js'

const { contractorAvailability } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

// Pages the calendar to the month of the date, waiting for every month to load.
async function dayButton(page, date) {
  const target = date.slice(0, 7)
  const calendar = page.getByTestId('kalender')
  await expect(calendar).toBeVisible()
  for (let attempt = 0; attempt < 3; attempt++) {
    const shown = await calendar.getAttribute('data-maand')
    if (shown === target) break
    await page.getByRole('button', { name: shown < target ? 'Volgende maand' : 'Vorige maand' }).click()
    await expect(page.locator(`[data-testid="kalender"][data-maand="${shown < target ? nextMonth(shown) : previousMonth(shown)}"]`)).toBeVisible()
  }
  const button = page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)},`) })
  await expect(button).toBeVisible()
  return button
}

function nextMonth(month) {
  const [year, number] = month.split('-').map(Number)
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`
}

function previousMonth(month) {
  const [year, number] = month.split('-').map(Number)
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`
}

test('choosing days, a period and a weekly rule; a planned day cannot be withdrawn', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 409/)
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db)
  const planned = futureDate(4)
  await db.insert(contractorAvailability).values({ contractorId: trainer.id, date: planned })
  await confirmedPlanning(db, { contractorId: trainer.id, date: planned, locationId: dealer.location.id })
  await loginAsTrainer(page)
  await page.getByRole('navigation', { name: 'Snel naar' }).getByRole('link', { name: 'Agenda', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible()

  const first = futureDate(2)
  const second = futureDate(3)
  await (await dayButton(page, first)).click()
  // The second day can be in the next month.
  await (await dayButton(page, second)).click()
  await expect(page.getByText('2 dagen gekozen')).toBeVisible()
  await page.screenshot({ path: `screenshots/portal-beschikbaarheid-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Beschikbaar', exact: true }).last().click()
  await expect(page.getByText('2 dagen aangepast: beschikbaar.')).toBeVisible()
  await expect(await dayButton(page, second)).toHaveAccessibleName(/beschikbaar$/)

  const rows = await db.select().from(contractorAvailability).where(eq(contractorAvailability.contractorId, trainer.id))
  expect(rows.map((row) => row.date).sort()).toEqual([first, second, planned].sort())

  // The planned day: withdrawing is refused with the request to contact Evolve Mobility.
  await page.getByRole('tab', { name: 'Periode' }).click()
  await page.getByLabel('Van', { exact: true }).fill(planned)
  await page.getByLabel('Tot en met').fill(planned)
  await page.getByRole('button', { name: 'Niet beschikbaar' }).click()
  await expect(page.getByText('Neem contact op met Evolve Mobility')).toBeVisible()

  // A weekly rule.
  await page.getByRole('tab', { name: 'Herhalend' }).click()
  await page.getByRole('button', { name: 'zaterdag' }).click()
  await page.getByLabel('Van', { exact: true }).fill(futureDate(1))
  await page.getByLabel('Tot en met').fill(futureDate(28))
  await page.getByRole('button', { name: 'Beschikbaar', exact: true }).click()
  await expect(page.getByText(/dagen aangepast: beschikbaar\./)).toBeVisible()
  const after = await db.select().from(contractorAvailability).where(eq(contractorAvailability.contractorId, trainer.id))
  expect(after.length).toBeGreaterThanOrEqual(3 + 3)
})

test('a planned day in the Agenda opens that day with every time slot; back returns to the same month', async ({ page, db }) => {
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db, { name: 'Autohuis Proef', city: 'Utrecht' })
  // Far enough ahead to be in a later month than today.
  const date = futureDate(40)
  await createDay(db, { date, locationId: dealer.location.id })
  await insertBooking(db, { date, startTime: '10:15', endTime: '11:30', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'goedgekeurd', firstName: 'Fenna', lastName: 'Voorbeeld' })
  await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id, feeCents: 32000 })
  await loginAsTrainer(page)
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Agenda' }).click()

  const button = await dayButton(page, date)
  await expect(button).toHaveAccessibleName(/ingepland, open deze dag$/)
  await button.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Autohuis Proef, Utrecht' })).toBeVisible()
  await expect(page.getByText('€ 320,00 excl. btw')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Fenna Voorbeeld' })).toContainText('10:15')
  // Six slots: one customer and five open slots.
  await expect(page.getByTestId('open-tijdslot')).toHaveCount(5)
  await expect(page.getByTestId('open-tijdslot').first()).toContainText('09:00')
  await expect(page.getByTestId('open-tijdslot').first()).toContainText('Er heeft zich nog niemand ingeschreven.')
  await page.screenshot({ path: `screenshots/portal-agenda-dag-${test.info().project.name}.png`, fullPage: true })

  await page.getByRole('link', { name: 'Terug' }).click()
  await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible()
  await expect(page.getByTestId('kalender')).toHaveAttribute('data-maand', date.slice(0, 7))
})
