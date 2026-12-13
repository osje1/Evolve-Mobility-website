import { useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import { PASSWORD_MIN_LENGTH } from '../../shared/portal.js'
import { useProfile } from './PortalApp.jsx'
import { errorMessage, fieldErrorsOf, portalApi } from './portalApi.js'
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

async function logout() {
  try {
    await portalApi('/uitloggen', { method: 'POST', body: {}, public: true })
  } finally {
    clearPortalCache()
    window.location.assign('/portal/inloggen')
  }
}

function AccountPage() {
  const { profile } = useProfile()
  return (
    <div className="grid gap-6">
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
      <ActionButton variant="secondary" onClick={logout} fullWidth>
        Uitloggen
      </ActionButton>
    </div>
  )
}

export default AccountPage
