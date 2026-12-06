// Fixed window rate limiting stored in Postgres. The key contains a keyed hash, never a raw IP or address.
import { lt, sql } from 'drizzle-orm'
import { rateLimits } from '../db/schema.js'
import { keyedHash } from './crypto.js'

export function rateLimitKey(scope, value) {
  return `${scope}:${keyedHash(String(value).toLowerCase())}`
}

export async function hitRateLimit(db, key, { limit, windowSeconds }, now = new Date()) {
  const windowMs = windowSeconds * 1000
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs)
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count })
  // Occasional cleanup of old windows keeps the table small.
  if (Math.random() < 0.05) {
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - 2 * 24 * 3600 * 1000)))
  }
  return { allowed: row.count <= limit, count: row.count }
}
