import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatEuro } from '../../shared/portal.js'

// Small building blocks of the portal screens.

export function feeText(cents, kind) {
  return `${formatEuro(cents)}${kind === 'zzp' ? ' excl. btw' : ''}`
}

export function addressText(location) {
  return [location.street, [location.postalCode, location.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

// Opens the navigation app: Apple Maps on iPhone and iPad, Google Maps elsewhere.
export function mapsUrl(location) {
  const query = encodeURIComponent([location.name, addressText(location)].filter(Boolean).join(', '))
  const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
  return apple ? `https://maps.apple.com/?q=${query}` : `https://www.google.com/maps/search/?api=1&query=${query}`
}

export function SectionTitle({ id, children, count }) {
  return (
    <h2 id={id} className="flex items-baseline gap-2 text-lg font-semibold">
      {children}
      {count !== undefined && <span className="text-sm font-medium text-ink-500">({count})</span>}
    </h2>
  )
}

export function CopyText({ text, label }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`${label} kopiëren`}
      className="min-h-10 rounded-full border border-ink-200 px-3 text-xs font-semibold text-ink-800 transition-transform duration-200 ease-premium hover:border-ink-900 active:scale-95"
    >
      <span aria-live="polite">{copied ? 'Gekopieerd' : 'Kopieer'}</span>
    </button>
  )
}

const PRESENCE_STYLE = {
  open: 'border-ink-200 bg-white text-ink-700',
  aanwezig: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  niet_aanwezig: 'border-red-200 bg-red-50 text-red-800',
}
const PRESENCE_TEXT = { open: 'Nog open', aanwezig: 'Aanwezig', niet_aanwezig: 'Niet aanwezig' }

export function PresenceBadge({ status }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PRESENCE_STYLE[status]}`}>
      {status === 'aanwezig' && (
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {PRESENCE_TEXT[status]}
    </span>
  )
}

export function Facts({ items }) {
  return (
    <dl className="grid gap-1.5 text-sm">
      {items.filter(Boolean).map(([term, value]) => (
        <div key={term} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <dt className="text-ink-500">{term}</dt>
          <dd className="text-right font-medium text-ink-900">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function CardLink({ to, children, label }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="block rounded-3xl border border-ink-100 bg-white p-4 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:shadow-raised active:scale-[0.99] focus-visible:ring-offset-ink-50 sm:p-5"
    >
      {children}
    </Link>
  )
}

// Grey blocks in the shape of the page while it loads.
export function Skeleton({ rows = 3 }) {
  return (
    <div aria-hidden="true" className="grid animate-pulse gap-4">
      <div className="h-7 w-40 rounded-lg bg-ink-200/70" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-28 rounded-3xl bg-white shadow-base">
          <div className="grid gap-3 p-5">
            <div className="h-4 w-1/2 rounded bg-ink-100" />
            <div className="h-4 w-3/4 rounded bg-ink-100" />
            <div className="h-4 w-1/3 rounded bg-ink-100" />
          </div>
        </div>
      ))}
    </div>
  )
}

// The spinner above the page while pulling down to refresh.
export function PullIndicator({ distance, refreshing }) {
  return (
    <div aria-hidden="true" className="flex justify-center overflow-hidden" style={{ height: distance || (refreshing ? 40 : 0) }}>
      <span
        className={`mt-2 h-6 w-6 rounded-full border-2 border-ink-300 border-t-flare-600 ${refreshing ? 'animate-spin' : ''}`}
        style={refreshing ? undefined : { transform: `rotate(${distance * 4}deg)` }}
      />
    </div>
  )
}
