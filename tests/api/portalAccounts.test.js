import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { testDb, truncateAll } from '../helpers/db.js'
import { call, login } from '../helpers/http.js'
import { PASSWORD, cookieFrom, createInvite, newContractor, signupBody } from '../helpers/portal.js'
import { createApp } from '../../server/app.js'
import { schema } from '../../server/db/client.js'
import { memoryOutbox, clearMemoryOutbox } from '../../server/mail/mailer.js'
import { totp as generateTotp } from '../../server/lib/totp.js'

const { contractors, contractorSessions, contractorInvites } = schema
const DAY = 24 * 3600 * 1000
let now = new Date('2027-02-01T09:00:00Z')
const app = createApp({ now: () => now })

let db, close, admin
beforeAll(() => ({ db, close } = testDb()))
afterAll(() => close())
beforeEach(async () => {
  await truncateAll(db)
  clearMemoryOutbox()
  now = new Date('2027-02-01T09:00:00Z')
  admin = await login(app)
})

describe('invitations', () => {
  it('can be made only in the dashboard and are listed with their link until used', async () => {
    const anonymous = await call(app, 'POST', '/api/beheer/opdrachtnemers/uitnodigingen', { body: {} })
    expect(anonymous.status).toBe(401)

    const invite = await createInvite(app, admin, 'Voor Sanne')
    expect(invite.url).toMatch(/^http:\/\/localhost:5173\/portal\/aanmelden#[A-Za-z0-9_-]{43}$/)
    expect(new Date(invite.expiresAt).getTime() - now.getTime()).toBe(7 * DAY)
    const [row] = await db.select().from(contractorInvites)
    expect(row.tokenHash).not.toContain(invite.token)

    const list = await call(app, 'GET', '/api/beheer/opdrachtnemers', { cookie: admin })
    expect(list.data.invites).toEqual([expect.objectContaining({ id: invite.id, note: 'Voor Sanne', state: 'open', url: invite.url })])
  })

  it('expire after 7 days', async () => {
    const invite = await createInvite(app, admin)
    expect((await call(app, 'POST', '/api/portal/uitnodiging', { body: { token: invite.token } })).data.valid).toBe(true)
    now = new Date(now.getTime() + 7 * DAY + 1000)
    const check = await call(app, 'POST', '/api/portal/uitnodiging', { body: { token: invite.token } })
    expect(check.data).toEqual({ valid: false, message: expect.stringContaining('werkt niet (meer)') })
    const signup = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) })
    expect(signup.status).toBe(410)
    expect(await db.select().from(contractors)).toHaveLength(0)
  })

  it('work only once, also when used twice at the same moment', async () => {
    const invite = await createInvite(app, admin)
    const [first, second] = await Promise.all([
      call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) }),
      call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) }),
    ])
    expect([first.status, second.status].sort()).toEqual([200, 410])
    expect(await db.select().from(contractors)).toHaveLength(1)
    const again = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) })
    expect(again.status).toBe(410)
  })

  it('can be revoked', async () => {
    const invite = await createInvite(app, admin)
    expect((await call(app, 'DELETE', `/api/beheer/opdrachtnemers/uitnodigingen/${invite.id}`, { cookie: admin })).status).toBe(200)
    expect((await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) })).status).toBe(410)
    expect((await call(app, 'GET', '/api/beheer/opdrachtnemers', { cookie: admin })).data.invites).toHaveLength(0)
  })

  it('reject made up tokens', async () => {
    const check = await call(app, 'POST', '/api/portal/uitnodiging', { body: { token: 'x'.repeat(43) } })
    expect(check.data.valid).toBe(false)
    expect((await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody('kort') })).status).toBe(410)
  })
})

