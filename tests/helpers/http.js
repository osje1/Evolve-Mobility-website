let ipCounter = 0

// A unique client address per call unless one is given, so rate limits only apply where a test wants them.
export function uniqueIp() {
  ipCounter += 1
  return `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`
}

export async function call(app, method, path, { body, headers = {}, ip, rawBody } = {}) {
  const init = { method, headers: { 'x-forwarded-for': ip ?? uniqueIp(), host: 'localhost:5173', ...headers } }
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
