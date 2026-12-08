import { createHmac, randomBytes, createHash } from 'node:crypto'

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url')
}

// Keyed hash with SESSION_SECRET, for login tokens, session tokens and IP addresses.
export function keyedHash(value) {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be set (at least 32 characters)')
  return createHmac('sha256', secret).update(String(value)).digest('hex')
}

export function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}
