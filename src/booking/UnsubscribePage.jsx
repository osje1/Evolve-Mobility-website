import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import BookingLayout from './BookingLayout.jsx'
import ActionButton from '../ui/ActionButton.jsx'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { api, ApiError } from '../lib/apiClient.js'

// Page behind the unsubscribe link in mailing mails. Opening the page changes nothing (mail scanners open
// links); only the button unsubscribes, with a POST.
function UnsubscribePage() {
  usePrivatePageMeta('Afmelden | Evolve Mobility')
  const { token } = useParams()
  const [state, setState] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const path = `/api/mailing/afmelden/${encodeURIComponent(token)}`

  useEffect(() => {
    let cancelled = false
    api(path)
      .then((data) => !cancelled && setState(data.unsubscribed ? 'done' : 'ask'))
      .catch((caught) => !cancelled && setState(caught instanceof ApiError && caught.status === 404 ? 'invalid' : 'error'))
    return () => {
      cancelled = true
    }
  }, [path])

  async function unsubscribe() {
    setBusy(true)
    setError(null)
    try {
      await api(path, { method: 'POST', body: {} })
      setState('done')
    } catch {
      setError('Afmelden is niet gelukt. Probeer het opnieuw of mail naar info@evolvemobility.nl.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BookingLayout>
      <section className="mx-auto max-w-2xl px-5 py-12 sm:px-6 sm:py-20">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Afmelden</h1>
        {state === 'loading' && (
          <p role="status" className="mt-4 text-ink-600">
            Bezig met laden...
          </p>
        )}
        {state === 'ask' && (
          <div className="mt-6 grid gap-6">
            <p className="text-lg leading-relaxed text-ink-700">
              Wilt u geen uitnodiging of herinneringen meer ontvangen voor de training Elektrisch Rijden? Klik dan op de knop hieronder.
            </p>
            <ActionButton onClick={unsubscribe} disabled={busy}>
              {busy ? 'Bezig...' : 'Afmelden'}
            </ActionButton>
            {error && (
              <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
                {error}
              </p>
            )}
          </div>
        )}
        {state === 'done' && (
          <div className="mt-6 grid gap-4" role="status">
            <p className="text-lg leading-relaxed text-ink-700">U bent afgemeld. U ontvangt van ons geen uitnodigingen of herinneringen meer over de training.</p>
            <p className="text-ink-600">Wilt u de training toch volgen? Dan kunt u zich nog steeds aanmelden via de link in de eerdere mail.</p>
          </div>
        )}
        {state === 'invalid' && <p className="mt-4 text-lg text-ink-700">Deze afmeldlink is niet geldig. Mail naar info@evolvemobility.nl, dan melden wij u handmatig af.</p>}
        {state === 'error' && (
          <p role="alert" className="mt-4 text-lg text-ink-700">
            Deze pagina kon niet worden geladen. Probeer het later opnieuw of mail naar info@evolvemobility.nl.
          </p>
        )}
      </section>
    </BookingLayout>
  )
}

export default UnsubscribePage
