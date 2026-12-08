import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { CheckboxField, SelectField, TextAreaField, TextField } from '../ui/Field.jsx'
import LocationDetails from './LocationDetails.jsx'
import LicensePlateField from './LicensePlateField.jsx'
import { api } from '../lib/apiClient.js'
import { joinStreet } from '../../shared/address.js'
import { customerDetailsSchema, fieldErrors, formatLicensePlate, isValidLicensePlate, normalizeLicensePlate, normalizePostalCode, validateCustomerField } from '../../shared/validation.js'
import { formatDateLong } from '../../shared/time.js'
import { formatSlot } from '../../shared/slots.js'
import { TRAINING_DURATION_LABEL } from '../../shared/config.js'

export const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  postalCode: '',
  houseNumber: '',
  houseSuffix: '',
  streetName: '',
  city: '',
  email: '',
  mobile: '',
  licensePlate: '',
  brandId: '',
  model: '',
  note: '',
  privacyAccepted: false,
  website: '',
}

const FIELD_ORDER = ['firstName', 'lastName', 'postalCode', 'houseNumber', 'houseSuffix', 'streetName', 'city', 'email', 'mobile', 'licensePlate', 'brandId', 'model', 'note', 'privacyAccepted']

const HOUSE_NUMBER_MESSAGE = 'Vul uw huisnummer in.'
const STREET_MESSAGE = 'Vul uw straat in.'

// The API keeps street and house number together ("Dorpsstraat 1a").
export function streetOf(form) {
  return joinStreet(form.streetName, form.houseNumber, form.houseSuffix)
}

function validHouseNumber(value) {
  return /^\d{1,5}$/.test(String(value ?? '').trim())
}

// Looks something up via the API after the user stops typing for a moment. Returns the latest result.
function useLookup(url) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!url) {
      setResult(null)
      return undefined
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const data = await api(url)
        if (!cancelled) setResult({ url, ...data })
      } catch {
        if (!cancelled) setResult({ url, status: 'niet_bereikbaar' })
      }
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [url])
  return result && result.url === url ? result : null
}

