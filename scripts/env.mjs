// Loads .env.local for local scripts. Values already present in process.env are kept.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const TEST_DATABASE_NAME = 'evolve_test'

export function loadLocalEnv() {
  const file = path.join(ROOT, '.env.local')
  if (existsSync(file)) process.loadEnvFile(file)
}

export function withDatabaseName(connectionString, name) {
  const url = new URL(connectionString)
  url.pathname = `/${name}`
  return url.toString()
}

export function databaseNameOf(connectionString) {
  return decodeURIComponent(new URL(connectionString).pathname.slice(1))
}

// Points DATABASE_URL and DATABASE_URL_UNPOOLED at the separate test database.
export function useTestDatabase() {
  loadLocalEnv()
  if (!process.env.DATABASE_URL || !process.env.DATABASE_URL_UNPOOLED) {
    throw new Error('DATABASE_URL and DATABASE_URL_UNPOOLED are required (see .env.local)')
  }
  if (databaseNameOf(process.env.DATABASE_URL) !== TEST_DATABASE_NAME) {
    process.env.DATABASE_URL = withDatabaseName(process.env.DATABASE_URL, TEST_DATABASE_NAME)
    process.env.DATABASE_URL_UNPOOLED = withDatabaseName(process.env.DATABASE_URL_UNPOOLED, TEST_DATABASE_NAME)
  }
}

export function assertTestDatabase(connectionString) {
  const name = databaseNameOf(connectionString)
  if (name !== TEST_DATABASE_NAME) {
    throw new Error(`Refusing to run: expected database "${TEST_DATABASE_NAME}" but got "${name}"`)
  }
}
