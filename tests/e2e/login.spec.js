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
  await page.getByLabel('E-mailadres').fill('iemand@voorbeeld.nl')
  await page.getByRole('button', { name: 'Stuur inloglink' }).click()
  await expect(page.getByText('Als dit adres bekend is, is er een inloglink verstuurd.')).toBeVisible()
  expect((await readMails()).length).toBe(before)
})
