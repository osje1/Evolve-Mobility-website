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

const EMPTY = { voornaam: '', achternaam: '', email: '', telefoon: '', wachtwoord: '', wachtwoordHerhalen: '' }

function SignupPage() {
  usePrivatePageMeta('Account aanmaken | Evolve Trainer')
  const navigate = useNavigate()
  // The token is read once and removed from the address bar.
  const [token] = useState(hashToken)
  const [invite, setInvite] = useState({ status: 'checking' })
  const [values, setValues] = useState(EMPTY)
  const [state, setState] = useState({ status: 'idle', fields: {} })

  useEffect(() => {
    clearHash()
    if (!token) {
      setInvite({ status: 'invalid', message: 'Deze uitnodiging werkt niet (meer). Vraag Evolve Mobility om een nieuwe link.' })
      return
    }
    portalApi('/uitnodiging', { method: 'POST', body: { token }, public: true })
      .then((result) => setInvite(result.valid ? { status: 'valid' } : { status: 'invalid', message: result.message }))
      .catch((error) => setInvite({ status: 'invalid', message: errorMessage(error) }))
  }, [token])

  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    setState({ status: 'busy', fields: {} })
    try {
      await portalApi('/aanmelden', { method: 'POST', body: { token, ...values }, public: true })
      navigate('/portal', { replace: true })
    } catch (error) {
      if (error?.data?.error === 'invite_invalid') setInvite({ status: 'invalid', message: errorMessage(error) })
      setState({ status: 'error', message: errorMessage(error), fields: fieldErrorsOf(error) })
    }
  }

  if (invite.status === 'checking') return <AuthShell title="Account aanmaken" />
  if (invite.status === 'invalid') {
    return (
      <AuthShell title="Account aanmaken">
        <Notice tone="error">{invite.message}</Notice>
        <ActionButton to="/portal/inloggen" variant="secondary" className="mt-6">
          Naar inloggen
        </ActionButton>
      </AuthShell>
    )
  }

  const { fields } = state
  return (
    <AuthShell title="Account aanmaken" intro="Welkom bij Evolve Mobility. Vul je gegevens in om je account te maken.">
      <Card as="form" onSubmit={submit} className="grid gap-5" noValidate>
        {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
        <TextField label="Voornaam" autoComplete="given-name" value={values.voornaam} onChange={set('voornaam')} error={fields.voornaam} required />
        <TextField label="Achternaam" autoComplete="family-name" value={values.achternaam} onChange={set('achternaam')} error={fields.achternaam} required />
        <TextField label="E-mailadres" type="email" autoComplete="email" value={values.email} onChange={set('email')} error={fields.email} required />
        <TextField label="Telefoonnummer" type="tel" autoComplete="tel" value={values.telefoon} onChange={set('telefoon')} error={fields.telefoon} required />
        <TextField
          label="Wachtwoord"
          type="password"
          autoComplete="new-password"
          hint={`Minimaal ${PASSWORD_MIN_LENGTH} tekens.`}
          value={values.wachtwoord}
          onChange={set('wachtwoord')}
          error={fields.wachtwoord}
          required
        />
        <TextField label="Wachtwoord herhalen" type="password" autoComplete="new-password" value={values.wachtwoordHerhalen} onChange={set('wachtwoordHerhalen')} error={fields.wachtwoordHerhalen} required />
        <ActionButton type="submit" fullWidth disabled={state.status === 'busy'}>
          {state.status === 'busy' ? 'Bezig...' : 'Account aanmaken'}
        </ActionButton>
      </Card>
    </AuthShell>
  )
}

export default SignupPage
