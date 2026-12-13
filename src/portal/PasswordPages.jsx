import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { PASSWORD_MIN_LENGTH } from '../../shared/portal.js'
import AuthShell from './AuthShell.jsx'
import { clearHash, errorMessage, fieldErrorsOf, hashToken, portalApi } from './portalApi.js'

export function ForgotPasswordPage() {
  usePrivatePageMeta('Wachtwoord vergeten | Evolve Trainer')
  const [email, setEmail] = useState('')
  const [state, setState] = useState({ status: 'idle' })

  async function submit(event) {
    event.preventDefault()
    setState({ status: 'busy' })
    try {
      const result = await portalApi('/wachtwoord-vergeten', { method: 'POST', body: { email }, public: true })
      setState({ status: 'sent', message: result.message })
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) })
    }
  }

  return (
    <AuthShell title="Wachtwoord vergeten" intro="Vul je e-mailadres in. Je krijgt een link om een nieuw wachtwoord te kiezen. De link werkt een uur.">
      {state.status === 'sent' ? (
        <Notice tone="success">{state.message}</Notice>
      ) : (
        <Card as="form" onSubmit={submit} className="grid gap-5">
          {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
          <TextField label="E-mailadres" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <ActionButton type="submit" fullWidth disabled={state.status === 'busy'}>
            {state.status === 'busy' ? 'Bezig...' : 'Link versturen'}
          </ActionButton>
        </Card>
      )}
      <ActionButton to="/portal/inloggen" variant="ghost" size="sm" className="mt-4">
        Terug naar inloggen
      </ActionButton>
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  usePrivatePageMeta('Nieuw wachtwoord | Evolve Trainer')
  const navigate = useNavigate()
  const [token] = useState(hashToken)
  const [values, setValues] = useState({ wachtwoord: '', wachtwoordHerhalen: '' })
  const [state, setState] = useState({ status: token ? 'idle' : 'invalid', fields: {} })

  useEffect(() => clearHash(), [])

  async function submit(event) {
    event.preventDefault()
    setState({ status: 'busy', fields: {} })
    try {
      await portalApi('/wachtwoord-herstellen', { method: 'POST', body: { token, ...values }, public: true })
      navigate('/portal', { replace: true })
    } catch (error) {
      const invalid = error?.data?.error === 'reset_invalid'
      setState({ status: invalid ? 'invalid' : 'error', message: errorMessage(error), fields: fieldErrorsOf(error) })
    }
  }

  if (state.status === 'invalid') {
    return (
      <AuthShell title="Nieuw wachtwoord">
        <Notice tone="error">{state.message ?? 'Deze link werkt niet (meer). Vraag een nieuwe aan via "Wachtwoord vergeten".'}</Notice>
        <ActionButton to="/portal/wachtwoord-vergeten" variant="secondary" className="mt-6">
          Nieuwe link aanvragen
        </ActionButton>
      </AuthShell>
    )
  }

  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }))
  return (
    <AuthShell title="Nieuw wachtwoord" intro="Kies een nieuw wachtwoord. Je wordt daarna op je andere apparaten uitgelogd.">
      <Card as="form" onSubmit={submit} className="grid gap-5" noValidate>
        {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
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
        <TextField label="Wachtwoord herhalen" type="password" autoComplete="new-password" value={values.wachtwoordHerhalen} onChange={set('wachtwoordHerhalen')} error={state.fields.wachtwoordHerhalen} required />
        <ActionButton type="submit" fullWidth disabled={state.status === 'busy'}>
          {state.status === 'busy' ? 'Bezig...' : 'Wachtwoord opslaan'}
        </ActionButton>
      </Card>
    </AuthShell>
  )
}
