// Public API for the customer pages. Every route checks the access code on the server.
import { json, notFound, readJson, clientIp } from '../http.js'
import { RATE_LIMITS } from '../../shared/config.js'
import { bookingRequestSchema, fieldErrors } from '../../shared/validation.js'
import { isValidDate } from '../../shared/time.js'
import { hitRateLimit, rateLimitKey } from '../lib/ratelimit.js'
import { BookingError, createBooking, findDealerByCode, getCalendar, getDay } from '../services/publicBooking.js'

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
