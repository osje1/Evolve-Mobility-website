// Mailing API. Dashboard routes live under /api/beheer/mailing (session and origin check in server/app.js);
// the public routes (unsubscribe, cron, webhook) under /api/mailing.
import { asc, eq } from 'drizzle-orm'
import { timingSafeEqual } from 'node:crypto'
import { fileResponse, HttpError, json, notFound, readJson } from '../http.js'
import { brands, dealerBrands, dealers } from '../db/schema.js'
import { fieldErrors } from '../../shared/validation.js'
import { MAILING_STEPS } from '../../shared/config.js'
import { todayInAmsterdam } from '../../shared/time.js'
import { loadSettings, MailingError } from '../mailing/common.js'
import { isProduction, processingAllowed } from '../mailing/delivery.js'
import {
  createCustomer,
  deleteCustomer,
  deleteCustomers,
  deletedCount,
  deleteList,
  exportCustomersCsv,
  getCustomer,
  importCustomers,
  listCustomers,
  listDeletedCustomers,
  listNames,
  previewImport,
  purgeCustomers,
  purgeDeletedCustomers,
  rdwForPlates,
  readCustomerFilters,
  refreshRdw,
  restoreCustomers,
  resumeCustomer,
  statusCounts,
  stopCustomer,
  updateCustomer,
} from '../mailing/customers.js'
import { processDueMailings, sentToday } from '../mailing/process.js'
import { exportLogCsv, queueInvitations, sendLog, sendPreview, sendSelectionTest } from '../mailing/sending.js'
import { getSettings, setPaused, updateSettings } from '../mailing/settings.js'
import { getTemplate, previewValues, resetTemplate, saveTemplate, sendTemplateTest, templateMatrix } from '../mailing/templates.js'
import { previewMailingCleanup, runMailingCleanup } from '../mailing/cleanup.js'
import { unsubscribeByToken, unsubscribeStatus } from '../mailing/unsubscribe.js'
import { handleWebhookEvent, verifyWebhook } from '../mailing/webhook.js'
import {
  customerSchema,
  idsSchema,
  importPreviewSchema,
  importSchema,
  listNameSchema,
  monthsSchema,
  pauseSchema,
  plateListSchema,
  selectionSchema,
  settingsSchema,
  templateSchema,
} from '../mailing/schemas.js'

// Time budgets for one processing run. Vercel allows the function 60 seconds (vercel.json).
const BUDGET_CRON_MS = 45000
const BUDGET_BUTTON_MS = 20000

async function parse(schema, request, options) {
  const result = schema.safeParse(await readJson(request, options))
  if (!result.success) {
    throw new HttpError(422, { error: 'validation', message: 'Controleer de gemarkeerde velden.', fields: fieldErrors(result.error) })
  }
  return result.data
}

function toId(value) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw new HttpError(404, { error: 'not_found', message: 'Niet gevonden.' })
  return id
}

// "standaard" or a brand id, and a known step.
function templateKey(brand, step) {
  if (!MAILING_STEPS.includes(step)) throw new HttpError(404, { error: 'not_found', message: 'Niet gevonden.' })
  return { brandId: brand === 'standaard' ? null : toId(brand), step }
}

function handled(handler) {
  return async (args) => {
    try {
      return await handler(args)
    } catch (error) {
      if (error instanceof MailingError) return json(error.status, { error: error.code, message: error.message, ...error.extra })
      throw error
    }
  }
}

const route = (method, pattern, handler, extra = {}) => ({ method, pattern, handler: handled(handler), ...extra })
const orNotFound = (value) => (value ? json(200, value) : notFound())

async function dealerOptions(db) {
  const rows = await db.select({ id: dealers.id, name: dealers.name, active: dealers.active }).from(dealers).orderBy(asc(dealers.name))
  const links = await db
    .select({ dealerId: dealerBrands.dealerId, id: brands.id, name: brands.name })
    .from(dealerBrands)
    .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
    .orderBy(asc(brands.name))
  return rows.map((dealer) => ({ ...dealer, brands: links.filter((link) => link.dealerId === dealer.id).map(({ id, name }) => ({ id, name })) }))
}

const P = '\\/api\\/beheer\\/mailing'
const re = (path) => new RegExp(`^${P}${path}$`)

