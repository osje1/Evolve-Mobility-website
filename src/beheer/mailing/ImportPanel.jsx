import { useEffect, useId, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import BrandCombobox from '../BrandCombobox.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { inputClass } from '../ui.jsx'
import { rdwSummary, rdwWarning } from './format.js'

const STATE_LABELS = {
  nieuw: { text: 'Wordt toegevoegd', style: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  fout: { text: 'Fout', style: 'border-red-200 bg-red-50 text-red-800' },
  dubbel: { text: 'Dubbel', style: 'border-ink-200 bg-ink-100 text-ink-700' },
  afgemeld: { text: 'Afgemeld', style: 'border-ink-200 bg-ink-100 text-ink-700' },
}
const RDW_GROUP = 10
// Leading initials such as "K. " or "J.P. " in a surname.
const INITIALS_PREFIX = /^(?:\p{Lu}\.\s*)+/u

// Paste from Excel or a CSV file, check the preview, then import. Importing never sends anything.
function ImportPanel({ overview, lists, onDone }) {
  const [form, setForm] = useState({ dealerId: overview.dealers.length === 1 ? String(overview.dealers[0].id) : '', merkId: null, lijst: '', tekst: '' })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(null)
  const [rows, setRows] = useState([])
  const [rdwDone, setRdwDone] = useState(0)
  const run = useRef(0)
  const listId = useId()
  const textId = useId()

  const dealer = overview.dealers.find((item) => String(item.id) === form.dealerId)
  useEffect(() => {
    if (dealer?.brands.length === 1 && !form.merkId) setForm((current) => ({ ...current, merkId: dealer.brands[0].id }))
  }, [dealer, form.merkId])
  useEffect(() => () => run.current++, [])

  const brandName = (id) => overview.brands.find((brand) => brand.id === id)?.name ?? ''

  async function check(event) {
    event.preventDefault()
    const fields = {}
    if (!form.dealerId) fields.dealerId = 'Kies een dealer.'
    if (!form.merkId) fields.merkId = 'Kies een merk.'
    if (!form.tekst.trim()) fields.tekst = 'Plak eerst de lijst.'
    setErrors(fields)
    if (Object.keys(fields).length) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await adminApi('/mailing/import/voorbeeld', { method: 'POST', body: { dealerId: form.dealerId, tekst: form.tekst } })
      setPreview(result)
      setRows(result.rows.map((row) => ({ ...row, merkId: null, rdw: null })))
      lookupRdw(result.rows.filter((row) => row.state === 'nieuw').map((row) => row.licensePlate))
    } catch (error) {
      setErrors(error.data?.fields ?? {})
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  // RDW in small groups, so a long list does not hit time limits and the preview fills step by step.
  async function lookupRdw(plates) {
    const current = ++run.current
    setRdwDone(0)
    for (let start = 0; start < plates.length; start += RDW_GROUP) {
      const group = plates.slice(start, start + RDW_GROUP)
      let results
      try {
        ;({ results } = await adminApi('/mailing/rdw', { method: 'POST', body: { kentekens: group } }))
      } catch {
        results = group.map((plate) => ({ plate, status: 'niet_bereikbaar' }))
      }
      if (current !== run.current) return
      const byPlate = new Map(results.map((result) => [result.plate, result]))
      setRows((existing) => existing.map((row) => (byPlate.has(row.licensePlate) && row.state === 'nieuw' ? { ...row, rdw: byPlate.get(row.licensePlate) } : row)))
      setRdwDone((done) => done + group.length)
    }
  }

  function updateRow(line, changes) {
    setRows((existing) => existing.map((row) => (row.line === line ? { ...row, ...changes } : row)))
  }

  const toImport = rows.filter((row) => row.state === 'nieuw')
  const rdwTotal = toImport.length

  async function save() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await adminApi('/mailing/import', {
        method: 'POST',
        body: {
          dealerId: form.dealerId,
          merkId: form.merkId,
          lijst: form.lijst,
          rijen: toImport.map((row) => ({
            voornaam: row.firstName,
            achternaam: row.lastName,
            email: row.email,
            kenteken: row.licensePlate,
            merkId: row.merkId ?? undefined,
            rdw: row.rdw && row.rdw.status !== 'ongeldig' ? row.rdw : undefined,
          })),
        },
      })
      onDone(result)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (!preview) {
    return (
      <form onSubmit={check} noValidate className="grid gap-4">
        <h2 className="text-lg font-semibold">Importeren</h2>
        <p className="text-sm text-ink-700">
          Kopieer de kolommen naam, e-mailadres en kenteken uit Excel en plak ze hieronder, met of zonder kopregel. Een CSV bestand kunt u openen en de inhoud plakken.
          Importeren verstuurt nog niets.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1.5 text-sm font-medium text-ink-700">
            Dealer
            <select className={inputClass} value={form.dealerId} onChange={(event) => setForm((current) => ({ ...current, dealerId: event.target.value, merkId: null }))}>
              <option value="">Kies een dealer</option>
              {overview.dealers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {errors.dealerId && <span className="font-medium text-red-700">{errors.dealerId}</span>}
          </label>
          <div className="grid content-start gap-1.5">
            <BrandCombobox label="Merk" options={overview.brands.filter((brand) => brand.active)} value={form.merkId} onChange={(merkId) => setForm((current) => ({ ...current, merkId }))} />
            {errors.merkId && <span className="text-sm font-medium text-red-700">{errors.merkId}</span>}
          </div>
          <label className="grid content-start gap-1.5 text-sm font-medium text-ink-700">
            Naam van de lijst
            <input className={inputClass} list={listId} value={form.lijst} onChange={(event) => setForm((current) => ({ ...current, lijst: event.target.value }))} placeholder="Bijvoorbeeld December" />
            <datalist id={listId}>
              {lists.filter((list) => list.name).map((list) => (
                <option key={list.name} value={list.name} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={textId} className="text-sm font-medium text-ink-700">
            Lijst plakken
          </label>
          <textarea
            id={textId}
            rows={8}
            className={`${inputClass} font-mono`}
            value={form.tekst}
            onChange={(event) => setForm((current) => ({ ...current, tekst: event.target.value }))}
            placeholder={'Naam\tE-mail\tKenteken\nJan de Vries\tjan@voorbeeld.nl\tAB-123-C'}
          />
          {errors.tekst && <span className="text-sm font-medium text-red-700">{errors.tekst}</span>}
        </div>
        {message && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
            {message}
          </p>
        )}
        <ActionButton type="submit" disabled={busy}>
          {busy ? 'Bezig...' : 'Controleren'}
        </ActionButton>
      </form>
    )
  }

  const { totals } = preview
  return (
    <div className="grid gap-4">
      <h2 className="text-lg font-semibold">Controleer de import</h2>
      <p className="text-sm text-ink-800" role="status">
        {totals.rows} regels: <strong>{totals.nieuw} worden toegevoegd</strong>, {totals.fout} met een fout, {totals.dubbel} dubbel, {totals.afgemeld} afgemeld.
        {preview.tooMany ? ' Alleen de eerste 1000 regels zijn gelezen.' : ''} Lijst: {form.lijst || 'zonder naam'}. Merk: {brandName(form.merkId)}.
      </p>
      {rdwTotal > 0 && (
        <p className="text-sm text-ink-600" aria-live="polite">
          RDW: {Math.min(rdwDone, rdwTotal)} van {rdwTotal} opgehaald.
        </p>
      )}
      <ul className="grid gap-2">
        {rows.map((row) => {
          const state = STATE_LABELS[row.state]
          const summary = rdwSummary(row.rdw)
          const warning = rdwWarning(row.rdw)
          const rdwBrandDiffers = row.rdw?.brandId && row.rdw.brandId !== form.merkId
          return (
            <li key={row.line} className="grid gap-2 rounded-xl border border-ink-100 bg-white p-3 text-sm shadow-base" aria-label={`Regel ${row.line}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-500">Regel {row.line}</span>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${state.style}`}>{state.text}</span>
                <span className="font-heading font-semibold tracking-wider text-ink-950">{row.licensePlateFormatted}</span>
                <span className="truncate text-ink-700">{row.email}</span>
              </div>
              {row.state === 'nieuw' ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs font-medium text-ink-600">
                    Voornaam
                    <input
                      className={inputClass}
                      value={row.firstName ?? ''}
                      onChange={(event) => {
                        const firstName = event.target.value || null
                        // "K. de Boer" without first name: once a first name is typed, the initials leave the surname.
                        const lastName = !row.firstName && row.lastName ? row.lastName.replace(INITIALS_PREFIX, '') || row.lastName : row.lastName
                        updateRow(row.line, { firstName, lastName })
                      }}
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-ink-600">
                    Achternaam
                    <input className={inputClass} value={row.lastName ?? ''} onChange={(event) => updateRow(row.line, { lastName: event.target.value || null })} />
                  </label>
                </div>
              ) : (
                <p className="text-ink-800">{row.name || 'Geen naam'}</p>
              )}
              {row.errors.map((error) => (
                <p key={error} className="font-medium text-red-700">
                  {error}
                </p>
              ))}
              {row.warnings.map((text) => (
                <p key={text} className="text-flare-800">
                  {text}
                </p>
              ))}
              {summary && <p className="text-ink-800">{summary}</p>}
              {warning && <p className="font-medium text-flare-800">{warning}</p>}
              {rdwBrandDiffers && (
                <label className="flex flex-wrap items-center gap-2 text-ink-800">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-flare-700"
                    checked={row.merkId === row.rdw.brandId}
                    onChange={(event) => updateRow(row.line, { merkId: event.target.checked ? row.rdw.brandId : null })}
                  />
                  Volgens de RDW is dit een {row.rdw.brandName}. Gebruik {row.rdw.brandName} in plaats van {brandName(form.merkId)}.
                </label>
              )}
            </li>
          )
        })}
      </ul>
      {message && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {message}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ActionButton
          variant="secondary"
          onClick={() => {
            run.current++
            setPreview(null)
          }}
        >
          Terug
        </ActionButton>
        <ActionButton onClick={save} disabled={busy || toImport.length === 0}>
          {busy ? 'Bezig...' : `Importeer ${toImport.length} ${toImport.length === 1 ? 'klant' : 'klanten'}`}
        </ActionButton>
      </div>
    </div>
  )
}

export default ImportPanel
