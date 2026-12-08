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
// bookings: [{ startTime, status }] for this date. Only holding statuses occupy a slot.
export function availableSlots({ date, breakEnabled = true, disabledSlots = [], bookings = [], now }) {
  if (!(now instanceof Date)) throw new Error('now is required')
  if (!isDateInWindow(date, now)) return []
  const disabled = new Set(disabledSlots.map(normalizeTime))
  const taken = new Set(
    bookings.filter((booking) => HOLDING_STATUSES.includes(booking.status)).map((booking) => normalizeTime(booking.startTime)),
  )
  return daySlots({ breakEnabled }).filter(
    (slot) => !disabled.has(slot.start) && !taken.has(slot.start) && isSlotStartAllowed(date, slot.start, now),
  )
}

export function formatSlot(slot) {
  return `${slot.start} tot ${slot.end}`
}
