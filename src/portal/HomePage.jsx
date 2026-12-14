import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Notice from '../ui/Notice.jsx'
import { formatDateLong } from '../../shared/time.js'
import { useProfile } from './PortalApp.jsx'
import InstallHint from './InstallHint.jsx'
import { portalApi } from './portalApi.js'
import { CardLink, CopyText, Facts, PresenceBadge, SectionTitle, Skeleton, addressText, feeText, mapsUrl } from './ui.jsx'
import { clearPortalCache, usePortalData, usePullToRefresh } from './usePortalData.js'
import { usePresenceQueue, withQueued } from './presenceQueue.js'

const QUICK_LINKS = [
  { to: '/portal/beschikbaarheid', label: 'Beschikbaarheid' },
  { to: '/portal/vergoedingen', label: 'Mijn vergoedingen' },
  { to: '/portal/agenda', label: 'Agenda koppelen' },
  { to: '/portal/account', label: 'Instellingen' },
]

function QuickLinks() {
  return (
    <nav aria-label="Snel naar" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {QUICK_LINKS.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          className="flex min-h-14 items-center justify-center rounded-2xl border border-ink-100 bg-white px-3 text-center text-sm font-semibold text-ink-900 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 active:scale-95"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}

function CalendarNotice({ onDismiss }) {
  return (
    <section className="rounded-3xl border border-flare-200 bg-flare-50 p-5 text-flare-900" aria-labelledby="agenda-melding">
      <h2 id="agenda-melding" className="text-base font-semibold text-flare-900">
        Koppel je agenda
      </h2>
      <p className="mt-1 text-sm leading-relaxed">Zet je ingeplande dagen automatisch in de agenda van je telefoon. Wijzigingen komen er vanzelf in.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton size="sm" to="/portal/agenda">
          Agenda koppelen
        </ActionButton>
        <ActionButton size="sm" variant="ghost" onClick={onDismiss}>
          Niet nu
        </ActionButton>
      </div>
    </section>
  )
}

function TodayBlock({ day, kind, contractorId }) {
  const queue = usePresenceQueue(contractorId)
  const customers = withQueued(day.customers, queue)
  return (
    <section aria-labelledby="vandaag" className="grid gap-3">
      <SectionTitle id="vandaag">Vandaag</SectionTitle>
      <div className="rounded-3xl border border-ink-100 bg-white p-5 shadow-raised">
        <p className="text-sm text-ink-500">{formatDateLong(day.date)}</p>
        <p className="mt-1 font-heading text-xl font-semibold text-ink-950">
          {day.dealerName}, {day.location.city}
        </p>
        <a
          href={mapsUrl(day.location)}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-flare-700 underline underline-offset-4"
        >
          {addressText(day.location)}
        </a>
        <div className="mt-4">
          <Facts
            items={[
              ['Tijden', `${day.startTime} tot ${day.endTime}`],
              day.firstAppointment && ['Eerste afspraak', day.firstAppointment],
              ['Vergoeding', feeText(day.feeCents, kind)],
              [
                'Projectnummer',
                <span key="nummer" className="inline-flex items-center gap-2">
                  {day.projectNumber}
                  <CopyText text={day.projectNumber} label="Projectnummer" />
                </span>,
              ],
            ]}
          />
        </div>
        {day.finalized && <Notice className="mt-4">Deze dag is afgerond.</Notice>}
        <h3 className="mt-5 text-base font-semibold">Klanten ({day.customers.length})</h3>
        {day.customers.length === 0 ? (
          <p className="mt-2 text-sm text-ink-600">Er hebben zich voor vandaag nog geen klanten ingeschreven.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ink-100">
            {customers.map((customer) => (
              <li key={customer.id}>
                <Link
                  to={day.finalized || customer.presence === 'aanwezig' ? `/portal/dag/${day.id}#klant-${customer.id}` : `/portal/dag/${day.id}/klant/${customer.id}`}
                  className="flex min-h-14 items-center gap-3 rounded-xl px-1 py-2 hover:bg-ink-50 focus-visible:ring-inset"
                >
                  <span className="w-12 shrink-0 font-heading text-sm font-semibold tabular-nums text-ink-950">{customer.startTime}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-900">{customer.name}</span>
                  {customer.unsent && <span className="text-xs font-semibold text-flare-800">niet verstuurd</span>}
                  <PresenceBadge status={customer.presence} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ActionButton to={`/portal/dag/${day.id}`} variant="secondary" size="sm" fullWidth className="mt-4">
          Open het dagoverzicht
        </ActionButton>
      </div>
    </section>
  )
}

function DayCard({ day, kind, children }) {
  return (
    <CardLink to={`/portal/dag/${day.id}`} label={`${formatDateLong(day.date)}, ${day.dealerName} ${day.location.city}`}>
      <p className="text-sm font-semibold text-ink-950">{formatDateLong(day.date)}</p>
      <p className="mt-0.5 text-sm text-ink-700">
        {day.dealerName}, {day.location.city}
      </p>
      <div className="mt-3">
        <Facts
          items={[
            ['Projectnummer', day.projectNumber],
            ['Vergoeding', feeText(day.feeCents, kind)],
            ...children,
          ]}
        />
      </div>
    </CardLink>
  )
}

function HomePage() {
  const { profile } = useProfile()
  const state = usePortalData('/overzicht', { cacheKey: `overzicht:${profile.id}` })
  const { distance, refreshing } = usePullToRefresh(state.reload)
  const data = state.data

  // Only today's day is kept on the phone; forget stored days that are no longer today.
  useEffect(() => {
    if (!data || state.stale) return
    const keep = data.todayPlanning ? `dag:${profile.id}:${data.todayPlanning.id}` : null
    clearPortalCache((key) => key.startsWith('dag:') && key !== keep)
  }, [data, state.stale, profile.id])

  async function dismissCalendar() {
    try {
      await portalApi('/agenda-melding/weg', { method: 'POST', body: {} })
    } finally {
      state.reload()
    }
  }

  return (
    <div>
      <div aria-hidden="true" className="flex justify-center overflow-hidden" style={{ height: distance || (refreshing ? 40 : 0) }}>
        <span
          className={`mt-2 h-6 w-6 rounded-full border-2 border-ink-300 border-t-flare-600 ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${distance * 4}deg)` }}
        />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Hoi {profile.firstName}</h1>
      <div className="mt-5 grid gap-6">
        <InstallHint />
        {state.status === 'loading' && <Skeleton />}
        {state.status === 'error' && (
          <Notice tone="error" title="Je planning kon niet worden geladen">
            {state.error}{' '}
            <button type="button" className="font-semibold underline" onClick={state.reload}>
              Opnieuw proberen
            </button>
          </Notice>
        )}
        {data && (
          <>
            {data.showCalendarNotice && <CalendarNotice onDismiss={dismissCalendar} />}
            <QuickLinks />
            {data.todayPlanning && <TodayBlock day={data.todayPlanning} kind={data.kind} contractorId={profile.id} />}
            <section aria-labelledby="vooruitblik" className="grid gap-3">
              <SectionTitle id="vooruitblik" count={data.upcoming.length}>
                Vooruitblik
              </SectionTitle>
              {data.upcoming.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-ink-200 p-5 text-sm text-ink-600">
                  <p>Je bent nog niet ingepland voor de komende tijd.</p>
                  <ActionButton to="/portal/beschikbaarheid" size="sm" className="mt-3">
                    Beschikbaarheid doorgeven
                  </ActionButton>
                </div>
              ) : (
                <ul className="grid gap-3">
                  {data.upcoming.map((day) => (
                    <li key={day.id}>
                      <DayCard day={day} kind={data.kind}>
                        {[['Ingeschreven klanten', String(day.customerCount)]]}
                      </DayCard>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="verleden" className="grid gap-3">
              <SectionTitle id="verleden" count={data.past.length}>
                Verleden
              </SectionTitle>
              {data.past.length === 0 ? (
                <p className="text-sm text-ink-600">Geen dagen in de afgelopen maand.</p>
              ) : (
                <ul className="grid gap-3">
                  {data.past.map((day) => (
                    <li key={day.id}>
                      <DayCard day={day} kind={data.kind}>
                        {[
                          ['Aanwezig', String(day.present)],
                          ['Niet aanwezig', String(day.absent)],
                        ]}
                      </DayCard>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}

export default HomePage
