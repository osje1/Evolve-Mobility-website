// Dashboard login with a one time link by e-mail, followed by a session cookie.
// Tokens are random (32 bytes) and only stored as a keyed hash.
import { and, eq, gt, isNull, lt, or } from 'drizzle-orm'
import { loginLinks, sessions } from '../db/schema.js'
import { keyedHash, randomToken } from '../lib/crypto.js'
import { hitRateLimit, rateLimitKey } from '../lib/ratelimit.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { sendMail } from '../mail/mailer.js'
import { loginLinkMail } from '../mail/templates.js'
import { logInfo } from '../lib/log.js'
import { LOGIN_LINK_MINUTES, RATE_LIMITS, SESSION_COOKIE, SESSION_DAYS } from '../../shared/config.js'

const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/

export function adminEmail() {
  return (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase()
}

// Only paths inside the dashboard are accepted as a return address after login.
export function safeReturnPath(value) {
  if (typeof value !== 'string') return null
  if (!/^\/beheer(\/[A-Za-z0-9/_-]*)?(\?[A-Za-z0-9=&_-]*)?$/.test(value)) return null
  if (value.startsWith('/beheer/inloggen')) return null
  return value
}

// Returns { rateLimited: true } or {}; never reveals whether the address is known.
export async function requestLoginLink(db, { email, ip, returnTo, now }) {
  const normalized = String(email ?? '').trim().toLowerCase().slice(0, 254)
  const byIp = await hitRateLimit(db, rateLimitKey('inloggen-ip', ip), RATE_LIMITS.loginPerIp, now)
  const byEmail = await hitRateLimit(db, rateLimitKey('inloggen-email', normalized), RATE_LIMITS.loginPerEmail, now)
  if (!byIp.allowed || !byEmail.allowed) return { rateLimited: true }

  const admin = adminEmail()
  if (!admin || normalized !== admin) return {}

  const token = randomToken(32)
  await db.insert(loginLinks).values({
    tokenHash: keyedHash(token),
    expiresAt: new Date(now.getTime() + LOGIN_LINK_MINUTES * 60 * 1000),
  })
  const path = safeReturnPath(returnTo)
  // The token sits in the URL fragment, so it never reaches server logs or Referer headers.
  const url = `${appBaseUrl()}/beheer/inloggen${path ? `?terug=${encodeURIComponent(path)}` : ''}#token=${token}`
  const result = await sendMail({ to: process.env.ADMIN_EMAIL.trim(), ...loginLinkMail(url, LOGIN_LINK_MINUTES) })
  if (!result.ok) logInfo('login_mail_failed', { error: result.error })
  return {}
}

// Consumes a login token (once, within its validity) and creates a session. Returns the session token or null.
export async function verifyLoginToken(db, token, now) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null
  const [used] = await db
    .update(loginLinks)
    .set({ usedAt: now })
    .where(and(eq(loginLinks.tokenHash, keyedHash(token)), isNull(loginLinks.usedAt), gt(loginLinks.expiresAt, now)))
    .returning({ id: loginLinks.id })
  if (!used) return null

  const sessionToken = await createSession(db, now)
  // Housekeeping: expired links and sessions are of no use anymore.
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000)
  await db.delete(loginLinks).where(or(lt(loginLinks.expiresAt, dayAgo), lt(loginLinks.usedAt, dayAgo)))
  await db.delete(sessions).where(lt(sessions.expiresAt, now))
  return sessionToken
}

export async function createSession(db, now) {
  const sessionToken = randomToken(32)
  await db.insert(sessions).values({
    tokenHash: keyedHash(sessionToken),
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 24 * 3600 * 1000),
  })
  return sessionToken
}

export async function findSession(db, sessionToken, now) {
  if (typeof sessionToken !== 'string' || !TOKEN_RE.test(sessionToken)) return null
  const [session] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, keyedHash(sessionToken)), gt(sessions.expiresAt, now)))
  return session ?? null
}

export async function deleteSession(db, sessionToken) {
  if (typeof sessionToken !== 'string' || !TOKEN_RE.test(sessionToken)) return
  await db.delete(sessions).where(eq(sessions.tokenHash, keyedHash(sessionToken)))
}

const COOKIE_PATH = '/api/beheer'

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 3600}`
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}
