import { useId, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi } from '../adminApi.js'
import { ConfirmDialog, inputClass } from '../ui.jsx'

const count = (n, one, more) => `${n} ${n === 1 ? one : more}`

// The message after cancelling: what happened and who got a mail. Failed mails are named with where to
// send them again.
function resultMessage(dealer, data) {
  const { bookings, people } = data.cancelled
  const { customers, contractors } = data.delivery
  if (bookings === 0 && people === 0) return { text: `${dealer} is van deze dag gehaald.`, tone: 'success' }
  const parts = [`Dag bij ${dealer} geannuleerd.`]
  const mailed = []
  if (customers.sent > 0) mailed.push(count(customers.sent, 'klant', 'klanten'))
  if (people > 0 && contractors.failed === 0) mailed.push(count(people, 'opdrachtnemer', 'opdrachtnemers'))
  const single = mailed.length === 1 && customers.sent + (contractors.failed === 0 ? people : 0) === 1
  if (mailed.length > 0) parts.push(`${mailed.join(' en ')} ${single ? 'heeft' : 'hebben'} een mail gekregen.`)
  if (customers.failed > 0) parts.push(`${count(customers.failed, 'klantmail is', 'klantmails zijn')} niet verstuurd; open de boeking onder Boekingen om de mail opnieuw te versturen.`)
  if (contractors.failed > 0) parts.push(`${count(contractors.failed, 'bericht aan een opdrachtnemer is', 'berichten aan opdrachtnemers zijn')} niet verstuurd; zie de melding op Home. Het systeem probeert het opnieuw.`)
  return { text: parts.join(' '), tone: customers.failed > 0 || contractors.failed > 0 ? 'error' : 'success' }
}

// Cancels a dealer on a day, or takes away a dealer that was added by mistake. The dialog says exactly who
// gets a mail before anything happens.
export function CancelLocation({ location, date, act, busy }) {
  const dialogRef = useRef(null)
  const noteId = useId()
  const [note, setNote] = useState('')
  const dealer = location.dealer.name
  const customers = location.customers
  const contractors = location.people.filter((person) => person.status === 'bevestigd' && !person.owner)
  const ownerConfirmed = location.people.some((person) => person.status === 'bevestigd' && person.owner)
  const concepts = location.people.filter((person) => person.status !== 'bevestigd')
  const cancelsSomething = customers.length > 0 || contractors.length > 0 || ownerConfirmed

  async function submit() {
    dialogRef.current?.close()
    const done = await act(
      () => adminApi(`/dag/${date}/locaties/${location.location.id}/annuleren`, { method: 'POST', body: { toelichting: note } }),
      (data) => resultMessage(dealer, data),
    )
    if (done) setNote('')
  }

  return (
    <>
      <ActionButton size="sm" variant={cancelsSomething ? 'danger' : 'ghost'} onClick={() => dialogRef.current?.open()}>
        {cancelsSomething ? `Dag bij ${dealer} annuleren` : 'Dealer weghalen'}
      </ActionButton>
      <ConfirmDialog
        ref={dialogRef}
        title={cancelsSomething ? `Dag bij ${dealer} annuleren?` : `${dealer} van deze dag weghalen?`}
        confirmLabel={cancelsSomething ? 'Dag annuleren' : 'Weghalen'}
        confirmVariant="danger"
        busy={busy}
        onConfirm={submit}
      >
        <div className="grid gap-3 text-sm text-ink-700">
          {customers.length > 0 && (
            <div className="grid gap-1">
              <p>
                {customers.length === 1 ? 'Deze klant krijgt' : `Deze ${customers.length} klanten krijgen`} een mail dat de training is geannuleerd:
              </p>
              <ul className="list-disc pl-5" aria-label="Klanten die een mail krijgen">
                {customers.map((customer) => (
                  <li key={customer.id}>
                    {customer.startTime} {customer.firstName} {customer.lastName}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {contractors.map((person) => (
            <p key={person.planningId}>{person.name} krijgt een mail dat de dag niet doorgaat; de afspraak verdwijnt uit de agenda.</p>
          ))}
          {ownerConfirmed && <p>U staat hier zelf ingepland; dat vervalt.</p>}
          {concepts.length > 0 && <p>Nog niet bevestigd: {concepts.map((person) => person.name).join(', ')}. Dat vervalt zonder bericht.</p>}
          <p>Klanten van {dealer} kunnen deze datum daarna niet meer kiezen.</p>
          {customers.length === 0 && contractors.length === 0 && <p>Er gaat geen mail uit.</p>}
          {customers.length > 0 && (
            <div className="grid gap-1">
              <label htmlFor={noteId} className="font-medium text-ink-900">
                Toelichting voor de klanten (optioneel)
              </label>
              <textarea id={noteId} rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
              <p className="text-xs text-ink-600">Deze tekst komt in de annuleringsmail.</p>
            </div>
          )}
        </div>
      </ConfirmDialog>
    </>
  )
}
