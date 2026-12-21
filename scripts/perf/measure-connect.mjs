// Measures how long opening a database connection and one simple query take (TEST database).
// Usage: node scripts/perf/measure-connect.mjs [count]
import { sql } from 'drizzle-orm'
import { assertTestDatabase, useTestDatabase } from '../env.mjs'

useTestDatabase()
assertTestDatabase(process.env.DATABASE_URL)
const { createDb } = await import('../../server/db/client.js')
const count = Number(process.argv[2]) || 60
const times = []
for (let i = 0; i < count; i++) {
  const t0 = performance.now()
  const { db, close, ready } = createDb()
  await ready()
  const t1 = performance.now()
  await db.execute(sql`select 1`)
  const t2 = performance.now()
  close()
  times.push([Math.round(t1 - t0), Math.round(t2 - t1)])
}
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
  return `min ${sorted[0]}  median ${at(0.5)}  p90 ${at(0.9)}  max ${sorted[sorted.length - 1]}`
}
console.log(`connect ms: ${stats(times.map((t) => t[0]))}`)
console.log(`query ms:   ${stats(times.map((t) => t[1]))}`)
console.log(`connects over 1 s: ${times.filter((t) => t[0] > 1000).map((t) => t[0]).join(', ') || 'none'}`)
process.exit(0)
