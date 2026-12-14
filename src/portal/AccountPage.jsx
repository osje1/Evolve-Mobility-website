import { useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import { PASSWORD_MIN_LENGTH } from '../../shared/portal.js'
import { useProfile } from './PortalApp.jsx'
import { errorMessage, fieldErrorsOf, portalApi } from './portalApi.js'
import { clearQueue, pendingCount } from './presenceQueue.js'
import { CopyText } from './ui.jsx'
import { clearPortalCache } from './usePortalData.js'

const EMPTY = { huidigWachtwoord: '', wachtwoord: '', wachtwoordHerhalen: '' }

function ChangePassword() {
  const [values, setValues] = useState(EMPTY)
  const [state, setState] = useState({ status: 'idle', fields: {} })
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    setState({ status: 'busy', fields: {} })
    try {
      await portalApi('/wachtwoord', { method: 'POST', body: values })
      setValues(EMPTY)
      setState({ status: 'done', fields: {} })
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error), fields: fieldErrorsOf(error) })
    }
  }

  return (
    <Card as="form" onSubmit={submit} className="grid gap-5" noValidate>
      <h2 className="text-lg font-semibold">Wachtwoord wijzigen</h2>
      {state.status === 'done' && <Notice tone="success">Je wachtwoord is gewijzigd. Op je andere apparaten moet je opnieuw inloggen.</Notice>}
      {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
      <TextField label="Huidig wachtwoord" type="password" autoComplete="current-password" value={values.huidigWachtwoord} onChange={set('huidigWachtwoord')} error={state.fields.huidigWachtwoord} required />
      <TextField
        label="Nieuw wachtwoord"
        type="password"
        autoComplete="new-password"
        hint={`Minimaal ${PASSWORD_MIN_LENGTH} tekens.`}
        value={values.wachtwoord}
        onChange={set('wachtwoord')}
        error={state.fields.wachtwoord}
        required
      />
      <TextField label="Nieuw wachtwoord herhalen" type="password" autoComplete="new-password" value={values.wachtwoordHerhalen} onChange={set('wachtwoordHerhalen')} error={state.fields.wachtwoordHerhalen} required />
      <ActionButton type="submit" disabled={state.status === 'busy'}>
        {state.status === 'busy' ? 'Bezig...' : 'Opslaan'}
      </ActionButton>
    </Card>
  )
}

