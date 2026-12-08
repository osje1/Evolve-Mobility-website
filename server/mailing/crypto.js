// Mailing hashes and unsubscribe tokens.
// - email_hash: HMAC-SHA256 of the normalised address with a secret pepper. The pepper is derived from
//   ACCESS_CODE_KEY because it must be identical in every environment that shares the database (like the
//   dealer codes). Only this hash is kept after an unsubscribe.
// - Unsubscribe token: the email hash plus an HMAC on it, keyed with SESSION_SECRET. It identifies the
//   address, not the customer row, so the link keeps working after the customer was cleaned up.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { normalizeEmail } from '../../shared/validation.js'

export function normalizeMailingEmail(value) {
  const email = normalizeEmail(value)
  return email ? email.toLowerCase() : null
}

function pepper() {
  const key = process.env.ACCESS_CODE_KEY
  if (!key) throw new Error('ACCESS_CODE_KEY is not set')
  return createHash('sha256').update(`mailing-email-pepper:${key}`).digest()
}

function tokenKey() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be set (at least 32 characters)')
  return createHash('sha256').update(`mailing-unsubscribe:${secret}`).digest()
}

// The address must already be normalised (normalizeMailingEmail).
export function emailHash(normalizedEmail) {
  return createHmac('sha256', pepper()).update(String(normalizedEmail)).digest('hex')
}

function signature(hashHex) {
  return createHmac('sha256', tokenKey()).update(hashHex).digest().subarray(0, 16).toString('base64url')
}

export function unsubscribeToken(hashHex) {
  return `${Buffer.from(hashHex, 'hex').toString('base64url')}.${signature(hashHex)}`
}

// Returns the email hash of a valid token, or null.
export function readUnsubscribeToken(token) {
  const match = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{22})$/.exec(String(token ?? ''))
  if (!match) return null
  const hashHex = Buffer.from(match[1], 'base64url').toString('hex')
  if (hashHex.length !== 64) return null
  const expected = Buffer.from(signature(hashHex))
  const given = Buffer.from(match[2])
  return expected.length === given.length && timingSafeEqual(expected, given) ? hashHex : null
}
