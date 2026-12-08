// Vehicle lookup at the RDW open data API (free, no key). Two datasets: the registered vehicle (brand,
// model, colour) and its fuels. Results are stored per booking; customers only see brand, model and colour.
import { eq } from 'drizzle-orm'
import { bookings } from '../db/schema.js'
import { classifyFuel } from '../../shared/vehicle.js'
import { isValidLicensePlate, normalizeLicensePlate } from '../../shared/validation.js'
import { logInfo } from '../lib/log.js'

const VEHICLES_URL = 'https://opendata.rdw.nl/resource/m9d7-ebf2.json'
const FUELS_URL = 'https://opendata.rdw.nl/resource/8ys7-d773.json'
const TIMEOUT_MS = 4000

// Fixed answers for automated tests (VEHICLE_LOOKUP=fake), so tests never depend on the internet.
const FAKE_VEHICLES = {
  AB123C: { brand: 'FORD', model: 'MUSTANG MACH-E', color: 'WIT', fuel: 'elektrisch', registeredOn: '2026-11-12' },
  XX99XX: { brand: 'MITSUBISHI', model: 'MITSUBISHI OUTLANDER', color: 'GRIJS', fuel: 'plugin_hybride', registeredOn: '2026-10-01' },
  '1ABC23': { brand: 'TOYOTA', model: 'TOYOTA AURIS', color: 'BLAUW', fuel: 'hybride', registeredOn: '2019-05-20' },
  GBXX12: { brand: 'VOLKSWAGEN', model: 'GOLF', color: 'ZWART', fuel: 'benzine', registeredOn: '2024-02-02' },
  XX12XX: { brand: 'MERCEDES-BENZ', model: 'EQA 250', color: 'GRIJS', fuel: 'elektrisch', registeredOn: '2026-11-20' },
  CU123P: { brand: 'CUPRA', model: 'BORN', color: 'GRIJS', fuel: 'elektrisch', registeredOn: '2026-11-12' },
  CU456P: { brand: 'CUPRA', model: 'BORN', color: 'ZWART', fuel: 'elektrisch', registeredOn: '2026-11-18' },
  VW789E: { brand: 'VW', model: 'ID.3', color: 'WIT', fuel: 'elektrisch', registeredOn: '2026-11-25' },
}

export class VehicleError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function getJson(url, plate) {
  const response = await fetch(`${url}?kenteken=${encodeURIComponent(plate)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`rdw_http_${response.status}`)
  return response.json()
}

// RDW dates are written as YYYYMMDD.
function rdwDate(value) {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value ?? ''))
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

// Returns { status: 'gevonden', brand, model, color, fuel, registeredOn } or { status: 'niet_gevonden' }.
// registeredOn: date of the current registration (tenaamstelling), 'YYYY-MM-DD' or null.
// Throws VehicleError (503) when the RDW cannot be reached, and (422) for an invalid plate.
export async function lookupVehicle(value) {
  const plate = normalizeLicensePlate(value)
  if (!isValidLicensePlate(plate)) throw new VehicleError(422, 'validation', 'Vul een geldig kenteken in.')

  if (process.env.VEHICLE_LOOKUP === 'fake') {
    const found = FAKE_VEHICLES[plate]
    if (process.env.VEHICLE_LOOKUP_DOWN === '1') throw new VehicleError(503, 'unavailable', 'De RDW is nu niet bereikbaar.')
    return found ? { status: 'gevonden', ...found } : { status: 'niet_gevonden' }
  }

  let vehicles
  let fuels
  try {
    ;[vehicles, fuels] = await Promise.all([getJson(VEHICLES_URL, plate), getJson(FUELS_URL, plate)])
  } catch {
    throw new VehicleError(503, 'unavailable', 'De RDW is nu niet bereikbaar.')
  }
  const vehicle = Array.isArray(vehicles) ? vehicles[0] : null
  if (!vehicle?.merk) return { status: 'niet_gevonden' }
  return {
    status: 'gevonden',
    brand: vehicle.merk,
    model: vehicle.handelsbenaming ?? '',
    color: vehicle.eerste_kleur && vehicle.eerste_kleur !== 'Niet geregistreerd' ? vehicle.eerste_kleur : null,
    fuel: classifyFuel(fuels),
    registeredOn: rdwDate(vehicle.datum_tenaamstelling),
  }
}

// Looks up the vehicle of a booking and stores the result. Never throws: a failed lookup is stored as
// niet_bereikbaar and can be retried from the dashboard.
export async function enrichBookingVehicle(db, bookingId) {
  const [booking] = await db.select({ plate: bookings.licensePlate, anonymizedAt: bookings.anonymizedAt }).from(bookings).where(eq(bookings.id, bookingId))
  if (!booking?.plate || booking.anonymizedAt) return null
  let result
  try {
    result = await lookupVehicle(booking.plate)
  } catch (error) {
    result = { status: error instanceof VehicleError && error.status === 422 ? 'niet_gevonden' : 'niet_bereikbaar' }
    if (result.status === 'niet_bereikbaar') logInfo('rdw_unavailable', { bookingId })
  }
  await db
    .update(bookings)
    .set({
      rdwStatus: result.status,
      rdwBrand: result.brand ?? null,
      rdwModel: result.model ?? null,
      rdwColor: result.color ?? null,
      rdwFuel: result.fuel ?? null,
      rdwCheckedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId))
  return result
}