// Optional second step at login: a code from an authenticator app. Set up with a QR code (or the key by
// hand), confirmed with a first code; turning it off asks for the password.
function Authenticator() {
  const { profile, setProfile } = useProfile()
  const [setup, setSetup] = useState(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [disabling, setDisabling] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)

  async function run(action) {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await action()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  const start = () =>
    run(async () => {
      setSetup(await portalApi('/authenticator/instellen', { method: 'POST', body: {} }))
      setCode('')
    })

  const confirm = (event) => {
    event.preventDefault()
    run(async () => {
      await portalApi('/authenticator/bevestigen', { method: 'POST', body: { code } })
      setSetup(null)
      setProfile({ ...profile, authenticator: true })
      setDone('De authenticator staat aan. Bij het inloggen vragen we voortaan ook een code uit de app.')
    })
  }

  const disable = (event) => {
    event.preventDefault()
    run(async () => {
      await portalApi('/authenticator/uitzetten', { method: 'POST', body: { wachtwoord: password } })
      setPassword('')
      setDisabling(false)
      setProfile({ ...profile, authenticator: false })
      setDone('De authenticator staat uit. Je logt weer in met alleen je wachtwoord.')
    })
  }

  return (
    <Card as="section" className="grid grid-cols-1 gap-4" aria-labelledby="authenticator-titel">
      <h2 id="authenticator-titel" className="text-lg font-semibold">
        Authenticator-app
      </h2>
      <p className="text-sm leading-relaxed text-ink-600">
        Extra beveiliging, niet verplicht. Na je wachtwoord vul je dan een code van 6 cijfers in uit een app zoals Google Authenticator, Microsoft Authenticator of de Wachtwoorden-app op je iPhone.
      </p>
      <div aria-live="polite" className="grid gap-2">
        {done && <Notice tone="success">{done}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
      {profile.authenticator && !disabling && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-emerald-800">Staat aan.</p>
          <ActionButton variant="secondary" size="sm" onClick={() => setDisabling(true)}>
            Uitzetten
          </ActionButton>
        </div>
      )}
      {profile.authenticator && disabling && (
        <form onSubmit={disable} className="grid gap-3" noValidate>
          <TextField label="Je wachtwoord" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <div className="flex flex-wrap gap-2">
            <ActionButton type="submit" variant="danger" disabled={busy || !password}>
              {busy ? 'Bezig...' : 'Authenticator uitzetten'}
            </ActionButton>
            <ActionButton variant="ghost" onClick={() => setDisabling(false)}>
              Annuleren
            </ActionButton>
          </div>
        </form>
      )}
      {!profile.authenticator && !setup && (
        <ActionButton variant="secondary" onClick={start} disabled={busy}>
          Authenticator instellen
        </ActionButton>
      )}
      {!profile.authenticator && setup && (
        <ol className="grid grid-cols-1 gap-5">
          <li className="grid gap-3">
            <p className="font-semibold text-ink-950">1. Scan deze QR-code met je authenticator-app</p>
            <img src={setup.qr} alt="QR-code voor de authenticator-app" width="200" height="200" className="h-52 w-52 rounded-xl border border-ink-100 bg-white p-2" />
            <p className="text-sm text-ink-600">
              Staat de app op deze telefoon?{' '}
              <a href={setup.uri} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                Open in authenticator-app
              </a>
            </p>
            <p className="text-sm text-ink-600">Of voer deze sleutel handmatig in:</p>
            <div className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-xl bg-ink-50 px-3 py-2.5 font-mono text-sm tracking-wider text-ink-950" data-testid="authenticator-sleutel">
                {setup.secret.match(/.{1,4}/g).join(' ')}
              </code>
              <CopyText text={setup.secret} label="Sleutel" />
            </div>
          </li>
          <li>
            <form onSubmit={confirm} className="grid gap-3" noValidate>
              <p className="font-semibold text-ink-950">2. Vul de code in die de app nu toont</p>
              <TextField
                label="Code uit de app"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                required
              />
              <div className="flex flex-wrap gap-2">
                <ActionButton type="submit" disabled={busy || code.length !== 6}>
                  {busy ? 'Bezig...' : 'Activeren'}
                </ActionButton>
                <ActionButton variant="ghost" onClick={() => setSetup(null)}>
                  Annuleren
                </ActionButton>
              </div>
            </form>
          </li>
        </ol>
      )}
    </Card>
  )
}

async function logout(contractorId) {
  try {
    await portalApi('/uitloggen', { method: 'POST', body: {}, public: true })
  } finally {
    clearQueue(contractorId)
    clearPortalCache()
    window.location.assign('/portal/inloggen')
  }
}

// Logging out throws away registrations that are still waiting for a connection, so it asks first.
function Logout({ contractorId }) {
  const [warning, setWarning] = useState(0)
  const [busy, setBusy] = useState(false)

  function start() {
    const waiting = pendingCount(contractorId)
    if (waiting > 0) setWarning(waiting)
    else {
      setBusy(true)
      logout(contractorId)
    }
  }

  if (warning > 0) {
    return (
      <div className="grid gap-3 rounded-3xl bg-flare-50 p-5 text-flare-900" role="alert">
        <p className="font-semibold">
          {warning === 1 ? '1 registratie is' : `${warning} registraties zijn`} nog niet verstuurd.
        </p>
        <p className="text-sm">Als je nu uitlogt, gaan ze verloren. Zorg eerst voor internet, dan worden ze vanzelf verstuurd.</p>
        <div className="flex flex-wrap gap-2">
          <ActionButton variant="ghost" onClick={() => setWarning(0)}>
            Niet uitloggen
          </ActionButton>
          <ActionButton variant="danger" onClick={() => logout(contractorId)}>
            Toch uitloggen
          </ActionButton>
        </div>
      </div>
    )
  }
  return (
    <ActionButton variant="secondary" onClick={start} disabled={busy} fullWidth>
      Uitloggen
    </ActionButton>
  )
}

function AccountPage() {
  const { profile } = useProfile()
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
      <Card className="grid gap-3">
        <h2 className="text-lg font-semibold">Mijn gegevens</h2>
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-ink-500">Naam</dt>
            <dd className="text-right font-medium">{profile.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-500">E-mailadres</dt>
            <dd className="break-all text-right font-medium">{profile.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-500">Telefoon</dt>
            <dd className="text-right font-medium">{profile.phoneFormatted}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-ink-500">Letter</dt>
            <dd className="text-right font-medium">{profile.letter}</dd>
          </div>
        </dl>
        <p className="text-sm text-ink-500">Klopt er iets niet? Neem contact op met Evolve Mobility.</p>
      </Card>
      <ChangePassword />
      <Authenticator />
      <Logout contractorId={profile.id} />
    </div>
  )
}

export default AccountPage
