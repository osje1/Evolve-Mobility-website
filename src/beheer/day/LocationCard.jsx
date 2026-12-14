import { useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi } from '../adminApi.js'
import { ConfirmDialog, StatusBadge } from '../ui.jsx'
import { formatSlot } from '../../../shared/slots.js'
import { ContractorPicker, plannable, useContractorChoice } from './ContractorPicker.jsx'
import { LocationSettings } from './LocationSettings.jsx'
import { VehicleInfo, customerVehicle } from '../VehicleInfo.jsx'

// Booked customers against places: open time slots times the number of people per slot.
export function seatsOf(location) {
  const open = location.slots.filter((slot) => !slot.disabled).length
  return { booked: location.customers.length, seats: open * location.capacity }
}

function PeopleChips({ people }) {
  if (people.length === 0) return <p className="text-sm text-ink-600">Nog geen opdrachtnemer gekoppeld.</p>
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Opdrachtnemers">
      {people.map((person) => (
        <li key={person.planningId} className="flex items-center gap-2 rounded-full border border-ink-100 bg-ink-50 py-1 pl-1 pr-3 text-sm">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-950 text-xs font-semibold text-white" aria-hidden="true">
            {person.letter ?? person.name.charAt(0)}
          </span>
          <span className="font-medium text-ink-950">{person.name}</span>
          {person.status !== 'bevestigd' && <span className="text-xs font-semibold text-flare-800">nog niet bevestigd</span>}
        </li>
      ))}
    </ul>
  )
}

