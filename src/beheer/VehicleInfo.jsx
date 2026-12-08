import { Fuel, Plug } from 'lucide-react'
import { FUEL_LABELS } from '../../shared/vehicle.js'

// Small fuel symbols for the dashboard: plug for electric, pump and plug for a plug-in hybrid, a pump for the rest.
export function FuelIcons({ fuel, className = '' }) {
  if (!fuel) return null
  const label = FUEL_LABELS[fuel] ?? fuel
  const icon = 'h-4 w-4 shrink-0'
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex items-center gap-0.5 align-middle text-ink-600 ${className}`}>
      {fuel === 'waterstof' ? (
        <span className="text-[11px] font-bold leading-none">H2</span>
      ) : (
        <>
          {fuel !== 'elektrisch' && <Fuel className={icon} strokeWidth={2} aria-hidden="true" />}
          {(fuel === 'elektrisch' || fuel === 'plugin_hybride') && <Plug className={`${icon} ${fuel === 'elektrisch' ? 'text-emerald-700' : ''}`} strokeWidth={2} aria-hidden="true" />}
        </>
      )}
    </span>
  )
}

// The car according to the RDW. fallback: brand and model as entered by the customer.
// compact: one short line for lists; otherwise with colour and fuel in words.
export function VehicleInfo({ vehicle, fallback, compact = false }) {
  if (vehicle?.status === 'gevonden') {
    const name = [vehicle.brand, vehicle.model].filter(Boolean).join(' ')
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className="font-medium text-ink-950">{name}</span>
        <FuelIcons fuel={vehicle.fuel} />
        {!compact && (vehicle.fuelLabel || vehicle.color) && (
          <span className="text-ink-600">({[vehicle.fuelLabel, vehicle.color?.toLowerCase()].filter(Boolean).join(', ')})</span>
        )}
      </span>
    )
  }
  const badge =
    vehicle?.status === 'niet_gevonden'
      ? { text: 'Niet gevonden bij RDW', style: 'border-red-200 bg-red-50 text-red-800' }
      : vehicle?.status === 'niet_bereikbaar'
        ? { text: 'RDW niet opgehaald', style: 'border-ink-200 bg-ink-50 text-ink-700' }
        : null
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {fallback && <span className="text-ink-800">{fallback}</span>}
      {badge && <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.style}`}>{badge.text}</span>}
      {!fallback && !badge && <span className="text-ink-500">Onbekend</span>}
    </span>
  )
}

export function customerVehicle(booking) {
  return [booking.brand, booking.model].filter(Boolean).join(' ') || null
}
