import { eq } from 'drizzle-orm'
import { test, expect, futureDate, loginAsAdmin } from './fixtures.js'
import { createDealer, insertBooking } from '../helpers/fixtures.js'
import { confirmedPlanning, createTrainer, loginAsTrainer } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'

test.beforeEach(({ consoleGuard }) => consoleGuard.allow(/status of 401/))

async function arrangeToday(db) {
  const trainer = await createTrainer(db)
  const dealer = await createDealer(db, { name: 'Gomes', city: 'Aalsmeer' })
  const date = futureDate(0)
  const planning = await confirmedPlanning(db, { contractorId: trainer.id, date, locationId: dealer.location.id })
  const booking = (startTime, endTime, firstName, lastName, licensePlate) =>
    insertBooking(db, { date, startTime, endTime, locationId: dealer.location.id, dealerId: dealer.dealer.id, status: 'goedgekeurd', firstName, lastName, licensePlate })
  const anna = await booking('09:00', '10:15', 'Anna', 'Aanwezig', 'AB123C')
  const bert = await booking('10:15', '11:30', 'Bert', 'Weg', 'XY987Z')
  return { trainer, dealer, planning, anna, bert }
}

// Draws a short signature with the mouse (a finger on a phone sends the same pointer events).
async function sign(page) {
  const pad = page.getByTestId('handtekening')
  await pad.scrollIntoViewIfNeeded()
  const box = await pad.boundingBox()
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.6)
  await page.mouse.down()
  for (const [x, y] of [[0.3, 0.3], [0.45, 0.7], [0.6, 0.35], [0.8, 0.55]]) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 6 })
  }
  await page.mouse.up()
}

const customerItem = (page, name) => page.getByRole('listitem').filter({ hasText: name })

test('presence: Ja with a signature, Nee, then Dag afronden; the dashboard shows the report and the PDF', async ({ page, db }) => {
  const { planning, anna } = await arrangeToday(db)
  await loginAsTrainer(page)
  await page.goto(`/portal/dag/${planning.id}`)

  await page.getByRole('link', { name: 'Aanwezigheid registreren van Anna Aanwezig' }).click()
  await expect(page.getByRole('heading', { name: 'Aanwezig?' })).toBeVisible()
  await expect(page.getByText('AB-123-C')).toBeVisible()
  await page.screenshot({ path: `screenshots/portal-presentie-vraag-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Ja', exact: true }).click()
  const save = page.getByRole('button', { name: 'Handtekening opslaan' })
  // Nothing drawn yet: saving is not possible.
  await expect(save).toBeDisabled()
  await sign(page)
  await expect(save).toBeEnabled()
  await page.screenshot({ path: `screenshots/portal-presentie-handtekening-${test.info().project.name}.png`, fullPage: true })
  // Wissen clears the pad; draw again.
  await page.getByRole('button', { name: 'Wissen' }).click()
  await expect(save).toBeDisabled()
  await sign(page)
  await save.click()

  await expect(customerItem(page, 'Anna Aanwezig').getByText('Aanwezig', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /van Anna Aanwezig/ })).toHaveCount(0)
  const [stored] = await db.select().from(schema.presence).where(eq(schema.presence.bookingId, anna.id))
  expect(stored.status).toBe('aanwezig')
  expect(stored.signature).toBeTruthy()

  await page.getByRole('link', { name: 'Aanwezigheid registreren van Bert Weg' }).click()
  await page.getByRole('button', { name: 'Nee', exact: true }).click()
  await expect(customerItem(page, 'Bert Weg').getByText('Niet aanwezig')).toBeVisible()
  // "Niet aanwezig" can still become "aanwezig".
  await expect(page.getByRole('link', { name: 'Toch aanwezig? van Bert Weg' })).toBeVisible()

  await page.getByRole('button', { name: 'Dag afronden' }).click()
  await expect(page.getByText('Alle klanten hebben een status. Dag afronden?')).toBeVisible()
  await page.getByRole('button', { name: 'Ja, dag afronden' }).click()
  await expect(page.getByText(/^Afgerond op .* door Sanne de Boer\.$/)).toBeVisible()
  await expect(page.getByRole('link', { name: /Toch aanwezig/ })).toHaveCount(0)
  await page.screenshot({ path: `screenshots/portal-presentie-afgerond-${test.info().project.name}.png`, fullPage: true })

  // The dashboard: menu item Presentie, the finished day with the signature, and the PDF.
  await loginAsAdmin(page)
  await page.getByRole('navigation', { name: 'Beheer navigatie' }).getByRole('link', { name: 'Presentie' }).click()
  await expect(page.getByRole('heading', { name: 'Presentie', level: 1 })).toBeVisible()
  await expect(page.getByText('1 afgeronde dag')).toBeVisible()
  const signature = page.getByRole('img', { name: 'Handtekening van Anna Aanwezig' })
  await expect(signature).toBeVisible()
  await expect.poll(() => signature.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true)
  await page.screenshot({ path: `screenshots/beheer-presentie-${test.info().project.name}.png`, fullPage: true })
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download PDF' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^presentie-.*\.pdf$/)
  await page.reload()
  await expect(page.getByText(/PDF gedownload/)).toBeVisible()
})

test('presence without internet: waits on the phone, blocks Dag afronden, is sent when the connection is back', async ({ page, db, context, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|ERR_INTERNET_DISCONNECTED|offline|Load failed|Failed to fetch|dynamically imported module|error occurred in|Importing a module script failed/i)
  const { planning, bert } = await arrangeToday(db)
  await loginAsTrainer(page)
  await page.goto(`/portal/dag/${planning.id}`)
  await page.getByRole('link', { name: 'Aanwezigheid registreren van Bert Weg' }).click()
  await expect(page.getByRole('heading', { name: 'Aanwezig?' })).toBeVisible()

  // The connection drops in the showroom.
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Nee', exact: true }).click()
  await expect(customerItem(page, 'Bert Weg').getByText('nog niet verstuurd')).toBeVisible()
  await expect(page.getByText('1 registratie wacht op internet.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Dag afronden' })).toBeDisabled()
  await page.screenshot({ path: `screenshots/portal-presentie-offline-${test.info().project.name}.png`, fullPage: true })
  expect(await db.select().from(schema.presence).where(eq(schema.presence.bookingId, bert.id))).toHaveLength(0)
  // A screen that was never opened cannot load without internet (in development there is no stored app):
  // a plain message, not an empty app.
  await page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: 'Account' }).click()
  await expect(page.getByRole('heading', { name: 'Deze pagina kon niet worden geladen' })).toBeVisible()
  await page.goBack()
  await expect(customerItem(page, 'Bert Weg').getByText('nog niet verstuurd')).toBeVisible()

  await context.setOffline(false)
  await expect(customerItem(page, 'Bert Weg').getByText('nog niet verstuurd')).toHaveCount(0, { timeout: 40_000 })
  await expect(page.getByRole('button', { name: 'Dag afronden' })).toBeEnabled()
  await expect.poll(async () => (await db.select().from(schema.presence).where(eq(schema.presence.bookingId, bert.id))).map((row) => row.status)).toEqual(['niet_aanwezig'])
})
