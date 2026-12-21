import { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

// "Hervat uitnodigingen" for a selection ({ ids } or { filters }). First shows what will happen. Customers
// who unsubscribed themselves (link in the mail or a spam report) get a warning and are only resumed when the
// admin ticks that the customer asked for it; otherwise they are skipped.
const ResumeDialog = forwardRef(function ResumeDialog({ selection, onDone }, ref) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [preview, setPreview] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  useImperativeHandle(ref, () => ({
    open: async () => {
      setPreview(null)
      setConfirmed(false)
      setMessage(null)
      dialogRef.current?.showModal()
      try {
        setPreview(await adminApi('/mailing/klanten/hervatten/voorbeeld', { method: 'POST', body: selection }))
      } catch (error) {
        setMessage(errorMessage(error))
      }
    },
  }))

  async function confirm() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await adminApi('/mailing/klanten/hervatten', { method: 'POST', body: { ...selection, bevestigAfmelding: confirmed } })
      dialogRef.current?.close()
      onDone(result)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const willResume = preview ? preview.resumable + (confirmed ? preview.selfUnsubscribed : 0) : 0
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-[min(36rem,calc(100vw-2rem))] rounded-3xl border border-ink-100 bg-white p-0 text-ink-800 shadow-floating backdrop:bg-ink-950/50"
    >
      <div className="grid max-h-[85vh] gap-5 overflow-y-auto p-6">
        <h2 id={titleId} className="text-xl font-semibold tracking-tight">
          Uitnodigingen hervatten
        </h2>
        {!preview && !message && <p role="status">Bezig met controleren...</p>}
        {preview && (
          <div className="grid gap-3 text-sm" role="status">
            <p className="text-base">
              <strong data-testid="hervat-aantal">{willResume}</strong> van de {plural(preview.total, 'geselecteerde klant wordt', 'geselecteerde klanten worden')} hervat.
            </p>
            <p className="text-ink-700">
              Het schema gaat verder vanaf vandaag: de volgende herinnering wordt gepland vanaf het moment van hervatten. Gemiste herinneringen worden niet ingehaald. Een
              klant die nog geen uitnodiging kreeg, staat weer op Nieuw.
            </p>
            {preview.notStopped > 0 && <p className="text-ink-700">{plural(preview.notStopped, 'klant is', 'klanten zijn')} niet gestopt en blijft zoals het is.</p>}
          </div>
        )}
        {preview && preview.selfUnsubscribed > 0 && (
          <div className="grid gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" data-testid="hervat-waarschuwing">
            <p className="font-semibold">
              Let op: {plural(preview.selfUnsubscribed, 'klant heeft', 'klanten hebben')} zich zelf afgemeld, via de link in de mail of door de mail als spam te melden.
            </p>
            <p>
              Hervat alleen als de klant zelf heeft gevraagd weer uitnodigingen te ontvangen. Het e-mailadres gaat dan van de afmeldlijst af. Zonder vinkje{' '}
              {preview.selfUnsubscribed === 1 ? 'wordt deze klant' : 'worden deze klanten'} overgeslagen.
            </p>
            <label className="flex items-start gap-2 font-medium">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-flare-700" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              De klant heeft zelf gevraagd weer uitnodigingen te ontvangen
            </label>
          </div>
        )}
        {message && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
            {message}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <ActionButton variant="secondary" onClick={() => dialogRef.current?.close()}>
            Terug
          </ActionButton>
          <ActionButton onClick={confirm} disabled={busy || !preview || willResume === 0}>
            {busy ? 'Bezig...' : willResume > 0 ? `Hervat ${plural(willResume, 'klant', 'klanten')}` : 'Hervatten'}
          </ActionButton>
        </div>
      </div>
    </dialog>
  )
})

export default ResumeDialog

// Flash text after resuming.
export function resumeResultText(result) {
  const parts = [`Uitnodigingen hervat voor ${plural(result.resumed, 'klant', 'klanten')}.`]
  if (result.skippedSelfUnsubscribed) parts.push(`${plural(result.skippedSelfUnsubscribed, 'klant', 'klanten')} overgeslagen: zelf afgemeld.`)
  if (result.notStopped) parts.push(`${plural(result.notStopped, 'klant was', 'klanten waren')} niet gestopt.`)
  return parts.join(' ')
}
