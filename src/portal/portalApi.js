import { api, ApiError } from '../lib/apiClient.js'

// Same prefix as in usePortalData.js; kept here so this module has no dependencies.
function clearStoredData() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('em_portal_cache:')) localStorage.removeItem(key)
  } catch {
    // Nothing stored.
  }
}

const OFFLINE_MESSAGE = 'Geen verbinding. Controleer je internetverbinding en probeer het opnieuw.'

// API calls for the portal. A 401 means the session is gone: back to the login page.
export async function portalApi(path, options) {
  try {
    return await api(`/api/portal${path}`, options)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !options?.public) {
      clearStoredData()
      window.location.assign('/portal/inloggen')
      return new Promise(() => {})
    }
    if (error instanceof ApiError && error.status === 0) throw new ApiError(0, { message: OFFLINE_MESSAGE })
    throw error
  }
}

export function errorMessage(error, fallback = 'Er ging iets mis. Probeer het opnieuw.') {
  return error instanceof ApiError ? (error.data?.message ?? fallback) : fallback
}

export function fieldErrorsOf(error) {
  return error instanceof ApiError ? (error.data?.fields ?? {}) : {}
}

// Tokens in links sit after # so they never reach server logs.
export function hashToken() {
  const value = window.location.hash.replace(/^#/, '')
  return /^[A-Za-z0-9_-]{40,64}$/.test(value) ? value : ''
}

export function clearHash() {
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
}
