import { describe, it, expect, afterEach } from 'vitest'
import {
  addDays,
  addMonths,
  amsterdamToInstant,
  todayInAmsterdam,
  zonedParts,
  weekdayIndex,
  daysInMonth,
  isValidDate,
  normalizeTime,
  formatDateLong,
  formatDateShort,
  formatDateNumeric,
  formatMonth,
} from '../../shared/time.js'

const originalTz = process.env.TZ
afterEach(() => {
  process.env.TZ = originalTz
})

describe('amsterdamToInstant', () => {
  it('uses UTC+1 in winter and UTC+2 in summer', () => {
    expect(amsterdamToInstant('2027-01-15', '09:00').toISOString()).toBe('2027-01-15T08:00:00.000Z')
    expect(amsterdamToInstant('2027-07-15', '09:00').toISOString()).toBe('2027-07-15T07:00:00.000Z')
  })

  it('handles the switch to summer time (last Sunday of March)', () => {
    expect(amsterdamToInstant('2027-03-27', '09:00').toISOString()).toBe('2027-03-27T08:00:00.000Z')
    expect(amsterdamToInstant('2027-03-28', '09:00').toISOString()).toBe('2027-03-28T07:00:00.000Z')
    expect(amsterdamToInstant('2027-03-28', '01:30').toISOString()).toBe('2027-03-28T00:30:00.000Z')
    expect(amsterdamToInstant('2027-03-28', '03:30').toISOString()).toBe('2027-03-28T01:30:00.000Z')
  })

  it('handles the switch to winter time (last Sunday of October)', () => {
    expect(amsterdamToInstant('2027-10-30', '15:45').toISOString()).toBe('2027-10-30T13:45:00.000Z')
    expect(amsterdamToInstant('2027-10-31', '15:45').toISOString()).toBe('2027-10-31T14:45:00.000Z')
    expect(amsterdamToInstant('2026-10-25', '09:00').toISOString()).toBe('2026-10-25T08:00:00.000Z')
  })

  it('rejects invalid input', () => {
    expect(() => amsterdamToInstant('2027-02-30', '09:00')).toThrow()
    expect(() => amsterdamToInstant('2027-02-01', '25:00')).toThrow()
  })
})

describe('todayInAmsterdam', () => {
  it('follows the Amsterdam calendar, not UTC', () => {
    expect(todayInAmsterdam(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
    expect(todayInAmsterdam(new Date('2026-12-31T22:59:59Z'))).toBe('2026-12-31')
    expect(todayInAmsterdam(new Date('2027-06-30T22:30:00Z'))).toBe('2027-07-01')
    expect(todayInAmsterdam(new Date('2027-06-30T21:59:00Z'))).toBe('2027-06-30')
  })

  it('reports midnight as 00, not 24', () => {
    expect(zonedParts(new Date('2027-01-14T23:00:00Z'))).toEqual({ date: '2027-01-15', time: '00:00', second: 0 })
  })
})

describe('date arithmetic on strings', () => {
  it('never shifts a day across daylight saving changes', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28')
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29')
    expect(addDays('2027-10-30', 1)).toBe('2027-10-31')
    expect(addDays('2027-10-31', 1)).toBe('2027-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-12-07', 90)).toBe('2027-03-07')
  })

  it('adds months and clamps to the end of the month', () => {
    expect(addMonths('2027-08-31', -6)).toBe('2027-02-28')
    expect(addMonths('2028-08-31', -6)).toBe('2028-02-29')
    expect(addMonths('2027-01-15', 1)).toBe('2027-02-15')
    expect(addMonths('2027-01-15', -1)).toBe('2026-12-15')
  })

  it('computes weekdays (Monday first) and month lengths', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0)
    expect(weekdayIndex('2027-03-28')).toBe(6)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2027, 2)).toBe(28)
  })

  it('validates dates and times strictly', () => {
    expect(isValidDate('2027-02-29')).toBe(false)
    expect(isValidDate('2028-02-29')).toBe(true)
    expect(isValidDate('2027-1-5')).toBe(false)
    expect(isValidDate('2027-13-01')).toBe(false)
    expect(normalizeTime('09:00:00')).toBe('09:00')
    expect(normalizeTime('9:00')).toBeNull()
    expect(normalizeTime('24:00')).toBeNull()
  })
})

describe('formatting', () => {
  it('formats dates in Dutch', () => {
    expect(formatDateLong('2027-03-28')).toBe('zondag 28 maart 2027')
    expect(formatDateShort('2027-03-28')).toBe('zo 28 mrt')
    expect(formatDateNumeric('2027-03-08')).toBe('08-03-2027')
    expect(formatMonth(2027, 3)).toBe('maart 2027')
  })
})

describe('independence from the process time zone', () => {
  const zones = { UTC: 0, 'America/Los_Angeles': 480, 'Pacific/Kiritimati': -840, 'Asia/Tokyo': -540 }
  for (const [tz, expectedOffset] of Object.entries(zones)) {
    it(`gives identical results with TZ=${tz}`, () => {
      process.env.TZ = tz
      // Proves the process time zone really changed for this test.
      expect(new Date('2027-01-01T00:00:00Z').getTimezoneOffset()).toBe(expectedOffset)
      expect(addDays('2027-03-27', 1)).toBe('2027-03-28')
      expect(addDays('2027-10-30', 1)).toBe('2027-10-31')
      expect(amsterdamToInstant('2027-03-28', '09:00').toISOString()).toBe('2027-03-28T07:00:00.000Z')
      expect(amsterdamToInstant('2027-10-31', '09:00').toISOString()).toBe('2027-10-31T08:00:00.000Z')
      expect(todayInAmsterdam(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
      expect(formatDateLong('2027-03-28')).toBe('zondag 28 maart 2027')
      expect(weekdayIndex('2027-03-28')).toBe(6)
    })
  }
})
