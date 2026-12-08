import { describe, it, expect } from 'vitest'
import { base32Decode, base32Encode, generateSecret, hotp, otpauthUri, totp, verifyTotp } from '../../server/lib/totp.js'

// RFC 6238 appendix B uses the ASCII secret "12345678901234567890" for SHA1.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii')

describe('totp', () => {
  it('matches the RFC 6238 test vectors (last 6 of the 8 digit values)', () => {
    const vectors = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ]
    for (const [seconds, expected] of vectors) {
      expect(hotp(RFC_SECRET, Math.floor(seconds / 30), 8)).toBe(expected)
      expect(totp(RFC_SECRET, new Date(seconds * 1000))).toBe(expected.slice(2))
    }
  })

  it('matches the RFC 4226 HOTP test vectors', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489']
    expected.forEach((code, counter) => expect(hotp(RFC_SECRET, counter)).toBe(code))
  })

  it('encodes and decodes base32', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
    expect(base32Decode('MZXW 6YTB OI').toString()).toBe('foobar')
    const secret = generateSecret()
    expect(secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(base32Encode(base32Decode(secret))).toBe(secret)
    expect(() => base32Decode('1!')).toThrow()
  })

  it('accepts the current code and one step of clock difference, and nothing else', () => {
    const secret = generateSecret()
    const now = new Date('2027-02-01T09:00:10Z')
    const step = Math.floor(now.getTime() / 30000)
    expect(verifyTotp(secret, totp(secret, now), now)).toBe(step)
    expect(verifyTotp(secret, totp(secret, new Date(now.getTime() - 30000)), now)).toBe(step - 1)
    expect(verifyTotp(secret, totp(secret, new Date(now.getTime() + 30000)), now)).toBe(step + 1)
    expect(verifyTotp(secret, totp(secret, new Date(now.getTime() - 90000)), now)).toBeNull()
    expect(verifyTotp(secret, '12345', now)).toBeNull()
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull()
    expect(verifyTotp(secret, `${totp(secret, now).slice(0, 3)} ${totp(secret, now).slice(3)}`, now)).toBe(step)
  })

  it('refuses a code from a step that was already used', () => {
    const secret = generateSecret()
    const now = new Date('2027-02-01T09:00:10Z')
    const step = Math.floor(now.getTime() / 30000)
    expect(verifyTotp(secret, totp(secret, now), now, { afterStep: step })).toBeNull()
    expect(verifyTotp(secret, totp(secret, now), now, { afterStep: step - 1 })).toBe(step)
  })

  it('builds an otpauth link that authenticator apps understand', () => {
    const uri = otpauthUri({ secret: 'MZXW6YTBOI', account: 'info@evolvemobility.nl', issuer: 'Evolve Mobility' })
    expect(uri).toBe('otpauth://totp/Evolve%20Mobility:info%40evolvemobility.nl?secret=MZXW6YTBOI&issuer=Evolve+Mobility&algorithm=SHA1&digits=6&period=30')
  })
})
