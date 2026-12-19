// Helpers shared by the portal routes (contractors) and the dashboard routes about contractors.
import { HttpError, json, readJson } from '../http.js'
import { fieldErrors } from '../../shared/validation.js'
import { isValidDate } from '../../shared/time.js'
import { AdminError } from '../services/admin/bookings.js'
import { PortalError } from '../portal/auth.js'
import { PresenceError } from '../portal/presence.js'
import { OverviewError } from '../portal/overview.js'

export async function parseBody(schema, request, options) {
  const result = schema.safeParse(await readJson(request, options))
  if (!result.success) {
    throw new HttpError(422, { error: 'validation', message: 'Controleer de gemarkeerde velden.', fields: fieldErrors(result.error) })
  }
  return result.data
}

export function toId(value) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw new HttpError(404, { error: 'not_found', message: 'Niet gevonden.' })
  return id
}

export function toDate(value) {
  if (!isValidDate(value)) throw new HttpError(404, { error: 'not_found', message: 'Niet gevonden.' })
  return value
}

// Turns the known service errors into JSON responses.
export function handled(handler) {
  return async (args) => {
    try {
      return await handler(args)
    } catch (error) {
      if (error instanceof PortalError) {
        return json(error.status, { error: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) })
      }
      if (error instanceof PresenceError || error instanceof OverviewError) return json(error.status, { error: error.code, message: error.message })
      if (error instanceof AdminError) return json(error.status, { error: error.code, message: error.message, ...(error.extra ?? {}) })
      throw error
    }
  }
}
