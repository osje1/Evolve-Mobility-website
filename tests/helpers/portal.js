// Helpers for portal tests: invitations through the dashboard API and sign up through the portal API.
import { call } from './http.js'

let counter = 0

export function cookieFrom(response, name = 'em_portal') {
  const header = response.headers.get('set-cookie') ?? ''
  const match = new RegExp(`${name}=([^;]*)`).exec(header)
  return match ? `${name}=${match[1]}` : null
}

export async function createInvite(app, adminCookie, note) {
  const response = await call(app, 'POST', '/api/beheer/opdrachtnemers/uitnodigingen', { cookie: adminCookie, body: { notitie: note ?? null } })
  if (response.status !== 201) throw new Error(`Invite failed: ${response.status} ${JSON.stringify(response.data)}`)
  return { ...response.data, token: response.data.url.split('#')[1] }
}

export const PASSWORD = 'eenGoedWachtwoord1'

export function signupBody(token, overrides = {}) {
  counter += 1
  return {
    token,
    voornaam: 'Sanne',
    achternaam: `Trainer${counter}`,
    email: `trainer${counter}@voorbeeld.nl`,
    telefoon: '06 1234 5678',
    wachtwoord: PASSWORD,
    wachtwoordHerhalen: PASSWORD,
    ...overrides,
  }
}

// Invites and signs up a new contractor; returns { cookie, letter, email, id }.
export async function newContractor(app, adminCookie, overrides = {}) {
  const invite = await createInvite(app, adminCookie)
  const body = signupBody(invite.token, overrides)
  const response = await call(app, 'POST', '/api/portal/aanmelden', { body })
  if (response.status !== 200) throw new Error(`Sign up failed: ${response.status} ${JSON.stringify(response.data)}`)
  const cookie = cookieFrom(response)
  const me = await call(app, 'GET', '/api/portal/ik', { cookie })
  return { cookie, letter: response.data.letter, email: body.email, id: me.data.id, firstName: body.voornaam, lastName: body.achternaam }
}
