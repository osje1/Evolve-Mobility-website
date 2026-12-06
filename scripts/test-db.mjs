// Creates (once) and resets the separate test database "evolve_test" on the same Neon server.
// Refuses to touch any database with another name.
import { neon } from '@neondatabase/serverless'
import { runMigrations } from './migrate.mjs'
import { TEST_DATABASE_NAME, assertTestDatabase, loadLocalEnv, useTestDatabase, withDatabaseName } from './env.mjs'

export async function ensureTestDatabase() {
  loadLocalEnv()
  const adminUrl = withDatabaseName(process.env.DATABASE_URL_UNPOOLED, 'neondb')
  const sql = neon(adminUrl)
  const rows = await sql`select 1 from pg_database where datname = ${TEST_DATABASE_NAME}`
  if (rows.length === 0) {
    await sql.query(`create database "${TEST_DATABASE_NAME}"`)
  }
}

export async function resetTestDatabase() {
  useTestDatabase()
  await ensureTestDatabase()
  const url = process.env.DATABASE_URL_UNPOOLED
  assertTestDatabase(url)
  const sql = neon(url)
  await sql.query('drop schema if exists drizzle cascade')
  await sql.query('drop schema if exists public cascade')
  await sql.query('create schema public')
  await runMigrations(url)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await resetTestDatabase()
  console.log(`Test database "${TEST_DATABASE_NAME}" reset and migrated.`)
}
