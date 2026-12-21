import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, LoadState, Panel, StatusBadge, useAdminData, useFlash } from '../ui.jsx'
import { MAILING_STEP_LABELS } from '../../../shared/config.js'
import { formatDateLong } from '../../../shared/time.js'
import CustomerForm, { RdwLine } from './CustomerForm.jsx'
import MailingStatusBadge from './MailingStatusBadge.jsx'
import ResumeDialog, { resumeResultText } from './ResumeDialog.jsx'
import { when } from './format.js'
import { formatDateMedium, todayInAmsterdam } from '../../../shared/time.js'

const SEND_STATUS = {
  bezig: 'Wordt verstuurd',
  verzonden: 'Verstuurd',
  mislukt: 'Mislukt',
  onbekend: 'Onbekend, telt als verstuurd',
}

const STOP_TEXTS = {
  handmatig: 'Handmatig gestopt door u',
  afgemeld: 'Afgemeld via de link in de mail, door de klant zelf',
  klacht: 'Als spam gemeld door de klant, telt als afmelding',
  onbruikbaar: 'E-mailadres onbruikbaar',
}

function stopLine(data) {
  const text = STOP_TEXTS[data.stopReason] ?? data.stopReason
  return data.stoppedAt ? `${text}, op ${formatDateMedium(todayInAmsterdam(new Date(data.stoppedAt)))}` : text
}

function Row({ label, children }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-ink-500">{label}</dt>
      <dd className="min-w-0 break-words text-ink-900">{children}</dd>
    </div>
  )
}

