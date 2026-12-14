import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import SignaturePad from '../ui/SignaturePad.jsx'
import { formatDateLong } from '../../shared/time.js'
import { useProfile } from './PortalApp.jsx'
import { errorMessage } from './portalApi.js'
import { submitPresence, usePresenceQueue, withQueued } from './presenceQueue.js'
import { Skeleton } from './ui.jsx'
import { usePortalData } from './usePortalData.js'

const bigButton =
  'flex min-h-24 flex-1 items-center justify-center rounded-3xl text-2xl font-semibold shadow-raised transition-transform duration-150 ease-premium active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-flare-500 focus-visible:ring-offset-2 disabled:opacity-60'

// Presence of one customer: "Aanwezig?" with Ja and Nee. Nee is saved at once; Ja opens the signature.
function PresencePage() {
  const { id, bookingId } = useParams()
  const navigate = useNavigate()
  const { profile } = useProfile()
  // The same stored day as the day overview, so this also opens without internet.
  const state = usePortalData(`/dagen/${id}`, { cacheKey: `dag:${profile.id}:${id}`, cacheIf: (day) => day.isToday })
  const queue = usePresenceQueue(profile.id)
  const [step, setStep] = useState('vraag')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [signed, setSigned] = useState(false)
  const pad = useRef(null)
  const day = state.data

  if (!day) {
    if (state.status === 'error') return <Notice tone="error">{state.error}</Notice>
    return <Skeleton rows={2} />
  }
  const customer = withQueued(day.customers, queue).find((item) => String(item.id) === bookingId)
  const back = () => navigate(`/portal/dag/${id}#klant-${bookingId}`, { replace: true })

  if (!customer || !day.canRegister) {
    return (
      <div className="grid gap-4">
        <Notice tone="warning">{!customer ? 'Deze klant staat niet (meer) op je lijst.' : day.finalized ? 'Deze dag is afgerond. Neem contact op met Evolve Mobility om iets te wijzigen.' : 'Je kunt de aanwezigheid alleen op de dag zelf registreren.'}</Notice>
        <ActionButton variant="secondary" onClick={back}>
          Terug naar de dag
        </ActionButton>
      </div>
    )
  }

  async function save(status) {
    setBusy(true)
    setError(null)
    try {
      await submitPresence(profile.id, { planningId: id, bookingId, customerName: customer.name, status, signature: status === 'aanwezig' ? pad.current.toPng() : null })
      back()
    } catch (caught) {
      setError(errorMessage(caught))
      setBusy(false)
    }
  }

  if (customer.presence === 'aanwezig' && !customer.unsent) {
    return (
      <div className="grid gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{customer.name}</h1>
        <Notice tone="success">Deze klant is aanwezig gemeld met handtekening. Dat kan niet meer worden gewijzigd.</Notice>
        <ActionButton variant="secondary" onClick={back}>
          Terug naar de dag
        </ActionButton>
      </div>
    )
  }

  if (step === 'tekenen') {
    return (
      <div className="grid gap-4">
        <header>
          <p className="text-sm text-ink-500">{formatDateLong(day.date)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{customer.name}</h1>
          <p className="mt-1 text-ink-600">Laat de klant hieronder tekenen met de vinger.</p>
        </header>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="grid gap-2">
          <SignaturePad ref={pad} label={`Handtekening van ${customer.name}`} onChange={(isEmpty) => setSigned(!isEmpty)} className="h-60 sm:h-72" />
          <div className="flex items-center justify-between text-sm text-ink-600">
            <span>
              {customer.name}, {formatDateLong(day.date)}
            </span>
            <button type="button" className="min-h-11 rounded-full px-4 font-semibold text-ink-800 hover:bg-ink-100" onClick={() => pad.current.clear()}>
              Wissen
            </button>
          </div>
        </div>
        <ActionButton fullWidth onClick={() => save('aanwezig')} disabled={!signed || busy}>
          {busy ? 'Opslaan...' : 'Handtekening opslaan'}
        </ActionButton>
        <ActionButton fullWidth variant="ghost" onClick={() => setStep('vraag')} disabled={busy}>
          Terug
        </ActionButton>
      </div>
    )
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-sm text-ink-500">
          {formatDateLong(day.date)}, {customer.startTime}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{customer.name}</h1>
        {customer.licensePlate && <p className="mt-1 font-heading font-semibold tracking-wider text-ink-700">{customer.licensePlate}</p>}
      </header>
      {customer.presence === 'niet_aanwezig' && <Notice>Deze klant staat op niet aanwezig. Is de klant toch gekomen? Tik dan op Ja.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <h2 className="text-center text-3xl font-semibold">Aanwezig?</h2>
      <div className="flex gap-4">
        <button type="button" className={`${bigButton} bg-emerald-700 text-white`} onClick={() => setStep('tekenen')} disabled={busy}>
          Ja
        </button>
        {customer.presence !== 'niet_aanwezig' && (
          <button type="button" className={`${bigButton} bg-ink-950 text-white`} onClick={() => save('niet_aanwezig')} disabled={busy}>
            {busy ? '...' : 'Nee'}
          </button>
        )}
      </div>
      <ActionButton variant="ghost" onClick={back} disabled={busy}>
        Annuleren
      </ActionButton>
    </div>
  )
}

export default PresencePage
