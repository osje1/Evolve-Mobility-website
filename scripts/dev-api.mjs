// Local API server that runs exactly the same handler as the Vercel function.
// Usage: npm run dev:api            (database and settings from .env.local, mails saved to .mail-outbox/)
//        node scripts/dev-api.mjs --test  (test database, used by the Playwright tests)
//        node scripts/dev-api.mjs --demo  (DEMO ONLY: demo database evolve_demo with the demo login links)
// Vite (npm run dev) forwards /api to this server, see vite.config.js.
import http from 'node:http'
import { loadLocalEnv, useTestDatabase } from './env.mjs'

const isTest = process.argv.includes('--test')
const isDemo = process.argv.includes('--demo')
let demoRoutes = []
if (isDemo) {
  // DEMO ONLY (remove before going live): never the real database, never a real mail.
  const demo = await import('./demo/env.mjs')
  demo.useDemoDatabase()
  demo.useDemoMail()
  await demo.useDemoPushKeys()
  process.env.APP_BASE_URL = process.env.DEMO_BASE_URL ?? 'http://localhost:5173'
  demoRoutes = (await import('./demo/routes.mjs')).demoRoutes
} else if (isTest) {
  useTestDatabase()
  process.env.MAIL_TRANSPORT = 'file'
  process.env.MAIL_OUTBOX_DIR ??= '.mail-outbox/e2e'
  // Fixed address answers, so end to end tests do not depend on the PDOK service.
  process.env.ADDRESS_LOOKUP ??= 'fake'
  process.env.VEHICLE_LOOKUP ??= 'fake'
} else {
  loadLocalEnv()
  process.env.MAIL_TRANSPORT ??= 'file'
}
// Tests send their own x-forwarded-for so rate limits can be exercised per simulated client.
const trustForwardedFor = isTest
const port = Number(process.env.API_PORT ?? 3001)

const { createApp } = await import('../server/app.js')
// Test mode only: a clock the end to end tests can move (time travel for the mailing reminders).
// createApp refuses an injected clock in production.
let fakeNow = null
const testRoutes = [
  {
    method: 'POST',
    pattern: /^\/api\/test\/klok$/,
    public: true,
    handler: async ({ request }) => {
      const body = await request.json().catch(() => ({}))
      fakeNow = body.now ? new Date(body.now) : null
      return new Response(JSON.stringify({ now: (fakeNow ?? new Date()).toISOString() }), { headers: { 'Content-Type': 'application/json' } })
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/test\/mailsleutels-wissen$/,
    public: true,
    handler: async () => {
      const { clearFileKeys } = await import('../server/mail/mailer.js')
      clearFileKeys()
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } })
    },
  },
]
const app = isTest ? createApp({ now: () => fakeNow ?? new Date(), extraRoutes: testRoutes }) : isDemo ? createApp({ extraRoutes: demoRoutes }) : createApp()

const server = http.createServer(async (req, res) => {
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach((item) => headers.append(name, item))
      else if (value !== undefined) headers.set(name, value)
    }
    if (!trustForwardedFor || !headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress ?? 'unknown')
    const hasBody = !['GET', 'HEAD'].includes(req.method)
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
      method: req.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    })
    const response = await app(request)
    res.statusCode = response.status
    response.headers.forEach((value, name) => {
      if (name !== 'set-cookie') res.setHeader(name, value)
    })
    const cookies = response.headers.getSetCookie()
    if (cookies.length) res.setHeader('set-cookie', cookies)
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    console.error('dev-api error', error?.name, error?.message)
    res.statusCode = 500
    res.end()
  }
})

server.listen(port, () => console.log(`API ${isTest ? '(test database) ' : isDemo ? '(demo database) ' : ''}on http://localhost:${port}`))
