// Logging without personal data. Database errors from Drizzle contain the query parameters in their
// message (names, e-mail addresses), so only codes and constraint names are logged.
import { pgConstraint, pgErrorCode } from '../db/errors.js'

export function logError(context, error) {
  const entry = { context, name: error?.name ?? 'Error' }
  const code = pgErrorCode(error)
  const message = String(error?.message ?? error)
  // Query errors carry the SQL and its parameters (personal data) in their message: never log those.
  const isQueryError = error?.name === 'DrizzleQueryError' || message.startsWith('Failed query') || /\bparams:/.test(message)
  if (code) {
    entry.pgCode = code
    entry.constraint = pgConstraint(error)
  }
  if (isQueryError) {
    entry.cause = error?.cause?.message ? String(error.cause.message).slice(0, 120).replace(/".*?"/g, '"..."') : null
  } else if (!code) {
    entry.message = message.slice(0, 300)
  }
  console.error('[reserveersysteem]', JSON.stringify(entry))
}

export function logInfo(context, details = {}) {
  console.log('[reserveersysteem]', JSON.stringify({ context, ...details }))
}
