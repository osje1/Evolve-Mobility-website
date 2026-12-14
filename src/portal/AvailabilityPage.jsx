import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import { WEEKDAY_NAMES } from '../../shared/portal.js'
import { addMonths, daysInMonth, formatDateLong, formatDateParts, formatMonth, todayInAmsterdam, weekdayIndex } from '../../shared/time.js'
import { errorMessage, portalApi } from './portalApi.js'
import { Skeleton } from './ui.jsx'
import { usePortalData } from './usePortalData.js'

const MODES = [
  { id: 'datums', label: 'Dagen' },
  { id: 'periode', label: 'Periode' },
  { id: 'herhalend', label: 'Herhalend' },
]
const WEEKDAY_SHORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

function monthOf(date) {
  return date.slice(0, 7)
}

// A planned (orange) day opens that day: where, the fee and the customers. Other days are chosen for
// availability, from today on.
function MonthGrid({ month, data, selected, onToggle, onOpen }) {
  const [year, number] = month.split('-').map(Number)
  const first = formatDateParts(year, number, 1)
  const blanks = weekdayIndex(first)
  const available = new Set(data.available)
  const planned = new Map(data.planned.map((day) => [day.date, day.planningId]))
  const days = Array.from({ length: daysInMonth(year, number) }, (_, index) => formatDateParts(year, number, index + 1))
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-semibold uppercase text-ink-500" aria-hidden="true">
        {WEEKDAY_SHORT.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-1" data-testid="kalender" data-maand={month}>
        {Array.from({ length: blanks }, (_, index) => (
          <li key={`leeg-${index}`} aria-hidden="true" />
        ))}
        {days.map((date) => {
          const isPlanned = planned.has(date)
          const isAvailable = available.has(date)
          const isSelected = selected.has(date)
          const disabled = !isPlanned && (date < data.today || date > data.lastDate)
          const state = isPlanned ? 'ingepland, open deze dag' : isAvailable ? 'beschikbaar' : 'niet beschikbaar'
          const tone = isSelected
            ? 'bg-ink-950 text-white ring-2 ring-flare-500'
            : isPlanned
              ? `bg-flare-700 text-white ${date < data.today ? 'opacity-60' : ''}`
              : isAvailable
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-white text-ink-800'
          return (
            <li key={date}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={isPlanned ? undefined : isSelected}
                aria-label={`${formatDateLong(date)}, ${state}`}
                onClick={() => (isPlanned ? onOpen(planned.get(date)) : onToggle(date))}
                className={`flex aspect-square w-full min-h-11 flex-col items-center justify-center rounded-xl border border-ink-100 text-sm font-semibold transition-transform duration-150 ease-premium active:scale-90 disabled:opacity-35 ${tone}`}
              >
                {Number(date.slice(8))}
                {isPlanned && <span aria-hidden="true" className="mt-0.5 h-1.5 w-1.5 rounded-full bg-current" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded bg-emerald-100 ring-1 ring-emerald-300" aria-hidden="true" />
        Beschikbaar
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded bg-flare-700" aria-hidden="true" />
        Ingepland
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded bg-ink-950" aria-hidden="true" />
        Gekozen
      </li>
    </ul>
  )
}

function Actions({ busy, disabled, onSave }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <ActionButton fullWidth disabled={busy || disabled} onClick={() => onSave(true)}>
        Beschikbaar
      </ActionButton>
      <ActionButton fullWidth variant="secondary" disabled={busy || disabled} onClick={() => onSave(false)}>
        Niet beschikbaar
      </ActionButton>
    </div>
  )
}

function AvailabilityPage() {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  // Coming back from a planned day opens the same month again.
  const [month, setMonth] = useState(() => {
    const asked = search.get('maand')
    const current = monthOf(todayInAmsterdam())
    return /^\d{4}-\d{2}$/.test(asked ?? '') && asked > current ? asked : current
  })
  const state = usePortalData(`/beschikbaarheid?maand=${month}`)
  const [mode, setMode] = useState('datums')
  const [selected, setSelected] = useState(() => new Set())
  const [range, setRange] = useState({ van: '', tot: '' })
  const [weekdays, setWeekdays] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  function toggle(date) {
    setResult(null)
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(date)) next.delete(date)
      else next.add(date)
      return next
    })
  }

  async function save(open) {
    const body =
      mode === 'datums'
        ? { soort: 'datums', open, datums: [...selected] }
        : mode === 'periode'
          ? { soort: 'periode', open, ...range }
          : { soort: 'herhalend', open, ...range, weekdagen: [...weekdays] }
    setBusy(true)
    setResult(null)
    try {
      const response = await portalApi('/beschikbaarheid', { method: 'POST', body })
      const what = response.changed === 1 ? '1 dag' : `${response.changed} dagen`
      setResult({
        tone: response.blocked.length ? 'warning' : 'success',
        text: response.blocked.length ? `${what} aangepast. ${response.message}` : `${what} aangepast: ${open ? 'beschikbaar' : 'niet beschikbaar'}.`,
      })
      setSelected(new Set())
      await state.reload()
    } catch (error) {
      setResult({ tone: 'error', text: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const today = todayInAmsterdam()
  const [year, number] = month.split('-').map(Number)
  const rangeReady = range.van && range.tot && (mode !== 'herhalend' || weekdays.size > 0)

  return (
    <div className="grid gap-5 pb-24">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Agenda</h1>
        <p className="mt-1 text-ink-600">Je ingeplande dagen en je beschikbaarheid. Geef aan op welke dagen je kunt werken; Evolve Mobility kiest de locatie.</p>
      </header>
      <div role="tablist" aria-label="Manier van kiezen" className="grid grid-cols-3 rounded-full bg-ink-100 p-1">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            onClick={() => {
              setMode(item.id)
              setResult(null)
            }}
            className={`min-h-11 rounded-full text-sm font-semibold ${mode === item.id ? 'bg-white text-ink-950 shadow-base' : 'text-ink-600'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div aria-live="polite">{result && <Notice tone={result.tone}>{result.text}</Notice>}</div>

      {mode === 'datums' ? (
        <section className="grid gap-3 rounded-3xl border border-ink-100 bg-white p-4 shadow-base">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonth(monthOf(addMonths(`${month}-01`, -1)))}
              disabled={month <= monthOf(today)}
              className="min-h-11 min-w-11 rounded-full text-xl font-semibold text-ink-800 hover:bg-ink-100 disabled:opacity-30"
              aria-label="Vorige maand"
            >
              ‹
            </button>
            <h2 className="text-base font-semibold" data-testid="maand">
              {formatMonth(year, number)}
            </h2>
            <button
              type="button"
              onClick={() => setMonth(monthOf(addMonths(`${month}-01`, 1)))}
              className="min-h-11 min-w-11 rounded-full text-xl font-semibold text-ink-800 hover:bg-ink-100"
              aria-label="Volgende maand"
            >
              ›
            </button>
          </div>
          {state.data && state.data.month === month ? <MonthGrid month={month} data={state.data} selected={selected} onToggle={toggle} onOpen={(planningId) => navigate(`/portal/dag/${planningId}`, { state: { back: `/portal/beschikbaarheid?maand=${month}` } })} /> : <Skeleton rows={1} />}
          <Legend />
          <p className="text-sm text-ink-600">Tik op een oranje dag om te zien waar je die dag bent en wie er komen. Tik op andere dagen en kies daarna beschikbaar of niet beschikbaar.</p>
        </section>
      ) : (
        <section className="grid gap-4 rounded-3xl border border-ink-100 bg-white p-4 shadow-base sm:p-5">
          {mode === 'herhalend' && (
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-ink-700">Elke</legend>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_NAMES.map((name, index) => {
                  const active = weekdays.has(index)
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setWeekdays((current) => {
                          const next = new Set(current)
                          if (next.has(index)) next.delete(index)
                          else next.add(index)
                          return next
                        })
                      }
                      className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${active ? 'border-ink-950 bg-ink-950 text-white' : 'border-ink-200 bg-white text-ink-800'}`}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Van" type="date" min={today} value={range.van} onChange={(event) => setRange((current) => ({ ...current, van: event.target.value }))} />
            <TextField label="Tot en met" type="date" min={range.van || today} value={range.tot} onChange={(event) => setRange((current) => ({ ...current, tot: event.target.value }))} />
          </div>
          <Actions busy={busy} disabled={!rangeReady} onSave={save} />
        </section>
      )}

      {mode === 'datums' && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 border-t border-ink-100 bg-white/95 px-5 py-3 shadow-floating backdrop-blur">
          <div className="mx-auto grid max-w-3xl gap-2">
            <p className="text-sm font-medium text-ink-800">{selected.size === 1 ? '1 dag gekozen' : `${selected.size} dagen gekozen`}</p>
            <Actions busy={busy} onSave={save} />
          </div>
        </div>
      )}
    </div>
  )
}

export default AvailabilityPage
