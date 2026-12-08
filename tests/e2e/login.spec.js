import { test, expect, loginAsAdmin, readMails } from './fixtures.js'

test('logging in with a link by e-mail, returning to the requested page, and logging out', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/status of 401/)
  // Not logged in: the dashboard sends the user to the login page, remembering the page.
  const link = await loginAsAdmin(page, '/beheer/boekingen')
  expect(link).toContain('terug=%2Fbeheer%2Fboekingen')
  await expect(page).toHaveURL(/\/beheer\/boekingen$/)
  // The token is removed from the address bar after use.
  expect(page.url()).not.toContain('token=')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')

  // The session survives a reload.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Uitloggen' })).toBeVisible()

  // The link cannot be used twice.
  await page.goto(link)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByText(/ongeldig, verlopen of al gebruikt/)).toBeVisible()
  consoleGuard.allow(/status of 400/)

  await page.goto('/beheer')
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()
  await page.goto('/beheer/overzicht')
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()
})

test('an unknown address gets the same message and no mail', async ({ page }) => {
  const before = (await readMails()).length
  await page.goto('/beheer/inloggen')
  await page.getByRole('button', { name: 'Stuur een inloglink per e-mail' }).click()
  await page.getByLabel('E-mailadres').fill('iemand@voorbeeld.nl')
  await page.getByRole('button', { name: 'Stuur inloglink' }).click()
  await expect(page.getByText('Als dit adres bekend is, is er een inloglink verstuurd.')).toBeVisible()
  expect((await readMails()).length).toBe(before)
})

test('setting up an authenticator once, then logging in with e-mail address and code only', async ({ page, db, consoleGuard }) => {
  expect(db).toBeTruthy() // the db fixture empties the database, so no authenticator from an earlier test remains
  consoleGuard.allow(/status of 401/)
  consoleGuard.allow(/status of 400/)
  const { totp } = await import('../../server/lib/totp.js')

  await loginAsAdmin(page, '/beheer/beveiliging')
  await expect(page.getByRole('heading', { name: 'Beveiliging', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Authenticator instellen' }).click()
  await expect(page.getByRole('img', { name: 'QR-code voor de authenticator-app' })).toBeVisible()
  const secret = (await page.getByTestId('authenticator-sleutel').textContent()).replace(/\s/g, '')
  expect(secret).toMatch(/^[A-Z2-7]{32}$/)
  await page.getByLabel('Code uit de app').fill('000000')
  await page.getByRole('button', { name: 'Activeren' }).click()
  await expect(page.getByRole('alert')).toContainText('Deze code klopt niet')
  await page.getByLabel('Code uit de app').fill(totp(secret, new Date()))
  await page.getByRole('button', { name: 'Activeren' }).click()
  await expect(page.getByText('De authenticator is ingesteld.', { exact: false })).toBeVisible()
  await expect(page.getByText('Actief')).toBeVisible()

  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Inloggen' })).toBeVisible()
  const form = page.getByRole('form', { name: 'Inloggen met code' })
  await form.getByLabel('E-mailadres').fill('info@evolvemobility.nl')
  await form.getByLabel('Code uit de app').fill('123456')
  await form.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByText('Het e-mailadres of de code klopt niet.')).toBeVisible()
  // The code of the next 30 second step: the one used for activation may not be used again.
  await form.getByLabel('Code uit de app').fill(totp(secret, new Date(Date.now() + 30000)))
  await form.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('button', { name: 'Uitloggen' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Te controleren', level: 1 })).toBeVisible()

  // Next time the address is already filled in.
  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByRole('form', { name: 'Inloggen met code' }).getByLabel('E-mailadres')).toHaveValue('info@evolvemobility.nl')
})

test('www.evolvemobility.nl/dashboard leads to the dashboard login', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/status of 401/)
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/beheer\/inloggen/)
  await expect(page.getByRole('form', { name: 'Inloggen met code' })).toBeVisible()
  await page.goto('/Dashboard')
  await expect(page).toHaveURL(/\/beheer\/inloggen/)
})
