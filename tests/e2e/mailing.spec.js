// Mailing in the dashboard, end to end through the real screens and the test API (file transport,
// fake RDW, test database). The send logic itself is covered in detail by the API tests.
import { eq } from 'drizzle-orm'
import { test, expect, fillDetails, futureDate, latestMail, loginAsAdmin, readMails, selectDate } from './fixtures.js'
import { createBrand, createDay, createDealer, createMailingCustomer, makeMailingTemplatesSendable } from '../helpers/fixtures.js'
import { schema } from '../../server/db/client.js'

const { mailingCustomers } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 40[19]/))

// The six Mailing tabs (Overzicht, Klanten, Versturen, Verzonden, Templates, Instellingen).
function tab(page, name) {
  return page.getByRole('navigation', { name: 'Mailing onderdelen' }).getByRole('link', { name, exact: true })
}

// The counts per status are on Overzicht; afterwards back to Klanten.
async function expectCount(page, status, value) {
  await tab(page, 'Overzicht').click()
  await expect(page.getByTestId(`aantal-${status}`)).toHaveText(value)
  await tab(page, 'Klanten').click()
}

async function arrange(db) {
  const cupra = await createBrand(db, 'Cupra')
  const volkswagen = await createBrand(db, 'Volkswagen')
  const dealer = await createDealer(db, { name: 'Van Mossel', brandIds: [cupra.id], city: 'Utrecht' })
  return { cupra, volkswagen, ...dealer }
}

test('adding a customer: RDW summary, status Nieuw, duplicate plate refused', async ({ page, db }) => {
  await arrange(db)
  await loginAsAdmin(page, '/beheer/mailing')
  await expect(page.getByRole('heading', { level: 1, name: 'Mailing' })).toBeVisible()
  // Mailing opens on Overzicht; the customers are under Klanten.
  await expect(tab(page, 'Overzicht')).toHaveAttribute('aria-current', 'page')
  await tab(page, 'Klanten').click()

  await page.getByRole('button', { name: 'Klant toevoegen' }).click()
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Klant opslaan' }) })
  // One dealer with one brand: both are filled in already.
  await expect(form.getByLabel('Dealer')).toHaveValue(/\d+/)
  // The plate comes first: a complete plate is looked up while typing and fills in the model.
  await form.getByLabel('Kenteken').fill('cu123p')
  await expect(form.getByText('Cupra Born, elektrisch, tenaamgesteld op 12 november 2026')).toBeVisible()
  await expect(form.getByLabel('Model')).toHaveValue('Born')
  await form.getByLabel('Voornaam').fill('Anna')
  await form.getByLabel('Achternaam').fill('Jansen')
  await form.getByLabel('E-mailadres').fill('Anna.Jansen@Voorbeeld.nl ')
  await form.getByRole('button', { name: 'Klant opslaan' }).click()
  await expect(page.getByText('Klant toegevoegd.')).toBeVisible()

  const item = page.getByRole('listitem').filter({ hasText: 'Anna Jansen' })
  await expect(item).toContainText('CU-123-P')
  await expect(item).toContainText('anna.jansen@voorbeeld.nl')
  await expect(item).toContainText('Nieuw')
  await expectCount(page, 'nieuw', '1')

  // The same plate at the same dealer is refused.
  await page.getByRole('button', { name: 'Klant toevoegen' }).click()
  await form.getByLabel('E-mailadres').fill('iemand@voorbeeld.nl')
  await form.getByLabel('Kenteken').fill('CU-123-P')
  await form.getByRole('button', { name: 'Klant opslaan' }).click()
  await expect(form.getByRole('alert')).toContainText('Kenteken CU-123-P staat al in de lijst van deze dealer.')
  expect(await db.select().from(mailingCustomers)).toHaveLength(1)

  // Detail page with the timeline.
  await page.getByRole('button', { name: 'Annuleren' }).click()
  await item.getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'Anna Jansen' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tijdlijn' })).toBeVisible()
  await page.getByRole('button', { name: 'Stop uitnodigingen' }).click()
  await expect(page.getByText('Uitnodigingen gestopt. Deze klant krijgt geen uitnodiging of herinnering meer.')).toBeVisible()
  await expect(page.getByText('Handmatig gestopt door u').first()).toBeVisible()
  await page.getByRole('button', { name: 'Hervat uitnodigingen' }).click()
  const resume = page.getByRole('dialog', { name: 'Uitnodigingen hervatten' })
  await expect(resume.getByTestId('hervat-aantal')).toHaveText('1')
  await expect(resume.getByTestId('hervat-waarschuwing')).toHaveCount(0)
  await resume.getByRole('button', { name: 'Hervat 1 klant' }).click()
  await expect(page.getByText('Uitnodigingen hervat voor 1 klant.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop uitnodigingen' })).toBeVisible()
})

