import { Link } from 'react-router-dom'
import { LoadState, Skeleton, useAdminData } from '../ui.jsx'
import { MAILING_STATUS_LABELS } from '../../../shared/config.js'

const tileClass = 'flex h-full min-w-0 flex-col rounded-2xl border border-ink-100 bg-white p-4 shadow-base'
const linkTileClass = `${tileClass} transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500`

// A key figure; with `to` it links to the list behind it.
function Figure({ label, value, note, to, testId, tone }) {
  const content = (
    <>
      <span className="text-sm font-medium text-ink-600">{label}</span>
      <span className={`mt-1 font-heading text-3xl font-semibold ${tone === 'alert' && value > 0 ? 'text-red-700' : 'text-ink-950'}`} data-testid={testId}>
        {value}
      </span>
      {note && <span className="mt-1 text-sm text-ink-600">{note}</span>}
    </>
  )
  if (!to) return <div className={tileClass}>{content}</div>
  return (
    <Link to={to} className={linkTileClass}>
      {content}
    </Link>
  )
}

function Section({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Counts({ counts }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Aantal klanten per status">
      {Object.entries(MAILING_STATUS_LABELS).map(([status, label]) => (
        <li key={status}>
          <Link
            to={`/beheer/mailing/klanten?status=${status}`}
            className="flex h-full items-baseline justify-between gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500"
          >
            <span className="text-xs font-medium text-ink-600">{label}</span>
            <span className="font-heading text-lg font-semibold text-ink-950" data-testid={`aantal-${status}`}>
              {counts[status] ?? 0}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

// The first Mailing tab: what went out, what is waiting, how many customers did not book yet, stopped
// invitations and failed mails, and below that the customers per status.
function OverviewTab({ overview }) {
  const state = useAdminData('/mailing/kengetallen')
  return (
    <LoadState state={state} skeleton={<Skeleton rows={6} />}>
      {({ counts, figures }) => (
        <div>
          <Section id="mailing-verstuurd" title="Verstuurd">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure label="Uitnodigingen, 7 dagen" value={figures.sent.week.invitations} testId="verstuurd-uitnodigingen-week" />
              <Figure label="Herinneringen, 7 dagen" value={figures.sent.week.reminders} testId="verstuurd-herinneringen-week" />
              <Figure label="Uitnodigingen, 30 dagen" value={figures.sent.month.invitations} testId="verstuurd-uitnodigingen-maand" />
              <Figure label="Herinneringen, 30 dagen" value={figures.sent.month.reminders} testId="verstuurd-herinneringen-maand" />
            </div>
          </Section>

          <Section id="mailing-klaar" title="Klaar om te versturen">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure label="In de wachtrij" value={figures.queue} to="/beheer/mailing/klanten?status=wachtrij" note="Uitnodigingen bij de volgende ronde" testId="kengetal-wachtrij" />
              <Figure label="Herinneringen nu aan de beurt" value={figures.dueNow} to="/beheer/mailing/versturen" testId="kengetal-nu" />
              <Figure label="Herinneringen komende 7 dagen" value={figures.upcomingWeek} to="/beheer/mailing/klanten?sort=volgende_mail" testId="kengetal-komend" />
              <Figure
                label="Vandaag verstuurd"
                value={overview.usedToday ?? '…'}
                note={overview.dailyLimit ? `van maximaal ${overview.dailyLimit} per dag` : null}
                to="/beheer/mailing/versturen#verzendlog"
                testId="kengetal-vandaag"
              />
            </div>
          </Section>

          <Section id="mailing-klanten" title="Klanten">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure
                label="Uitgenodigd, nog niet ingepland"
                value={figures.notBooked}
                note="Kregen een mail en hebben nog geen afspraak"
                testId="kengetal-niet-ingepland"
              />
              <Figure
                label="Uitnodigingen gestopt"
                value={figures.stoppedByAdmin + figures.stoppedByCustomer}
                note={`${figures.stoppedByAdmin} door u, ${figures.stoppedByCustomer} door de klant zelf`}
                to="/beheer/mailing/klanten?uitnodigingen=gestopt"
                testId="kengetal-gestopt"
              />
              <Figure label="E-mail onbruikbaar" value={figures.unusable} to="/beheer/mailing/klanten?status=onbruikbaar" testId="kengetal-onbruikbaar" />
              <Figure
                label="Mislukte mails, 30 dagen"
                value={figures.failedMonth}
                note={figures.failedMonth > 0 ? `${plural(figures.failedMonth, 'mail', 'mails')} niet verstuurd` : 'Geen'}
                to="/beheer/mailing/verzonden?status=mislukt"
                tone="alert"
                testId="kengetal-mislukt"
              />
            </div>
          </Section>

          <Section id="mailing-per-status" title="Klanten per status">
            <Counts counts={counts} />
          </Section>
        </div>
      )}
    </LoadState>
  )
}

export default OverviewTab
