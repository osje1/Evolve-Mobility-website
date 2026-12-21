// Dashboard API. Every route here requires a session (enforced in server/app.js).
import { fileResponse, json, notFound, readJson, HttpError } from '../http.js'
import { fieldErrors } from '../../shared/validation.js'
import { isValidDate } from '../../shared/time.js'
import { DEFAULT_CLEANUP_MONTHS } from '../../shared/config.js'
import {
  AdminError,
  changeStatus,
  dayPlan,
  exportCsv,
  getBooking,
  listBookings,
  pendingReview,
  readFilters,
  resendMail,
  updateNote,
} from '../services/admin/bookings.js'
import { createDays, deleteDay, getDayInfo, monthAvailability, saveDay } from '../services/admin/availability.js'
import { createBrand, createDealer, createLocation, listBrands, listDealers, renewDealerCode, updateBrand, updateDealer, updateLocation } from '../services/admin/dealers.js'
import { previewCleanup, runCleanup } from '../services/admin/cleanup.js'
import { homeOverview } from '../services/admin/home.js'
import { AddressError, lookupAddress } from '../services/address.js'
import { enrichBookingVehicle } from '../services/vehicle.js'
import {
  availabilitySchema,
  brandSchema,
  bulkAvailabilitySchema,
  cleanupSchema,
  dealerSchema,
  explanationSchema,
  locationSchema,
  mailTypeSchema,
  newDealerSchema,
  noteSchema,
} from '../services/admin/schemas.js'

