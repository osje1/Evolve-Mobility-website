// Dashboard API about contractors (/api/beheer/opdrachtnemers). Requires the dashboard session like every
// other /api/beheer route (enforced in server/app.js).
import { eq } from 'drizzle-orm'
import { HttpError, json, notFound } from '../http.js'
import { bookings } from '../db/schema.js'
import { blockContractor, createInvite, listOpenInvites, revokeInvite, unblockContractor } from '../portal/auth.js'
import { failedNotices, feeOverview, getContractor, listContractors, updateContractor } from '../portal/contractors.js'
import { retryFailedNotices } from '../portal/notices.js'
import { currentMonth } from '../portal/fees.js'
import { addLocationSchema, adminPresenceSchema, confirmSchema, presenceFilterSchema, contractorUpdateSchema, inviteSchema, monthQuery, planSchema, planningUpdateSchema } from '../portal/schemas.js'
import { addLocation, cancelLocationDay, cancelPlanning, confirmDay, dayView, planPerson, removeLocation, updatePlanning } from '../portal/planning.js'
import { saveLocationDay } from '../services/admin/availability.js'
import { finalizeDay, markPdfDownloaded, presenceReport, registerPresence, reopenDay, signatureOf, signaturesOf, undownloadedBefore } from '../portal/presence.js'
import { presencePdf, presencePdfName } from '../portal/presencePdf.js'
import { locationsByDealer } from '../services/admin/availability.js'
import { cleanupCutoff } from '../services/admin/cleanup.js'
import { cleanupSchema, explanationSchema } from '../services/admin/schemas.js'
import { fieldErrors } from '../../shared/validation.js'
import { todayInAmsterdam } from '../../shared/time.js'
import { OWNER_NAME } from '../../shared/portal.js'
import { monthRange } from '../portal/contractors.js'
import { availabilitySchema } from '../services/admin/schemas.js'
import { handled, parseBody, toDate, toId } from './portalCommon.js'

// Filters from the address; without a period: the current month.
function readPresenceFilters(url, now) {
  const raw = Object.fromEntries([...url.searchParams].filter(([, value]) => value !== ''))
  const parsed = presenceFilterSchema.safeParse(raw)
  if (!parsed.success) throw new HttpError(422, { error: 'validation', message: 'Controleer de filters.', fields: fieldErrors(parsed.error) })
  const { first, last } = monthRange(todayInAmsterdam(now).slice(0, 7))
  const from = parsed.data.van ?? (parsed.data.tot ? null : first)
  const to = parsed.data.tot ?? (parsed.data.van ? null : last)
  return { from, to, dealerId: parsed.data.dealer ?? null, locationId: parsed.data.vestiging ?? null, trainer: parsed.data.opdrachtnemer ?? null }
}

async function bookingDate(db, id) {
  const [row] = await db.select({ date: bookings.date }).from(bookings).where(eq(bookings.id, id))
  return row.date
}

const locationSettingsSchema = availabilitySchema.omit({ vestigingId: true })

const route = (method, pattern, handler) => ({ method, pattern, handler: handled(handler) })

