import { useId, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import LocationPicker from './LocationPicker.jsx'
import { ConfirmDialog, LoadState, PageHeader, Panel, StatusBadge, inputClass, useAdminData, useFlash } from './ui.jsx'
import { OWNER_NAME, PRESENCE_LABELS, formatEuro, parseEuroToCents } from '../../shared/portal.js'
import { addDays, formatDateLong, formatDateShort, formatInstant } from '../../shared/time.js'
import { daySlots, formatSlot } from '../../shared/slots.js'
import SignaturePad from '../ui/SignaturePad.jsx'

const PERSON_STATUS = { concept: 'Nog niet bevestigd', bevestigd: 'Bevestigd' }

function centsToInput(cents) {
  return formatEuro(cents).replace('€ ', '')
}

function ErrorText({ error }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  )
}

function FeeField({ value, onChange, label, error }) {
  const id = useId()
  return (
    <div className="grid gap-1 text-sm font-medium text-ink-700">
      <label htmlFor={id}>{label}</label>
      <span className="flex items-center gap-2">
        <span aria-hidden="true">€</span>
        <input id={id} className={`${inputClass} max-w-32`} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} />
      </span>
    </div>
  )
}

// One planned person: fee (with "make default"), move to another location, cancel.
function PersonRow({ person, locations, currentLocationId, past, run }) {
  const [fee, setFee] = useState(centsToInput(person.feeCents))
  const [asDefault, setAsDefault] = useState(false)
  const [error, setError] = useState(null)
  const cancelRef = useRef(null)
  const others = locations.filter((item) => item.location.id !== currentLocationId)
  const feeChanged = !person.owner && fee !== centsToInput(person.feeCents)

  async function saveFee() {
    const cents = parseEuroToCents(fee)
    if (cents === null) {
      setError('Vul een geldig bedrag in, bijvoorbeeld 320 of 320,50.')
      return
    }
    setError(null)
    await run(() => adminApi(`/planningen/${person.planningId}`, { method: 'PATCH', body: { vergoedingCenten: cents, alsStandaard: asDefault } }), person.status === 'bevestigd' ? `Vergoeding van ${person.name} aangepast. Er gaat een melding naar ${person.name}.` : 'Vergoeding aangepast.')
    setAsDefault(false)
  }

  return (
    <li className="grid gap-3 rounded-2xl border border-ink-100 bg-ink-50 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-ink-950">
          {person.letter && <span className="grid h-7 w-7 place-items-center rounded-full bg-ink-950 text-xs text-white">{person.letter}</span>}
          {person.name}
          {person.kind === 'loondienst' && <span className="text-xs font-normal text-ink-500">loondienst</span>}
        </p>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${person.status === 'bevestigd' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-flare-200 bg-flare-50 text-flare-800'}`}>
          {PERSON_STATUS[person.status]}
        </span>
      </div>
      {person.projectNumber && <p className="text-sm text-ink-700">Projectnummer {person.projectNumber}</p>}
      {person.blocked && <p className="text-sm font-medium text-red-700">Deze persoon is geblokkeerd.</p>}
      {!person.owner && !person.stillAvailable && person.status === 'concept' && <p className="text-sm text-flare-800">Niet meer beschikbaar op deze dag.</p>}
      {!person.owner && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-end gap-2">
            <FeeField label={`Vergoeding${person.kind === 'zzp' ? ' (excl. btw)' : ''}`} value={fee} onChange={setFee} error={error} />
            {feeChanged && (
              <ActionButton size="sm" onClick={saveFee}>
                Vergoeding opslaan
              </ActionButton>
            )}
          </div>
          {feeChanged && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={asDefault} onChange={(event) => setAsDefault(event.target.checked)} />
              Maak dit de standaardvergoeding van {person.name}
            </label>
          )}
          <ErrorText error={error} />
        </div>
      )}
      {!past && (
        <div className="flex flex-wrap items-center gap-2">
          {others.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <span className="sr-only">Verplaatsen naar</span>
              <select
                className={`${inputClass} w-auto`}
                value=""
                onChange={(event) =>
                  event.target.value &&
                  run(
                    () => adminApi(`/planningen/${person.planningId}`, { method: 'PATCH', body: { vestigingId: Number(event.target.value) } }),
                    `${person.name} is verplaatst.${person.status === 'bevestigd' && !person.owner ? ' Het projectnummer blijft hetzelfde.' : ''}`,
                  )
                }
              >
                <option value="">Verplaatsen naar...</option>
                {others.map((item) => (
                  <option key={item.location.id} value={item.location.id}>
                    {item.dealer.name}, {item.location.city}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ActionButton size="sm" variant="ghost" onClick={() => cancelRef.current?.open()}>
            {person.status === 'bevestigd' ? 'Annuleren' : 'Weghalen'}
          </ActionButton>
        </div>
      )}
      <ConfirmDialog
        ref={cancelRef}
        title={person.status === 'bevestigd' ? `${person.name} annuleren?` : `${person.name} weghalen?`}
        confirmLabel={person.status === 'bevestigd' ? 'Annuleren' : 'Weghalen'}
        confirmVariant="danger"
        onConfirm={async () => {
          cancelRef.current?.close()
          await run(() => adminApi(`/planningen/${person.planningId}`, { method: 'DELETE' }), person.status === 'bevestigd' ? `${person.name} is geannuleerd.` : `${person.name} is weggehaald.`)
        }}
      >
        <p className="text-sm text-ink-700">
          {person.status === 'bevestigd' && !person.owner
            ? `${person.name} krijgt direct een melding en het agenda-item verdwijnt. Het projectnummer ${person.projectNumber} vervalt en wordt nooit opnieuw gebruikt.`
            : 'Deze planning was nog niet bevestigd; er gaat geen melding uit.'}
        </p>
      </ConfirmDialog>
    </li>
  )
}

function AddPerson({ location, data, run }) {
  const [choice, setChoice] = useState('')
  const [fee, setFee] = useState('')
  const [asDefault, setAsDefault] = useState(false)
  const [error, setError] = useState(null)
  const candidates = data.available.filter((person) => !person.plannedLocationId)
  const ownerFree = !data.owner.plannedLocationId
  const chosen = candidates.find((person) => String(person.id) === choice)

  function pick(value) {
    setChoice(value)
    setError(null)
    setAsDefault(false)
    const person = candidates.find((item) => String(item.id) === value)
    setFee(person ? centsToInput(person.defaultFeeCents) : '')
  }

  async function add(event) {
    event.preventDefault()
    let cents
    if (chosen) {
      cents = parseEuroToCents(fee)
      if (cents === null) {
        setError('Vul een geldig bedrag in, bijvoorbeeld 320 of 320,50.')
        return
      }
    }
    const body = choice === 'eigenaar' ? { vestigingId: location.location.id, opdrachtnemerId: null } : { vestigingId: location.location.id, opdrachtnemerId: Number(choice), vergoedingCenten: cents, alsStandaard: asDefault }
    const ok = await run(() => adminApi(`/dag/${data.date}/planningen`, { method: 'POST', body }), 'Ingepland. Klik op Bevestigen om het definitief te maken.')
    if (ok) pick('')
  }

  if (candidates.length === 0 && !ownerFree) return <p className="text-sm text-ink-600">Niemand anders is deze dag nog beschikbaar.</p>
  return (
    <form onSubmit={add} className="grid gap-3 rounded-2xl border border-dashed border-ink-200 p-3 sm:p-4" aria-label={`Iemand inplannen bij ${location.dealer.name}`}>
      <label className="grid gap-1 text-sm font-medium text-ink-700">
        Iemand inplannen
        <select className={inputClass} value={choice} onChange={(event) => pick(event.target.value)}>
          <option value="">Kies wie...</option>
          {ownerFree && <option value="eigenaar">{OWNER_NAME} (uzelf)</option>}
          {candidates.map((person) => (
            <option key={person.id} value={person.id}>
              {person.letter}. {person.name}
              {person.kind === 'loondienst' ? ' (loondienst)' : ''}
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <>
          <FeeField label={`Vergoeding voor deze dag${chosen.kind === 'zzp' ? ' (excl. btw)' : ''}`} value={fee} onChange={setFee} error={error} />
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={asDefault} onChange={(event) => setAsDefault(event.target.checked)} />
            Maak dit de standaardvergoeding van {chosen.name}
          </label>
        </>
      )}
      <ErrorText error={error} />
      {choice && (
        <ActionButton type="submit" size="sm">
          Inplannen
        </ActionButton>
      )}
    </form>
  )
}

function LocationSettings({ location, date, run }) {
  const [open, setOpen] = useState(false)
  const [breakEnabled, setBreakEnabled] = useState(location.breakEnabled)
  const [disabled, setDisabled] = useState(location.disabledSlots)
  const [active, setActive] = useState(location.active)
  const booked = new Set(location.slots.filter((slot) => slot.bookedCount > 0).map((slot) => slot.start))
  const slots = daySlots({ breakEnabled })
  if (!open) {
    return (
      <ActionButton size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Tijdsloten en zichtbaarheid
      </ActionButton>
    )
  }
  return (
    <form
      className="grid gap-3 rounded-2xl bg-ink-50 p-3"
      onSubmit={async (event) => {
        event.preventDefault()
        const valid = new Set(slots.map((slot) => slot.start))
        const ok = await run(
          () => adminApi(`/dag/${date}/locaties/${location.location.id}`, { method: 'PUT', body: { pauzeAan: breakEnabled, uitgeschakeldeSloten: disabled.filter((start) => valid.has(start)), actief: active } }),
          'Instellingen opgeslagen.',
        )
        if (ok) setOpen(false)
      }}
    >
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
        Lunchpauze van 30 minuten na het derde tijdslot
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink-700">Tijdsloten (uitvinken om een slot uit te zetten)</legend>
        {slots.map((slot) => (
          <label key={slot.start} className="flex items-center gap-3 text-sm text-ink-800">
            <input
              type="checkbox"
              className="h-5 w-5 accent-flare-700"
              checked={!disabled.includes(slot.start)}
              disabled={booked.has(slot.start)}
              onChange={() => setDisabled((current) => (current.includes(slot.start) ? current.filter((item) => item !== slot.start) : [...current, slot.start]))}
            />
            {formatSlot(slot)}
            {booked.has(slot.start) && <span className="text-xs font-semibold text-flare-800">geboekt</span>}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={active} onChange={(event) => setActive(event.target.checked)} />
        Zichtbaar voor klanten
      </label>
      <div className="flex gap-2">
        <ActionButton type="submit" size="sm">
          Opslaan
        </ActionButton>
        <ActionButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Sluiten
        </ActionButton>
      </div>
    </form>
  )
}

// Presence of one customer, by Oscar: also after "Dag afronden". "Aanwezig" needs a signature, unless there
// is one already. Changes by Oscar are marked as adjusted.
function CustomerPresence({ customer, run, date }) {
  const signRef = useRef(null)
  const padRef = useRef(null)
  const [signed, setSigned] = useState(false)
  const [hint, setHint] = useState(false)
  const current = customer.presence?.status ?? 'open'

  function save(status, signature = null) {
    return run(() => adminApi(`/presentie/${customer.id}`, { method: 'POST', body: { status, handtekening: signature } }), `Aanwezigheid van ${customer.firstName} ${customer.lastName} opgeslagen.`)
  }

  function choose(status) {
    if (status === current) return
    if (status === 'aanwezig' && !customer.presence?.hasSignature) {
      setSigned(false)
      signRef.current?.open()
      return
    }
    save(status)
  }

  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
      <label className="sr-only" htmlFor={`presentie-${customer.id}`}>
        Aanwezigheid van {customer.firstName} {customer.lastName}
      </label>
      <select id={`presentie-${customer.id}`} className={`${inputClass} w-auto py-1.5`} value={current} onChange={(event) => choose(event.target.value)}>
        {Object.entries(PRESENCE_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {customer.presence?.hasSignature && (
        <a href={`/api/beheer/presentie/${customer.id}/handtekening`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-flare-700 underline underline-offset-4">
          Handtekening
        </a>
      )}
      {customer.presence?.registeredAt && (
        <span className="text-xs text-ink-500">
          {formatInstant(customer.presence.registeredAt)}
          {customer.presence.registeredBy ? `, ${customer.presence.registeredBy}` : ''}
          {customer.presence.adjusted ? ', aangepast door beheer' : ''}
        </span>
      )}
      <ConfirmDialog
        ref={signRef}
        title={`Handtekening van ${customer.firstName} ${customer.lastName}`}
        confirmLabel="Opslaan als aanwezig"
        onConfirm={async () => {
          if (!signed) {
            setHint(true)
            return
          }
          const png = padRef.current.toPng()
          signRef.current?.close()
          await save('aanwezig', png)
        }}
      >
        <p className="text-sm text-ink-600">{formatDateLong(date)}. Laat de klant hieronder tekenen.</p>
        <SignaturePad ref={padRef} label={`Handtekening van ${customer.firstName} ${customer.lastName}`} onChange={(isEmpty) => {
            setSigned(!isEmpty)
            if (!isEmpty) setHint(false)
          }} className="h-48" />
        {hint && <p role="alert" className="text-sm font-medium text-red-700">Er staat nog geen handtekening.</p>}
        <button type="button" className="justify-self-start text-sm font-semibold text-ink-700 underline underline-offset-4" onClick={() => padRef.current.clear()}>
          Wissen
        </button>
      </ConfirmDialog>
    </span>
  )
}

// Who is planned at a location, in one short line per person, for the folded view.
function PeopleSummary({ people }) {
  if (people.length === 0) return <p className="text-sm text-ink-600">Nog niemand ingepland.</p>
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Ingepland">
      {people.map((person) => (
        <li key={person.planningId} className="flex items-center gap-2 rounded-full border border-ink-100 bg-ink-50 py-1 pl-1 pr-3 text-sm">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-950 text-xs font-semibold text-white" aria-hidden="true">
            {person.letter ?? person.name.charAt(0)}
          </span>
          <span className="font-medium text-ink-950">{person.name}</span>
          <span className={`text-xs font-semibold ${person.status === 'bevestigd' ? 'text-emerald-800' : 'text-flare-800'}`}>{PERSON_STATUS[person.status].toLowerCase()}</span>
        </li>
      ))}
    </ul>
  )
}

// One location of the day. Folded it shows the dealer, who is planned and the numbers; unfolded also the
// settings, planning people and the customer list.
function LocationBlock({ location, data, run, startOpen }) {
  const removeRef = useRef(null)
  const detailsId = useId()
  const [open, setOpen] = useState(startOpen)
  const booked = location.slots.reduce((sum, slot) => sum + slot.bookedCount, 0)
  const customerCount = location.customers.length
  return (
    <Panel aria-label={`${location.dealer.name}, ${location.location.name}`} className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{location.dealer.name}</h2>
          <p className="text-sm text-ink-600">
            {location.location.name}, {location.location.city}
            {!location.active && ', niet zichtbaar voor klanten'}
          </p>
          <p className="mt-1 text-sm text-ink-700">
            {booked} geboekt, {location.free} {location.free === 1 ? 'tijdslot' : 'tijdsloten'} vrij, {location.capacity} {location.capacity === 1 ? 'klant' : 'klanten'} per tijdslot
          </p>
        </div>
        {!data.past && location.people.length === 0 && booked === 0 && (
          <ActionButton size="sm" variant="ghost" onClick={() => removeRef.current?.open()}>
            Locatie weghalen
          </ActionButton>
        )}
      </div>
      <PeopleSummary people={location.people} />
      {location.overbooked.length > 0 && (
        <p role="alert" className="rounded-2xl border border-flare-200 bg-flare-50 p-3 text-sm text-flare-900">
          Om {location.overbooked.join(', ')} staan meer klanten dan er bevestigde trainers zijn.
        </p>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-2 text-left text-sm font-semibold text-ink-950 hover:bg-ink-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flare-600"
      >
        <span>
          {open ? 'Klanten en details verbergen' : 'Klanten en details tonen'}
          <span className="ml-2 font-normal text-ink-600">
            {customerCount === 1 ? '1 klant' : `${customerCount} klanten`}
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-ink-600 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
      <div id={detailsId} className="grid gap-4">
      {!data.past && <LocationSettings key={JSON.stringify([location.breakEnabled, location.disabledSlots, location.active])} location={location} date={data.date} run={run} />}

      <section className="grid gap-2" aria-label="Ingepland">
        <h3 className="text-base font-semibold">Ingepland</h3>
        {location.people.length === 0 && <p className="text-sm text-ink-600">Nog niemand.</p>}
        <ul className="grid gap-2">
          {location.people.map((person) => (
            <PersonRow key={`${person.planningId}-${person.feeCents}-${person.status}`} person={person} locations={data.locations} currentLocationId={location.location.id} past={data.past} run={run} />
          ))}
        </ul>
        {!data.past && <AddPerson location={location} data={data} run={run} />}
      </section>

      <section className="grid gap-2" aria-label="Klanten">
        <h3 className="text-base font-semibold">Klanten ({location.customers.length})</h3>
        {data.date <= data.today && (
          <div className="flex flex-wrap items-center gap-3">
            {location.report ? (
              <>
                <p className="text-sm text-emerald-800">
                  Dag afgerond op {formatInstant(location.report.finalizedAt)} door {location.report.finalizedBy}.
                </p>
                <ActionButton size="sm" variant="secondary" to={`/beheer/presentie?van=${data.date}&tot=${data.date}&dealer=${location.dealer.id}&vestiging=${location.location.id}`}>
                  Presentierapport
                </ActionButton>
                <ActionButton size="sm" variant="ghost" onClick={() => run(() => adminApi(`/dag/${data.date}/locaties/${location.location.id}/heropenen`, { method: 'POST', body: {} }), 'De dag is weer open.')}>
                  Heropenen
                </ActionButton>
              </>
            ) : (
              <ActionButton size="sm" variant="secondary" onClick={() => run(() => adminApi(`/dag/${data.date}/locaties/${location.location.id}/afronden`, { method: 'POST', body: {} }), 'Dag afgerond. Het presentierapport staat onder Presentie.')}>
                Dag afronden
              </ActionButton>
            )}
          </div>
        )}
        {location.customers.length === 0 ? (
          <p className="text-sm text-ink-600">Nog geen klanten.</p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {location.customers.map((customer) => (
              <li key={customer.id} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 py-2.5 text-sm sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:items-center">
                <span className="font-semibold tabular-nums">{customer.startTime}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    to={`/beheer/boekingen/${customer.id}`}
                    state={{ back: `/beheer/dag/${data.date}`, open: location.location.id }}
                    className="rounded font-medium text-ink-900 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500"
                  >
                    {customer.firstName} {customer.lastName}
                  </Link>
                  {customer.licensePlateFormatted && <span className="whitespace-nowrap font-heading text-xs tracking-wider text-ink-600">{customer.licensePlateFormatted}</span>}
                  {customer.pending && <StatusBadge status="te_controleren" />}
                </span>
                <span className="col-start-2 sm:col-start-auto sm:justify-self-end">
                  {data.date <= data.today ? (
                    <CustomerPresence customer={customer} run={run} date={data.date} />
                  ) : (
                    <span className="text-xs font-semibold text-ink-600">{PRESENCE_LABELS[customer.presence?.status ?? 'open']}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      )}
      <ConfirmDialog
        ref={removeRef}
        title="Locatie weghalen?"
        confirmLabel="Weghalen"
        confirmVariant="danger"
        onConfirm={async () => {
          removeRef.current?.close()
          await run(() => adminApi(`/dag/${data.date}/locaties/${location.location.id}`, { method: 'DELETE' }), `${location.dealer.name} is van deze dag gehaald.`)
        }}
      >
        <p className="text-sm text-ink-700">Klanten van {location.dealer.name} kunnen deze datum dan niet meer kiezen.</p>
      </ConfirmDialog>
    </Panel>
  )
}

// Adding a location, and right away who works there: only people who are available that day and not planned
// elsewhere, plus Oscar himself. The planning stays a concept until "Bevestigen", like any other planning.
function AddLocation({ data, run, show }) {
  const [locationId, setLocationId] = useState('')
  const [breakEnabled, setBreakEnabled] = useState(true)
  const [open, setOpen] = useState(data.locations.length === 0)
  const [choice, setChoice] = useState('')
  const [fee, setFee] = useState('')
  const [asDefault, setAsDefault] = useState(false)
  const [feeError, setFeeError] = useState(null)
  const personId = useId()
  const candidates = data.available.filter((person) => !person.plannedLocationId)
  const ownerFree = !data.owner.plannedLocationId
  const chosen = candidates.find((person) => String(person.id) === choice)
  if (data.past) return null

  function pick(value) {
    setChoice(value)
    setFeeError(null)
    setAsDefault(false)
    const person = candidates.find((item) => String(item.id) === value)
    setFee(person ? centsToInput(person.defaultFeeCents) : '')
  }

  async function submit(event) {
    event.preventDefault()
    let cents
    if (chosen) {
      cents = parseEuroToCents(fee)
      if (cents === null) {
        setFeeError('Vul een geldig bedrag in, bijvoorbeeld 320 of 320,50.')
        return
      }
    }
    const vestigingId = Number(locationId)
    const name = choice === 'eigenaar' ? 'U' : chosen?.name
    const message = !choice
      ? 'Locatie toegevoegd. Klanten van deze dealer kunnen deze dag nu boeken.'
      : `Locatie toegevoegd en ${choice === 'eigenaar' ? 'u bent' : `${name} is`} ingepland. Klik op Bevestigen om het definitief te maken.`
    const ok = await run(async () => {
      const added = await adminApi(`/dag/${data.date}/locaties`, { method: 'POST', body: { vestigingId, pauzeAan: breakEnabled } })
      if (!choice) return added
      const body = choice === 'eigenaar' ? { vestigingId, opdrachtnemerId: null } : { vestigingId, opdrachtnemerId: Number(choice), vergoedingCenten: cents, alsStandaard: asDefault }
      try {
        return await adminApi(`/dag/${data.date}/planningen`, { method: 'POST', body })
      } catch (error) {
        // The location is there; show it, and the reason the person could not be planned.
        show(added)
        throw error
      }
    }, message)
    if (ok) {
      setLocationId('')
      pick('')
      setOpen(false)
    }
  }
  if (!open) {
    return (
      <ActionButton variant="secondary" onClick={() => setOpen(true)}>
        Locatie toevoegen
      </ActionButton>
    )
  }
  return (
    <Panel>
      <form className="grid gap-4" aria-label="Locatie toevoegen" onSubmit={submit}>
        <h2 className="text-lg font-semibold">Locatie toevoegen</h2>
        <p className="text-sm text-ink-600">Een locatie toevoegen zet deze dag open voor klanten van die dealer. Per dealer kan er één locatie per dag zijn.</p>
        <LocationPicker dealers={data.dealerOptions} value={locationId} onChange={setLocationId} />
        <div className="grid gap-1">
          <label htmlFor={personId} className="text-sm font-medium text-ink-700">
            Opdrachtnemer
          </label>
          {candidates.length === 0 && !ownerFree ? (
            <p className="text-sm text-ink-600">Er is deze dag niemand meer beschikbaar om in te plannen.</p>
          ) : (
            <>
              <select id={personId} className={inputClass} value={choice} onChange={(event) => pick(event.target.value)}>
                <option value="">Nog niemand</option>
                {ownerFree && <option value="eigenaar">{OWNER_NAME} (uzelf)</option>}
                {candidates.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.letter}. {person.name}
                    {person.kind === 'loondienst' ? ' (loondienst)' : ''}
                  </option>
                ))}
              </select>
              <p className="text-xs text-ink-600">Alleen wie deze dag beschikbaar is en nog nergens staat ingepland.</p>
            </>
          )}
        </div>
        {chosen && (
          <>
            <FeeField label={`Vergoeding voor deze dag${chosen.kind === 'zzp' ? ' (excl. btw)' : ''}`} value={fee} onChange={setFee} error={feeError} />
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={asDefault} onChange={(event) => setAsDefault(event.target.checked)} />
              Maak dit de standaardvergoeding van {chosen.name}
            </label>
          </>
        )}
        <ErrorText error={feeError} />
        <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
          <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
          Lunchpauze van 30 minuten na het derde tijdslot
        </label>
        <div className="flex gap-2">
          <ActionButton type="submit" disabled={!locationId}>
            Toevoegen
          </ActionButton>
          {data.locations.length > 0 && (
            <ActionButton variant="ghost" onClick={() => setOpen(false)}>
              Sluiten
            </ActionButton>
          )}
        </div>
      </form>
    </Panel>
  )
}

function DayViewPage() {
  const { date } = useParams()
  const state = useAdminData(`/dag/${date}`)
  // Coming back from a customer: unfold the location that customer belongs to.
  const reopen = useLocation().state?.open ?? null
  const [flashElement, flash] = useFlash()
  const [busy, setBusy] = useState(false)
  const [zeroNames, setZeroNames] = useState([])
  const zeroRef = useRef(null)

  // Runs a change, shows the new day and a message. Returns true when it worked.
  async function run(action, message) {
    setBusy(true)
    try {
      const data = await action()
      state.setData(data)
      if (message) flash(message)
      return true
    } catch (error) {
      flash(errorMessage(error), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function confirm(zeroConfirmed = false) {
    setBusy(true)
    try {
      const data = await adminApi(`/dag/${date}/bevestigen`, { method: 'POST', body: { nulBevestigd: zeroConfirmed } })
      zeroRef.current?.close()
      state.setData(data)
      const { sent, failed } = data.delivery
      flash(
        failed > 0 ? `Bevestigd. ${failed === 1 ? '1 mail is' : `${failed} mails zijn`} niet verstuurd; zie de melding op Home. Het systeem probeert het opnieuw.` : `Bevestigd. ${sent === 1 ? '1 melding' : `${sent} meldingen`} verstuurd.`,
        failed > 0 ? 'error' : 'success',
      )
    } catch (error) {
      if (error?.data?.error === 'zero_fee') {
        setZeroNames(error.data.names ?? [])
        zeroRef.current?.open()
      } else {
        flash(errorMessage(error), 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <ActionButton to="/beheer/agenda" variant="ghost" size="sm">
          Terug naar de agenda
        </ActionButton>
        <span className="flex gap-1">
        <ActionButton to={`/beheer/dag/${addDays(date, -1)}`} variant="ghost" size="sm" aria-label={`Vorige dag, ${formatDateLong(addDays(date, -1))}`}>
          ‹ {formatDateShort(addDays(date, -1))}
        </ActionButton>
        <ActionButton to={`/beheer/dag/${addDays(date, 1)}`} variant="ghost" size="sm" aria-label={`Volgende dag, ${formatDateLong(addDays(date, 1))}`}>
          {formatDateShort(addDays(date, 1))} ›
        </ActionButton>
        </span>
      </div>
      <PageHeader title={<span className="first-letter:uppercase">{formatDateLong(date)}</span>} />
      {flashElement}
      <LoadState state={state}>
        {(data) => (
          <div className="grid gap-6" aria-busy={busy}>
            {data.past && <p className="text-sm text-ink-600">Deze dag ligt in het verleden. U kunt nog wel vergoedingen aanpassen.</p>}
            {data.locations.length === 0 && <p className="text-sm text-ink-600">Op deze dag staat nog niets in de agenda.</p>}
            {data.locations.map((location) => (
              <LocationBlock key={`${data.date}-${location.location.id}`} location={location} data={data} run={run} startOpen={reopen === location.location.id} />
            ))}
            {/* Stays in view at the bottom of the screen until everything is confirmed. */}
            {data.concepts > 0 && !data.past && (
              <div className="sticky bottom-2 z-10 flex flex-col gap-3 rounded-2xl border border-flare-200 bg-flare-50 p-4 shadow-floating sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-flare-900">
                  {data.concepts === 1 ? '1 planning is' : `${data.concepts} planningen zijn`} nog niet bevestigd. De trainers zien nog niets.
                </p>
                <ActionButton onClick={() => confirm(false)} disabled={busy}>
                  Bevestigen
                </ActionButton>
              </div>
            )}
            <AddLocation key={`${data.date}-${data.locations.length}`} data={data} run={run} show={state.setData} />
            {!data.past && data.available.length > 0 && (
              <Panel>
                <h2 className="text-base font-semibold">Beschikbaar op deze dag</h2>
                <ul className="mt-2 grid gap-1 text-sm">
                  {data.available.map((person) => {
                    const at = data.locations.find((item) => item.location.id === person.plannedLocationId)
                    return (
                      <li key={person.id} className="flex flex-wrap justify-between gap-x-3">
                        <span className="whitespace-nowrap">
                          {person.letter}. {person.name}
                        </span>
                        <span className="text-ink-600">{at ? `ingepland bij ${at.dealer.name}` : 'nog vrij'}</span>
                      </li>
                    )
                  })}
                </ul>
              </Panel>
            )}
          </div>
        )}
      </LoadState>
      <ConfirmDialog ref={zeroRef} title={`Vergoeding is ${formatEuro(0)}, klopt dat?`} confirmLabel="Ja, bevestigen" busy={busy} onConfirm={() => confirm(true)}>
        <p className="text-sm text-ink-700">Geen vergoeding voor: {zeroNames.join(', ')}.</p>
      </ConfirmDialog>
    </div>
  )
}

export default DayViewPage
