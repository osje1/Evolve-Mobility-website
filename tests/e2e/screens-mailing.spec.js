// Mailing screenshots for visual review. Only runs with SCREENSHOTS=1.
// Every Mailing tab, the dialogs and the Verzonden mail at 375 (smallest phone), 390 (phone) and 1440 (laptop).
import { test, expect, loginAsAdmin, readMails } from './fixtures.js'
import { createBrand, createDealer, createMailingCustomer, makeMailingTemplatesSendable } from '../helpers/fixtures.js'
import { emailHash, unsubscribeToken } from '../../server/mailing/crypto.js'
import { schema } from '../../server/db/client.js'

test.skip(!process.env.SCREENSHOTS, 'Screenshots only on request')

async function noOverflow(page, name, width) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect.soft(overflow, `horizontal overflow on ${name} at ${width}px`).toBeLessThanOrEqual(0)
}

async function shoot(page, name, width, options = { fullPage: true }) {
  await noOverflow(page, name, width)
  await page.screenshot({ path: `screenshots/mailing-${name}-${width}.png`, ...options })
}

test('mailing screens and mails', async ({ page, db, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop')
  test.setTimeout(300000)
  consoleGuard.allow(/status of 40[14]/)
  // The trace recorder of Playwright tries to run a script in the closed mail frame, which the frame blocks.
  consoleGuard.allow(/Blocked script execution in .*\/api\/beheer\/mailing\/verzonden\/\d+\/html/)
  const cupra = await createBrand(db, 'Cupra')
  await createBrand(db, 'Volkswagen')
  const { dealer } = await createDealer(db, { name: 'Van Mossel', brandIds: [cupra.id] })
  await makeMailingTemplatesSendable(db)
  const names = [['Christiaan', 'van den Heuvel-Janssen', 'CU123P'], ['Anna', 'Bakker', 'CU456P'], [null, 'de Boer', 'VW789E']]
  for (const [firstName, lastName, licensePlate] of names) {
    await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName, lastName, email: `${lastName.replace(/\W/g, '')}@voorbeeld.nl`, licensePlate, list: 'December', rdwStatus: 'gevonden', rdwBrand: 'CUPRA', rdwModel: 'BORN', rdwFuel: 'elektrisch', rdwElectric: true, rdwRegisteredOn: '2026-11-12' })
  }
  const stoppedAt = new Date(Date.now() - 3 * 86400000)
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Bram', lastName: 'Gestopt', email: 'bram@voorbeeld.nl', licensePlate: 'CU777P', stopReason: 'handmatig', stoppedBy: 'beheer', stoppedAt })
  const unsubscribed = await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Fleur', lastName: 'Afgemeld', email: 'fleur@voorbeeld.nl', licensePlate: 'CU888P', stopReason: 'afgemeld', stoppedBy: 'klant', stoppedAt })
  await db.insert(schema.mailingUnsubscribes).values({ emailHash: emailHash('fleur@voorbeeld.nl'), source: 'afmelding' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: cupra.id, firstName: 'Kees', lastName: 'Verwijderd', email: 'kees@voorbeeld.nl', licensePlate: 'CU999P', deletedAt: new Date() })
  await loginAsAdmin(page, '/beheer/mailing/klanten')
  const known = new Set((await readMails()).map((mail) => mail.id))
  await page.getByRole('checkbox', { name: /Selecteer Anna/ }).check()
  await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 1 uitnodiging' }).click()
  await expect(page.getByText('1 uitnodiging in de wachtrij gezet.')).toBeVisible()
  const [sentMail] = await db.select().from(schema.sentMails)
  const pages = {
    overzicht: '/beheer/mailing',
    klanten: '/beheer/mailing/klanten',
    'klant-gestopt': `/beheer/mailing/klanten/${unsubscribed.id}`,
    versturen: '/beheer/mailing/versturen',
    verzonden: '/beheer/mailing/verzonden',
    'verzonden-mail': `/beheer/mailing/verzonden/${sentMail.id}`,
    verwijderd: '/beheer/mailing/verwijderd',
    templates: '/beheer/mailing/templates',
    editor: `/beheer/mailing/templates/standaard/uitnodiging`,
    instellingen: '/beheer/mailing/instellingen',
    opruimen: '/beheer/opruimen',
    afmelden: `/afmelden/${unsubscribeToken(emailHash('test@voorbeeld.nl'))}`,
  }
  for (const width of [375, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const [name, url] of Object.entries(pages)) {
      await page.goto(url)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('[data-skeleton]')).toHaveCount(0)
      await shoot(page, name, width)
    }
    await page.goto('/beheer/mailing/klanten')
    await page.getByRole('button', { name: 'Klant toevoegen' }).click()
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Klant opslaan' }) })
    await form.getByLabel('Kenteken').fill('cu123p')
    await expect(form.getByLabel('Model')).toHaveValue('Born')
    await shoot(page, 'klant-toevoegen', width)
    await page.goto('/beheer/mailing/klanten')
    await page.getByRole('checkbox', { name: /Selecteer Christiaan/ }).check()
    await shoot(page, 'selectie', width, {})
    await page.getByRole('button', { name: 'Verwijderen' }).click()
    await shoot(page, 'verwijderen', width, {})
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Stop uitnodigingen' }).click()
    await shoot(page, 'stoppen', width, {})
    await page.keyboard.press('Escape')
    await page.goto('/beheer/mailing/klanten')
    await page.getByLabel(/Alles in deze filter selecteren/).check()
    await page.getByRole('button', { name: 'Hervat uitnodigingen' }).click()
    await expect(page.getByTestId('hervat-waarschuwing')).toBeVisible()
    await shoot(page, 'hervatten', width, {})
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
    await expect(page.getByRole('dialog').getByTestId('verzend-aantal')).toBeVisible()
    await shoot(page, 'verzenden', width, {})
    const mail = (await readMails()).find((item) => !known.has(item.id) && item.idempotencyKey)
    await page.setContent(mail.html)
    await page.screenshot({ path: `screenshots/mailing-mail-${width}.png`, fullPage: true })
  }
})
