import { test, expect, loginAsAdmin, latestMail } from './fixtures.js'

const PASSWORD = 'eenGoedWachtwoord1'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

test('invite, sign up, log out, log in and reset the password', async ({ page, db, consoleGuard }) => {
  void db
  // The wrong password repeat below is answered with 422 on purpose.
  consoleGuard.allow(/status of 422/)
  await loginAsAdmin(page, '/beheer/opdrachtnemers')
  await expect(page.getByRole('heading', { name: 'Opdrachtnemers' })).toBeVisible()
  await page.getByLabel('Notitie voor uzelf (optioneel)').fill('Sanne')
  await page.getByRole('button', { name: 'Nieuwe uitnodigingslink' }).click()
  const link = await page.getByLabel('Uitnodigingslink').inputValue()
  expect(link).toMatch(/\/portal\/aanmelden#[A-Za-z0-9_-]{43}$/)
  await expect(page.getByText('Open, geldig tot')).toBeVisible()

  // The trainer opens the link (in a fresh browser session in real life; the cookies do not overlap).
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Account aanmaken' })).toBeVisible()
  await expect(page).toHaveURL(/\/portal\/aanmelden$/)
  await page.getByLabel('Voornaam').fill('Sanne')
  await page.getByLabel('Achternaam').fill('de Boer')
  await page.getByLabel('E-mailadres').fill('sanne@voorbeeld.nl')
  await page.getByLabel('Telefoonnummer').fill('06 12345678')
  await page.getByLabel('Wachtwoord', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Wachtwoord herhalen').fill('iets anders')
  await page.getByRole('button', { name: 'Account aanmaken' }).click()
  await expect(page.getByText('De wachtwoorden zijn niet gelijk.')).toBeVisible()
  await page.getByLabel('Wachtwoord herhalen').fill(PASSWORD)
  await page.getByRole('button', { name: 'Account aanmaken' }).click()
  await expect(page.getByRole('heading', { name: 'Hoi Sanne' })).toBeVisible()

  // The link works only once.
  await page.goto(link)
  await expect(page.getByText('Deze uitnodiging werkt niet (meer).')).toBeVisible()

  await page.goto('/portal/account')
  await expect(page.getByText('sanne@voorbeeld.nl')).toBeVisible()
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()

  await page.getByLabel('E-mailadres').fill('sanne@voorbeeld.nl')
  await page.getByLabel('Wachtwoord').fill('verkeerd wachtwoord')
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByText('Het e-mailadres of het wachtwoord klopt niet.')).toBeVisible()
  await page.getByLabel('Wachtwoord').fill(PASSWORD)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Hoi Sanne' })).toBeVisible()

  // Reset: log out, ask for a link, choose a new password.
  await page.goto('/portal/account')
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await page.getByRole('link', { name: 'Wachtwoord vergeten?' }).click()
  await page.getByLabel('E-mailadres').fill('sanne@voorbeeld.nl')
  await page.getByRole('button', { name: 'Link versturen' }).click()
  await expect(page.getByText('Als dit e-mailadres bij ons bekend is')).toBeVisible()
  const mail = await latestMail((item) => item.to === 'sanne@voorbeeld.nl' && /wachtwoord/i.test(item.subject))
  const resetLink = /(http:\/\/localhost:\d+\/portal\/wachtwoord-herstellen#[A-Za-z0-9_-]+)/.exec(mail.text)[1]
  await page.goto(resetLink)
  await page.getByLabel('Nieuw wachtwoord', { exact: true }).fill('nieuwWachtwoord99')
  await page.getByLabel('Wachtwoord herhalen').fill('nieuwWachtwoord99')
  await page.getByRole('button', { name: 'Wachtwoord opslaan' }).click()
  await expect(page.getByRole('heading', { name: 'Hoi Sanne' })).toBeVisible()

  // Back in the dashboard: the trainer is listed with letter A and can be blocked.
  await page.goto('/beheer/opdrachtnemers')
  await page.getByRole('link', { name: /Sanne de Boer/ }).click()
  await expect(page.getByRole('heading', { name: 'Sanne de Boer (A)' })).toBeVisible()
  await page.getByRole('button', { name: 'Blokkeren' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Blokkeren' }).click()
  await expect(page.getByText('Geblokkeerd. Deze persoon is overal uitgelogd.')).toBeVisible()
  await page.goto('/portal')
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()
})

test('the portal login page is usable without a session and has no dashboard navigation', async ({ page, db }) => {
  void db
  await page.goto('/portal')
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Beheer navigatie' })).toHaveCount(0)
  await page.screenshot({ path: `screenshots/portal-inloggen-${test.info().project.name}.png`, fullPage: true })
})
