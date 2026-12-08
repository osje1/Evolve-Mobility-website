import { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { formatDateMedium } from '../../../shared/time.js'
import MailPreview from './MailPreview.jsx'

// Confirmation before sending the invitation: how many, which template per brand, an example, who is
// skipped and why, and how the daily limit spreads the mails. The send button is disabled while the
// request runs, and the server only queues customers that never had a mail, so a double click is harmless.
const SendDialog = forwardRef(function SendDialog({ selection, onSent }, ref) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [testMessage, setTestMessage] = useState(null)
  const sending = useRef(false)

  useImperativeHandle(ref, () => ({
    open: async () => {
      setPreview(null)
      setMessage(null)
      setTestMessage(null)
      setLoading(true)
      dialogRef.current?.showModal()
      try {
        setPreview(await adminApi('/mailing/verzenden/voorbeeld', { method: 'POST', body: selection }))
      } catch (error) {
        setMessage(errorMessage(error))
      } finally {
        setLoading(false)
      }
    },
  }))

  async function sendTest() {
    setTestMessage(null)
    try {
      const result = await adminApi('/mailing/verzenden/test', { method: 'POST', body: selection })
      setTestMessage({ tone: 'success', text: `Testmail voor ${result.customer} verstuurd naar ${result.to}.` })
    } catch (error) {
      setTestMessage({ tone: 'error', text: errorMessage(error) })
    }
  }

  async function confirm() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setMessage(null)
    try {
      const result = await adminApi('/mailing/verzenden', { method: 'POST', body: selection })
      dialogRef.current?.close()
      onSent(result)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const blocked = preview?.blocked
  const canSend = preview && preview.eligible > 0 && !blocked
  const throughput = preview?.throughput
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-[min(44rem,calc(100vw-1rem))] rounded-3xl border border-ink-100 bg-white p-0 text-ink-800 shadow-floating backdrop:bg-ink-950/50"
    >
      <div className="grid max-h-[85vh] gap-5 overflow-y-auto p-5 sm:p-6">
        <h2 id={titleId} className="text-xl font-semibold tracking-tight">
          Uitnodiging versturen
        </h2>
        {loading && <p role="status">Bezig met controleren...</p>}
        {preview && (
          <>
            <div className="grid gap-2 text-sm" role="status">
              <p className="text-base">
                <strong data-testid="verzend-aantal">{preview.eligible}</strong> van de {preview.total} geselecteerde {preview.total === 1 ? 'klant krijgt' : 'klanten krijgen'} de
                uitnodiging.
              </p>
              {preview.skipped.length > 0 && (
                <div>
                  <p className="font-medium text-ink-900">Overgeslagen:</p>
                  <ul className="list-disc pl-5">
                    {preview.skipped.map((item) => (
                      <li key={item.reason}>
                        {item.count} {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {preview.perBrand.length > 0 && (
              <div className="grid gap-1 text-sm">
                <p className="font-medium text-ink-900">Template per merk:</p>
                <ul className="grid gap-1">
                  {preview.perBrand.map((entry) => (
                    <li key={entry.brand.id} className={entry.sendable ? '' : 'font-medium text-red-700'}>
                      {entry.brand.name} ({entry.count}): {entry.own ? `eigen template ${entry.brand.name}` : 'Standaard'}
                      {!entry.sendable && `. ${entry.problem}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {preview.eligible > 0 && throughput && (
              <p className="text-sm text-ink-700">
                Maximaal {preview.dailyLimit} mailingmails per dag, vandaag al {preview.usedToday} verstuurd.{' '}
                {throughput.days <= 1
                  ? 'Alles kan vandaag uit.'
                  : `Verdeeld over ${throughput.days} ${preview.paused ? 'dagen' : 'verzenddagen'}, de laatste op ${formatDateMedium(throughput.lastDate)}.`}
              </p>
            )}
            {preview.paused && (
              <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                Mailing is gepauzeerd. De klanten komen in de wachtrij, maar er gaat niets uit tot u de mailing hervat.
              </p>
            )}
            {!preview.processingAllowed && (
              <p className="rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm text-flare-900">
                Dit is een preview: de klanten komen in de wachtrij en de live site verstuurt ze bij de volgende ronde.
              </p>
            )}
            {preview.example && (
              <div className="grid gap-2">
                <p className="text-sm font-medium text-ink-900">Voorbeeld voor {preview.example.customer.name || preview.example.customer.licensePlateFormatted}:</p>
                <MailPreview subject={preview.example.subject} blocks={preview.example.blocks} buttonText={preview.example.buttonText} dealerName={preview.example.dealerName} />
              </div>
            )}
            {testMessage && (
              <p role="status" className={`text-sm font-medium ${testMessage.tone === 'error' ? 'text-red-700' : 'text-emerald-800'}`}>
                {testMessage.text}
              </p>
            )}
          </>
        )}
        {message && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
            {message}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <ActionButton variant="secondary" onClick={() => dialogRef.current?.close()}>
            Terug
          </ActionButton>
          {preview && preview.total > 0 && (
            <ActionButton variant="secondary" onClick={sendTest}>
              Testmail naar mezelf
            </ActionButton>
          )}
          <ActionButton onClick={confirm} disabled={!canSend || busy}>
            {busy ? 'Bezig met versturen...' : canSend ? `Verstuur ${preview.eligible} ${preview.eligible === 1 ? 'uitnodiging' : 'uitnodigingen'}` : 'Versturen'}
          </ActionButton>
        </div>
      </div>
    </dialog>
  )
})

export default SendDialog
