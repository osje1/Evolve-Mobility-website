import { and, eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin, readMails } from './fixtures.js'
import { createBrand, createDay, createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong, formatMonth } from '../../shared/time.js'

const { availabilityDays, bookings, contractorAvailability, plannings } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

// Moves the dashboard calendar to the month of a date and returns the cell of that date.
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

// The labels of the contractor choice, in order.
async function contractorOptions(form) {
  return form.getByRole('group').last().getByRole('radio').evaluateAll((items) => items.map((item) => item.closest('label').textContent.trim()))
}

test('agenda panel: open an empty day with a dealer, location and contractor, then a second location', async ({ page, db }) => {
  const ford = await createBrand(db, 'Ford')
  await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  await createDealer(db, { name: 'Van Dijk', brandIds: [ford.id], city: 'Utrecht' })
  const sanne = await createTrainer(db, { firstName: 'Sanne', lastName: 'de Boer', email: 'sanne@voorbeeld.nl', defaultFeeCents: 32000 })
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl', defaultFeeCents: 30000 })
  // Kees has not opened this day in his portal, so he is never offered.
  await createTrainer(db, { firstName: 'Kees', lastName: 'Visser', email: 'kees@voorbeeld.nl' })
  const date = futureDate(11)
  await db.insert(contractorAvailability).values([
    { contractorId: sanne.id, date },
    { contractorId: bram.id, date },
  ])

  await loginAsAdmin(page, '/beheer/agenda')
  const mailsBefore = (await readMails()).length
  await (await showMonthOf(page, date)).click()
  const flow = page.getByRole('form', { name: 'Vestiging inplannen' })
  await expect(flow.getByRole('heading', { name: 'Waar wilt u beschikbaarheid openzetten?' })).toBeVisible()
  const dealerList = flow.getByRole('list', { name: 'Dealers' })
  await expect(dealerList.getByRole('button')).toHaveCount(2)
  // Dealers are folded; opening one shows its location (and chooses it when there is only one).
  await expect(flow.getByRole('radio', { name: /^Aalsmeer/ })).toHaveCount(0)
  await dealerList.getByRole('button', { name: /^Gomes/ }).click()
  await expect(flow.getByRole('radio', { name: /^Aalsmeer/ })).toBeChecked()

  await flow.getByRole('button', { name: /Opdrachtnemer selecteren/ }).click()
  expect(await contractorOptions(flow)).toEqual(['Nog niemand', 'Oscar Spermon (uzelf)', `${sanne.letter}. Sanne de Boer`, `${bram.letter}. Bram Jansen`])
  await flow.getByRole('radio', { name: `${sanne.letter}. Sanne de Boer` }).check()
  await expect(flow.getByLabel(/Vergoeding voor deze dag/)).toHaveValue('320,00')
  await page.screenshot({ path: `screenshots/beheer-agenda-lege-dag-${test.info().project.name}.png`, fullPage: true })
  await flow.getByRole('button', { name: 'Bevestigen' }).click()
  await expect(page.getByText('Gomes, Aalsmeer opengezet en Sanne de Boer is ingepland. 1 melding verstuurd.')).toBeVisible()

  // Confirmed at once: Sanne got her message, the planning has a project number, the cell shows the place.
  const sent = (await readMails()).slice(mailsBefore).map((mail) => JSON.stringify(mail.to))
  expect(sent.filter((to) => to.includes('sanne@voorbeeld.nl'))).toHaveLength(1)
  const [planning] = await db.select().from(plannings).where(and(eq(plannings.date, date), eq(plannings.contractorId, sanne.id)))
  expect(planning).toMatchObject({ status: 'bevestigd', feeCents: 32000 })
  expect(planning.projectNumber).toMatch(new RegExp(`^${sanne.letter}\\d{8}$`))
  await expect(page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)}, Gomes, Aalsmeer`) })).toBeVisible()
  const gomes = page.getByRole('region', { name: /^Gomes,/ })
  await expect(gomes.getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Sanne de Boer')
  await expect(gomes.getByTestId('ingeschreven')).toHaveText('0/6 ingeschreven')

  // A second location the same day: Gomes is no longer offered, and neither is Sanne.
  await page.getByRole('button', { name: 'Nog een vestiging inplannen' }).click()
  await expect(dealerList.getByRole('button')).toHaveCount(1)
  await dealerList.getByRole('button', { name: /^Van Dijk/ }).click()
  await flow.getByRole('button', { name: /Opdrachtnemer selecteren/ }).click()
  expect(await contractorOptions(flow)).toEqual(['Nog niemand', 'Oscar Spermon (uzelf)', `${bram.letter}. Bram Jansen`])
  await flow.getByRole('radio', { name: `${bram.letter}. Bram Jansen` }).check()
  await flow.getByRole('button', { name: 'Bevestigen' }).click()
  await expect(page.getByText('Van Dijk, Utrecht opengezet en Bram Jansen is ingepland. 1 melding verstuurd.')).toBeVisible()

  const vanDijk = page.getByRole('region', { name: /^Van Dijk,/ })
  await expect(vanDijk).toContainText('Van Dijk Utrecht, Utrecht')
  await expect(vanDijk.getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Bram Jansen')
  await expect(vanDijk.getByTestId('ingeschreven')).toHaveText('0/6 ingeschreven')
  await expect(page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)}, 2 locaties: Gomes, Van Dijk`) })).toBeVisible()
  const all = (await readMails()).slice(mailsBefore).map((mail) => JSON.stringify(mail.to))
  expect(all.filter((to) => to.includes('bram@voorbeeld.nl'))).toHaveLength(1)
  expect(all.filter((to) => to.includes('kees@voorbeeld.nl'))).toHaveLength(0)
})

