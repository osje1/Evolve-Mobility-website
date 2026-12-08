// Small HTTP helpers on top of the standard Request and Response objects.

export class HttpError extends Error {
  constructor(status, body) {
    super(typeof body?.message === 'string' ? body.message : `HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

const API_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
}

export function json(status, body, extraHeaders = {}) {
  const headers = new Headers({ ...API_HEADERS, ...extraHeaders })
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

export function withCookies(response, cookies) {
  for (const cookie of cookies) response.headers.append('Set-Cookie', cookie)
  return response
}

export function notFound() {
  return json(404, { error: 'not_found', message: 'Niet gevonden.' })
}

export function fileResponse(body, { contentType, filename }) {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}

const MAX_BODY_BYTES = 20 * 1024

export async function readJson(request, { maxBytes = MAX_BODY_BYTES } = {}) {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, { error: 'unsupported_media_type', message: 'Verwacht JSON.' })
  }
  const text = await request.text()
  if (text.length > maxBytes) {
    throw new HttpError(413, { error: 'payload_too_large', message: 'De aanvraag is te groot.' })
  }
  try {
    const value = JSON.parse(text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
    return value
  } catch {
    throw new HttpError(400, { error: 'invalid_json', message: 'De aanvraag kon niet worden gelezen.' })
  }
}

// On Vercel the first x-forwarded-for entry is the client address (Vercel overwrites the header).
export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return request.headers.get('x-real-ip') ?? 'unknown'
}

export function parseCookies(request) {
  const cookies = {}
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const index = part.indexOf('=')
    if (index > 0) cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim())
  }
  return cookies
}
