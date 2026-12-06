// Drizzle wraps driver errors; the Postgres error code lives on the error or on its cause.
export function pgErrorCode(error) {
  return error?.code ?? error?.cause?.code ?? null
}

export function pgConstraint(error) {
  return error?.constraint ?? error?.cause?.constraint ?? null
}

export const UNIQUE_VIOLATION = '23505'
export const CHECK_VIOLATION = '23514'
export const FOREIGN_KEY_VIOLATION = '23503'
