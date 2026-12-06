// Logging without personal data. Database errors from Drizzle contain the query parameters in their
// message (names, e-mail addresses), so only codes and constraint names are logged.
import { pgConstraint, pgErrorCode } from '../db/errors.js'

export function logError(context, error) {
  const entry = { context, name: error?.name ?? 'Error' }
  const code = pgErrorCode(error)
  if (code) {
    entry.pgCode = code
    entry.constraint = pgConstraint(error)
  } else if (error?.name !== 'DrizzleQueryError') {
    entry.message = String(error?.message ?? error).slice(0, 300)
  }
  console.error('[reserveersysteem]', JSON.stringify(entry))
}

export function logInfo(context, details = {}) {
  console.log('[reserveersysteem]', JSON.stringify({ context, ...details }))
}