export const mailingAdminRoutes = [
  route('GET', re('\\/overzicht'), async ({ db, ctx }) => {
    const settings = await loadSettings(db)
    await purgeDeletedCustomers(db, ctx.now())
    return json(200, {
      counts: await statusCounts(db),
      deletedCount: await deletedCount(db),
      paused: settings.paused,
      dailyLimit: settings.dailyLimit,
      usedToday: await sentToday(db, todayInAmsterdam(ctx.now())),
      production: isProduction(),
      processingAllowed: processingAllowed(),
      dealers: await dealerOptions(db),
      brands: await db.select({ id: brands.id, name: brands.name, active: brands.active }).from(brands).orderBy(asc(brands.name)),
    })
  }),

  // Klanten
  route('GET', re('\\/klanten'), async ({ db, url }) => json(200, await listCustomers(db, readCustomerFilters(url)))),
  route('GET', re('\\/klanten\\.csv'), async ({ db, url }) =>
    fileResponse(await exportCustomersCsv(db, readCustomerFilters(url)), { contentType: 'text/csv; charset=utf-8', filename: 'mailing-klanten.csv' }),
  ),
  route('POST', re('\\/klanten'), async ({ db, request, ctx }) => json(201, await createCustomer(db, await parse(customerSchema, request), ctx.now()))),
  route('GET', re('\\/klanten\\/(\\d+)'), async ({ db, params: [id] }) => orNotFound(await getCustomer(db, toId(id)))),
  route('PUT', re('\\/klanten\\/(\\d+)'), async ({ db, request, params: [id], ctx }) =>
    orNotFound(await updateCustomer(db, toId(id), await parse(customerSchema, request), ctx.now())),
  ),
  route('DELETE', re('\\/klanten\\/(\\d+)'), async ({ db, params: [id], ctx }) => ((await deleteCustomer(db, toId(id), ctx.now())) ? json(200, { deleted: true }) : notFound())),
  route('POST', re('\\/klanten\\/verwijderen'), async ({ db, request, ctx }) => json(200, await deleteCustomers(db, (await parse(idsSchema, request)).ids, ctx.now()))),
  route('GET', re('\\/verwijderd'), async ({ db, ctx }) => json(200, await listDeletedCustomers(db, ctx.now()))),
  route('POST', re('\\/verwijderd\\/definitief'), async ({ db, request }) => json(200, await purgeCustomers(db, (await parse(idsSchema, request)).ids))),
  route('POST', re('\\/verwijderd\\/terugzetten'), async ({ db, request, ctx }) => json(200, await restoreCustomers(db, (await parse(idsSchema, request)).ids, ctx.now()))),
  route('POST', re('\\/klanten\\/(\\d+)\\/stoppen'), async ({ db, params: [id], ctx }) => orNotFound(await stopCustomer(db, toId(id), ctx.now()))),
  route('POST', re('\\/klanten\\/(\\d+)\\/hervatten'), async ({ db, params: [id], ctx }) => orNotFound(await resumeCustomer(db, toId(id), ctx.now()))),
  route('POST', re('\\/klanten\\/(\\d+)\\/rdw'), async ({ db, params: [id], ctx }) => orNotFound(await refreshRdw(db, toId(id), ctx.now()))),
  route('POST', re('\\/rdw'), async ({ db, request }) => json(200, { results: await rdwForPlates(db, (await parse(plateListSchema, request)).kentekens) })),
  route('GET', re('\\/lijsten'), async ({ db }) => json(200, { lists: await listNames(db) })),
  route('POST', re('\\/lijsten\\/verwijderen'), async ({ db, request }) => json(200, await deleteList(db, (await parse(listNameSchema, request)).lijst))),

  // Importeren
  route('POST', re('\\/import\\/voorbeeld'), async ({ db, request }) => {
    const input = await parse(importPreviewSchema, request, { maxBytes: 310000 })
    return json(200, await previewImport(db, { text: input.tekst, dealerId: input.dealerId }))
  }),
  route('POST', re('\\/import'), async ({ db, request, ctx }) => json(200, await importCustomers(db, await parse(importSchema, request, { maxBytes: 600000 }), ctx.now()))),

  // Versturen en verwerken
  route('POST', re('\\/verzenden\\/voorbeeld'), async ({ db, request, ctx }) => json(200, await sendPreview(db, await parse(selectionSchema, request), ctx.now()))),
  route('POST', re('\\/verzenden\\/test'), async ({ db, request }) => json(200, await sendSelectionTest(db, await parse(selectionSchema, request)))),
  route('POST', re('\\/verzenden'), async ({ db, request, ctx }) => {
    const now = ctx.now()
    const { queued, preview } = await queueInvitations(db, await parse(selectionSchema, request), now)
    const run = queued > 0 ? await processDueMailings(db, { now, budgetMs: BUDGET_BUTTON_MS, trigger: 'verzenden' }) : null
    return json(200, { queued, skipped: preview.skipped, run })
  }),
  route('POST', re('\\/verwerken'), async ({ db, ctx }) => json(200, await processDueMailings(db, { now: ctx.now(), budgetMs: BUDGET_BUTTON_MS, trigger: 'handmatig' }))),
  route('POST', re('\\/noodrem'), async ({ db, request, ctx }) => json(200, await setPaused(db, (await parse(pauseSchema, request)).gepauzeerd, ctx.now()))),

  // Templates
  route('GET', re('\\/templates'), async ({ db }) => json(200, await templateMatrix(db))),
  route('GET', re('\\/templates\\/(standaard|\\d+)\\/([a-z_0-9]+)'), async ({ db, params: [brand, step] }) => {
    const { brandId } = templateKey(brand, step)
    return json(200, { ...(await getTemplate(db, brandId, step)), example: await previewValues(db, brandId) })
  }),
  route('PUT', re('\\/templates\\/(standaard|\\d+)\\/([a-z_0-9]+)'), async ({ db, request, params: [brand, step], ctx }) => {
    const { brandId } = templateKey(brand, step)
    return json(200, await saveTemplate(db, brandId, step, await parse(templateSchema, request), ctx.now()))
  }),
  route('DELETE', re('\\/templates\\/(standaard|\\d+)\\/([a-z_0-9]+)'), async ({ db, params: [brand, step] }) => {
    const { brandId } = templateKey(brand, step)
    return json(200, await resetTemplate(db, brandId, step))
  }),
  route('POST', re('\\/templates\\/(standaard|\\d+)\\/([a-z_0-9]+)\\/test'), async ({ db, request, params: [brand, step] }) => {
    const { brandId } = templateKey(brand, step)
    return json(200, await sendTemplateTest(db, brandId, await parse(templateSchema, request)))
  }),

  // Instellingen
  route('GET', re('\\/instellingen'), async ({ db }) => json(200, await getSettings(db))),
  route('PUT', re('\\/instellingen'), async ({ db, request, ctx }) => json(200, await updateSettings(db, await parse(settingsSchema, request), ctx.now()))),

  // Verzendlog
  route('GET', re('\\/log'), async ({ db, url }) => {
    const status = url.searchParams.get('status')
    return json(200, { sends: await sendLog(db, { status: ['bezig', 'verzonden', 'mislukt', 'onbekend'].includes(status) ? status : null }) })
  }),
  route('GET', re('\\/log\\.csv'), async ({ db }) => fileResponse(await exportLogCsv(db), { contentType: 'text/csv; charset=utf-8', filename: 'mailing-verzendlog.csv' })),

  // Opruimen
  route('GET', re('\\/opruimen'), async ({ db, url, ctx }) => {
    const settings = await loadSettings(db)
    const parsed = monthsSchema.safeParse({ maanden: url.searchParams.get('maanden') ?? settings.cleanupMonths })
    if (!parsed.success) return json(422, { error: 'validation', message: 'Kies een aantal maanden tussen 1 en 120.' })
    return json(200, await previewMailingCleanup(db, parsed.data.maanden, ctx.now()))
  }),
  route('POST', re('\\/opruimen'), async ({ db, request, ctx }) => json(200, await runMailingCleanup(db, (await parse(monthsSchema, request)).maanden, ctx.now()))),
]

