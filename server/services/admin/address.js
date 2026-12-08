// Address lookup by postal code and house number, via the PDOK Locatieserver (Dutch government, BAG data,
// free, no key). Called from the server so the dashboard keeps a strict Content-Security-Policy.
import { normalizePostalCode } from '../../../shared/validation.js'

const PDOK_URL = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free'
const TIMEOUT_MS = 5000

// Fixed answers for automated tests (ADDRESS_LOOKUP=fake), so tests never depend on the internet.
const FAKE_ADDRESSES = {
  '1071XX 1': { street: 'Museumstraat', city: 'Amsterdam' },
  '1315RA 1': { street: 'Stadhuisplein', city: 'Almere' },
  '3511AA 5': { street: 'Laan', city: 'Utrecht' },
}

export class AddressError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function parseAddressQuery({ postcode, huisnummer, toevoeging }) {
  const postalCode = normalizePostalCode(postcode)
  const number = String(huisnummer ?? '').trim()
  const suffix = String(toevoeging ?? '').trim().replace(/^[-\s]+/, '')
  if (!postalCode || !/^\d{1,5}$/.test(number) || !/^[A-Za-z0-9]{0,4}$/.test(suffix)) {
    throw new AddressError(422, 'validation', 'Vul een geldige postcode en een huisnummer in.')
  }
  return { postalCode, number: Number(number), suffix }
}

function escapeQuery(value) {
  return String(value).replace(/[^A-Za-z0-9]/g, '')
}

export async function lookupAddress(query) {
  const { postalCode, number, suffix } = parseAddressQuery(query)
  const compactCode = postalCode.replace(' ', '')

  if (process.env.ADDRESS_LOOKUP === 'fake') {
    const found = FAKE_ADDRESSES[`${compactCode} ${number}`]
    if (!found) throw new AddressError(404, 'not_found', 'Dit adres is niet gevonden. Vul straat en plaats zelf in.')
    return { ...found, postalCode, number: `${number}${suffix}` }
  }

  const params = new URLSearchParams({
    q: `postcode:${escapeQuery(compactCode)} and huisnummer:${number}`,
    fq: 'type:adres',
    fl: 'straatnaam,woonplaatsnaam,huisletter,huisnummertoevoeging',
    rows: '20',
  })
  let response
  try {
    response = await fetch(`${PDOK_URL}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new AddressError(503, 'unavailable', 'Het adres kon nu niet worden opgezocht. Vul straat en plaats zelf in.')
  }
  if (!response.ok) throw new AddressError(503, 'unavailable', 'Het adres kon nu niet worden opgezocht. Vul straat en plaats zelf in.')
  const data = await response.json().catch(() => null)
  const docs = data?.response?.docs ?? []
  // Prefer the exact suffix (huisletter or toevoeging) when one was given; street and city are the same anyway.
  const wanted = suffix.toLowerCase()
  const match =
    docs.find((doc) => `${doc.huisletter ?? ''}${doc.huisnummertoevoeging ?? ''}`.toLowerCase() === wanted) ?? (wanted ? null : docs[0])
  const doc = match ?? docs[0]
  if (!doc?.straatnaam || !doc?.woonplaatsnaam) {
    throw new AddressError(404, 'not_found', 'Dit adres is niet gevonden. Vul straat en plaats zelf in.')
  }
  return { street: doc.straatnaam, city: doc.woonplaatsnaam, postalCode, number: `${number}${suffix}` }
}
