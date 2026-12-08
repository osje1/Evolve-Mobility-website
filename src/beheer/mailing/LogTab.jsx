import { useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonClasses } from '../../ui/ActionButton.jsx'
import { LoadState, inputClass, useAdminData } from '../ui.jsx'
import { when } from './format.js'

const STATUS = {
  bezig: { label: 'Wordt verstuurd', style: 'border-flare-200 bg-flare-50 text-flare-800' },
  verzonden: { label: 'Verstuurd', style: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  mislukt: { label: 'Mislukt', style: 'border-red-200 bg-red-50 text-red-800' },
  onbekend: { label: 'Onbekend', style: 'border-ink-200 bg-ink-100 text-ink-700' },
}

// Every mailing mail, newest first, with a filter on status and a CSV export.
function LogTab() {
  const [status, setStatus] = useState('')
  const log = useAdminData(`/mailing/log${status ? `?status=${status}` : ''}`)
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-sm font-medium text-ink-700">
          Status
          <select className={`${inputClass} w-48`} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Alle</option>
            {Object.entries(STATUS).map(([value, item]) => (
              <option key={value} value={value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <a href="/api/beheer/mailing/log.csv" className={buttonClasses({ variant: 'secondary', size: 'sm' })} download>
          CSV van het verzendlog
        </a>
      </div>
      <LoadState state={log}>
        {(data) =>
          data.sends.length === 0 ? (
            <p className="text-ink-700">Nog geen mails verstuurd.</p>
          ) : (
            <ul className="grid gap-2" aria-label="Verzendlog">
              {data.sends.map((send) => (
                <li key={send.id}>
                  <Link
                    to={`/beheer/mailing/klanten/${send.customerId}`}
                    className="grid gap-1 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-base hover:border-flare-500 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                  >
                    <span className="text-sm text-ink-600">{when(send.sentAt ?? send.claimedAt)}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-950">
                        {send.customerName || 'Geen naam'} <span className="font-heading tracking-wider text-ink-600">{send.licensePlateFormatted}</span>
                      </span>
                      <span className="block truncate text-sm text-ink-600">
                        {send.stepLabel}: {send.subject}
                      </span>
                      {send.status === 'mislukt' && send.error && <span className="block truncate text-sm text-red-700">{send.error}</span>}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS[send.status]?.style ?? ''}`}>{STATUS[send.status]?.label ?? send.status}</span>
                      {send.redirected && <span className="inline-flex rounded-full border border-ink-200 px-2.5 py-0.5 text-xs font-semibold text-ink-700">Test</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </LoadState>
    </div>
  )
}

export default LogTab
