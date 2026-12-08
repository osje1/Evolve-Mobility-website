// Brand names as the RDW writes them, mapped to the spelling in our own brand list. Most RDW names already
// match (case and accents do not matter, "BMW I" matches BMW). Add a line here when the RDW uses a name
// that does not match; the brand can always be changed by hand in the dashboard.
import { normalizeSearch } from './search.js'
import { matchBrand, vehicleDisplay } from './vehicle.js'
import { CAR_BRANDS } from './carBrands.js'

export const RDW_BRAND_ALIASES = Object.freeze({
  vw: 'Volkswagen',
  'volkswagen bedrijfswagens': 'Volkswagen',
  mercedes: 'Mercedes-Benz',
  'mercedes benz': 'Mercedes-Benz',
  'mercedes-amg': 'Mercedes-Benz',
  'mercedes amg': 'Mercedes-Benz',
  'rolls royce': 'Rolls-Royce',
  'lynk&co': 'Lynk & Co',
  'lynk co': 'Lynk & Co',
  'ds automobiles': 'DS',
  'kg mobility': 'KGM',
  'great wall': 'GWM',
  'great wall motor': 'GWM',
  'saic mg': 'MG',
  'mg motor': 'MG',
  'jaguar land rover': 'Land Rover',
  'range rover': 'Land Rover',
  'alfa romeo': 'Alfa Romeo',
  'fiat professional': 'Fiat',
  'tesla motors': 'Tesla',
})

// brands: [{ id, name }]. Returns the matching brand or null.
export function mapRdwBrand(rdwBrand, brands) {
  const key = normalizeSearch(rdwBrand)
  if (!key) return null
  const alias = RDW_BRAND_ALIASES[key]
  return (alias ? matchBrand(alias, brands) : null) ?? matchBrand(rdwBrand, brands)
}

const KNOWN_BRANDS = CAR_BRANDS.map((name) => ({ id: null, name }))

// Brand and model for display, with the alias list applied ("VW" becomes "Volkswagen").
export function rdwVehicleDisplay({ brand, model }) {
  const display = vehicleDisplay({ brand, model })
  const known = mapRdwBrand(brand, KNOWN_BRANDS)
  return { brand: known?.name ?? display.brand, model: display.model }
}
