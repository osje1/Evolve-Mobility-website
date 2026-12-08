import { describe, it, expect } from 'vitest'
import { splitName } from '../../shared/names.js'
import { mapRdwBrand } from '../../shared/brandAliases.js'
import { parseImportText } from '../../shared/mailingImport.js'
import { CAR_BRANDS } from '../../shared/carBrands.js'

const BRANDS = CAR_BRANDS.map((name, index) => ({ id: index + 1, name }))
const brandName = (rdw) => mapRdwBrand(rdw, BRANDS)?.name ?? null

describe('splitName', () => {
  it.each([
    ['Jan de Vries', 'Jan', 'de Vries', false],
    ['de Vries, Jan', 'Jan', 'de Vries', false],
    ['Vries, Jan de', 'Jan', 'de Vries', false],
    ['Jan Peter van der Berg', 'Jan Peter', 'van der Berg', false],
    ["Anne-Marie van 't Hof", 'Anne-Marie', "van 't Hof", false],
    ['Fatima el Amrani', 'Fatima', 'el Amrani', false],
    ['JAN DE VRIES', 'Jan', 'de Vries', false],
    ['JANSEN, Piet', 'Piet', 'Jansen', false],
    ['VAN DAM, Marie', 'Marie', 'van Dam', false],
    ['Ömer Çelik', 'Ömer', 'Çelik', false],
    ['Jan Peter Jansen', 'Jan Peter', 'Jansen', true],
  ])('splits %s', (input, firstName, lastName, uncertain) => {
    expect(splitName(input)).toEqual({ firstName, lastName, uncertain })
  })

  it.each([['J. de Vries'], ['J.P. Jansen'], ['Jansen'], ['De Vries'], ['Vries, J.']])('gives no first name for %s, so the greeting is "klant"', (input) => {
    const result = splitName(input)
    expect(result.firstName).toBeNull()
    expect(result.lastName).toBeTruthy()
    expect(result.uncertain).toBe(true)
  })

  it('handles empty input', () => {
    expect(splitName('  ')).toEqual({ firstName: null, lastName: null, uncertain: true })
  })
})

describe('mapRdwBrand', () => {
  it.each([
    ['CUPRA', 'Cupra'],
    ['VOLKSWAGEN', 'Volkswagen'],
    ['VW', 'Volkswagen'],
    ['MERCEDES-BENZ', 'Mercedes-Benz'],
    ['MERCEDES BENZ', 'Mercedes-Benz'],
    ['BMW I', 'BMW'],
    ['SKODA', 'Škoda'],
    ['CITROEN', 'Citroën'],
    ['LYNK&CO', 'Lynk & Co'],
    ['ROLLS ROYCE', 'Rolls-Royce'],
    ['DS AUTOMOBILES', 'DS'],
    ['TESLA MOTORS', 'Tesla'],
    ['KG MOBILITY', 'KGM'],
  ])('maps %s to %s', (rdw, expected) => {
    expect(brandName(rdw)).toBe(expected)
  })

  it('returns null for an unknown brand or empty input', () => {
    expect(brandName('ONBEKEND MERK')).toBeNull()
    expect(brandName('')).toBeNull()
  })

  it('only maps to brands that exist in the given list', () => {
    expect(mapRdwBrand('VW', [{ id: 9, name: 'Cupra' }])).toBeNull()
  })
})

describe('parseImportText', () => {
  it('reads an Excel paste with a header row', () => {
    const text = 'Naam\tE-mail\tKenteken\nJan de Vries\tJan@Voorbeeld.nl\tab-123-c\nPiet Jansen\tpiet@voorbeeld.nl\tXX99XX\n'
    const { rows, header } = parseImportText(text)
    expect(header).toBe(true)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ line: 2, firstName: 'Jan', lastName: 'de Vries', email: 'Jan@Voorbeeld.nl', plate: 'ab-123-c' })
  })

  it('uses separate first name, prefix and last name columns', () => {
    const text = 'Voornaam;Tussenvoegsel;Achternaam;Email;Kenteken\r\nJan;de;Vries;jan@voorbeeld.nl;AB123C'
    expect(parseImportText(text).rows[0]).toMatchObject({ firstName: 'Jan', lastName: 'de Vries', email: 'jan@voorbeeld.nl', plate: 'AB123C' })
  })

  it('recognises cells by their content without a header, in any order', () => {
    const text = 'AB-123-C\tjan@voorbeeld.nl\tJan de Vries\nanna@voorbeeld.nl\tBakker\tAnna\tXX99XX'
    const { rows, header } = parseImportText(text)
    expect(header).toBe(false)
    expect(rows[0]).toMatchObject({ firstName: 'Jan', lastName: 'de Vries', plate: 'AB-123-C', email: 'jan@voorbeeld.nl' })
    expect(rows[1]).toMatchObject({ name: 'Bakker Anna', plate: 'XX99XX' })
  })

  it('reads CSV with quotes and a comma inside a name', () => {
    const text = 'naam,email,kenteken\n"de Vries, Jan",jan@voorbeeld.nl,AB123C'
    expect(parseImportText(text).rows[0]).toMatchObject({ firstName: 'Jan', lastName: 'de Vries' })
  })

  it('skips empty lines, keeps line numbers and strips a byte order mark', () => {
    const { rows } = parseImportText('﻿Naam\tEmail\tKenteken\n\nJan\tjan@voorbeeld.nl\tAB123C\n  \n')
    expect(rows).toHaveLength(1)
    expect(rows[0].line).toBe(3)
  })

  it('keeps bad values so the preview can show them', () => {
    const { rows } = parseImportText('Naam\tEmail\tKenteken\nJan\tgeen-adres\t12')
    expect(rows[0]).toMatchObject({ email: 'geen-adres', plate: '12' })
  })

  it('limits the number of rows', () => {
    const lines = ['Naam\tEmail\tKenteken', ...Array.from({ length: 1005 }, (_, i) => `Klant ${i}\tk${i}@voorbeeld.nl\tAB123C`)]
    const result = parseImportText(lines.join('\n'))
    expect(result.rows).toHaveLength(1000)
    expect(result.tooMany).toBe(true)
  })
})