function bearerMatches(request, secret) {
  if (!secret) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export const mailingPublicRoutes = [
  // Unsubscribe page: GET only reports the state, it never unsubscribes (mail scanners open links).
  route('GET', /^\/api\/mailing\/afmelden\/([A-Za-z0-9_.-]+)$/, async ({ db, params: [token] }) => {
    const status = await unsubscribeStatus(db, token)
    return status.valid ? json(200, status) : notFound()
  }),
  // The button on the page (JSON) and the one click header of mail programs (form encoded body).
  route('POST', /^\/api\/mailing\/afmelden\/([A-Za-z0-9_.-]+)$/, async ({ db, params: [token], ctx }) => {
    const result = await unsubscribeByToken(db, token, ctx.now())
    return result ? json(200, result) : notFound()
  }),
  // Vercel Cron (once a day on Hobby). Refused without CRON_SECRET or with a wrong one.
  route('GET', /^\/api\/mailing\/cron$/, async ({ db, request, ctx }) => {
    if (!bearerMatches(request, process.env.CRON_SECRET)) return json(401, { error: 'unauthorized', message: 'Niet toegestaan.' })
    const purged = await purgeDeletedCustomers(db, ctx.now())
    return json(200, { ...(await processDueMailings(db, { now: ctx.now(), budgetMs: BUDGET_CRON_MS, trigger: 'cron' })), purged: purged.count })
  }),
  route('POST', /^\/api\/mailing\/webhook\/resend$/, async ({ db, request, ctx }) => {
    const body = await request.text()
    if (body.length > 100000 || !verifyWebhook(process.env.RESEND_WEBHOOK_SECRET, request.headers, body, ctx.now())) {
      return json(401, { error: 'unauthorized', message: 'Ongeldige handtekening.' })
    }
    let event
    try {
      event = JSON.parse(body)
    } catch {
      return json(400, { error: 'invalid_json', message: 'De aanvraag kon niet worden gelezen.' })
    }
    return json(200, await handleWebhookEvent(db, event, ctx.now()))
  }),
]
