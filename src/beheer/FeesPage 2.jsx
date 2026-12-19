import { Link, useSearchParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import { LoadState, PageHeader, Panel, inputClass, useAdminData } from './ui.jsx'
import { formatEuro } from '../../shared/portal.js'
import { addMonths, formatDateShort, formatMonth, todayInAmsterdam } from '../../shared/time.js'

function monthLabel(month) {
  const [year, number] = month.split('-').map(Number)
  return formatMonth(year, number)
}

// Fees per contractor per month, to check the invoices of the contractors. Filters live in the address,
// so a filtered view can be bookmarked.
function FeesPage() {
  const [params, setParams] = useSearchParams()
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('maand') ?? '') ? params.get('maand') : todayInAmsterdam().slice(0, 7)
  const contractor = params.get('opdrachtnemer') ?? ''
  const state = useAdminData(`/vergoedingen?maand=${month}${contractor ? `&opdrachtnemer=${contractor}` : ''}`)

  function update(next) {
    const merged = { maand: month, opdrachtnemer: contractor, ...next }
    setParams(Object.fromEntries(Object.entries(merged).filter(([, value]) => value)), { replace: true })
  }

  return (
    <div>
      <PageHeader title="Vergoedingen">
        <ActionButton to="/beheer/opdrachtnemers" variant="ghost" size="sm">
          Naar opdrachtnemers
        </ActionButton>
      </PageHeader>
      <Panel className="mb-6">
        <form className="flex flex-wrap items-end gap-3" aria-label="Filters" onSubmit={(event) => event.preventDefault()}>
          <div className="flex items-center gap-2">
            <ActionButton size="sm" variant="secondary" onClick={() => update({ maand: addMonths(`${month}-01`, -1).slice(0, 7) })} aria-label="Vorige maand">
              ‹
            </ActionButton>
            <label className="grid gap-1 text-sm font-medium text-ink-700">
              Maand
              <input type="month" className={inputClass} value={month} onChange={(event) => event.target.value && update({ maand: event.target.value })} />
            </label>
            <ActionButton size="sm" variant="secondary" onClick={() => update({ maand: addMonths(`${month}-01`, 1).slice(0, 7) })} aria-label="Volgende maand">
              ›
            </ActionButton>
          </div>
          {state.data && (
              <label className="grid gap-1 text-sm font-medium text-ink-700">
                Opdrachtnemer
                <select className={inputClass} value={contractor} onChange={(event) => update({ opdrachtnemer: event.target.value })}>
                  <option value="">Iedereen</option>
                  {state.data.contractors.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.letter}. {item.name}
                      {item.status === 'geblokkeerd' ? ' (geblokkeerd)' : ''}
                    </option>
                  ))}
                </select>
              </label>
          )}
        </form>
      </Panel>
      <LoadState state={state}>
        {(data) => (
          <div className="grid grid-cols-1 gap-6">
            <p className="text-base text-ink-800">
              <span className="first-letter:uppercase">{monthLabel(data.month)}</span>: <strong className="tabular-nums">{formatEuro(data.totalCents)}</strong> in totaal
              {data.groups.length > 1 && `, ${data.groups.length} opdrachtnemers`}.
            </p>
            {data.groups.length === 0 && <p className="text-sm text-ink-600">Geen bevestigde dagen in deze maand.</p>}
            {data.groups.map((group) => (
              <Panel key={group.contractor.id} aria-label={group.contractor.name}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold">
                    <Link to={`/beheer/opdrachtnemers/${group.contractor.id}`} className="underline-offset-4 hover:underline">
                      {group.contractor.letter}. {group.contractor.name}
                    </Link>
                    <span className="ml-2 text-sm font-normal text-ink-500">{group.contractor.kind === 'zzp' ? 'zzp, excl. btw' : 'loondienst'}</span>
                  </h2>
                  <p className="font-semibold tabular-nums">{formatEuro(group.totalCents)}</p>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-ink-500">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        Datum en locatie
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        Projectnummer
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        Vergoeding
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {group.days.map((day) => (
                      <tr key={day.planningId}>
                        <td className="py-2 pr-3">
                          <Link to={`/beheer/dag/${day.date}`} className="font-medium underline-offset-4 hover:underline">
                            {formatDateShort(day.date)}
                          </Link>
                          <span className="block text-ink-600">
                            {day.dealerName}, {day.location.city}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-medium tracking-wide">{day.projectNumber}</td>
                        <td className="whitespace-nowrap py-2 text-right tabular-nums">{formatEuro(day.feeCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-ink-900">
                      <th scope="row" colSpan={2} className="py-2 pr-3 font-semibold">
                        Totaal ({group.days.length === 1 ? '1 dag' : `${group.days.length} dagen`})
                      </th>
                      <td className="whitespace-nowrap py-2 text-right font-semibold tabular-nums">{formatEuro(group.totalCents)}</td>
                    </tr>
                  </tfoot>
                </table>
              </Panel>
            ))}
          </div>
        )}
      </LoadState>
    </div>
  )
}

export default FeesPage
