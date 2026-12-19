import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { formatDateLong, formatInstant } from '../../shared/time.js'
import { useProfile } from './PortalApp.jsx'
import { CopyText, Facts, PresenceBadge, PullIndicator, Skeleton, addressText, feeText, mapsUrl } from './ui.jsx'
import { usePortalData, usePullToRefresh } from './usePortalData.js'
import { errorMessage, portalApi } from './portalApi.js'
import { dismissFailed, usePresenceQueue, withQueued } from './presenceQueue.js'

const VISIBILITY_TEXT = {
  namen: 'Deze dag is meer dan 7 dagen geleden. Je ziet alleen nog de namen en de aanwezigheid van de klanten.',
  geen: 'Deze dag is meer dan een maand geleden. Klantgegevens zijn niet meer zichtbaar. Je projectnummer en vergoeding staan in Mijn vergoedingen.',
}

function CustomerDetails({ customer }) {
  const car = [customer.brand, customer.model].filter(Boolean).join(' ')
  const address = [customer.street, [customer.postalCode, customer.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return (
    <dl className="mt-3 grid gap-2 text-sm">
      {customer.licensePlate && (
        <div className="flex justify-between gap-4">
          <dt className="text-ink-500">Kenteken</dt>
          <dd className="font-medium">{customer.licensePlate}</dd>
        </div>
      )}
      {car && (
        <div className="flex justify-between gap-4">
          <dt className="text-ink-500">Auto</dt>
          <dd className="text-right font-medium">{car}</dd>
        </div>
      )}
      {customer.mobile && (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-ink-500">Telefoon</dt>
          <dd>
            <a href={`tel:${customer.mobile}`} className="inline-flex min-h-10 items-center font-semibold text-flare-700 underline underline-offset-4">
              {customer.mobileFormatted}
            </a>
          </dd>
        </div>
      )}
      {customer.email && (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-ink-500">E-mail</dt>
          <dd className="min-w-0 break-all text-right">
            <a href={`mailto:${customer.email}`} className="inline-flex min-h-10 items-center font-medium text-flare-700 underline underline-offset-4">
              {customer.email}
            </a>
          </dd>
        </div>
      )}
      {address && (
        <div className="flex justify-between gap-4">
          <dt className="text-ink-500">Adres</dt>
          <dd className="text-right font-medium">{address}</dd>
        </div>
      )}
      {customer.note && (
        <div className="grid gap-1">
          <dt className="text-ink-500">Opmerking van de klant</dt>
          <dd className="whitespace-pre-line rounded-xl bg-ink-50 p-3">{customer.note}</dd>
        </div>
      )}
      {customer.registeredAt && (
        <div className="flex justify-between gap-4">
          <dt className="text-ink-500">Geregistreerd</dt>
          <dd className="text-right">
            {formatInstant(customer.registeredAt)}
            {customer.registeredBy ? ` door ${customer.registeredBy}` : ''}
          </dd>
        </div>
      )}
    </dl>
  )
}

// All time slots of the day in order: the customers, and a line for every slot nobody has booked. With
// more than one trainer at the location a slot has more places; a remaining free place is shown too.
// Customers outside the current slot settings (for example after the break was changed) keep their own row.
function slotRows(day, customers) {
  const byStart = new Map()
  for (const customer of customers) {
    if (!byStart.has(customer.startTime)) byStart.set(customer.startTime, [])
    byStart.get(customer.startTime).push(customer)
  }
  const rows = []
  const slotStarts = new Set()
  for (const slot of day.slots ?? []) {
    slotStarts.add(slot.start)
    const booked = byStart.get(slot.start) ?? []
    for (const customer of booked) rows.push({ start: slot.start, customer })
    const free = slot.closed ? 0 : Math.max(0, (day.seatsPerSlot ?? 1) - booked.length)
    if (booked.length === 0) rows.push({ start: slot.start, empty: slot })
    else if (free > 0 && !day.past) rows.push({ start: slot.start, free })
  }
  for (const customer of customers) if (!slotStarts.has(customer.startTime)) rows.push({ start: customer.startTime, customer })
  return rows.sort((a, b) => a.start.localeCompare(b.start))
}

function emptyText(slot, day) {
  if (slot.closed) return 'Dit tijdslot is gesloten voor inschrijving.'
  return day.past ? 'Niemand ingeschreven.' : 'Er heeft zich nog niemand ingeschreven.'
}

function OpenSlot({ start, text }) {
  return (
    <li data-testid="open-tijdslot" className="flex items-start gap-3 rounded-3xl border border-dashed border-ink-200 bg-white/60 p-4 sm:px-5">
      <span className="w-12 shrink-0 font-heading text-sm font-semibold tabular-nums text-ink-500">{start}</span>
      <p className="min-w-0 flex-1 text-sm text-ink-600">{text}</p>
    </li>
  )
}

// "Dag afronden": first a warning with the customers that have no status; blocked while registrations
// are still waiting for a connection.
function FinishDay({ day, open, unsent, onFinished }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function finish() {
    setBusy(true)
    setError(null)
    try {
      onFinished(await portalApi(`/dagen/${day.id}/afronden`, { method: 'POST', body: {} }))
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="afronden" className="grid gap-3 rounded-3xl border border-ink-100 bg-white p-5 shadow-base">
      <h2 id="afronden" className="text-lg font-semibold">
        Dag afronden
      </h2>
      {unsent > 0 ? (
        <Notice tone="warning">
          {unsent === 1 ? '1 registratie is' : `${unsent} registraties zijn`} nog niet verstuurd. Zorg voor internet; daarna kun je de dag afronden.
        </Notice>
      ) : (
        <p className="text-sm text-ink-600">Klaar met alle klanten? Na afronden kun je niets meer wijzigen.</p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {confirming ? (
        <div className="grid gap-3 rounded-2xl bg-flare-50 p-4 text-flare-900">
          {open.length > 0 ? (
            <div className="text-sm">
              <p className="font-semibold">{open.length === 1 ? '1 klant heeft' : `${open.length} klanten hebben`} nog geen status:</p>
              <ul className="mt-1 list-disc pl-5">
                {open.map((customer) => (
                  <li key={customer.id}>
                    {customer.startTime} {customer.name}
                  </li>
                ))}
              </ul>
              <p className="mt-2">Wil je de dag toch afronden?</p>
            </div>
          ) : (
            <p className="text-sm font-medium">Alle klanten hebben een status. Dag afronden?</p>
          )}
          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={finish} disabled={busy || unsent > 0}>
              {busy ? 'Bezig...' : 'Ja, dag afronden'}
            </ActionButton>
            <ActionButton variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
              Annuleren
            </ActionButton>
          </div>
        </div>
      ) : (
        <ActionButton fullWidth variant="dark" onClick={() => setConfirming(true)} disabled={unsent > 0}>
          Dag afronden
        </ActionButton>
      )}
    </section>
  )
}

function DayPage() {
  const { id } = useParams()
  const { hash, state: navigation } = useLocation()
  // Opened from the Agenda: back goes there, to the same month.
  const back = typeof navigation?.back === 'string' && navigation.back.startsWith('/portal/') ? navigation.back : '/portal'
  const { profile } = useProfile()
  const state = usePortalData(`/dagen/${id}`, { cacheKey: `dag:${profile.id}:${id}`, cacheIf: (day) => day.isToday })
  const queue = usePresenceQueue(profile.id)
  const [finished, setFinished] = useState(null)
  const day = finished ?? state.data
  // Pull down for the latest bookings (customers book through their own link at any moment).
  const { distance, refreshing } = usePullToRefresh(state.reload)

  // Opened from the list on the home screen: scroll to that customer.
  useEffect(() => {
    if (!day || !hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' })
  }, [day, hash])

  if (state.status === 'loading') return <Skeleton rows={4} />
  if (state.status === 'error') {
    return (
      <div className="grid gap-4">
        <Notice tone="error">{state.error}</Notice>
        <ActionButton to="/portal" variant="secondary">
          Terug naar home
        </ActionButton>
      </div>
    )
  }

  const customers = withQueued(day.customers, queue)
  const unsent = queue.items.filter((item) => item.planningId === day.id).length
  const failed = queue.failed.filter((item) => item.planningId === day.id)

  return (
    <div>
      <PullIndicator distance={distance} refreshing={refreshing} />
      <div className="grid gap-6">
        <ActionButton to={back} variant="ghost" size="sm">
          Terug
        </ActionButton>
        <header>
          <p className="text-sm text-ink-500">{formatDateLong(day.date)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {day.dealerName}, {day.location.city}
          </h1>
          <a href={mapsUrl(day.location)} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-flare-700 underline underline-offset-4">
            {addressText(day.location)}
          </a>
          {day.location.directions && <p className="mt-2 text-sm text-ink-600">{day.location.directions}</p>}
        </header>
        <section className="rounded-3xl border border-ink-100 bg-white p-5 shadow-base">
          <Facts
            items={[
              ['Tijden', `${day.startTime} tot ${day.endTime}`],
              day.firstAppointment && ['Eerste afspraak', day.firstAppointment],
              ['Vergoeding', feeText(day.feeCents, day.kind)],
              [
                'Projectnummer',
                <span key="nummer" className="inline-flex items-center gap-2">
                  {day.projectNumber}
                  <CopyText text={day.projectNumber} label="Projectnummer" />
                </span>,
              ],
              day.colleagues.length > 0 && ['Ook op deze locatie', day.colleagues.join(', ')],
            ]}
          />
        </section>
        {day.finalized && (
          <Notice>
            Afgerond op {formatInstant(day.finalized.at)}
            {day.finalized.by ? ` door ${day.finalized.by}` : ''}.
          </Notice>
        )}
        <section aria-labelledby="klanten" className="grid gap-3">
          <h2 id="klanten" className="text-lg font-semibold">
            Klanten {day.visibility !== 'geen' && <span className="text-sm font-medium text-ink-500">({day.customers.length})</span>}
          </h2>
          {VISIBILITY_TEXT[day.visibility] && <Notice>{VISIBILITY_TEXT[day.visibility]}</Notice>}
          {day.visibility !== 'geen' && day.customers.length === 0 && !day.slots?.length && <p className="text-sm text-ink-600">Er hebben zich nog geen klanten ingeschreven.</p>}
          {unsent > 0 && (
            <Notice tone="warning" title="Nog niet verstuurd">
              {unsent === 1 ? '1 registratie wacht' : `${unsent} registraties wachten`} op internet. Ze worden vanzelf verstuurd zodra er verbinding is. Sluit de app gerust.
            </Notice>
          )}
          {failed.length > 0 && (
            <Notice tone="error" title="Niet opgeslagen">
              <ul className="list-disc pl-5">
                {failed.map((item) => (
                  <li key={item.key}>
                    {item.customerName}: {item.reason}
                  </li>
                ))}
              </ul>
              <button type="button" className="mt-2 min-h-11 font-semibold underline underline-offset-4" onClick={() => dismissFailed(profile.id)}>
                Begrepen
              </button>
            </Notice>
          )}
          <ul className="grid gap-3">
            {slotRows(day, customers).map(({ start, customer, empty, free }) =>
              empty ? (
                <OpenSlot key={`leeg-${start}`} start={start} text={emptyText(empty, day)} />
              ) : free ? (
                <OpenSlot key={`vrij-${start}`} start={start} text={free === 1 ? 'Nog 1 plek vrij in dit tijdslot.' : `Nog ${free} plekken vrij in dit tijdslot.`} />
              ) : (
                <li key={customer.id} id={`klant-${customer.id}`} className="scroll-mt-24 rounded-3xl border border-ink-100 bg-white p-4 shadow-base sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="w-12 shrink-0 pt-0.5 font-heading text-sm font-semibold tabular-nums text-ink-950">{customer.startTime}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink-950">{customer.name}</p>
                      {customer.unchecked && <p className="mt-0.5 text-xs font-medium text-flare-800">Nog niet gecontroleerd</p>}
                    </div>
                    <span className="grid justify-items-end gap-1">
                      <PresenceBadge status={customer.presence} />
                      {customer.unsent && <span className="text-xs font-semibold text-flare-800">nog niet verstuurd</span>}
                    </span>
                  </div>
                  {day.canRegister && customer.presence !== 'aanwezig' && (
                    <Link
                      to={`/portal/dag/${day.id}/klant/${customer.id}`}
                      className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-flare-700 px-5 text-sm font-semibold text-white shadow-raised transition-transform duration-150 ease-premium active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2"
                    >
                      {customer.presence === 'niet_aanwezig' ? 'Toch aanwezig?' : 'Aanwezigheid registreren'}
                      <span className="sr-only"> van {customer.name}</span>
                    </Link>
                  )}
                  {day.visibility === 'volledig' && <CustomerDetails customer={customer} />}
                </li>
              ),
            )}
          </ul>
        </section>
        {day.canRegister && <FinishDay day={day} open={customers.filter((customer) => customer.presence === 'open')} unsent={unsent} onFinished={setFinished} />}
      </div>
    </div>
  )
}

export default DayPage
