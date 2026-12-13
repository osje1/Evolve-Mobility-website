// Slot calculation. Pure functions: "now" is always passed in, so tests can control time.
import { SLOT_CONFIG, MIN_LEAD_HOURS, MAX_DAYS_AHEAD, HOLDING_STATUSES } from './config.js'
import { addDays, amsterdamToInstant, isValidDate, minutesToTime, normalizeTime, timeToMinutes, todayInAmsterdam } from './time.js'

// All slots of a day, before removing disabled or occupied ones.
export function daySlots({ breakEnabled = true } = {}, config = SLOT_CONFIG) {
  const slots = []
  let start = timeToMinutes(config.firstStart)
  for (let index = 0; index < config.slotCount; index++) {
    if (breakEnabled && index === config.breakAfterSlot && config.breakMinutes > 0) {
      start += config.breakMinutes
    }
    const end = start + config.slotMinutes
    slots.push({ start: minutesToTime(start), end: minutesToTime(end) })
    start = end
  }
  return slots
}

export function findSlot(start, { breakEnabled = true } = {}) {
  const normalized = normalizeTime(start)
  return daySlots({ breakEnabled }).find((slot) => slot.start === normalized) ?? null
}

// First and last date a customer may book (inclusive), counted in Amsterdam.
export function bookingWindow(now) {
  const firstDate = todayInAmsterdam(now)
  return { firstDate, lastDate: addDays(firstDate, MAX_DAYS_AHEAD) }
}

export function isDateInWindow(date, now) {
  if (!isValidDate(date)) return false
  const { firstDate, lastDate } = bookingWindow(now)
  return date >= firstDate && date <= lastDate
}

// A slot may be booked only if it starts at least MIN_LEAD_HOURS real hours from now. Real hours matter:
// across the switch to summer time a calendar day is only 23 hours long.
export function isSlotStartAllowed(date, start, now) {
  return amsterdamToInstant(date, start).getTime() >= now.getTime() + MIN_LEAD_HOURS * 60 * 60 * 1000
}

// Slots a customer can still book on a day.
// bookings: [{ startTime, status }] for this date and location. Only holding statuses occupy a seat.
// capacity: customers per slot (the number of trainers at the location, at least 1).
export function availableSlots({ date, breakEnabled = true, disabledSlots = [], bookings = [], now, capacity = 1 }) {
  if (!(now instanceof Date)) throw new Error('now is required')
  if (!isDateInWindow(date, now)) return []
  const disabled = new Set(disabledSlots.map(normalizeTime))
  const taken = new Map()
  for (const booking of bookings) {
    if (!HOLDING_STATUSES.includes(booking.status)) continue
    const start = normalizeTime(booking.startTime)
    taken.set(start, (taken.get(start) ?? 0) + 1)
  }
  const seats = Math.max(1, capacity)
  return daySlots({ breakEnabled }).filter(
    (slot) => !disabled.has(slot.start) && (taken.get(slot.start) ?? 0) < seats && isSlotStartAllowed(date, slot.start, now),
  )
}

// First start and last end of the open (not switched off) slots of a day: the fixed working hours used in
// the calendar feed and the planning mails.
export function dayHours({ breakEnabled = true, disabledSlots = [] }) {
  const disabled = new Set(disabledSlots.map(normalizeTime))
  const open = daySlots({ breakEnabled }).filter((slot) => !disabled.has(slot.start))
  const slots = open.length ? open : daySlots({ breakEnabled })
  return { start: slots[0].start, end: slots[slots.length - 1].end }
}

export function formatSlot(slot) {
  return `${slot.start} tot ${slot.end}`
}
