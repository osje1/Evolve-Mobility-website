// Portal accounts: invitations, sign up, login (password and optional authenticator code), sessions that
// last 30 days after the last use, password reset, blocking. Tokens are random (32 bytes) and stored only
// as a keyed hash, as in the dashboard login.
import QRCode from 'qrcode'
import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm'
import { contractorInvites, contractorSessions, contractorTokens, contractors, pushSubscriptions } from '../db/schema.js'
import { keyedHash, randomToken } from '../lib/crypto.js'
import { decryptAccessCode, encryptAccessCode } from '../lib/accessCode.js'
import { hitRateLimit, rateLimitKey } from '../lib/ratelimit.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { generateSecret, otpauthUri, verifyTotp } from '../lib/totp.js'
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from '../db/errors.js'
import { burnPasswordTime, hashPassword, verifyPassword } from './password.js'
import { sendPortalMail } from './mail.js'
import { resetMail } from './mailTemplates.js'
import { RATE_LIMITS } from '../../shared/config.js'
import {
  INVITE_DAYS,
  LOGIN_STEP_MINUTES,
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_DAYS,
  RESET_MINUTES,
  letterForNumber,
} from '../../shared/portal.js'

const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/
const DAY_MS = 24 * 3600 * 1000
// The session end moves on every use; to avoid a write on every request it is stored at most once an hour.
const SLIDE_EVERY_MS = 3600 * 1000

export class PortalError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

const wellFormed = (token) => typeof token === 'string' && TOKEN_RE.test(token)

// Invitations

export function inviteUrl(token) {
  return `${appBaseUrl()}/portal/aanmelden#${token}`
}

export async function createInvite(db, { note }, now) {
  const token = randomToken(32)
  const [row] = await db
    .insert(contractorInvites)
    .values({
      tokenHash: keyedHash(token),
      tokenEncrypted: encryptAccessCode(token),
      note: note || null,
      expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY_MS),
    })
    .returning()
  return { id: row.id, url: inviteUrl(token), expiresAt: row.expiresAt, note: row.note }
}

function inviteState(invite, now) {
  if (invite.usedAt) return 'gebruikt'
  if (invite.revokedAt) return 'ingetrokken'
  if (invite.expiresAt <= now) return 'verlopen'
  return 'open'
}

export async function listOpenInvites(db, now) {
  const rows = await db
    .select()
    .from(contractorInvites)
    .where(and(isNull(contractorInvites.usedAt), isNull(contractorInvites.revokedAt)))
    .orderBy(contractorInvites.createdAt)
  return rows.map((invite) => {
    const token = decryptAccessCode(invite.tokenEncrypted)
    return {
      id: invite.id,
      note: invite.note,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
      state: inviteState(invite, now),
      url: token ? inviteUrl(token) : null,
    }
  })
}

export async function revokeInvite(db, id, now) {
  const [row] = await db
    .update(contractorInvites)
    .set({ revokedAt: now })
    .where(and(eq(contractorInvites.id, id), isNull(contractorInvites.usedAt), isNull(contractorInvites.revokedAt)))
    .returning({ id: contractorInvites.id })
  return Boolean(row)
}

const INVITE_INVALID = 'Deze uitnodiging werkt niet (meer). Vraag Evolve Mobility om een nieuwe link.'

export async function checkInvite(db, token, now) {
  if (!wellFormed(token)) return { valid: false, message: INVITE_INVALID }
  const [invite] = await db.select().from(contractorInvites).where(eq(contractorInvites.tokenHash, keyedHash(token)))
  if (!invite || inviteState(invite, now) !== 'open') return { valid: false, message: INVITE_INVALID }
  return { valid: true, expiresAt: invite.expiresAt }
}