test('importing a list pasted from Excel: preview with errors and duplicates, names editable, nothing sent', async ({ page, db }) => {
  const { cupra, volkswagen, dealer } = await arrange(db)
  await loginAsAdmin(page, '/beheer/mailing/klanten')

  await page.getByRole('button', { name: 'Importeren' }).click()
  await page.getByLabel('Naam van de lijst').fill('December')
  await page.getByLabel('Lijst plakken').fill(
    [
      'Naam\tE-mailadres\tKenteken',
      'JANSEN, Piet\tpiet@voorbeeld.nl\tCU-456-P',
      'Kees\tkees@voorbeeld\tAB-123-C',
      'Marie van Dam\tmarie@voorbeeld.nl\tcu456p',
      'K. de Boer\tdeboer@voorbeeld.nl\tVW789E',
    ].join('\n'),
  )
  await page.getByRole('button', { name: 'Controleren' }).click()

  await expect(page.getByRole('heading', { name: 'Controleer de import' })).toBeVisible()
  await expect(page.getByText(/4 regels: 2 worden toegevoegd, 1 met een fout, 1 dubbel, 0 afgemeld/)).toBeVisible()
  await expect(page.getByText('RDW: 2 van 2 opgehaald.')).toBeVisible()

  const piet = page.getByRole('listitem', { name: 'Regel 2' })
  await expect(piet.getByLabel('Voornaam')).toHaveValue('Piet')
  await expect(piet.getByLabel('Achternaam')).toHaveValue('Jansen')
  await expect(piet).toContainText('Cupra Born, elektrisch, tenaamgesteld op 18 november 2026')
  await expect(page.getByRole('listitem', { name: 'Regel 3' })).toContainText('Geen geldig e-mailadres.')
  await expect(page.getByRole('listitem', { name: 'Regel 4' })).toContainText('Kenteken staat ook op regel 2.')

  // Initials only: the greeting falls back to "klant" unless a first name is filled in.
  const boer = page.getByRole('listitem', { name: 'Regel 5' })
  await expect(boer).toContainText('Geen voornaam')
  await expect(boer.getByLabel('Achternaam')).toHaveValue('K. de Boer')
  await boer.getByLabel('Voornaam').fill('Karel')
  await expect(boer.getByLabel('Achternaam')).toHaveValue('de Boer')
  // RDW says Volkswagen, the import brand is Cupra: Oscar chooses.
  await expect(boer).toContainText('Volkswagen ID.3, elektrisch')
  await boer.getByRole('checkbox').check()

  await page.getByRole('button', { name: 'Importeer 2 klanten' }).click()
  await expect(page.getByText('2 klanten geïmporteerd. Er is nog niets verstuurd.')).toBeVisible()

  const rows = await db.select().from(mailingCustomers).where(eq(mailingCustomers.dealerId, dealer.id))
  expect(rows.map((row) => [row.firstName, row.lastName, row.licensePlate, row.brandId, row.list, row.lastStep, row.nextStep]).sort()).toEqual(
    [
      ['Karel', 'de Boer', 'VW789E', volkswagen.id, 'December', null, null],
      ['Piet', 'Jansen', 'CU456P', cupra.id, 'December', null, null],
    ].sort(),
  )
  await expectCount(page, 'nieuw', '2')
})

