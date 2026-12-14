import { Link } from 'react-router-dom'
import ActionButton, { buttonClasses } from '../../ui/ActionButton.jsx'
import { LoadState, useAdminData } from '../ui.jsx'
import { formatDateLong } from '../../../shared/time.js'
import { LocationCard } from './LocationCard.jsx'
import { PlanLocationFlow } from './PlanLocationFlow.jsx'
import { useDayActions } from './useDayActions.jsx'

// The Agenda panel for one date: every location as a card, and planning a (next) location with a contractor.
// Mount it with key={date}, so a new date never shows the data of the previous one.
export function DayPanel({ date, onChanged, reopen = null }) {
  const state = useAdminData(`/dag/${date}`)
  const { busy, act, confirmDay, flashElement, zeroDialog } = useDayActions({ date, state, onChanged })
  const back = `/beheer/agenda?dag=${date}`
  return (
    <div className="grid gap-4" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold first-letter:uppercase">{formatDateLong(date)}</h2>
        <span className="flex flex-wrap gap-2">
          <ActionButton to={`/beheer/dag/${date}`} variant="secondary" size="sm">
            Dagweergave
          </ActionButton>
          <Link to={`/beheer/dagplanning/${date}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Dagplanning
          </Link>
          <a href={`/api/beheer/export.csv?datum=${date}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })} download>
            CSV
          </a>
        </span>
      </div>
      {flashElement}
      <LoadState state={state}>
        {(data) => (
          <>
            {data.past && <p className="text-sm text-ink-600">Deze dag ligt in het verleden. Vergoedingen en presentie past u aan in de dagweergave.</p>}
            {data.past && data.locations.length === 0 && <p className="text-sm text-ink-700">Op deze dag stond niets gepland.</p>}
            {data.locations.length > 0 && (
              <div className="grid gap-3">
                {data.locations.map((location) => (
                  <LocationCard key={location.location.id} location={location} data={data} act={act} busy={busy} startOpen={reopen === location.location.id} back={back} />
                ))}
              </div>
            )}
            {data.concepts > 0 && !data.past && (
              <div className="flex flex-col gap-3 rounded-2xl border border-flare-200 bg-flare-50 p-4">
                <p className="text-sm font-medium text-flare-900">
                  {data.concepts === 1 ? '1 planning is' : `${data.concepts} planningen zijn`} nog niet bevestigd. De opdrachtnemers zien nog niets.
                </p>
                <ActionButton size="sm" onClick={() => confirmDay()} disabled={busy}>
                  Bevestigen
                </ActionButton>
              </div>
            )}
            <PlanLocationFlow key={data.locations.length} data={data} act={act} busy={busy} startOpen={data.locations.length === 0} />
          </>
        )}
      </LoadState>
      {zeroDialog}
    </div>
  )
}
