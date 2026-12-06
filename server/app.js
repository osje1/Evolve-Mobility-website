// The whole API as one function: (Request) => Response. Used by the Vercel function, the local
// development server and the API tests.
import { createDb } from './db/client.js'
import { HttpError, json, notFound } from './http.js'
import { logError } from './lib/log.js'
import { publicRoutes } from './routes/public.js'
import { sendNewBookingMails } from './services/notifications.js'

const ROUTE_PARAM = '__route'

// On Vercel every /api/* request is rewritten to /api/router?__route=<rest>, see vercel.json.
function routePath(url) {
  const rewritten = url.searchParams.get(ROUTE_PARAM)
  if (rewritten !== null) return `/api/${rewritten.replace(/^\/+/, '')}`
  return url.pathname.replace(/\/+$/, '') || '/'
}

export function createApp(options = {}) {
  const routes = [...publicRoutes, ...(options.extraRoutes ?? [])]
  const ctx = {
    now: options.now ?? (() => new Date()),
    connectionString: options.connectionString,
    // Mails are sent after the booking is committed; a failing mail never undoes the booking.
    afterBookingCreated: options.afterBookingCreated ?? sendNewBookingMails,
    ...options.ctx,
  }

  return async function handle(request) {
    const url = new URL(request.url)
    const path = routePath(url)
    const candidates = routes
      .map((route) => ({ route, match: route.pattern.exec(path) }))
      .filter((candidate) => candidate.match)
    if (candidates.length === 0) return notFound()
    const found = candidates.find((candidate) => candidate.route.method === request.method)
    if (!found) return json(405, { error: 'method_not_allowed', message: 'Methode niet toegestaan.' })

    let params
    try {
      params = found.match.slice(1).map(decodeURIComponent)
    } catch {
      return notFound()
    }

    const { db, close } = createDb(ctx.connectionString)
    try {
      return await found.route.handler({ request, url, params, db, ctx })
    } catch (error) {
      if (error instanceof HttpError) return json(error.status, error.body)
      logError(`${request.method} ${found.route.pattern}`, error)
      return json(500, { error: 'server_error', message: 'Er ging iets mis. Probeer het later opnieuw.' })
    } finally {
      await close().catch(() => {})
    }
  }
}
