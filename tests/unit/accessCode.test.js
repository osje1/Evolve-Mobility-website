import { describe, it, expect, beforeAll } from 'vitest'
import { randomBytes } from 'node:crypto'
import {
  generateAccessCode,
  isWellFormedAccessCode,
  hashAccessCode,
  encryptAccessCode,
  decryptAccessCode,
  codesEqual,
} from '../../server/lib/accessCode.js'

beforeAll(() => {
  process.env.ACCESS_CODE_KEY = randomBytes(32).toString('base64url')
})

describe('access codes', () => {
  it('are random, at least 20 URL safe characters, and unique', () => {
    const codes = new Set()
    for (let i = 0; i < 1000; i++) {
      const code = generateAccessCode()
      expect(code).toMatch(/^[A-Za-z0-9_-]{24}$/)
      expect(isWellFormedAccessCode(code)).toBe(true)
      codes.add(code)
    }
    expect(codes.size).toBe(1000)
  })

  it('round trip through encryption, with a fresh IV each time', () => {
    const code = generateAccessCode()
    const a = encryptAccessCode(code)
    const b = encryptAccessCode(code)
    expect(a).not.toBe(b)
    expect(a).not.toContain(code)
    expect(decryptAccessCode(a)).toBe(code)
    expect(decryptAccessCode(b)).toBe(code)
  })

  it('cannot be decrypted with another key or after tampering', () => {
    const code = generateAccessCode()
    const encrypted = encryptAccessCode(code)
    const parts = encrypted.split(':')
    const flipped = parts[2][0] === 'A' ? 'B' : 'A'
    expect(decryptAccessCode([parts[0], parts[1], flipped + parts[2].slice(1), parts[3]].join(':'))).toBeNull()
    process.env.ACCESS_CODE_KEY = randomBytes(32).toString('base64url')
    expect(decryptAccessCode(encrypted)).toBeNull()
    expect(decryptAccessCode('garbage')).toBeNull()
  })

  it('hash deterministically and compare safely', () => {
    expect(hashAccessCode('abc')).toBe(hashAccessCode('abc'))
    expect(hashAccessCode('abc')).toMatch(/^[0-9a-f]{64}$/)
    expect(codesEqual('abcdef', 'abcdef')).toBe(true)
    expect(codesEqual('abcdef', 'abcdeg')).toBe(false)
    expect(codesEqual('abc', 'abcdef')).toBe(false)
  })

  it('rejects malformed codes', () => {
    for (const bad of ['', 'short', 'a'.repeat(19), 'has space in it 12345678', '../../etc/passwd/xxxxxxx', null, 42]) {
      expect(isWellFormedAccessCode(bad)).toBe(false)
    }
  })
})