// Creates the account from an open invitation, gives the next letter and logs in. The invitation is
// claimed in the same transaction, so a link works exactly once.
export async function signUp(db, input, { ip, now }) {
  const limited = await hitRateLimit(db, rateLimitKey('portal-aanmelden-ip', ip), RATE_LIMITS.portalSignupPerIp, now)
  if (!limited.allowed) throw new PortalError(429, 'rate_limited', 'Te veel pogingen. Probeer het over een uur opnieuw.')
  if (!wellFormed(input.token)) throw new PortalError(410, 'invite_invalid', INVITE_INVALID)
  const passwordHash = await hashPassword(input.password)
  try {
    return await db.transaction(async (tx) => {
      const [invite] = await tx
        .update(contractorInvites)
        .set({ usedAt: now })
        .where(
          and(
            eq(contractorInvites.tokenHash, keyedHash(input.token)),
            isNull(contractorInvites.usedAt),
            isNull(contractorInvites.revokedAt),
            gt(contractorInvites.expiresAt, now),
          ),
        )
        .returning({ id: contractorInvites.id })
      if (!invite) throw new PortalError(410, 'invite_invalid', INVITE_INVALID)
      const [{ number }] = (await tx.execute(sql`select nextval('opdrachtnemer_volgnummer_seq')::int as number`)).rows
      const [contractor] = await tx
        .insert(contractors)
        .values({
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          passwordHash,
          number,
          letter: letterForNumber(number),
        })
        .returning({ id: contractors.id, letter: contractors.letter })
      await tx.update(contractorInvites).set({ contractorId: contractor.id }).where(eq(contractorInvites.id, invite.id))
      const sessionToken = await createSession(tx, contractor.id, now)
      return { contractorId: contractor.id, letter: contractor.letter, sessionToken }
    })
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION && pgConstraint(error) === 'opdrachtnemers_email_uniek') {
      throw new PortalError(409, 'email_taken', 'Er is al een account met dit e-mailadres. Log in of vraag een nieuw wachtwoord aan.', {
        email: 'Er is al een account met dit e-mailadres.',
      })
    }
    throw error
  }
}

// Sessions

export async function createSession(db, contractorId, now) {
  const token = randomToken(32)
  await db.insert(contractorSessions).values({
    contractorId,
    tokenHash: keyedHash(token),
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + PORTAL_SESSION_DAYS * DAY_MS),
  })
  return token
}

// Returns { contractor, sessionId, renewed } for a valid session of an active contractor, otherwise null.
// renewed: the session end moved, so the cookie should be sent again with a fresh lifetime.
export async function findPortalSession(db, token, now) {
  if (!wellFormed(token)) return null
  const [row] = await db
    .select({ session: contractorSessions, contractor: contractors })
    .from(contractorSessions)
    .innerJoin(contractors, eq(contractors.id, contractorSessions.contractorId))
    .where(and(eq(contractorSessions.tokenHash, keyedHash(token)), gt(contractorSessions.expiresAt, now)))
  if (!row || row.contractor.status !== 'actief') return null
  let renewed = false
  if (now.getTime() - row.session.lastUsedAt.getTime() >= SLIDE_EVERY_MS) {
    await db
      .update(contractorSessions)
      .set({ lastUsedAt: now, expiresAt: new Date(now.getTime() + PORTAL_SESSION_DAYS * DAY_MS) })
      .where(eq(contractorSessions.id, row.session.id))
    renewed = true
  }
  return { contractor: row.contractor, sessionId: row.session.id, renewed }
}

export async function deleteSession(db, token) {
  if (!wellFormed(token)) return
  await db.delete(contractorSessions).where(eq(contractorSessions.tokenHash, keyedHash(token)))
}

// Secure is left out only for plain http on localhost (local development and tests in WebKit, which does not
// keep Secure cookies on http://localhost). Everywhere else, including Vercel, the cookie is Secure.
function secureFlag(request) {
  const url = request ? new URL(request.url) : null
  const local = url && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
  return local && process.env.VERCEL_ENV !== 'production' ? '' : ' Secure;'
}

export function portalCookie(token, request) {
  return `${PORTAL_SESSION_COOKIE}=${token}; Path=/api/portal; HttpOnly;${secureFlag(request)} SameSite=Lax; Max-Age=${PORTAL_SESSION_DAYS * 24 * 3600}`
}

export function clearPortalCookie(request) {
  return `${PORTAL_SESSION_COOKIE}=; Path=/api/portal; HttpOnly;${secureFlag(request)} SameSite=Lax; Max-Age=0`
}

// Login

const LOGIN_FAILED = 'Het e-mailadres of het wachtwoord klopt niet.'
const BLOCKED = 'Je account is geblokkeerd. Neem contact op met Evolve Mobility.'
const RATE_LIMITED = 'Te veel pogingen. Wacht een kwartier en probeer het opnieuw.'

async function oneTimeToken(db, contractorId, type, minutes, now) {
  const token = randomToken(32)
  await db.insert(contractorTokens).values({ contractorId, type, tokenHash: keyedHash(token), expiresAt: new Date(now.getTime() + minutes * 60000) })
  return token
}

