// Portal for contractors: settings and pure functions shared by server and browser.
import { addDays, addMonths, parseDate, weekdayIndex } from './time.js'

export const PORTAL_SESSION_DAYS = 30
export const PORTAL_SESSION_COOKIE = 'em_portal'
export const INVITE_DAYS = 7
export const RESET_MINUTES = 60
export const LOGIN_STEP_MINUTES = 5
export const PASSWORD_MIN_LENGTH = 10
// Full customer data until this many days after the day; then names and status only, until one month.
export const FULL_DATA_DAYS = 7
// A change within this many hours before the day gets "Wijziging op korte termijn" in the subject.
export const SHORT_NOTICE_HOURS = 48
// Availability can be set this far ahead (and recurring rules are expanded within it).
export const AVAILABILITY_MAX_DAYS = 400

export const PORTAL_FROM = 'Evolve Mobility <planning@mail.evolvemobility.nl>'
export const OWNER_NAME = 'Oscar Spermon'
export const APP_NAME = 'Evolve Trainer'

export const CONTRACTOR_KIND_LABELS = Object.freeze({ zzp: 'Zzp', loondienst: 'Loondienst' })
export const PRESENCE_LABELS = Object.freeze({ open: 'Nog open', aanwezig: 'Aanwezig', niet_aanwezig: 'Niet aanwezig' })

// 1 = A, 26 = Z, 27 = AA, 28 = AB, ... (like spreadsheet columns). Never reused: the number comes from a
// database sequence.
export function letterForNumber(number) {
  if (!Number.isInteger(number) || number < 1) throw new Error('Invalid number')
  let rest = number
  let letters = ''
  while (rest > 0) {
    const index = (rest - 1) % 26
    letters = String.fromCharCode(65 + index) + letters
    rest = Math.floor((rest - 1) / 26)
  }
  return letters
}

// [letter][month 2 digits][sequence 2 digits][year 4 digits], for example B04012027.
export function formatProjectNumber(letter, date, sequence) {
  const parts = parseDate(date)
  if (!parts) throw new Error('Invalid date')
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 99) throw new Error('Sequence out of range')
  return `${letter}${String(parts.month).padStart(2, '0')}${String(sequence).padStart(2, '0')}${parts.year}`
}

// Money: always whole cents (integers). "€ 1.320,00".
export function formatEuro(cents) {
  const value = Number.isInteger(cents) ? cents : 0
  const sign = value < 0 ? '-' : ''
  const absolute = Math.abs(value)
  const euros = Math.floor(absolute / 100)
  const rest = String(absolute % 100).padStart(2, '0')
  return `${sign}€ ${String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${rest}`
}

// "320", "320,5", "320,50", "1.320,00", "€ 320" -> cents. Returns null when it is not a valid amount.
export function parseEuroToCents(input) {
  const text = String(input ?? '').replace(/€/g, '').replace(/\s/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.replace(/\./g, '').split(',')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents <= 100000000 ? cents : null
}

// What a contractor may see of the customers of a planned day, on a given date (both YYYY-MM-DD):
// 'volledig' from confirmation until 7 days after the day, 'namen' until one month after, then 'geen'.
export function customerVisibility(dayDate, today) {
  if (today <= addDays(dayDate, FULL_DATA_DAYS)) return 'volledig'
  if (today <= addMonths(dayDate, 1)) return 'namen'
  return 'geen'
}

// First day shown under "Verleden" (one month back).
export function pastWindowStart(today) {
  return addMonths(today, -1)
}

export function contractorName(contractor) {
  return [contractor.firstName, contractor.lastName].filter(Boolean).join(' ')
}

export const WEEKDAY_NAMES = Object.freeze(['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'])

// The dates of an availability change: single dates, a period (from and to included) or a weekly rule
// (weekdays: Monday = 0 ... Sunday = 6) within a period. Sorted and without duplicates. Returns null when the
// period is reversed or longer than AVAILABILITY_MAX_DAYS.
export function expandAvailability(input) {
  if (input.soort === 'datums') return [...new Set(input.datums)].sort()
  if (input.tot < input.van) return null
  const dates = []
  const weekdays = input.soort === 'herhalend' ? new Set(input.weekdagen) : null
  for (let date = input.van, steps = 0; date <= input.tot; date = addDays(date, 1), steps += 1) {
    if (steps > AVAILABILITY_MAX_DAYS) return null
    if (!weekdays || weekdays.has(weekdayIndex(date))) dates.push(date)
  }
  return dates
}
