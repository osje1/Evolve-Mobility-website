// Mail transports:
// - resend: real delivery via the Resend API (default on Vercel)
// - file:   writes each mail as JSON into MAIL_OUTBOX_DIR (default locally, used by end to end tests)
// - memory: keeps mails in memory (API tests), can simulate failures
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { MAIL_FROM, MAIL_REPLY_TO } from '../../shared/config.js'

export const memoryOutbox = []
let memoryFailure = false

export function setMemoryFailure(value) {
  memoryFailure = value
}

export function clearMemoryOutbox() {
  memoryOutbox.length = 0
}

function transportName() {
  return process.env.MAIL_TRANSPORT ?? (process.env.VERCEL ? 'resend' : 'file')
}

async function sendWithResend(message) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { ok: false, error: 'resend_no_api_key' }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: MAIL_FROM,
        reply_to: MAIL_REPLY_TO,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: (message.attachments ?? []).map((attachment) => ({
          filename: attachment.filename,
          content: Buffer.from(attachment.content, 'utf8').toString('base64'),
          content_type: attachment.contentType,
        })),
      }),
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return { ok: false, error: `resend_http_${response.status}` }
    const data = await response.json().catch(() => ({}))
    return { ok: true, id: data.id ?? null }
  } catch (error) {
    return { ok: false, error: error?.name === 'TimeoutError' ? 'resend_timeout' : 'resend_network' }
  }
}

async function sendToFile(message) {
  const directory = process.env.MAIL_OUTBOX_DIR ?? '.mail-outbox'
  await mkdir(directory, { recursive: true })
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const record = { id, from: MAIL_FROM, replyTo: MAIL_REPLY_TO, sentAt: new Date().toISOString(), ...message }
  await writeFile(path.join(directory, `${id}.json`), JSON.stringify(record, null, 2))
  return { ok: true, id }
}

// message: { to, subject, html, text, attachments?: [{ filename, content, contentType }] }
// Never throws: returns { ok, id } or { ok: false, error } with a short technical code.
export async function sendMail(message) {
  const transport = transportName()
  try {
    if (transport === 'resend') return await sendWithResend(message)
    if (transport === 'file') return await sendToFile(message)
    if (transport === 'memory') {
      if (memoryFailure) return { ok: false, error: 'memory_simulated_failure' }
      memoryOutbox.push({ from: MAIL_FROM, replyTo: MAIL_REPLY_TO, ...message })
      return { ok: true, id: `memory-${memoryOutbox.length}` }
    }
    return { ok: false, error: 'unknown_transport' }
  } catch {
    return { ok: false, error: `${transport}_exception` }
  }
}