async function parse(schema, request) {
  const result = schema.safeParse(await readJson(request))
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

function toDate(value) {
  if (!isValidDate(value)) throw new HttpError(404, { error: 'not_found', message: 'Niet gevonden.' })
  return value
}

// Turns AdminError into a JSON response.
function handled(handler) {
  return async (args) => {
    try {
      return await handler(args)
    } catch (error) {
      if (error instanceof AdminError) return json(error.status, { error: error.code, message: error.message })
      throw error
    }
  }
}

const route = (method, pattern, handler) => ({ method, pattern, handler: handled(handler) })

export const adminRoutes = [
  // Home
  route('GET', /^\/api\/beheer\/home$/, async ({ db, ctx }) => json(200, await homeOverview(db, ctx.now()))),

  // Te controleren
  route('GET', /^\/api\/beheer\/te-controleren$/, async ({ db }) => json(200, await pendingReview(db))),

  // Beschikbaarheid
  route('GET', /^\/api\/beheer\/beschikbaarheid$/, async ({ db, url, ctx }) => json(200, await monthAvailability(db, url.searchParams.get('maand'), ctx.now()))),
  route('POST', /^\/api\/beheer\/beschikbaarheid\/meerdere$/, async ({ db, request, ctx }) => {
    const input = await parse(bulkAvailabilitySchema, request)
    return json(200, await createDays(db, input, ctx.now()))
  }),
  route('GET', /^\/api\/beheer\/beschikbaarheid\/([^/]+)$/, async ({ db, params: [date] }) => {
    const day = await getDayInfo(db, toDate(date))
    return day ? json(200, day) : notFound()
  }),
  route('PUT', /^\/api\/beheer\/beschikbaarheid\/([^/]+)$/, async ({ db, request, params: [date], ctx }) => {
    const input = await parse(availabilitySchema, request)
    return json(200, await saveDay(db, toDate(date), input, ctx.now()))
  }),
  route('DELETE', /^\/api\/beheer\/beschikbaarheid\/([^/]+)$/, async ({ db, params: [date] }) => json(200, await deleteDay(db, toDate(date)))),

  // Boekingen
  route('GET', /^\/api\/beheer\/boekingen$/, async ({ db, url }) => json(200, await listBookings(db, readFilters(url)))),
  route('GET', /^\/api\/beheer\/boekingen\/(\d+)$/, async ({ db, params: [id] }) => {
    const booking = await getBooking(db, toId(id))
    return booking ? json(200, booking) : notFound()
  }),
  route('PATCH', /^\/api\/beheer\/boekingen\/(\d+)$/, async ({ db, request, params: [id] }) => {
    const input = await parse(noteSchema, request)
    return json(200, await updateNote(db, toId(id), input.interneNotitie))
  }),
  route('POST', /^\/api\/beheer\/boekingen\/(\d+)\/goedkeuren$/, async ({ db, params: [id], ctx }) =>
    json(200, await changeStatus(db, toId(id), 'approve', { now: ctx.now() })),
  ),
  route('POST', /^\/api\/beheer\/boekingen\/(\d+)\/afwijzen$/, async ({ db, request, params: [id], ctx }) => {
    const input = await parse(explanationSchema, request)
    return json(200, await changeStatus(db, toId(id), 'reject', { explanation: input.toelichting, now: ctx.now() }))
  }),
  route('POST', /^\/api\/beheer\/boekingen\/(\d+)\/annuleren$/, async ({ db, request, params: [id], ctx }) => {
    const input = await parse(explanationSchema, request)
    return json(200, await changeStatus(db, toId(id), 'cancel', { explanation: input.toelichting, now: ctx.now() }))
  }),
  route('POST', /^\/api\/beheer\/boekingen\/(\d+)\/rdw$/, async ({ db, params: [id] }) => {
    const bookingId = toId(id)
    if (!(await getBooking(db, bookingId))) return notFound()
    await enrichBookingVehicle(db, bookingId)
    return json(200, await getBooking(db, bookingId))
  }),
  route('POST', /^\/api\/beheer\/boekingen\/(\d+)\/mail-opnieuw$/, async ({ db, request, params: [id], ctx }) => {
    const input = await parse(mailTypeSchema, request)
    return json(200, await resendMail(db, toId(id), input.type, { now: ctx.now() }))
  }),

  // Export en dagplanning
  route('GET', /^\/api\/beheer\/export\.csv$/, async ({ db, url }) => {
    const filters = readFilters(url)
    const name = filters.datum ? `boekingen-${filters.datum}` : filters.dealer ? `boekingen-dealer-${Number(filters.dealer) || 0}` : 'boekingen'
    return fileResponse(await exportCsv(db, filters), { contentType: 'text/csv; charset=utf-8', filename: `${name}.csv` })
  }),
  route('GET', /^\/api\/beheer\/dagplanning\/([^/]+)$/, async ({ db, params: [date] }) => {
    const plan = await dayPlan(db, toDate(date))
    const day = await getDayInfo(db, date)
    return json(200, { ...plan, location: day?.location ?? plan.location, dealer: day?.dealer ?? null })
  }),

  // Dealers, vestigingen en merken
  route('GET', /^\/api\/beheer\/dealers$/, async ({ db }) => json(200, { dealers: await listDealers(db), brands: await listBrands(db) })),
  route('POST', /^\/api\/beheer\/dealers$/, async ({ db, request }) => json(201, await createDealer(db, await parse(newDealerSchema, request)))),
  route('PATCH', /^\/api\/beheer\/dealers\/(\d+)$/, async ({ db, request, params: [id] }) =>
    json(200, await updateDealer(db, toId(id), await parse(dealerSchema, request))),
  ),
  route('POST', /^\/api\/beheer\/dealers\/(\d+)\/code-vernieuwen$/, async ({ db, params: [id] }) => json(200, await renewDealerCode(db, toId(id)))),
  route('POST', /^\/api\/beheer\/dealers\/(\d+)\/vestigingen$/, async ({ db, request, params: [id] }) =>
    json(201, await createLocation(db, toId(id), await parse(locationSchema, request))),
  ),
  route('PATCH', /^\/api\/beheer\/vestigingen\/(\d+)$/, async ({ db, request, params: [id] }) =>
    json(200, await updateLocation(db, toId(id), await parse(locationSchema, request))),
  ),
  route('GET', /^\/api\/beheer\/merken$/, async ({ db }) => json(200, { brands: await listBrands(db) })),
  route('POST', /^\/api\/beheer\/merken$/, async ({ db, request }) => json(201, await createBrand(db, await parse(brandSchema, request)))),
  route('PATCH', /^\/api\/beheer\/merken\/(\d+)$/, async ({ db, request, params: [id] }) =>
    json(200, await updateBrand(db, toId(id), await parse(brandSchema, request))),
  ),

  // Adres opzoeken op postcode en huisnummer
  route('GET', /^\/api\/beheer\/adres$/, async ({ url }) => {
    try {
      const address = await lookupAddress({
        postcode: url.searchParams.get('postcode'),
        huisnummer: url.searchParams.get('huisnummer'),
        toevoeging: url.searchParams.get('toevoeging'),
      })
      return json(200, address)
    } catch (error) {
      if (error instanceof AddressError) return json(error.status, { error: error.code, message: error.message })
      throw error
    }
  }),

  // Opruimen
  route('GET', /^\/api\/beheer\/opruimen$/, async ({ db, url, ctx }) => {
    const parsed = cleanupSchema.safeParse({ maanden: url.searchParams.get('maanden') ?? DEFAULT_CLEANUP_MONTHS })
    if (!parsed.success) return json(422, { error: 'validation', message: 'Kies een aantal maanden tussen 1 en 120.' })
    return json(200, await previewCleanup(db, parsed.data.maanden, ctx.now()))
  }),
  route('POST', /^\/api\/beheer\/opruimen$/, async ({ db, request, ctx }) => {
    const input = await parse(cleanupSchema, request)
    const { ids, ...result } = await runCleanup(db, input.maanden, ctx.now())
    return json(200, result)
  }),
]
