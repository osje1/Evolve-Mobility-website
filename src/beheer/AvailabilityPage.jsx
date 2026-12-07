import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { daySlots, formatSlot } from '../../shared/slots.js'
import { daysInMonth, formatDateLong, formatDateParts, formatDateShort, formatMonth, todayInAmsterdam, weekdayIndex } from '../../shared/time.js'

const WEEKDAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

function shiftMonth(month, delta) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function LocationSelect({ dealers, value, onChange, currentLocation }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium text-ink-700">
      Vestiging
      <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="">Kies een vestiging</option>
        {dealers.map((dealer) => {
          const options = dealer.locations.filter((location) => location.active || String(location.id) === String(currentLocation))
          if (options.length === 0) return null
          return (
            <optgroup key={dealer.id} label={dealer.active ? dealer.name : `${dealer.name} (niet actief)`}>
              {options.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                  {location.active ? '' : ' (niet actief)'}
                </option>
              ))}
            </optgroup>
          )
        })}
      </select>
    </label>
  )
}

function DayEditor({ date, day, dealers, onSaved, onDeleted }) {
  const [locationId, setLocationId] = useState(day ? String(day.location.id) : '')
  const [breakEnabled, setBreakEnabled] = useState(day ? day.breakEnabled : true)
  const [disabled, setDisabled] = useState(day ? day.disabledSlots : [])
  const [active, setActive] = useState(day ? day.active : true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const deleteRef = useRef(null)
  const booked = useMemo(() => new Set(day ? day.slots.filter((slot) => slot.booked).map((slot) => slot.start) : []), [day])
  const slots = daySlots({ breakEnabled })

  function toggleSlot(start) {
    setDisabled((current) => (current.includes(start) ? current.filter((item) => item !== start) : [...current, start]))
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const validStarts = new Set(slots.map((slot) => slot.start))
      const saved = await adminApi(`/beschikbaarheid/${date}`, {
        method: 'PUT',
        body: { vestigingId: Number(locationId), pauzeAan: breakEnabled, uitgeschakeldeSloten: disabled.filter((start) => validStarts.has(start)), actief: active },
      })
      onSaved(saved)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await adminApi(`/beschikbaarheid/${date}`, { method: 'DELETE' })
      deleteRef.current?.close()
      onDeleted(date)
    } catch (caught) {
      deleteRef.current?.close()
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <form onSubmit={save} className="grid gap-4" aria-label={`Beschikbaarheid ${formatDateLong(date)}`}>
      <h2 className="text-lg font-semibold first-letter:uppercase">{formatDateLong(date)}</h2>
      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {booked.size > 0 && (
        <p className="text-sm text-ink-600">
          Op deze dag {booked.size === 1 ? 'staat 1 actieve boeking' : `staan ${booked.size} actieve boekingen`}. Geboekte tijdsloten kunnen niet uit.
        </p>
      )}
      <LocationSelect dealers={dealers} value={locationId} onChange={setLocationId} currentLocation={day?.location.id} />
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
        Lunchpauze van 30 minuten na het derde tijdslot
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink-700">Tijdsloten (uitvinken om een slot uit te zetten)</legend>
        {slots.map((slot) => {
          const isBooked = booked.has(slot.start)
          return (
            <label key={slot.start} className="flex items-center gap-3 text-sm text-ink-800">
              <input
                type="checkbox"
                className="h-5 w-5 accent-flare-700"
                checked={!disabled.includes(slot.start)}
                disabled={isBooked}
                onChange={() => toggleSlot(slot.start)}
              />
              {formatSlot(slot)}
              {isBooked && <span className="text-xs font-semibold text-flare-800">geboekt</span>}
            </label>
          )
        })}
      </fieldset>
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={active} onChange={(event) => setActive(event.target.checked)} />
        Zichtbaar voor klanten
      </label>
      <div className="flex flex-wrap gap-2">
        <ActionButton type="submit" disabled={busy || !locationId}>
          {busy ? 'Bezig...' : 'Opslaan'}
        </ActionButton>
        {day && (
          <ActionButton variant="secondary" disabled={busy} onClick={() => deleteRef.current?.open()}>
            Verwijderen
          </ActionButton>
        )}
      </div>
    </form>
    {/* Outside the form above: a dialog contains its own form, and forms cannot be nested. */}
    <ConfirmDialog ref={deleteRef} title="Beschikbaarheid verwijderen" confirmLabel="Verwijderen" confirmVariant="danger" busy={busy} onConfirm={remove}>
      <p className="text-ink-700">De beschikbaarheid op {formatDateLong(date)} wordt verwijderd. Klanten kunnen deze datum dan niet meer kiezen.</p>
    </ConfirmDialog>
    </>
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
      <p className="text-sm text-ink-600">Klik in de kalender op de datums die u wilt openzetten.</p>
      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      <p className="text-sm text-ink-800" aria-live="polite">
        {dates.length === 0 ? 'Nog geen datums gekozen.' : `Gekozen: ${dates.map(formatDateShort).join(', ')}`}
      </p>
      <LocationSelect dealers={dealers} value={locationId} onChange={setLocationId} />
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

function AvailabilityPage() {
  const today = todayInAmsterdam()
  const [month, setMonth] = useState(today.slice(0, 7))
  const availability = useAdminData(`/beschikbaarheid?maand=${month}`)
  const [selected, setSelected] = useState(null)
  const [bulk, setBulk] = useState(false)
  const [bulkDates, setBulkDates] = useState([])
  const [flash, showFlash] = useFlash()
  const editorRef = useRef(null)

  useEffect(() => {
    if (selected) editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selected])

  // Navigation works from the chosen month (not the month on screen), so quick clicks add up. Changing
  // month clears the selected date: the editor must only ever show data of the loaded month.
  function changeMonth(delta) {
    setMonth((current) => shiftMonth(current, delta))
    setSelected(null)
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
      <PageHeader title="Beschikbaarheid">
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
      <LoadState state={availability}>
        {(data) => {
          const [year, number] = data.month.split('-').map(Number)
          // While another month loads, the old cells stay visible but cannot be clicked.
          const loadingOther = data.month !== month
          const [shownYear, shownNumber] = month.split('-').map(Number)
          const loaded = data.month === month
          const byDate = new Map(data.days.map((day) => [day.date, day]))
          const leading = weekdayIndex(formatDateParts(year, number, 1))
          const cells = []
          for (let i = 0; i < leading; i++) cells.push(<div key={`empty-${i}`} aria-hidden="true" />)
          for (let dayNumber = 1; dayNumber <= daysInMonth(year, number); dayNumber++) {
            const date = formatDateParts(year, number, dayNumber)
            const day = byDate.get(date)
            const past = date < data.today
            const inBulk = bulkDates.includes(date)
            const isSelected = selected === date
            const label = [
              formatDateLong(date),
              day ? `${day.location.name}${day.active ? '' : ', niet actief'}, ${day.pending + day.approved} geboekt, ${day.free} vrij` : 'geen beschikbaarheid',
            ].join(', ')
            cells.push(
              <button
                key={date}
                type="button"
                disabled={loadingOther || past || (bulk && Boolean(day))}
                aria-label={label}
                aria-pressed={bulk ? inBulk : isSelected}
                onClick={() => clickDate(date, Boolean(day))}
                className={`flex min-h-20 flex-col items-start gap-1 rounded-xl border p-1.5 text-left text-xs transition-transform duration-200 ease-premium hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-40 sm:min-h-24 sm:p-2 ${
                  isSelected || inBulk ? 'border-flare-500 ring-2 ring-flare-500' : 'border-ink-200'
                } ${day ? (day.active ? 'bg-white' : 'bg-ink-100') : 'bg-ink-50'} ${date === data.today ? 'outline outline-1 outline-ink-400' : ''}`}
              >
                <span className="font-heading text-base font-semibold text-ink-950">{dayNumber}</span>
                {day && (
                  <>
                    <span className="line-clamp-2 w-full break-words font-medium leading-tight text-flare-800">{day.location.city}</span>
                    <span className="hidden text-ink-600 sm:block">
                      {day.pending + day.approved} geboekt, {day.free} vrij
                    </span>
                  </>
                )}
              </button>,
            )
          }

          const selectedDay = selected ? byDate.get(selected) : null
          return (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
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
                    {formatMonth(shownYear, shownNumber)}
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
                <div className={`mt-2 grid grid-cols-7 gap-1 sm:gap-2 ${loaded ? '' : 'pointer-events-none opacity-50'}`} aria-busy={!loaded}>
                  {cells}
                </div>
              </Panel>
              <div ref={editorRef}>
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
                        availability.reload()
                      }}
                    />
                  ) : selected && loaded ? (
                    <DayEditor
                      key={`${selected}-${selectedDay ? JSON.stringify(selectedDay) : 'new'}`}
                      date={selected}
                      day={selectedDay}
                      dealers={data.dealers}
                      onSaved={() => {
                        showFlash(`Beschikbaarheid op ${formatDateShort(selected)} opgeslagen.`)
                        availability.reload()
                      }}
                      onDeleted={() => {
                        showFlash(`Beschikbaarheid op ${formatDateShort(selected)} verwijderd.`)
                        setSelected(null)
                        availability.reload()
                      }}
                    />
                  ) : (
                    <p className="text-sm text-ink-600">Kies een datum in de kalender om de beschikbaarheid in te stellen.</p>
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

export default AvailabilityPage
