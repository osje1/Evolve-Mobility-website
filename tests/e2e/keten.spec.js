// The whole chain, end to end through the real screens, the test API (file transport: no mail leaves the
// machine) and the test database:
//   a. a day is opened, customers book through the customer page, the bookings are in the dashboard
//   b. a trainer is planned and confirmed: the trainer sees the day, the customers, the project number and
//      the fee; the calendar feed and the (unsent) mail are right
//   c. a customer's booking is cancelled in the dashboard
//   e. a customer whose invitations are stopped gets no reminder, books, and gets the confirmation
//   d. presence (aanwezig with a signature, niet aanwezig) and Dag afronden: report and PDF in the dashboard
//   f. every mail to a customer from these steps is in Verzonden
//   g. the trainer portal: login, rights and privacy
import { and, eq } from 'drizzle-orm'
import { test, expect, fillDetails, futureDate, loginAsAdmin, readMails, selectDate } from './fixtures.js'
import { createBrand, createDealer, createMailingCustomer, makeMailingTemplatesSendable } from '../helpers/fixtures.js'
import { createTrainer, loginAsTrainer, TRAINER_PASSWORD } from './portalFixtures.js'
import { schema } from '../../server/db/client.js'
import { addDays, formatDateLong, formatMonth } from '../../shared/time.js'

const { bookings, contractorAvailability, plannings, sentMails } = schema

// The test API server has a movable clock (test mode only). Always set back afterwards.
async function setClock(page, now) {
  const response = await page.request.post('/api/test/klok', { data: { now } })
  expect(response.ok()).toBe(true)
}

async function showMonthOf(page, date) {
  const [year, month] = date.split('-').map(Number)
  const label = page.getByTestId('maand')
  await expect(label).toBeVisible()
  for (let attempt = 0; attempt < 3 && (await label.textContent()) !== formatMonth(year, month); attempt++) {
    await page.getByRole('button', { name: 'Volgende maand' }).click()
  }
  await expect(label).toHaveText(formatMonth(year, month))
  return page.getByRole('button', { name: new RegExp(`^${formatDateLong(date)},`) })
}

let customerIp = 0
// A customer books through the link of the dealer, in a separate browser (no dashboard session).
async function book(browser, code, date, slot, details) {
  customerIp += 1
  const context = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': `203.0.113.${customerIp}` }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' })
  const page = await context.newPage()
  await page.goto(`/datuminplannen/${code}`)
  await selectDate(page, date)
  await page.getByRole('button', { name: slot }).click()
  await fillDetails(page, details)
  await page.getByLabel(/Ik ga akkoord met de/).check()
  await page.getByRole('button', { name: 'Afspraak reserveren' }).click()
  await expect(page.getByRole('heading', { name: 'Uw afspraak is gereserveerd' })).toBeVisible()
  await context.close()
}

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

const mailingTab = (page, name) => page.getByRole('navigation', { name: 'Mailing onderdelen' }).getByRole('link', { name, exact: true })

