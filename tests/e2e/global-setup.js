import { rm } from 'node:fs/promises'
import { resetTestDatabase } from '../../scripts/test-db.mjs'

export default async function globalSetup() {
  await resetTestDatabase()
  await rm('.mail-outbox/e2e', { recursive: true, force: true })
}
