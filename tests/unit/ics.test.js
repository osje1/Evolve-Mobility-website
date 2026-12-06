import { describe, it, expect } from 'vitest'
import { buildIcs, escapeIcsText, foldLine } from '../../server/mail/ics.js'

const base = {
  uid: 'boeking-7@evolvemobility.nl',
  date: '2027-03-28',
  startTime: '09:00',
  endTime: '10:15',
  summary: 'Training Elektrisch rijden',
  location: 'Gomes Aalsmeer, Stationsweg 10, 1431 AA Aalsmeer',
  description: 'Regel een\nRegel twee; met puntkomma',
  now: new Date('2027-03-01T12:34:56Z'),
}

describe('ics', () => {
  it('uses local Amsterdam times with an explicit time zone, also on a daylight saving day', () => {
    const ics = buildIcs(base)
    expect(ics).toContain('DTSTART;TZID=Europe/Amsterdam:20270328T090000\r\n')
    expect(ics).toContain('DTEND;TZID=Europe/Amsterdam:20270328T101500\r\n')
    expect(ics).toContain('TZID:Europe/Amsterdam')
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU')
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU')
    expect(ics).toContain('DTSTAMP:20270301T123456Z')
    expect(ics).toContain('UID:boeking-7@evolvemobility.nl')
    expect(ics).toContain('METHOD:PUBLISH')
  })

  it('has the required structure with CRLF line endings', () => {
    const ics = buildIcs(base)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
  })

  it('escapes special characters', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\;c\\\\d\\ne')
    const ics = buildIcs(base)
    expect(ics).toContain('LOCATION:Gomes Aalsmeer\\, Stationsweg 10\\, 1431 AA Aalsmeer')
    expect(ics).toContain('DESCRIPTION:Regel een\\nRegel twee\; met puntkomma')
  })

  it('folds long lines at 75 octets without breaking characters', () => {
    const long = `DESCRIPTION:${'é'.repeat(80)}`
    const folded = foldLine(long)
    const encoder = new TextEncoder()
    for (const line of folded.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75)
    expect(folded.split('\r\n ').join('')).toBe(long)
    expect(foldLine('SHORT:x')).toBe('SHORT:x')
  })
})
