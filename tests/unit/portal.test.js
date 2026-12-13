import { describe, it, expect } from 'vitest'
import {
  customerVisibility,
  expandAvailability,
  formatEuro,
  formatProjectNumber,
  letterForNumber,
  parseEuroToCents,
  pastWindowStart,
} from '../../shared/portal.js'

describe('letters', () => {
  it('go A to Z, then AA, AB and on', () => {
    expect([1, 2, 3, 26, 27, 28, 52, 53, 702, 703].map(letterForNumber)).toEqual(['A', 'B', 'C', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA'])
    expect(() => letterForNumber(0)).toThrow()
  })
})

describe('project numbers', () => {
  it('are letter, month, sequence and year', () => {
    expect(formatProjectNumber('B', '2027-04-12', 1)).toBe('B04012027')
    expect(formatProjectNumber('A', '2027-10-30', 2)).toBe('A10022027')
    expect(formatProjectNumber('AA', '2027-01-05', 13)).toBe('AA01132027')
    expect(() => formatProjectNumber('A', '2027-01-05', 100)).toThrow()
  })
})

describe('amounts', () => {
  it('are shown in euro with a decimal comma', () => {
    expect(formatEuro(32000)).toBe('€ 320,00')
    expect(formatEuro(132050)).toBe('€ 1.320,50')
    expect(formatEuro(5)).toBe('€ 0,05')
    expect(formatEuro(0)).toBe('€ 0,00')
  })

  it('are read in whole cents', () => {
    expect(parseEuroToCents('320')).toBe(32000)
    expect(parseEuroToCents('320,5')).toBe(32050)
    expect(parseEuroToCents('€ 1.320,00')).toBe(132000)
    expect(parseEuroToCents('0,10')).toBe(10)
    for (const bad of ['', 'abc', '320.50', '1,234', '-5', '3,555']) expect(parseEuroToCents(bad)).toBeNull()
  })
})

describe('customer data visibility', () => {
  it('is full until 7 days after the day, names until one month, then nothing', () => {
    const day = '2027-03-10'
    expect(customerVisibility(day, '2027-03-01')).toBe('volledig')
    expect(customerVisibility(day, '2027-03-17')).toBe('volledig')
    expect(customerVisibility(day, '2027-03-18')).toBe('namen')
    expect(customerVisibility(day, '2027-04-10')).toBe('namen')
    expect(customerVisibility(day, '2027-04-11')).toBe('geen')
    expect(pastWindowStart('2027-03-31')).toBe('2027-02-28')
  })
})

describe('availability', () => {
  it('expands single dates, a period and a weekly rule', () => {
    expect(expandAvailability({ soort: 'datums', datums: ['2027-03-02', '2027-03-01', '2027-03-02'] })).toEqual(['2027-03-01', '2027-03-02'])
    expect(expandAvailability({ soort: 'periode', van: '2027-02-27', tot: '2027-03-02' })).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02'])
    // Every Saturday in March 2027 (Monday = 0, Saturday = 5).
    expect(expandAvailability({ soort: 'herhalend', van: '2027-03-01', tot: '2027-03-31', weekdagen: [5] })).toEqual(['2027-03-06', '2027-03-13', '2027-03-20', '2027-03-27'])
    expect(expandAvailability({ soort: 'periode', van: '2027-03-02', tot: '2027-03-01' })).toBeNull()
    expect(expandAvailability({ soort: 'periode', van: '2027-01-01', tot: '2029-01-01' })).toBeNull()
  })
})
