import { Link } from 'react-router-dom'
import { LoadState, PageHeader, Panel, useAdminData } from './ui.jsx'
import { formatDateShort } from '../../shared/time.js'

function OverviewPage() {
  const overview = useAdminData('/overzicht')
  return (
    <div>
      <PageHeader title="Overzicht" />
      <LoadState state={overview}>
        {(data) =>
          data.days.length === 0 ? (
            <Panel>
              <p className="text-ink-700">
                Er staan geen komende datums open.{' '}
                <Link to="/beheer/beschikbaarheid" className="font-semibold text-flare-700 underline underline-offset-4">
                  Beschikbaarheid instellen
                </Link>
              </p>
            </Panel>
          ) : (
            <div className="relative overflow-x-auto rounded-2xl border border-ink-100 bg-white shadow-base">
              <table className="w-full min-w-[42rem] text-left text-sm">
                <caption className="sr-only">Komende datums met vestiging en aantallen</caption>
                <thead className="border-b border-ink-200 text-xs uppercase tracking-wide text-ink-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Datum</th>
                    <th scope="col" className="px-4 py-3">Vestiging</th>
                    <th scope="col" className="px-4 py-3 text-right">Te controleren</th>
                    <th scope="col" className="px-4 py-3 text-right">Goedgekeurd</th>
                    <th scope="col" className="px-4 py-3 text-right">Vrij</th>
                    <th scope="col" className="px-4 py-3"><span className="sr-only">Links</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((day) => (
                    <tr key={day.date} className={`border-b border-ink-100 last:border-0 ${day.active && day.location.active ? '' : 'text-ink-500'}`}>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-ink-950 first-letter:uppercase">{formatDateShort(day.date)}</td>
                      <td className="px-4 py-3">
                        {day.location.name} <span className="text-ink-500">({day.dealer.name})</span>
                        {!day.active && <span className="ml-2 text-xs font-semibold text-ink-500">niet actief</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-flare-800">{day.pending}</td>
                      <td className="px-4 py-3 text-right">{day.approved}</td>
                      <td className="px-4 py-3 text-right">{day.free}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Link to={`/beheer/dagplanning/${day.date}`} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                          Dagplanning
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </LoadState>
    </div>
  )
}

export default OverviewPage
