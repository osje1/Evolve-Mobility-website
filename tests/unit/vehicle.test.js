import { describe, it, expect } from 'vitest'
import { classifyFuel, matchBrand, stripBrand, vehicleDisplay, vehicleTitleCase } from '../../shared/vehicle.js'

const fuel = (omschrijving, volgnummer = 1, klasse) => ({ brandstof_omschrijving: omschrijving, brandstof_volgnummer: String(volgnummer), ...(klasse ? { klasse_hybride_elektrisch_voertuig: klasse } : {}) })

describe('classifyFuel', () => {
  it('recognises electric, plug-in hybrid and normal hybrid cars', () => {
    expect(classifyFuel([fuel('Elektriciteit')])).toBe('elektrisch')
    expect(classifyFuel([fuel('Benzine', 1, 'OVC-HEV'), fuel('Elektriciteit', 2, 'OVC-HEV')])).toBe('plugin_hybride')
    expect(classifyFuel([fuel('Benzine', 1, 'NOVC-HEV'), fuel('Elektriciteit', 2, 'NOVC-HEV')])).toBe('hybride')
    // Older registrations without a hybrid class but with petrol and electricity (for example the Opel Ampera).
    expect(classifyFuel([fuel('Benzine', 1), fuel('Elektriciteit', 2)])).toBe('plugin_hybride')
  })

  it('recognises fuel cars and hydrogen', () => {
    expect(classifyFuel([fuel('Benzine')])).toBe('benzine')
    expect(classifyFuel([fuel('Diesel')])).toBe('diesel')
    expect(classifyFuel([fuel('Benzine', 1), fuel('LPG', 2)])).toBe('benzine')
    expect(classifyFuel([fuel('LPG')])).toBe('lpg')
    expect(classifyFuel([fuel('Waterstof')])).toBe('waterstof')
    expect(classifyFuel([fuel('Waterstof', 1, 'NOVC-FCHV'), fuel('Elektriciteit', 2, 'NOVC-FCHV')])).toBe('waterstof')
    expect(classifyFuel([fuel('CNG')])).toBe('overig')
    expect(classifyFuel([])).toBeNull()
  })
})

describe('vehicle names', () => {
  it('title case readable words and keep codes', () => {
    expect(vehicleTitleCase('MUSTANG MACH-E')).toBe('Mustang Mach-E')
    expect(vehicleTitleCase('AMPERA')).toBe('Ampera')
    expect(vehicleTitleCase('EQA 250 4MATIC')).toBe('EQA 250 4MATIC')
    expect(vehicleTitleCase('ID.3')).toBe('ID.3')
    expect(vehicleTitleCase('MODEL Y')).toBe('Model Y')
    expect(vehicleTitleCase('XC40')).toBe('XC40')
    expect(vehicleTitleCase('V60 PLUG IN HYBRID')).toBe('V60 Plug In Hybrid')
    expect(vehicleTitleCase('C 350 E')).toBe('C 350 E')
  })

  it('remove the brand from the model and use our own brand spelling', () => {
    expect(stripBrand('MITSUBISHI OUTLANDER', 'MITSUBISHI')).toBe('OUTLANDER')
    expect(stripBrand('OUTLANDER', 'MITSUBISHI')).toBe('OUTLANDER')
    const brands = [{ id: 1, name: 'Mercedes-Benz' }, { id: 2, name: 'BMW' }, { id: 3, name: 'Škoda' }]
    expect(matchBrand('MERCEDES-BENZ', brands)).toEqual(brands[0])
    expect(matchBrand('BMW I', brands)).toEqual(brands[1])
    expect(matchBrand('SKODA', brands)).toEqual(brands[2])
    expect(matchBrand('TESLA', brands)).toBeNull()
    expect(vehicleDisplay({ brand: 'MITSUBISHI', model: 'MITSUBISHI OUTLANDER' })).toEqual({ brand: 'Mitsubishi', model: 'Outlander', brandId: null })
    expect(vehicleDisplay({ brand: 'MERCEDES-BENZ', model: 'EQA 250' }, brands)).toEqual({ brand: 'Mercedes-Benz', model: 'EQA 250', brandId: 1 })
    expect(vehicleDisplay({ brand: 'KIA', model: 'NIRO' })).toEqual({ brand: 'Kia', model: 'Niro', brandId: null })
    expect(vehicleDisplay({ brand: 'BYD', model: 'ATTO 3' })).toEqual({ brand: 'BYD', model: 'Atto 3', brandId: null })
  })
})