describe('signing up', () => {
  it('gives fixed letters A, B, C in order of sign up', async () => {
    const letters = []
    for (let i = 0; i < 3; i++) letters.push((await newContractor(app, admin)).letter)
    expect(letters).toEqual(['A', 'B', 'C'])
    const list = await call(app, 'GET', '/api/beheer/opdrachtnemers', { cookie: admin })
    expect(list.data.contractors.map((row) => row.letter)).toEqual(['A', 'B', 'C'])
  })

  it('continues with AA after Z and never reuses a letter', async () => {
    await db.execute(sql`select setval('opdrachtnemer_volgnummer_seq', 25)`)
    const z = await newContractor(app, admin)
    const aa = await newContractor(app, admin)
    const ab = await newContractor(app, admin)
    expect([z.letter, aa.letter, ab.letter]).toEqual(['Z', 'AA', 'AB'])
    // A failed sign up (e-mail address taken) does not give a letter back that is used later on.
    const invite = await createInvite(app, admin)
    const taken = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token, { email: z.email }) })
    expect(taken.status).toBe(409)
    expect(taken.data.fields.email).toBeTruthy()
    const next = await newContractor(app, admin)
    expect(['AC', 'AD']).toContain(next.letter)
    const rows = await db.select().from(contractors)
    expect(new Set(rows.map((row) => row.letter)).size).toBe(rows.length)
  })

  it('validates the fields and normalizes e-mail address and phone number', async () => {
    const invite = await createInvite(app, admin)
    const bad = await call(app, 'POST', '/api/portal/aanmelden', {
      body: signupBody(invite.token, { email: 'geen-adres', telefoon: '123', wachtwoord: 'kort', wachtwoordHerhalen: 'anders' }),
    })
    expect(bad.status).toBe(422)
    expect(Object.keys(bad.data.fields).sort()).toEqual(['email', 'telefoon', 'wachtwoord'])
    const repeat = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token, { wachtwoordHerhalen: 'eenAnderWachtwoord' }) })
    expect(Object.keys(repeat.data.fields)).toEqual(['wachtwoordHerhalen'])
    // The invite is still usable after a validation error.
    const ok = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token, { email: ' Sanne@Voorbeeld.NL ', telefoon: '+31 6 12345678' }) })
    expect(ok.status).toBe(200)
    const [row] = await db.select().from(contractors)
    expect(row.email).toBe('sanne@voorbeeld.nl')
    expect(row.phone).toBe('0612345678')
    expect(row.passwordHash).toMatch(/^scrypt\$/)
    expect(row.passwordHash).not.toContain(PASSWORD)
  })

  it('logs in right away with a session cookie limited to the portal API', async () => {
    const invite = await createInvite(app, admin)
    const response = await call(app, 'POST', '/api/portal/aanmelden', { body: signupBody(invite.token) })
    const header = response.headers.get('set-cookie')
    expect(header).toMatch(/em_portal=[A-Za-z0-9_-]{43}; Path=\/api\/portal; HttpOnly;/)
    expect(header).toContain('SameSite=Lax')
    expect(header).toContain(`Max-Age=${30 * 24 * 3600}`)
    const me = await call(app, 'GET', '/api/portal/ik', { cookie: cookieFrom(response) })
    expect(me.status).toBe(200)
    expect(me.data).toMatchObject({ letter: 'A', firstName: 'Sanne', phoneFormatted: '06 12345678', authenticator: false })
    expect(me.data.passwordHash).toBeUndefined()
  })
})

describe('logging in', () => {
  it('works with e-mail address and password and fails with the same message otherwise', async () => {
    const trainer = await newContractor(app, admin)
    const good = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email.toUpperCase(), wachtwoord: PASSWORD } })
    expect(good.status).toBe(200)
    expect(cookieFrom(good)).toBeTruthy()
    const wrong = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: 'nietgoed12345' } })
    const unknown = await call(app, 'POST', '/api/portal/inloggen', { body: { email: 'onbekend@voorbeeld.nl', wachtwoord: PASSWORD } })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.data.message).toBe(unknown.data.message)
  })

  it('is limited per e-mail address', async () => {
    const trainer = await newContractor(app, admin)
    const statuses = []
    for (let i = 0; i < 11; i++) statuses.push((await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: 'nietgoed12345' } })).status)
    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true)
    expect(statuses[10]).toBe(429)
  })

  it('logs out by deleting the session', async () => {
    const trainer = await newContractor(app, admin)
    const out = await call(app, 'POST', '/api/portal/uitloggen', { cookie: trainer.cookie })
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0')
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })).status).toBe(401)
  })
})

