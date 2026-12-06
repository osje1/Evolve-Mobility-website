import { ArrowLeft } from 'lucide-react'
import ActionButton from '../ui/ActionButton.jsx'
import LocationDetails from './LocationDetails.jsx'
import { formatDateLong } from '../../shared/time.js'
import { formatSlot } from '../../shared/slots.js'

function SlotPicker({ day, onSelect, onBack }) {
  return (
    <div className="grid gap-6">
      <div className="rounded-2xl bg-ink-50 p-4 sm:p-5">
        <p className="font-heading text-lg font-semibold text-ink-950 first-letter:uppercase">{formatDateLong(day.date)}</p>
        <div className="mt-3">
          <LocationDetails location={day.location} />
        </div>
      </div>

      {day.slots.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:grid-cols-3">
          {day.slots.map((slot) => (
            <li key={slot.start}>
              <button
                type="button"
                onClick={() => onSelect(slot.start)}
                className="flex min-h-14 w-full items-center justify-center rounded-2xl border border-ink-200 bg-white px-4 py-3 text-base font-semibold text-ink-950 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 focus-visible:ring-offset-white"
              >
                {formatSlot(slot)}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-700">Er zijn op deze dag geen tijden meer vrij. Kies een andere datum.</p>
      )}

      <ActionButton variant="secondary" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Terug naar de kalender
      </ActionButton>
    </div>
  )
}

export default SlotPicker
