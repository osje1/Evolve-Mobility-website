// Vehicle data from the RDW (Dutch vehicle authority): display helpers and the fuel classification.
import { normalizeSearch } from './search.js'
import { CAR_BRANDS } from './carBrands.js'

const KNOWN_BRANDS = CAR_BRANDS.map((name) => ({ id: null, name }))

// Fuel classes stored per booking (rdw_brandstof). Only shown in the dashboard, never to customers.
export const FUEL_LABELS = Object.freeze({
  elektrisch: 'Elektrisch',
  plugin_hybride: 'Plug-in hybride',
  hybride: 'Hybride (niet oplaadbaar)',
  benzine: 'Benzine',
  diesel: 'Diesel',
  lpg: 'LPG',
  waterstof: 'Waterstof',
  overig: 'Overige brandstof',
})

// fuels: rows of the RDW fuel dataset ({ brandstof_volgnummer, brandstof_omschrijving, klasse_hybride_elektrisch_voertuig }).
// Plug-in and normal hybrids both list petrol and electricity; the hybrid class tells them apart
// (OVC-HEV: off-vehicle charging, a plug-in; NOVC-HEV: not chargeable from outside).
export function classifyFuel(fuels) {
  if (!Array.isArray(fuels) || fuels.length === 0) return null
  const names = fuels.map((fuel) => String(fuel.brandstof_omschrijving ?? '').toLowerCase())
  const hybridClass = fuels.map((fuel) => String(fuel.klasse_hybride_elektrisch_voertuig ?? '').toUpperCase()).find(Boolean) ?? ''
  if (hybridClass.includes('FCHV') || names.includes('waterstof')) return 'waterstof'
  if (hybridClass === 'OVC-HEV') return 'plugin_hybride'
  if (hybridClass === 'NOVC-HEV') return 'hybride'
  if (names.every((name) => name === 'elektriciteit')) return 'elektrisch'
  const primary = [...fuels].sort((x, y) => Number(x.brandstof_volgnummer ?? 9) - Number(y.brandstof_volgnummer ?? 9))[0]
  const main = String(primary.brandstof_omschrijving ?? '').toLowerCase()
  if (names.includes('elektriciteit') && (main === 'benzine' || main === 'diesel')) return 'plugin_hybride'
  if (main === 'benzine') return 'benzine'
  if (main === 'diesel') return 'diesel'
  if (main === 'lpg') return 'lpg'
  return 'overig'
}

// Short words that are ordinary words, not model codes.
const SHORT_WORDS = new Set(['IN', 'ON', 'DE', 'LA', 'LE', 'DI', 'DU', 'AND', 'THE', 'NEW', 'ONE', 'VAN', 'HET', 'EEN'])

// "MUSTANG MACH-E" becomes "Mustang Mach-E"; short codes and words with digits stay as they are ("EQA 250", "ID.3", "XC40").
export function vehicleTitleCase(text) {
  return String(text ?? '')
    .trim()
    .split(/\s+/)
    .map((word) =>
      word
        .split('-')
        .map((part) => (/^[A-ZÀ-Ý]{4,}$/i.test(part) || SHORT_WORDS.has(part.toUpperCase()) ? part[0] + part.slice(1).toLowerCase() : part))
        .join('-'),
    )
    .join(' ')
}

// Matches the RDW brand ("MERCEDES-BENZ", "BMW I") with a brand from our own list.
export function matchBrand(rdwBrand, brands) {
  const wanted = normalizeSearch(rdwBrand)
  if (!wanted) return null
  return (
    brands.find((brand) => normalizeSearch(brand.name) === wanted) ??
    brands.find((brand) => wanted.startsWith(`${normalizeSearch(brand.name)} `)) ??
    null
  )
}

// The RDW sometimes repeats the brand in the model name ("MITSUBISHI OUTLANDER").
export function stripBrand(model, rdwBrand) {
  const text = String(model ?? '').trim()
  const brand = String(rdwBrand ?? '').trim()
  if (brand && text.toUpperCase().startsWith(`${brand.toUpperCase()} `)) return text.slice(brand.length + 1).trim()
  return text
}

// Display names for an RDW result, using our own spelling of the brand when it is in the list.
export function vehicleDisplay({ brand, model }, brands = []) {
  const known = matchBrand(brand, brands)
  // Spelling from the general brand list when the brand is not one of the given ones ("KIA" becomes "Kia").
  const spelled = known ?? matchBrand(brand, KNOWN_BRANDS)
  return {
    brand: spelled ? spelled.name : vehicleTitleCase(brand),
    model: vehicleTitleCase(stripBrand(model, brand)),
    brandId: known ? known.id : null,
  }
}
