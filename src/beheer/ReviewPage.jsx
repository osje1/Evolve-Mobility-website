import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton, { buttonClasses } from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, CopyButton, LoadState, MailFailedBadge, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { formatDateLong } from '../../shared/time.js'
import { VehicleInfo, customerVehicle } from './VehicleInfo.jsx'

function BookingCard({ booking, onApprove, onReject, busy }) {
  return (
    <li className="rounded-2xl border border-ink-200 bg-white p-4 shadow-base sm:p-5" aria-label={`Boeking ${booking.licensePlateFormatted}`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="font-heading text-3xl font-semibold tracking-wider text-ink-950">{booking.licensePlateFormatted}</p>
          <p className="mt-1 text-lg font-medium text-ink-950">
            {booking.firstName} {booking.lastName}
          </p>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-ink-700 sm:grid-cols-2">
            <div>
              <dt className="sr-only">Dealer</dt>
              <dd>{booking.dealer.name}</dd>
            </div>
            <div>
              <dt className="sr-only">Auto</dt>
              <dd>
                <VehicleInfo vehicle={booking.vehicle} fallback={customerVehicle(booking)} compact />
              </dd>
            </div>
            <div>
              <dt className="sr-only">Datum en tijd</dt>
              <dd className="first-letter:uppercase">
                {formatDateLong(booking.date)}, {booking.startTime} tot {booking.endTime}
              </dd>
            </div>
            <div>
              <dt className="sr-only">Vestiging</dt>
              <dd>{booking.location.name}</dd>
            </div>
          </dl>
          {booking.mailing && (
            <p className="mt-2 text-sm" data-testid="mailinglijst">
              {booking.mailing.found ? (
                <span className={booking.mailing.nameMatches ? 'text-emerald-800' : 'text-flare-800'}>
                  Staat in lijst: {booking.mailing.name || 'zonder naam'}
                  {booking.mailing.list ? ` (${booking.mailing.list})` : ''}
                  {booking.mailing.by === 'email' ? ', gevonden op e-mailadres' : ''}. {booking.mailing.nameMatches ? 'Naam komt overeen.' : 'Naam wijkt af.'}
                </span>
              ) : (
                <span className="text-ink-600">Niet in de mailinglijst.</span>
              )}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {booking.mailFailed && <MailFailedBadge />}
            <Link to={`/beheer/boekingen/${booking.id}`} className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
              Details
            </Link>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
          <ActionButton onClick={() => onApprove(booking)} disabled={busy} className="whitespace-nowrap !px-4 sm:min-w-40 sm:!px-7">
            Kenteken klopt
          </ActionButton>
          <ActionButton variant="secondary" onClick={() => onReject(booking)} disabled={busy} className="whitespace-nowrap !px-4 sm:!px-7">
            Afwijzen
          </ActionButton>
        </div>
      </div>
    </li>
  )
}

function ReviewPage() {
  const review = useAdminData('/te-controleren')
  const [flash, showFlash] = useFlash()
  const [busyId, setBusyId] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const [explanation, setExplanation] = useState('')
  const dialogRef = useRef(null)
  const listRef = useRef(null)

  // Removes a handled booking without reloading, then moves focus to the next one.
  function removeBooking(id) {
    const data = review.data
    const groups = data.groups
      .map((group) => ({ ...group, bookings: group.bookings.filter((booking) => booking.id !== id) }))
      .filter((group) => group.bookings.length > 0)
    review.setData({ total: data.total - 1, groups })
    requestAnimationFrame(() => {
      const next = listRef.current?.querySelector('li button')
      if (next) next.focus()
    })
  }

  async function approve(booking) {
    setBusyId(booking.id)
    try {
      await adminApi(`/boekingen/${booking.id}/goedkeuren`, { method: 'POST', body: {} })
      showFlash(`Goedgekeurd: ${booking.licensePlateFormatted}`)
      removeBooking(booking.id)
    } catch (error) {
      showFlash(errorMessage(error), 'error')
      review.reload()
    } finally {
      setBusyId(null)
    }
  }

  function askReject(booking) {
    setRejecting(booking)
    setExplanation('')
    dialogRef.current?.open()
  }

  async function reject() {
    const booking = rejecting
    setBusyId(booking.id)
    try {
      const result = await adminApi(`/boekingen/${booking.id}/afwijzen`, { method: 'POST', body: { toelichting: explanation } })
      dialogRef.current?.close()
      showFlash(
        result.mail?.ok
          ? `Afgewezen: ${booking.licensePlateFormatted}. De klant heeft een mail gekregen.`
          : `Afgewezen: ${booking.licensePlateFormatted}. Let op: de mail aan de klant is niet verzonden, verstuur hem opnieuw via de details.`,
        result.mail?.ok ? 'success' : 'error',
      )
      removeBooking(booking.id)
    } catch (error) {
      dialogRef.current?.close()
      showFlash(errorMessage(error), 'error')
      review.reload()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <PageHeader title="Te controleren" />
      {flash}
      <LoadState state={review}>
        {(data) => (
          <>
            <p className="mb-6 text-lg text-ink-700">
              <span className="font-heading text-4xl font-semibold text-ink-950" data-testid="te-controleren-aantal">
                {data.total}
              </span>{' '}
              {data.total === 1 ? 'boeking' : 'boekingen'} om te controleren
            </p>
            {data.total === 0 ? (
              <Panel>
                <p className="text-ink-700">Alles is gecontroleerd. Nieuwe boekingen verschijnen hier vanzelf.</p>
              </Panel>
            ) : (
              <div ref={listRef} className="grid gap-8">
                {data.groups.map((group) => {
                  const plates = group.bookings.map((booking) => booking.licensePlateFormatted).join('\n')
                  return (
                    <section key={group.dealer.id} aria-labelledby={`dealer-${group.dealer.id}`}>
                      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <h2 id={`dealer-${group.dealer.id}`} className="text-xl font-semibold">
                          {group.dealer.name} <span className="font-normal text-ink-500">({group.bookings.length})</span>
                        </h2>
                        <div className="flex flex-wrap gap-2">
                          <CopyButton text={plates} label="Kopieer kentekens" copiedLabel="Kentekens gekopieerd" />
                          <a
                            href={`/api/beheer/export.csv?dealer=${group.dealer.id}&status=te_controleren`}
                            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                            download
                          >
                            CSV
                          </a>
                        </div>
                      </div>
                      <ul className="grid gap-3">
                        {group.bookings.map((booking) => (
                          <BookingCard key={booking.id} booking={booking} onApprove={approve} onReject={askReject} busy={busyId === booking.id} />
                        ))}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}
          </>
        )}
      </LoadState>

      <ConfirmDialog
        ref={dialogRef}
        title="Boeking afwijzen"
        confirmLabel="Afwijzen en klant mailen"
        confirmVariant="danger"
        busy={busyId !== null}
        onConfirm={reject}
      >
        {rejecting && (
          <p className="text-ink-700">
            Het kenteken <strong>{rejecting.licensePlateFormatted}</strong> van {rejecting.firstName} {rejecting.lastName} wordt afgewezen. Het tijdslot komt
            weer vrij en de klant krijgt een mail.
          </p>
        )}
        <label className="grid gap-1.5 text-sm font-medium text-ink-700">
          Toelichting voor de klant (optioneel)
          <textarea rows={3} value={explanation} onChange={(event) => setExplanation(event.target.value)} className={inputClass} maxLength={1000} />
        </label>
      </ConfirmDialog>
    </div>
  )
}

export default ReviewPage