describe('sessions', () => {
  it('end after 30 days without use', async () => {
    const trainer = await newContractor(app, admin)
    now = new Date(now.getTime() + 30 * DAY + 1000)
    const response = await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('slide: every use gives 30 new days and a fresh cookie', async () => {
    const trainer = await newContractor(app, admin)
    now = new Date(now.getTime() + 20 * DAY)
    const used = await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })
    expect(used.status).toBe(200)
    expect(used.headers.get('set-cookie')).toContain(trainer.cookie)
    now = new Date(now.getTime() + 25 * DAY)
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })).status).toBe(200)
    // Within the hour no extra write and no new cookie.
    now = new Date(now.getTime() + 10 * 60 * 1000)
    const soon = await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })
    expect(soon.headers.get('set-cookie')).toBeNull()
  })
})

describe('blocking', () => {
  it('logs out everywhere at once and refuses login until unblocked', async () => {
    const trainer = await newContractor(app, admin)
    const other = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })
    const block = await call(app, 'POST', `/api/beheer/opdrachtnemers/${trainer.id}/blokkeren`, { cookie: admin })
    expect(block.data.status).toBe('geblokkeerd')
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })).status).toBe(401)
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: cookieFrom(other) })).status).toBe(401)
    expect(await db.select().from(contractorSessions).where(eq(contractorSessions.contractorId, trainer.id))).toHaveLength(0)

    const login = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })
    expect(login.status).toBe(403)
    expect(login.data.message).toContain('geblokkeerd')
    // No reset mail for a blocked account.
    clearMemoryOutbox()
    await call(app, 'POST', '/api/portal/wachtwoord-vergeten', { body: { email: trainer.email } })
    expect(memoryOutbox).toHaveLength(0)

    await call(app, 'POST', `/api/beheer/opdrachtnemers/${trainer.id}/deblokkeren`, { cookie: admin })
    expect((await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })).status).toBe(200)
    // The letter stays the same.
    expect((await call(app, 'GET', `/api/beheer/opdrachtnemers/${trainer.id}`, { cookie: admin })).data.letter).toBe('A')
  })
})

describe('password reset', () => {
  it('sends a one time link, sets the new password and ends the other sessions', async () => {
    const trainer = await newContractor(app, admin)
    clearMemoryOutbox()
    const request = await call(app, 'POST', '/api/portal/wachtwoord-vergeten', { body: { email: trainer.email } })
    const unknown = await call(app, 'POST', '/api/portal/wachtwoord-vergeten', { body: { email: 'onbekend@voorbeeld.nl' } })
    expect(request.data).toEqual(unknown.data)
    expect(memoryOutbox).toHaveLength(1)
    const mail = memoryOutbox[0]
    expect(mail.to).toBe(trainer.email)
    expect(mail.from).toBe('Evolve Mobility <planning@mail.evolvemobility.nl>')
    const token = /\/portal\/wachtwoord-herstellen#([A-Za-z0-9_-]{43})/.exec(mail.text)[1]

    const newPassword = 'nieuwWachtwoord99'
    const reset = await call(app, 'POST', '/api/portal/wachtwoord-herstellen', { body: { token, wachtwoord: newPassword, wachtwoordHerhalen: newPassword } })
    expect(reset.status).toBe(200)
    expect(cookieFrom(reset)).toBeTruthy()
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })).status).toBe(401)
    const again = await call(app, 'POST', '/api/portal/wachtwoord-herstellen', { body: { token, wachtwoord: newPassword, wachtwoordHerhalen: newPassword } })
    expect(again.status).toBe(410)
    expect((await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })).status).toBe(401)
    expect((await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: newPassword } })).status).toBe(200)
  })

  it('links expire after an hour', async () => {
    const trainer = await newContractor(app, admin)
    clearMemoryOutbox()
    await call(app, 'POST', '/api/portal/wachtwoord-vergeten', { body: { email: trainer.email } })
    const token = /#([A-Za-z0-9_-]{43})/.exec(memoryOutbox[0].text)[1]
    now = new Date(now.getTime() + 61 * 60 * 1000)
    const reset = await call(app, 'POST', '/api/portal/wachtwoord-herstellen', { body: { token, wachtwoord: 'nieuwWachtwoord99', wachtwoordHerhalen: 'nieuwWachtwoord99' } })
    expect(reset.status).toBe(410)
  })
})

