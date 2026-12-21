const STATUS_STYLES = {
  verzonden: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  mislukt: 'border-red-200 bg-red-50 text-red-800',
  onbekend: 'border-ink-200 bg-ink-100 text-ink-700',
}

export function SentStatusBadge({ status, label }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status] ?? STATUS_STYLES.onbekend}`}>{label}</span>
}

// Outside production mails go to the admin address instead of the customer.
export function TestBadge() {
  return <span className="inline-flex rounded-full border border-ink-200 px-2.5 py-0.5 text-xs font-semibold text-ink-700">Test</span>
}
