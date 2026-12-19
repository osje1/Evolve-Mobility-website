// API of the portal for contractors (/api/portal). Routes marked public work without a session; all
// others require a valid portal session of an active contractor (enforced in server/app.js), which is
// passed to the handler as `portal` ({ contractor, sessionId }).
import { clientIp, fileResponse, json, parseCookies, withCookies } from '../http.js'
import {
  changePassword,
  checkInvite,
  clearPortalCookie,
  confirmTotpSetup,
  deleteSession,
  disableTotp,
  login,
  loginWithCode,
  portalCookie,
  requestReset,
  resetPassword,
  signUp,
  startTotpSetup,
} from '../portal/auth.js'
import {
  availabilitySchema,
  changePasswordSchema,
  monthQuery,
  codeSchema,
  presenceSchema,
  pushRemoveSchema,
  pushSchema,
  loginSchema,
  passwordOnlySchema,
  resetRequestSchema,
  resetSchema,
  signupSchema,
  totpCodeSchema,
} from '../portal/schemas.js'
import { formatPhone } from '../portal/contractors.js'
import { contractorDay, contractorOverview, dismissCalendarNotice, finalizeContractorDay } from '../portal/overview.js'
import { registerPresence } from '../portal/presence.js'
import { changeAvailability, monthOfAvailability } from '../portal/availability.js'
import { contractorFees, currentMonth, feesPdf, feesPdfName } from '../portal/fees.js'
import { calendarLinks, feedForToken, renewCalendarToken } from '../portal/calendar.js'
import { hasPushSubscription, pushConfigured, removePushSubscription, savePushSubscription, vapidPublicKey } from '../portal/push.js'
import { runPortalCron } from '../portal/cron.js'
import { bearerMatches } from '../lib/bearer.js'
import { HttpError } from '../http.js'
import { PORTAL_SESSION_COOKIE, contractorName } from '../../shared/portal.js'
import { handled, parseBody, toId } from './portalCommon.js'
import { z } from 'zod'

const route = (method, pattern, handler, options = {}) => ({ method, pattern, handler: handled(handler), ...options })
const open = (method, pattern, handler) => route(method, pattern, handler, { public: true })

function loggedIn(request, sessionToken, body = { ok: true }) {
  return withCookies(json(200, body), [portalCookie(sessionToken, request)])
}

export function profile(contractor) {
  return {
    id: contractor.id,
    name: contractorName(contractor),
    firstName: contractor.firstName,
    lastName: contractor.lastName,
    email: contractor.email,
    phoneFormatted: formatPhone(contractor.phone),
    letter: contractor.letter,
    kind: contractor.kind,
    authenticator: Boolean(contractor.totpSecretEncrypted),
  }
}

// A signature as PNG plus the other fields.
const PRESENCE_MAX_BYTES = 600 * 1024

const tokenOnly = z.object({ token: z.string().max(100).default('') })

