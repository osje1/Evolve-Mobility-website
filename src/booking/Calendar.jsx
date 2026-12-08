import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { daysInMonth, formatDateLong, formatDateParts, formatMonth, parseDate, weekdayIndex } from '../../shared/time.js'

const WEEKDAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

function dayLabel(day) {
  const base = `${formatDateLong(day.date)}, ${day.city}`
  if (day.full) return `${base}, vol`
  return `${base}, ${day.freeSlots} ${day.freeSlots === 1 ? 'tijd' : 'tijden'} vrij`
}

function monthKey(date) {
  return date.slice(0, 7)
}

function monthsBetween(firstDate, lastDate) {
  const months = []
  let { year, month } = parseDate(firstDate)
  const end = parseDate(lastDate)
  while (year < end.year || (year === end.year && month <= end.month)) {
    months.push({ year, month, key: `${year}-${String(month).padStart(2, '0')}` })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return months
}

// Month grid for wider screens.
function MonthGrid({ days, window, onSelect }) {
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days])
  const months = useMemo(() => monthsBetween(window.firstDate, window.lastDate), [window])
  const firstBookable = days.find((day) => !day.full) ?? days[0]
  const initialIndex = Math.max(0, firstBookable ? months.findIndex((m) => m.key === monthKey(firstBookable.date)) : 0)
  const [index, setIndex] = useState(initialIndex)
  const current = months[index]
  const leading = weekdayIndex(formatDateParts(current.year, current.month, 1))
  const count = daysInMonth(current.year, current.month)

  const cells = []
  for (let i = 0; i < leading; i++) cells.push(<div key={`empty-${i}`} />)
  for (let dayNumber = 1; dayNumber <= count; dayNumber++) {
    const date = formatDateParts(current.year, current.month, dayNumber)
    const day = byDate.get(date)
    if (day && !day.full) {
      cells.push(
        <button
          key={date}
          type="button"
          onClick={() => onSelect(date)}
          aria-label={dayLabel(day)}
          className="flex min-h-20 flex-col items-start justify-between rounded-xl border border-ink-200 bg-white p-2 text-left shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 focus-visible:ring-offset-white"
        >
          <span className="font-heading text-lg font-semibold text-ink-950">{dayNumber}</span>
          <span className="line-clamp-2 w-full break-words text-xs font-medium leading-tight text-flare-700">{day.city}</span>
        </button>,
      )
    } else if (day && day.full) {
      cells.push(
        <div key={date} aria-label={dayLabel(day)} role="img" className="flex min-h-20 flex-col items-start justify-between rounded-xl bg-ink-100 p-2">
          <span className="font-heading text-lg font-semibold text-ink-400">{dayNumber}</span>
          <span className="text-xs font-medium text-ink-500">vol</span>
        </div>,
      )
    } else {
      cells.push(
        <div key={date} className="flex min-h-20 items-start p-2" aria-hidden="true">
          <span className="font-heading text-lg text-ink-300">{dayNumber}</span>
        </div>,
      )
    }
  }

  return (
    <div className="hidden sm:block">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setIndex((value) => value - 1)}
          disabled={index === 0}
          aria-label="Vorige maand"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-800 transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-ink-900 disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-offset-white"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="font-heading text-lg font-semibold capitalize text-ink-950" aria-live="polite">
          {formatMonth(current.year, current.month)}
        </p>
        <button
          type="button"
          onClick={() => setIndex((value) => value + 1)}
          disabled={index === months.length - 1}
          aria-label="Volgende maand"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-800 transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-ink-900 disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-offset-white"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-5 grid grid-cols-7 gap-2 text-center text-xs font-semibold uppercase tracking-wide text-ink-500" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday}>{weekday}</div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-2">{cells}</div>
    </div>
  )
}

// List of dates for narrow screens: bigger tap targets and room for long place names.
function DateList({ days, onSelect }) {
  const groups = []
  for (const day of days) {
    const key = monthKey(day.date)
    let group = groups.find((item) => item.key === key)
    if (!group) {
      const { year, month } = parseDate(day.date)
      group = { key, label: formatMonth(year, month), days: [] }
      groups.push(group)
    }
    group.days.push(day)
  }

  return (
    <div className="grid gap-6 sm:hidden">
      {groups.map((group) => (
        <section key={group.key}>
          <h3 className="font-heading text-base font-semibold capitalize text-ink-950">{group.label}</h3>
          <ul className="mt-3 grid gap-2">
            {group.days.map((day) => {
              const weekdayAndDate = formatDateLong(day.date).replace(/ \d{4}$/, '')
              return (
                <li key={day.date}>
                  {day.full ? (
                    <div role="img" aria-label={dayLabel(day)} className="flex min-h-16 items-center justify-between gap-3 rounded-2xl bg-ink-100 px-4 py-3">
                      <span className="text-ink-500">
                        <span className="block font-medium first-letter:uppercase">{weekdayAndDate}</span>
                        <span className="block text-sm">{day.city}</span>
                      </span>
                      <span className="text-sm font-medium text-ink-500">vol</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelect(day.date)}
                      aria-label={dayLabel(day)}
                      className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-left shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 focus-visible:ring-offset-white"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-ink-950 first-letter:uppercase">{weekdayAndDate}</span>
                        <span className="block text-sm font-medium text-flare-700">{day.city}</span>
                        <span className="block text-sm text-ink-500">
                          {day.freeSlots} {day.freeSlots === 1 ? 'tijd' : 'tijden'} vrij
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-ink-500" aria-hidden="true" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Calendar({ days, window, onSelect }) {
  return (
    <>
      <MonthGrid days={days} window={window} onSelect={onSelect} />
      <DateList days={days} onSelect={onSelect} />
    </>
  )
}

export default Calendar
