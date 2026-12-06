export class ApiError extends Error {
  constructor(status, data) {
    super(data?.message ?? `HTTP ${status}`)
    this.status = status
    this.data = data
  }
}

// JSON fetch for the booking system API. Network failures surface as ApiError with status 0.
export async function api(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(0, { message: 'Geen verbinding. Controleer uw internetverbinding en probeer het opnieuw.' })
  }
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok) throw new ApiError(response.status, data)
  return data
}
