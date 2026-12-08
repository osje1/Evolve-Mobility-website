import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import BrandCombobox from './BrandCombobox.jsx'

const NO_BRAND = 'geen'

function findLocation(dealers, locationId) {
  for (const dealer of dealers) {
    const location = dealer.locations.find((item) => String(item.id) === String(locationId))
    if (location) return { dealer, location }
  }
  return null
}

const cardClass =
  'flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 bg-white p-3 text-sm transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 has-[:checked]:border-flare-500 has-[:checked]:bg-flare-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-flare-500'

// Where Oscar is on a day, chosen in three steps: brand (filter only), dealer, location.
// value is the location id as a string ('' when nothing is chosen).
function LocationPicker({ dealers, value, onChange }) {
  const groupId = useId()
  const current = value ? findLocation(dealers, value) : null
  const usable = dealers.filter((dealer) => (dealer.active && dealer.locations.some((location) => location.active)) || dealer.id === current?.dealer.id)
  const [brandId, setBrandId] = useState(current ? (current.dealer.brands[0]?.id ?? NO_BRAND) : null)
  const [dealerId, setDealerId] = useState(current?.dealer.id ?? null)

  if (usable.length === 0) {
    return (
      <p className="rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
        Er zijn nog geen dealers met een actieve vestiging.{' '}
        <Link to="/beheer/dealers" className="font-semibold text-flare-700 underline underline-offset-4">
          Voeg eerst een dealer toe
        </Link>
        .
      </p>
    )
  }

  const brandOptions = []
  for (const dealer of usable) {
    for (const brand of dealer.brands) if (!brandOptions.some((option) => option.id === brand.id)) brandOptions.push(brand)
  }
  brandOptions.sort((x, y) => x.name.localeCompare(y.name, 'nl'))
  if (usable.some((dealer) => dealer.brands.length === 0)) brandOptions.push({ id: NO_BRAND, name: 'Dealers zonder merk' })

  const dealersForBrand =
    brandId === null ? [] : usable.filter((dealer) => (brandId === NO_BRAND ? dealer.brands.length === 0 : dealer.brands.some((brand) => brand.id === brandId)))
  const dealer = dealersForBrand.find((item) => item.id === dealerId) ?? null
  const locations = dealer ? dealer.locations.filter((location) => location.active || String(location.id) === String(value)) : []

  function chooseDealer(nextDealer) {
    setDealerId(nextDealer.id)
    const options = nextDealer.locations.filter((location) => location.active)
    // A dealer with one location: nothing left to choose.
    onChange(options.length === 1 ? String(options[0].id) : '')
  }

  function chooseBrand(nextBrandId) {
    setBrandId(nextBrandId)
    const matching = usable.filter((item) => (nextBrandId === NO_BRAND ? item.brands.length === 0 : item.brands.some((brand) => brand.id === nextBrandId)))
    if (matching.length === 1) chooseDealer(matching[0])
    else {
      setDealerId(null)
      onChange('')
    }
  }

  return (
    <div className="grid gap-4">
      <BrandCombobox label="Merk" options={brandOptions} value={brandId} onChange={chooseBrand} placeholder="Typ of kies het merk" />

      {brandId !== null && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-700">Dealer</legend>
          {dealersForBrand.map((item) => (
            <label key={item.id} className={cardClass}>
              <input type="radio" name={`${groupId}-dealer`} className="mt-0.5 h-5 w-5 accent-flare-700" checked={item.id === dealerId} onChange={() => chooseDealer(item)} />
              <span>
                <span className="block font-semibold text-ink-950">{item.name}</span>
                <span className="block text-ink-600">
                  {item.locations.filter((location) => location.active).length === 1
                    ? '1 vestiging'
                    : `${item.locations.filter((location) => location.active).length} vestigingen`}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {dealer && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-700">Vestiging</legend>
          {locations.map((location) => (
            <label key={location.id} className={cardClass}>
              <input
                type="radio"
                name={`${groupId}-vestiging`}
                className="mt-0.5 h-5 w-5 accent-flare-700"
                checked={String(location.id) === String(value)}
                onChange={() => onChange(String(location.id))}
              />
              <span>
                <span className="block font-semibold text-ink-950">
                  {location.city} {!location.active && <span className="text-xs font-semibold text-ink-500">(niet actief)</span>}
                </span>
                <span className="block text-ink-600">
                  {location.name}, {location.street}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}

export default LocationPicker
