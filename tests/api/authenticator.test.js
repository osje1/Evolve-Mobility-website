import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { totp } from '../../server/lib/totp.js'
import { sql } from 'drizzle-orm'

let now = new Date('2027-02-01T09:00:10Z')
const app = createApp({ now: () => now })
const later = (seconds) => {
  now = new Date(now.getTime() + seconds * 1000)
}

let db, close, cookie
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  await db.execute(sql`truncate table beheer_authenticator`)
  now = new Date('2027-02-01T09:00:10Z')
  cookie = await login(app)
})

const loginCode = (code, { email = 'info@evolvemobility.nl', ip } = {}) => call(app, 'POST', '/api/beheer/inloggen/code', { body: { email, code }, ip })

async function setUp() {
  const started = await call(app, 'POST', '/api/beheer/authenticator/instellen', { cookie, body: {} })
  const { secret } = started.data
  const confirmed = await call(app, 'POST', '/api/beheer/authenticator/bevestigen', { cookie, body: { code: totp(secret, now) } })
  expect(confirmed.status).toBe(200)
  later(30)
  return secret
}

describe('setting up the authenticator', () => {
  it('shows a QR code and the key, and activates only with a correct code', async () => {
    expect((await call(app, 'GET', '/api/beheer/authenticator', { cookie })).data).toEqual({ active: false, activatedAt: null, setupPending: false })
    const started = await call(app, 'POST', '/api/beheer/authenticator/instellen', { cookie, body: {} })
    expect(started.status).toBe(200)
    expect(started.data.secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(started.data.uri).toContain(`secret=${started.data.secret}`)
    expect(started.data.uri).toMatch(/^otpauth:\/\/totp\/Evolve%20Mobility:info%40evolvemobility\.nl\?/)
    expect(started.data.qr).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(Buffer.from(started.data.qr.split(',')[1], 'base64').toString()).toContain('<svg')

    const [row] = await db.select().from(schema.authenticators)
    expect(row.pendingSecretEncrypted).not.toContain(started.data.secret)
    expect(row.secretEncrypted).toBeNull()

    const wrong = await call(app, 'POST', '/api/beheer/authenticator/bevestigen', { cookie, body: { code: '000000' } })
    expect(wrong.status).toBe(400)
    const right = await call(app, 'POST', '/api/beheer/authenticator/bevestigen', { cookie, body: { code: totp(started.data.secret, now) } })
    expect(right.status).toBe(200)
    expect(right.data).toMatchObject({ active: true, setupPending: false })
  })

  it('expires a setup that is not confirmed within 30 minutes', async () => {
    const started = await call(app, 'POST', '/api/beheer/authenticator/instellen', { cookie, body: {} })
    later(31 * 60)
    const late = await call(app, 'POST', '/api/beheer/authenticator/bevestigen', { cookie, body: { code: totp(started.data.secret, now) } })
    expect(late.status).toBe(400)
    expect(late.data.error).toBe('no_setup')
  })

  it('keeps the old authenticator working until a new one is confirmed', async () => {
    const oldSecret = await setUp()
    await call(app, 'POST', '/api/beheer/authenticator/instellen', { cookie, body: {} })
    expect((await loginCode(totp(oldSecret, now))).status).toBe(200)
  })
})

describe('logging in with a code', () => {
  it('creates a session with the code from the app', async () => {
    const secret = await setUp()
    const response = await loginCode(totp(secret, now))
    expect(response.status).toBe(200)
    const sessionCookie = response.headers.get('set-cookie').split(';')[0]
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie: sessionCookie })).status).toBe(200)
  })

  it('never accepts the same code or an older code twice', async () => {
    const secret = await setUp()
    const code = totp(secret, now)
    expect((await loginCode(code)).status).toBe(200)
    expect((await loginCode(code)).status).toBe(400)
    later(30)
    expect((await loginCode(totp(secret, new Date(now.getTime() - 30000)))).status).toBe(400)
    expect((await loginCode(totp(secret, now))).status).toBe(200)
  })

  it('lets two simultaneous requests with the same code create only one session', async () => {
    const secret = await setUp()
    const code = totp(secret, now)
    const results = await Promise.all([loginCode(code), loginCode(code), loginCode(code)])
    expect(results.map((result) => result.status).sort()).toEqual([200, 400, 400])
  })

  it('gives the same answer for a wrong code, an unknown address and no authenticator', async () => {
    const before = await loginCode('123456')
    expect(before.status).toBe(400)
    const secret = await setUp()
    const wrongAddress = await loginCode(totp(secret, now), { email: 'iemand@voorbeeld.nl' })
    const wrongCode = await loginCode('000000')
    for (const response of [before, wrongAddress, wrongCode]) {
      expect(response.data).toEqual({ error: 'invalid', message: 'Het e-mailadres of de code klopt niet.' })
      expect(response.headers.get('set-cookie')).toBeNull()
    }
  })

  it('allows 5 attempts per 15 minutes per device', async () => {
    const secret = await setUp()
    const ip = '203.0.113.60'
    for (let i = 0; i < 5; i++) expect((await loginCode('000000', { ip })).status).toBe(400)
    expect((await loginCode(totp(secret, now), { ip })).status).toBe(429)
    expect((await loginCode(totp(secret, now), { ip: '203.0.113.61' })).status).toBe(200)
  })

  it('blocks code login for the rest of the day after 10 wrong codes, while the mail link keeps working', async () => {
    const secret = await setUp()
    for (let i = 0; i < 10; i++) await loginCode('000000')
    const locked = await loginCode(totp(secret, now))
    expect(locked.status).toBe(429)
    expect(locked.data.error).toBe('locked')
    expect(await login(app)).toMatch(/^em_beheer=/)
    later(24 * 3600)
    expect((await loginCode(totp(secret, now))).status).toBe(200)
  })

  it('stops working after switching the authenticator off', async () => {
    const secret = await setUp()
    expect((await call(app, 'DELETE', '/api/beheer/authenticator', { cookie })).data.active).toBe(false)
    expect((await loginCode(totp(secret, now))).status).toBe(400)
  })

  it('requires a session for managing the authenticator, and the same origin for the code login', async () => {
    for (const [method, path] of [['GET', '/api/beheer/authenticator'], ['POST', '/api/beheer/authenticator/instellen'], ['POST', '/api/beheer/authenticator/bevestigen'], ['DELETE', '/api/beheer/authenticator']]) {
      expect((await call(app, method, path, { body: method === 'GET' || method === 'DELETE' ? undefined : {} })).status, `${method} ${path}`).toBe(401)
    }
    expect((await call(app, 'POST', '/api/beheer/inloggen/code', { body: { email: 'x', code: '1' }, headers: { origin: 'https://evil.example' } })).status).toBe(403)
  })
})
