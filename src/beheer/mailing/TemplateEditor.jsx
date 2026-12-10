import { useId, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, LoadState, Panel, inputClass, useAdminData, useFlash } from '../ui.jsx'
import { MAILING_STEP_LABELS, MAILING_STEPS } from '../../../shared/config.js'
import { blockerMessage, checkTemplate, renderTemplate, TEMPLATE_LIMITS, TEMPLATE_VARIABLES } from '../../../shared/mailingTemplate.js'
import MailPreview from './MailPreview.jsx'

const VARIABLE_HELP = {
  aanhef: 'voornaam, of "klant" als die ontbreekt',
  voornaam: 'voornaam',
  achternaam: 'achternaam',
  naam: 'voor en achternaam',
  kenteken: 'kenteken',
  merk: 'merk',
  model: 'model volgens de RDW, of zoals u het bij de klant heeft aangepast',
  auto: 'merk en model samen, bijvoorbeeld Mercedes-Benz C 300 E (alleen het merk als het model onbekend is)',
  dealer: 'naam van de dealer',
  link: 'de klantlink van de dealer',
}

function Editor({ brand, step, data, matrix, onSaved }) {
  const [form, setForm] = useState({ subject: data.template.subject, body: data.template.body, buttonText: data.template.buttonText })
  const [serverErrors, setServerErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [flash, showFlash] = useFlash()
  const [copyFrom, setCopyFrom] = useState('')
  const resetRef = useRef(null)
  const ids = { subject: useId(), body: useId(), buttonText: useId(), copy: useId() }
  const isStandard = brand === 'standaard'
  const brandName = isStandard ? 'Standaard' : matrix.rows.find((row) => String(row.brand.id) === brand)?.brand.name ?? 'Merk'
  const dirty = form.subject !== data.template.subject || form.body !== data.template.body || form.buttonText !== data.template.buttonText

  const check = useMemo(() => checkTemplate(form), [form])
  const rendered = useMemo(() => renderTemplate(form, data.example.values), [form, data.example.values])
  const errors = { ...serverErrors, ...check.errors }

  // Sources for "Kopieer van": Standaard and every brand with its own text, for all three steps.
  const sources = useMemo(() => {
    const list = MAILING_STEPS.map((itemStep) => ({ key: `standaard/${itemStep}`, label: `Standaard, ${MAILING_STEP_LABELS[itemStep]}` }))
    for (const row of matrix.rows) {
      for (const cell of row.cells) if (cell.own) list.push({ key: `${row.brand.id}/${cell.step}`, label: `${row.brand.name}, ${MAILING_STEP_LABELS[cell.step]}` })
    }
    return list.filter((item) => item.key !== `${brand}/${step}`)
  }, [matrix, brand, step])

  const set = (name) => (event) => {
    setServerErrors((current) => ({ ...current, [name]: undefined }))
    setForm((current) => ({ ...current, [name]: event.target.value }))
  }

  async function copy() {
    if (!copyFrom) return
    try {
      const source = await adminApi(`/mailing/templates/${copyFrom}`)
      setForm({ subject: source.template.subject, body: source.template.body, buttonText: source.template.buttonText })
      showFlash('Tekst overgenomen. Controleer hem en klik op Opslaan.')
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    }
  }

  async function save(event) {
    event.preventDefault()
    if (!check.ok) return
    setBusy(true)
    try {
      const result = await adminApi(`/mailing/templates/${brand}/${step}`, { method: 'PUT', body: form })
      onSaved({ ...data, template: result.template, own: result.own })
      showFlash(result.check.sendable ? 'Opgeslagen.' : `Opgeslagen. ${result.check.blockerMessage} Tot die tijd wordt deze mail niet verstuurd.`, result.check.sendable ? 'success' : 'error')
    } catch (error) {
      setServerErrors(error.data?.fields ?? {})
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function reset() {
    setBusy(true)
    try {
      const result = await adminApi(`/mailing/templates/${brand}/${step}`, { method: 'DELETE' })
      resetRef.current?.close()
      setForm({ subject: result.template.subject, body: result.template.body, buttonText: result.template.buttonText })
      onSaved({ ...data, template: result.template, own: false })
      showFlash(`${brandName} gebruikt weer de Standaard tekst.`)
    } catch (error) {
      resetRef.current?.close()
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    if (!check.ok) return
    try {
      const result = await adminApi(`/mailing/templates/${brand}/${step}/test`, { method: 'POST', body: form })
      showFlash(`Testmail verstuurd naar ${result.to}.`)
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    }
  }

  const blocker = blockerMessage(check.blockers)
  return (
    <div className="grid gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          {brandName}: {MAILING_STEP_LABELS[step]}
        </h2>
        {!isStandard && !data.own && <p className="text-sm text-ink-600">{brandName} heeft nog geen eigen tekst en gebruikt nu de Standaard tekst hieronder.</p>}
      </div>
      {flash}
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel>
          <form onSubmit={save} noValidate className="grid gap-4">
            {sources.length > 0 && (
              <div className="flex flex-wrap items-end gap-2">
                <label htmlFor={ids.copy} className="grid flex-1 gap-1.5 text-sm font-medium text-ink-700">
                  Kopieer van
                  <select id={ids.copy} className={inputClass} value={copyFrom} onChange={(event) => setCopyFrom(event.target.value)}>
                    <option value="">Kies een tekst</option>
                    {sources.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <ActionButton size="sm" variant="secondary" onClick={copy} disabled={!copyFrom}>
                  Overnemen
                </ActionButton>
              </div>
            )}
            <div className="grid gap-1.5">
              <label htmlFor={ids.subject} className="text-sm font-medium text-ink-700">
                Onderwerp
              </label>
              <input id={ids.subject} className={inputClass} value={form.subject} onChange={set('subject')} maxLength={TEMPLATE_LIMITS.subject + 50} aria-invalid={Boolean(errors.subject)} />
              {errors.subject && <p className="text-sm font-medium text-red-700">{errors.subject}</p>}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={ids.body} className="text-sm font-medium text-ink-700">
                Tekst
              </label>
              <textarea id={ids.body} rows={16} className={`${inputClass} leading-relaxed`} value={form.body} onChange={set('body')} aria-invalid={Boolean(errors.body)} />
              <p className="text-xs text-ink-500">Een lege regel begint een nieuwe alinea. Begin een regel met &quot;• &quot; voor een opsomming en met &quot;## &quot; voor een tussenkop.</p>
              {errors.body && <p className="text-sm font-medium text-red-700">{errors.body}</p>}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={ids.buttonText} className="text-sm font-medium text-ink-700">
                Knoptekst
              </label>
              <input id={ids.buttonText} className={inputClass} value={form.buttonText} onChange={set('buttonText')} aria-invalid={Boolean(errors.buttonText)} />
              {errors.buttonText && <p className="text-sm font-medium text-red-700">{errors.buttonText}</p>}
            </div>
            <details className="text-sm text-ink-700">
              <summary className="cursor-pointer font-medium text-ink-900">Variabelen</summary>
              <ul className="mt-2 grid gap-1">
                {TEMPLATE_VARIABLES.map((name) => (
                  <li key={name}>
                    <code className="rounded bg-ink-100 px-1">{`{{${name}}}`}</code> {VARIABLE_HELP[name]}
                  </li>
                ))}
              </ul>
            </details>
            {check.ok && blocker && (
              <p className="rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm font-medium text-flare-900" data-testid="template-blokkade">
                {blocker} Opslaan kan, verzenden pas als dit is aangepast.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <ActionButton type="submit" disabled={busy || !check.ok || !dirty}>
                {busy ? 'Bezig...' : 'Opslaan'}
              </ActionButton>
              <ActionButton variant="secondary" onClick={test} disabled={!check.ok}>
                Testmail naar mezelf
              </ActionButton>
              {!isStandard && data.own && (
                <ActionButton variant="ghost" onClick={() => resetRef.current?.open()}>
                  Terugzetten naar Standaard
                </ActionButton>
              )}
            </div>
          </form>
        </Panel>
        <div className="grid content-start gap-2">
          <p className="text-sm text-ink-600">
            Voorbeeld {data.example.example ? 'met voorbeeldgegevens' : 'met de gegevens van een klant uit de lijst'}. Het logo, de afsluiting en de afmeldregel staan vast.
          </p>
          <MailPreview subject={rendered.subject} blocks={rendered.blocks} buttonText={rendered.buttonText} dealerName={data.example.dealerName} />
        </div>
      </div>
      <ConfirmDialog ref={resetRef} title="Terugzetten naar Standaard?" confirmLabel="Terugzetten" confirmVariant="danger" onConfirm={reset} busy={busy}>
        <p>De eigen tekst van {brandName} voor de {MAILING_STEP_LABELS[step].toLowerCase()} wordt verwijderd. Daarna gebruikt {brandName} de Standaard tekst.</p>
      </ConfirmDialog>
    </div>
  )
}

function TemplateEditor() {
  const { brand, step } = useParams()
  const template = useAdminData(`/mailing/templates/${brand}/${step}`)
  const matrix = useAdminData('/mailing/templates')

  return (
    <div>
      <p className="mb-4">
        <Link to="/beheer/mailing/templates" className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Terug naar templates
        </Link>
      </p>
      <LoadState state={template}>
        {(data) =>
          // While another template loads, the previous one may still be in state: wait for the right one.
          String(data.brandId ?? 'standaard') !== brand || data.step !== step ? (
            <p role="status" className="py-8 text-ink-500">
              Bezig met laden...
            </p>
          ) : (
          <LoadState state={matrix}>
            {(matrixData) => (
              <Editor
                key={`${brand}/${step}`}
                brand={brand}
                step={step}
                data={data}
                matrix={matrixData}
                onSaved={(next) => {
                  template.setData(next)
                  matrix.reload()
                }}
              />
            )}
          </LoadState>
          )
        }
      </LoadState>
    </div>
  )
}

export default TemplateEditor
