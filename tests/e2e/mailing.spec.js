// Mailing in the dashboard, end to end through the real screens and the test API (file transport,
// fake RDW, test database). The send logic itself is covered in detail by the API tests.
import { eq } from 'drizzle-orm'
import { test, expect, latestMail, loginAsAdmin } from './fixtures.js'
import { createBrand, createDealer } from '../helpers/fixtures.js'
import { schema } from '../../server/db/client.js'

const { mailingCustomers } = schema

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 40[19]/))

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

  await page.getByRole('button', { name: 'Klant toevoegen' }).click()
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Klant opslaan' }) })
  // One dealer with one brand: both are filled in already.
  await expect(form.getByLabel('Dealer')).toHaveValue(/\d+/)
  await form.getByLabel('Voornaam').fill('Anna')
  await form.getByLabel('Achternaam').fill('Jansen')
  await form.getByLabel('E-mailadres').fill('Anna.Jansen@Voorbeeld.nl ')
  await form.getByLabel('Kenteken').fill('cu123p')
  await form.getByLabel('Kenteken').blur()
  await expect(form.getByText('Cupra Born, elektrisch, tenaamgesteld op 12 november 2026')).toBeVisible()
  await form.getByRole('button', { name: 'Klant opslaan' }).click()
  await expect(page.getByText('Klant toegevoegd.')).toBeVisible()

  const item = page.getByRole('listitem').filter({ hasText: 'Anna Jansen' })
  await expect(item).toContainText('CU-123-P')
  await expect(item).toContainText('anna.jansen@voorbeeld.nl')
  await expect(item).toContainText('Nieuw')
  await expect(page.getByTestId('aantal-nieuw')).toHaveText('1')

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
  await page.getByRole('button', { name: 'Reeks stoppen' }).click()
  await expect(page.getByText('De reeks is gestopt.')).toBeVisible()
  await expect(page.getByText('Handmatig gestopt')).toBeVisible()
  await page.getByRole('button', { name: 'Reeks hervatten' }).click()
  await expect(page.getByText('De reeks is hervat.')).toBeVisible()
})

test('importing a list pasted from Excel: preview with errors and duplicates, names editable, nothing sent', async ({ page, db }) => {
  const { cupra, volkswagen, dealer } = await arrange(db)
  await loginAsAdmin(page, '/beheer/mailing')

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
  await expect(page.getByTestId('aantal-nieuw')).toHaveText('2')
})

test('templates: own text per brand with fallback to Standaard, live preview, test mail and reset', async ({ page, db }) => {
  const { cupra, volkswagen } = await arrange(db)
  await loginAsAdmin(page, '/beheer/mailing/templates')
  await expect(page.getByTestId(`template-${cupra.id}-uitnodiging`)).toContainText('Standaard')
  await expect(page.getByTestId('template-standaard-uitnodiging')).toContainText('Nog niet compleet')

  await page.getByTestId(`template-${cupra.id}-uitnodiging`).click()
  await expect(page.getByRole('heading', { name: 'Cupra: Uitnodiging' })).toBeVisible()
  await expect(page.getByText('Cupra heeft nog geen eigen tekst')).toBeVisible()
  const preview = page.getByRole('figure', { name: 'Voorbeeld van de mail' })
  await expect(preview).toContainText('Uw gratis training Elektrisch Rijden voor uw Cupra')
  await expect(preview).toContainText('Beste Jan,')
  await expect(preview).toContainText('U ontvangt deze e-mail in opdracht van uw dealer Voorbeelddealer')
  await expect(page.getByTestId('template-blokkade')).toContainText('[Let op: dit aanbod is geldig')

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
