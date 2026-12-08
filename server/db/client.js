import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import * as schema from './schema.js'

// Node has no guaranteed global WebSocket on every runtime version, so pass one explicitly.
neonConfig.webSocketConstructor = ws

// A pool is created per request and closed afterwards. Serverless functions can be frozen between
// invocations, which breaks long lived WebSocket connections, so nothing is kept open.
const CLOSE_TIMEOUT_MS = 2000

export function createDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  // Time limits so a broken connection fails fast instead of hanging the request.
  const pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 10000, query_timeout: 20000 })
  // Without a listener an idle connection error would crash the process.
  pool.on('error', () => {})
  const db = drizzle({ client: pool, schema })
  // pool.end() waits for every socket to close. On a dead connection that can take as long as the
  // operating system's TCP timeout (about 15 minutes), so closing is capped and never blocks a response.
  const close = () =>
    Promise.race([
      pool.end().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, CLOSE_TIMEOUT_MS).unref?.()),
    ])
  // Opens the first connection up front and retries once if that fails. Nothing has been sent to the
  // database at that point, so a retry is always safe. Errors during a query are never retried.
  const ready = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        const client = await pool.connect()
        client.release()
        return
      } catch (error) {
        if (attempt >= 2) throw error
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
  }
  return { db, close, ready }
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