// One customer: details, RDW, next planned mail, the timeline of mails and matching bookings.
function CustomerDetail({ overview, onChange }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const customer = useAdminData(`/mailing/klanten/${id}`)
  const [flash, showFlash] = useFlash()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleteRef = useRef(null)
  const resumeRef = useRef(null)

  async function action(path, success) {
    setBusy(true)
    try {
      const result = await adminApi(`/mailing/klanten/${id}/${path}`, { method: 'POST', body: {} })
      customer.setData(result)
      showFlash(success)
      onChange()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await adminApi(`/mailing/klanten/${id}`, { method: 'DELETE' })
      onChange()
      navigate('/beheer/mailing/klanten', { replace: true })
    } catch (error) {
      deleteRef.current?.close()
      showFlash(errorMessage(error), 'error')
      setBusy(false)
    }
  }

  async function restore() {
    setBusy(true)
    try {
      await adminApi('/mailing/verwijderd/terugzetten', { method: 'POST', body: { ids: [Number(id)] } })
      onChange()
      navigate('/beheer/mailing/klanten', { replace: true })
    } catch (error) {
      showFlash(errorMessage(error), 'error')
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="mb-4">
        <Link to="/beheer/mailing/klanten" className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Terug naar klanten
        </Link>
      </p>
      {flash}
      <LoadState state={customer}>
        {(data) => {
          const stopped = Boolean(data.stopReason)
          const canStop = !stopped || data.stopReason === 'onbruikbaar'
          // Also after an unsubscribe, but then only after a warning and a confirmation (ResumeDialog).
          const canResume = (stopped || data.unsubscribedAddress) && !data.deletedAt
          return (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="grid content-start gap-6">
                <Panel>
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-semibold tracking-tight">{data.name || 'Geen naam'}</h2>
                      <p className="text-sm text-ink-600">{data.email}</p>
                    </div>
                    <MailingStatusBadge status={data.status} bookedBy={data.bookedBy} />
                  </div>
                  {editing ? (
                    <CustomerForm
                      overview={overview}
                      initial={data}
                      onCancel={() => setEditing(false)}
                      onSaved={(result) => {
                        customer.setData(result.customer)
                        setEditing(false)
                        showFlash(['Opgeslagen.', ...result.warnings].join(' '), result.warnings.length ? 'error' : 'success')
                        onChange()
                      }}
                    />
                  ) : (
                    <dl className="grid gap-3">
                      <Row label="Kenteken">
                        <span className="font-heading font-semibold tracking-wider">{data.licensePlateFormatted}</span>
                      </Row>
                      <Row label="RDW">
                        {data.rdw.status ? <RdwLine rdw={data.rdw} /> : <span className="text-ink-500">Nog niet opgehaald</span>}
                      </Row>
                      <Row label="Dealer">{data.dealer.name}</Row>
                      <Row label="Merk">{data.brand.name}</Row>
                      <Row label="Lijst">{data.list || 'Zonder naam'}</Row>
                      <Row label="Toegevoegd">{when(data.createdAt)}</Row>
                      {stopped && <Row label="Gestopt">{stopLine(data)}</Row>}
                      <Row label="Volgende mail">
                        {data.status === 'ingepland'
                          ? 'Geen, de klant heeft een afspraak ingepland.'
                          : data.nextStep
                            ? `${MAILING_STEP_LABELS[data.nextStep]}, ${when(data.nextSendAt)} of bij de eerste ronde daarna`
                            : 'Geen'}
                      </Row>
                    </dl>
                  )}
                </Panel>

                <Panel>
                  <h2 className="mb-4 text-lg font-semibold">Tijdlijn</h2>
                  <ol className="grid gap-3 border-l-2 border-ink-100 pl-4">
                    <li>
                      <p className="text-sm text-ink-500">{when(data.createdAt)}</p>
                      <p className="text-ink-900">Toegevoegd{data.list ? ` aan lijst ${data.list}` : ''}</p>
                    </li>
                    {data.sends.map((send) => (
                      <li key={send.id}>
                        <p className="text-sm text-ink-500">{when(send.sentAt ?? send.claimedAt)}</p>
                        <p className="text-ink-900">
                          {send.stepLabel}: {SEND_STATUS[send.status] ?? send.status}
                          {send.redirected ? ' (testomgeving, naar het beheeradres)' : ''}
                        </p>
                        {send.subject && <p className="text-sm text-ink-600">{send.subject}</p>}
                        {send.error && send.status === 'mislukt' && <p className="text-sm text-red-700">{send.error}</p>}
                      </li>
                    ))}
                    {data.nextStep && data.status !== 'ingepland' && (
                      <li>
                        <p className="text-sm text-ink-500">{when(data.nextSendAt)}</p>
                        <p className="text-ink-600">Gepland: {MAILING_STEP_LABELS[data.nextStep]}</p>
                      </li>
                    )}
                  </ol>
                </Panel>

                {data.bookings.length > 0 && (
                  <Panel>
                    <h2 className="mb-4 text-lg font-semibold">Afspraken bij deze dealer</h2>
                    <ul className="grid gap-2">
                      {data.bookings.map((booking) => (
                        <li key={booking.id}>
                          <Link
                            to={`/beheer/boekingen/${booking.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-100 px-3 py-2 hover:border-flare-500"
                          >
                            <span>
                              {formatDateLong(booking.date)} om {booking.startTime}
                              <span className="block text-sm text-ink-600">{booking.samePlate ? 'Zelfde kenteken' : 'Alleen zelfde e-mailadres'}</span>
                            </span>
                            <StatusBadge status={booking.status} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>

              <Panel className="grid content-start gap-2">
                <h2 className="mb-2 text-lg font-semibold">Acties</h2>
                {!editing && (
                  <ActionButton variant="secondary" fullWidth onClick={() => setEditing(true)}>
                    Bewerken
                  </ActionButton>
                )}
                {canStop && (
                  <ActionButton
                    variant="secondary"
                    fullWidth
                    disabled={busy}
                    onClick={() => action('stoppen', 'Uitnodigingen gestopt. Deze klant krijgt geen uitnodiging of herinnering meer.')}
                  >
                    Stop uitnodigingen
                  </ActionButton>
                )}
                {canResume && (
                  <ActionButton variant="secondary" fullWidth disabled={busy} onClick={() => resumeRef.current?.open()}>
                    Hervat uitnodigingen
                  </ActionButton>
                )}
                <ResumeDialog
                  ref={resumeRef}
                  selection={{ ids: [Number(id)] }}
                  onDone={async (result) => {
                    showFlash(resumeResultText(result))
                    await customer.reload()
                    onChange()
                  }}
                />
                <ActionButton variant="secondary" fullWidth disabled={busy} onClick={() => action('rdw', 'RDW gegevens bijgewerkt.')}>
                  RDW opnieuw ophalen
                </ActionButton>
                {data.deletedAt ? (
                  <>
                    <p className="text-sm font-medium text-flare-800">Deze klant staat onder Recent verwijderd en krijgt geen mail.</p>
                    <ActionButton variant="secondary" fullWidth disabled={busy} onClick={restore}>
                      Terugzetten
                    </ActionButton>
                  </>
                ) : (
                  <ActionButton variant="danger" fullWidth disabled={busy} onClick={() => deleteRef.current?.open()}>
                    Klant verwijderen
                  </ActionButton>
                )}
                <ConfirmDialog ref={deleteRef} title="Klant verwijderen?" confirmLabel="Verwijderen" confirmVariant="danger" onConfirm={remove} busy={busy}>
                  <p>
                    {data.name || data.licensePlateFormatted} gaat naar Recent verwijderd en krijgt geen mail meer. Terugzetten kan daar 30 dagen, daarna wordt de klant met
                    de verzendgeschiedenis definitief verwijderd. Een afmelding blijft altijd bewaard.
                  </p>
                </ConfirmDialog>
              </Panel>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default CustomerDetail