export const portalRoutes = [
  // Account
  open('POST', /^\/api\/portal\/uitnodiging$/, async ({ db, request, ctx }) => {
    const { token } = await parseBody(tokenOnly, request)
    return json(200, await checkInvite(db, token, ctx.now()))
  }),
  open('POST', /^\/api\/portal\/aanmelden$/, async ({ db, request, ctx }) => {
    const input = await parseBody(signupSchema, request)
    const result = await signUp(
      db,
      { token: input.token, firstName: input.voornaam, lastName: input.achternaam, email: input.email, phone: input.telefoon, password: input.wachtwoord },
      { ip: clientIp(request), now: ctx.now() },
    )
    return loggedIn(request, result.sessionToken, { ok: true, letter: result.letter })
  }),
  open('POST', /^\/api\/portal\/inloggen$/, async ({ db, request, ctx }) => {
    const input = await parseBody(loginSchema, request)
    const result = await login(db, { email: input.email, password: input.wachtwoord, ip: clientIp(request), now: ctx.now() })
    if (result.step) return json(200, { stap: 'code', token: result.stepToken })
    return loggedIn(request, result.sessionToken)
  }),
  open('POST', /^\/api\/portal\/inloggen\/code$/, async ({ db, request, ctx }) => {
    const input = await parseBody(codeSchema, request)
    const result = await loginWithCode(db, { stepToken: input.token, code: input.code, ip: clientIp(request), now: ctx.now() })
    return loggedIn(request, result.sessionToken)
  }),
  open('POST', /^\/api\/portal\/wachtwoord-vergeten$/, async ({ db, request, ctx }) => {
    const input = await parseBody(resetRequestSchema, request)
    await requestReset(db, { email: input.email, ip: clientIp(request), now: ctx.now() })
    // Always the same answer, so the form does not reveal which addresses have an account.
    return json(200, { message: 'Als dit e-mailadres bij ons bekend is, ontvang je binnen een paar minuten een e-mail met een link.' })
  }),
  open('POST', /^\/api\/portal\/wachtwoord-herstellen$/, async ({ db, request, ctx }) => {
    const input = await parseBody(resetSchema, request)
    const result = await resetPassword(db, { token: input.token, password: input.wachtwoord, now: ctx.now() })
    return loggedIn(request, result.sessionToken)
  }),
  open('POST', /^\/api\/portal\/uitloggen$/, async ({ db, request }) => {
    await deleteSession(db, parseCookies(request)[PORTAL_SESSION_COOKIE])
    return withCookies(json(200, { ok: true }), [clearPortalCookie(request)])
  }),

  // Calendar feed: works with the secret link only, without a session (calendar apps cannot log in).
  open('GET', /^\/api\/portal\/agenda\/([A-Za-z0-9_-]{40,64})\.ics$/, async ({ db, params: [token], ctx }) => {
    const feed = await feedForToken(db, token, ctx.now())
    if (!feed) return json(404, { error: 'not_found', message: 'Deze agendalink werkt niet (meer). Maak in de app een nieuwe link aan.' })
    return new Response(feed, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="evolve-mobility.ics"',
        'Cache-Control': 'no-cache, private',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  }),
  // Vercel Cron, once a day. Refused without CRON_SECRET or with a wrong one.
  open('GET', /^\/api\/portal\/cron$/, async ({ db, request, ctx }) => {
    if (!bearerMatches(request, process.env.CRON_SECRET)) return json(401, { error: 'unauthorized', message: 'Niet toegestaan.' })
    return json(200, await runPortalCron(db, ctx.now()))
  }),

  route('GET', /^\/api\/portal\/ik$/, async ({ portal }) => json(200, profile(portal.contractor))),
  route('POST', /^\/api\/portal\/wachtwoord$/, async ({ db, request, ctx, portal }) => {
    const input = await parseBody(changePasswordSchema, request)
    await changePassword(db, portal.contractor, { currentPassword: input.huidigWachtwoord, password: input.wachtwoord, sessionId: portal.sessionId, now: ctx.now() })
    return json(200, { ok: true })
  }),

  // Home screen and planned days
  route('GET', /^\/api\/portal\/overzicht$/, async ({ db, ctx, portal }) => json(200, await contractorOverview(db, portal.contractor, ctx.now()))),
  route('GET', /^\/api\/portal\/dagen\/(\d+)$/, async ({ db, ctx, portal, params: [id] }) => json(200, await contractorDay(db, portal.contractor, toId(id), ctx.now()))),
  route('POST', /^\/api\/portal\/agenda-melding\/weg$/, async ({ db, ctx, portal }) => {
    await dismissCalendarNotice(db, portal.contractor, ctx.now())
    return json(200, { ok: true })
  }),

  // Presence: on the day itself, any customer of the location, in any order. The signature makes the body
  // larger than other requests.
  route('POST', /^\/api\/portal\/presentie\/(\d+)$/, async ({ db, request, ctx, portal, params: [bookingId] }) => {
    const input = await parseBody(presenceSchema, request, { maxBytes: PRESENCE_MAX_BYTES })
    return json(200, { presence: await registerPresence(db, { contractor: portal.contractor }, toId(bookingId), input, ctx.now()) })
  }),
  route('POST', /^\/api\/portal\/dagen\/(\d+)\/afronden$/, async ({ db, ctx, portal, params: [id] }) =>
    json(200, await finalizeContractorDay(db, portal.contractor, toId(id), ctx.now())),
  ),

  // Availability
  route('GET', /^\/api\/portal\/beschikbaarheid$/, async ({ db, url, ctx, portal }) => {
    const month = url.searchParams.get('maand') ?? ''
    if (!monthQuery.test(month)) throw new HttpError(422, { error: 'validation', message: 'Kies een maand.' })
    return json(200, await monthOfAvailability(db, portal.contractor, month, ctx.now()))
  }),
  route('POST', /^\/api\/portal\/beschikbaarheid$/, async ({ db, request, ctx, portal }) =>
    json(200, await changeAvailability(db, portal.contractor, await parseBody(availabilitySchema, request), ctx.now())),
  ),

  // My fees: only ever the contractor of the session.
  route('GET', /^\/api\/portal\/vergoedingen$/, async ({ db, url, ctx, portal }) => {
    const month = url.searchParams.get('maand') ?? currentMonth(ctx.now())
    if (!monthQuery.test(month)) throw new HttpError(422, { error: 'validation', message: 'Kies een maand.' })
    return json(200, await contractorFees(db, portal.contractor, month))
  }),
  route('GET', /^\/api\/portal\/vergoedingen\.pdf$/, async ({ db, url, ctx, portal }) => {
    const month = url.searchParams.get('maand') ?? ''
    if (!monthQuery.test(month)) throw new HttpError(422, { error: 'validation', message: 'Kies een maand.' })
    const fees = await contractorFees(db, portal.contractor, month)
    return fileResponse(await feesPdf(portal.contractor, fees, ctx.now()), { contentType: 'application/pdf', filename: feesPdfName(portal.contractor, month) })
  }),

  // Linking the calendar, and push messages on this device
  route('GET', /^\/api\/portal\/agenda$/, async ({ db, ctx, portal }) =>
    json(200, {
      ...(await calendarLinks(db, portal.contractor, ctx.now())),
      push: { available: pushConfigured() && Boolean(vapidPublicKey()), publicKey: vapidPublicKey(), subscribed: await hasPushSubscription(db, portal.contractor.id) },
    }),
  ),
  route('POST', /^\/api\/portal\/agenda\/vernieuwen$/, async ({ db, ctx, portal }) => json(200, await renewCalendarToken(db, portal.contractor, ctx.now()))),
  route('POST', /^\/api\/portal\/push$/, async ({ db, request, portal }) => {
    await savePushSubscription(db, portal.contractor.id, await parseBody(pushSchema, request))
    return json(200, { ok: true })
  }),
  route('POST', /^\/api\/portal\/push\/uit$/, async ({ db, request, portal }) => {
    await removePushSubscription(db, portal.contractor.id, (await parseBody(pushRemoveSchema, request)).endpoint)
    return json(200, { ok: true })
  }),

  // Authenticator app (optional)
  route('POST', /^\/api\/portal\/authenticator\/instellen$/, async ({ db, ctx, portal }) => json(200, await startTotpSetup(db, portal.contractor, ctx.now()))),
  route('POST', /^\/api\/portal\/authenticator\/bevestigen$/, async ({ db, request, ctx, portal }) => {
    const input = await parseBody(totpCodeSchema, request)
    await confirmTotpSetup(db, portal.contractor, input.code, ctx.now())
    return json(200, { ok: true })
  }),
  route('POST', /^\/api\/portal\/authenticator\/uitzetten$/, async ({ db, request, ctx, portal }) => {
    const input = await parseBody(passwordOnlySchema, request)
    await disableTotp(db, portal.contractor, input.wachtwoord, ctx.now())
    return json(200, { ok: true })
  }),
]