test('agenda panel: two locations each show their own time slots and customers', async ({ page, db }) => {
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
  await insertBooking(db, { date, startTime: '09:00', endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Fenna', lastName: 'Gomeskant', licensePlate: 'GG111G' })
  await insertBooking(db, { date, startTime: '10:15', endTime: '11:30', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Gijs', lastName: 'Gomeskant', licensePlate: 'GG222G' })
  await insertBooking(db, { date, startTime: '10:15', endTime: '11:30', locationId: vanDijk.location.id, dealerId: vanDijk.dealer.id, status: 'goedgekeurd', firstName: 'Joost', lastName: 'Dijkkant', licensePlate: 'HH222H' })

  await loginAsAdmin(page, '/beheer/agenda')
  await (await showMonthOf(page, date)).click()
  const gomesCard = page.getByRole('region', { name: /^Gomes,/ })
  const vanDijkCard = page.getByRole('region', { name: /^Van Dijk,/ })
  await expect(gomesCard.getByTestId('ingeschreven')).toHaveText('2/6 ingeschreven')
  await expect(vanDijkCard.getByTestId('ingeschreven')).toHaveText('1/6 ingeschreven')
  await expect(gomesCard.getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Sanne de Boer')
  await expect(vanDijkCard.getByRole('list', { name: 'Opdrachtnemers' })).toContainText('Bram Jansen')
  // Folded: no customers in view, and no mixed list of appointments.
  await expect(page.getByRole('link', { name: /Gomeskant|Dijkkant/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Afspraken deze dag' })).toHaveCount(0)
  await page.screenshot({ path: `screenshots/beheer-agenda-twee-locaties-${test.info().project.name}.png`, fullPage: true })

  // Unfold Van Dijk: its six time slots, with only its own customer.
  await vanDijkCard.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await expect(vanDijkCard.getByTestId('tijdslot')).toHaveCount(6)
  await expect(vanDijkCard.getByTestId('tijdslot').filter({ hasText: '10:15 tot 11:30' })).toContainText('Joost Dijkkant')
  await expect(vanDijkCard.getByTestId('tijdslot').filter({ hasText: '09:00 tot 10:15' })).toContainText('Nog niemand ingeschreven')
  await expect(vanDijkCard.getByRole('link', { name: /Gomeskant/ })).toHaveCount(0)
  await expect(gomesCard.getByTestId('tijdslot')).toHaveCount(0)
  await page.screenshot({ path: `screenshots/beheer-agenda-uitgeklapt-${test.info().project.name}.png`, fullPage: true })
  // Fold it again.
  await vanDijkCard.getByRole('button', { name: /Tijdsloten inklappen/ }).click()
  await expect(vanDijkCard.getByTestId('tijdslot')).toHaveCount(0)

  // A customer opens the booking; Terug returns to the same day with that location unfolded.
  await gomesCard.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await gomesCard.getByRole('link', { name: 'Gijs Gomeskant' }).click()
  await expect(page).toHaveURL(/\/beheer\/boekingen\/\d+$/)
  await page.getByRole('link', { name: 'Terug naar de dag' }).click()
  await expect(page).toHaveURL(new RegExp(`/beheer/agenda\\?dag=${date}$`))
  await expect(page.getByRole('region', { name: /^Gomes,/ }).getByRole('link', { name: 'Gijs Gomeskant' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Van Dijk,/ }).getByTestId('tijdslot')).toHaveCount(0)
})

test('agenda panel: cancelling a dealer on a day mails its customers and trainer, the other dealer stays', async ({ page, db }) => {
  const ford = await createBrand(db, 'Ford')
  const gomes = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  const vanDijk = await createDealer(db, { name: 'Van Dijk', brandIds: [ford.id], city: 'Utrecht' })
  const sanne = await createTrainer(db, { firstName: 'Sanne', lastName: 'de Boer', email: 'sanne@voorbeeld.nl' })
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl' })
  const date = futureDate(13)
  for (const [dealer, trainer] of [[gomes, sanne], [vanDijk, bram]]) {
    await createDay(db, { date, locationId: dealer.location.id })
    await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id })
  }
  await insertBooking(db, { date, startTime: '09:00', endTime: '10:15', locationId: gomes.location.id, dealerId: gomes.dealer.id, status: 'goedgekeurd', firstName: 'Fenna', lastName: 'Gomeskant', licensePlate: 'GG111G', email: 'fenna@voorbeeld.nl' })
  await insertBooking(db, { date, startTime: '10:15', endTime: '11:30', locationId: vanDijk.location.id, dealerId: vanDijk.dealer.id, status: 'goedgekeurd', firstName: 'Joost', lastName: 'Dijkkant', licensePlate: 'HH222H', email: 'joost@voorbeeld.nl' })

  await loginAsAdmin(page, '/beheer/agenda')
  const mailsBefore = (await readMails()).length
  await (await showMonthOf(page, date)).click()
  const gomesCard = page.getByRole('region', { name: /^Gomes,/ })
  await gomesCard.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await gomesCard.getByRole('button', { name: 'Dag bij Gomes annuleren' }).click()

  // The dialog says who gets a mail before anything happens.
  const dialog = page.getByRole('dialog', { name: 'Dag bij Gomes annuleren?' })
  await expect(dialog.getByRole('list', { name: 'Klanten die een mail krijgen' })).toHaveText('09:00 Fenna Gomeskant')
  await expect(dialog).toContainText('Sanne de Boer krijgt een mail dat de dag niet doorgaat')
  await expect(dialog).toContainText('Klanten van Gomes kunnen deze datum daarna niet meer kiezen.')
  await dialog.getByLabel('Toelichting voor de klanten (optioneel)').fill('De showroom is die dag gesloten.')
  await page.screenshot({ path: `screenshots/beheer-agenda-dag-annuleren-${test.info().project.name}.png`, fullPage: true })
  await dialog.getByRole('button', { name: 'Dag annuleren' }).click()
  await expect(page.getByText('Dag bij Gomes geannuleerd. 1 klant en 1 opdrachtnemer hebben een mail gekregen.')).toBeVisible()

  await expect(page.getByRole('region', { name: /^Gomes,/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Van Dijk,/ }).getByTestId('ingeschreven')).toHaveText('1/6 ingeschreven')
  await expect(page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)}, Van Dijk, Utrecht`) })).toBeVisible()
  const mails = (await readMails()).slice(mailsBefore)
  const to = (address) => mails.filter((mail) => JSON.stringify(mail.to).includes(address))
  expect(to('fenna@voorbeeld.nl').map((mail) => mail.subject)).toEqual(['Uw afspraak is geannuleerd'])
  expect(to('fenna@voorbeeld.nl')[0].text).toContain('De showroom is die dag gesloten.')
  expect(to('sanne@voorbeeld.nl').map((mail) => mail.subject)).toEqual([expect.stringMatching(/^(Wijziging op korte termijn\. )?Geannuleerd: /)])
  expect(to('joost@voorbeeld.nl')).toHaveLength(0)
  expect(to('bram@voorbeeld.nl')).toHaveLength(0)
  const statuses = (await db.select().from(bookings).where(eq(bookings.date, date))).map((row) => [row.firstName, row.status]).sort()
  expect(statuses).toEqual([['Fenna', 'geannuleerd'], ['Joost', 'goedgekeurd']])
})

test('agenda panel: a dealer added by mistake is taken away without any mail', async ({ page, db }) => {
  const ford = await createBrand(db, 'Ford')
  await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  const date = futureDate(14)
  await loginAsAdmin(page, '/beheer/agenda')
  const mailsBefore = (await readMails()).length
  await (await showMonthOf(page, date)).click()
  const flow = page.getByRole('form', { name: 'Vestiging inplannen' })
  await flow.getByRole('list', { name: 'Dealers' }).getByRole('button', { name: /^Gomes/ }).click()
  await flow.getByRole('button', { name: 'Openzetten zonder opdrachtnemer' }).click()
  const card = page.getByRole('region', { name: /^Gomes,/ })
  await expect(card).toBeVisible()

  await card.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await card.getByRole('button', { name: 'Dealer weghalen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Gomes van deze dag weghalen?' })
  await expect(dialog).toContainText('Er gaat geen mail uit.')
  await expect(dialog.getByLabel('Toelichting voor de klanten (optioneel)')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Weghalen' }).click()
  await expect(page.getByText('Gomes is van deze dag gehaald.')).toBeVisible()
  await expect(page.getByRole('region', { name: /^Gomes,/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Waar wilt u beschikbaarheid openzetten?' })).toBeVisible()
  expect(await db.select().from(availabilityDays)).toHaveLength(0)
  expect((await readMails()).slice(mailsBefore)).toHaveLength(0)
})
