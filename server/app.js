// The whole API as one function: (Request) => Response. Used by the Vercel function, the local
// development server and the API tests.
import { createDb } from './db/client.js'
import { HttpError, json, notFound, parseCookies, withCookies } from './http.js'
import { logError } from './lib/log.js'
import { publicRoutes } from './routes/public.js'
import { sendNewBookingMails } from './services/notifications.js'
import { enrichBookingVehicle } from './services/vehicle.js'
import { authRoutes } from './routes/auth.js'
import { adminRoutes } from './routes/admin.js'
import { mailingAdminRoutes, mailingPublicRoutes } from './routes/mailing.js'
import { findSession } from './services/auth.js'
import { portalRoutes } from './routes/portal.js'
import { portalAdminRoutes } from './routes/portalAdmin.js'
import { clearPortalCookie, findPortalSession, portalCookie } from './portal/auth.js'
import { SESSION_COOKIE } from '../shared/config.js'
import { PORTAL_SESSION_COOKIE } from '../shared/portal.js'

const ROUTE_PARAM = '__route'

// On Vercel every /api/* request is rewritten to /api/router?__route=<rest>, see vercel.json.
function routePath(url) {
  const rewritten = url.searchParams.get(ROUTE_PARAM)
  if (rewritten !== null) return `/api/${rewritten.replace(/^\/+/, '')}`
  return url.pathname.replace(/\/+$/, '') || '/'
}

const ADMIN_PREFIX = '/api/beheer'
const PORTAL_PREFIX = '/api/portal'
const UNAUTHORIZED = { error: 'unauthorized', message: 'U bent niet ingelogd.' }
const PORTAL_UNAUTHORIZED = { error: 'unauthorized', message: 'Je bent niet (meer) ingelogd.' }
const hasPrefix = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`)
const FORBIDDEN_ORIGIN = { error: 'forbidden', message: 'Verzoek geweigerd.' }

// Mutating dashboard requests must come from the dashboard itself (protection against cross site requests,
// on top of the SameSite cookie). The Origin header is always sent by browsers on POST, PUT, PATCH, DELETE.
function sameOrigin(request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function createApp(options = {}) {
  // An injected clock and extra routes exist for tests only (time travel). They never run in production.
  if ((options.now || options.extraRoutes) && process.env.VERCEL_ENV === 'production') {
    throw new Error('Injected clock and extra routes are not allowed in production')
  }
  const routes = [
    ...publicRoutes,
    ...authRoutes,
    ...adminRoutes,
    ...mailingAdminRoutes,
    ...mailingPublicRoutes,
    ...portalAdminRoutes,
    ...portalRoutes,
    ...(options.extraRoutes ?? []),
  ]
  const ctx = {
    now: options.now ?? (() => new Date()),
    connectionString: options.connectionString,
    // Mails are sent after the booking is committed; a failing mail never undoes the booking.
    // First the vehicle data (so the notification mail can show the car), then the mails.
    afterBookingCreated:
      options.afterBookingCreated ??
      (async (db, bookingId) => {
        await enrichBookingVehicle(db, bookingId)
        await sendNewBookingMails(db, bookingId, { now: ctx.now() })
      }),
    ...options.ctx,
  }

  return async function handle(request) {
    const url = new URL(request.url)
    const path = routePath(url)
    const isAdminPath = hasPrefix(path, ADMIN_PREFIX)
    const isPortalPath = hasPrefix(path, PORTAL_PREFIX)
    const mutating = !['GET', 'HEAD'].includes(request.method)
    if ((isAdminPath || isPortalPath) && mutating && !sameOrigin(request)) {
      return json(403, FORBIDDEN_ORIGIN)
    }

    const candidates = routes
      .map((route) => ({ route, match: route.pattern.exec(path) }))
      .filter((candidate) => candidate.match)
    const found = candidates.find((candidate) => candidate.route.method === request.method)
    // Dashboard routes are closed by default: without a session every /api/beheer path answers 401,
    // also unknown ones, unless a route is explicitly marked public (login, logout).
    const needsSession = isAdminPath && !found?.route.public
    // The portal is closed by default in the same way, with its own session (contractors).
    const needsPortalSession = isPortalPath && !found?.route.public
    if (!needsSession && !needsPortalSession && !found) {
      return candidates.length === 0 ? notFound() : json(405, { error: 'method_not_allowed', message: 'Methode niet toegestaan.' })
    }

    const { db, close, ready } = createDb(ctx.connectionString)
    try {
      await ready()
      if (needsSession) {
        const session = await findSession(db, parseCookies(request)[SESSION_COOKIE], ctx.now())
        if (!session) return json(401, UNAUTHORIZED)
        if (!found) {
          return candidates.length === 0 ? notFound() : json(405, { error: 'method_not_allowed', message: 'Methode niet toegestaan.' })
        }
      }
      let portal = null
      if (needsPortalSession) {
        const token = parseCookies(request)[PORTAL_SESSION_COOKIE]
        portal = await findPortalSession(db, token, ctx.now())
        if (!portal) return withCookies(json(401, PORTAL_UNAUTHORIZED), token ? [clearPortalCookie(request)] : [])
        if (!found) {
          return candidates.length === 0 ? notFound() : json(405, { error: 'method_not_allowed', message: 'Methode niet toegestaan.' })
        }
        portal.token = token
      }
      let params
      try {
        params = found.match.slice(1).map(decodeURIComponent)
      } catch {
        return notFound()
      }
      const response = await found.route.handler({ request, url, params, db, ctx, portal })
      // Sliding session: the cookie gets a fresh lifetime together with the session in the database.
      if (portal?.renewed && !response.headers.has('set-cookie')) withCookies(response, [portalCookie(portal.token, request)])
      return response
    } catch (error) {
      if (error instanceof HttpError) return json(error.status, error.body)
      logError(`${request.method} ${found?.route.pattern}`, error)
      return json(500, { error: 'server_error', message: 'Er ging iets mis. Probeer het later opnieuw.' })
    } finally {
      await close().catch(() => {})
    }
  }
}
