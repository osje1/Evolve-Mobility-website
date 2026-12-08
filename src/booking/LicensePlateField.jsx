import { useId } from 'react'

// Twelve stars in a circle, as on the EU strip of a Dutch license plate.
function EuStars() {
  const stars = Array.from({ length: 12 }, (_, index) => {
    const angle = (index / 12) * Math.PI * 2
    return { x: 12 + Math.sin(angle) * 8, y: 12 - Math.cos(angle) * 8 }
  })
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      {stars.map((star, index) => (
        <circle key={index} cx={star.x} cy={star.y} r="1.25" fill="#FFCC00" />
      ))}
    </svg>
  )
}

// License plate input styled as a Dutch plate: blue EU strip with NL, black characters on yellow.
function LicensePlateField({ label, hint, error, status, ...inputProps }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = error ? `${id}-error` : null
  const statusId = status ? `${id}-status` : null
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-700">
        {label}
      </label>
      <div
        className={`flex w-full max-w-sm overflow-hidden rounded-lg border-2 bg-[#F7C600] shadow-base focus-within:ring-2 focus-within:ring-flare-500 focus-within:ring-offset-2 ${
          error ? 'border-red-600' : 'border-ink-950'
        }`}
      >
        <span className="flex w-12 shrink-0 flex-col items-center justify-center gap-0.5 bg-[#003399] py-1 text-white" aria-hidden="true">
          <EuStars />
          <span className="font-heading text-sm font-bold leading-none">NL</span>
        </span>
        <input
          id={id}
          className="w-full min-w-0 bg-transparent px-3 py-2.5 text-center font-heading text-3xl font-bold uppercase tracking-[0.12em] text-ink-950 placeholder:text-ink-950/30 focus:outline-none"
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId, statusId].filter(Boolean).join(' ')}
          {...inputProps}
        />
      </div>
      <p id={hintId} className="text-sm leading-relaxed text-ink-500">
        {hint}
      </p>
      {error && (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div aria-live="polite">{status && <div id={statusId}>{status}</div>}</div>
    </div>
  )
}

export default LicensePlateField
