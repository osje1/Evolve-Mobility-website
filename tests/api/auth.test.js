import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox } from '../../server/mail/mailer.js'
import { safeReturnPath } from '../../server/services/auth.js'

const { loginLinks, sessions } = schema
let now = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => now })
const NEUTRAL = 'Als dit adres bekend is, is er een inloglink verstuurd.'

let db, close
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  now = new Date('2027-02-01T09:00:00Z')
})

function tokenFromLastMail() {
  const mail = memoryOutbox.at(-1)
  return /#token=([A-Za-z0-9_-]+)/.exec(mail.text)[1]
}

describe('requesting a login link', () => {
  it('sends a link only to ADMIN_EMAIL and always answers the same', async () => {
    const admin = await call(app, 'POST', '/api/beheer/inloggen', { body: { email: '  INFO@evolvemobility.nl ' } })
    const other = await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'iemand@voorbeeld.nl' } })
    const garbage = await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 42 } })
    for (const response of [admin, other, garbage]) {
      expect(response.status).toBe(200)
      expect(response.data).toEqual({ message: NEUTRAL })
    }
    expect(memoryOutbox).toHaveLength(1)
    const mail = memoryOutbox[0]
    expect(mail.to).toBe('info@evolvemobility.nl')
    expect(mail.subject).toBe('Inloggen op het dashboard van Evolve Mobility')
    expect(mail.text).toMatch(/http:\/\/localhost:5173\/beheer\/inloggen#token=[A-Za-z0-9_-]{43}/)

    const token = tokenFromLastMail()
    const rows = await db.select().from(loginLinks)
    expect(rows).toHaveLength(1)
    expect(rows[0].tokenHash).not.toContain(token)
    expect(rows[0].expiresAt.getTime() - now.getTime()).toBe(15 * 60 * 1000)
  })

  it('carries a safe return path in the link', async () => {
    await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl', terug: '/beheer/boekingen/12' } })
    expect(memoryOutbox.at(-1).text).toContain('/beheer/inloggen?terug=%2Fbeheer%2Fboekingen%2F12#token=')
    await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl', terug: 'https://evil.example' } })
    expect(memoryOutbox.at(-1).text).toMatch(/\/beheer\/inloggen#token=/)
    expect(safeReturnPath('//evil.example')).toBeNull()
    expect(safeReturnPath('/beheer/../x')).toBeNull()
    expect(safeReturnPath('/beheer/boekingen?status=te_controleren')).toBe('/beheer/boekingen?status=te_controleren')
  })

  it('limits requests to 5 per hour per IP address and per e-mail address', async () => {
    const ip = '203.0.113.20'
    const statuses = []
    for (let i = 0; i < 6; i++) statuses.push((await call(app, 'POST', '/api/beheer/inloggen', { body: { email: `x${i}@voorbeeld.nl` }, ip })).status)
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429])

    const perEmail = []
    for (let i = 0; i < 6; i++) perEmail.push((await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl' } })).status)
    expect(perEmail).toEqual([200, 200, 200, 200, 200, 429])
    expect(memoryOutbox).toHaveLength(5)

    now = new Date(now.getTime() + 61 * 60 * 1000)
    expect((await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl' }, ip })).status).toBe(200)
  })
})

describe('using a login link', () => {
  async function requestToken() {
    await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl' } })
    return tokenFromLastMail()
  }

  it('creates a 30 day httpOnly, secure, SameSite=Lax session cookie', async () => {
    const token = await requestToken()
    const response = await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })
    expect(response.status).toBe(200)
    const cookie = response.headers.get('set-cookie')
    expect(cookie).toMatch(/^em_beheer=[A-Za-z0-9_-]{43}; /)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/api/beheer')
    expect(cookie).toContain(`Max-Age=${30 * 24 * 3600}`)
    const [session] = await db.select().from(sessions)
    expect(session.tokenHash).not.toContain(cookie.split(';')[0].split('=')[1])
  })

  it('works only once', async () => {
    const token = await requestToken()
    expect((await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })).status).toBe(200)
    const second = await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })
    expect(second.status).toBe(400)
    expect(second.headers.get('set-cookie')).toBeNull()
  })

  it('expires after 15 minutes', async () => {
    const token = await requestToken()
    now = new Date(now.getTime() + 15 * 60 * 1000 + 1000)
    expect((await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })).status).toBe(400)
  })

  it('still works just before 15 minutes', async () => {
    const token = await requestToken()
    now = new Date(now.getTime() + 14 * 60 * 1000)
    expect((await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })).status).toBe(200)
  })

  it('rejects made up tokens', async () => {
    for (const token of ['x'.repeat(43), '', null, 'a'.repeat(500)]) {
      expect((await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })).status).toBe(400)
    }
  })
})

