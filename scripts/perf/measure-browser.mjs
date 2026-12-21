// Measures in a real browser (Chromium) how long each dashboard tab takes until usable content shows:
// the page heading is there and nothing says "Bezig met laden..." any more (a skeleton counts as loading).
// Needs: the production build served by `vite preview` with the API of `node scripts/dev-api.mjs --test`
// (TEST database, after scripts/perf/seed.mjs). Network: a typical office connection (20 ms extra delay).
// Usage: node scripts/perf/measure-browser.mjs --base http://localhost:4173 [--runs 3] [--json out.json]
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { assertTestDatabase, useTestDatabase } from '../env.mjs'

useTestDatabase()
assertTestDatabase(process.env.DATABASE_URL)
const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback)
const base = arg('--base', 'http://localhost:4173')
const runs = Number(arg('--runs', 3))
const jsonOut = arg('--json', null)

const { createDb } = await import('../../server/db/client.js')
const { createSession } = await import('../../server/services/auth.js')
const { sql } = await import('drizzle-orm')
const { todayInAmsterdam } = await import('../../shared/time.js')
const { db, close } = createDb()
const token = await createSession(db, new Date())
const today = todayInAmsterdam()
const { rows: dayRows } = await db.execute(sql`select datum::text as datum from beschikbaarheidsdagen where datum >= ${today} order by datum limit 1`)
const { rows: customerRows } = await db.execute(sql`select id from mailing_klanten order by id limit 1`)
await close()

// Tabs reached through the main navigation (click), plus a few pages opened by address.
const NAV_TABS = ['Agenda', 'Boekingen', 'Dealers en merken', 'Opdrachtnemers', 'Presentie', 'Mailing', 'Opruimen', 'Beveiliging', 'Home']
const DIRECT = [
  ['Dagweergave', `/beheer/dag/${dayRows[0]?.datum ?? today}`],
  ['Te controleren', '/beheer/te-controleren'],
  ['Vergoedingen', '/beheer/vergoedingen'],
  ['Mailing klant', `/beheer/mailing/klanten/${customerRows[0]?.id ?? 1}`],
  ['Mailing templates', '/beheer/mailing/templates'],
  ['Mailing verzendlog', '/beheer/mailing/log'],
  // The new Mailing tabs (after the rebuild; Mailing itself then opens on Overzicht).
  ...(process.argv.includes('--verzonden')
    ? [
        ['Mailing klanten', '/beheer/mailing/klanten'],
        ['Mailing versturen', '/beheer/mailing/versturen'],
        ['Mailing verzonden', '/beheer/mailing/verzonden'],
        ['Mailing instellingen', '/beheer/mailing/instellingen'],
      ]
    : []),
]

// Marks the current heading, so a measurement after a click waits until the old page is gone.
async function markOld(page) {
  await page.evaluate(() => document.querySelector('main h1')?.setAttribute('data-old', ''))
}

async function waitUsable(page) {
  await page.waitForFunction(
    () => {
      const main = document.querySelector('main')
      if (main?.querySelector('h1[data-old]')) return false
      if (!main || !main.querySelector('h1')) return false
      if (main.querySelector('[data-skeleton]')) return false
      if (/Bezig met laden/.test(main.textContent)) return false
      return main.textContent.trim().length > 40
    },
    null,
    { timeout: 30000, polling: 'raf' },
  )
}

const browser = await chromium.launch()
const results = {}
const slowRequests = []
const record = (name, ms) => (results[name] ??= []).push(Math.round(ms))

for (let run = 0; run < runs; run++) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addCookies([{ name: 'em_beheer', value: token, domain: 'localhost', path: '/api/beheer', httpOnly: true, secure: false, sameSite: 'Lax' }])
  const page = await context.newPage()
  // Requests that took over a second, to find the cause of slow tabs.
  page.on('requestfinished', async (request) => {
    const timing = request.timing()
    const total = timing.responseEnd
    if (total > 1000) slowRequests.push(`${request.url().replace(base, '')} ${Math.round(total)}ms (wacht op server ${Math.round(timing.responseStart - timing.requestStart)}ms, verbinding ${Math.round(timing.connectEnd - timing.connectStart)}ms)`)
  })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: (20 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 })

  // First open of the dashboard (empty browser cache): code, session check and the Home data.
  let started = Date.now()
  await page.goto(`${base}/beheer`)
  await waitUsable(page)
  record('Eerste keer openen (Home)', Date.now() - started)

  for (const tab of NAV_TABS) {
    await markOld(page)
    started = Date.now()
    await page.getByRole('navigation', { name: 'Beheer navigatie' }).getByRole('link', { name: tab, exact: true }).click()
    await waitUsable(page)
    record(tab, Date.now() - started)
  }
  for (const [name, path] of DIRECT) {
    started = Date.now()
    const response = await page.goto(`${base}${path}`)
    if (!response.ok()) continue
    try {
      await waitUsable(page)
      record(`${name} (direct geopend)`, Date.now() - started)
    } catch {
      record(`${name} (direct geopend)`, NaN)
    }
  }
  await context.close()
}
await browser.close()

const summary = {}
for (const [name, values] of Object.entries(results)) {
  const sorted = values.filter((value) => !Number.isNaN(value)).sort((a, b) => a - b)
  summary[name] = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null
  console.log(`${name.padEnd(36)} ${summary[name] === null ? 'n.v.t.' : `${summary[name]} ms`}   (${values.join(', ')})`)
}
if (slowRequests.length) console.log('Verzoeken langer dan 1 s:\n  ' + slowRequests.join('\n  '))
if (jsonOut) await writeFile(jsonOut, JSON.stringify(summary, null, 2))
