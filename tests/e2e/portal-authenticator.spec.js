import { test, expect, futureDate } from './fixtures.js'
import { createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer, TRAINER_PASSWORD } from './portalFixtures.js'
import { totp } from '../../server/lib/totp.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

const accountLink = (page) => page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Account' })

test('authenticator: set up with the key, then logging in asks for a code; turning it off needs the password', async ({ page, db, consoleGuard }) => {
  consoleGuard.allow(/status of 422/)
  await createTrainer(db)
  await loginAsTrainer(page)
  await accountLink(page).click()
  await page.getByRole('button', { name: 'Authenticator instellen' }).click()
  await expect(page.getByRole('img', { name: 'QR-code voor de authenticator-app' })).toBeVisible()
  const secret = (await page.getByTestId('authenticator-sleutel').textContent()).replace(/\s/g, '')
  await page.screenshot({ path: `screenshots/portal-authenticator-${test.info().project.name}.png`, fullPage: true })

  // A wrong code is refused.
  await page.getByLabel('Code uit de app').fill('000000')
  await page.getByRole('button', { name: 'Activeren' }).click()
  await expect(page.getByText('Deze code klopt niet', { exact: false }).first()).toBeVisible()
  // The code of the previous 30 seconds (clock difference) activates; the current one stays for logging in.
  await page.getByLabel('Code uit de app').fill(totp(secret, new Date(Date.now() - 30_000)))
  await page.getByRole('button', { name: 'Activeren' }).click()
  await expect(page.getByText('De authenticator staat aan.', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await page.getByLabel('E-mailadres').fill('sanne@voorbeeld.nl')
  await page.getByLabel('Wachtwoord').fill(TRAINER_PASSWORD)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Code invoeren' })).toBeVisible()
  await page.getByLabel('Code', { exact: true }).fill(totp(secret, new Date(Date.now() + 30_000)))
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: /^Hoi / })).toBeVisible()

  await accountLink(page).click()
  await page.getByRole('button', { name: 'Uitzetten' }).click()
  await page.getByLabel('Je wachtwoord').fill('verkeerdWachtwoord1')
  await page.getByRole('button', { name: 'Authenticator uitzetten' }).click()
  await expect(page.getByText('Je wachtwoord klopt niet.')).toBeVisible()
  await page.getByLabel('Je wachtwoord').fill(TRAINER_PASSWORD)
  await page.getByRole('button', { name: 'Authenticator uitzetten' }).click()
  await expect(page.getByText('De authenticator staat uit.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Authenticator instellen' })).toBeVisible()
})

test('logging out with registrations that are not sent yet asks first', async ({ page, db, context, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|ERR_INTERNET_DISCONNECTED|offline|Load failed|Failed to fetch/i)
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  const date = futureDate(0)
  const planning = await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id })
  await insertBooking(db, { date, startTime: '09:00', endTime: '10:15', locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'goedgekeurd', firstName: 'Bert', lastName: 'Weg' })
  await loginAsTrainer(page)
  // The day, then Account (so it is loaded), then back to the day, all within the app.
  await page.goto(`/portal/dag/${planning.id}`)
  await expect(page.getByRole('link', { name: 'Aanwezigheid registreren van Bert Weg' })).toBeVisible()
  await accountLink(page).click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
  await page.goBack()
  await page.getByRole('link', { name: 'Aanwezigheid registreren van Bert Weg' }).click()
  await expect(page.getByRole('heading', { name: 'Aanwezig?' })).toBeVisible()

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Nee', exact: true }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Bert Weg' }).getByText('nog niet verstuurd')).toBeVisible()
  await accountLink(page).click()
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByText('1 registratie is nog niet verstuurd.')).toBeVisible()
  await page.getByRole('button', { name: 'Niet uitloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
  await context.setOffline(false)
})
