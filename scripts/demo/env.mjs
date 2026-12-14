// DEMO ONLY (remove before going live, see docs/portal-opdracht.md step 8a).
// Points this process at the separate demo database "evolve_demo" and makes sure nothing leaves the
// machine: mails are written to .mail-outbox/demo, every mail provider key is removed from the environment.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ROOT, databaseNameOf, loadLocalEnv, withDatabaseName } from '../env.mjs'

export const DEMO_DATABASE_NAME = 'evolve_demo'
const DEMO_DIR = path.join(ROOT, '.demo')

export function assertDemoDatabase(connectionString) {
  const name = databaseNameOf(connectionString)
  if (name !== DEMO_DATABASE_NAME) throw new Error(`Refusing to run: expected database "${DEMO_DATABASE_NAME}" but got "${name}"`)
}

export function useDemoDatabase() {
  if (process.env.VERCEL || process.env.VERCEL_ENV) throw new Error('The demo never runs on Vercel')
  loadLocalEnv()
  if (!process.env.DATABASE_URL || !process.env.DATABASE_URL_UNPOOLED) throw new Error('DATABASE_URL and DATABASE_URL_UNPOOLED are required (see .env.local)')
  // The server URL comes from .env.local; only the database name is replaced.
  process.env.DATABASE_URL = withDatabaseName(process.env.DATABASE_URL, DEMO_DATABASE_NAME)
  process.env.DATABASE_URL_UNPOOLED = withDatabaseName(process.env.DATABASE_URL_UNPOOLED, DEMO_DATABASE_NAME)
  assertDemoDatabase(process.env.DATABASE_URL)
  assertDemoDatabase(process.env.DATABASE_URL_UNPOOLED)
  // Other variables that name a database are not used by the app; remove them so nothing can pick them up.
  for (const name of Object.keys(process.env)) {
    if (/^(POSTGRES_|PG|NEON_)/.test(name)) delete process.env[name]
  }
}

export function useDemoMail() {
  process.env.MAIL_TRANSPORT = 'file'
  process.env.MAIL_OUTBOX_DIR = '.mail-outbox/demo'
  for (const name of Object.keys(process.env)) {
    if (/^(RESEND_|AWS_)/.test(name)) delete process.env[name]
  }
}

// Push keys for the demo only, kept in .demo/ (ignored by git). Created on first use.
export async function useDemoPushKeys() {
  const file = path.join(DEMO_DIR, 'vapid.json')
  if (!existsSync(file)) {
    const { default: webPush } = await import('web-push')
    mkdirSync(DEMO_DIR, { recursive: true })
    writeFileSync(file, JSON.stringify(webPush.generateVAPIDKeys(), null, 2), { mode: 0o600 })
  }
  const keys = JSON.parse(readFileSync(file, 'utf8'))
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey
  process.env.VAPID_SUBJECT = 'mailto:info@evolvemobility.nl'
}