// Every time slot of the location with the customers in it; empty and closed slots too.
function SlotList({ location, date, past, back }) {
  const starts = new Set(location.slots.map((slot) => slot.start))
  const rows = location.slots.map((slot) => ({ key: slot.start, label: formatSlot(slot), slot, customers: location.customers.filter((customer) => customer.startTime === slot.start) }))
  // A booking at a time that is no longer a slot (the break was changed later) keeps its own row.
  for (const customer of location.customers.filter((item) => !starts.has(item.startTime))) {
    rows.push({ key: `los-${customer.id}`, label: `${customer.startTime} tot ${customer.endTime}`, slot: null, customers: [customer] })
  }
  return (
    <ul className="grid gap-2" aria-label="Tijdsloten">
      {rows.map(({ key, label, slot, customers }) => {
        const capacity = location.capacity
        let note = null
        if (customers.length === 0) note = slot?.disabled ? 'Gesloten' : past ? 'Niemand ingeschreven' : 'Nog niemand ingeschreven'
        else if (capacity > 1 && slot && !slot.disabled) note = `${customers.length} van ${capacity} plekken bezet`
        return (
          <li key={key} data-testid="tijdslot" className={`grid gap-1 rounded-xl border p-3 text-sm ${customers.length ? 'border-ink-100 bg-white' : 'border-dashed border-ink-200 bg-ink-50'}`}>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold tabular-nums text-ink-950">{label}</span>
              {note && <span className="text-xs text-ink-600">{note}</span>}
            </span>
            {customers.map((customer) => (
              <span key={customer.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  to={`/beheer/boekingen/${customer.id}`}
                  state={{ back, open: location.location.id }}
                  className="rounded font-medium text-ink-900 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500"
                >
                  {customer.firstName} {customer.lastName}
                </Link>
                {customer.licensePlateFormatted && <span className="whitespace-nowrap font-heading text-xs tracking-wider text-ink-600">{customer.licensePlateFormatted}</span>}
                {customer.pending && <StatusBadge status="te_controleren" />}
                {(customer.vehicle || customerVehicle(customer)) && (
                  <span className="basis-full text-ink-700">
                    <VehicleInfo vehicle={customer.vehicle} fallback={customerVehicle(customer)} compact />
                  </span>
                )}
              </span>
            ))}
          </li>
        )
      })}
    </ul>
  )
}

function AddContractor({ location, data, act, busy }) {
  const [open, setOpen] = useState(false)
  const person = useContractorChoice(data)
  const { candidates, ownerFree } = plannable(data)
  if (candidates.length === 0 && !ownerFree) return null
  if (!open) {
    return (
      <ActionButton size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Opdrachtnemer toevoegen
      </ActionButton>
    )
  }
  async function submit(event) {
    event.preventDefault()
    const planning = person.body(location.location.id)
    if (!planning) return
    const ok = await act(() => adminApi(`/dag/${data.date}/planningen`, { method: 'POST', body: planning }), `${person.isOwner ? 'U bent' : `${person.name} is`} ingepland bij ${location.dealer.name}.`, { confirmAfter: true })
    if (ok) {
      person.pick('')
      setOpen(false)
    }
  }
  return (
    <form className="grid gap-3 rounded-xl border border-dashed border-ink-200 p-3" aria-label={`Opdrachtnemer toevoegen bij ${location.dealer.name}`} onSubmit={submit}>
      <ContractorPicker data={data} state={person} />
      <div className="flex flex-wrap gap-2">
        <ActionButton type="submit" size="sm" disabled={busy || !person.choice}>
          Bevestigen
        </ActionButton>
        <ActionButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Sluiten
        </ActionButton>
      </div>
    </form>
  )
}

// One location of a day in the Agenda panel: dealer, location, who works there and how full it is.
// The arrow folds open every time slot with the names.
export function LocationCard({ location, data, act, busy, startOpen = false, back }) {
  const [open, setOpen] = useState(startOpen)
  const detailsId = useId()
  const removeRef = useRef(null)
  const { booked, seats } = seatsOf(location)
  const pending = location.customers.filter((customer) => customer.pending).length
  const run = (action, message) => act(action, message)
  return (
    <section aria-label={`${location.dealer.name}, ${location.location.name}`} className="grid gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-base">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink-950">{location.dealer.name}</h3>
          <p className="text-sm text-ink-600">
            {location.location.name}, {location.location.city}
            {!location.active && ', niet zichtbaar voor klanten'}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={`${open ? 'Tijdsloten inklappen' : 'Tijdsloten uitklappen'}, ${location.dealer.name}`}
          onClick={() => setOpen((value) => !value)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink-200 bg-white hover:border-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500"
        >
          <ChevronDown className={`h-5 w-5 text-ink-700 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      <PeopleChips people={location.people} />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold text-ink-950" data-testid="ingeschreven">
          {booked}/{seats} ingeschreven
        </span>
        {pending > 0 && <span className="text-flare-800">{pending} te controleren</span>}
      </p>
      {location.overbooked.length > 0 && (
        <p role="alert" className="rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm text-flare-900">
          Om {location.overbooked.join(', ')} staan meer klanten dan er bevestigde trainers zijn.
        </p>
      )}
      {open && (
        <div id={detailsId} className="grid gap-3 border-t border-ink-100 pt-3">
          <SlotList location={location} date={data.date} past={data.past} back={back} />
          {!data.past && (
            <div className="grid gap-2">
              <AddContractor location={location} data={data} act={act} busy={busy} />
              <LocationSettings key={JSON.stringify([location.breakEnabled, location.disabledSlots, location.active])} location={location} date={data.date} run={run} />
              {location.people.length === 0 && booked === 0 && (
                <ActionButton size="sm" variant="ghost" onClick={() => removeRef.current?.open()}>
                  Locatie weghalen
                </ActionButton>
              )}
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        ref={removeRef}
        title="Locatie weghalen?"
        confirmLabel="Weghalen"
        confirmVariant="danger"
        busy={busy}
        onConfirm={async () => {
          removeRef.current?.close()
          await act(() => adminApi(`/dag/${data.date}/locaties/${location.location.id}`, { method: 'DELETE' }), `${location.dealer.name} is van deze dag gehaald.`)
        }}
      >
        <p className="text-sm text-ink-700">Klanten van {location.dealer.name} kunnen deze datum dan niet meer kiezen.</p>
      </ConfirmDialog>
    </section>
  )
}
