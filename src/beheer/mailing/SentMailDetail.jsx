import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import ActionButton, { buttonClasses } from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { LoadState, Panel, useAdminData, useFlash } from '../ui.jsx'
import { formatDateMedium, todayInAmsterdam } from '../../../shared/time.js'
import { SentStatusBadge, TestBadge } from './SentBadges.jsx'
import { when } from './format.js'

const STOPPED_BY = { handmatig: 'door u', afgemeld: 'door de klant (afgemeld)', klacht: 'door de klant (als spam gemeld)' }

function Row({ label, children }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-ink-500">{label}</dt>
      <dd className="min-w-0 break-words text-ink-900">{children}</dd>
    </div>
  )
}

// One sent mail exactly as the customer got it: subject, sender, recipient, date and the mail itself (in a
// closed frame: no scripts, links open in a new tab). With one click to the customer and "Stop uitnodigingen".
function SentMailDetail({ onChange }) {
  const { id } = useParams()
  const location = useLocation()
  const mail = useAdminData(`/mailing/verzonden/${id}`)
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)

  async function stopInvitations(customerId) {
    setBusy(true)
    try {
      await adminApi(`/mailing/klanten/${customerId}/stoppen`, { method: 'POST', body: {} })
      showFlash('Uitnodigingen gestopt. Deze klant krijgt geen uitnodiging of herinnering meer.')
      await mail.reload()
      onChange()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="mb-4">
        <Link to={`/beheer/mailing/verzonden${location.search}`} className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Terug naar Verzonden
        </Link>
      </p>
      {flash}
      <LoadState state={mail}>
        {(data) => {
          const customer = data.mailingCustomer
          const stopped = customer && ['handmatig', 'afgemeld', 'klacht'].includes(customer.stopReason)
          return (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="grid min-w-0 content-start gap-6">
                <Panel>
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight">{data.subject}</h2>
                    <span className="flex flex-wrap gap-1">
                      <SentStatusBadge status={data.status} label={data.statusLabel} />
                      {data.redirected && <TestBadge />}
                    </span>
                  </div>
                  <dl className="grid gap-2">
                    <Row label="Van">{data.sender}</Row>
                    <Row label="Aan">
                      {data.recipientName ? `${data.recipientName} <${data.recipientEmail}>` : data.recipientEmail}
                    </Row>
                    {data.replyTo && <Row label="Antwoord naar">{data.replyTo}</Row>}
                    <Row label="Datum">{when(data.sentAt)}</Row>
                    <Row label="Soort">{data.kindLabel}</Row>
                    {data.attachments.length > 0 && <Row label="Bijlage">{data.attachments.join(', ')}</Row>}
                    {data.error && <Row label="Fout">{data.error}</Row>}
                  </dl>
                  {data.redirected && (
                    <p className="mt-4 rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm text-flare-900">
                      Testomgeving: deze mail ging niet naar de klant maar naar het beheeradres, met [TEST] in het onderwerp.
                    </p>
                  )}
                  {data.rebuilt && (
                    <p className="mt-4 rounded-xl border border-ink-200 bg-ink-50 p-3 text-sm text-ink-700">
                      Verstuurd voordat Verzonden bestond. De mail is opnieuw opgebouwd uit de bewaarde tekst, met dezelfde opmaak als bij het versturen.
                    </p>
                  )}
                </Panel>
                <Panel className="p-2 sm:p-3">
                  <iframe
                    title="Inhoud van de mail"
                    src={`/api/beheer/mailing/verzonden/${data.id}/html`}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    referrerPolicy="no-referrer"
                    className="h-[70vh] min-h-[28rem] w-full rounded-xl border border-ink-100 bg-white"
                  />
                </Panel>
                <details className="min-w-0 rounded-2xl border border-ink-100 bg-white p-4 shadow-base">
                  <summary className="cursor-pointer text-sm font-semibold text-ink-900">Tekstversie</summary>
                  <pre className="mt-3 whitespace-pre-wrap font-body text-sm text-ink-800 [overflow-wrap:anywhere]">{data.text}</pre>
                </details>
              </div>

              <Panel className="grid content-start gap-2">
                <h2 className="mb-2 text-lg font-semibold">Klant</h2>
                {customer && (
                  <Link to={`/beheer/mailing/klanten/${customer.id}`} className={buttonClasses({ variant: 'secondary', fullWidth: true })}>
                    Naar klant
                  </Link>
                )}
                {data.bookingId && (
                  <Link to={`/beheer/boekingen/${data.bookingId}`} className={buttonClasses({ variant: 'secondary', fullWidth: true })}>
                    Naar boeking
                  </Link>
                )}
                {customer && !stopped && !customer.deleted && (
                  <ActionButton variant="secondary" fullWidth disabled={busy} onClick={() => stopInvitations(customer.id)}>
                    Stop uitnodigingen
                  </ActionButton>
                )}
                {stopped && (
                  <p className="text-sm font-medium text-red-800" data-testid="gestopt-label">
                    Uitnodigingen gestopt
                    {customer.stoppedAt ? ` op ${formatDateMedium(todayInAmsterdam(new Date(customer.stoppedAt)))}` : ''}, {STOPPED_BY[customer.stopReason]}
                  </p>
                )}
                {!customer && !data.bookingId && <p className="text-sm text-ink-600">Deze klant staat niet meer in het dashboard.</p>}
                {!customer && data.bookingId && <p className="text-sm text-ink-600">Deze klant staat niet in de mailinglijst.</p>}
              </Panel>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default SentMailDetail
