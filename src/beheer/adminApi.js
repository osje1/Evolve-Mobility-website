import { api, ApiError } from '../lib/apiClient.js'

// API calls for the dashboard. A 401 means the session is gone: back to the login page,
// remembering where the user was.
export async function adminApi(path, options) {
  try {
    return await api(`/api/beheer${path}`, options)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const back = window.location.pathname + window.location.search
      window.location.assign(`/beheer/inloggen?terug=${encodeURIComponent(back)}`)
      return new Promise(() => {})
    }
    throw error
  }
}

export function errorMessage(error, fallback = 'Er ging iets mis. Probeer het opnieuw.') {
  return error instanceof ApiError ? (error.data?.message ?? fallback) : fallback
}

