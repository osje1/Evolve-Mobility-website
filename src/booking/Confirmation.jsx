import { Check } from 'lucide-react'
import LocationDetails from './LocationDetails.jsx'
import { formatDateLong } from '../../shared/time.js'
import { formatSlot } from '../../shared/slots.js'
import { formatLicensePlate } from '../../shared/validation.js'
import { CONTACT_EMAIL, TRAINING_DURATION_LABEL } from '../../shared/config.js'

function Confirmation({ booking, headingRef }) {
  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-flare-50 text-flare-700" aria-hidden="true">
          <Check className="h-6 w-6" strokeWidth={2.5} />
        </span>
        <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight focus:outline-none sm:text-3xl">
          Uw afspraak is gereserveerd
        </h2>
      </div>

      <dl className="grid gap-4 rounded-2xl bg-ink-50 p-4 text-sm sm:p-5">
        <div className="grid gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="font-medium text-ink-500">Datum</dt>
          <dd className="font-semibold text-ink-950 first-letter:uppercase">{formatDateLong(booking.date)}</dd>
        </div>
        <div className="grid gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="font-medium text-ink-500">Tijd</dt>
          <dd className="text-ink-950">
            {formatSlot({ start: booking.startTime, end: booking.endTime })} ({TRAINING_DURATION_LABEL})
          </dd>
        </div>
        <div className="grid gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="font-medium text-ink-500">Locatie</dt>
          <dd>
            <LocationDetails location={booking.location} />
          </dd>
        </div>
        <div className="grid gap-0.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="font-medium text-ink-500">Kenteken</dt>
          <dd className="font-heading font-semibold tracking-wider text-ink-950">{formatLicensePlate(booking.licensePlate)}</dd>
        </div>
      </dl>

      <div className="grid gap-3 text-ink-700">
        <p>
          U ontvangt een bevestiging per e-mail op <span className="font-semibold text-ink-950">{booking.email}</span>.
        </p>
        {!booking.approved && <p>Wij controleren uw kenteken nog bij de dealer. Klopt er iets niet, dan hoort u van ons. Anders hoeft u niets te doen.</p>}
        <p>
          Wilt u iets wijzigen? Reageer dan op die e-mail of mail naar{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </div>
    </div>
  )
}

export default Confirmation