describe('authenticator app', () => {
  it('asks for a code after the password once it is switched on', async () => {
    const trainer = await newContractor(app, admin)
    const setup = await call(app, 'POST', '/api/portal/authenticator/instellen', { cookie: trainer.cookie })
    expect(setup.data.uri).toContain('otpauth://totp/')
    const wrong = await call(app, 'POST', '/api/portal/authenticator/bevestigen', { cookie: trainer.cookie, body: { code: '000000' } })
    expect(wrong.status).toBe(422)
    const confirm = await call(app, 'POST', '/api/portal/authenticator/bevestigen', { cookie: trainer.cookie, body: { code: generateTotp(setup.data.secret, now) } })
    expect(confirm.status).toBe(200)

    now = new Date(now.getTime() + 60 * 1000)
    const step = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })
    expect(step.data.stap).toBe('code')
    expect(cookieFrom(step)).toBeNull()
    const code = generateTotp(setup.data.secret, now)
    const done = await call(app, 'POST', '/api/portal/inloggen/code', { body: { token: step.data.token, code } })
    expect(done.status).toBe(200)
    expect(cookieFrom(done)).toBeTruthy()
    // The same code cannot be used twice.
    const step2 = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })
    const reuse = await call(app, 'POST', '/api/portal/inloggen/code', { body: { token: step2.data.token, code } })
    expect(reuse.status).toBe(401)

    const off = await call(app, 'POST', '/api/portal/authenticator/uitzetten', { cookie: cookieFrom(done), body: { wachtwoord: PASSWORD } })
    expect(off.status).toBe(200)
    expect((await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })).data.stap).toBeUndefined()
  })
})

describe('rights', () => {
  it('keeps portal and dashboard apart', async () => {
    const trainer = await newContractor(app, admin)
    expect((await call(app, 'GET', '/api/beheer/opdrachtnemers', { cookie: trainer.cookie })).status).toBe(401)
    expect((await call(app, 'GET', '/api/beheer/home', { cookie: trainer.cookie })).status).toBe(401)
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: admin })).status).toBe(401)
    expect((await call(app, 'GET', '/api/portal/onbekend', { cookie: admin })).status).toBe(401)
    expect((await call(app, 'GET', '/api/portal/onbekend', { cookie: trainer.cookie })).status).toBe(404)
  })

  it('refuses changes from another origin', async () => {
    const trainer = await newContractor(app, admin)
    const response = await call(app, 'POST', '/api/portal/wachtwoord', {
      cookie: trainer.cookie,
      headers: { origin: 'https://evil.example' },
      body: { huidigWachtwoord: PASSWORD, wachtwoord: 'nieuwWachtwoord99', wachtwoordHerhalen: 'nieuwWachtwoord99' },
    })
    expect(response.status).toBe(403)
  })

  it('a contractor can change the own password and stays logged in on this device only', async () => {
    const trainer = await newContractor(app, admin)
    const other = await call(app, 'POST', '/api/portal/inloggen', { body: { email: trainer.email, wachtwoord: PASSWORD } })
    const wrong = await call(app, 'POST', '/api/portal/wachtwoord', { cookie: trainer.cookie, body: { huidigWachtwoord: 'fout', wachtwoord: 'nieuwWachtwoord99', wachtwoordHerhalen: 'nieuwWachtwoord99' } })
    expect(wrong.status).toBe(422)
    const change = await call(app, 'POST', '/api/portal/wachtwoord', { cookie: trainer.cookie, body: { huidigWachtwoord: PASSWORD, wachtwoord: 'nieuwWachtwoord99', wachtwoordHerhalen: 'nieuwWachtwoord99' } })
    expect(change.status).toBe(200)
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: trainer.cookie })).status).toBe(200)
    expect((await call(app, 'GET', '/api/portal/ik', { cookie: cookieFrom(other) })).status).toBe(401)
  })
})
