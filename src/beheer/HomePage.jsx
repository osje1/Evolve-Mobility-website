import { Link } from 'react-router-dom'
import { LoadState, MailFailedBadge, PageHeader, Panel, StatusBadge, useAdminData } from './ui.jsx'
import { formatDateLong, formatDateShort, formatInstant } from '../../shared/time.js'
import PlanningMailWarning from './PlanningMailWarning.jsx'

const linkClass = 'text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800'
const rowClass =
  'block rounded-xl border border-ink-100 px-3 py-2.5 transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 sm:px-4'

const SEND_STATUS = {
  bezig: { label: 'Wordt verstuurd', style: 'border-flare-200 bg-flare-50 text-flare-800' },
  verzonden: { label: 'Verstuurd', style: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  mislukt: { label: 'Mislukt', style: 'border-red-200 bg-red-50 text-red-800' },
  onbekend: { label: 'Onbekend', style: 'border-ink-200 bg-ink-100 text-ink-700' },
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

function dayLabel(date, data) {
  if (date === data.today) return 'Vandaag'
  if (date === data.tomorrow) return 'Morgen'
  return formatDateShort(date)
}

// A figure at the top of the page that links to the page with the details.
function Tile({ to, label, value, note, highlight = false, testId }) {
  return (
    <Link
      to={to}
      className={`flex min-w-0 flex-col rounded-2xl border bg-white p-4 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 sm:p-5 ${
        highlight ? 'border-flare-500' : 'border-ink-100'
      }`}
    >
      <span className="text-sm font-medium text-ink-600">{label}</span>
      <span className={`mt-1 font-heading text-4xl font-semibold ${highlight ? 'text-flare-700' : 'text-ink-950'}`} data-testid={testId}>
        {value}
      </span>
      {note && <span className="mt-1 text-sm text-ink-600">{note}</span>}
    </Link>
  )
}

function SectionHeader({ id, title, to, linkLabel }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <Link to={to} className={linkClass}>
        {linkLabel}
      </Link>
    </div>
  )
}

function AgendaPanel({ data }) {
  return (
    <Panel aria-labelledby="home-agenda" className="min-w-0">
      <SectionHeader id="home-agenda" title="Agenda" to="/beheer/agenda" linkLabel="Naar de agenda" />
      {data.days.length === 0 ? (
        <p className="text-ink-700">Er staan nog geen trainingsdagen gepland.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2" aria-label="Komende trainingsdagen">
          {data.days.map((day) => {
            const booked = day.pending + day.approved
            return (
              // Since a day can have more than one location, the date alone is not unique.
              <li key={`${day.date}-${day.location.id ?? day.location.name}`}>
                <Link to={`/beheer/dagplanning/${day.date}`} className={rowClass}>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold text-ink-950 first-letter:uppercase">{dayLabel(day.date, data)}</span>
                    <span className="text-sm text-ink-700">
                      {plural(booked, 'afspraak', 'afspraken')}, {day.free} vrij
                    </span>
                  </span>
                  <span className="block text-sm text-ink-600">
                    {day.dealer.name}, {day.location.name}
                    {day.pending > 0 && <span className="font-medium text-flare-800"> ({day.pending} te controleren)</span>}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <h3 className="mb-2 mt-6 text-base font-semibold text-ink-950">Eerstvolgende afspraken</h3>
      {data.bookings.next.length === 0 ? (
        <p className="text-ink-700">Geen afspraken gepland.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2" aria-label="Eerstvolgende afspraken">
          {data.bookings.next.map((booking) => (
            <li key={booking.id}>
              <Link to={`/beheer/boekingen/${booking.id}`} className={rowClass}>
                <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-medium text-ink-700 first-letter:uppercase">
                    {dayLabel(booking.date, data)}, {booking.startTime}
                  </span>
                  <StatusBadge status={booking.status} />
                </span>
                <span className="block truncate font-medium text-ink-950">
                  {booking.firstName} {booking.lastName} <span className="font-heading tracking-wider text-ink-600">{booking.licensePlateFormatted}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function RecentBookingsPanel({ data }) {
  return (
    <Panel aria-labelledby="home-boekingen" className="min-w-0">
      <SectionHeader id="home-boekingen" title="Laatste boekingen" to="/beheer/boekingen" linkLabel="Alle boekingen" />
      {data.bookings.recent.length === 0 ? (
        <p className="text-ink-700">Nog geen boekingen.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2" aria-label="Laatste boekingen">
          {data.bookings.recent.map((booking) => (
            <li key={booking.id}>
              <Link to={`/beheer/boekingen/${booking.id}`} className={rowClass}>
                <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 truncate font-medium text-ink-950">
                    {booking.firstName} {booking.lastName} <span className="font-heading tracking-wider text-ink-600">{booking.licensePlateFormatted}</span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {booking.mailFailed && <MailFailedBadge />}
                    <StatusBadge status={booking.status} />
                  </span>
                </span>
                <span className="block truncate text-sm text-ink-600">
                  {booking.dealer.name}, training {formatDateShort(booking.date)} om {booking.startTime}
                </span>
                <span className="block text-xs text-ink-500">Geboekt op {formatInstant(booking.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function MailingPanel({ mailing }) {
  const counts = [
    ['In wachtrij', mailing.counts.wachtrij],
    ['Uitnodiging verstuurd', mailing.counts.uitnodiging],
    ['Herinnering verstuurd', mailing.counts.herinnering_1 + mailing.counts.herinnering_2],
    ['Afspraak ingepland', mailing.counts.ingepland],
    ['Afgemeld', mailing.counts.afgemeld],
  ]
  return (
    <Panel aria-labelledby="home-mailing" className="min-w-0 lg:col-span-2">
      <SectionHeader id="home-mailing" title="Mailing" to="/beheer/mailing" linkLabel="Naar mailing" />
      {mailing.paused && (
        <p className="mb-4 rounded-xl border border-flare-200 bg-flare-50 px-4 py-2 text-sm font-medium text-flare-800">Mailing is gepauzeerd. Er wordt niets verstuurd.</p>
      )}
      <p className="text-ink-700" data-testid="home-laatste-mailing">
        {mailing.lastRun
          ? `Laatst verstuurd op ${formatDateLong(mailing.lastRun.day)}: ${plural(mailing.lastRun.sent, 'mail', 'mails')}.`
          : 'Er zijn nog geen mailingmails verstuurd.'}
      </p>
      {mailing.failed > 0 && (
        <p className="mt-2 text-sm font-medium text-red-700">
          {plural(mailing.failed, 'mail is', 'mails zijn')} mislukt.{' '}
          <Link to="/beheer/mailing/log" className="underline underline-offset-4 hover:text-red-800">
            Bekijk het verzendlog
          </Link>
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {counts.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-ink-50 px-3 py-2">
            <dt className="text-xs font-medium text-ink-600">{label}</dt>
            <dd className="font-heading text-2xl font-semibold text-ink-950">{value}</dd>
          </div>
        ))}
      </dl>

      {mailing.recent.length > 0 && (
        <>
          <h3 className="mb-2 mt-6 text-base font-semibold text-ink-950">Laatst verstuurde mails</h3>
          <ul className="grid grid-cols-1 gap-2" aria-label="Laatst verstuurde mails">
            {mailing.recent.map((send) => (
              <li key={send.id}>
                <Link to={`/beheer/mailing/klanten/${send.customerId}`} className={`${rowClass} sm:grid sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4`}>
                  <span className="block text-sm text-ink-600">{send.at ? formatInstant(send.at) : ''}</span>
                  <span className="block min-w-0 truncate font-medium text-ink-950">
                    {send.customerName || 'Geen naam'} <span className="font-normal text-ink-600">{send.stepLabel}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1 sm:mt-0">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${SEND_STATUS[send.status]?.style ?? ''}`}>
                      {SEND_STATUS[send.status]?.label ?? send.status}
                    </span>
                    {send.redirected && <span className="inline-flex rounded-full border border-ink-200 px-2.5 py-0.5 text-xs font-semibold text-ink-700">Test</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

// Dashboard home page: a little of the agenda, the bookings and the mailing.
function HomePage() {
  const home = useAdminData('/home')
  return (
    <div>
      <PageHeader title="Home" />
      <LoadState state={home}>
        {(data) => {
          const { bookings, mailing } = data
          return (
            <div className="grid grid-cols-1 gap-6">
              <p className="-mt-4 text-ink-600 first-letter:uppercase">{formatDateLong(data.today)}</p>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tile
                  to="/beheer/te-controleren"
                  label="Te controleren"
                  value={bookings.pendingReview}
                  note={bookings.pendingReview === 0 ? 'Alles is gecontroleerd' : 'Boekingen nalopen'}
                  highlight={bookings.pendingReview > 0}
                  testId="home-te-controleren"
                />
                <Tile to={`/beheer/boekingen?status=goedgekeurd&van=${data.today}`} label="Komende trainingen" value={bookings.upcomingApproved} note="Goedgekeurde afspraken" />
                <Tile to="/beheer/boekingen" label="Nieuwe boekingen" value={bookings.createdLastWeek} note="Afgelopen 7 dagen" />
                <Tile
                  to="/beheer/mailing"
                  label="Mailing vandaag"
                  value={`${mailing.usedToday}/${mailing.dailyLimit}`}
                  note={mailing.paused ? 'Gepauzeerd' : 'Verstuurd van het maximum'}
                />
              </div>

              <PlanningMailWarning />

              {bookings.failedMails > 0 && (
                <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
                  Bij {plural(bookings.failedMails, 'komende boeking', 'komende boekingen')} is een mail niet verzonden. Open de boeking en verstuur de mail opnieuw.
                </p>
              )}

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <AgendaPanel data={data} />
                <RecentBookingsPanel data={data} />
                <MailingPanel mailing={mailing} />
              </div>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default HomePage
