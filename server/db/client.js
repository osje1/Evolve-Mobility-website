import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import * as schema from './schema.js'

// Node has no guaranteed global WebSocket on every runtime version, so pass one explicitly.
neonConfig.webSocketConstructor = ws

// A pool is created per request and closed afterwards. Serverless functions can be frozen between
// invocations, which breaks long lived WebSocket connections, so nothing is kept open.
export function createDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  const pool = new Pool({ connectionString, max: 3 })
  // Without a listener an idle connection error would crash the process.
  pool.on('error', () => {})
  const db = drizzle({ client: pool, schema })
  return { db, close: () => pool.end() }
}

export async function withDb(callback, connectionString) {
  const { db, close } = createDb(connectionString)
  try {
    return await callback(db)
  } finally {
    await close().catch(() => {})
  }
}

export { schema }