describe('sessions', () => {
  it('give access, end at logout and expire after 30 days', async () => {
    const cookie = await login(app)
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie })).status).toBe(200)
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie: 'em_beheer=' + 'y'.repeat(43) })).status).toBe(401)

    now = new Date(now.getTime() + 29 * 24 * 3600 * 1000)
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie })).status).toBe(200)
    now = new Date(now.getTime() + 2 * 24 * 3600 * 1000)
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie })).status).toBe(401)

    now = new Date('2027-02-01T09:00:00Z')
    const fresh = await login(app)
    const logout = await call(app, 'POST', '/api/beheer/uitloggen', { cookie: fresh })
    expect(logout.status).toBe(200)
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0')
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie: fresh })).status).toBe(401)
  })
})

describe('protection of dashboard routes', () => {
  it('answers 401 without a session on every dashboard route, also unknown ones', async () => {
    const routes = [
      ['GET', '/api/beheer/sessie'],
      ['GET', '/api/beheer/te-controleren'],
      ['GET', '/api/beheer/overzicht'],
      ['GET', '/api/beheer/beschikbaarheid?maand=2027-02'],
      ['PUT', '/api/beheer/beschikbaarheid/2027-02-10'],
      ['DELETE', '/api/beheer/beschikbaarheid/2027-02-10'],
      ['POST', '/api/beheer/beschikbaarheid/meerdere'],
      ['GET', '/api/beheer/boekingen'],
      ['GET', '/api/beheer/boekingen/1'],
      ['PATCH', '/api/beheer/boekingen/1'],
      ['POST', '/api/beheer/boekingen/1/goedkeuren'],
      ['POST', '/api/beheer/boekingen/1/afwijzen'],
      ['POST', '/api/beheer/boekingen/1/annuleren'],
      ['POST', '/api/beheer/boekingen/1/mail-opnieuw'],
      ['POST', '/api/beheer/boekingen/1/rdw'],
      ['GET', '/api/beheer/export.csv'],
      ['GET', '/api/beheer/dagplanning/2027-02-10'],
      ['GET', '/api/beheer/dealers'],
      ['POST', '/api/beheer/dealers'],
      ['PATCH', '/api/beheer/dealers/1'],
      ['POST', '/api/beheer/dealers/1/code-vernieuwen'],
      ['POST', '/api/beheer/dealers/1/vestigingen'],
      ['PATCH', '/api/beheer/vestigingen/1'],
      ['GET', '/api/beheer/merken'],
      ['POST', '/api/beheer/merken'],
      ['PATCH', '/api/beheer/merken/1'],
      ['GET', '/api/beheer/opruimen?maanden=6'],
      ['GET', '/api/beheer/adres?postcode=1071XX&huisnummer=1'],
      ['POST', '/api/beheer/opruimen'],
      ['GET', '/api/beheer/bestaat-niet'],
      ['GET', '/api/beheer'],
    ]
    for (const [method, path] of routes) {
      const body = ['GET', 'DELETE'].includes(method) ? undefined : {}
      const response = await call(app, method, path, { body, cookie: 'em_beheer=' + 'z'.repeat(43) })
      expect(response.status, `${method} ${path}`).toBe(401)
      const noCookie = await call(app, method, path, { body })
      expect(noCookie.status, `${method} ${path} without cookie`).toBe(401)
    }
  })

  it('refuses mutating requests from another origin, even with a valid session', async () => {
    const cookie = await login(app)
    const foreign = await call(app, 'POST', '/api/beheer/uitloggen', { cookie, headers: { origin: 'https://evil.example' } })
    expect(foreign.status).toBe(403)
    const missing = await call(app, 'POST', '/api/beheer/inloggen', { body: { email: 'info@evolvemobility.nl' }, headers: { origin: null } })
    expect(missing.status).toBe(403)
    expect((await call(app, 'GET', '/api/beheer/sessie', { cookie, headers: { origin: 'https://evil.example' } })).status).toBe(200)
  })
})
