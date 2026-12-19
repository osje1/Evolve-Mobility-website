import { timingSafeEqual } from 'node:crypto'

// "Authorization: Bearer <secret>", compared in constant time. Without a secret nothing matches.
export function bearerMatches(request, secret) {
  if (!secret) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
