import { describe, it, expect } from 'vitest'
import { daySlots, availableSlots, isSlotStartAllowed, bookingWindow, isDateInWindow, findSlot, formatSlot } from '../../shared/slots.js'
import { amsterdamToInstant } from '../../shared/time.js'
import { MIN_LEAD_HOURS, MAX_DAYS_AHEAD } from '../../shared/config.js'

const starts = (slots) => slots.map((slot) => slot.start)
// A moment well before the test dates, so the 24 hour rule does not interfere unless intended.
const EARLY = new Date('2027-01-01T10:00:00Z')

describe('daySlots', () => {
  it('has 6 slots of 75 minutes with a 30 minute break after the third', () => {
    expect(daySlots({ breakEnabled: true })).toEqual([
      { start: '09:00', end: '10:15' },
      { start: '10:15', end: '11:30' },
      { start: '11:30', end: '12:45' },
      { start: '13:15', end: '14:30' },
      { start: '14:30', end: '15:45' },
      { start: '15:45', end: '17:00' },
    ])
  })

  it('runs straight through without the break', () => {
    expect(daySlots({ breakEnabled: false })).toEqual([
      { start: '09:00', end: '10:15' },
      { start: '10:15', end: '11:30' },
      { start: '11:30', end: '12:45' },
      { start: '12:45', end: '14:00' },
      { start: '14:00', end: '15:15' },
      { start: '15:15', end: '16:30' },
    ])
  })

  it('defaults to the break being on, and follows a different configuration', () => {
    expect(starts(daySlots())).toEqual(['09:00', '10:15', '11:30', '13:15', '14:30', '15:45'])
    const custom = { slotMinutes: 60, firstStart: '08:30', slotCount: 4, breakAfterSlot: 2, breakMinutes: 45 }
    expect(starts(daySlots({ breakEnabled: true }, custom))).toEqual(['08:30', '09:30', '11:15', '12:15'])
  })

  it('finds a slot by start time and formats it', () => {
    expect(findSlot('13:15:00', { breakEnabled: true })).toEqual({ start: '13:15', end: '14:30' })
    expect(findSlot('13:15', { breakEnabled: false })).toBeNull()
    expect(formatSlot({ start: '09:00', end: '10:15' })).toBe('09:00 tot 10:15')
  })
})

describe('availableSlots', () => {
  it('removes disabled slots', () => {
    const slots = availableSlots({ date: '2027-02-10', breakEnabled: true, disabledSlots: ['09:00', '14:30'], now: EARLY })
    expect(starts(slots)).toEqual(['10:15', '11:30', '13:15', '15:45'])
  })

  it('treats te_controleren and goedgekeurd as occupied, afgewezen and geannuleerd as free', () => {
    const bookings = [
      { startTime: '09:00:00', status: 'te_controleren' },
      { startTime: '10:15:00', status: 'goedgekeurd' },
      { startTime: '11:30:00', status: 'afgewezen' },
      { startTime: '13:15:00', status: 'geannuleerd' },
    ]
    expect(starts(availableSlots({ date: '2027-02-10', bookings, now: EARLY }))).toEqual(['11:30', '13:15', '14:30', '15:45'])
  })

  it('combines pause off, disabled and occupied slots', () => {
    const slots = availableSlots({
      date: '2027-02-10',
      breakEnabled: false,
      disabledSlots: ['12:45'],
      bookings: [{ startTime: '14:00', status: 'goedgekeurd' }],
      now: EARLY,
    })
    expect(starts(slots)).toEqual(['09:00', '10:15', '11:30', '15:15'])
  })

  it('ignores disabled times that do not exist on that day', () => {
    expect(starts(availableSlots({ date: '2027-02-10', breakEnabled: true, disabledSlots: ['12:45'], now: EARLY }))).toHaveLength(6)
  })

  it('requires a "now"', () => {
    expect(() => availableSlots({ date: '2027-02-10' })).toThrow()
  })
})

describe('24 hour rule', () => {
  it('allows a slot exactly 24 hours ahead and not one minute less', () => {
    const slotInstant = amsterdamToInstant('2027-02-10', '13:15')
    const exactly = new Date(slotInstant.getTime() - MIN_LEAD_HOURS * 3600 * 1000)
    expect(isSlotStartAllowed('2027-02-10', '13:15', exactly)).toBe(true)
    expect(isSlotStartAllowed('2027-02-10', '13:15', new Date(exactly.getTime() + 60 * 1000))).toBe(false)
  })

  it('hides earlier slots of tomorrow but keeps the later ones', () => {
    const now = amsterdamToInstant('2027-02-09', '11:00')
    expect(starts(availableSlots({ date: '2027-02-10', now }))).toEqual(['11:30', '13:15', '14:30', '15:45'])
    expect(availableSlots({ date: '2027-02-09', now })).toEqual([])
  })

  it('uses real hours across the switch to summer time (that day has 23 hours)', () => {
    // Saturday 09:30, Sunday 28 March 2027 at 09:00 is only 22.5 real hours later.
    const now = amsterdamToInstant('2027-03-27', '09:30')
    expect(starts(availableSlots({ date: '2027-03-28', now }))).toEqual(['11:30', '13:15', '14:30', '15:45'])
    expect(isSlotStartAllowed('2027-03-28', '10:15', now)).toBe(false)
    // 10:15 is 23.75 real hours later, 11:30 is 25 hours later.
    expect(isSlotStartAllowed('2027-03-28', '11:30', now)).toBe(true)
  })

  it('uses real hours across the switch to winter time (that day has 25 hours)', () => {
    // Saturday 09:30, Sunday 31 October 2027 at 09:00 is 24.5 real hours later.
    const now = amsterdamToInstant('2027-10-30', '09:30')
    expect(starts(availableSlots({ date: '2027-10-31', now }))).toEqual(['09:00', '10:15', '11:30', '13:15', '14:30', '15:45'])
  })
})

describe('booking window', () => {
  it(`runs from today to ${MAX_DAYS_AHEAD} days ahead in Amsterdam`, () => {
    const now = new Date('2026-12-06T23:30:00Z') // already 7 December in Amsterdam
    expect(bookingWindow(now)).toEqual({ firstDate: '2026-12-07', lastDate: '2027-03-07' })
    expect(isDateInWindow('2027-03-07', now)).toBe(true)
    expect(isDateInWindow('2027-03-08', now)).toBe(false)
    expect(isDateInWindow('2026-12-06', now)).toBe(false)
    expect(isDateInWindow('not-a-date', now)).toBe(false)
    expect(availableSlots({ date: '2027-03-08', now })).toEqual([])
    expect(availableSlots({ date: '2027-03-07', now })).toHaveLength(6)
  })
})
