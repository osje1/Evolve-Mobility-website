import { useId } from 'react'
import { formatEuro } from '../../../shared/portal.js'
import { inputClass } from '../ui.jsx'

export const FEE_HINT = 'Vul een geldig bedrag in, bijvoorbeeld 320 of 320,50.'

export function centsToInput(cents) {
  return formatEuro(cents).replace('€ ', '')
}

export function ErrorText({ error }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  )
}

export function FeeField({ value, onChange, label, error }) {
  const id = useId()
  return (
    <div className="grid gap-1 text-sm font-medium text-ink-700">
      <label htmlFor={id}>{label}</label>
      <span className="flex items-center gap-2">
        <span aria-hidden="true">€</span>
        <input id={id} className={`${inputClass} max-w-32`} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} />
      </span>
    </div>
  )
}
