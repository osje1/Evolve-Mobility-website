import { eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin, readMails, selectDate, fillDetails } from './fixtures.js'
import { createBrand, createDealer, createDay, insertBooking } from '../helpers/fixtures.js'
import { schema } from '../../server/db/client.js'
import { formatDateLong, formatMonth } from '../../shared/time.js'
import { findSlot } from '../../shared/slots.js'

const { bookings, availabilityDays, dealers } = schema

// Every test starts logged out: the dashboard first gets a 401 and sends the user to the login page.
test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

async function arrange(db) {
  const ford = await createBrand(db, 'Ford')
  const dealer = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  return { ford, ...dealer }
}

async function pending(db, dealer, date, startTime, licensePlate, firstName) {
  const endTime = findSlot(startTime, { breakEnabled: true }).end
  return insertBooking(db, { date, startTime, endTime, locationId: dealer.location.id, dealerId: dealer.dealer.id, licensePlate, firstName, lastName: 'Test', email: 'delivered@resend.dev', mobile: '0612345678', brandId: dealer.ford.id })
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

  // The dashboard opens on Home; its Te controleren tile leads to the bookings to check.
  await loginAsAdmin(page)
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible()
  await expect(page.getByTestId('home-te-controleren')).toHaveText('2')
  await page.getByRole('link', { name: /^Te controleren/ }).click()
  await expect(page.getByRole('heading', { name: 'Te controleren', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/beheer\/te-controleren$/)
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

// Chooses where Oscar is on a day: brand from the searchable list, then dealer and location when there is a choice.
async function pickLocation(scope, { brand, dealer, city }) {
  const combo = scope.getByRole('combobox', { name: 'Merk' })
  await combo.click()
  await combo.fill(brand.slice(0, 3))
  await scope.getByRole('option', { name: brand, exact: true }).click()
  if (dealer) await scope.getByRole('radio', { name: new RegExp(`^${dealer}`) }).check()
  if (city) await scope.getByRole('radio', { name: new RegExp(`^${city}`) }).check()
}

// The Agenda panel of a date: dealers first, a dealer folds open to its locations.
async function openLocation(page, { dealer, city }) {
  const form = page.getByRole('form', { name: 'Vestiging inplannen' })
  await expect(form.getByRole('heading', { name: /Waar wilt u beschikbaarheid openzetten\?|Nog een vestiging inplannen/ })).toBeVisible()
  await form.getByRole('list', { name: 'Dealers' }).getByRole('button', { name: new RegExp(`^${dealer}`) }).click()
  if (city) await form.getByRole('radio', { name: new RegExp(`^${city}`) }).check()
  return form
}

test('opening days in the agenda: dealer and location, settings, and several at once', async ({ page, db }) => {
  const dealer = await arrange(db)
  const date = futureDate(9)
  const bulkDates = [futureDate(12), futureDate(13)]

  await loginAsAdmin(page, '/beheer/agenda')
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page')
  await (await showMonthOf(page, date)).click()
  // A dealer with one location: opening the dealer chooses it.
  const flow = await openLocation(page, { dealer: 'Gomes' })
  await expect(flow.getByRole('radio', { name: /^Aalsmeer/ })).toBeChecked()
  await flow.getByRole('button', { name: 'Openzetten zonder opdrachtnemer' }).click()
  await expect(page.getByText('Gomes, Aalsmeer opengezet.')).toBeVisible()
  const card = page.getByRole('region', { name: /^Gomes,/ })
  await card.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await card.getByRole('button', { name: 'Tijdsloten en zichtbaarheid' }).click()
  await card.getByRole('checkbox', { name: '14:30 tot 15:45' }).uncheck()
  await card.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText('Instellingen opgeslagen.')).toBeVisible()
  await expect(card.getByTestId('ingeschreven')).toHaveText('0/5 ingeschreven')
  await expect(page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)}, Gomes, Aalsmeer, 0 geboekt, 5 vrij`) })).toBeVisible()

  const [day] = await db.select().from(availabilityDays).where(eq(availabilityDays.date, date))
  expect(day).toMatchObject({ locationId: dealer.location.id, breakEnabled: true, disabledSlots: ['14:30'], active: true })

  await page.getByRole('button', { name: 'Meerdere datums tegelijk' }).click()
  for (const item of bulkDates) await (await showMonthOf(page, item)).click()
  const bulk = page.getByRole('form', { name: 'Meerdere datums openzetten' })
  await pickLocation(bulk, { brand: 'Ford' })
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

test('the brand filter shows only the dealers of that brand, also when a dealer has several brands', async ({ page, db }) => {
  const ford = await createBrand(db, 'Ford')
  const kia = await createBrand(db, 'Kia')
  await createDealer(db, { name: 'Broekhuis', brandIds: [ford.id, kia.id], city: 'Utrecht' })
  await createDealer(db, { name: 'Van Mossel', brandIds: [kia.id], city: 'Breda' })
  const date = futureDate(8)

  // The brand filter is part of opening several dates at once.
  await loginAsAdmin(page, '/beheer/agenda')
  await page.getByRole('button', { name: 'Meerdere datums tegelijk' }).click()
  await (await showMonthOf(page, date)).click()
  const editor = page.getByRole('form', { name: 'Meerdere datums openzetten' })
  await pickLocation(editor, { brand: 'Kia' })
  await expect(editor.getByRole('radio', { name: /^Broekhuis/ })).toBeVisible()
  await expect(editor.getByRole('radio', { name: /^Van Mossel/ })).toBeVisible()
  await expect(editor.getByRole('button', { name: '1 datum openzetten' })).toBeDisabled()
  await editor.getByRole('radio', { name: /^Van Mossel/ }).check()
  await expect(editor.getByRole('radio', { name: /^Breda/ })).toBeChecked()

  await pickLocation(editor, { brand: 'Ford' })
  await expect(editor.getByRole('radio', { name: /^Van Mossel/ })).toHaveCount(0)
  await expect(editor.getByRole('radio', { name: /^Broekhuis/ })).toBeChecked()
  await expect(editor.getByRole('radio', { name: /^Utrecht/ })).toBeChecked()
})

test('a day with bookings shows the appointments and can only be taken off by cancelling it', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 409/)
  const dealer = await arrange(db)
  const date = futureDate(8)
  await createDay(db, { date, locationId: dealer.location.id })
  await pending(db, dealer, date, '13:15', 'AB123C', 'Anna')
  await loginAsAdmin(page, '/beheer/agenda')
  await (await showMonthOf(page, date)).click()
  const card = page.getByRole('region', { name: /^Gomes,/ })
  await expect(card.getByTestId('ingeschreven')).toHaveText('1/6 ingeschreven')
  await expect(card.getByText('1 te controleren')).toBeVisible()
  await card.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  const slot = card.getByTestId('tijdslot').filter({ hasText: '13:15 tot 14:30' })
  await expect(slot).toContainText('Anna Test')
  await expect(slot).toContainText('AB-123-C')
  await expect(card.getByTestId('tijdslot').filter({ hasText: '09:00 tot 10:15' })).toContainText('Nog niemand ingeschreven')
  // A booked slot cannot be switched off, and the location only goes by cancelling the day (with mails).
  await card.getByRole('button', { name: 'Tijdsloten en zichtbaarheid' }).click()
  await expect(card.getByRole('checkbox', { name: /13:15 tot 14:30/ })).toBeDisabled()
  await expect(card.getByRole('button', { name: 'Dealer weghalen' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Dag bij Gomes annuleren' })).toBeVisible()
  expect(await db.select().from(availabilityDays)).toHaveLength(1)
})

test('a new dealer with brands and two locations can be booked through its link straight away', async ({ page, db, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await createBrand(db, 'Mercedes-Benz')
  await loginAsAdmin(page, '/beheer/dealers')
  await page.getByRole('button', { name: 'Nieuwe dealer toevoegen' }).click()
  const form = page.getByRole('form', { name: 'Nieuwe dealer' })
  await expect(form.getByLabel('Contactpersoon')).toHaveCount(0)
  await form.getByLabel('Naam van de dealer').fill('Autohuis Nieuw')

  // Brands: search an existing one, and add one that is not in the list yet.
  const brandsBox = form.getByRole('combobox', { name: 'Merken' })
  await brandsBox.fill('mer')
  await form.getByRole('option', { name: 'Mercedes-Benz' }).click()
  await brandsBox.fill('Tesla')
  await expect(form.getByRole('option', { name: 'Nieuw merk toevoegen: Tesla' })).toBeVisible()
  await brandsBox.press('Enter')
  await expect(form.getByRole('list', { name: 'Gekozen: merken' })).toContainText('Mercedes-Benz')
  await expect(form.getByRole('list', { name: 'Gekozen: merken' })).toContainText('Tesla')

  // Locations: street and city are filled in from postal code and house number.
  const first = form.getByRole('group', { name: 'Vestiging 1' })
  await first.getByLabel('Vestigingsnaam').fill('Autohuis Nieuw Amsterdam')
  await first.getByLabel('Postcode').fill('1071 xx')
  await first.getByLabel('Huisnummer').fill('1')
  await expect(first.getByText('Gevonden: Museumstraat 1, Amsterdam')).toBeVisible()
  await expect(first.getByLabel('Straat')).toHaveValue('Museumstraat')
  await expect(first.getByLabel('Plaats')).toHaveValue('Amsterdam')
  await form.getByRole('button', { name: '+ Nog een vestiging' }).click()
  const second = form.getByRole('group', { name: 'Vestiging 2' })
  await second.getByLabel('Vestigingsnaam').fill('Autohuis Nieuw Almere')
  await second.getByLabel('Postcode').fill('1315RA')
  await second.getByLabel('Huisnummer').fill('1')
  await expect(second.getByLabel('Plaats')).toHaveValue('Almere')
  await form.getByRole('button', { name: 'Dealer aanmaken' }).click()

  await expect(page.getByText('Dealer Autohuis Nieuw is aangemaakt. De klantlink werkt direct.')).toBeVisible()
  const link = await page.getByLabel('Klantlink Autohuis Nieuw').inputValue()
  expect(link).toMatch(/\/datuminplannen\/[A-Za-z0-9_-]{24}$/)
  await page.getByRole('button', { name: 'Kopieer link' }).first().click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link)
  const [created] = await db.select().from(dealers).where(eq(dealers.name, 'Autohuis Nieuw'))
  const createdLocations = await db.select().from(schema.locations).where(eq(schema.locations.dealerId, created.id))
  expect(createdLocations.map((location) => [location.street, location.postalCode, location.city]).sort()).toEqual([
    ['Museumstraat 1', '1071 XX', 'Amsterdam'],
    ['Stadhuisplein 1', '1315 RA', 'Almere'],
  ])

  // Open a date in the agenda: the new dealer, then Almere.
  const date = futureDate(10)
  await page.getByRole('navigation', { name: 'Beheer navigatie' }).getByRole('link', { name: 'Agenda' }).click()
  await (await showMonthOf(page, date)).click()
  const flow = await openLocation(page, { dealer: 'Autohuis Nieuw', city: 'Almere' })
  await flow.getByRole('button', { name: 'Openzetten zonder opdrachtnemer' }).click()
  await expect(page.getByText('Autohuis Nieuw, Almere opengezet.')).toBeVisible()

  // Book through the new link.
  await page.goto(new URL(link).pathname)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training Elektrisch rijden voor klanten van Autohuis Nieuw')
  await selectDate(page, date)
  await expect(page.getByText('Stadhuisplein 1')).toBeVisible()
  await page.getByRole('button', { name: '11:30 tot 12:45' }).click()
  await fillDetails(page)
  await page.getByLabel('Merk', { exact: true }).selectOption({ label: 'Tesla' })
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  const rows = await db.select().from(bookings).where(eq(bookings.dealerId, created.id))
  expect(rows).toHaveLength(1)
})

test('former pages lead to the agenda', async ({ page }) => {
  await loginAsAdmin(page, '/beheer/overzicht')
  await expect(page).toHaveURL(/\/beheer\/agenda$/)
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible()
  await page.goto('/beheer/beschikbaarheid')
  await expect(page).toHaveURL(/\/beheer\/agenda$/)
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
  // Phones show one card per appointment, wider screens (and print) a table.
  const narrow = page.viewportSize().width < 640
  const items = narrow ? page.getByRole('list', { name: 'Afspraken' }).getByRole('listitem') : page.getByRole('row')
  await expect(items).toHaveCount(narrow ? 2 : 3)
  const first = items.nth(narrow ? 0 : 1)
  await expect(first).toContainText('09:00 tot 10:15')
  await expect(first).toContainText('AB-123-C')
  await expect(first).toContainText('06 12345678')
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

test('the dashboard shows the car with fuel symbols and can look it up again', async ({ page, db }) => {
  const dealer = await arrange(db)
  const date = futureDate(7)
  await createDay(db, { date, locationId: dealer.location.id })
  const base = { date, locationId: dealer.location.id, dealerId: dealer.dealer.id, lastName: 'Test', email: 'delivered@resend.dev', mobile: '0612345678' }
  await insertBooking(db, { ...base, startTime: '09:00', endTime: '10:15', firstName: 'Els', licensePlate: 'AB123C', rdwStatus: 'gevonden', rdwBrand: 'FORD', rdwModel: 'MUSTANG MACH-E', rdwColor: 'WIT', rdwFuel: 'elektrisch' })
  await insertBooking(db, { ...base, startTime: '10:15', endTime: '11:30', firstName: 'Piet', licensePlate: 'XX99XX', rdwStatus: 'gevonden', rdwBrand: 'MITSUBISHI', rdwModel: 'MITSUBISHI OUTLANDER', rdwColor: 'GRIJS', rdwFuel: 'plugin_hybride' })
  await insertBooking(db, { ...base, startTime: '11:30', endTime: '12:45', firstName: 'Bas', licensePlate: 'GBXX12', rdwStatus: 'gevonden', rdwBrand: 'VOLKSWAGEN', rdwModel: 'GOLF', rdwColor: 'ZWART', rdwFuel: 'benzine' })
  const later = await insertBooking(db, { ...base, startTime: '13:15', endTime: '14:30', firstName: 'Kim', licensePlate: 'XX12XX', rdwStatus: 'niet_bereikbaar' })

  await loginAsAdmin(page, '/beheer/te-controleren')
  const els = page.getByRole('listitem', { name: 'Boeking AB-123-C' })
  await expect(els).toContainText('Ford Mustang Mach-E')
  await expect(els.getByRole('img', { name: 'Elektrisch' })).toBeVisible()
  const piet = page.getByRole('listitem', { name: 'Boeking XX-99-XX' })
  await expect(piet).toContainText('Mitsubishi Outlander')
  await expect(piet.getByRole('img', { name: 'Plug-in hybride' })).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Boeking GB-XX-12' }).getByRole('img', { name: 'Benzine' })).toBeVisible()
  await expect(page.getByRole('listitem', { name: 'Boeking XX-12-XX' })).toContainText('RDW niet opgehaald')

  // The agenda shows the booked slots with the cars.
  await page.getByRole('navigation', { name: 'Beheer navigatie' }).getByRole('link', { name: 'Agenda' }).click()
  await (await showMonthOf(page, date)).click()
  const card = page.getByRole('region', { name: /^Gomes,/ })
  await card.getByRole('button', { name: /Tijdsloten uitklappen/ }).click()
  await expect(card.getByTestId('tijdslot').filter({ hasText: '09:00 tot 10:15' })).toContainText('Ford Mustang Mach-E')
  await expect(card.getByTestId('tijdslot').filter({ hasText: '10:15 tot 11:30' }).getByRole('img', { name: 'Plug-in hybride' })).toBeVisible()

  // Look up again from the detail page (the test API answers with fixed RDW data).
  await page.goto(`/beheer/boekingen/${later.id}`)
  await expect(page.getByText('RDW niet opgehaald')).toBeVisible()
  await page.getByRole('button', { name: 'Opnieuw ophalen bij RDW' }).click()
  await expect(page.getByText('Gegevens opgehaald bij de RDW.')).toBeVisible()
  await expect(page.getByText('Mercedes-Benz EQA 250')).toBeVisible()
  await expect(page.getByText('(Elektrisch, grijs)')).toBeVisible()
})
