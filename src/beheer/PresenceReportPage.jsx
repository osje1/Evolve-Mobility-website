import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { buttonClasses } from '../ui/ActionButton.jsx'
import { adminApi } from './adminApi.js'
import { LoadState, PageHeader, Panel, inputClass, useAdminData } from './ui.jsx'
import { PRESENCE_LABELS } from '../../shared/portal.js'
import { formatDateLong, formatInstant } from '../../shared/time.js'

const FILTERS = ['van', 'tot', 'dealer', 'vestiging', 'opdrachtnemer']
const STATUS_STYLE = { aanwezig: 'text-emerald-800', niet_aanwezig: 'text-red-800', open: 'text-ink-600' }

function timeOf(instant) {
  return new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).format(new Date(instant))
}

// Signatures are fetched per day, in one request, when the day comes into view (instead of one request per
// signature). Always fresh: a reload of the report fetches them again.
function useSignatures(report) {
  const [signatures, setSignatures] = useState({})
  const requested = useRef(new Set())
  useEffect(() => {
    requested.current = new Set()
    setSignatures({})
  }, [report])
  const request = useCallback(async (ids) => {
    const missing = ids.filter((id) => !requested.current.has(id))
    if (missing.length === 0) return
    missing.forEach((id) => requested.current.add(id))
    try {
      const result = await adminApi(`/presentie/handtekeningen?ids=${missing.join(',')}`)
      setSignatures((current) => ({ ...current, ...result.signatures }))
    } catch {
      missing.forEach((id) => requested.current.delete(id))
    }
  }, [])
  return [signatures, request]
}

// Calls onVisible once the element is (nearly) on screen.
function VisibleTrigger({ onVisible }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      onVisible()
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          onVisible()
        }
      },
      { rootMargin: '400px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [onVisible])
  return <span ref={ref} aria-hidden="true" />
}

// Presence reports of finished days. Filtering on one dealer and a period gives the PDF for the invoice
// to that dealer.
function PresenceReportPage() {
  const [params, setParams] = useSearchParams()
  const query = new URLSearchParams(FILTERS.filter((name) => params.get(name)).map((name) => [name, params.get(name)])).toString()
  const state = useAdminData(`/presentie${query ? `?${query}` : ''}`)
  const [signatures, requestSignatures] = useSignatures(state.data)

  function update(name, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name === 'dealer') next.delete('vestiging')
    setParams(next, { replace: true })
  }

  return (
    <div>
      <PageHeader title="Presentie" />
      <LoadState state={state}>
        {(data) => {
          const dealer = data.dealers.find((item) => String(item.id) === String(data.filters.dealerId ?? ''))
          return (
            <div className="grid grid-cols-1 gap-6">
              <Panel>
                <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filters" onSubmit={(event) => event.preventDefault()}>
                  <label className="grid gap-1 text-sm font-medium text-ink-700">
                    Van
                    <input type="date" className={inputClass} value={data.filters.from ?? ''} onChange={(event) => update('van', event.target.value)} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-ink-700">
                    Tot en met
                    <input type="date" className={inputClass} value={data.filters.to ?? ''} onChange={(event) => update('tot', event.target.value)} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-ink-700">
                    Dealer
                    <select className={inputClass} value={data.filters.dealerId ?? ''} onChange={(event) => update('dealer', event.target.value)}>
                      <option value="">Alle dealers</option>
                      {data.dealers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-ink-700">
                    Vestiging
                    <select className={inputClass} value={data.filters.locationId ?? ''} onChange={(event) => update('vestiging', event.target.value)} disabled={!dealer}>
                      <option value="">{dealer ? 'Alle vestigingen' : 'Kies eerst een dealer'}</option>
                      {dealer?.locations.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.city}, {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-ink-700">
                    Trainer
                    <select className={inputClass} value={data.filters.trainer ?? ''} onChange={(event) => update('opdrachtnemer', event.target.value)}>
                      <option value="">Iedereen</option>
                      {data.trainers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.letter ? `${item.letter}. ` : ''}
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </form>
              </Panel>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-base text-ink-800">
                  {data.days.length === 1 ? '1 afgeronde dag' : `${data.days.length} afgeronde dagen`}, <strong>{data.present}</strong> {data.present === 1 ? 'klant' : 'klanten'} aanwezig.
                </p>
                {data.days.length > 0 && (
                  <a href={`/api/beheer/presentie.pdf${query ? `?${query}` : ''}`} download className={buttonClasses({ size: 'sm' })}>
                    Download PDF
                  </a>
                )}
              </div>
              {data.days.length === 0 && <p className="text-sm text-ink-600">Geen afgeronde dagen in deze selectie. Een dag staat hier zodra hij is afgerond.</p>}

              {data.days.map((day) => (
                <Panel key={`${day.date}-${day.location.id}`} aria-label={`${formatDateLong(day.date)}, ${day.dealer.name}`}>
                  <VisibleTrigger onVisible={() => requestSignatures(day.lines.filter((line) => line.hasSignature).map((line) => line.bookingId))} />
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold first-letter:uppercase">
                        <Link to={`/beheer/dag/${day.date}`} className="underline-offset-4 hover:underline">
                          {formatDateLong(day.date)}
                        </Link>
                      </h2>
                      <p className="text-sm text-ink-600">
                        {day.dealer.name}, {day.location.city}. {day.trainers.join(', ')}
                      </p>
                    </div>
                    <p className="text-sm text-ink-700">
                      {day.present} aanwezig, {day.absent} niet aanwezig{day.open ? `, ${day.open} zonder status` : ''}
                      {day.pdfDownloadedAt ? '. PDF gedownload' : ''}
                    </p>
                  </div>
                  <ul className="divide-y divide-ink-100">
                    {day.lines.map((line) => (
                      <li key={line.bookingId} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
                        <span className="font-semibold tabular-nums">{line.startTime}</span>
                        <span className="min-w-0">
                          <span className="block font-medium text-ink-900">
                            {line.customerName}
                            {line.licensePlateFormatted && <span className="ml-2 whitespace-nowrap font-heading text-xs tracking-wider text-ink-600">{line.licensePlateFormatted}</span>}
                          </span>
                          <span className="block text-xs text-ink-500">
                            <span className={`font-semibold ${STATUS_STYLE[line.status]}`}>{PRESENCE_LABELS[line.status]}</span>
                            {line.registeredAt ? ` om ${timeOf(line.registeredAt)}` : ''}, {line.trainer}
                            {line.adjusted ? ', aangepast door beheer' : ''}
                          </span>
                        </span>
                        {line.hasSignature && signatures[line.bookingId] ? (
                          <img src={signatures[line.bookingId]} alt={`Handtekening van ${line.customerName}`} className="h-10 w-24 rounded-md border border-ink-100 bg-white object-contain" />
                        ) : line.hasSignature ? (
                          <span className="h-10 w-24 rounded-md border border-ink-100 bg-ink-50 motion-safe:animate-pulse" aria-hidden="true" />
                        ) : (
                          <span className="w-24" aria-hidden="true" />
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-ink-500">Afgerond op {formatInstant(day.finalizedAt)}</p>
                </Panel>
              ))}
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default PresenceReportPage
