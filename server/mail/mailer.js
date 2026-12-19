// Mail transports:
// - resend: real delivery via the Resend API (default on Vercel)
// - file:   writes each mail as JSON into MAIL_OUTBOX_DIR (default locally, used by end to end tests)
// - memory: keeps mails in memory (API tests), can simulate failures
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { MAIL_FROM, MAIL_REPLY_TO } from '../../shared/config.js'

export const memoryOutbox = []
let memoryFailure = false
const memoryKeys = new Map()
const fileKeys = new Map()

// false, true (a refusal), or a result object to return, such as { ok: false, error, status, outcome }.
export function setMemoryFailure(value) {
  memoryFailure = value
}

export function clearMemoryOutbox() {
  memoryOutbox.length = 0
  memoryKeys.clear()
}

// The test server forgets the idempotency keys of the file transport when a test empties the database,
// because the send ids (and so the keys) start again at 1. In production ids are never reused.
export function clearFileKeys() {
  fileKeys.clear()
}

function transportName() {
  return process.env.MAIL_TRANSPORT ?? (process.env.VERCEL ? 'resend' : 'file')
}

// Pause between mails sent one after another (for example to every customer of a cancelled day). Resend
// allows only a few requests per second; local transports need no pause.
export function mailGapMs() {
  return transportName() === 'resend' ? 600 : 0
}

// Resend error names for a reused idempotency key: the first request was (or is being) handled.
const IDEMPOTENCY_CONFLICTS = new Set(['invalid_idempotent_request', 'concurrent_idempotent_requests'])

async function sendWithResend(message) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { ok: false, error: 'resend_no_api_key', outcome: 'refused' }
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: message.from ?? MAIL_FROM,
        reply_to: message.replyTo ?? MAIL_REPLY_TO,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.headers ? { headers: message.headers } : {}),
        attachments: (message.attachments ?? []).map((attachment) => ({
          filename: attachment.filename,
          content: Buffer.from(attachment.content, 'utf8').toString('base64'),
          content_type: attachment.contentType,
        })),
      }),
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      const name = typeof data?.name === 'string' ? data.name.slice(0, 60) : null
      // A reused idempotency key: the original request was handled or is still running. A server error
      // (5xx) may come after the mail was accepted. In both cases the outcome of this mail is not known.
      // Everything else (4xx) is a definite refusal.
      const outcome = IDEMPOTENCY_CONFLICTS.has(name) || response.status >= 500 ? 'unknown' : 'refused'
      return { ok: false, error: `resend_http_${response.status}${name ? `_${name}` : ''}`, status: response.status, name, outcome }
    }
    const data = await response.json().catch(() => ({}))
    return { ok: true, id: data.id ?? null }
  } catch (error) {
    // No answer: Resend may or may not have accepted the mail.
    return { ok: false, error: error?.name === 'TimeoutError' ? 'resend_timeout' : 'resend_network', outcome: 'unknown' }
  }
}

async function sendToFile(message) {
  const directory = process.env.MAIL_OUTBOX_DIR ?? '.mail-outbox'
  await mkdir(directory, { recursive: true })
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const record = { id, from: MAIL_FROM, replyTo: MAIL_REPLY_TO, sentAt: new Date().toISOString(), ...message }
  // Same idempotency behaviour as Resend: a key that was used before returns the first result.
  if (message.idempotencyKey) {
    const known = fileKeys.get(message.idempotencyKey)
    if (known) return { ok: true, id: known }
    fileKeys.set(message.idempotencyKey, id)
  }
  await writeFile(path.join(directory, `${id}.json`), JSON.stringify(record, null, 2))
  return { ok: true, id }
}

// message: { to, subject, html, text, attachments?: [{ filename, content, contentType }],
//            from?, replyTo?, headers?: { name: value }, idempotencyKey? }
// Never throws: returns { ok, id } or { ok: false, error, outcome } with a short technical code.
// outcome 'refused': the mail was certainly not sent. 'unknown': no answer, it may have been sent.
export async function sendMail(message) {
  const transport = transportName()
  try {
    if (transport === 'resend') return await sendWithResend(message)
    if (transport === 'file') return await sendToFile(message)
    if (transport === 'memory') {
      if (memoryFailure === true) return { ok: false, error: 'memory_simulated_failure', outcome: 'refused' }
      if (typeof memoryFailure === 'function') {
        const result = await memoryFailure(message)
        if (result) return result
      } else if (memoryFailure) {
        return memoryFailure
      }
      if (message.idempotencyKey && memoryKeys.has(message.idempotencyKey)) return { ok: true, id: memoryKeys.get(message.idempotencyKey) }
      memoryOutbox.push({ from: MAIL_FROM, replyTo: MAIL_REPLY_TO, ...message })
      const id = `memory-${memoryOutbox.length}`
      if (message.idempotencyKey) memoryKeys.set(message.idempotencyKey, id)
      return { ok: true, id }
    }
    return { ok: false, error: 'unknown_transport', outcome: 'refused' }
  } catch {
    return { ok: false, error: `${transport}_exception`, outcome: 'unknown' }
  }
}
