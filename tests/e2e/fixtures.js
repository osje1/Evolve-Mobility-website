import { test as base, expect } from '@playwright/test'
import { useTestDatabase } from '../../scripts/env.mjs'
import { testDb, truncateAll } from '../helpers/db.js'
import { addDays, formatDateLong, todayInAmsterdam } from '../../shared/time.js'

useTestDatabase()

let ipCounter = 0

export const test = base.extend({
  // Database handle for arranging and checking data. Every test starts from an empty database.
  db: async ({}, use) => {
    const { db, close } = testDb()
    await truncateAll(db)
    await use(db)
    await close()
  },
  // A unique simulated client address per test, so the rate limits of one test do not affect another.
  context: async ({ context }, use) => {
    ipCounter += 1
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${ipCounter % 250}` })
    await use(context)
  },
  // Fails the test on browser console errors, except the ones a test explicitly expects.
  consoleGuard: [
    async ({ page }, use) => {
      const allowed = []
      const errors = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
      await use({ allow: (pattern) => allowed.push(pattern) })
      const unexpected = errors.filter((text) => !allowed.some((pattern) => pattern.test(text)))
      expect(unexpected, 'unexpected browser console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

export function futureDate(daysAhead) {
  return addDays(todayInAmsterdam(), daysAhead)
}

// Selects a date in the calendar: the list on narrow screens, the month grid (with paging) on wide ones.
export async function waitForCalendar(page) {
  await expect(page.getByText('Stap 1 van 3: Datum')).toBeVisible()
}

// Shows the calendar cell or list item for a date: pages the month grid on wide screens if needed.
export async function revealDate(page, locator) {
  await waitForCalendar(page)
  for (let attempt = 0; attempt < 4 && !(await locator.isVisible()); attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).click()
  }
  await expect(locator).toBeVisible()
}

export async function selectDate(page, date) {
  await waitForCalendar(page)
  const button = page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)},`) })
  for (let attempt = 0; attempt < 4 && !(await button.isVisible()); attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).click()
  }
  await button.click()
}

export async function fillDetails(page, overrides = {}) {
  const values = {
    Voornaam: 'Jan',
    Achternaam: 'de Vries',
    'Straat en huisnummer': 'Dorpsstraat 1',
    Postcode: '1234 ab',
    Woonplaats: 'Aalsmeer',
    'E-mailadres': 'delivered@resend.dev',
    'Mobiel telefoonnummer': '06 12345678',
    'Kenteken van uw nieuwe auto': 'ab123c',
    ...overrides,
  }
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value)
  }
}
