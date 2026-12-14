import { useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, LoadState, MAIL_LABELS, MailFailedBadge, PageHeader, Panel, StatusBadge, inputClass, useAdminData, useFlash } from './ui.jsx'
import { formatDateLong, formatInstant } from '../../shared/time.js'
import { VehicleInfo } from './VehicleInfo.jsx'

const EVENT_LABELS = {
  aangemaakt: 'Geboekt door de klant',
  goedgekeurd: 'Kenteken goedgekeurd',
  afgewezen: 'Afgewezen',
  geannuleerd: 'Geannuleerd',
  notitie_gewijzigd: 'Interne notitie gewijzigd',
  geanonimiseerd: 'Persoonsgegevens opgeruimd',
}
const ACTOR_LABELS = { klant: 'klant', beheerder: 'beheer', systeem: 'systeem' }

function eventLabel(event) {
  if (event.type === 'mail_verzonden') return `Mail verzonden: ${MAIL_LABELS[event.details?.mail] ?? event.details?.mail}`
  if (event.type === 'goedgekeurd' && event.details?.reden === 'kenteken_in_mailinglijst') return 'Automatisch goedgekeurd: kenteken staat in de mailinglijst'
  if (event.type === 'mail_mislukt') return `Mail niet verzonden: ${MAIL_LABELS[event.details?.mail] ?? event.details?.mail}`
  return EVENT_LABELS[event.type] ?? event.type
}

// Which mails can be (re)sent in which status.
const RESENDABLE = {
  te_controleren: ['bevestiging_klant', 'melding_beheer'],
  goedgekeurd: ['bevestiging_klant', 'melding_beheer'],
  afgewezen: ['afwijzing', 'melding_beheer'],
  geannuleerd: ['annulering', 'melding_beheer'],
}

function Row({ label, children }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-ink-500">{label}</dt>
      <dd className="text-ink-950">{children}</dd>
    </div>
  )
}

