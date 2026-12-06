// Applies the SQL migrations in ./drizzle to the database in DATABASE_URL_UNPOOLED.
// Usage: npm run db:migrate            (the real database from .env.local)
//        npm run db:migrate -- --test  (the separate test database)
import path from 'node:path'
import { migrate } from 'drizzle-orm/neon-serverless/migrator'
import { createDb } from '../server/db/client.js'
import { ROOT, loadLocalEnv, useTestDatabase, databaseNameOf } from './env.mjs'

export async function runMigrations(connectionString) {
  const { db, close } = createDb(connectionString)
  try {
    await migrate(db, { migrationsFolder: path.join(ROOT, 'drizzle') })
  } finally {
    await close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--test')) useTestDatabase()
  else loadLocalEnv()
  const url = process.env.DATABASE_URL_UNPOOLED
  await runMigrations(url)
  console.log(`Migrations applied to database "${databaseNameOf(url)}".`)
}
