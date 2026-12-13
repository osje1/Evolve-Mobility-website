import { useEffect, useState } from 'react'
import { applyUpdate, onUpdateReady } from './serviceWorker.js'

// Messages about the app itself: no internet, and a new version that is ready.
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

export function AppNotices() {
  const online = useOnline()
  const [updateReady, setUpdateReady] = useState(false)
  useEffect(() => onUpdateReady(setUpdateReady), [])
  return (
    <div aria-live="polite">
      {!online && (
        <p className="bg-ink-800 px-5 py-2 text-center text-sm font-medium text-white">Geen internet. Je ziet de laatst geladen gegevens.</p>
      )}
      {updateReady && (
        <button
          type="button"
          onClick={applyUpdate}
          className="block w-full bg-flare-700 px-5 py-3 text-center text-sm font-semibold text-white focus-visible:ring-inset focus-visible:ring-offset-0"
        >
          Nieuwe versie beschikbaar. Tik om te vernieuwen.
        </button>
      )}
    </div>
  )
}
