import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { inputClass } from '../ui.jsx'

const cardClass =
  'flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 bg-white p-3 text-sm transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 has-[:checked]:border-flare-500 has-[:checked]:bg-flare-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-flare-500'

const normalize = (text) => text.toLocaleLowerCase('nl').normalize('NFD').replace(/[̀-ͯ]/g, '')

// Dealers first; a dealer folds open to its locations. value is the chosen location id as a string.
export function DealerLocationPicker({ dealers, value, onChange }) {
  const groupId = useId()
  const searchId = useId()
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(null)
  const usable = dealers
    .filter((dealer) => dealer.active)
    .map((dealer) => ({ ...dealer, locations: dealer.locations.filter((location) => location.active) }))
    .filter((dealer) => dealer.locations.length > 0)

  if (usable.length === 0) {
    return (
      <p className="rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
        Alle actieve dealers staan al op deze dag, of er is nog geen dealer met een actieve vestiging.{' '}
        <Link to="/beheer/dealers" className="font-semibold text-flare-700 underline underline-offset-4">
          Naar dealers
        </Link>
        .
      </p>
    )
  }

  const search = normalize(query.trim())
  const shown = search
    ? usable.filter((dealer) => normalize(dealer.name).includes(search) || dealer.locations.some((location) => normalize(`${location.name} ${location.city}`).includes(search)))
    : usable

  function toggle(dealer) {
    if (openId === dealer.id) {
      setOpenId(null)
      return
    }
    setOpenId(dealer.id)
    // A dealer with one location: nothing left to choose.
    if (dealer.locations.length === 1) onChange(String(dealer.locations[0].id))
  }

  return (
    <div className="grid gap-3">
      {usable.length > 5 && (
        <div className="grid gap-1">
          <label htmlFor={searchId} className="text-sm font-medium text-ink-700">
            Zoek dealer of plaats
          </label>
          <input id={searchId} type="search" className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
        </div>
      )}
      {shown.length === 0 && <p className="text-sm text-ink-600">Geen dealer gevonden.</p>}
      <ul className="grid gap-2" aria-label="Dealers">
        {shown.map((dealer) => {
          const open = openId === dealer.id
          const chosenHere = dealer.locations.find((location) => String(location.id) === value)
          return (
            <li key={dealer.id} className="grid gap-2">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => toggle(dealer)}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left text-sm hover:border-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 ${chosenHere ? 'border-flare-500 bg-flare-50' : 'border-ink-200 bg-white'}`}
              >
                <span className="grid">
                  <span className="font-semibold text-ink-950">{dealer.name}</span>
                  <span className="text-ink-600">
                    {chosenHere ? `Gekozen: ${chosenHere.city}` : dealer.locations.length === 1 ? `1 vestiging, ${dealer.locations[0].city}` : `${dealer.locations.length} vestigingen`}
                  </span>
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-ink-600 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {open && (
                <fieldset className="grid gap-2 pl-3">
                  <legend className="sr-only">Vestiging van {dealer.name}</legend>
                  {dealer.locations.map((location) => (
                    <label key={location.id} className={cardClass}>
                      <input type="radio" name={groupId} className="mt-0.5 h-5 w-5 accent-flare-700" checked={String(location.id) === value} onChange={() => onChange(String(location.id))} />
                      <span>
                        <span className="block font-semibold text-ink-950">{location.city}</span>
                        <span className="block text-ink-600">
                          {location.name}
                          {location.street ? `, ${location.street}` : ''}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function findDealerLocation(dealers, locationId) {
  for (const dealer of dealers) {
    const location = dealer.locations.find((item) => String(item.id) === String(locationId))
    if (location) return { dealer, location }
  }
  return null
}
