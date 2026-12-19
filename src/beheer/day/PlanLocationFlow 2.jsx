import { useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi } from '../adminApi.js'
import { ContractorPicker, useContractorChoice } from './ContractorPicker.jsx'
import { DealerLocationPicker, findDealerLocation } from './DealerLocationPicker.jsx'

// Step 1: where to open the day (dealer, then location). Step 2: who works there. "Bevestigen" adds the
// location, plans the person and confirms, so the contractor gets the message and calendar item at once.
export function PlanLocationFlow({ data, act, busy, startOpen }) {
  const [open, setOpen] = useState(startOpen)
  const [locationId, setLocationId] = useState('')
  const [breakEnabled, setBreakEnabled] = useState(true)
  const person = useContractorChoice(data)
  if (data.past) return null

  if (!open) {
    return (
      <ActionButton variant="secondary" onClick={() => setOpen(true)}>
        Nog een vestiging inplannen
      </ActionButton>
    )
  }

  async function submit(event) {
    event.preventDefault()
    const vestigingId = Number(locationId)
    const planning = person.body(vestigingId)
    if (planning === false) return
    const found = findDealerLocation(data.dealerOptions, locationId)
    const place = found ? `${found.dealer.name}, ${found.location.city}` : 'De vestiging'
    const message = !planning ? `${place} opengezet. Klanten van deze dealer kunnen deze dag nu boeken.` : `${place} opengezet en ${person.isOwner ? 'u bent' : `${person.name} is`} ingepland.`
    await act(
      async () => {
        const added = await adminApi(`/dag/${data.date}/locaties`, { method: 'POST', body: { vestigingId, pauzeAan: breakEnabled } })
        return planning ? adminApi(`/dag/${data.date}/planningen`, { method: 'POST', body: planning }) : added
      },
      message,
      { confirmAfter: Boolean(planning) },
    )
  }

  const hasLocations = data.locations.length > 0
  return (
    <form className="grid gap-4 rounded-2xl border border-ink-100 bg-white p-4 shadow-base sm:p-5" aria-label="Vestiging inplannen" onSubmit={submit}>
      <h3 className="text-base font-semibold">{hasLocations ? 'Nog een vestiging inplannen' : 'Waar wilt u beschikbaarheid openzetten?'}</h3>
      {hasLocations && <p className="-mt-2 text-sm text-ink-600">Waar wilt u beschikbaarheid openzetten? Per dealer kan er één vestiging per dag zijn.</p>}
      <DealerLocationPicker dealers={data.dealerOptions} value={locationId} onChange={setLocationId} />
      {locationId && (
        <>
          <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
            <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
            Lunchpauze van 30 minuten na het derde tijdslot
          </label>
          <ContractorPicker data={data} state={person} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <ActionButton type="submit" disabled={busy || !locationId}>
          {person.choice ? 'Bevestigen' : 'Openzetten zonder opdrachtnemer'}
        </ActionButton>
        {hasLocations && (
          <ActionButton variant="ghost" onClick={() => setOpen(false)}>
            Sluiten
          </ActionButton>
        )}
      </div>
      {person.choice && !person.isOwner && <p className="text-xs text-ink-600">Na Bevestigen krijgt {person.name} direct een mail en een agenda-item.</p>}
    </form>
  )
}
