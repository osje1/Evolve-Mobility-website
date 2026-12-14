import { useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import LocationPicker from './LocationPicker.jsx'
import { DayPanel } from './day/DayPanel.jsx'
import { LoadState, PageHeader, Panel, useAdminData, useFlash } from './ui.jsx'
import { daysInMonth, formatDateLong, formatDateParts, formatDateShort, formatMonth, todayInAmsterdam, weekdayIndex } from '../../shared/time.js'

const WEEKDAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

function shiftMonth(month, delta) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function ErrorText({ error }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  )
}

function BulkForm({ dates, dealers, onDone, onClear }) {
  const [locationId, setLocationId] = useState('')
  const [breakEnabled, setBreakEnabled] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await adminApi('/beschikbaarheid/meerdere', { method: 'POST', body: { datums: dates, vestigingId: Number(locationId), pauzeAan: breakEnabled } })
      onDone(result)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" aria-label="Meerdere datums openzetten">
      <h2 className="text-lg font-semibold">Meerdere datums openzetten</h2>
      <p className="text-sm text-ink-600">Klik in de agenda op de datums die u wilt openzetten.</p>
      <ErrorText error={error} />
      <p className="text-sm text-ink-800" aria-live="polite">
        {dates.length === 0 ? 'Nog geen datums gekozen.' : `Gekozen: ${dates.map(formatDateShort).join(', ')}`}
      </p>
      <LocationPicker dealers={dealers} value={locationId} onChange={setLocationId} />
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
        Lunchpauze van 30 minuten na het derde tijdslot
      </label>
      <div className="flex flex-wrap gap-2">
        <ActionButton type="submit" disabled={busy || dates.length === 0 || !locationId}>
          {busy ? 'Bezig...' : `${dates.length} ${dates.length === 1 ? 'datum' : 'datums'} openzetten`}
        </ActionButton>
        {dates.length > 0 && (
          <ActionButton variant="secondary" onClick={onClear}>
            Selectie wissen
          </ActionButton>
        )}
      </div>
    </form>
  )
}

