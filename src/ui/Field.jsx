import { useId } from 'react'

const inputBase =
  'w-full min-w-0 rounded-lg border bg-white px-4 py-3 text-base text-ink-900 shadow-base placeholder:text-ink-400 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-1'

function inputClasses(error) {
  return `${inputBase} ${error ? 'border-red-600' : 'border-ink-200'}`
}

function describedBy(...ids) {
  const value = ids.filter(Boolean).join(' ')
  return value || undefined
}

function FieldShell({ id, label, optional, hint, hintId, error, errorId, children }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-700">
        {label}
        {optional && <span className="font-normal text-ink-500"> (optioneel)</span>}
      </label>
      {children}
      {hint && (
        <p id={hintId} className="text-sm leading-relaxed text-ink-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

export function TextField({ label, optional, hint, error, className = '', ...inputProps }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : null
  const errorId = error ? `${id}-error` : null
  return (
    <FieldShell id={id} label={label} optional={optional} hint={hint} hintId={hintId} error={error} errorId={errorId}>
      <input
        id={id}
        className={`${inputClasses(error)} ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hintId, errorId)}
        {...inputProps}
      />
    </FieldShell>
  )
}

export function TextAreaField({ label, optional, hint, error, ...inputProps }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : null
  const errorId = error ? `${id}-error` : null
  return (
    <FieldShell id={id} label={label} optional={optional} hint={hint} hintId={hintId} error={error} errorId={errorId}>
      <textarea
        id={id}
        rows={4}
        className={inputClasses(error)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hintId, errorId)}
        {...inputProps}
      />
    </FieldShell>
  )
}

export function SelectField({ label, optional, hint, error, children, ...selectProps }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : null
  const errorId = error ? `${id}-error` : null
  return (
    <FieldShell id={id} label={label} optional={optional} hint={hint} hintId={hintId} error={error} errorId={errorId}>
      <select
        id={id}
        className={inputClasses(error)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hintId, errorId)}
        {...selectProps}
      >
        {children}
      </select>
    </FieldShell>
  )
}

export function CheckboxField({ label, error, ...inputProps }) {
  const id = useId()
  const errorId = error ? `${id}-error` : null
  return (
    <div className="grid gap-1.5">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer rounded border-ink-300 accent-flare-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId ?? undefined}
          {...inputProps}
        />
        <label htmlFor={id} className="cursor-pointer text-sm leading-relaxed text-ink-700">
          {label}
        </label>
      </div>
      {error && (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