function BookingDetailPage() {
  const { id } = useParams()
  const detail = useAdminData(`/boekingen/${id}`)
  // Opened from the day view or the Agenda panel: the back link returns there with the same location unfolded.
  const routeState = useLocation().state
  const fromDay =
    typeof routeState?.back === 'string' && /^\/beheer\/(dag\/|agenda\?dag=)\d{4}-\d{2}-\d{2}$/.test(routeState.back) ? { path: routeState.back, open: routeState.open } : null
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState(null)
  const [explanation, setExplanation] = useState('')
  const [note, setNote] = useState(null)
  const dialogRef = useRef(null)

  async function run(path, body, success) {
    setBusy(true)
    try {
      const result = await adminApi(`/boekingen/${id}${path}`, { method: 'POST', body })
      detail.setData(result.booking)
      setNote(null)
      const mailFailed = result.mail && !result.mail.ok
      showFlash(mailFailed ? `${success} Let op: de mail is niet verzonden.` : success, mailFailed ? 'error' : 'success')
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
      dialogRef.current?.close()
    }
  }

  function ask(kind) {
    setAction(kind)
    setExplanation('')
    dialogRef.current?.open()
  }

  async function resend(type) {
    setBusy(true)
    try {
      const result = await adminApi(`/boekingen/${id}/mail-opnieuw`, { method: 'POST', body: { type } })
      detail.setData(result.booking)
      showFlash(result.ok ? `${MAIL_LABELS[type]} is verzonden.` : `${MAIL_LABELS[type]} kon opnieuw niet worden verzonden.`, result.ok ? 'success' : 'error')
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function refreshVehicle() {
    setBusy(true)
    try {
      const result = await adminApi(`/boekingen/${id}/rdw`, { method: 'POST', body: {} })
      detail.setData(result)
      showFlash(result.vehicle?.status === 'gevonden' ? 'Gegevens opgehaald bij de RDW.' : 'De RDW gaf geen gegevens voor dit kenteken.', result.vehicle?.status === 'gevonden' ? 'success' : 'error')
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function saveNote(booking) {
    setBusy(true)
    try {
      const result = await adminApi(`/boekingen/${id}`, { method: 'PATCH', body: { interneNotitie: note ?? booking.internalNote ?? '' } })
      detail.setData(result)
      setNote(null)
      showFlash('Notitie opgeslagen.')
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {fromDay ? (
        <Link to={fromDay.path} state={{ open: fromDay.open }} className="mb-4 inline-block text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Terug naar de dag
        </Link>
      ) : (
        <Link to="/beheer/boekingen" className="mb-4 inline-block text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Naar alle boekingen
        </Link>
      )}
      <LoadState state={detail}>
        {(booking) => {
          const anonymized = Boolean(booking.anonymizedAt)
          // The actions appear right below the appointment on phones and in the side column on wide screens.
          const actionsPanel = (className) => (
<Panel className={className}>
                    <h2 className="mb-4 text-lg font-semibold">Acties</h2>
                    <div className="grid gap-2">
                      {booking.status === 'te_controleren' && (
                        <>
                          <ActionButton fullWidth disabled={busy} onClick={() => run('/goedkeuren', {}, 'Boeking goedgekeurd.')}>
                            Kenteken klopt
                          </ActionButton>
                          <ActionButton fullWidth variant="secondary" disabled={busy} onClick={() => ask('afwijzen')}>
                            Afwijzen
                          </ActionButton>
                        </>
                      )}
                      {['te_controleren', 'goedgekeurd'].includes(booking.status) && (
                        <ActionButton fullWidth variant="secondary" disabled={busy} onClick={() => ask('annuleren')}>
                          Annuleren
                        </ActionButton>
                      )}
                      {['afgewezen', 'geannuleerd'].includes(booking.status) && <p className="text-sm text-ink-600">Deze boeking is afgerond. Het tijdslot is vrij.</p>}
                    </div>
                  </Panel>
          )
          return (
            <>
              <PageHeader title={anonymized ? `Boeking ${booking.id}` : booking.licensePlateFormatted}>
                <StatusBadge status={booking.status} />
                {booking.mailFailed && <MailFailedBadge />}
              </PageHeader>
              {flash}
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="grid gap-6">
                  <Panel>
                    <h2 className="mb-4 text-lg font-semibold">Afspraak</h2>
                    <dl className="grid gap-3">
                      <Row label="Datum">
                        <span className="first-letter:uppercase">{formatDateLong(booking.date)}</span>{' '}
                        <Link to={`/beheer/dagplanning/${booking.date}`} className="ml-2 text-sm font-semibold text-flare-700 underline underline-offset-4">
                          Dagplanning
                        </Link>
                      </Row>
                      <Row label="Tijd">
                        {booking.startTime} tot {booking.endTime}
                      </Row>
                      <Row label="Dealer">{booking.dealer.name}</Row>
                      <Row label="Vestiging">
                        {booking.location.name}, {booking.location.street}, {booking.location.postalCode} {booking.location.city}
                      </Row>
                      <Row label="Auto volgens RDW">
                        <span className="grid gap-1">
                          <VehicleInfo vehicle={booking.vehicle} />
                          {!anonymized && (
                            <button
                              type="button"
                              onClick={refreshVehicle}
                              disabled={busy}
                              className="w-fit text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800 disabled:opacity-60"
                            >
                              Opnieuw ophalen bij RDW
                            </button>
                          )}
                        </span>
                      </Row>
                      <Row label="Ingevuld door klant">{[booking.brand, booking.model].filter(Boolean).join(' ') || 'Niets ingevuld'}</Row>
                      {booking.reason && <Row label="Toelichting">{booking.reason}</Row>}
                    </dl>
                  </Panel>
                  {actionsPanel('lg:hidden')}
                  <Panel>
                    <h2 className="mb-4 text-lg font-semibold">Klant</h2>
                    {anonymized ? (
                      <p className="text-ink-700">De persoonsgegevens van deze boeking zijn opgeruimd op {formatInstant(booking.anonymizedAt)}.</p>
                    ) : (
                      <dl className="grid gap-3">
                        <Row label="Naam">
                          {booking.firstName} {booking.lastName}
                        </Row>
                        <Row label="Kenteken">
                          <span className="font-heading font-semibold tracking-wider">{booking.licensePlateFormatted}</span>
                        </Row>
                        <Row label="Adres">
                          {booking.street}, {booking.postalCode} {booking.city}
                        </Row>
                        <Row label="E-mail">
                          <a href={`mailto:${booking.email}`} className="text-flare-700 underline underline-offset-4">
                            {booking.email}
                          </a>
                        </Row>
                        <Row label="Mobiel">
                          <a href={`tel:${booking.mobile}`} className="text-flare-700 underline underline-offset-4">
                            {booking.mobileFormatted}
                          </a>
                        </Row>
                        <Row label="Opmerking klant">
                          <span className="whitespace-pre-line">{booking.customerNote ?? 'Geen'}</span>
                        </Row>
                      </dl>
                    )}
                  </Panel>
                  {!anonymized && (
                    <Panel>
                      <label className="grid gap-2">
                        <span className="text-lg font-semibold">Interne notitie</span>
                        <span className="text-sm text-ink-500">Alleen zichtbaar voor u.</span>
                        <textarea rows={3} className={inputClass} value={note ?? booking.internalNote ?? ''} onChange={(event) => setNote(event.target.value)} maxLength={2000} />
                      </label>
                      <ActionButton size="sm" variant="secondary" className="mt-3" onClick={() => saveNote(booking)} disabled={busy || note === null}>
                        Notitie opslaan
                      </ActionButton>
                    </Panel>
                  )}
                </div>

                <div className="grid content-start gap-6">
                  {actionsPanel('hidden lg:block')}
                  <Panel>
                    <h2 className="mb-4 text-lg font-semibold">Mails</h2>
                    {booking.mails.length === 0 ? (
                      <p className="text-sm text-ink-600">Nog geen mails verstuurd.</p>
                    ) : (
                      <ul className="grid gap-3">
                        {booking.mails.map((mail) => (
                          <li key={mail.type} className="text-sm">
                            <p className="font-medium text-ink-950">{MAIL_LABELS[mail.type]}</p>
                            <p className={mail.status === 'mislukt' ? 'font-semibold text-red-700' : 'text-ink-600'}>
                              {mail.status === 'mislukt' ? 'Mail niet verzonden' : `Verzonden ${formatInstant(mail.sentAt)}`}
                              {mail.attempts > 1 ? ` (${mail.attempts} pogingen)` : ''}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!anonymized && (
                      <div className="mt-4 grid gap-2">
                        {RESENDABLE[booking.status].map((type) => (
                          <ActionButton key={type} size="sm" variant="secondary" fullWidth disabled={busy} onClick={() => resend(type)}>
                            {booking.mails.some((mail) => mail.type === type) ? 'Opnieuw versturen' : 'Versturen'}: {MAIL_LABELS[type].toLowerCase()}
                          </ActionButton>
                        ))}
                      </div>
                    )}
                  </Panel>
                  <Panel>
                    <h2 className="mb-4 text-lg font-semibold">Geschiedenis</h2>
                    <ol className="grid gap-3 text-sm">
                      {booking.events.map((event, index) => (
                        <li key={index}>
                          <p className="font-medium text-ink-950">{eventLabel(event)}</p>
                          <p className="text-ink-500">
                            {formatInstant(event.occurredAt)}, door {ACTOR_LABELS[event.actor]}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </Panel>
                </div>
              </div>

              <ConfirmDialog
                ref={dialogRef}
                title={action === 'afwijzen' ? 'Boeking afwijzen' : 'Boeking annuleren'}
                confirmLabel={action === 'afwijzen' ? 'Afwijzen en klant mailen' : 'Annuleren en klant mailen'}
                confirmVariant="danger"
                busy={busy}
                onConfirm={() =>
                  action === 'afwijzen'
                    ? run('/afwijzen', { toelichting: explanation }, 'Boeking afgewezen.')
                    : run('/annuleren', { toelichting: explanation }, 'Boeking geannuleerd.')
                }
              >
                <p className="text-ink-700">Het tijdslot komt weer vrij en de klant krijgt een mail.</p>
                <label className="grid gap-1.5 text-sm font-medium text-ink-700">
                  Toelichting voor de klant (optioneel)
                  <textarea rows={3} value={explanation} onChange={(event) => setExplanation(event.target.value)} className={inputClass} maxLength={1000} />
                </label>
              </ConfirmDialog>
            </>
          )
        }}
      </LoadState>
    </div>
  )
}

export default BookingDetailPage
