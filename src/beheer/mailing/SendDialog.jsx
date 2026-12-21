import { forwardRef, useId, useImperativeHandle, useMemo, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { inputClass } from '../ui.jsx'
import { formatDateMedium } from '../../../shared/time.js'
import { blockerMessage, checkTemplate, renderTemplate, TEMPLATE_LIMITS } from '../../../shared/mailingTemplate.js'
import MailPreview from './MailPreview.jsx'

// Edit the invitation of one brand right before sending. Saved as that brand's own text, so the
// Standaard text of the other brands does not change without notice.
function QuickEdit({ edit, onCancel, onSaved }) {
  const [form, setForm] = useState({ subject: edit.data.template.subject, body: edit.data.template.body, buttonText: edit.data.template.buttonText })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const ids = { subject: useId(), body: useId(), buttonText: useId() }
  const check = useMemo(() => checkTemplate(form), [form])
  const rendered = useMemo(() => renderTemplate(form, edit.data.example.values), [form, edit.data.example.values])
  const blocker = blockerMessage(check.blockers)
  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }))

  async function save() {
    if (!check.ok) return
    setBusy(true)
    setMessage(null)
    try {
      await adminApi(`/mailing/templates/${edit.brand.id}/uitnodiging`, { method: 'PUT', body: form })
      onSaved(edit.brand)
    } catch (error) {
      setMessage(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4" data-testid="snel-wijzigen">
      <div>
        <p className="text-base font-semibold text-ink-950">Uitnodiging voor {edit.brand.name} wijzigen</p>
        <p className="text-sm text-ink-600">
          {edit.data.own
            ? `Dit past de eigen tekst van ${edit.brand.name} aan. Hij blijft ook bewaard bij Templates.`
            : `${edit.brand.name} gebruikt nu de Standaard tekst. Na opslaan krijgt ${edit.brand.name} een eigen tekst. De Standaard tekst voor andere merken blijft gelijk.`}
        </p>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={ids.subject} className="text-sm font-medium text-ink-700">
          Onderwerp
        </label>
        <input id={ids.subject} className={inputClass} value={form.subject} onChange={set('subject')} maxLength={TEMPLATE_LIMITS.subject + 50} aria-invalid={Boolean(check.errors.subject)} />
        {check.errors.subject && <p className="text-sm font-medium text-red-700">{check.errors.subject}</p>}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={ids.body} className="text-sm font-medium text-ink-700">
          Tekst
        </label>
        <textarea id={ids.body} rows={12} className={`${inputClass} leading-relaxed`} value={form.body} onChange={set('body')} aria-invalid={Boolean(check.errors.body)} />
        <p className="text-xs text-ink-500">Een lege regel begint een nieuwe alinea. Begin een regel met &quot;• &quot; voor een opsomming en met &quot;## &quot; voor een tussenkop.</p>
        {check.errors.body && <p className="text-sm font-medium text-red-700">{check.errors.body}</p>}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={ids.buttonText} className="text-sm font-medium text-ink-700">
          Knoptekst
        </label>
        <input id={ids.buttonText} className={inputClass} value={form.buttonText} onChange={set('buttonText')} aria-invalid={Boolean(check.errors.buttonText)} />
        {check.errors.buttonText && <p className="text-sm font-medium text-red-700">{check.errors.buttonText}</p>}
      </div>
      {check.ok && blocker && <p className="rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm font-medium text-flare-900">{blocker}</p>}
      <div className="grid gap-2">
        <p className="text-sm font-medium text-ink-900">Voorbeeld:</p>
        <MailPreview subject={rendered.subject} blocks={rendered.blocks} buttonText={rendered.buttonText} dealerName={edit.data.example.dealerName} />
      </div>
      {message && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {message}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ActionButton variant="secondary" onClick={onCancel} disabled={busy}>
          Annuleren
        </ActionButton>
        <ActionButton onClick={save} disabled={busy || !check.ok}>
          {busy ? 'Bezig...' : 'Opslaan en terug'}
        </ActionButton>
      </div>
    </div>
  )
}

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
  const [edit, setEdit] = useState(null)
  const [savedNote, setSavedNote] = useState(null)
  const sending = useRef(false)

  async function loadPreview() {
    setLoading(true)
    try {
      setPreview(await adminApi('/mailing/verzenden/voorbeeld', { method: 'POST', body: selection }))
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  useImperativeHandle(ref, () => ({
    open: async () => {
      setPreview(null)
      setMessage(null)
      setTestMessage(null)
      setEdit(null)
      setSavedNote(null)
      dialogRef.current?.showModal()
      await loadPreview()
    },
  }))

  async function startEdit(brand) {
    setMessage(null)
    setSavedNote(null)
    try {
      const data = await adminApi(`/mailing/templates/${brand.id}/uitnodiging`)
      setEdit({ brand, data })
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  async function editSaved(brand) {
    setEdit(null)
    setSavedNote(`De uitnodiging voor ${brand.name} is opgeslagen. Het voorbeeld hieronder is bijgewerkt.`)
    await loadPreview()
  }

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
        {edit && <QuickEdit key={edit.brand.id} edit={edit} onCancel={() => setEdit(null)} onSaved={editSaved} />}
        {!edit && loading && <p role="status">Bezig met controleren...</p>}
        {!edit && savedNote && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
            {savedNote}
          </p>
        )}
        {!edit && preview && (
          <>
            <div className="grid gap-2 text-sm" role="status">
              <p className="text-base">
                <strong data-testid="verzend-aantal">{preview.eligible}</strong> van de {preview.total} geselecteerde {preview.total === 1 ? 'klant krijgt' : 'klanten krijgen'} de
                uitnodiging.
              </p>
              {preview.stoppedSkipped > 0 && (
                <p className="font-medium text-ink-900" data-testid="verzend-gestopt">
                  {preview.stoppedSkipped} {preview.stoppedSkipped === 1 ? 'klant wordt' : 'klanten worden'} overgeslagen omdat de uitnodigingen gestopt zijn.
                </p>
              )}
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
                <ul className="grid gap-2">
                  {preview.perBrand.map((entry) => (
                    <li key={entry.brand.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className={entry.sendable ? '' : 'font-medium text-red-700'}>
                        {entry.brand.name} ({entry.count}): {entry.own ? `eigen template ${entry.brand.name}` : 'Standaard'}
                        {!entry.sendable && `. ${entry.problem}`}
                      </span>
                      <ActionButton size="sm" variant="secondary" onClick={() => startEdit(entry.brand)} aria-label={`Tekst voor ${entry.brand.name} wijzigen`}>
                        Wijzigen
                      </ActionButton>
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
        {!edit && message && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
            {message}
          </p>
        )}
        {!edit && (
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
        )}
      </div>
    </dialog>
  )
})

export default SendDialog
