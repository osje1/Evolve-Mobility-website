// Dashboard login with an authenticator app (TOTP), next to the login link by mail.
import { and, eq, lt } from 'drizzle-orm'
import QRCode from 'qrcode'
import { authenticators } from '../db/schema.js'
import { decryptAccessCode as decryptSecret, encryptAccessCode as encryptSecret } from '../lib/accessCode.js'
import { generateSecret, otpauthUri, verifyTotp } from '../lib/totp.js'
import { hitRateLimit, peekRateLimit, rateLimitKey } from '../lib/ratelimit.js'
import { adminEmail, createSession } from './auth.js'
import { RATE_LIMITS } from '../../shared/config.js'

const ROW_ID = 1
const ISSUER = 'Evolve Mobility'
// A code scanned but not confirmed within this time has to be set up again.
const PENDING_MINUTES = 30

async function getRow(db) {
  const [row] = await db.select().from(authenticators).where(eq(authenticators.id, ROW_ID))
  return row ?? null
}

export async function authenticatorStatus(db, now) {
  const row = await getRow(db)
  return {
    active: Boolean(row?.secretEncrypted),
    activatedAt: row?.activatedAt ?? null,
    setupPending: Boolean(row?.pendingSecretEncrypted && row.pendingCreatedAt > new Date(now.getTime() - PENDING_MINUTES * 60000)),
  }
}

// Creates a new secret (not yet active) and returns what the app needs: QR code, link and the key itself.
// An authenticator that is already active keeps working until the new one is confirmed.
export async function startSetup(db, now) {
  const secret = generateSecret()
  const values = { pendingSecretEncrypted: encryptSecret(secret), pendingCreatedAt: now }
  await db
    .insert(authenticators)
    .values({ id: ROW_ID, ...values })
    .onConflictDoUpdate({ target: authenticators.id, set: values })
  const uri = otpauthUri({ secret, account: adminEmail() || 'beheer', issuer: ISSUER })
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0A0B0E', light: '#FFFFFF' } })
  return { secret, uri, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }
}

// Activates the new secret when the code from the app matches it.
export async function confirmSetup(db, code, now) {
  const row = await getRow(db)
  if (!row?.pendingSecretEncrypted || row.pendingCreatedAt <= new Date(now.getTime() - PENDING_MINUTES * 60000)) {
    return { ok: false, reason: 'no_setup' }
  }
  const secret = decryptSecret(row.pendingSecretEncrypted)
  const step = secret ? verifyTotp(secret, code, now) : null
  if (step === null) return { ok: false, reason: 'wrong_code' }
  await db
    .update(authenticators)
    .set({ secretEncrypted: row.pendingSecretEncrypted, pendingSecretEncrypted: null, pendingCreatedAt: null, lastStep: step, activatedAt: now })
    .where(eq(authenticators.id, ROW_ID))
  return { ok: true }
}

export async function disableAuthenticator(db) {
  await db.delete(authenticators).where(eq(authenticators.id, ROW_ID))
}

// Returns { sessionToken } on success, otherwise { error: 'rate_limited' | 'locked' | 'invalid' }.
// Every wrong attempt looks the same to the caller: unknown address, no authenticator or wrong code.
export async function loginWithCode(db, { email, code, ip, now }) {
  const byIp = await hitRateLimit(db, rateLimitKey('totp-ip', ip), RATE_LIMITS.totpPerIp, now)
  if (!byIp.allowed) return { error: 'rate_limited' }
  const failureKey = rateLimitKey('totp-fout', 'beheer')
  if ((await peekRateLimit(db, failureKey, RATE_LIMITS.totpFailuresPerDay, now)) >= RATE_LIMITS.totpFailuresPerDay.limit) {
    return { error: 'locked' }
  }

  const fail = async () => {
    await hitRateLimit(db, failureKey, RATE_LIMITS.totpFailuresPerDay, now)
    return { error: 'invalid' }
  }

  const normalized = String(email ?? '').trim().toLowerCase()
  const row = await getRow(db)
  if (!adminEmail() || normalized !== adminEmail() || !row?.secretEncrypted) return fail()
  const secret = decryptSecret(row.secretEncrypted)
  const step = secret ? verifyTotp(secret, code, now, { afterStep: row.lastStep }) : null
  if (step === null) return fail()

  // Mark the step as used in one statement, so two requests with the same code cannot both succeed.
  const [claimed] = await db
    .update(authenticators)
    .set({ lastStep: step })
    .where(and(eq(authenticators.id, ROW_ID), lt(authenticators.lastStep, step)))
    .returning({ id: authenticators.id })
  if (!claimed) return fail()
  return { sessionToken: await createSession(db, now) }
}
