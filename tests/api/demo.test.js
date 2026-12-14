// The demo login links (DEMO ONLY, removed before going live) must be impossible on the live site.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { createApp } from '../../server/app.js'
import { demoRoutes, isLocalRequest } from '../../scripts/demo/routes.mjs'
import { assertDemoDatabase } from '../../scripts/demo/env.mjs'
import { ROOT, withDatabaseName } from '../../scripts/env.mjs'
import { testDb, truncateAll } from '../helpers/db.js'
import { schema } from '../../server/db/client.js'
import { hashPassword } from '../../server/portal/password.js'

const original = { ...process.env }
afterEach(() => {
  for (const name of ['VERCEL', 'VERCEL_ENV', 'DATABASE_URL']) {
    if (original[name] === undefined) delete process.env[name]
    else process.env[name] = original[name]
  }
})

const get = (app, url, headers = {}) => app(new Request(url, { headers: { host: new URL(url).host, ...headers } }))

describe('demo links', () => {
  it('the live app has no demo links at all', async () => {
    const live = createApp()
    expect((await get(live, 'http://localhost:5173/api/demo/portal')).status).toBe(404)
    expect((await get(live, 'http://localhost:5173/api/demo/beheer')).status).toBe(404)
  })

  it('cannot be added in production', () => {
    process.env.VERCEL_ENV = 'production'
    expect(() => createApp({ extraRoutes: demoRoutes })).toThrow(/not allowed in production/)
  })

  it('answer only on localhost, never through a tunnel or another host', () => {
    expect(isLocalRequest(new Request('http://localhost:5173/api/demo/portal', { headers: { host: 'localhost:5173' } }))).toBe(true)
    expect(isLocalRequest(new Request('http://127.0.0.1:5173/api/demo/portal', { headers: { host: '127.0.0.1:5173' } }))).toBe(true)
    expect(isLocalRequest(new Request('https://demo-test.trycloudflare.com/api/demo/portal', { headers: { host: 'demo-test.trycloudflare.com' } }))).toBe(false)
    expect(isLocalRequest(new Request('https://www.evolvemobility.nl/api/demo/portal', { headers: { host: 'www.evolvemobility.nl' } }))).toBe(false)
    expect(isLocalRequest(new Request('http://localhost:5173/api/demo/portal', { headers: { host: 'localhost:5173', 'x-forwarded-host': 'www.evolvemobility.nl' } }))).toBe(false)
    // A phone on the same wifi.
    expect(isLocalRequest(new Request('http://192.168.68.105:5173/api/demo/portal', { headers: { host: '192.168.68.105:5173' } }))).toBe(true)
    expect(isLocalRequest(new Request('http://10.0.0.12:5173/api/demo/portal', { headers: { host: '10.0.0.12:5173' } }))).toBe(true)
    expect(isLocalRequest(new Request('http://172.20.1.5:5173/api/demo/portal', { headers: { host: '172.20.1.5:5173' } }))).toBe(true)
    // Public addresses and anything that came through Cloudflare stay refused.
    expect(isLocalRequest(new Request('http://172.32.1.5:5173/api/demo/portal', { headers: { host: '172.32.1.5:5173' } }))).toBe(false)
    expect(isLocalRequest(new Request('http://84.12.3.4:5173/api/demo/portal', { headers: { host: '84.12.3.4:5173' } }))).toBe(false)
    expect(isLocalRequest(new Request('http://192.168.68.105.example.com/api/demo/portal', { headers: { host: '192.168.68.105.example.com' } }))).toBe(false)
    expect(isLocalRequest(new Request('http://localhost:4173/api/demo/portal', { headers: { host: 'localhost:4173', 'cf-connecting-ip': '84.12.3.4' } }))).toBe(false)
  })

  it('refuse on any database other than evolve_demo, on Vercel and on another host', async () => {
    const app = createApp({ extraRoutes: demoRoutes })
    // The test database.
    expect((await get(app, 'http://localhost:5173/api/demo/portal')).status).toBe(404)
    expect(() => assertDemoDatabase(original.DATABASE_URL)).toThrow(/Refusing/)
    expect(() => assertDemoDatabase(withDatabaseName(original.DATABASE_URL, 'neondb'))).toThrow(/Refusing/)

    process.env.DATABASE_URL = withDatabaseName(original.DATABASE_URL, 'evolve_demo')
    expect((await get(app, 'https://demo-test.trycloudflare.com/api/demo/beheer')).status).toBe(404)
    process.env.VERCEL = '1'
    expect((await get(app, 'http://localhost:5173/api/demo/beheer')).status).toBe(404)
  })

  it('locally on the demo database: log in as contractor A and in the dashboard', async () => {
    const { db, close } = testDb()
    try {
      await truncateAll(db)
      await db.insert(schema.contractors).values({ firstName: 'Demo', lastName: 'A', email: 'a@voorbeeld.nl', phone: '0612345678', passwordHash: await hashPassword('eenGoedWachtwoord1'), number: 1, letter: 'A' })
      // Pretend the process runs on the demo database; the requests themselves go to the test database.
      const app = createApp({ extraRoutes: demoRoutes, connectionString: original.DATABASE_URL })
      process.env.DATABASE_URL = withDatabaseName(original.DATABASE_URL, 'evolve_demo')
      const portal = await get(app, 'http://localhost:5173/api/demo/portal')
      expect(portal.status).toBe(302)
      expect(portal.headers.get('location')).toBe('/portal')
      const portalCookie = portal.headers.get('set-cookie').split(';')[0]
      const admin = await get(app, 'http://localhost:5173/api/demo/beheer')
      expect(admin.headers.get('location')).toBe('/beheer')
      const adminCookie = admin.headers.get('set-cookie').split(';')[0]

      process.env.DATABASE_URL = original.DATABASE_URL
      expect((await get(app, 'http://localhost:5173/api/portal/ik', { cookie: portalCookie })).status).toBe(200)
      expect((await get(app, 'http://localhost:5173/api/beheer/opdrachtnemers', { cookie: adminCookie })).status).toBe(200)
    } finally {
      await close()
    }
  })

  it('no file of the live site refers to the demo code', () => {
    const files = []
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) walk(full)
        else if (/\.(js|jsx|mjs|html|json)$/.test(name)) files.push(full)
      }
    }
    for (const dir of ['api', 'server', 'src', 'shared', 'portal']) walk(path.join(ROOT, dir))
    files.push(path.join(ROOT, 'index.html'), path.join(ROOT, 'vercel.json'))
    const offending = files.filter((file) => /scripts\/demo|\/api\/demo|demoRoutes/.test(readFileSync(file, 'utf8')))
    expect(offending.map((file) => path.relative(ROOT, file))).toEqual([])
  })
})
