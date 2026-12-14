import { useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { useAdminData } from './ui.jsx'
import { formatDateShort } from '../../shared/time.js'

const TYPE_LABELS = { ingepland: 'Ingepland', gewijzigd: 'Wijziging', geannuleerd: 'Annulering', vergoeding: 'Vergoeding', herinnering: 'Herinnering' }

// Warning on Home when planning mails to contractors did not go out (for example because the daily limit
// of the mail service was reached). Nothing disappears silently: they stay here until they are sent.
function PlanningMailWarning() {
  const state = useAdminData('/planning-meldingen')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const data = state.data
  if (!data || (data.count === 0 && !message)) return null

  async function retry() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await adminApi('/planning-meldingen/opnieuw', { method: 'POST', body: {} })
      state.setData(result)
      setMessage(result.count === 0 ? 'Alle mails zijn nu verstuurd.' : `${result.sent} verstuurd, ${result.count} nog niet. Het systeem probeert het morgen weer.`)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const limit = data.items.some((item) => item.limitReached)
  return (
    <section role="alert" aria-label="Planningsmails niet verstuurd" className={`grid gap-3 rounded-2xl border p-4 text-sm ${data.count > 0 ? 'border-red-200 bg-red-50 text-red-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
      {data.count > 0 ? (
        <>
          <p className="font-semibold">
            {data.count === 1 ? '1 planningsmail aan een opdrachtnemer is' : `${data.count} planningsmails aan opdrachtnemers zijn`} niet verstuurd.
            {limit && ' Het daglimiet van de mailservice is bereikt.'}
          </p>
          <ul className="grid gap-1">
            {data.items.slice(0, 5).map((item) => (
              <li key={item.id}>
                {TYPE_LABELS[item.type]}: {item.contractorName}, {formatDateShort(item.date)}
              </li>
            ))}
            {data.items.length > 5 && <li>en {data.count - 5} meer</li>}
          </ul>
          <p>Het systeem probeert het elke dag opnieuw. U kunt het ook nu proberen.</p>
          <ActionButton size="sm" onClick={retry} disabled={busy}>
            {busy ? 'Bezig...' : 'Nu opnieuw versturen'}
          </ActionButton>
        </>
      ) : null}
      {message && <p aria-live="polite">{message}</p>}
    </section>
  )
}

export default PlanningMailWarning
