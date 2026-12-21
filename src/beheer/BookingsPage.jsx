import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { buttonClasses } from '../ui/ActionButton.jsx'
import { LoadState, MailFailedBadge, PageHeader, Panel, STATUS_LABELS, StatusBadge, inputClass, useAdminData } from './ui.jsx'
import { formatDateShort } from '../../shared/time.js'
import { FuelIcons } from './VehicleInfo.jsx'

const FILTERS = ['status', 'dealer', 'vestiging', 'van', 'tot', 'datum', 'q']

function BookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useMemo(() => {
    const params = new URLSearchParams()
    for (const name of FILTERS) if (searchParams.get(name)) params.set(name, searchParams.get(name))
    return params.toString()
  }, [searchParams])
  const list = useAdminData(`/boekingen${query ? `?${query}` : ''}`)
  const meta = useAdminData('/dealers')

  function setFilter(name, value) {
    // Builds on the current filters (see latestSetFilter for the delayed search).
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        if (name === 'dealer') next.delete('vestiging')
        return next
      },
      { replace: true },
    )
  }

  // Search waits until typing pauses.
  const [search, setSearch] = useState(searchParams.get('q') ?? '')
  const searchTimer = useRef(null)
  // The delayed search uses the setFilter of the latest render: an older one would put back the filters of
  // that moment and undo a filter chosen while typing.
  const latestSetFilter = useRef(setFilter)
  latestSetFilter.current = setFilter
  useEffect(() => () => clearTimeout(searchTimer.current), [])
  function onSearch(value) {
    setSearch(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => latestSetFilter.current('q', value.trim()), 300)
  }

  const dealers = meta.data?.dealers ?? []
  const selectedDealer = dealers.find((dealer) => String(dealer.id) === searchParams.get('dealer'))
  const locationOptions = selectedDealer ? selectedDealer.locations : dealers.flatMap((dealer) => dealer.locations)

  return (
    <div>
      <PageHeader title="Boekingen">
        <a href={`/api/beheer/export.csv${query ? `?${query}` : ''}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })} download>
          CSV van deze selectie
        </a>
        {searchParams.get('datum') && (
          <Link to={`/beheer/dagplanning/${searchParams.get('datum')}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Dagplanning
          </Link>
        )}
      </PageHeader>

      <Panel className="mb-6">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <label className="col-span-2 grid gap-1 text-sm font-medium text-ink-700">
            Zoeken op naam of kenteken
            <input type="search" className={inputClass} value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Status
            <select className={inputClass} value={searchParams.get('status') ?? ''} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">Alle</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Dealer
            <select className={inputClass} value={searchParams.get('dealer') ?? ''} onChange={(event) => setFilter('dealer', event.target.value)}>
              <option value="">Alle</option>
              {dealers.map((dealer) => (
                <option key={dealer.id} value={dealer.id}>
                  {dealer.name}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 grid gap-1 text-sm font-medium text-ink-700">
            Vestiging
            <select className={inputClass} value={searchParams.get('vestiging') ?? ''} onChange={(event) => setFilter('vestiging', event.target.value)}>
              <option value="">Alle</option>
              {locationOptions.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Datum
            <input type="date" className={inputClass} value={searchParams.get('datum') ?? ''} onChange={(event) => setFilter('datum', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Vanaf
            <input type="date" className={inputClass} value={searchParams.get('van') ?? ''} onChange={(event) => setFilter('van', event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Tot en met
            <input type="date" className={inputClass} value={searchParams.get('tot') ?? ''} onChange={(event) => setFilter('tot', event.target.value)} />
          </label>
          {query && (
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSearchParams({}, { replace: true })
                }} className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                Filters wissen
              </button>
            </div>
          )}
        </form>
      </Panel>

      <LoadState state={list}>
        {(data) =>
          data.bookings.length === 0 ? (
            <p className="text-ink-700">Geen boekingen gevonden.</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-500" role="status">
                {data.bookings.length} {data.bookings.length === 1 ? 'boeking' : 'boekingen'}
                {data.truncated ? ' (alleen de eerste 500, verfijn de filters)' : ''}
              </p>
              <ul className="grid gap-2">
                {data.bookings.map((booking) => (
                  <li key={booking.id}>
                    <Link
                      to={`/beheer/boekingen/${booking.id}`}
                      className="grid gap-1 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 focus-visible:ring-offset-ink-50 sm:grid-cols-[8rem_9rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                    >
                      <span className="text-sm text-ink-700">
                        {formatDateShort(booking.date)} {booking.startTime}
                      </span>
                      <span className="flex items-center gap-1.5 font-heading font-semibold tracking-wider text-ink-950">
                        {booking.licensePlateFormatted ?? 'Opgeruimd'}
                        <FuelIcons fuel={booking.vehicle?.fuel} />
                      </span>
                      <span className="truncate font-medium text-ink-950">{booking.firstName ? `${booking.firstName} ${booking.lastName}` : 'Persoonsgegevens opgeruimd'}</span>
                      <span className="truncate text-sm text-ink-600">
                        {booking.dealer.name}, {booking.location.name}
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <StatusBadge status={booking.status} />
                        {booking.mailFailed && <MailFailedBadge />}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </LoadState>
    </div>
  )
}

export default BookingsPage
