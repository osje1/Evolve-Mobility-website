import { Link, useParams } from 'react-router-dom'
import ActionButton, { buttonClasses } from '../ui/ActionButton.jsx'
import { LoadState, StatusBadge, useAdminData } from './ui.jsx'
import { formatDateLong } from '../../shared/time.js'
import { VehicleInfo, customerVehicle } from './VehicleInfo.jsx'

// Printable day plan: time, name, license plate, model and mobile number per booking.
function DayPlanPage() {
  const { date } = useParams()
  const plan = useAdminData(`/dagplanning/${date}`)
  return (
    <div className="print:text-black">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden">
        <ActionButton size="sm" onClick={() => window.print()}>
          Afdrukken
        </ActionButton>
        <a href={`/api/beheer/export.csv?datum=${date}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })} download>
          CSV van deze dag
        </a>
        <Link to={`/beheer/boekingen?datum=${date}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Alle boekingen van deze dag
        </Link>
      </div>
      <LoadState state={plan}>
        {(data) => (
          <article>
            <h1 className="text-2xl font-semibold tracking-tight first-letter:uppercase sm:text-3xl">Dagplanning {formatDateLong(data.date)}</h1>
            {data.location ? (
              <p className="mt-2 text-ink-700">
                {data.dealer ? `${data.dealer.name}, ` : ''}
                {data.location.name}
                {data.location.street ? `, ${data.location.street}, ${data.location.postalCode} ${data.location.city}` : ''}
              </p>
            ) : (
              <p className="mt-2 text-ink-700">Op deze dag is geen vestiging ingepland.</p>
            )}
            {data.bookings.length === 0 ? (
              <p className="mt-6 text-ink-700">Er zijn geen boekingen op deze dag.</p>
            ) : (
              <>
              {/* Phones: one card per appointment, readable on location without scrolling sideways. */}
              <ul className="mt-6 grid gap-3 sm:hidden print:hidden" aria-label="Afspraken">
                {data.bookings.map((booking) => (
                  <li key={booking.id} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-base">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink-950">
                        {booking.startTime} tot {booking.endTime}
                      </span>
                      <StatusBadge status={booking.status} />
                    </div>
                    <p className="mt-1 text-ink-950">
                      {booking.firstName} {booking.lastName}
                    </p>
                    <p className="font-heading font-semibold tracking-wider text-ink-950">{booking.licensePlateFormatted}</p>
                    <p className="text-sm text-ink-700">
                      <VehicleInfo vehicle={booking.vehicle} fallback={customerVehicle(booking)} compact />
                    </p>
                    <a href={`tel:${booking.mobile}`} className="mt-1 inline-block text-sm font-semibold text-flare-700 underline underline-offset-4">
                      {booking.mobileFormatted}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="relative mt-6 hidden overflow-x-auto rounded-2xl border border-ink-100 bg-white shadow-base sm:block print:block print:border-0 print:shadow-none">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
                    <tr>
                      <th scope="col" className="px-4 py-3">Tijd</th>
                      <th scope="col" className="px-4 py-3">Naam</th>
                      <th scope="col" className="px-4 py-3">Kenteken</th>
                      <th scope="col" className="px-4 py-3">Auto</th>
                      <th scope="col" className="px-4 py-3">Mobiel</th>
                      <th scope="col" className="px-4 py-3 print:hidden">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bookings.map((booking) => (
                      <tr key={booking.id} className="border-b border-ink-100 last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 font-medium">
                          {booking.startTime} tot {booking.endTime}
                        </td>
                        <td className="px-4 py-3">
                          {booking.firstName} {booking.lastName}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-heading font-semibold tracking-wider">{booking.licensePlateFormatted}</td>
                        <td className="px-4 py-3">
                          <VehicleInfo vehicle={booking.vehicle} fallback={customerVehicle(booking)} compact />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">{booking.mobileFormatted}</td>
                        <td className="px-4 py-3 print:hidden">
                          <StatusBadge status={booking.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </article>
        )}
      </LoadState>
    </div>
  )
}

export default DayPlanPage
