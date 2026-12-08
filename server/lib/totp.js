// Time based one time passwords (RFC 6238 on top of RFC 4226), as used by authenticator apps:
// HMAC-SHA1, 6 digits, 30 second steps. Small on purpose; checked against the RFC test vectors.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const PERIOD_SECONDS = 30
export const DIGITS = 6

export function base32Encode(buffer) {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31]
  return output
}

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let value = 0
  const bytes = []
  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) throw new Error('Invalid base32')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

// 20 random bytes (160 bits), the size RFC 4226 recommends for HMAC-SHA1.
export function generateSecret() {
  return base32Encode(randomBytes(20))
}

export function hotp(secret, counter, digits = DIGITS) {
  const key = Buffer.isBuffer(secret) ? secret : base32Decode(secret)
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const hash = createHmac('sha1', key).update(message).digest()
  const offset = hash[hash.length - 1] & 0x0f
  const binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3]
  return String(binary % 10 ** digits).padStart(digits, '0')
}

export function timeStep(now) {
  return Math.floor(now.getTime() / 1000 / PERIOD_SECONDS)
}

export function totp(secret, now, digits = DIGITS) {
  return hotp(secret, timeStep(now), digits)
}

// Returns the time step the code belongs to (current step, one before or one after, for clock differences),
// or null. Steps at or before afterStep are refused, so a used code cannot be used again.
export function verifyTotp(secret, code, now, { window = 1, afterStep = -1 } = {}) {
  const given = String(code ?? '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(given)) return null
  const current = timeStep(now)
  let found = null
  for (let step = current - window; step <= current + window; step++) {
    const expected = hotp(secret, step)
    // Compare every candidate, so the time taken does not depend on which one matches.
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(given)) && step > afterStep && found === null) found = step
  }
  return found
}

export function otpauthUri({ secret, account, issuer }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(DIGITS), period: String(PERIOD_SECONDS) })
  return `otpauth://totp/${label}?${params}`
}