export const portalAdminRoutes = [
  route('GET', /^\/api\/beheer\/opdrachtnemers$/, async ({ db, ctx }) =>
    json(200, { contractors: await listContractors(db), invites: await listOpenInvites(db, ctx.now()) }),
  ),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/uitnodigingen$/, async ({ db, request, ctx }) => {
    const input = await parseBody(inviteSchema, request)
    return json(201, await createInvite(db, { note: input.notitie }, ctx.now()))
  }),
  route('DELETE', /^\/api\/beheer\/opdrachtnemers\/uitnodigingen\/(\d+)$/, async ({ db, params: [id], ctx }) =>
    (await revokeInvite(db, toId(id), ctx.now())) ? json(200, { ok: true }) : notFound(),
  ),
  route('GET', /^\/api\/beheer\/opdrachtnemers\/(\d+)$/, async ({ db, params: [id] }) => {
    const contractor = await getContractor(db, toId(id))
    return contractor ? json(200, contractor) : notFound()
  }),
  route('PATCH', /^\/api\/beheer\/opdrachtnemers\/(\d+)$/, async ({ db, request, params: [id], ctx }) => {
    const contractor = await updateContractor(db, toId(id), await parseBody(contractorUpdateSchema, request), ctx.now())
    return contractor ? json(200, contractor) : notFound()
  }),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/(\d+)\/blokkeren$/, async ({ db, params: [id], ctx }) => {
    if (!(await blockContractor(db, toId(id), ctx.now()))) return notFound()
    return json(200, await getContractor(db, toId(id)))
  }),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/(\d+)\/deblokkeren$/, async ({ db, params: [id], ctx }) => {
    if (!(await unblockContractor(db, toId(id), ctx.now()))) return notFound()
    return json(200, await getContractor(db, toId(id)))
  }),

  // Planning mails that did not go out (for example the daily limit of the mail service): shown on Home.
  route('GET', /^\/api\/beheer\/planning-meldingen$/, async ({ db, ctx }) => json(200, await failedNotices(db, ctx.now()))),
  route('POST', /^\/api\/beheer\/planning-meldingen\/opnieuw$/, async ({ db, ctx }) => {
    const result = await retryFailedNotices(db, ctx.now())
    return json(200, { ...result, ...(await failedNotices(db, ctx.now())) })
  }),

  // Presence in the day view: Oscar can register and change everything, also after "Dag afronden".
  route('POST', /^\/api\/beheer\/presentie\/(\d+)$/, async ({ db, request, ctx, params: [id] }) => {
    const input = await parseBody(adminPresenceSchema, request, { maxBytes: 600 * 1024 })
    const date = await registerPresence(db, { owner: true }, toId(id), input, ctx.now()).then(() => bookingDate(db, toId(id)))
    return json(200, await dayView(db, date, ctx.now()))
  }),
  route('GET', /^\/api\/beheer\/presentie\/(\d+)\/handtekening$/, async ({ db, params: [id] }) => {
    const png = await signatureOf(db, toId(id))
    if (!png) return notFound()
    return new Response(png, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
  }),
  // Signatures of several bookings at once (one day of the presence report): { signatures: { id: dataUrl } }.
  route('GET', /^\/api\/beheer\/presentie\/handtekeningen$/, async ({ db, url }) => {
    const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0 && id <= 2147483647))].slice(0, 200)
    return json(200, { signatures: await signaturesOf(db, ids) })
  }),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)\/afronden$/, async ({ db, params: [date, locationId], ctx }) => {
    await finalizeDay(db, { owner: true }, toDate(date), toId(locationId), ctx.now())
    return json(200, await dayView(db, toDate(date), ctx.now()))
  }),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)\/heropenen$/, async ({ db, params: [date, locationId], ctx }) => {
    await reopenDay(db, toDate(date), toId(locationId))
    return json(200, await dayView(db, toDate(date), ctx.now()))
  }),

  // Presence reports of finished days, filtered on period, dealer, location and trainer; and the PDF.
  route('GET', /^\/api\/beheer\/presentie$/, async ({ db, url, ctx }) => {
    const filters = readPresenceFilters(url, ctx.now())
    // Without the signatures themselves: the page fetches those per day (signatures endpoint below).
    const [days, dealerRows, contractorRows] = await Promise.all([presenceReport(db, filters, { withSignatures: false }), locationsByDealer(db), listContractors(db)])
    const dealers = dealerRows.map((dealer) => ({ id: dealer.id, name: dealer.name, locations: dealer.locations.map(({ id, name, city }) => ({ id, name, city })) }))
    const trainers = contractorRows.filter((item) => item.letter).map(({ id, name, letter }) => ({ id, name, letter }))
    return json(200, {
      filters,
      dealers,
      trainers: [{ id: 'eigenaar', name: OWNER_NAME, letter: null }, ...trainers],
      present: days.reduce((sum, day) => sum + day.present, 0),
      days,
    })
  }),
  route('GET', /^\/api\/beheer\/presentie\.pdf$/, async ({ db, url, ctx }) => {
    const filters = readPresenceFilters(url, ctx.now())
    const days = await presenceReport(db, filters)
    const dealerName = filters.dealerId ? (days[0]?.dealer.name ?? (await locationsByDealer(db)).find((dealer) => dealer.id === filters.dealerId)?.name) : null
    const pdf = await presencePdf(days, { from: filters.from, to: filters.to, dealerName }, ctx.now())
    await markPdfDownloaded(db, days, ctx.now())
    return new Response(pdf, {
      status: 200,
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${presencePdfName(filters)}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }),
  // For "Opruimen": finished days before the cutoff whose presence PDF was never downloaded.
  route('GET', /^\/api\/beheer\/presentie\/opruimen$/, async ({ db, url, ctx }) => {
    const parsed = cleanupSchema.safeParse({ maanden: url.searchParams.get('maanden') ?? '' })
    if (!parsed.success) return json(422, { error: 'validation', message: 'Kies een aantal maanden tussen 1 en 120.' })
    const cutoff = cleanupCutoff(parsed.data.maanden, ctx.now())
    return json(200, { cutoff, undownloaded: await undownloadedBefore(db, cutoff) })
  }),

  // Fees per contractor per month, to check their invoices. Filter on month and (optionally) one contractor.
  route('GET', /^\/api\/beheer\/vergoedingen$/, async ({ db, url, ctx }) => {
    const month = url.searchParams.get('maand') ?? currentMonth(ctx.now())
    if (!monthQuery.test(month)) throw new HttpError(422, { error: 'validation', message: 'Kies een maand.' })
    const contractorParam = url.searchParams.get('opdrachtnemer')
    const contractorId = contractorParam ? toId(contractorParam) : null
    const contractors = (await listContractors(db)).filter((item) => item.letter).map(({ id, name, letter, kind, status }) => ({ id, name, letter, kind, status }))
    return json(200, { ...(await feeOverview(db, { month, contractorId })), contractorId, contractors })
  }),

  // Day view in the agenda: locations of a day, planning people, fees, confirming.
  route('GET', /^\/api\/beheer\/dag\/([^/]+)$/, async ({ db, params: [date], ctx }) => json(200, await dayView(db, toDate(date), ctx.now()))),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/locaties$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await addLocation(db, toDate(date), await parseBody(addLocationSchema, request), ctx.now())),
  ),
  route('PUT', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)$/, async ({ db, request, params: [date, locationId], ctx }) => {
    await saveLocationDay(db, toDate(date), toId(locationId), await parseBody(locationSettingsSchema, request), ctx.now())
    return json(200, await dayView(db, date, ctx.now()))
  }),
  route('DELETE', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)$/, async ({ db, params: [date, locationId], ctx }) =>
    json(200, await removeLocation(db, toDate(date), toId(locationId), ctx.now())),
  ),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)\/annuleren$/, async ({ db, request, params: [date, locationId], ctx }) => {
    const input = await parseBody(explanationSchema, request)
    return json(200, await cancelLocationDay(db, toDate(date), toId(locationId), { explanation: input.toelichting }, ctx.now()))
  }),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/planningen$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await planPerson(db, toDate(date), await parseBody(planSchema, request), ctx.now())),
  ),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/bevestigen$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await confirmDay(db, toDate(date), await parseBody(confirmSchema, request), ctx.now())),
  ),
  route('PATCH', /^\/api\/beheer\/planningen\/(\d+)$/, async ({ db, request, params: [id], ctx }) =>
    json(200, await updatePlanning(db, toId(id), await parseBody(planningUpdateSchema, request), ctx.now())),
  ),
  route('DELETE', /^\/api\/beheer\/planningen\/(\d+)$/, async ({ db, params: [id], ctx }) => json(200, await cancelPlanning(db, toId(id), ctx.now()))),
]
