// Public API for the customer pages. Every route checks the access code on the server.
import { json, notFound, readJson, clientIp } from '../http.js'
import { RATE_LIMITS } from '../../shared/config.js'
import { bookingRequestSchema, fieldErrors } from '../../shared/validation.js'
import { isValidDate } from '../../shared/time.js'
import { hitRateLimit, rateLimitKey } from '../lib/ratelimit.js'
import { BookingError, activeBrandsForDealer, createBooking, findDealerByCode, getCalendar, getDay } from '../services/publicBooking.js'
import { AddressError, lookupAddress } from '../services/address.js'
import { VehicleError, lookupVehicle } from '../services/vehicle.js'
import { vehicleDisplay } from '../../shared/vehicle.js'

const HONEYPOT_FIELD = 'website'

export const publicRoutes = [
  {
    // Used by the local test setup to see that the server is up. Touches no data.
    method: 'GET',
    pattern: /^\/api\/gezondheid$/,
    handler: async () => json(200, { ok: true }),
  },
  {
    method: 'GET',
    pattern: /^\/api\/boeken\/([^/]+)$/,
    async handler({ db, params: [code], ctx }) {
      const dealer = await findDealerByCode(db, code)
      if (!dealer) return notFound()
      return json(200, await getCalendar(db, dealer, ctx.now()))
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/boeken\/([^/]+)\/dagen\/([^/]+)$/,
    async handler({ db, params: [code, date], ctx }) {
      const dealer = await findDealerByCode(db, code)
      if (!dealer || !isValidDate(date)) return notFound()
      const day = await getDay(db, dealer, date, ctx.now())
      return day ? json(200, day) : notFound()
    },
  },
  {
    // Address by postal code and house number, to help the customer fill in the form.
    method: 'GET',
    pattern: /^\/api\/boeken\/([^/]+)\/adres$/,
    async handler({ db, params: [code], url, request, ctx }) {
      const dealer = await findDealerByCode(db, code)
      if (!dealer) return notFound()
      const limit = await hitRateLimit(db, rateLimitKey('opzoeken', clientIp(request)), RATE_LIMITS.lookupPerIp, ctx.now())
      if (!limit.allowed) return json(200, { status: 'niet_bereikbaar' })
      try {
        const address = await lookupAddress({
          postcode: url.searchParams.get('postcode'),
          huisnummer: url.searchParams.get('huisnummer'),
          toevoeging: url.searchParams.get('toevoeging'),
        })
        return json(200, { status: 'gevonden', ...address })
      } catch (error) {
        if (!(error instanceof AddressError)) throw error
        if (error.status === 422) return json(422, { error: error.code, message: error.message })
        // Not found or service down: the customer simply fills in street and city.
        return json(200, { status: error.status === 404 ? 'niet_gevonden' : 'niet_bereikbaar' })
      }
    },
  },
  {
    // Brand, model and colour of a license plate (RDW). The fuel type is not shown to customers.
    method: 'GET',
    pattern: /^\/api\/boeken\/([^/]+)\/voertuig$/,
    async handler({ db, params: [code], url, request, ctx }) {
      const dealer = await findDealerByCode(db, code)
      if (!dealer) return notFound()
      const limit = await hitRateLimit(db, rateLimitKey('opzoeken', clientIp(request)), RATE_LIMITS.lookupPerIp, ctx.now())
      if (!limit.allowed) return json(200, { status: 'niet_bereikbaar' })
      try {
        const vehicle = await lookupVehicle(url.searchParams.get('kenteken'))
        if (vehicle.status !== 'gevonden') return json(200, { status: vehicle.status })
        const display = vehicleDisplay(vehicle, await activeBrandsForDealer(db, dealer.id))
        return json(200, { status: 'gevonden', brand: display.brand, model: display.model, brandId: display.brandId, color: vehicle.color })
      } catch (error) {
        if (!(error instanceof VehicleError)) throw error
        if (error.status === 422) return json(422, { error: error.code, message: error.message })
        return json(200, { status: 'niet_bereikbaar' })
      }
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/boeken\/([^/]+)\/boekingen$/,
    async handler({ db, params: [code], request, ctx }) {
      // Count every attempt, also those with a wrong code, before doing any other work.
      const limit = await hitRateLimit(db, rateLimitKey('boeken', clientIp(request)), RATE_LIMITS.bookingPerIp, ctx.now())
      if (!limit.allowed) {
        return json(429, { error: 'rate_limited', message: 'Te veel pogingen. Probeer het over een uur opnieuw.' })
      }

      const dealer = await findDealerByCode(db, code)
      if (!dealer) return notFound()

      const body = await readJson(request)
      if (typeof body[HONEYPOT_FIELD] === 'string' && body[HONEYPOT_FIELD].trim() !== '') {
        return json(400, { error: 'rejected', message: 'Uw aanvraag kon niet worden verwerkt.' })
      }

      const parsed = bookingRequestSchema.safeParse(body)
      if (!parsed.success) {
        return json(422, { error: 'validation', message: 'Controleer de gemarkeerde velden.', fields: fieldErrors(parsed.error) })
      }

      try {
        const booking = await createBooking(db, dealer, parsed.data, ctx.now())
        try {
          await ctx.afterBookingCreated?.(db, booking.id)
        } catch {
          // Mail problems are recorded per booking; the booking itself stands.
        }
        const { id, ...publicBooking } = booking
        return json(201, { booking: publicBooking })
      } catch (error) {
        if (error instanceof BookingError) {
          return json(error.status, { error: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) })
        }
        throw error
      }
    },
  },
]
