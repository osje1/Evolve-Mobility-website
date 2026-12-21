import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import * as schema from './schema.js'

// Node has no guaranteed global WebSocket on every runtime version, so pass one explicitly.
neonConfig.webSocketConstructor = ws

// A pool is created per request and closed afterwards. Serverless functions can be frozen between
// invocations, which breaks long lived WebSocket connections, so nothing is kept open.
const CLOSE_TIMEOUT_MS = 2000
// When opening a connection takes longer than this, a second one is opened alongside.
const HEDGE_AFTER_MS = 700

export function createDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  // Time limits so a broken connection fails fast instead of hanging the request.
  const pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 10000, query_timeout: 20000 })
  // Without a listener an idle connection error would crash the process.
  pool.on('error', () => {})
  const db = drizzle({ client: pool, schema })
  // pool.end() waits for every socket to close. On a dead connection that can take as long as the
  // operating system's TCP timeout (about 15 minutes), so closing is capped. A connection that is still
  // being opened is dropped at once: nothing was sent on it, and waiting for it would delay the response.
  const close = () => {
    for (const client of pool._clients ?? []) {
      if (!client._connected) client.connection?.stream?.destroy?.()
    }
    return Promise.race([
      pool.end().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, CLOSE_TIMEOUT_MS).unref?.()),
    ])
  }
  const connectOnce = async () => {
    const client = await pool.connect()
    client.release()
  }
  // Now and then opening a connection hangs for 3 to 5 seconds (a lost network packet), while a second
  // connection opened at that moment is there in 0.1 s. So when the first one is not there after
  // HEDGE_AFTER_MS, a second one is opened alongside and the first to succeed wins. Nothing has been sent
  // to the database yet, so this is always safe.
  const connect = () =>
    new Promise((resolve, reject) => {
      let hedged = false
      const first = connectOnce()
      const timer = setTimeout(() => {
        hedged = true
        Promise.any([first, connectOnce()]).then(resolve, (error) => reject(error.errors[0]))
      }, HEDGE_AFTER_MS)
      timer.unref?.()
      first.then(
        () => {
          clearTimeout(timer)
          resolve()
        },
        (error) => {
          if (hedged) return
          clearTimeout(timer)
          reject(error)
        },
      )
    })
  // Opens the connection up front and retries once if that fails. Errors during a query are never retried.
  // Afterwards the request only uses the connection(s) opened here: queries started at the same time wait
  // for a free one (a few milliseconds) instead of opening a new connection that might hang.
  const ready = async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        await connect()
        pool.options.max = Math.max(1, pool._clients?.length ?? 1)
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