test('templates: own text per brand with fallback to Standaard, live preview, test mail and reset', async ({ page, db }) => {
  const { cupra, volkswagen } = await arrange(db)
  await loginAsAdmin(page, '/beheer/mailing/templates')
  await expect(page.getByTestId(`template-${cupra.id}-uitnodiging`)).toContainText('Standaard')
  await expect(page.getByTestId('template-standaard-uitnodiging')).not.toContainText('Nog niet compleet')

  await page.getByTestId(`template-${cupra.id}-uitnodiging`).click()
  await expect(page.getByRole('heading', { name: 'Cupra: Uitnodiging' })).toBeVisible()
  await expect(page.getByText('Cupra heeft nog geen eigen tekst')).toBeVisible()
  const preview = page.getByRole('figure', { name: 'Voorbeeld van de mail' })
  await expect(preview).toContainText('Uw gratis training Elektrisch Rijden voor uw Cupra')
  await expect(preview).toContainText('Beste Jan,')
  await expect(preview).toContainText('U ontvangt deze e-mail in opdracht van uw dealer Voorbeelddealer')
  await expect(page.getByTestId('template-blokkade')).toHaveCount(0)
  // Text between square brackets marks a placeholder and blocks sending.
  await page.getByLabel('Tekst', { exact: true }).fill('Beste {{aanhef}},\n\n[nog invullen]')
  await expect(page.getByTestId('template-blokkade')).toContainText('[nog invullen]')

  // Unknown variable: an error and no saving.
  await page.getByLabel('Onderwerp', { exact: true }).fill('Training voor {{klantnaam}}')
  await expect(page.getByText('Onbekende variabele {{klantnaam}}')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Opslaan' })).toBeDisabled()

  await page.getByLabel('Onderwerp', { exact: true }).fill('Uw Cupra training, {{voornaam}}')
  await page.getByLabel('Tekst', { exact: true }).fill('Beste {{aanhef}},\n\n## Wat u leert\n• Laden\n• Rijhulp\n\nTot snel bij {{dealer}}.')
  await expect(preview).toContainText('Uw Cupra training, Jan')
  await expect(preview.getByRole('heading', { name: 'Wat u leert' })).toBeVisible()
  await expect(preview.getByRole('listitem')).toHaveText(['Laden', 'Rijhulp'])
  await expect(page.getByTestId('template-blokkade')).toHaveCount(0)
  await page.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText('Opgeslagen.')).toBeVisible()

  await page.getByRole('button', { name: 'Testmail naar mezelf' }).click()
  await expect(page.getByText('Testmail verstuurd naar info@evolvemobility.nl.')).toBeVisible()
  const mail = await latestMail((item) => item.subject === '[TEST] Uw Cupra training, Jan')
  expect(mail.to).toBe('info@evolvemobility.nl')
  expect(mail.text).toContain('Plan uw training in')

  await page.getByRole('link', { name: 'Terug naar templates' }).click()
  // Searching a brand brings it to the top; no match says so.
  const brandRows = page.getByRole('listitem').filter({ has: page.getByTestId(/^template-\d+-uitnodiging$/) })
  await expect(brandRows).toHaveCount(2)
  await page.getByLabel('Zoek een merk').fill('volks')
  await expect(brandRows).toHaveCount(1)
  await expect(brandRows.first()).toContainText('Volkswagen')
  await expect(page.getByTestId('template-standaard-uitnodiging')).toBeVisible()
  await page.getByLabel('Zoek een merk').fill('xyz')
  await expect(page.getByText('Geen merk gevonden met "xyz".')).toBeVisible()
  await page.getByLabel('Zoek een merk').fill('')
  await expect(page.getByTestId(`template-${cupra.id}-uitnodiging`)).toContainText('Eigen tekst')
  await expect(page.getByTestId(`template-${cupra.id}-herinnering_1`)).toContainText('Standaard')
  await expect(page.getByTestId(`template-${volkswagen.id}-uitnodiging`)).toContainText('Standaard')

  // Volkswagen still uses the Standaard text; "Kopieer van" takes over the Cupra text without saving.
  await page.getByTestId(`template-${volkswagen.id}-uitnodiging`).click()
  await expect(preview).toContainText('Uw gratis training Elektrisch Rijden voor uw Volkswagen')
  await page.getByLabel('Kopieer van').selectOption({ label: 'Cupra, Uitnodiging' })
  await page.getByRole('button', { name: 'Overnemen' }).click()
  await expect(page.getByLabel('Onderwerp', { exact: true })).toHaveValue('Uw Cupra training, {{voornaam}}')

  // Back to Cupra and reset to Standaard.
  await page.goto(`/beheer/mailing/templates/${cupra.id}/uitnodiging`)
  await page.getByRole('button', { name: 'Terugzetten naar Standaard' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terugzetten' }).click()
  await expect(page.getByText('Cupra gebruikt weer de Standaard tekst.')).toBeVisible()
  await expect(page.getByLabel('Onderwerp', { exact: true })).toHaveValue('Uw gratis training Elektrisch Rijden voor uw {{merk}}')
})

// The test API server has a movable clock (only in test mode). Always set back afterwards.
async function setClock(page, now) {
  const response = await page.request.post('/api/test/klok', { data: { now } })
  expect(response.ok()).toBe(true)
}

test('select and send: confirmation with count, skipped, template and example; double click sends once; log and statuses', async ({ page, db }) => {
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Bert', email: 'bert@voorbeeld.nl', licensePlate: 'CU456P' })
  await createMailingCustomer(db, {
    dealerId: dealer.id,
    brandId: cupra.id,
    firstName: 'Cees',
    email: 'cees@voorbeeld.nl',
    licensePlate: 'VW789E',
    lastStep: 'uitnodiging',
    lastSentAt: new Date(Date.now() - 86400000),
    nextStep: 'herinnering_1',
    nextSendAt: new Date(Date.now() + 6 * 86400000),
  })
  await loginAsAdmin(page, '/beheer/mailing')
  await expect(page.getByTestId('aantal-nieuw')).toHaveText('2')
  await expect(page.getByTestId('aantal-uitnodiging')).toHaveText('1')
  await tab(page, 'Klanten').click()

  const known = new Set((await readMails()).map((mail) => mail.id))
  await page.getByLabel(/Alles in deze filter selecteren/).check()
  await expect(page.getByText('3 klanten geselecteerd')).toBeVisible()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Uitnodiging versturen' })
  await expect(dialog.getByTestId('verzend-aantal')).toHaveText('2')
  await expect(dialog).toContainText('1 heeft de uitnodiging al gekregen')
  await expect(dialog).toContainText('Cupra (2): Standaard')
  await expect(dialog).toContainText('Maximaal 80 mailingmails per dag, vandaag al 0 verstuurd. Alles kan vandaag uit.')
  await expect(dialog.getByRole('figure', { name: 'Voorbeeld van de mail' })).toContainText('Beste Anna,')

  // Change the text right before sending: saved as Cupra's own text, the Standaard text stays the same.
  await dialog.getByRole('button', { name: 'Tekst voor Cupra wijzigen' }).click()
  await expect(dialog.getByText('Cupra gebruikt nu de Standaard tekst.')).toBeVisible()
  await dialog.getByLabel('Onderwerp', { exact: true }).fill('Uw training voor uw {{merk}}, {{voornaam}}')
  await expect(dialog.getByRole('figure', { name: 'Voorbeeld van de mail' })).toContainText(/Uw training voor uw Cupra, \w+/)
  await dialog.getByRole('button', { name: 'Opslaan en terug' }).click()
  await expect(dialog.getByText('De uitnodiging voor Cupra is opgeslagen.')).toBeVisible()
  await expect(dialog).toContainText('Cupra (2): eigen template Cupra')
  await expect(dialog.getByTestId('verzend-aantal')).toHaveText('2')

  await dialog.getByRole('button', { name: 'Testmail naar mezelf' }).click()
  await expect(dialog.getByText('Testmail voor Anna Test verstuurd naar info@evolvemobility.nl.')).toBeVisible()

  await dialog.getByRole('button', { name: 'Verstuur 2 uitnodigingen' }).dblclick()
  await expect(page.getByText('2 uitnodigingen in de wachtrij gezet. 2 mails verstuurd (naar het beheeradres, testomgeving).')).toBeVisible()
  await expectCount(page, 'uitnodiging', '3')
  await expectCount(page, 'nieuw', '0')
  // Real sends carry an idempotency key; the test mail to self does not. Exactly one per customer.
  const realSends = async () => (await readMails()).filter((mail) => !known.has(mail.id) && mail.idempotencyKey && /Beste (Anna|Bert),/.test(mail.text))
  await expect.poll(async () => (await realSends()).length).toBe(2)
  const sent = await realSends()
  expect(sent.map((mail) => /Beste (\w+),/.exec(mail.text)[1]).sort()).toEqual(['Anna', 'Bert'])
  expect(sent.map((mail) => mail.subject).sort()).toEqual(['[TEST] Uw training voor uw Cupra, Anna', '[TEST] Uw training voor uw Cupra, Bert'])
  expect(sent.every((mail) => mail.to === 'info@evolvemobility.nl' && mail.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click')).toBe(true)

  // Sending the same selection again: nobody is invited twice.
  await page.getByLabel(/Alles in deze filter selecteren/).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await expect(dialog.getByTestId('verzend-aantal')).toHaveText('0')
  await expect(dialog).toContainText('3 heeft de uitnodiging al gekregen')
  await expect(dialog.getByRole('button', { name: 'Versturen' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Terug' }).click()

  // Status filter and the log.
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption({ label: 'Uitnodiging verstuurd' })
  await expect(page.getByText('3 klanten', { exact: true })).toBeVisible()
  // The send log is part of Versturen; the old address still leads there.
  await tab(page, 'Versturen').click()
  const log = page.getByRole('list', { name: 'Verzendlog' })
  await expect(log.getByRole('listitem')).toHaveCount(2)
  await expect(log).toContainText('Uitnodiging: Uw training voor uw Cupra')
  await expect(log.getByText('Test', { exact: true })).toHaveCount(2)
  await page.goto('/beheer/mailing/log')
  await expect(page).toHaveURL(/\/beheer\/mailing\/versturen#verzendlog$/)
  await expect(page.getByRole('list', { name: 'Verzendlog' }).getByRole('listitem')).toHaveCount(2)
})

test('reminders with the test clock, settings and the emergency stop', async ({ page, db }) => {
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  const customer = await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P' })
  await loginAsAdmin(page, '/beheer/mailing/klanten')
  try {
    await page.getByRole('checkbox', { name: 'Selecteer Anna Test' }).check()
    await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
    await expect(page.getByText('1 uitnodiging in de wachtrij gezet. 1 mail verstuurd')).toBeVisible()

    // Settings: the explanation, and a shorter interval for reminder 1.
    await tab(page, 'Instellingen').click()
    await expect(page.getByTestId('interval-uitleg')).toHaveText(
      'Een gewijzigd aantal dagen geldt voor elke herinnering die nog niet is verstuurd, gerekend vanaf de laatst verstuurde mail.',
    )
    await page.getByLabel('Dagen na de uitnodiging').fill('3')
    await page.getByRole('button', { name: 'Opslaan' }).click()
    await expect(page.getByText('Opgeslagen. De volgende herinnering van 1 klant is opnieuw gepland.')).toBeVisible()

    // Emergency stop.
    await page.getByRole('button', { name: 'Mailing pauzeren' }).click()
    await expect(page.getByText('Mailing is gepauzeerd. Er gaan geen mails uit')).toBeVisible()
    await setClock(page, new Date(Date.now() + 8 * 86400000).toISOString())
    await tab(page, 'Klanten').click()
    await page.getByRole('button', { name: 'Nu verwerken' }).click()
    await expect(page.getByText('Mailing is gepauzeerd, er is niets verstuurd.')).toBeVisible()

    await page.getByRole('button', { name: 'Mailing hervatten' }).click()
    await expect(page.getByText('Mailing is hervat.')).toBeVisible()
    await page.getByRole('button', { name: 'Nu verwerken' }).click()
    await expect(page.getByText('1 mail verstuurd (naar het beheeradres, testomgeving).')).toBeVisible()
    await expectCount(page, 'herinnering_1', '1')

    await page.goto(`/beheer/mailing/klanten/${customer.id}`)
    await expect(page.getByText('Herinnering 1: Verstuurd (testomgeving, naar het beheeradres)')).toBeVisible()
    await expect(page.getByText(/^Gepland: Herinnering 2$/)).toBeVisible()
  } finally {
    await setClock(page, null)
  }
})

test('unsubscribing through the link in a sent mail: opening changes nothing, the button does', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 404/)
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  const customer = await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P' })
  await loginAsAdmin(page, '/beheer/mailing/klanten')
  const known = new Set((await readMails()).map((mail) => mail.id))
  await page.getByRole('checkbox', { name: 'Selecteer Anna Test' }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
  await expect(page.getByText('1 uitnodiging in de wachtrij gezet.')).toBeVisible()
  const mail = await latestMail((item) => !known.has(item.id) && item.idempotencyKey && item.text.includes('Beste Anna,'))
  const link = /deze link: (http:\/\/localhost:\d+\/afmelden\/[A-Za-z0-9_.-]+)/.exec(mail.text)[1]
  expect(mail.html).toContain(link)
  expect(mail.headers['List-Unsubscribe']).toBe(`<${link.replace('/afmelden/', '/api/mailing/afmelden/')}>`)

  await page.goto(link)
  await expect(page.getByRole('heading', { level: 1, name: 'Afmelden' })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  expect(await db.select().from(schema.mailingUnsubscribes)).toHaveLength(0)
  await page.getByRole('button', { name: 'Afmelden' }).click()
  await expect(page.getByText('U bent afgemeld.')).toBeVisible()
  await expect(page.getByText('geen uitnodigingen of herinneringen meer')).toBeVisible()
  expect(await db.select().from(schema.mailingUnsubscribes)).toHaveLength(1)
  // Opening the link again shows that it is done.
  await page.reload()
  await expect(page.getByText('U bent afgemeld.')).toBeVisible()
  await page.goto('/afmelden/ongeldig.token')
  await expect(page.getByText('Deze afmeldlink is niet geldig.')).toBeVisible()

  await page.goto(`/beheer/mailing/klanten/${customer.id}`)
  await expect(page.getByText('Afgemeld via de link in de mail, door de klant zelf').first()).toBeVisible()
  // Resuming is only possible after the warning and the mandatory tick.
  await page.getByRole('button', { name: 'Hervat uitnodigingen' }).click()
  const resume = page.getByRole('dialog', { name: 'Uitnodigingen hervatten' })
  await expect(resume.getByTestId('hervat-waarschuwing')).toContainText('zich zelf afgemeld')
  await expect(resume.getByRole('button', { name: 'Hervatten' })).toBeDisabled()
  await resume.getByLabel('De klant heeft zelf gevraagd weer uitnodigingen te ontvangen').check()
  await resume.getByRole('button', { name: 'Hervat 1 klant' }).click()
  await expect(page.getByText('Uitnodigingen hervat voor 1 klant.')).toBeVisible()
  expect(await db.select().from(schema.mailingUnsubscribes)).toHaveLength(0)
})

test('removing a list on the Opruimen page, after confirmation', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 404/)
  const { cupra, dealer } = await arrange(db)
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, email: 'a@voorbeeld.nl', licensePlate: 'CU111P', list: 'December' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, email: 'b@voorbeeld.nl', licensePlate: 'CU222P', list: 'December' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, email: 'c@voorbeeld.nl', licensePlate: 'CU333P', list: 'Januari' })
  await loginAsAdmin(page, '/beheer/opruimen')
  const panel = page.getByRole('main')
  await expect(panel.getByText(/: 0 klanten, 0 logregels\./)).toBeVisible()
  await panel.getByRole('combobox', { name: 'Lijst', exact: true }).selectOption('December')
  await panel.getByRole('button', { name: 'Lijst verwijderen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Definitief verwijderen' }).click()
  await expect(panel.getByText('Lijst December verwijderd: 2 klanten.')).toBeVisible()
  expect((await db.select().from(mailingCustomers)).map((row) => row.list)).toEqual(['Januari'])
})

test('a booking through the real customer page: a plate from the list is approved at once and stops the series, another plate waits in Te controleren', async ({ page, db, browser }) => {
  const { cupra, dealer, code, location } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  const date = futureDate(6)
  await createDay(db, { date, locationId: location.id })
  const customer = await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Jan', lastName: 'de Vries', email: 'jan@voorbeeld.nl', licensePlate: 'AB123C', list: 'December' })
  await loginAsAdmin(page, '/beheer/mailing/klanten')
  await page.getByRole('checkbox', { name: 'Selecteer Jan de Vries' }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
  await expectCount(page, 'uitnodiging', '1')

  // The customer books through the link, in a separate browser context.
  const customerContext = await browser.newContext()
  const customerPage = await customerContext.newPage()
  await customerPage.goto(`/datuminplannen/${code}`)
  await selectDate(customerPage, date)
  await customerPage.getByRole('button', { name: '09:00 tot 10:15' }).click()
  await fillDetails(customerPage, { 'E-mailadres': 'ander@voorbeeld.nl', 'Kenteken van uw nieuwe auto': 'ab123c' })
  await customerPage.getByLabel(/Ik ga akkoord met de/).check()
  await customerPage.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(customerPage.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  // The plate is on the dealer's list: no check, so no check sentence.
  await expect(customerPage.getByText('Wij controleren uw kenteken')).toHaveCount(0)

  // A second booking with a plate that is not on the list.
  await customerPage.goto(`/datuminplannen/${code}`)
  await selectDate(customerPage, date)
  await customerPage.getByRole('button', { name: '10:15 tot 11:30' }).click()
  await fillDetails(customerPage, { 'E-mailadres': 'derde@voorbeeld.nl', 'Kenteken van uw nieuwe auto': 'zz111z' })
  await customerPage.getByLabel(/Ik ga akkoord met de/).check()
  await customerPage.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(customerPage.getByText('Wij controleren uw kenteken nog bij de dealer.')).toBeVisible()
  await customerContext.close()

  await expect.poll(async () => (await db.select().from(schema.bookings)).map((row) => row.status).sort()).toEqual(['goedgekeurd', 'te_controleren'])
  await page.goto(`/beheer/mailing/klanten/${customer.id}`)
  // The status badge of the customer.
  await expect(page.locator('span.rounded-full', { hasText: /^Ingepland$/ })).toBeVisible()
  await expect(page.getByText('Geen, de klant heeft een afspraak ingepland.')).toBeVisible()
  await page.goto('/beheer/te-controleren')
  await expect(page.getByTestId('mailinglijst')).toHaveCount(1)
  await expect(page.getByTestId('mailinglijst')).toHaveText(`Kenteken staat niet in de mailinglijst van ${dealer.name}. Controleer deze boeking.`)
  await expect(page.getByText('ZZ-111-Z')).toBeVisible()
  await expect(page.getByText('AB-123-C')).toHaveCount(0)
})

test('removing customers to Recent verwijderd and putting them back; the invitation congratulates on the car', async ({ page, db }) => {
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Anna', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P', rdwStatus: 'gevonden', rdwBrand: 'CUPRA', rdwModel: 'BORN' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Bert', email: 'bert@voorbeeld.nl', licensePlate: 'CU456P' })
  await loginAsAdmin(page, '/beheer/mailing/klanten')

  // The invitation opens with the brand and model of the customer.
  await page.getByRole('checkbox', { name: 'Selecteer Anna Test' }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Uitnodiging versturen' })
  await expect(dialog.getByRole('figure', { name: 'Voorbeeld van de mail' })).toContainText('Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe Cupra Born.')
  await dialog.getByRole('button', { name: 'Terug' }).click()

  // Remove Anna after confirming.
  await page.getByRole('button', { name: 'Verwijderen' }).click()
  const confirm = page.getByRole('dialog', { name: '1 klant verwijderen?' })
  await expect(confirm).toContainText('30 dagen onder Recent verwijderd')
  await confirm.getByRole('button', { name: 'Verwijderen' }).click()
  await expect(page.getByText('1 klant verwijderd. Terugzetten kan 30 dagen onder Recent verwijderd.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Selecteer Anna Test' })).toHaveCount(0)
  await expectCount(page, 'nieuw', '1')

  // Recent verwijderd: shows when she goes for good, and puts her back.
  await page.getByRole('link', { name: 'Recent verwijderd (1)' }).click()
  const deleted = page.getByRole('list', { name: 'Recent verwijderde klanten' })
  await expect(deleted).toContainText('Anna Test')
  await expect(deleted).toContainText('Definitief weg op')
  await page.getByRole('checkbox', { name: 'Selecteer Anna Test' }).check()
  await page.getByRole('button', { name: 'Terugzetten' }).click()
  await expect(page.getByText('1 klant teruggezet in de lijst.')).toBeVisible()
  await expect(page.getByText('Er staan geen verwijderde klanten klaar.')).toBeVisible()
  await page.getByRole('link', { name: 'Terug naar klanten' }).click()
  await expect(page.getByRole('checkbox', { name: 'Selecteer Anna Test' })).toBeVisible()
  await expectCount(page, 'nieuw', '2')

  // Remove Bert and then delete him for good by hand, after a confirmation.
  await page.getByRole('checkbox', { name: 'Selecteer Bert Test' }).check()
  await page.getByRole('button', { name: 'Verwijderen' }).click()
  await page.getByRole('dialog', { name: '1 klant verwijderen?' }).getByRole('button', { name: 'Verwijderen' }).click()
  await page.getByRole('link', { name: 'Recent verwijderd (1)' }).click()
  await page.getByRole('checkbox', { name: 'Selecteer Bert Test' }).check()
  await page.getByRole('button', { name: 'Definitief verwijderen' }).click()
  const purge = page.getByRole('dialog', { name: 'Definitief verwijderen' })
  await expect(purge).toContainText('kan niet ongedaan worden gemaakt')
  await purge.getByRole('button', { name: 'Definitief verwijderen' }).click()
  await expect(page.getByText('1 klant definitief verwijderd.')).toBeVisible()
  await expect(page.getByText('Er staan geen verwijderde klanten klaar.')).toBeVisible()
  expect(await db.select().from(schema.mailingCustomers).where(eq(schema.mailingCustomers.email, 'bert@voorbeeld.nl'))).toHaveLength(0)
})

test('Verzonden: the mail exactly as sent, search and filter, to the customer and stopping from there', async ({ page, db, consoleGuard }) => {
  // The trace recorder of Playwright tries to run a script in the closed mail frame, which the frame blocks.
  // Without the recorder (a real browser) opening the mail gives no message at all.
  consoleGuard.allow(/Blocked script execution in .*\/api\/beheer\/mailing\/verzonden\/\d+\/html/)
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Anna', lastName: 'Jansen', email: 'anna@voorbeeld.nl', licensePlate: 'CU123P' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Bert', lastName: 'Bakker', email: 'bert@voorbeeld.nl', licensePlate: 'CU456P' })
  await loginAsAdmin(page, '/beheer/mailing/verzonden')
  await expect(page.getByText('Er zijn de afgelopen maand geen mails naar klanten verstuurd.')).toBeVisible()

  const known = new Set((await readMails()).map((mail) => mail.id))
  await tab(page, 'Klanten').click()
  await page.getByRole('checkbox', { name: 'Selecteer Anna Jansen' }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
  await expect(page.getByText('1 uitnodiging in de wachtrij gezet.')).toBeVisible()
  const sent = await latestMail((item) => !known.has(item.id) && item.idempotencyKey && item.text.includes('Beste Anna,'))

  // At once in Verzonden, newest first, with name, address, subject, kind and status.
  await tab(page, 'Verzonden').click()
  const list = page.getByRole('list', { name: 'Verzonden mails' })
  await expect(list.getByRole('listitem')).toHaveCount(1)
  const row = list.getByRole('listitem').first()
  await expect(row).toContainText('Anna Jansen')
  await expect(row).toContainText('anna@voorbeeld.nl')
  await expect(row).toContainText(sent.subject)
  await expect(row).toContainText('Uitnodiging')
  await expect(row).toContainText('Verzonden')
  await expect(page.getByText(/Mails worden een maand\s+bewaard\./)).toBeVisible()

  // Search and filters.
  await page.getByLabel('Zoeken op naam, e-mail of onderwerp').fill('bert')
  await expect(page.getByText('Geen mails gevonden.')).toBeVisible()
  await page.getByLabel('Zoeken op naam, e-mail of onderwerp').fill('anna@')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Zoeken op naam, e-mail of onderwerp').fill('')
  await page.getByRole('combobox', { name: 'Status' }).selectOption({ label: 'Mislukt' })
  await expect(page.getByText('Geen mails gevonden.')).toBeVisible()
  await page.getByRole('combobox', { name: 'Status' }).selectOption({ label: 'Alle' })

  // The mail itself, exactly as it was sent.
  await row.getByRole('link').click()
  await expect(page.getByRole('heading', { name: sent.subject })).toBeVisible()
  const content = page.frameLocator('iframe[title="Inhoud van de mail"]')
  await expect(content.getByText('Beste Anna,')).toBeVisible()
  await page.getByText('Tekstversie').click()
  await expect(page.locator('pre')).toContainText('Beste Anna,')
  // Long links in the text version do not make the page wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  // Stop the invitations from here, then to the customer.
  await page.getByRole('button', { name: 'Stop uitnodigingen' }).click()
  await expect(page.getByText('Uitnodigingen gestopt. Deze klant krijgt geen uitnodiging of herinnering meer.')).toBeVisible()
  await expect(page.getByTestId('gestopt-label')).toContainText('Uitnodigingen gestopt op')
  await page.getByRole('link', { name: 'Naar klant' }).click()
  await expect(page.getByRole('heading', { name: 'Anna Jansen' })).toBeVisible()
  await expect(page.getByText('Handmatig gestopt door u').first()).toBeVisible()
})

test('stop and resume invitations in bulk: label with date, filters, send window counts the stopped, fresh counts', async ({ page, db }) => {
  const { cupra, dealer } = await arrange(db)
  await makeMailingTemplatesSendable(db)
  for (const [firstName, plate] of [['Anna', 'CU111P'], ['Bert', 'CU222P'], ['Cees', 'CU333P']]) {
    await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName, email: `${firstName.toLowerCase()}@voorbeeld.nl`, licensePlate: plate })
  }
  await loginAsAdmin(page, '/beheer/mailing/klanten')

  await page.getByRole('checkbox', { name: 'Selecteer Anna Test' }).check()
  await page.getByRole('checkbox', { name: 'Selecteer Bert Test' }).check()
  await page.getByRole('button', { name: 'Stop uitnodigingen' }).click()
  const confirm = page.getByRole('dialog', { name: 'Uitnodigingen stoppen voor 2 klanten?' })
  await expect(confirm).toContainText('de bevestiging van de afspraak gewoon uit')
  await confirm.getByRole('button', { name: 'Stop uitnodigingen' }).click()
  await expect(page.getByText('Uitnodigingen gestopt voor 2 klanten.')).toBeVisible()
  const anna = page.getByRole('listitem').filter({ hasText: 'Anna Test' })
  await expect(anna.getByTestId('gestopt-label')).toHaveText(/^Uitnodigingen gestopt op .*\d{4}, door u$/)

  // Filters.
  const invitations = page.getByRole('combobox', { name: 'Uitnodigingen', exact: true })
  await invitations.selectOption({ label: 'Uitnodigingen gestopt' })
  await expect(page.getByRole('checkbox', { name: /^Selecteer / })).toHaveCount(2)
  await invitations.selectOption({ label: 'Uitnodigingen actief' })
  await expect(page.getByRole('checkbox', { name: /^Selecteer / })).toHaveCount(1)
  await expect(page.getByRole('checkbox', { name: 'Selecteer Cees Test' })).toBeVisible()
  await invitations.selectOption({ label: 'Alle' })

  // The send window says how many are skipped because they are stopped.
  await page.getByLabel(/Alles in deze filter selecteren/).check()
  await expect(page.getByText('3 klanten geselecteerd')).toBeVisible()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  const send = page.getByRole('dialog', { name: 'Uitnodiging versturen' })
  await expect(send.getByTestId('verzend-aantal')).toHaveText('1')
  await expect(send.getByTestId('verzend-gestopt')).toHaveText('2 klanten worden overgeslagen omdat de uitnodigingen gestopt zijn.')
  await send.getByRole('button', { name: 'Terug' }).click()

  // Resume all in the filter: the two stopped ones.
  await page.getByRole('button', { name: 'Hervat uitnodigingen' }).click()
  const resume = page.getByRole('dialog', { name: 'Uitnodigingen hervatten' })
  await expect(resume.getByTestId('hervat-aantal')).toHaveText('2')
  await expect(resume).toContainText('Gemiste herinneringen worden niet ingehaald.')
  await resume.getByRole('button', { name: 'Hervat 2 klanten' }).click()
  await expect(page.getByText('Uitnodigingen hervat voor 2 klanten. 1 klant was niet gestopt.')).toBeVisible()
  await expect(page.getByTestId('gestopt-label')).toHaveCount(0)

  // Fresh data: a change made elsewhere shows at once when a tab is opened again.
  await tab(page, 'Overzicht').click()
  await expect(page.getByTestId('aantal-nieuw')).toHaveText('3')
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Dirk', email: 'dirk@voorbeeld.nl', licensePlate: 'CU444P' })
  await tab(page, 'Klanten').click()
  await expect(page.getByRole('checkbox', { name: 'Selecteer Dirk Test' })).toBeVisible()
  await tab(page, 'Overzicht').click()
  await expect(page.getByTestId('aantal-nieuw')).toHaveText('4')
})
