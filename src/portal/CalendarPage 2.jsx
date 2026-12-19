import { useEffect, useRef, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { formatInstant } from '../../shared/time.js'
import { errorMessage, portalApi } from './portalApi.js'
import { disablePush, enablePush, pushState } from './pushClient.js'
import { CopyText, Skeleton } from './ui.jsx'
import { usePortalData } from './usePortalData.js'

function Steps({ items }) {
  return (
    <ol className="grid list-decimal gap-1 pl-5 text-sm leading-relaxed text-ink-700">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  )
}

function Option({ title, intro, steps, children }) {
  return (
    <Card className="grid gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {intro && <p className="text-sm text-ink-600">{intro}</p>}
      <Steps items={steps} />
      <div className="flex flex-wrap gap-2">{children}</div>
    </Card>
  )
}

const PUSH_TEXT = {
  installeren: 'Op een iPhone of iPad werken meldingen alleen vanuit de app op je beginscherm. Zet de portal eerst op je beginscherm en open hem daar.',
  geweigerd: 'Meldingen zijn uitgezet in de instellingen van je telefoon. Zet ze daar aan voor Evolve Trainer.',
  niet: 'Deze browser kan geen meldingen tonen. De mail en je agenda houden je op de hoogte.',
}

function PushCard({ push, highlight }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    let active = true
    pushState()
      .then((value) => active && setState(value))
      .catch(() => active && setState('niet'))
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  async function toggle(on) {
    setBusy(true)
    setError(null)
    try {
      setState(on ? await enablePush(push.publicKey) : await disablePush())
    } catch (caught) {
      setError(errorMessage(caught, 'Meldingen aanzetten lukte niet. Probeer het later opnieuw.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={ref}>
    <Card as="section" className={`grid gap-3 ${highlight ? 'ring-2 ring-flare-500' : ''}`} aria-labelledby="meldingen-titel">
      <h2 id="meldingen-titel" className="text-lg font-semibold">
        Meldingen op deze telefoon
      </h2>
      <p className="text-sm leading-relaxed text-ink-600">
        Een melding bij een nieuwe planning, een wijziging, een annulering, een aangepaste vergoeding en de avond voor je dag. Je krijgt deze ook altijd per mail.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {state === null && <p className="text-sm text-ink-500">Even kijken...</p>}
      {state === 'ready' && (
        <ActionButton onClick={() => toggle(true)} disabled={busy}>
          {busy ? 'Bezig...' : 'Meldingen aanzetten'}
        </ActionButton>
      )}
      {state === 'aan' && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-emerald-800">Meldingen staan aan.</p>
          <ActionButton variant="ghost" size="sm" onClick={() => toggle(false)} disabled={busy}>
            Uitzetten
          </ActionButton>
        </div>
      )}
      {PUSH_TEXT[state] && <p className="text-sm leading-relaxed text-ink-700">{PUSH_TEXT[state]}</p>}
    </Card>
    </div>
  )
}

// "Agenda koppelen": the personal calendar subscription, per calendar app with short steps, a renew button
// and, right after linking, the question to turn on push messages.
function CalendarPage() {
  const state = usePortalData('/agenda')
  const [links, setLinks] = useState(null)
  const [linked, setLinked] = useState(false)
  const [confirmRenew, setConfirmRenew] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [message, setMessage] = useState(null)
  const data = links ?? state.data

  async function renew() {
    setRenewing(true)
    setMessage(null)
    try {
      setLinks({ ...(await portalApi('/agenda/vernieuwen', { method: 'POST', body: {} })), push: data.push })
      setConfirmRenew(false)
      setMessage({ tone: 'success', text: 'Je hebt een nieuwe link. De oude werkt niet meer. Koppel je agenda hieronder opnieuw.' })
    } catch (error) {
      setMessage({ tone: 'error', text: errorMessage(error) })
    } finally {
      setRenewing(false)
    }
  }

  const afterLink = () => setLinked(true)

  return (
    <div className="grid grid-cols-1 gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Agenda koppelen</h1>
        <p className="mt-1 leading-relaxed text-ink-600">
          Je ingeplande dagen komen automatisch in je eigen agenda, met adres en tijden. Wijzigingen en annuleringen worden bijgewerkt, ook als je bent uitgelogd.
        </p>
      </header>
      {state.status === 'error' && !data && <Notice tone="error">{state.error}</Notice>}
      {!data && state.status !== 'error' && <Skeleton rows={3} />}
      {data && (
        <>
          <div aria-live="polite">{message && <Notice tone={message.tone}>{message.text}</Notice>}</div>
          {data.connected && (
            <Notice tone="success" title="Je agenda is gekoppeld">
              Je agenda heeft je planning voor het laatst opgehaald op {formatInstant(new Date(data.fetchedAt))}.
            </Notice>
          )}
          <Option
            title="Apple Agenda"
            intro="iPhone, iPad en Mac."
            steps={['Tik op de knop.', 'Kies Abonneer.', 'Tik op Voeg toe. Je dagen staan nu in je agenda.']}
          >
            <ActionButton href={data.apple} onClick={afterLink}>
              Koppel met Apple Agenda
            </ActionButton>
          </Option>
          <Option
            title="Google Agenda"
            intro="Werkt het makkelijkst op een computer. Daarna staat de agenda ook in Google Agenda op je telefoon."
            steps={['Tik op de knop en log in met je Google-account als dat gevraagd wordt.', 'Klik op Toevoegen.', 'Google ververst een gekoppelde agenda soms pas na een paar uur. Je krijgt wijzigingen daarom ook altijd per mail.']}
          >
            <ActionButton href={data.google} target="_blank" rel="noreferrer" onClick={afterLink}>
              Koppel met Google Agenda
            </ActionButton>
          </Option>
          <Option title="Outlook" steps={['Kies je soort Outlook-account.', 'Log in als dat gevraagd wordt.', 'Klik op Importeren of Toevoegen.']}>
            <ActionButton href={data.outlook} target="_blank" rel="noreferrer" onClick={afterLink}>
              Outlook.com
            </ActionButton>
            <ActionButton href={data.outlookWork} target="_blank" rel="noreferrer" variant="secondary" onClick={afterLink}>
              Outlook werk of school
            </ActionButton>
          </Option>
          <Card className="grid grid-cols-1 gap-3">
            <h2 className="text-lg font-semibold">Andere agenda</h2>
            <p className="text-sm text-ink-600">Kopieer de link en voeg hem in je agenda toe als agenda-abonnement (via internet of URL).</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl bg-ink-50 px-3 py-2.5 text-xs text-ink-800" data-testid="agendalink">
                {data.feed}
              </code>
              <span onClickCapture={afterLink}>
                <CopyText text={data.feed} label="Agendalink" />
              </span>
            </div>
            <p className="text-xs text-ink-500">Deel deze link met niemand: wie hem heeft, ziet je planning.</p>
          </Card>
          {data.push?.available && <PushCard push={data.push} highlight={linked} />}
          <Card className="grid gap-3">
            <h2 className="text-lg font-semibold">Nieuwe link maken</h2>
            <p className="text-sm text-ink-600">Heb je de link per ongeluk gedeeld? Maak een nieuwe. De oude link stopt dan direct met werken.</p>
            {confirmRenew ? (
              <div className="grid gap-3 rounded-2xl bg-flare-50 p-4">
                <p className="text-sm font-medium text-flare-900">Weet je het zeker? Je moet daarna je agenda opnieuw koppelen.</p>
                <div className="flex flex-wrap gap-2">
                  <ActionButton onClick={renew} disabled={renewing}>
                    {renewing ? 'Bezig...' : 'Ja, nieuwe link maken'}
                  </ActionButton>
                  <ActionButton variant="ghost" onClick={() => setConfirmRenew(false)}>
                    Annuleren
                  </ActionButton>
                </div>
              </div>
            ) : (
              <ActionButton variant="secondary" onClick={() => setConfirmRenew(true)}>
                Nieuwe link maken
              </ActionButton>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

export default CalendarPage
