import { useEffect, useId, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import BrandCombobox from '../BrandCombobox.jsx'
import LicensePlateField from '../../booking/LicensePlateField.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { inputClass } from '../ui.jsx'
import { isValidLicensePlate, normalizeLicensePlate } from '../../../shared/validation.js'
import { rdwSummary, rdwWarning } from './format.js'

function Field({ label, error, children, hint }) {
  const id = useId()
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-700">
        {label}
      </label>
      {children(id, error ? `${id}-fout` : undefined)}
      {hint && <p className="text-xs text-ink-500">{hint}</p>}
      {error && (
        <p id={`${id}-fout`} className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

// RDW result shown under the license plate: the car, and a warning when it is not electric or unknown.
// Always takes at least one line, so the lookup that starts when the field loses focus does not move
// the buttons below it while they are being clicked.
export function RdwLine({ rdw, loading }) {
  if (loading) return <p className="min-h-5 text-sm text-ink-500">Gegevens ophalen bij de RDW...</p>
  if (!rdw) return <div className="min-h-5" aria-hidden="true" />
  const summary = rdwSummary(rdw)
  const warning = rdwWarning(rdw)
  return (
    <div className="grid min-h-5 gap-1 text-sm" aria-live="polite">
      {summary && <p className="font-medium text-ink-900">{summary}</p>}
      {warning && <p className="font-medium text-flare-800">{warning}</p>}
    </div>
  )
}

// Add or edit one customer. initial: an existing customer (edit) or null (new).
function CustomerForm({ overview, initial, lists = [], onSaved, onCancel }) {
  const activeBrands = overview.brands.filter((brand) => brand.active || brand.id === initial?.brand.id)
  const [values, setValues] = useState(() => ({
    dealerId: initial ? String(initial.dealer.id) : overview.dealers.length === 1 ? String(overview.dealers[0].id) : '',
    merkId: initial?.brand.id ?? (overview.dealers.length === 1 && overview.dealers[0].brands.length === 1 ? overview.dealers[0].brands[0].id : null),
    voornaam: initial?.firstName ?? '',
    achternaam: initial?.lastName ?? '',
    email: initial?.email ?? '',
    kenteken: initial?.licensePlateFormatted ?? '',
    lijst: initial?.list ?? '',
    model: initial?.model ?? '',
  }))
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [rdw, setRdw] = useState(initial ? { plate: initial.licensePlate, ...initial.rdw } : null)
  const [rdwLoading, setRdwLoading] = useState(false)
  const brandTouched = useRef(Boolean(initial))
  const modelTouched = useRef(Boolean(initial))
  const lookingUp = useRef(null)
  const listId = useId()

  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }))

  function chooseDealer(event) {
    const dealerId = event.target.value
    const dealer = overview.dealers.find((item) => String(item.id) === dealerId)
    setValues((current) => ({
      ...current,
      dealerId,
      merkId: !brandTouched.current && dealer?.brands.length === 1 ? dealer.brands[0].id : current.merkId,
    }))
  }

  async function lookup() {
    const plate = normalizeLicensePlate(values.kenteken)
    if (!isValidLicensePlate(plate) || rdw?.plate === plate || lookingUp.current === plate) return
    lookingUp.current = plate
    setRdwLoading(true)
    try {
      const { results } = await adminApi('/mailing/rdw', { method: 'POST', body: { kentekens: [plate] } })
      const result = results[0]
      setRdw(result)
      // Fill in brand and model from the RDW, unless they were chosen by hand.
      setValues((current) => ({
        ...current,
        merkId: !brandTouched.current && result.brandId ? result.brandId : current.merkId,
        model: !modelTouched.current && result.model ? result.model : current.model,
      }))
    } catch {
      setRdw({ plate, status: 'niet_bereikbaar' })
    } finally {
      lookingUp.current = null
      setRdwLoading(false)
    }
  }

  // Look the plate up as soon as it is complete while typing, not only when the field loses focus.
  useEffect(() => {
    const plate = normalizeLicensePlate(values.kenteken)
    if (!isValidLicensePlate(plate) || rdw?.plate === plate) return undefined
    const timer = setTimeout(lookup, 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.kenteken])

  const currentRdw = rdw && rdw.plate === normalizeLicensePlate(values.kenteken) ? rdw : null
  const rdwBrandUnknown = currentRdw?.status === 'gevonden' && !currentRdw.brandId && currentRdw.brand

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    setMessage(null)
    const plate = normalizeLicensePlate(values.kenteken)
    const body = { ...values, rdw: rdw && rdw.plate === plate && rdw.status !== 'ongeldig' ? rdw : undefined }
    try {
      const result = await adminApi(initial ? `/mailing/klanten/${initial.id}` : '/mailing/klanten', { method: initial ? 'PUT' : 'POST', body })
      onSaved(result)
    } catch (error) {
      setErrors(error.data?.fields ?? {})
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <LicensePlateField
        label="Kenteken"
        hint="Merk en model worden automatisch opgezocht bij de RDW. U kunt ze daarna nog aanpassen."
        error={errors.kenteken}
        status={<RdwLine rdw={currentRdw} loading={rdwLoading} />}
        value={values.kenteken}
        onChange={set('kenteken')}
        onBlur={lookup}
        placeholder="AB-123-C"
        autoComplete="off"
        spellCheck={false}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <BrandCombobox
            label="Merk"
            options={activeBrands}
            value={values.merkId}
            onChange={(merkId) => {
              brandTouched.current = true
              setValues((current) => ({ ...current, merkId }))
            }}
          />
          {rdwBrandUnknown && !values.merkId && (
            <p className="text-sm text-ink-500">De RDW noemt {currentRdw.brand}, dat merk staat niet in de lijst. Kies het merk zelf.</p>
          )}
          {errors.merkId && <p className="text-sm font-medium text-red-700">{errors.merkId}</p>}
        </div>
        <Field label="Model" error={errors.model} hint="Optioneel. Wordt gebruikt in de mail als het model wordt genoemd.">
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              className={inputClass}
              value={values.model}
              onChange={(event) => {
                modelTouched.current = true
                set('model')(event)
              }}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Dealer" error={errors.dealerId}>
          {(id, describedBy) => (
            <select id={id} aria-describedby={describedBy} className={inputClass} value={values.dealerId} onChange={chooseDealer}>
              <option value="">Kies een dealer</option>
              {overview.dealers.map((dealer) => (
                <option key={dealer.id} value={dealer.id}>
                  {dealer.name}
                  {dealer.active ? '' : ' (niet actief)'}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Lijst" error={errors.lijst} hint="Een eigen naam voor deze groep, bijvoorbeeld de maand van de dealerlijst.">
          {(id, describedBy) => (
            <>
              <input id={id} list={listId} aria-describedby={describedBy} className={inputClass} value={values.lijst} onChange={set('lijst')} autoComplete="off" />
              <datalist id={listId}>
                {lists.filter((list) => list.name).map((list) => (
                  <option key={list.name} value={list.name} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Voornaam" error={errors.voornaam} hint="Leeg laten mag: de aanhef wordt dan Beste klant.">
          {(id, describedBy) => <input id={id} aria-describedby={describedBy} className={inputClass} value={values.voornaam} onChange={set('voornaam')} autoComplete="off" />}
        </Field>
        <Field label="Achternaam" error={errors.achternaam}>
          {(id, describedBy) => <input id={id} aria-describedby={describedBy} className={inputClass} value={values.achternaam} onChange={set('achternaam')} autoComplete="off" />}
        </Field>
        <Field label="E-mailadres" error={errors.email}>
          {(id, describedBy) => (
            <input id={id} type="email" aria-describedby={describedBy} aria-invalid={Boolean(errors.email)} className={inputClass} value={values.email} onChange={set('email')} autoComplete="off" />
          )}
        </Field>
      </div>
      {message && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {message}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <ActionButton variant="secondary" onClick={onCancel}>
            Annuleren
          </ActionButton>
        )}
        <ActionButton type="submit" disabled={busy}>
          {busy ? 'Bezig...' : initial ? 'Wijzigingen opslaan' : 'Klant opslaan'}
        </ActionButton>
      </div>
    </form>
  )
}

export default CustomerForm
