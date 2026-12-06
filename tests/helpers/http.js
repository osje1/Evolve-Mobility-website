let ipCounter = 0

// A unique client address per call unless one is given, so rate limits only apply where a test wants them.
export function uniqueIp() {
  ipCounter += 1
  return `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`
}

export async function call(app, method, path, { body, headers = {}, ip, rawBody, cookie } = {}) {
  const init = {
    method,
    headers: { 'x-forwarded-for': ip ?? uniqueIp(), host: 'localhost:5173', origin: 'http://localhost:5173', ...headers },
  }
  if (init.headers.origin === null) delete init.headers.origin
  if (cookie) init.headers.cookie = cookie
  if (rawBody !== undefined) {
    init.body = rawBody
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const response = await app(new Request(`http://localhost:5173${path}`, init))
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { status: response.status, data, headers: response.headers }
}

// Logs in through the real flow (link by mail, then verify) and returns the cookie header value.
export async function login(app) {
  const { memoryOutbox } = await import('../../server/mail/mailer.js')
  const before = memoryOutbox.length
  await call(app, 'POST', '/api/beheer/inloggen', { body: { email: process.env.ADMIN_EMAIL } })
  const mail = memoryOutbox.slice(before).find((item) => item.subject.startsWith('Inloggen'))
  if (!mail) throw new Error('No login mail was sent')
  const token = /#token=([A-Za-z0-9_-]+)/.exec(mail.text)[1]
  const verified = await call(app, 'POST', '/api/beheer/inloggen/bevestigen', { body: { token } })
  const setCookie = verified.headers.get('set-cookie')
  return setCookie.split(';')[0]
}
