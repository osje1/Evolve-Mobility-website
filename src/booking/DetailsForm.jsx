import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { CheckboxField, SelectField, TextAreaField, TextField } from '../ui/Field.jsx'
import LocationDetails from './LocationDetails.jsx'
import { customerDetailsSchema, fieldErrors, formatLicensePlate, isValidLicensePlate, normalizeLicensePlate, normalizePostalCode, validateCustomerField } from '../../shared/validation.js'
import { formatDateLong } from '../../shared/time.js'
import { formatSlot } from '../../shared/slots.js'
import { TRAINING_DURATION_LABEL } from '../../shared/config.js'

export const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  street: '',
  postalCode: '',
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

const FIELD_ORDER = ['firstName', 'lastName', 'street', 'postalCode', 'city', 'email', 'mobile', 'licensePlate', 'brandId', 'model', 'note', 'privacyAccepted']

function DetailsForm({ day, slot, brands, form, setForm, errors, setErrors, formError, submitting, onSubmit, onChangeSlot }) {
  const [touched, setTouched] = useState({})
  const formRef = useRef(null)
  const showBrand = brands.length > 1

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (touched[field] || errors[field]) {
      setErrors((current) => ({ ...current, [field]: validateField(field, value) }))
    }
  }

  function validateField(field, value) {
    if (field === 'brandId') return showBrand && !value ? 'Kies het merk van uw auto.' : null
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
    const result = customerDetailsSchema.safeParse(form)
    const found = result.success ? {} : fieldErrors(result.error)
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
      <TextField label="Straat en huisnummer" autoComplete="address-line1" required {...props('street')} />
      <div className="grid gap-5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        <TextField label="Postcode" autoComplete="postal-code" autoCapitalize="characters" required {...props('postalCode')} />
        <TextField label="Woonplaats" autoComplete="address-level2" required {...props('city')} />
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
      <TextField
        label="Kenteken van uw nieuwe auto"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        hint="Wij controleren uw kenteken bij de dealer."
        className="font-heading uppercase tracking-wider"
        {...props('licensePlate')}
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
