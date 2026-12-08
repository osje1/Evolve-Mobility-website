import { useEffect, useId, useRef, useState } from 'react'
import { adminApi, errorMessage } from './adminApi.js'
import { inputClass } from './ui.jsx'
import { joinStreet, splitStreet } from '../../shared/address.js'
import { normalizePostalCode } from '../../shared/validation.js'

export const EMPTY_ADDRESS = { naam: '', postcode: '', huisnummer: '', toevoeging: '', straat: '', plaats: '', aanwijzingen: '' }

// Form values for an existing location.
export function addressFromLocation(location) {
  const { street, number, suffix } = splitStreet(location.street)
  return {
    naam: location.name,
    postcode: location.postalCode,
    huisnummer: number,
    toevoeging: suffix,
    straat: street,
    plaats: location.city,
    aanwijzingen: location.directions ?? '',
  }
}

// Request body for the API (street and number are stored together).
export function addressToBody(value) {
  return {
    naam: value.naam,
    straat: joinStreet(value.straat, value.huisnummer, value.toevoeging),
    postcode: value.postcode,
    plaats: value.plaats,
    aanwijzingen: value.aanwijzingen,
  }
}

function Field({ label, optional, className = '', ...props }) {
  return (
    <label className={`grid gap-1 text-sm font-medium text-ink-700 ${className}`}>
      <span>
        {label}
        {optional && <span className="font-normal text-ink-500"> (optioneel)</span>}
      </span>
      <input className={inputClass} {...props} />
    </label>
  )
}

// Location name, postal code and house number; street and city are filled in automatically (PDOK).
// onChange receives an updater function (current => next), like a React state setter.
function AddressFields({ value, onChange, title }) {
  const id = useId()
  const [lookup, setLookup] = useState({ status: 'idle' })
  const set = (field) => (event) => {
    const text = event.target.value
    onChange((current) => ({ ...current, [field]: text }))
  }
  // The last looked up combination: an existing location is not looked up again until postcode or number changes.
  const lastKey = useRef(`${normalizePostalCode(value.postcode) ?? ''}|${value.huisnummer}|${value.toevoeging}`)

  useEffect(() => {
    const postalCode = normalizePostalCode(value.postcode)
    const number = String(value.huisnummer).trim()
    const key = `${postalCode ?? ''}|${number}|${value.toevoeging.trim()}`
    if (!postalCode || !/^\d{1,5}$/.test(number) || key === lastKey.current) return undefined
    const timer = setTimeout(async () => {
      lastKey.current = key
      setLookup({ status: 'busy' })
      try {
        const params = new URLSearchParams({ postcode: postalCode, huisnummer: number, toevoeging: value.toevoeging.trim() })
        const address = await adminApi(`/adres?${params}`)
        // Functional update: fields typed while the lookup ran are kept.
        onChange((current) => ({ ...current, postcode: address.postalCode, straat: address.street, plaats: address.city }))
        setLookup({ status: 'found', text: `${address.street} ${address.number}, ${address.city}` })
      } catch (error) {
        setLookup({ status: 'error', text: errorMessage(error, 'Het adres kon niet worden opgezocht. Vul straat en plaats zelf in.') })
      }
    }, 400)
    return () => clearTimeout(timer)
    // onChange and the other fields are read at lookup time; only postcode and number trigger a lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.postcode, value.huisnummer, value.toevoeging])

  return (
    <fieldset className="grid gap-3 rounded-xl border border-ink-100 p-3 sm:p-4">
      {title && <legend className="px-1 text-sm font-semibold text-ink-800">{title}</legend>}
      <Field label="Vestigingsnaam" value={value.naam} onChange={set('naam')} required placeholder="Bijvoorbeeld Gomes Almere" />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,6rem)_minmax(0,5rem)] gap-3">
        <Field label="Postcode" value={value.postcode} onChange={set('postcode')} required autoComplete="off" autoCapitalize="characters" />
        <Field label="Huisnummer" value={value.huisnummer} onChange={set('huisnummer')} required inputMode="numeric" autoComplete="off" />
        <Field label="Toevoeging" optional={false} value={value.toevoeging} onChange={set('toevoeging')} autoComplete="off" aria-describedby={`${id}-hint`} />
      </div>
      <p id={`${id}-hint`} className="sr-only">
        Toevoeging is optioneel, bijvoorbeeld a.
      </p>
      <p aria-live="polite" className={`min-h-5 text-sm ${lookup.status === 'error' ? 'text-red-700' : 'text-ink-600'}`}>
        {lookup.status === 'busy' && 'Adres opzoeken...'}
        {lookup.status === 'found' && `Gevonden: ${lookup.text}`}
        {lookup.status === 'error' && lookup.text}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Straat" value={value.straat} onChange={set('straat')} required />
        <Field label="Plaats" value={value.plaats} onChange={set('plaats')} required />
      </div>
      <label className="grid gap-1 text-sm font-medium text-ink-700">
        <span>
          Aanwijzingen voor de klant <span className="font-normal text-ink-500">(optioneel, bijvoorbeeld: meld u bij de receptie)</span>
        </span>
        <textarea rows={2} className={inputClass} value={value.aanwijzingen ?? ''} onChange={set('aanwijzingen')} maxLength={500} />
      </label>
    </fieldset>
  )
}

export default AddressFields