function AgendaPage() {
  const today = todayInAmsterdam()
  // ?dag= opens a date (coming back from a booking); state.open unfolds the location of that booking.
  const [params] = useSearchParams()
  const askedDay = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dag') ?? '') ? params.get('dag') : null
  const reopen = useLocation().state?.open ?? null
  const [month, setMonth] = useState((askedDay ?? today).slice(0, 7))
  const agenda = useAdminData(`/beschikbaarheid?maand=${month}`)
  const [selected, setSelected] = useState(askedDay)
  const [bulk, setBulk] = useState(false)
  const [bulkDates, setBulkDates] = useState([])
  const [flash, showFlash] = useFlash()
  const editorRef = useRef(null)

  useEffect(() => {
    if (selected) editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selected])

  // Navigation works from the chosen month (not the month on screen), so quick clicks add up. Changing
  // month clears the selected date: the panel must only ever show data of the loaded month.
  function changeMonth(delta) {
    setMonth((current) => shiftMonth(current, delta))
    setSelected(null)
  }

  function goToday() {
    setMonth(today.slice(0, 7))
    setSelected(bulk ? null : today)
  }

  function clickDate(date, existing) {
    if (bulk) {
      if (existing) return
      setBulkDates((current) => (current.includes(date) ? current.filter((item) => item !== date) : [...current, date].sort()))
    } else {
      setSelected(date)
    }
  }

  return (
    <div>
      <PageHeader title="Agenda">
        <ActionButton size="sm" variant="secondary" onClick={goToday}>
          Vandaag
        </ActionButton>
        <ActionButton
          size="sm"
          variant={bulk ? 'dark' : 'secondary'}
          aria-pressed={bulk}
          onClick={() => {
            setBulk((value) => !value)
            setSelected(null)
            setBulkDates([])
          }}
        >
          {bulk ? 'Klaar met meerdere datums' : 'Meerdere datums tegelijk'}
        </ActionButton>
      </PageHeader>
      {flash}
      <LoadState state={agenda}>
        {(data) => {
          const [year, number] = data.month.split('-').map(Number)
          // While another month loads, the old cells stay visible but cannot be clicked.
          const loadingOther = data.month !== month
          // A date can have several locations (one per dealer); the cell shows them together.
          const byDate = new Map()
          for (const day of data.days) byDate.set(day.date, [...(byDate.get(day.date) ?? []), day])
          const leading = weekdayIndex(formatDateParts(year, number, 1))
          const cells = []
          for (let i = 0; i < leading; i++) cells.push(<div key={`empty-${i}`} aria-hidden="true" />)
          for (let dayNumber = 1; dayNumber <= daysInMonth(year, number); dayNumber++) {
            const date = formatDateParts(year, number, dayNumber)
            const dayList = byDate.get(date) ?? []
            const day = dayList[0]
            const multiple = dayList.length > 1
            const past = date < data.today
            const inBulk = bulkDates.includes(date)
            const isSelected = selected === date
            const booked = dayList.reduce((sum, item) => sum + item.pending + item.approved, 0)
            const free = dayList.reduce((sum, item) => sum + item.free, 0)
            const pending = dayList.reduce((sum, item) => sum + item.pending, 0)
            const anyActive = dayList.some((item) => item.active)
            const label = [
              formatDateLong(date),
              multiple
                ? `${dayList.length} locaties: ${dayList.map((item) => item.dealer.name).join(', ')}, ${booked} geboekt, ${free} vrij${pending ? `, ${pending} te controleren` : ''}`
                : day
                  ? `${day.dealer.name}, ${day.location.city}${day.active ? '' : ', niet zichtbaar voor klanten'}, ${booked} geboekt, ${free} vrij${pending ? `, ${pending} te controleren` : ''}`
                  : 'niets gepland',
            ].join(', ')
            cells.push(
              <button
                key={date}
                type="button"
                disabled={loadingOther || (bulk && (past || Boolean(day)))}
                aria-label={label}
                aria-pressed={bulk ? inBulk : isSelected}
                onClick={() => clickDate(date, Boolean(day))}
                className={`relative flex min-h-20 flex-col items-start gap-0.5 rounded-xl border p-1.5 text-left text-xs transition-transform duration-200 ease-premium hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-40 sm:min-h-28 sm:p-2 ${
                  isSelected || inBulk ? 'border-flare-500 ring-2 ring-flare-500' : 'border-ink-200'
                } ${day ? (anyActive ? 'bg-white' : 'bg-ink-100') : past ? 'bg-ink-50 opacity-60' : 'bg-ink-50'}`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full font-heading text-sm font-semibold ${
                    date === data.today ? 'bg-flare-700 text-white' : 'text-ink-950'
                  }`}
                >
                  {dayNumber}
                </span>
                {day && (
                  <>
                    {/* Phones: a dot only (the cell is too narrow for a place name); the list below the grid has the details. */}
                    <span className={`h-2 w-2 rounded-full sm:hidden ${anyActive ? 'bg-flare-600' : 'bg-ink-400'}`} aria-hidden="true" />
                    <span className="hidden w-full break-words font-semibold leading-tight text-flare-800 sm:line-clamp-2">{multiple ? `${dayList.length} locaties` : day.location.city}</span>
                    <span className="hidden w-full truncate text-ink-600 sm:block">{multiple ? dayList.map((item) => item.location.city).join(', ') : day.dealer.name}</span>
                    <span className="hidden text-ink-600 sm:block">
                      {booked} geboekt, {free} vrij
                    </span>
                    {pending > 0 && (
                      <span className="absolute bottom-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-flare-700 px-1 text-[10px] font-semibold text-white sm:bottom-auto sm:top-1 sm:h-5 sm:min-w-5 sm:text-[11px]" aria-hidden="true">
                        {pending}
                      </span>
                    )}
                  </>
                )}
              </button>,
            )
          }

          return (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_28rem]">
              <Panel>
                <div className="mb-4 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => changeMonth(-1)}
                    aria-label="Vorige maand"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-ink-200 bg-white hover:border-ink-900"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <p className="font-heading text-lg font-semibold capitalize" aria-live="polite" data-testid="maand">
                    {formatMonth(...month.split('-').map(Number))}
                  </p>
                  <button
                    type="button"
                    onClick={() => changeMonth(1)}
                    aria-label="Volgende maand"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-ink-200 bg-white hover:border-ink-900"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase text-ink-500 sm:gap-2" aria-hidden="true">
                  {WEEKDAYS.map((weekday) => (
                    <div key={weekday}>{weekday}</div>
                  ))}
                </div>
                <div className={`mt-2 grid grid-cols-7 gap-1 sm:gap-2 ${loadingOther ? 'opacity-50' : ''}`} aria-busy={loadingOther}>
                  {cells}
                </div>
                {/* Phones: the planned days of this month as a readable list. */}
                {data.days.length > 0 && (
                  <ul className="mt-4 grid gap-1 sm:hidden" aria-label="Gepland deze maand">
                    {data.days.map((day) => (
                      <li key={day.id}>
                        <button
                          type="button"
                          onClick={() => clickDate(day.date, true)}
                          disabled={bulk || loadingOther}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-ink-50 disabled:opacity-50"
                        >
                          <span>
                            <span className="font-medium text-ink-950 first-letter:uppercase">{formatDateShort(day.date)}</span>{' '}
                            <span className="text-ink-700">
                              {day.location.city}, {day.dealer.name}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-ink-500">
                            {day.pending + day.approved} geboekt{day.pending ? `, ${day.pending} te controleren` : ''}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-4 flex items-center gap-2 text-xs text-ink-500">
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-flare-700 px-1 text-[11px] font-semibold text-white" aria-hidden="true">
                    2
                  </span>
                  aantal boekingen dat u nog moet controleren
                </p>
              </Panel>
              <div ref={editorRef} className="grid content-start gap-6">
                <Panel>
                  {bulk ? (
                    <BulkForm
                      dates={bulkDates}
                      dealers={data.dealers}
                      onClear={() => setBulkDates([])}
                      onDone={(result) => {
                        setBulkDates([])
                        const skipped = result.skipped.length ? ` Overgeslagen: ${result.skipped.map((item) => `${formatDateShort(item.date)} (${item.reason.toLowerCase()})`).join(', ')}` : ''
                        showFlash(`${result.created.length} ${result.created.length === 1 ? 'datum' : 'datums'} opengezet.${skipped}`)
                        agenda.reload()
                      }}
                    />
                  ) : selected ? (
                    <DayPanel key={selected} date={selected} onChanged={agenda.reload} reopen={selected === askedDay ? reopen : null} />
                  ) : (
                    <p className="text-sm text-ink-600">Klik op een dag in de agenda om te zien wat er gepland staat of om een dag open te zetten.</p>
                  )}
                </Panel>
              </div>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default AgendaPage