function DetailsForm({ apiBase, day, slot, brands, form, setForm, errors, setErrors, formError, submitting, onSubmit, onChangeSlot }) {
  const [touched, setTouched] = useState({})
  const formRef = useRef(null)
  const showBrand = brands.length > 1
  // The model last filled in from the RDW: it may be replaced by a new lookup, a model typed by the customer not.
  const autoModel = useRef(null)

  // Address: street and city follow from postal code and house number.
  const postalCode = normalizePostalCode(form.postalCode)
  const addressUrl =
    postalCode && validHouseNumber(form.houseNumber)
      ? `${apiBase}/adres?${new URLSearchParams({ postcode: postalCode, huisnummer: form.houseNumber.trim(), toevoeging: form.houseSuffix.trim() })}`
      : null
  const address = useLookup(addressUrl)
  useEffect(() => {
    if (address?.status !== 'gevonden') return
    setForm((current) => ({ ...current, postalCode: address.postalCode, streetName: address.street, city: address.city }))
    setErrors((current) => ({ ...current, postalCode: null, streetName: null, city: null }))
  }, [address, setForm, setErrors])

  // Vehicle: brand, model and colour from the RDW once the license plate is complete.
  const plate = normalizeLicensePlate(form.licensePlate)
  const vehicle = useLookup(isValidLicensePlate(plate) ? `${apiBase}/voertuig?${new URLSearchParams({ kenteken: plate })}` : null)
  useEffect(() => {
    if (vehicle?.status !== 'gevonden') return
    setForm((current) => {
      const next = { ...current }
      if (vehicle.model && (!current.model || current.model === autoModel.current)) {
        next.model = vehicle.model
        autoModel.current = vehicle.model
      }
      if (showBrand && !current.brandId && vehicle.brandId) next.brandId = String(vehicle.brandId)
      return next
    })
  }, [vehicle, setForm, showBrand])

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (touched[field] || errors[field]) {
      setErrors((current) => ({ ...current, [field]: validateField(field, value) }))
    }
  }

  function validateField(field, value) {
    if (field === 'brandId') return showBrand && !value ? 'Kies het merk van uw auto.' : null
    if (field === 'houseNumber') return validHouseNumber(value) ? null : HOUSE_NUMBER_MESSAGE
    if (field === 'houseSuffix') return /^[A-Za-z0-9]{0,4}$/.test(String(value).trim()) ? null : 'Vul een geldige toevoeging in, bijvoorbeeld a.'
    if (field === 'streetName') return String(value).trim() ? null : STREET_MESSAGE
    return validateCustomerField(field, value)
  }

  function blur(field) {
    setTouched((current) => ({ ...current, [field]: true }))
    const value = form[field]
    setErrors((current) => ({ ...current, [field]: validateField(field, value) }))
    // Show valid values in their standard notation.
    if (field === 'licensePlate' && isValidLicensePlate(normalizeLicensePlate(value))) {
      setForm((current) => ({ ...current, licensePlate: formatLicensePlate(value) }))
    }
    if (field === 'postalCode' && normalizePostalCode(value)) {
      setForm((current) => ({ ...current, postalCode: normalizePostalCode(value) }))
    }
  }

  function focusFirstError(found) {
    const first = FIELD_ORDER.find((field) => found[field])
    if (first) formRef.current?.querySelector(`[name="${first}"]`)?.focus()
  }

  function handleSubmit(event) {
    event.preventDefault()
    const result = customerDetailsSchema.safeParse({ ...form, street: streetOf(form) })
    const found = result.success ? {} : fieldErrors(result.error)
    if (found.street) {
      found.streetName = form.streetName.trim() ? found.street : STREET_MESSAGE
      delete found.street
    }
    for (const field of ['houseNumber', 'houseSuffix', 'streetName']) {
      const message = validateField(field, form[field])
      if (message) found[field] = message
    }
    if (showBrand && !form.brandId) found.brandId = 'Kies het merk van uw auto.'
    setErrors(found)
    if (Object.keys(found).length > 0) {
      focusFirstError(found)
      return
    }
    onSubmit()
  }

  const props = (field) => ({
    name: field,
    value: form[field],
    error: errors[field] ?? undefined,
    onChange: (event) => update(field, event.target.value),
    onBlur: () => blur(field),
  })

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-6">
      <div className="rounded-2xl bg-ink-50 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-heading text-lg font-semibold text-ink-950 first-letter:uppercase">{formatDateLong(day.date)}</p>
            <p className="mt-1 text-ink-800">
              {formatSlot(slot)} <span className="text-ink-500">({TRAINING_DURATION_LABEL})</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onChangeSlot}
            className="w-fit text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800 focus-visible:ring-offset-ink-50"
          >
            Ander tijdstip kiezen
          </button>
        </div>
        <div className="mt-3">
          <LocationDetails location={day.location} />
        </div>
      </div>

      {formError && <Notice tone="error">{formError}</Notice>}

      {/* Honeypot against spam bots: hidden for people and assistive technology. */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => update('website', event.target.value)} />
        </label>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Voornaam" autoComplete="given-name" required {...props('firstName')} />
        <TextField label="Achternaam" autoComplete="family-name" required {...props('lastName')} />
      </div>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,8rem)_minmax(0,7rem)]">
          <TextField label="Postcode" autoComplete="postal-code" autoCapitalize="characters" required {...props('postalCode')} />
          <TextField label="Huisnummer" inputMode="numeric" autoComplete="off" required {...props('houseNumber')} />
          <TextField label="Toevoeging" autoComplete="off" autoCapitalize="characters" {...props('houseSuffix')} />
        </div>
        <div aria-live="polite">
          {address?.status === 'niet_gevonden' && (
            <p className="text-sm text-ink-600">We konden dit adres niet vinden. Controleer postcode en huisnummer, of vul straat en woonplaats zelf in.</p>
          )}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Straat" autoComplete="off" required {...props('streetName')} />
          <TextField label="Woonplaats" autoComplete="address-level2" required {...props('city')} />
        </div>
      </div>
      <TextField label="E-mailadres" type="email" inputMode="email" autoComplete="email" autoCapitalize="off" spellCheck={false} required {...props('email')} />
      <TextField
        label="Mobiel telefoonnummer"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        required
        hint="Vul hier uw mobiele telefoonnummer in. Mocht er onverhoopt iets veranderen in de reservering, dan laten we u dat zo snel mogelijk weten."
        {...props('mobile')}
      />
      <LicensePlateField
        label="Kenteken van uw nieuwe auto"
        hint="Wij controleren uw kenteken bij de dealer."
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="AB-123-C"
        required
        {...props('licensePlate')}
        status={
          vehicle?.status === 'gevonden' ? (
            <p className="rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-800">
              <span className="font-semibold text-ink-950">
                {vehicle.brand} {vehicle.model}
              </span>
              {vehicle.color && <span className="text-ink-600">, {vehicle.color.toLowerCase()}</span>}
            </p>
          ) : vehicle?.status === 'niet_gevonden' ? (
            <p className="text-sm text-ink-600">
              Dit kenteken staat (nog) niet bij de RDW. Controleer het kenteken; is uw auto nog niet geregistreerd, dan kunt u gewoon doorgaan.
            </p>
          ) : null
        }
      />
      {showBrand && (
        <SelectField label="Merk" required {...props('brandId')}>
          <option value="">Kies het merk</option>
          {brands.map((brand) => (
            <option key={brand.id} value={String(brand.id)}>
              {brand.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextField label="Model" optional autoComplete="off" {...props('model')} />
      <TextAreaField label="Opmerking" optional {...props('note')} />
      <CheckboxField
        name="privacyAccepted"
        checked={form.privacyAccepted}
        onChange={(event) => update('privacyAccepted', event.target.checked)}
        error={errors.privacyAccepted ?? undefined}
        label={
          <>
            Ik ga akkoord met de{' '}
            <Link to="/privacyverklaring" target="_blank" rel="noopener" className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
              privacyverklaring
            </Link>
            .
          </>
        }
      />

      <ActionButton type="submit" disabled={submitting} className="mt-2 sm:w-fit" fullWidth>
        {submitting ? 'Bezig met reserveren...' : 'Afspraak reserveren'}
      </ActionButton>
    </form>
  )
}

export default DetailsForm
