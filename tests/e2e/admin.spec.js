import { eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin, readMails, selectDate, fillDetails } from './fixtures.js'
import { createBrand, createDealer, createDay, insertBooking } from '../helpers/fixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong, formatMonth } from '../../shared/time.js'

const { bookings, availabilityDays, dealers } = schema

// Every test starts logged out: the dashboard first gets a 401 and sends the user to the login page.
test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

async function arrange(db) {
  const ford = await createBrand(db, 'Ford')
  const dealer = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  return { ford, ...dealer }
}

async function pending(db, dealer, date, startTime, licensePlate, firstName) {
  return insertBooking(db, { date, startTime, endTime: '10:15', locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate, firstName, lastName: 'Test', email: 'delivered@resend.dev', mobile: '0612345678', brandId: dealer.ford.id })
}

// Moves the dashboard availability calendar to the month of a date, waiting for each month to load.
async function showMonthOf(page, date) {
  const [year, month] = date.split('-').map(Number)
  const target = formatMonth(year, month)
  const label = page.getByTestId('maand')
  await expect(label).toBeVisible()
  for (let attempt = 0; attempt < 6 && (await label.textContent()) !== target; attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).click()
    await expect(page.locator('[aria-busy="false"]')).toBeVisible()
  }
  await expect(label).toHaveText(target)
  await expect(page.locator('[aria-busy="false"]')).toBeVisible()
  return page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)},`) })
}

test('approving and rejecting from the review list, without reloading', async ({ page, db, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const dealer = await arrange(db)
  const date = futureDate(6)
  await createDay(db, { date, locationId: dealer.location.id })
  const first = await pending(db, dealer, date, '09:00', 'AB123C', 'Anna')
  const second = await pending(db, dealer, date, '10:15', 'XX99XX', 'Bert')

  await loginAsAdmin(page)
  await expect(page.getByRole('heading', { name: 'Te controleren', level: 1 })).toBeVisible()
  await expect(page.getByTestId('te-controleren-aantal')).toHaveText('2')
  await expect(page.getByRole('heading', { name: /Gomes/ })).toBeVisible()

  await page.getByRole('button', { name: 'Kopieer kentekens' }).click()
  await expect(page.getByRole('button', { name: 'Kentekens gekopieerd' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('AB-123-C\nXX-99-XX')

  const firstCard = page.getByRole('listitem', { name: 'Boeking AB-123-C' })
  await expect(firstCard).toContainText('Anna Test')
  await firstCard.getByRole('button', { name: 'Kenteken klopt' }).click()
  await expect(page.getByText('Goedgekeurd: AB-123-C')).toBeVisible()
  await expect(firstCard).toHaveCount(0)
  await expect(page.getByTestId('te-controleren-aantal')).toHaveText('1')
  // The next booking is ready for the keyboard.
  await expect(page.getByRole('listitem', { name: 'Boeking XX-99-XX' }).getByRole('button', { name: 'Kenteken klopt' })).toBeFocused()

  await page.getByRole('listitem', { name: 'Boeking XX-99-XX' }).getByRole('button', { name: 'Afwijzen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Boeking afwijzen' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Toelichting voor de klant (optioneel)').fill('Het kenteken staat niet op de lijst van de dealer.')
  await dialog.getByRole('button', { name: 'Afwijzen en klant mailen' }).click()
  await expect(page.getByText('Afgewezen: XX-99-XX. De klant heeft een mail gekregen.')).toBeVisible()
  await expect(page.getByTestId('te-controleren-aantal')).toHaveText('0')

  const rows = await db.select().from(bookings)
  expect(rows.find((row) => row.id === first.id).status).toBe('goedgekeurd')
  expect(rows.find((row) => row.id === second.id)).toMatchObject({ status: 'afgewezen', reason: 'Het kenteken staat niet op de lijst van de dealer.' })
  const mail = (await readMails()).filter((item) => item.subject === 'Uw reservering kon niet worden bevestigd').at(-1)
  expect(mail.text).toContain('Het kenteken staat niet op de lijst van de dealer.')
  expect(mail.text).toContain('XX-99-XX')
})

test('creating availability days, one by one and several at once', async ({ page, db }) => {
  const dealer = await arrange(db)
  const date = futureDate(9)
  const bulkDates = [futureDate(12), futureDate(13)]

  await loginAsAdmin(page, '/beheer/beschikbaarheid')
  await expect(page.getByRole('heading', { name: 'Beschikbaarheid', level: 1 })).toBeVisible()
  await (await showMonthOf(page, date)).click()
  const editor = page.getByRole('form', { name: `Beschikbaarheid ${formatDateLong(date)}` })
  await editor.getByLabel('Vestiging').selectOption({ label: 'Gomes Aalsmeer' })
  await editor.getByRole('checkbox', { name: '14:30 tot 15:45' }).uncheck()
  await editor.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText(/Beschikbaarheid op .* opgeslagen/)).toBeVisible()

  const [day] = await db.select().from(availabilityDays).where(eq(availabilityDays.date, date))
  expect(day).toMatchObject({ locationId: dealer.location.id, breakEnabled: true, disabledSlots: ['14:30'], active: true })

  await page.getByRole('button', { name: 'Meerdere datums tegelijk' }).click()
  for (const item of bulkDates) await (await showMonthOf(page, item)).click()
  const bulk = page.getByRole('form', { name: 'Meerdere datums openzetten' })
  await bulk.getByLabel('Vestiging').selectOption({ label: 'Gomes Aalsmeer' })
  await bulk.getByRole('button', { name: '2 datums openzetten' }).click()
  await expect(page.getByText('2 datums opengezet.')).toBeVisible()
  const days = await db.select().from(availabilityDays)
  expect(days.map((row) => row.date).sort()).toEqual([date, ...bulkDates].sort())

  // The customer now sees the day, without the switched off slot.
  await page.goto(`/datuminplannen/${dealer.code}`)
  await selectDate(page, date)
  await expect(page.getByRole('button', { name: /tot/ })).toHaveCount(5)
  await expect(page.getByRole('button', { name: '14:30 tot 15:45' })).toHaveCount(0)
})

test('a day with bookings cannot simply disappear', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 409/)
  const dealer = await arrange(db)
  const date = futureDate(8)
  await createDay(db, { date, locationId: dealer.location.id })
  await pending(db, dealer, date, '13:15', 'AB123C', 'Anna')
  await loginAsAdmin(page, '/beheer/beschikbaarheid')
  await (await showMonthOf(page, date)).click()
  const editor = page.getByRole('form', { name: `Beschikbaarheid ${formatDateLong(date)}` })
  await expect(editor.getByText('Op deze dag staat 1 actieve boeking.', { exact: false })).toBeVisible()
  await expect(editor.getByRole('checkbox', { name: /13:15 tot 14:30/ })).toBeDisabled()
  await editor.getByRole('button', { name: 'Verwijderen' }).click()
  await page.getByRole('dialog', { name: 'Beschikbaarheid verwijderen' }).getByRole('button', { name: 'Verwijderen' }).click()
  await expect(editor.getByRole('alert')).toHaveText('Op deze dag staat nog 1 actieve boeking. Annuleer die eerst.')
  expect(await db.select().from(availabilityDays)).toHaveLength(1)
})

test('a new dealer can be added and booked through its link straight away', async ({ page, db, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await createBrand(db, 'Skoda')
  await loginAsAdmin(page, '/beheer/dealers')
  await page.getByRole('button', { name: 'Nieuwe dealer toevoegen' }).click()
  const form = page.getByRole('form', { name: 'Nieuwe dealer' })
  await form.getByLabel('Naam van de dealer').fill('Autohuis Nieuw')
  await form.getByRole('checkbox', { name: 'Skoda' }).check()
  await form.getByLabel('Vestigingnaam').fill('Autohuis Nieuw Haarlem')
  await form.getByLabel('Straat en huisnummer').fill('Spaarneweg 4')
  await form.getByLabel('Postcode').fill('2031ab')
  await form.getByLabel('Plaats').fill('Haarlem')
  await form.getByRole('button', { name: 'Dealer aanmaken' }).click()
  await expect(page.getByText('Dealer Autohuis Nieuw is aangemaakt. De klantlink werkt direct:')).toBeVisible()
  const link = await page.getByLabel('Nieuwe klantlink').inputValue()
  expect(link).toMatch(/\/datuminplannen\/[A-Za-z0-9_-]{24}$/)
  await page.getByRole('button', { name: 'Kopieer link' }).first().click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link)

  // Open a date for the new location.
  const date = futureDate(10)
  await page.goto('/beheer/beschikbaarheid')
  await (await showMonthOf(page, date)).click()
  const editor = page.getByRole('form', { name: `Beschikbaarheid ${formatDateLong(date)}` })
  await editor.getByLabel('Vestiging').selectOption({ label: 'Autohuis Nieuw Haarlem' })
  await editor.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText(/opgeslagen/)).toBeVisible()

  // Book through the new link.
  await page.goto(new URL(link).pathname)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training Elektrisch rijden voor klanten van Autohuis Nieuw')
  await selectDate(page, date)
  await page.getByRole('button', { name: '11:30 tot 12:45' }).click()
  await fillDetails(page)
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const [dealer] = await db.select().from(dealers).where(eq(dealers.name, 'Autohuis Nieuw'))
  const rows = await db.select().from(bookings).where(eq(bookings.dealerId, dealer.id))
  expect(rows).toHaveLength(1)
})

test('renewing a code makes the old link stop working', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 404/)
  const dealer = await arrange(db)
  await loginAsAdmin(page, '/beheer/dealers')
  const card = page.getByRole('region', { name: 'Dealer Gomes' })
  const oldLink = await card.getByLabel('Klantlink Gomes').inputValue()
  expect(oldLink).toContain(dealer.code)
  await card.getByRole('button', { name: 'Code vernieuwen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Code vernieuwen' })
  await expect(dialog).toContainText('De oude link werkt daarna direct niet meer.')
  await dialog.getByRole('button', { name: 'Code vernieuwen' }).click()
  await expect(page.getByText('Nieuwe link voor Gomes aangemaakt.')).toBeVisible()
  const newLink = await card.getByLabel('Klantlink Gomes').inputValue()
  expect(newLink).not.toBe(oldLink)
  await page.goto(new URL(oldLink).pathname)
  await expect(page.getByRole('heading', { name: 'Pagina niet gevonden' })).toBeVisible()
  await page.goto(new URL(newLink).pathname)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('voor klanten van Gomes')
})

test('booking details: note, cancel an approved booking, history and mail status', async ({ page, db }) => {
  const dealer = await arrange(db)
  const date = futureDate(7)
  await createDay(db, { date, locationId: dealer.location.id })
  const booking = await pending(db, dealer, date, '09:00', 'AB123C', 'Anna')

  await loginAsAdmin(page, `/beheer/boekingen/${booking.id}`)
  await expect(page.getByRole('heading', { name: 'AB-123-C', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Kenteken klopt' }).click()
  await expect(page.getByText('Boeking goedgekeurd.')).toBeVisible()
  await expect(page.getByText('Goedgekeurd', { exact: true }).first()).toBeVisible()

  await page.getByLabel(/Interne notitie/).fill('Belt vooraf.')
  await page.getByRole('button', { name: 'Notitie opslaan' }).click()
  await expect(page.getByText('Notitie opgeslagen.')).toBeVisible()

  await page.getByRole('button', { name: 'Annuleren', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Boeking annuleren' })
  await dialog.getByLabel('Toelichting voor de klant (optioneel)').fill('De trainer is verhinderd.')
  await dialog.getByRole('button', { name: 'Annuleren en klant mailen' }).click()
  await expect(page.getByText('Boeking geannuleerd.')).toBeVisible()
  // The actions panel exists twice (phone and wide screen layout); one of them is hidden.
  await expect(page.getByText('Deze boeking is afgerond. Het tijdslot is vrij.').filter({ visible: true })).toBeVisible()
  await expect(page.getByText('Kenteken goedgekeurd')).toBeVisible()
  await expect(page.getByText('Mail verzonden: Annuleringsmail')).toBeVisible()

  const [row] = await db.select().from(bookings)
  expect(row).toMatchObject({ status: 'geannuleerd', internalNote: 'Belt vooraf.', reason: 'De trainer is verhinderd.' })
  const mail = (await readMails()).filter((item) => item.subject === 'Uw afspraak is geannuleerd').at(-1)
  expect(mail.text).toContain('De trainer is verhinderd.')
})

test('filtering the booking list and opening the day plan', async ({ page, db }) => {
  const dealer = await arrange(db)
  const date = futureDate(7)
  await createDay(db, { date, locationId: dealer.location.id })
  await pending(db, dealer, date, '09:00', 'AB123C', 'Anna')
  await pending(db, dealer, date, '10:15', 'XX99XX', 'Bert')

  await loginAsAdmin(page, '/beheer/boekingen')
  await expect(page.getByRole('link', { name: /AB-123-C/ })).toBeVisible()
  await page.getByLabel('Zoeken op naam of kenteken').fill('xx-99')
  await expect(page.getByRole('link', { name: /AB-123-C/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /XX-99-XX/ })).toBeVisible()
  await page.getByRole('button', { name: 'Filters wissen' }).click()
  await expect(page.getByRole('link', { name: /AB-123-C/ })).toBeVisible()

  await page.goto(`/beheer/dagplanning/${date}`)
  await expect(page.getByRole('heading', { name: new RegExp(`Dagplanning ${formatDateLong(date)}`, 'i') })).toBeVisible()
  const rows = page.getByRole('row')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText('09:00 tot 10:15')
  await expect(rows.nth(1)).toContainText('AB-123-C')
  await expect(rows.nth(1)).toContainText('06 12345678')
})

test('cleaning up old personal data after a confirmation', async ({ page, db }) => {
  const dealer = await arrange(db)
  await pending(db, dealer, futureDate(-400), '09:00', 'AB123C', 'Oud')
  await pending(db, dealer, futureDate(-10), '10:15', 'XX99XX', 'Recent')

  await loginAsAdmin(page, '/beheer/opruimen')
  await expect(page.getByLabel('Aantal maanden na de afspraakdatum')).toHaveValue('6')
  await expect(page.getByText(/: 1 boeking met persoonsgegevens/)).toBeVisible()
  await page.getByRole('button', { name: 'Persoonsgegevens opruimen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Persoonsgegevens opruimen' })
  await expect(dialog).toContainText('Dit kan niet ongedaan worden gemaakt.')
  // Going back changes nothing.
  await dialog.getByRole('button', { name: 'Terug' }).click()
  expect((await db.select().from(bookings)).filter((row) => row.firstName === null)).toHaveLength(0)

  await page.getByRole('button', { name: 'Persoonsgegevens opruimen' }).click()
  await dialog.getByRole('button', { name: 'Definitief opruimen' }).click()
  await expect(page.getByText('1 boeking opgeruimd.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Persoonsgegevens opruimen' })).toBeDisabled()
  const rows = await db.select().from(bookings)
  expect(rows.map((row) => row.firstName).sort()).toEqual(['Recent', null])
})
