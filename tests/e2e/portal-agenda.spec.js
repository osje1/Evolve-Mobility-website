import { test, expect, futureDate } from './fixtures.js'
import { createDealer } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

test('linking the calendar: links per app, the feed works without a session, renewing stops the old link', async ({ page, db }) => {
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  await confirmedPlanning(db, { contractorId: trainer.id, date: futureDate(3), locationId: dealer.location.id })
  await loginAsTrainer(page)
  await expect(page.getByRole('heading', { name: 'Koppel je agenda' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Snel naar' }).getByRole('link', { name: 'Agenda koppelen' }).click()
  await expect(page.getByRole('heading', { name: 'Agenda koppelen', level: 1 })).toBeVisible()

  await expect(page.getByRole('link', { name: 'Koppel met Apple Agenda' })).toHaveAttribute('href', /^webcal:\/\/localhost:\d+\/api\/portal\/agenda\/[A-Za-z0-9_-]+\.ics$/)
  await expect(page.getByRole('link', { name: 'Koppel met Google Agenda' })).toHaveAttribute('href', /calendar\.google\.com/)
  await expect(page.getByRole('link', { name: 'Outlook.com' })).toHaveAttribute('href', /outlook\.live\.com/)
  const url = (await page.getByTestId('agendalink').textContent()).trim()
  await page.screenshot({ path: `screenshots/portal-agenda-${test.info().project.name}.png`, fullPage: true })

  // A calendar app fetches the feed without any cookie.
  const fetched = await page.request.fetch(url, { headers: { cookie: '' } })
  expect(fetched.status()).toBe(200)
  expect(await fetched.text()).toContain('BEGIN:VEVENT')
  await page.reload()
  await expect(page.getByText('Je agenda is gekoppeld')).toBeVisible()

  await page.getByRole('button', { name: 'Nieuwe link maken' }).click()
  await page.getByRole('button', { name: 'Ja, nieuwe link maken' }).click()
  await expect(page.getByText('Je hebt een nieuwe link. De oude werkt niet meer.')).toBeVisible()
  await expect(page.getByTestId('agendalink')).not.toHaveText(url)
  expect((await page.request.fetch(url)).status()).toBe(404)
  // The calendar app subscribes to the new link.
  expect((await page.request.fetch((await page.getByTestId('agendalink').textContent()).trim())).status()).toBe(200)

  // Linked: the notice on the home screen is gone.
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { name: /^Hoi / })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Koppel je agenda' })).toHaveCount(0)
})
