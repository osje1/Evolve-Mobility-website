// Measures the dashboard API against the TEST database: per request the time, the number of database
// queries and the size of the answer. Run after scripts/perf/seed.mjs.
// Usage: node scripts/perf/measure-api.mjs [--runs 5] [--json out.json]
import { writeFile } from 'node:fs/promises'
import { assertTestDatabase, useTestDatabase } from '../env.mjs'

useTestDatabase()
assertTestDatabase(process.env.DATABASE_URL)
process.env.MAIL_TRANSPORT = 'memory'
process.env.APP_BASE_URL ??= 'http://localhost:5173'

const { Client } = await import('@neondatabase/serverless')
let queries = 0
const originalQuery = Client.prototype.query
Client.prototype.query = function countedQuery(...args) {
  queries++
  return originalQuery.apply(this, args)
}

const { createApp } = await import('../../server/app.js')
const { createDb } = await import('../../server/db/client.js')
const { createSession } = await import('../../server/services/auth.js')
const { todayInAmsterdam } = await import('../../shared/time.js')
const { sql } = await import('drizzle-orm')

const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || 5
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null

const app = createApp()
const { db, close } = createDb()
const token = await createSession(db, new Date())
const today = todayInAmsterdam()
const month = today.slice(0, 7)
const { rows: dayRows } = await db.execute(sql`select datum::text as datum from beschikbaarheidsdagen where datum >= ${today} order by datum limit 1`)
const { rows: customerRows } = await db.execute(sql`select id from mailing_klanten order by id limit 1`)
const { rows: bookingRows } = await db.execute(sql`select id from boekingen order by id desc limit 1`)
await close()

const ORIGIN = 'http://localhost:5173'
async function call(path) {
  const before = queries
  const started = performance.now()
  const response = await app(new Request(`${ORIGIN}/api/beheer${path}`, { headers: { cookie: `em_beheer=${token}`, origin: ORIGIN, host: 'localhost:5173' } }))
  const body = await response.arrayBuffer()
  return { path, status: response.status, ms: performance.now() - started, queries: queries - before, kb: body.byteLength / 1024 }
}

// The requests each tab makes when it opens, in the order the screen makes them: requests in one inner
// list run at the same time, the next list waits for the previous one (a waterfall).
// --na: the requests of the screens after the rebuild of Mailing.
const AFTER = process.argv.includes('--na')
const TABS = {
  Home: [['/home']],
  'Te controleren': [['/te-controleren']],
  Agenda: [[`/beschikbaarheid?maand=${month}`]],
  Dagweergave: [[`/dag/${dayRows[0]?.datum ?? today}`]],
  Boekingen: [['/boekingen', '/dealers']],
  Boeking: [[`/boekingen/${bookingRows[0]?.id ?? 1}`]],
  'Dealers en merken': [['/dealers', '/merken']],
  Opdrachtnemers: [['/opdrachtnemers']],
  Presentie: [['/presentie']],
  Vergoedingen: [[`/vergoedingen?maand=${month}`]],
  ...(AFTER
    ? {
        // After the rebuild: the top of Mailing (status, dealers and brands) and the tab load at the same time.
        'Mailing overzicht': [['/mailing/status', '/mailing/keuzes', '/mailing/kengetallen']],
        'Mailing (klanten)': [['/mailing/status', '/mailing/keuzes', '/mailing/klanten?limit=50']],
        'Mailing klant': [['/mailing/status', '/mailing/keuzes', `/mailing/klanten/${customerRows[0]?.id ?? 1}`]],
        'Mailing versturen': [['/mailing/status', '/mailing/keuzes', '/mailing/kengetallen', '/mailing/lijsten', '/mailing/log?offset=0']],
        'Mailing verzonden': [['/mailing/status', '/mailing/keuzes', '/mailing/verzonden']],
        'Mailing templates': [['/mailing/status', '/mailing/keuzes', '/mailing/templates']],
        'Mailing instellingen': [['/mailing/status', '/mailing/keuzes', '/mailing/instellingen']],
      }
    : {
        'Mailing (klanten)': [['/mailing/overzicht'], ['/mailing/klanten']],
        'Mailing klant': [['/mailing/overzicht'], [`/mailing/klanten/${customerRows[0]?.id ?? 1}`]],
        'Mailing templates': [['/mailing/overzicht'], ['/mailing/templates']],
        'Mailing instellingen': [['/mailing/overzicht'], ['/mailing/instellingen']],
        'Mailing verzendlog': [['/mailing/overzicht'], ['/mailing/log']],
      }),
  Opruimen: [['/opruimen?maanden=6', '/mailing/instellingen', '/mailing/lijsten', '/planning-meldingen'], ['/mailing/opruimen?maanden=6']],
  Beveiliging: [['/authenticator']],
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const results = {}
for (const [tab, waves] of Object.entries(TABS)) {
  const totals = []
  let detail = []
  for (let run = 0; run < runs + 1; run++) {
    const started = performance.now()
    const calls = []
    for (const wave of waves) calls.push(...(await Promise.all(wave.map(call))))
    const total = performance.now() - started
    // The first run warms up the connection and the code; it is not counted.
    if (run > 0) {
      totals.push(total)
      detail.push(calls)
    }
  }
  const perPath = detail[0].map((first, index) => ({
    path: first.path,
    status: first.status,
    ms: Math.round(median(detail.map((calls) => calls[index].ms))),
    queries: first.queries,
    kb: Math.round(first.kb * 10) / 10,
  }))
  results[tab] = { ms: Math.round(median(totals)), waves: waves.length, requests: perPath }
  console.log(`${tab.padEnd(22)} ${String(results[tab].ms).padStart(5)} ms  ${perPath.map((item) => `${item.path} ${item.status} ${item.ms}ms ${item.queries}q ${item.kb}kB`).join(' | ')}`)
}
if (jsonOut) await writeFile(jsonOut, JSON.stringify(results, null, 2))
process.exit(0)