// Returns { sessionToken } or, with an authenticator, { step: 'code', stepToken }.
export async function login(db, { email, password, ip, now }) {
  const normalized = String(email ?? '').trim().toLowerCase().slice(0, 254)
  const byIp = await hitRateLimit(db, rateLimitKey('portal-inloggen-ip', ip), RATE_LIMITS.portalLoginPerIp, now)
  const byEmail = await hitRateLimit(db, rateLimitKey('portal-inloggen-email', normalized), RATE_LIMITS.portalLoginPerEmail, now)
  if (!byIp.allowed || !byEmail.allowed) throw new PortalError(429, 'rate_limited', RATE_LIMITED)
  const [contractor] = await db.select().from(contractors).where(sql`lower(${contractors.email}) = ${normalized}`)
  if (!contractor) {
    await burnPasswordTime(password)
    throw new PortalError(401, 'login_failed', LOGIN_FAILED)
  }
  if (!(await verifyPassword(password, contractor.passwordHash))) throw new PortalError(401, 'login_failed', LOGIN_FAILED)
  if (contractor.status !== 'actief') throw new PortalError(403, 'blocked', BLOCKED)
  if (contractor.totpSecretEncrypted) {
    return { step: 'code', stepToken: await oneTimeToken(db, contractor.id, 'inlogstap', LOGIN_STEP_MINUTES, now) }
  }
  return { sessionToken: await createSession(db, contractor.id, now) }
}

// Second step with an authenticator code. The step token stays valid for a few tries within 5 minutes.
export async function loginWithCode(db, { stepToken, code, ip, now }) {
  const byIp = await hitRateLimit(db, rateLimitKey('portal-code-ip', ip), RATE_LIMITS.portalCodePerIp, now)
  if (!byIp.allowed) throw new PortalError(429, 'rate_limited', RATE_LIMITED)
  const expired = new PortalError(401, 'step_expired', 'Log opnieuw in met je e-mailadres en wachtwoord.')
  if (!wellFormed(stepToken)) throw expired
  const [row] = await db
    .select({ token: contractorTokens, contractor: contractors })
    .from(contractorTokens)
    .innerJoin(contractors, eq(contractors.id, contractorTokens.contractorId))
    .where(and(eq(contractorTokens.tokenHash, keyedHash(stepToken)), eq(contractorTokens.type, 'inlogstap'), isNull(contractorTokens.usedAt), gt(contractorTokens.expiresAt, now)))
  if (!row) throw expired
  if (row.contractor.status !== 'actief') throw new PortalError(403, 'blocked', BLOCKED)
  const secret = decryptAccessCode(row.contractor.totpSecretEncrypted)
  const step = secret ? verifyTotp(secret, code, now, { afterStep: row.contractor.totpLastStep }) : null
  if (step === null) throw new PortalError(401, 'code_invalid', 'Deze code klopt niet. Kijk in je app en probeer het opnieuw.', { code: 'Deze code klopt niet.' })
  // Claim the code and the step token in one go, so neither can be used twice.
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(contractors)
      .set({ totpLastStep: step })
      .where(and(eq(contractors.id, row.contractor.id), lt(contractors.totpLastStep, step)))
      .returning({ id: contractors.id })
    if (!claimed) throw new PortalError(401, 'code_invalid', 'Deze code is al gebruikt. Wacht op de volgende code.', { code: 'Deze code is al gebruikt.' })
    await tx.update(contractorTokens).set({ usedAt: now }).where(eq(contractorTokens.id, row.token.id))
    return { sessionToken: await createSession(tx, row.contractor.id, now) }
  })
}

// Password reset

export async function requestReset(db, { email, ip, now }) {
  const normalized = String(email ?? '').trim().toLowerCase().slice(0, 254)
  const byIp = await hitRateLimit(db, rateLimitKey('portal-reset-ip', ip), RATE_LIMITS.portalResetPerIp, now)
  const byEmail = await hitRateLimit(db, rateLimitKey('portal-reset-email', normalized), RATE_LIMITS.portalResetPerEmail, now)
  if (!byIp.allowed || !byEmail.allowed) return
  const [contractor] = await db.select().from(contractors).where(sql`lower(${contractors.email}) = ${normalized}`)
  if (!contractor || contractor.status !== 'actief') return
  const token = await oneTimeToken(db, contractor.id, 'reset', RESET_MINUTES, now)
  // The token sits after #, so it never reaches server logs or Referer headers.
  await sendPortalMail(db, { to: contractor.email, ...resetMail({ firstName: contractor.firstName, url: `${appBaseUrl()}/portal/wachtwoord-herstellen#${token}`, minutes: RESET_MINUTES }) })
}

