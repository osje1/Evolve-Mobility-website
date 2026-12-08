// Date and time helpers for Europe/Amsterdam.
//
// Rules used throughout the booking system:
// - Calendar dates are plain strings 'YYYY-MM-DD' and times are plain strings 'HH:MM' (local Amsterdam time).
// - Date arithmetic on those strings is done with Date.UTC, which never observes daylight saving time,
//   so adding a day can never shift the date.
// - Only when comparing with "now" do we convert an Amsterdam wall time to a real instant, using Intl.

import { TIME_ZONE } from './config.js'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/

export function parseDate(value) {
  const match = DATE_RE.exec(String(value))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null
  }
  return { year, month, day }
}

export function isValidDate(value) {
  return parseDate(value) !== null
}

function pad(number, length = 2) {
  return String(number).padStart(length, '0')
}

export function formatDateParts(year, month, day) {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

export function addDays(date, days) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  const probe = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days))
  return formatDateParts(probe.getUTCFullYear(), probe.getUTCMonth() + 1, probe.getUTCDate())
}

export function addMonths(date, months) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  // Clamp to the last day of the target month (31 Aug minus 6 months is 28 or 29 Feb).
  const target = new Date(Date.UTC(parts.year, parts.month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  return formatDateParts(target.getUTCFullYear(), target.getUTCMonth() + 1, Math.min(parts.day, lastDay))
}

// Monday = 0 ... Sunday = 6
export function weekdayIndex(date) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  return (new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function normalizeTime(value) {
  const match = TIME_RE.exec(String(value))
  if (!match) return null
  return `${match[1]}:${match[2]}`
}

export function timeToMinutes(value) {
  const time = normalizeTime(value)
  if (!time) throw new Error('Invalid time')
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export function minutesToTime(totalMinutes) {
  if (!Number.isInteger(totalMinutes) || totalMinutes < 0 || totalMinutes >= 24 * 60) {
    throw new Error('Time out of range')
  }
  return `${pad(Math.floor(totalMinutes / 60))}:${pad(totalMinutes % 60)}`
}

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

// Amsterdam wall clock parts of an instant.
export function zonedParts(instant) {
  const values = {}
  for (const part of partsFormatter.formatToParts(instant)) values[part.type] = part.value
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
    second: Number(values.second),
  }
}

export function todayInAmsterdam(now = new Date()) {
  return zonedParts(now).date
}

// Offset of Amsterdam relative to UTC at a given instant, in minutes (60 in winter, 120 in summer).
function offsetMinutesAt(epochMs) {
  const parts = zonedParts(new Date(epochMs))
  const { year, month, day } = parseDate(parts.date)
  const [hour, minute] = parts.time.split(':').map(Number)
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, parts.second)
  return Math.round((asUtc - Math.floor(epochMs / 1000) * 1000) / 60000)
}

// The real instant of an Amsterdam wall clock time on a date.
export function amsterdamToInstant(date, time) {
  const parts = parseDate(date)
  const normalized = normalizeTime(time)
  if (!parts || !normalized) throw new Error('Invalid date or time')
  const [hour, minute] = normalized.split(':').map(Number)
  const naive = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute)
  const firstGuess = naive - offsetMinutesAt(naive) * 60000
  const correctedOffset = offsetMinutesAt(firstGuess)
  return new Date(naive - correctedOffset * 60000)
}

const longDateFormatter = new Intl.DateTimeFormat('nl-NL', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const shortDateFormatter = new Intl.DateTimeFormat('nl-NL', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const monthFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const instantFormatter = new Intl.DateTimeFormat('nl-NL', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function dateAtNoonUtc(date) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  // Noon UTC keeps the formatted calendar day stable regardless of the formatter's time zone.
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12))
}

// "zaterdag 14 maart 2026"
export function formatDateLong(date) {
  return longDateFormatter.format(dateAtNoonUtc(date))
}

// "za 14 mrt"
export function formatDateShort(date) {
  return shortDateFormatter.format(dateAtNoonUtc(date)).replace(/\./g, '')
}

// "maart 2026"
export function formatMonth(year, month) {
  return monthFormatter.format(new Date(Date.UTC(year, month - 1, 15, 12)))
}

// "14 mrt 2026, 09:15" for timestamps (audit trail), always in Amsterdam time.
export function formatInstant(instant) {
  return instantFormatter.format(new Date(instant))
}

// "14-03-2026"
export function formatDateNumeric(date) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  return `${pad(parts.day)}-${pad(parts.month)}-${parts.year}`
}

const mediumDateFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })

// "12 november 2026"
export function formatDateMedium(date) {
  return mediumDateFormatter.format(dateAtNoonUtc(date))
}
