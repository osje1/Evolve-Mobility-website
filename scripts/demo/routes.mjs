// DEMO ONLY (remove before going live, see docs/portal-opdracht.md step 8a).
// Two login links without a password, for the local demo:
//   /api/demo/portal  logs in as contractor A and opens the portal
//   /api/demo/beheer  logs in to the dashboard
// They exist only in the local server script (scripts/dev-api.mjs --demo). The Vercel function never loads
// this file, createApp refuses extra routes in production, and the links only answer on localhost or the home network.
import { eq } from 'drizzle-orm'
import { schema } from '../../server/db/client.js'
import { createSession as createAdminSession } from '../../server/services/auth.js'
import { createSession as createPortalSession } from '../../server/portal/auth.js'
import { SESSION_COOKIE } from '../../shared/config.js'
import { PORTAL_SESSION_COOKIE } from '../../shared/portal.js'
import { DEMO_DATABASE_NAME } from './env.mjs'
import { databaseNameOf } from '../env.mjs'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])
// Private network addresses (RFC 1918), so a phone on the same wifi can open the demo links.
const PRIVATE_NETWORK = /^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/
const isLocalHost = (host) => LOCAL_HOSTS.has(host) || PRIVATE_NETWORK.test(host)

// Both the address of the request and the Host header must be on this computer or the home network, so the
// links never work through a tunnel or any other public address.
export function isLocalRequest(request) {
  const url = new URL(request.url)
  const host = (request.headers.get('host') ?? '').replace(/:\d+$/, '')
  const viaProxy = ['x-forwarded-host', 'cf-connecting-ip', 'cf-ray'].some((name) => request.headers.has(name))
  return isLocalHost(url.hostname) && isLocalHost(host) && !viaProxy
}

function refuse() {
  return new Response(JSON.stringify({ error: 'not_found', message: 'Niet gevonden.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
}

function redirect(location, cookie) {
  return new Response(null, { status: 302, headers: { Location: location, 'Set-Cookie': cookie, 'Cache-Control': 'no-store' } })
}

function guard(handler) {
  return async (context) => {
    if (process.env.VERCEL || process.env.VERCEL_ENV) return refuse()
    if (databaseNameOf(process.env.DATABASE_URL ?? 'postgres://x/none') !== DEMO_DATABASE_NAME) return refuse()
    if (!isLocalRequest(context.request)) return refuse()
    return handler(context)
  }
}

export const demoRoutes = [
  {
    method: 'GET',
    pattern: /^\/api\/demo\/portal$/,
    public: true,
    handler: guard(async ({ db, ctx }) => {
      const [trainer] = await db.select().from(schema.contractors).where(eq(schema.contractors.letter, 'A'))
      if (!trainer || trainer.status !== 'actief') return refuse()
      const token = await createPortalSession(db, trainer.id, ctx.now())
      // No Secure flag: Safari does not keep Secure cookies on http://localhost.
      return redirect('/portal', `${PORTAL_SESSION_COOKIE}=${token}; Path=/api/portal; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`)
    }),
  },
  {
    method: 'GET',
    pattern: /^\/api\/demo\/beheer$/,
    public: true,
    handler: guard(async ({ db, ctx }) => {
      const token = await createAdminSession(db, ctx.now())
      return redirect('/beheer', `${SESSION_COOKIE}=${token}; Path=/api/beheer; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`)
    }),
  },
]