// Sets a new password, ends all other sessions and logs in.
export async function resetPassword(db, { token, password, now }) {
  const invalid = new PortalError(410, 'reset_invalid', 'Deze link werkt niet (meer). Vraag een nieuwe aan via "Wachtwoord vergeten".')
  if (!wellFormed(token)) throw invalid
  const passwordHash = await hashPassword(password)
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(contractorTokens)
      .set({ usedAt: now })
      .where(and(eq(contractorTokens.tokenHash, keyedHash(token)), eq(contractorTokens.type, 'reset'), isNull(contractorTokens.usedAt), gt(contractorTokens.expiresAt, now)))
      .returning({ contractorId: contractorTokens.contractorId })
    if (!claimed) throw invalid
    const [contractor] = await tx.select().from(contractors).where(eq(contractors.id, claimed.contractorId))
    if (contractor.status !== 'actief') throw new PortalError(403, 'blocked', BLOCKED)
    await tx.update(contractors).set({ passwordHash, updatedAt: now }).where(eq(contractors.id, contractor.id))
    await tx.delete(contractorSessions).where(eq(contractorSessions.contractorId, contractor.id))
    return { sessionToken: await createSession(tx, contractor.id, now) }
  })
}

export async function changePassword(db, contractor, { currentPassword, password, sessionId, now }) {
  if (!(await verifyPassword(currentPassword, contractor.passwordHash))) {
    throw new PortalError(422, 'validation', 'Je huidige wachtwoord klopt niet.', { huidigWachtwoord: 'Dit wachtwoord klopt niet.' })
  }
  const passwordHash = await hashPassword(password)
  await db.update(contractors).set({ passwordHash, updatedAt: now }).where(eq(contractors.id, contractor.id))
  // Other devices log in again; this one stays logged in.
  await db.delete(contractorSessions).where(and(eq(contractorSessions.contractorId, contractor.id), sql`${contractorSessions.id} <> ${sessionId}`))
}

// Authenticator (optional)

export async function startTotpSetup(db, contractor, now) {
  const secret = generateSecret()
  await db.update(contractors).set({ totpPendingEncrypted: encryptAccessCode(secret), updatedAt: now }).where(eq(contractors.id, contractor.id))
  const uri = otpauthUri({ secret, account: contractor.email, issuer: 'Evolve Trainer' })
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0A0B0E', light: '#FFFFFF' } })
  return { secret, uri, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }
}

export async function confirmTotpSetup(db, contractor, code, now) {
  const [row] = await db.select().from(contractors).where(eq(contractors.id, contractor.id))
  const secret = row.totpPendingEncrypted ? decryptAccessCode(row.totpPendingEncrypted) : null
  const step = secret ? verifyTotp(secret, code, now) : null
  if (step === null) throw new PortalError(422, 'validation', 'Deze code klopt niet. Kijk in je app en probeer het opnieuw.', { code: 'Deze code klopt niet.' })
  await db
    .update(contractors)
    .set({ totpSecretEncrypted: row.totpPendingEncrypted, totpPendingEncrypted: null, totpLastStep: step, updatedAt: now })
    .where(eq(contractors.id, contractor.id))
}

export async function disableTotp(db, contractor, password, now) {
  if (!(await verifyPassword(password, contractor.passwordHash))) {
    throw new PortalError(422, 'validation', 'Je wachtwoord klopt niet.', { wachtwoord: 'Dit wachtwoord klopt niet.' })
  }
  await db.update(contractors).set({ totpSecretEncrypted: null, totpPendingEncrypted: null, totpLastStep: -1, updatedAt: now }).where(eq(contractors.id, contractor.id))
}

// Blocking: logged out everywhere at once, no login, no calendar feed, no push. Plannings, project numbers,
// fees and presence stay.
export async function blockContractor(db, id, now) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(contractors)
      .set({ status: 'geblokkeerd', blockedAt: now, calendarTokenHash: null, calendarTokenEncrypted: null, updatedAt: now })
      .where(eq(contractors.id, id))
      .returning({ id: contractors.id })
    if (!row) return false
    await tx.delete(contractorSessions).where(eq(contractorSessions.contractorId, id))
    await tx.delete(contractorTokens).where(eq(contractorTokens.contractorId, id))
    await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.contractorId, id))
    return true
  })
}

export async function unblockContractor(db, id, now) {
  const [row] = await db
    .update(contractors)
    .set({ status: 'actief', blockedAt: null, updatedAt: now })
    .where(eq(contractors.id, id))
    .returning({ id: contractors.id })
  return Boolean(row)
}

// Housekeeping, called from the daily cron.
export async function cleanupPortalTokens(db, now) {
  await db.delete(contractorSessions).where(lt(contractorSessions.expiresAt, now))
  await db.delete(contractorTokens).where(or(lt(contractorTokens.expiresAt, new Date(now.getTime() - DAY_MS)), lt(contractorTokens.usedAt, new Date(now.getTime() - DAY_MS))))
}
