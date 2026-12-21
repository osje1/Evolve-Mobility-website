// Fires dashboard API requests over HTTP at a running test API and prints the time distribution.
// Usage: node scripts/perf/measure-http.mjs http://localhost:3102 [count] [parallel]
import { assertTestDatabase, useTestDatabase } from '../env.mjs'

useTestDatabase()
assertTestDatabase(process.env.DATABASE_URL)
const { createDb } = await import('../../server/db/client.js')
const { createSession } = await import('../../server/services/auth.js')
const [base = 'http://localhost:3102', countArg, parallelArg] = process.argv.slice(2)
const count = Number(countArg) || 60
const parallel = Number(parallelArg) || 1
const { db, close } = createDb()
const token = await createSession(db, new Date())
await close()
const paths = ['/merken', '/authenticator', '/mailing/instellingen']
const times = []
for (let i = 0; i < count; i++) {
  const wave = Array.from({ length: parallel }, (_, j) => paths[(i + j) % paths.length])
  await Promise.all(
    wave.map(async (path) => {
      const t0 = performance.now()
      const response = await fetch(`${base}/api/beheer${path}`, { headers: { cookie: `em_beheer=${token}` } })
      await response.arrayBuffer()
      times.push({ path, ms: Math.round(performance.now() - t0) })
    }),
  )
}
const sorted = times.map((t) => t.ms).sort((a, b) => a - b)
console.log(`median ${sorted[Math.floor(sorted.length / 2)]}  p90 ${sorted[Math.floor(sorted.length * 0.9)]}  max ${sorted[sorted.length - 1]}`)
console.log('over 1 s:', times.filter((t) => t.ms > 1000).map((t) => `${t.path} ${t.ms}`).join(', ') || 'none')
