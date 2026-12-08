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
              <div className="relative mt-6 overflow-x-auto rounded-2xl border border-ink-100 bg-white shadow-base print:border-0 print:shadow-none">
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
            )}
          </article>
        )}
      </LoadState>
    </div>
  )
}

export default DayPlanPage
