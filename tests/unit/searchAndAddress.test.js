import { describe, it, expect } from 'vitest'
import { filterOptions, normalizeSearch } from '../../shared/search.js'
import { joinStreet, splitStreet } from '../../shared/address.js'
import { CAR_BRANDS } from '../../server/data/carBrands.js'

const brands = CAR_BRANDS.map((name, id) => ({ id, name }))
const names = (list) => list.map((item) => item.name)

describe('filterOptions', () => {
  it('shows brands starting with the typed letters first', () => {
    expect(names(filterOptions(brands, 'f')).slice(0, 6)).toEqual(['Ferrari', 'Fiat', 'Firefly', 'Fisker', 'Ford', 'Forthing'])
    expect(names(filterOptions(brands, 'fe'))[0]).toBe('Ferrari')
    expect(names(filterOptions(brands, 'mer'))[0]).toBe('Mercedes-Benz')
  })

  it('ignores case and accents and matches later words', () => {
    expect(names(filterOptions(brands, 'CITROEN'))).toEqual(['Citroën'])
    expect(names(filterOptions(brands, 'skoda'))).toEqual(['Škoda'])
    expect(names(filterOptions(brands, 'romeo'))).toEqual(['Alfa Romeo'])
    expect(names(filterOptions(brands, 'benz'))).toEqual(['Mercedes-Benz'])
    expect(normalizeSearch('  Škoda ')).toBe('skoda')
  })

  it('returns everything for an empty query and nothing for no match', () => {
    expect(filterOptions(brands, '')).toHaveLength(CAR_BRANDS.length)
    expect(filterOptions(brands, 'xyzzy')).toEqual([])
  })
})

describe('car brand list', () => {
  it('has no duplicates and contains the common and the exotic brands', () => {
    const lower = CAR_BRANDS.map((name) => name.toLowerCase())
    expect(new Set(lower).size).toBe(lower.length)
    for (const name of ['Ford', 'Mercedes-Benz', 'Volkswagen', 'Tesla', 'BYD', 'Ferrari', 'Lamborghini', 'Donkervoort', 'Polestar', 'Kia']) {
      expect(CAR_BRANDS).toContain(name)
    }
    expect(CAR_BRANDS.length).toBeGreaterThanOrEqual(100)
  })
})

describe('street and house number', () => {
  it('split and join again', () => {
    expect(splitStreet('Stationsweg 10')).toEqual({ street: 'Stationsweg', number: '10', suffix: '' })
    expect(splitStreet('Laan 5a')).toEqual({ street: 'Laan', number: '5', suffix: 'a' })
    expect(splitStreet('Laan 5 A')).toEqual({ street: 'Laan', number: '5', suffix: 'A' })
    expect(splitStreet('1e Jan Steenstraat 112')).toEqual({ street: '1e Jan Steenstraat', number: '112', suffix: '' })
    expect(splitStreet('Industrieweg')).toEqual({ street: 'Industrieweg', number: '', suffix: '' })
    expect(joinStreet('Laan', '5', 'a')).toBe('Laan 5a')
    expect(joinStreet('Stationsweg', '10')).toBe('Stationsweg 10')
    expect(joinStreet(' Weg ', '', '')).toBe('Weg')
  })
})
