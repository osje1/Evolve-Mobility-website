import { useState } from 'react'
import { Link } from 'react-router-dom'
import Notice from '../ui/Notice.jsx'
import { formatEuro } from '../../shared/portal.js'
import { addMonths, formatDateShort, formatMonth, todayInAmsterdam } from '../../shared/time.js'
import { CopyText, Skeleton } from './ui.jsx'
import { usePortalData } from './usePortalData.js'

function monthLabel(month) {
  const [year, number] = month.split('-').map(Number)
  return formatMonth(year, number)
}

function shift(month, delta) {
  return addMonths(`${month}-01`, delta).slice(0, 7)
}

const roundButton =
  'grid h-11 w-11 place-items-center rounded-full border border-ink-200 bg-white text-lg font-semibold text-ink-900 transition-transform duration-200 ease-premium hover:border-ink-900 active:scale-95'

// My fees: per month the confirmed days with project number and fee, the total, and the month as a PDF
// for the invoice to Evolve Mobility.
function FeesPage() {
  const [month, setMonth] = useState(() => todayInAmsterdam().slice(0, 7))
  const state = usePortalData(`/vergoedingen?maand=${month}`)
  const data = state.data?.month === month ? state.data : null
  const vat = data?.kind === 'zzp'

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Mijn vergoedingen</h1>
        <p className="mt-1 text-ink-600">Je bevestigde dagen per maand, voor je factuur aan Evolve Mobility.</p>
      </header>

      <div className="flex items-center justify-between gap-3">
        <button type="button" className={roundButton} onClick={() => setMonth((current) => shift(current, -1))} aria-label="Vorige maand">
          <span aria-hidden="true">‹</span>
        </button>
        <p className="font-heading text-lg font-semibold first-letter:uppercase" aria-live="polite" data-testid="maand">
          {monthLabel(month)}
        </p>
        <button type="button" className={roundButton} onClick={() => setMonth((current) => shift(current, 1))} aria-label="Volgende maand">
          <span aria-hidden="true">›</span>
        </button>
      </div>

      {state.status === 'error' && !data && <Notice tone="error">{state.error}</Notice>}
      {!data && state.status !== 'error' && <Skeleton rows={2} />}
      {data && (
        <>
          <section aria-label={`Totaal ${monthLabel(month)}`} className="rounded-3xl bg-ink-950 p-5 text-white shadow-raised">
            <p className="text-sm text-ink-300">
              Totaal {monthLabel(month)}
              {vat && ', excl. btw'}
            </p>
            <p className="mt-1 font-heading text-3xl font-semibold tabular-nums" data-testid="totaal">
              {formatEuro(data.totalCents)}
            </p>
            <p className="mt-1 text-sm text-ink-300">{data.days.length === 1 ? '1 dag' : `${data.days.length} dagen`}</p>
          </section>

          {data.days.length === 0 ? (
            <p className="text-ink-600">In deze maand heb je geen bevestigde dagen.</p>
          ) : (
            <ul className="grid gap-3" aria-label={`Dagen in ${monthLabel(month)}`}>
              {data.days.map((day) => (
                <li key={day.planningId} className="grid gap-2 rounded-3xl border border-ink-100 bg-white p-4 shadow-base">
                  <div className="flex items-start justify-between gap-3">
                    <Link to={`/portal/dag/${day.planningId}`} className="min-w-0 underline-offset-4 hover:underline">
                      <span className="block font-semibold text-ink-950 first-letter:uppercase">{formatDateShort(day.date)}</span>
                      <span className="block text-sm text-ink-600">
                        {day.dealerName}, {day.location.city}
                      </span>
                    </Link>
                    <span className="shrink-0 text-right font-semibold tabular-nums text-ink-950">
                      {formatEuro(day.feeCents)}
                      {vat && <span className="block text-xs font-medium text-ink-500">excl. btw</span>}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink-600">
                      Projectnummer <span className="font-semibold tracking-wide text-ink-950">{day.projectNumber}</span>
                    </span>
                    <CopyText text={day.projectNumber} label={`Projectnummer ${day.projectNumber}`} />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <a
            href={`/api/portal/vergoedingen.pdf?maand=${month}`}
            download
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-flare-700 px-7 py-3 text-sm font-semibold text-white shadow-raised transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:bg-flare-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2"
          >
            Download PDF van {monthLabel(month)}
          </a>
        </>
      )}
    </div>
  )
}

export default FeesPage
