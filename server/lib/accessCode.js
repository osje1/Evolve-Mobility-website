// Dealer access codes.
// - The code is random (18 bytes, 24 URL safe characters).
// - Lookups use a SHA-256 hash, so the database is never searched with the raw code and the
//   comparison time does not depend on how much of a guessed code is correct.
// - The code is also stored encrypted with AES-256-GCM (key: ACCESS_CODE_KEY) so the dashboard
//   can always show the customer link again.
import { randomBytes, createHash, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto'
import { ACCESS_CODE_BYTES } from '../../shared/config.js'

const CODE_RE = /^[A-Za-z0-9_-]{20,64}$/

export function generateAccessCode() {
  return randomBytes(ACCESS_CODE_BYTES).toString('base64url')
}

export function isWellFormedAccessCode(code) {
  return typeof code === 'string' && CODE_RE.test(code)
}

export function hashAccessCode(code) {
  return createHash('sha256').update(code, 'utf8').digest('hex')
}

export function codesEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8')
  const right = Buffer.from(String(b), 'utf8')
  if (left.length !== right.length) {
    // Still run a comparison so the timing does not reveal the length check.
    timingSafeEqual(left, left)
    return false
  }
  return timingSafeEqual(left, right)
}

function encryptionKey() {
  const raw = process.env.ACCESS_CODE_KEY
  if (!raw) throw new Error('ACCESS_CODE_KEY is not set')
  const key = Buffer.from(raw, 'base64url')
  if (key.length !== 32) throw new Error('ACCESS_CODE_KEY must be 32 bytes, base64url encoded')
  return key
}

export function encryptAccessCode(code) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return ['v1', iv.toString('base64url'), ciphertext.toString('base64url'), tag.toString('base64url')].join(':')
}

// Returns null when the value cannot be decrypted (for example after the key was changed).
export function decryptAccessCode(payload) {
  try {
    const [version, iv, ciphertext, tag] = String(payload).split(':')
    if (version !== 'v1') return null
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

export function newAccessCodeColumns() {
  const code = generateAccessCode()
  return {
    code,
    columns: { accessCodeHash: hashAccessCode(code), accessCodeEncrypted: encryptAccessCode(code) },
  }
}
