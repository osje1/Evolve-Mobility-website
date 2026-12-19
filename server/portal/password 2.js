// Password hashing with scrypt from Node itself (no extra package). Parameters follow the OWASP Password
// Storage Cheat Sheet for scrypt (N=2^16, r=8, p=2). Each hash has its own random salt; the parameters
// are stored with the hash, so they can be raised later without breaking existing passwords.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const PARAMS = { N: 2 ** 16, r: 8, p: 2 }
const KEY_LENGTH = 32
// scrypt needs 128 * N * r bytes; allow a little more than that.
const MAX_MEMORY = 256 * 1024 * 1024

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scrypt(String(password).normalize('NFKC'), salt, KEY_LENGTH, { ...PARAMS, maxmem: MAX_MEMORY })
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

export async function verifyPassword(password, stored) {
  const parts = String(stored ?? '').split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, N, r, p, salt, expected] = parts
  const expectedKey = Buffer.from(expected, 'base64url')
  const key = await scrypt(String(password).normalize('NFKC'), Buffer.from(salt, 'base64url'), expectedKey.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEMORY,
  })
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey)
}

// Used when the e-mail address is unknown, so the answer takes as long as for a known address.
let dummyHash = null
export async function burnPasswordTime(password) {
  dummyHash ??= await hashPassword('ongebruikt-wachtwoord')
  await verifyPassword(password, dummyHash)
}
