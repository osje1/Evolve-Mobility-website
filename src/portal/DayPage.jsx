import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { formatDateLong, formatInstant } from '../../shared/time.js'
import { useProfile } from './PortalApp.jsx'
import { CopyText, Facts, PresenceBadge, Skeleton, addressText, feeText, mapsUrl } from './ui.jsx'
import { usePortalData } from './usePortalData.js'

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
            <a href={`mailto:${customer.email}`} className="font-medium text-flare-700 underline underline-offset-4">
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

function DayPage() {
  const { id } = useParams()
  const { hash } = useLocation()
  const { profile } = useProfile()
  const state = usePortalData(`/dagen/${id}`, { cacheKey: `dag:${profile.id}:${id}`, cacheIf: (day) => day.isToday })
  const day = state.data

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

  return (
    <div className="grid gap-6">
      <ActionButton to="/portal" variant="ghost" size="sm">
        Terug
      </ActionButton>
      <header>
        <p className="text-sm text-ink-500">{formatDateLong(day.date)}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {day.dealerName}, {day.location.city}
        </h1>
        <a href={mapsUrl(day.location)} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-medium text-flare-700 underline underline-offset-4">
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
        {day.visibility !== 'geen' && day.customers.length === 0 && <p className="text-sm text-ink-600">Er hebben zich nog geen klanten ingeschreven.</p>}
        <ul className="grid gap-3">
          {day.customers.map((customer) => (
            <li key={customer.id} id={`klant-${customer.id}`} className="scroll-mt-24 rounded-3xl border border-ink-100 bg-white p-4 shadow-base sm:p-5">
              <div className="flex items-start gap-3">
                <span className="w-12 shrink-0 pt-0.5 font-heading text-sm font-semibold tabular-nums text-ink-950">{customer.startTime}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-950">{customer.name}</p>
                  {customer.unchecked && <p className="mt-0.5 text-xs font-medium text-flare-800">Nog niet gecontroleerd</p>}
                </div>
                <PresenceBadge status={customer.presence} />
              </div>
              {day.visibility === 'volledig' && <CustomerDetails customer={customer} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export default DayPage
