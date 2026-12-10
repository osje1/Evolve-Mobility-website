// Mailing screenshots for visual review. Only runs with SCREENSHOTS=1.
import { test, expect, loginAsAdmin, readMails } from './fixtures.js'
import { createBrand, createDealer, createMailingCustomer, makeMailingTemplatesSendable } from '../helpers/fixtures.js'
import { emailHash, unsubscribeToken } from '../../server/mailing/crypto.js'

test.skip(!process.env.SCREENSHOTS, 'Screenshots only on request')

test('mailing screens and mails', async ({ page, db, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop')
  test.setTimeout(180000)
  consoleGuard.allow(/status of 40[14]/)
  const cupra = await createBrand(db, 'Cupra')
  await createBrand(db, 'Volkswagen')
  const { dealer } = await createDealer(db, { name: 'Van Mossel', brandIds: [cupra.id] })
  await makeMailingTemplatesSendable(db)
  const names = [['Christiaan', 'van den Heuvel-Janssen', 'CU123P'], ['Anna', 'Bakker', 'CU456P'], [null, 'de Boer', 'VW789E']]
  for (const [firstName, lastName, licensePlate] of names) {
    await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName, lastName, email: `${lastName.replace(/\W/g, '')}@voorbeeld.nl`, licensePlate, list: 'December', rdwStatus: 'gevonden', rdwBrand: 'CUPRA', rdwModel: 'BORN', rdwFuel: 'elektrisch', rdwElectric: true, rdwRegisteredOn: '2026-11-12' })
  }
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Kees', lastName: 'Verwijderd', email: 'kees@voorbeeld.nl', licensePlate: 'CU999P', deletedAt: new Date() })
  await loginAsAdmin(page, '/beheer/mailing')
  const known = new Set((await readMails()).map((mail) => mail.id))
  await page.getByRole('checkbox', { name: /Selecteer Anna/ }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
  await expect(page.getByText('1 uitnodiging in de wachtrij gezet.')).toBeVisible()
  const pages = {
    klanten: '/beheer/mailing',
    verwijderd: '/beheer/mailing/verwijderd',
    templates: '/beheer/mailing/templates',
    editor: `/beheer/mailing/templates/standaard/uitnodiging`,
    instellingen: '/beheer/mailing/instellingen',
    log: '/beheer/mailing/log',
    opruimen: '/beheer/opruimen',
    afmelden: `/afmelden/${unsubscribeToken(emailHash('test@voorbeeld.nl'))}`,
  }
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const [name, url] of Object.entries(pages)) {
      await page.goto(url)
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${name} at ${width}px`).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `screenshots/mailing-${name}-${width}.png`, fullPage: true })
    }
    await page.goto('/beheer/mailing')
    await page.getByRole('button', { name: 'Klant toevoegen' }).click()
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Klant opslaan' }) })
    await form.getByLabel('Kenteken').fill('cu123p')
    await expect(form.getByLabel('Model')).toHaveValue('Born')
    await page.screenshot({ path: `screenshots/mailing-klant-toevoegen-${width}.png`, fullPage: true })
    await page.goto('/beheer/mailing')
    await page.getByRole('checkbox', { name: /Selecteer Christiaan/ }).check()
    await page.screenshot({ path: `screenshots/mailing-selectie-${width}.png` })
    await page.getByRole('button', { name: 'Verwijderen' }).click()
    await page.screenshot({ path: `screenshots/mailing-verwijderen-${width}.png` })
    await page.goto('/beheer/mailing')
    await page.getByLabel(/Alles in deze filter selecteren/).check()
    await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
    await expect(page.getByRole('dialog').getByTestId('verzend-aantal')).toBeVisible()
    await page.screenshot({ path: `screenshots/mailing-verzenden-${width}.png` })
    const mail = (await readMails()).find((item) => !known.has(item.id) && item.idempotencyKey)
    await page.setContent(mail.html)
    await page.screenshot({ path: `screenshots/mailing-mail-${width}.png`, fullPage: true })
  }
})
