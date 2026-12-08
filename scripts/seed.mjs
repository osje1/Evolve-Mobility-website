// Usage: npm run db:seed            (the real database from .env.local)
//        npm run db:seed -- --test  (the separate test database)
import { withDb } from '../server/db/client.js'
import { seed } from '../server/seed.js'
import { loadLocalEnv, useTestDatabase, databaseNameOf } from './env.mjs'

if (process.argv.includes('--test')) useTestDatabase()
else loadLocalEnv()
const created = await withDb((db) => seed(db), process.env.DATABASE_URL_UNPOOLED)
console.log(`Seed on "${databaseNameOf(process.env.DATABASE_URL_UNPOOLED)}": ${created.length ? created.join(', ') : 'nothing new'}.`)
