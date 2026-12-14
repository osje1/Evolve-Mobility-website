import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage, portalApi } from './portalApi.js'

// Loads data from the portal API. The home screen and today's day are kept on the phone (per account), so
// they show straight away, also without internet, and are refreshed in the background. Other days are never
// stored, and everything is removed on logging out.
const CACHE_PREFIX = 'em_portal_cache:'

function readCache(key) {
  try {
    const value = localStorage.getItem(CACHE_PREFIX + key)
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data))
  } catch {
    // Storage full or private mode: the screen simply loads from the server next time.
  }
}

// Removes stored answers (all, or those for which drop(key) is true).
export function clearPortalCache(drop = () => true) {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(CACHE_PREFIX) && drop(key.slice(CACHE_PREFIX.length))) localStorage.removeItem(key)
  } catch {
    // Nothing stored.
  }
}

// cacheIf(data): store this answer only when it returns true.
export function usePortalData(path, { cacheKey, cacheIf = () => true } = {}) {
  const [state, setState] = useState(() => {
    const cached = cacheKey ? readCache(cacheKey) : null
    return { status: cached ? 'ready' : 'loading', data: cached, error: null, stale: Boolean(cached) }
  })
  const sequence = useRef(0)
  const load = useCallback(async () => {
    const request = ++sequence.current
    try {
      const data = await portalApi(path)
      if (request !== sequence.current) return data
      if (cacheKey && cacheIf(data)) writeCache(cacheKey, data)
      else if (cacheKey) clearPortalCache((key) => key === cacheKey)
      setState({ status: 'ready', data, error: null, stale: false })
      return data
    } catch (error) {
      if (request === sequence.current) setState((current) => ({ ...current, status: current.data ? 'ready' : 'error', error: errorMessage(error), errorCode: error?.data?.error }))
      return null
    }
    // cacheIf is a pure check; leaving it out of the list keeps a new function per render from reloading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, cacheKey])
  useEffect(() => {
    load()
  }, [load])
  // Back in the app (from another app or the lock screen): fetch again, so new bookings show up.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])
  return { ...state, reload: load }
}

// Pull to refresh: drag down at the top of the page. Returns the distance (for the indicator) and whether
// it is refreshing.
export function usePullToRefresh(onRefresh) {
  const [distance, setDistance] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const start = useRef(null)
  const current = useRef(0)
  useEffect(() => {
    const THRESHOLD = 70
    function onStart(event) {
      start.current = window.scrollY <= 0 && !refreshing ? event.touches[0].clientY : null
    }
    function onMove(event) {
      if (start.current === null) return
      const delta = event.touches[0].clientY - start.current
      current.current = delta > 0 ? Math.min(delta * 0.5, 100) : 0
      setDistance(current.current)
    }
    async function onEnd() {
      if (start.current === null) return
      start.current = null
      const pulled = current.current
      current.current = 0
      setDistance(0)
      if (pulled >= THRESHOLD / 1.4) {
        setRefreshing(true)
        try {
          await onRefresh()
        } finally {
          setRefreshing(false)
        }
      }
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
    }
  }, [onRefresh, refreshing])
  return { distance, refreshing }
}
