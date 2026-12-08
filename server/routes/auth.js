// Login, logout and session check for the dashboard.
import { clientIp, json, parseCookies, readJson, withCookies } from '../http.js'
import { clearSessionCookie, deleteSession, requestLoginLink, sessionCookie, verifyLoginToken } from '../services/auth.js'
import { authenticatorStatus, confirmSetup, disableAuthenticator, loginWithCode, startSetup } from '../services/authenticator.js'
import { RATE_LIMITS, SESSION_COOKIE } from '../../shared/config.js'
import { hitRateLimit, rateLimitKey } from '../lib/ratelimit.js'

export const NEUTRAL_LOGIN_MESSAGE = 'Als dit adres bekend is, is er een inloglink verstuurd.'
const RATE_LIMITED = { error: 'rate_limited', message: 'Te veel pogingen. Probeer het over een uur opnieuw.' }

// public: reachable without a session. All other /api/beheer routes require one (see server/app.js).
export const authRoutes = [
  {
    method: 'POST',
    pattern: /^\/api\/beheer\/inloggen$/,
    public: true,
    async handler({ db, request, ctx }) {
      const body = await readJson(request)
      const result = await requestLoginLink(db, { email: body.email, returnTo: body.terug, ip: clientIp(request), now: ctx.now() })
      if (result.rateLimited) return json(429, RATE_LIMITED)
      return json(200, { message: NEUTRAL_LOGIN_MESSAGE })
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/beheer\/inloggen\/bevestigen$/,
    public: true,
    async handler({ db, request, ctx }) {
      const limit = await hitRateLimit(db, rateLimitKey('bevestigen-ip', clientIp(request)), RATE_LIMITS.verifyPerIp, ctx.now())
      if (!limit.allowed) return json(429, RATE_LIMITED)
      const body = await readJson(request)
      const sessionToken = await verifyLoginToken(db, body.token, ctx.now())
      if (!sessionToken) {
        return json(400, { error: 'invalid_token', message: 'Deze inloglink is ongeldig, verlopen of al gebruikt. Vraag een nieuwe aan.' })
      }
      return withCookies(json(200, { ok: true }), [sessionCookie(sessionToken)])
    },
  },
  {
    // Login with e-mail address and the code from the authenticator app.
    method: 'POST',
    pattern: /^\/api\/beheer\/inloggen\/code$/,
    public: true,
    async handler({ db, request, ctx }) {
      const body = await readJson(request)
      const result = await loginWithCode(db, { email: body.email, code: body.code, ip: clientIp(request), now: ctx.now() })
      if (result.sessionToken) return withCookies(json(200, { ok: true }), [sessionCookie(result.sessionToken)])
      if (result.error === 'rate_limited') return json(429, { error: 'rate_limited', message: 'Te veel pogingen. Probeer het over een kwartier opnieuw, of log in met een link per e-mail.' })
      if (result.error === 'locked') {
        return json(429, { error: 'locked', message: 'Vandaag zijn te veel verkeerde codes ingevoerd. Log in met een link per e-mail.' })
      }
      return json(400, { error: 'invalid', message: 'Het e-mailadres of de code klopt niet.' })
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/beheer\/authenticator$/,
    async handler({ db, ctx }) {
      return json(200, await authenticatorStatus(db, ctx.now()))
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/beheer\/authenticator\/instellen$/,
    async handler({ db, ctx }) {
      return json(200, await startSetup(db, ctx.now()))
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/beheer\/authenticator\/bevestigen$/,
    async handler({ db, request, ctx }) {
      const body = await readJson(request)
      const result = await confirmSetup(db, body.code, ctx.now())
      if (result.ok) return json(200, await authenticatorStatus(db, ctx.now()))
      const message =
        result.reason === 'no_setup' ? 'Start het instellen opnieuw: de QR-code is verlopen.' : 'Deze code klopt niet. Controleer of u de juiste QR-code hebt gescand en probeer de nieuwste code.'
      return json(400, { error: result.reason, message })
    },
  },
  {
    method: 'DELETE',
    pattern: /^\/api\/beheer\/authenticator$/,
    async handler({ db, ctx }) {
      await disableAuthenticator(db)
      return json(200, await authenticatorStatus(db, ctx.now()))
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/beheer\/uitloggen$/,
    public: true,
    async handler({ db, request }) {
      await deleteSession(db, parseCookies(request)[SESSION_COOKIE])
      return withCookies(json(200, { ok: true }), [clearSessionCookie()])
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/beheer\/sessie$/,
    async handler() {
      return json(200, { email: process.env.ADMIN_EMAIL ?? null })
    },
  },
]