test('the whole chain: day, bookings, trainer, cancel, stopped invitations, presence, Verzonden and the portal', async ({ page, db, browser, consoleGuard }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'The chain runs once, on the laptop size')
  test.setTimeout(300000)
  consoleGuard.allow(/status of 40[1349]/)
  // The trace recorder of Playwright tries to run a script in the closed mail frame of Verzonden, which the
  // frame blocks. Without the recorder (a real browser) opening the mail gives no message at all.
  consoleGuard.allow(/Blocked script execution in .*\/api\/beheer\/mailing\/verzonden\/\d+\/html/)

  const ford = await createBrand(db, 'Ford')
  const { dealer, code } = await createDealer(db, { name: 'Gomes', brandIds: [ford.id], city: 'Aalsmeer' })
  const sanne = await createTrainer(db, { firstName: 'Sanne', lastName: 'de Boer', email: 'sanne@voorbeeld.nl', defaultFeeCents: 32000 })
  const bram = await createTrainer(db, { firstName: 'Bram', lastName: 'Jansen', email: 'bram@voorbeeld.nl' })
  const date = futureDate(6)
  await db.insert(contractorAvailability).values({ contractorId: sanne.id, date })
  await makeMailingTemplatesSendable(db)
  // Two customers on the mailing list of the dealer.
  const cees = await createMailingCustomer(db, { dealerId: dealer.id, brandId: ford.id, firstName: 'Cees', lastName: 'Gestopt', email: 'cees@voorbeeld.nl', licensePlate: 'CU333P' })
  await createMailingCustomer(db, { dealerId: dealer.id, brandId: ford.id, firstName: 'Dina', lastName: 'Actief', email: 'dina@voorbeeld.nl', licensePlate: 'CU444P' })
  const startMails = (await readMails()).length

  try {
    // a. Open the day in the agenda, without a trainer yet.
    await loginAsAdmin(page, '/beheer/agenda')
    await (await showMonthOf(page, date)).click()
    const flow = page.getByRole('form', { name: 'Vestiging inplannen' })
    await flow.getByRole('list', { name: 'Dealers' }).getByRole('button', { name: /^Gomes/ }).click()
    await flow.getByRole('button', { name: 'Openzetten zonder opdrachtnemer' }).click()
    await expect(page.getByRole('region', { name: /^Gomes,/ })).toBeVisible()

    // Two customers book through the customer page; the plates are not on the list, so they wait for a check.
    await book(browser, code, date, '09:00 tot 10:15', { Voornaam: 'Anna', Achternaam: 'Aanwezig', 'E-mailadres': 'anna@voorbeeld.nl', 'Kenteken van uw nieuwe auto': 'ab123c' })
    await book(browser, code, date, '10:15 tot 11:30', { Voornaam: 'Bert', Achternaam: 'Annuleert', 'E-mailadres': 'bert@voorbeeld.nl', 'Kenteken van uw nieuwe auto': 'xy987z' })
    await page.goto('/beheer/boekingen')
    await expect(page.getByText('Anna Aanwezig')).toBeVisible()
    await expect(page.getByText('Bert Annuleert')).toBeVisible()
    await page.goto('/beheer/te-controleren')
    await expect(page.getByText('AB-123-C')).toBeVisible()
    const [anna] = await db.select().from(bookings).where(eq(bookings.licensePlate, 'AB123C'))
    const [bert] = await db.select().from(bookings).where(eq(bookings.licensePlate, 'XY987Z'))
    await page.goto(`/beheer/boekingen/${anna.id}`)
    await page.getByRole('button', { name: 'Kenteken klopt' }).click()
    await expect(page.getByText('Boeking goedgekeurd.')).toBeVisible()

    // b. Plan Sanne in the day view and confirm.
    const beforePlanning = (await readMails()).length
    await page.goto(`/beheer/dag/${date}`)
    const block = page.getByRole('region', { name: /^Gomes,/ })
    await block.getByRole('button', { name: /Klanten en details tonen/ }).click()
    const planForm = page.getByRole('form', { name: 'Iemand inplannen bij Gomes' })
    await planForm.getByLabel('Iemand inplannen').selectOption({ label: `${sanne.letter}. Sanne de Boer` })
    await expect(planForm.getByLabel(/^Vergoeding voor deze dag/)).toHaveValue('320,00')
    await planForm.getByRole('button', { name: 'Inplannen' }).click()
    await page.getByRole('button', { name: 'Bevestigen', exact: true }).click()
    await expect(page.getByText('Bevestigd. 1 melding verstuurd.')).toBeVisible()
    const [planning] = await db.select().from(plannings).where(and(eq(plannings.date, date), eq(plannings.contractorId, sanne.id)))
    expect(planning).toMatchObject({ status: 'bevestigd', feeCents: 32000 })
    expect(planning.projectNumber).toMatch(new RegExp(`^${sanne.letter}\\d{8}$`))

    // The mail to Sanne (written to the outbox, not sent): day, place, project number, fee and the calendar file.
    const notice = (await readMails()).slice(beforePlanning).find((mail) => JSON.stringify(mail.to).includes('sanne@voorbeeld.nl'))
    expect(notice.subject).toBe(`Ingepland: ${formatDateLong(date)}, Gomes, Aalsmeer`)
    expect(notice.text).toContain(`Projectnummer: ${planning.projectNumber}`)
    expect(notice.text).toContain('Vergoeding: € 320,00')
    const ics = notice.attachments.find((attachment) => attachment.filename === 'training.ics')
    expect(String(ics.content)).toContain(`DTSTART;TZID=Europe/Amsterdam:${date.replaceAll('-', '')}T`)

    // Sanne in her portal: the day, the customers, the project number and the fee.
    const trainerContext = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.200' }, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' })
    const trainer = await trainerContext.newPage()
    await loginAsTrainer(trainer)
    await trainer.goto(`/portal/dag/${planning.id}`)
    await expect(trainer.getByRole('heading', { name: 'Gomes, Aalsmeer' })).toBeVisible()
    await expect(trainer.getByText(planning.projectNumber).first()).toBeVisible()
    await expect(trainer.getByText('€ 320,00').first()).toBeVisible()
    await expect(trainer.getByText('Anna Aanwezig')).toBeVisible()
    await expect(trainer.getByText('Bert Annuleert')).toBeVisible()
    // The calendar feed (fetched without a session, as a calendar app does).
    await trainer.goto('/portal/agenda')
    const feedUrl = (await trainer.getByTestId('agendalink').textContent()).trim()
    const feed = await (await page.request.fetch(feedUrl, { headers: { cookie: '' } })).text()
    expect(feed).toContain('BEGIN:VEVENT')
    expect(feed).toContain(`DTSTART;TZID=Europe/Amsterdam:${date.replaceAll('-', '')}T`)
    expect(feed).not.toContain('anna@voorbeeld.nl')

    // c. Bert's booking is cancelled in the dashboard: the customer gets the cancellation mail.
    await page.goto(`/beheer/boekingen/${bert.id}`)
    await page.getByRole('button', { name: 'Annuleren', exact: true }).click()
    const cancel = page.getByRole('dialog', { name: 'Boeking annuleren' })
    await cancel.getByLabel('Toelichting voor de klant (optioneel)').fill('De dealer is die dag gesloten.')
    await cancel.getByRole('button', { name: 'Annuleren en klant mailen' }).click()
    await expect(page.getByText('Boeking geannuleerd.')).toBeVisible()
    await expect(page.getByText('Mail verzonden: Annuleringsmail')).toBeVisible()
    await trainer.goto(`/portal/dag/${planning.id}`)
    await expect(trainer.getByText('Anna Aanwezig')).toBeVisible()
    await expect(trainer.getByText('Bert Annuleert')).toHaveCount(0)

    // e. Invite Cees and Dina, then stop the invitations of Cees.
    await page.goto('/beheer/mailing/klanten')
    await page.getByRole('checkbox', { name: 'Selecteer Cees Gestopt' }).check()
    await page.getByRole('checkbox', { name: 'Selecteer Dina Actief' }).check()
    await page.getByRole('button', { name: 'Uitnodiging versturen' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Verstuur 2 uitnodigingen' }).click()
    await expect(page.getByText('2 uitnodigingen in de wachtrij gezet.')).toBeVisible()
    await page.goto(`/beheer/mailing/klanten/${cees.id}`)
    await page.getByRole('button', { name: 'Stop uitnodigingen' }).click()
    await expect(page.getByText('Uitnodigingen gestopt. Deze klant krijgt geen uitnodiging of herinnering meer.')).toBeVisible()
    // Ten days later the reminders are due: only Dina gets one.
    const beforeReminders = (await readMails()).length
    await setClock(page, `${addDays(futureDate(0), 10)}T12:00:00Z`)
    await mailingTab(page, 'Versturen').click()
    await page.getByRole('button', { name: 'Nu verwerken' }).click()
    await expect(page.getByText('1 mail verstuurd (naar het beheeradres, testomgeving).')).toBeVisible()
    const reminders = (await readMails()).slice(beforeReminders)
    expect(reminders.filter((mail) => mail.text.includes('Beste Dina,'))).toHaveLength(1)
    expect(reminders.filter((mail) => mail.text.includes('Beste Cees,'))).toHaveLength(0)
    await setClock(page, null)

    // Cees books anyway (his plate is on the list: approved at once) and gets the confirmation.
    const beforeCees = (await readMails()).length
    await book(browser, code, date, '10:15 tot 11:30', { Voornaam: 'Cees', Achternaam: 'Gestopt', 'E-mailadres': 'cees@voorbeeld.nl', 'Kenteken van uw nieuwe auto': 'cu333p' })
    await expect
      .poll(async () => (await readMails()).slice(beforeCees).filter((mail) => JSON.stringify(mail.to).includes('cees@voorbeeld.nl')).length)
      .toBe(1)
    const [ceesBooking] = await db.select().from(bookings).where(eq(bookings.licensePlate, 'CU333P'))
    expect(ceesBooking.status).toBe('goedgekeurd')

    // d. On the day itself: Anna is there and signs, Cees is not; Sanne finishes the day.
    await setClock(page, `${date}T09:30:00Z`)
    await trainer.clock.setFixedTime(new Date(`${date}T09:30:00Z`))
    await trainer.goto(`/portal/dag/${planning.id}`)
    await trainer.getByRole('link', { name: 'Aanwezigheid registreren van Anna Aanwezig' }).click()
    await trainer.getByRole('button', { name: 'Ja', exact: true }).click()
    await sign(trainer)
    await trainer.getByRole('button', { name: 'Handtekening opslaan' }).click()
    await expect(trainer.getByRole('listitem').filter({ hasText: 'Anna Aanwezig' }).getByText('Aanwezig', { exact: true })).toBeVisible()
    await trainer.getByRole('link', { name: 'Aanwezigheid registreren van Cees Gestopt' }).click()
    await trainer.getByRole('button', { name: 'Nee', exact: true }).click()
    await expect(trainer.getByRole('listitem').filter({ hasText: 'Cees Gestopt' }).getByText('Niet aanwezig')).toBeVisible()
    await trainer.getByRole('button', { name: 'Dag afronden' }).click()
    await trainer.getByRole('button', { name: 'Ja, dag afronden' }).click()
    await expect(trainer.getByText(/^Afgerond op .* door Sanne de Boer\.$/)).toBeVisible()

    // The report in the dashboard, with the signature, and the PDF.
    await page.goto('/beheer/presentie')
    await expect(page.getByText('1 afgeronde dag')).toBeVisible()
    const signature = page.getByRole('img', { name: 'Handtekening van Anna Aanwezig' })
    await expect(signature).toBeVisible()
    await expect.poll(() => signature.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true)
    await expect(page.getByText('Cees Gestopt')).toBeVisible()
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download PDF' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/^presentie-.*\.pdf$/)
    const pdf = await (await import('node:fs/promises')).readFile(await download.path())
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    await setClock(page, null)

    // f. Every mail to a customer is in Verzonden: the booking mails to Anna, Bert (also the
    // cancellation) and Cees, the two invitations and Dina's reminder. Not the mails to the admin or the trainer.
    await page.goto('/beheer/mailing/verzonden')
    const list = page.getByRole('list', { name: 'Verzonden mails' })
    await expect(list.getByRole('listitem')).toHaveCount(7)
    const stored = await db.select().from(sentMails)
    expect(stored.map((mail) => `${mail.kind} ${mail.recipientEmail}`).sort()).toEqual(
      [
        'bevestiging_klant anna@voorbeeld.nl',
        'bevestiging_klant bert@voorbeeld.nl',
        'annulering bert@voorbeeld.nl',
        'bevestiging_klant cees@voorbeeld.nl',
        'uitnodiging cees@voorbeeld.nl',
        'uitnodiging dina@voorbeeld.nl',
        'herinnering_1 dina@voorbeeld.nl',
      ].sort(),
    )
    // Exactly the mail that went out (here: into the outbox).
    const outbox = (await readMails()).slice(startMails)
    for (const mail of stored) {
      const match = outbox.find((item) => item.subject === mail.subject && item.html === mail.html)
      expect(match, `${mail.kind} to ${mail.recipientEmail} in the outbox`).toBeTruthy()
    }
    await page.getByLabel('Zoeken op naam, e-mail of onderwerp').fill('bert')
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await list.getByRole('listitem').filter({ hasText: 'Annulering' }).getByRole('link').click()
    await expect(page.frameLocator('iframe[title="Inhoud van de mail"]').getByText('De dealer is die dag gesloten.')).toBeVisible()
    await page.getByRole('link', { name: 'Naar boeking' }).click()
    await expect(page.getByRole('heading', { name: 'XY-987-Z', level: 1 })).toBeVisible()

    // g. The trainer portal: rights and privacy.
    // A trainer session gives no access to the dashboard.
    expect((await trainer.request.get('/api/beheer/boekingen')).status()).toBe(401)
    // Another trainer cannot open Sanne's day.
    const otherContext = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.201' } })
    const other = await otherContext.newPage()
    await loginAsTrainer(other, 'bram@voorbeeld.nl')
    expect([403, 404]).toContain((await other.request.get(`/api/portal/dagen/${planning.id}`)).status())
    await other.goto(`/portal/dag/${planning.id}`)
    await expect(other.getByText('Anna Aanwezig')).toHaveCount(0)
    await otherContext.close()
    // A wrong password does not log in.
    const loginContext = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.202' } })
    const login = await loginContext.newPage()
    await login.goto('/portal/inloggen')
    await login.getByLabel('E-mailadres').fill('sanne@voorbeeld.nl')
    await login.getByLabel('Wachtwoord').fill(`${TRAINER_PASSWORD}x`)
    await login.getByRole('button', { name: 'Inloggen' }).click()
    await expect(login.getByRole('alert')).toBeVisible()
    await expect(login.getByRole('heading', { name: /^Hoi / })).toHaveCount(0)
    await loginContext.close()
    // Eight days after the day Sanne only sees the names and the presence.
    await setClock(page, `${addDays(date, 8)}T09:30:00Z`)
    await trainer.clock.setFixedTime(new Date(`${addDays(date, 8)}T09:30:00Z`))
    await trainer.goto(`/portal/dag/${planning.id}`)
    await expect(trainer.getByText('Je ziet alleen nog de namen en de aanwezigheid van de klanten.')).toBeVisible()
    await expect(trainer.getByText('Anna Aanwezig')).toBeVisible()
    await expect(trainer.getByText('AB-123-C')).toHaveCount(0)
    await expect(trainer.getByText('anna@voorbeeld.nl')).toHaveCount(0)
    await trainerContext.close()
  } finally {
    await setClock(page, null)
  }
})
