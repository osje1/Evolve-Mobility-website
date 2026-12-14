import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import AuthShell from './AuthShell.jsx'
import { errorMessage, portalApi } from './portalApi.js'

const linkClass = 'inline-flex min-h-11 items-center font-semibold text-flare-700 underline-offset-4 hover:underline'

function LoginPage() {
  usePrivatePageMeta('Inloggen | Evolve Trainer')
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [stepToken, setStepToken] = useState(null)
  const [code, setCode] = useState('')
  const [state, setState] = useState({ status: 'idle' })

  async function submit(event) {
    event.preventDefault()
    setState({ status: 'busy' })
    try {
      const result = await portalApi('/inloggen', { method: 'POST', body: { email, wachtwoord: password }, public: true })
      if (result.stap === 'code') {
        setStepToken(result.token)
        setPassword('')
        setState({ status: 'idle' })
        return
      }
      navigate('/portal', { replace: true })
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) })
    }
  }

  async function submitCode(event) {
    event.preventDefault()
    setState({ status: 'busy' })
    try {
      await portalApi('/inloggen/code', { method: 'POST', body: { token: stepToken, code }, public: true })
      navigate('/portal', { replace: true })
    } catch (error) {
      setCode('')
      if (error?.data?.error === 'step_expired') setStepToken(null)
      setState({ status: 'error', message: errorMessage(error) })
    }
  }

  const busy = state.status === 'busy'
  if (stepToken) {
    return (
      <AuthShell title="Code invoeren" intro="Open je authenticator-app en vul de code van 6 cijfers in.">
        <Card as="form" onSubmit={submitCode} className="grid gap-5">
          {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
          <TextField label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} required autoFocus />
          <ActionButton type="submit" fullWidth disabled={busy || code.length !== 6}>
            {busy ? 'Bezig...' : 'Inloggen'}
          </ActionButton>
          <button type="button" className={`${linkClass} justify-self-start text-sm`} onClick={() => setStepToken(null)}>
            Terug
          </button>
        </Card>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Inloggen" intro="Log in met je e-mailadres en wachtwoord.">
      <Card as="form" onSubmit={submit} className="grid gap-5">
        {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
        <TextField label="E-mailadres" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <TextField label="Wachtwoord" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        <ActionButton type="submit" fullWidth disabled={busy}>
          {busy ? 'Bezig...' : 'Inloggen'}
        </ActionButton>
        <Link to="/portal/wachtwoord-vergeten" className={`${linkClass} justify-self-start text-sm`}>
          Wachtwoord vergeten?
        </Link>
      </Card>
      <p className="mt-6 text-sm leading-relaxed text-ink-600">Nog geen account? Je krijgt een uitnodiging van Evolve Mobility.</p>
    </AuthShell>
  )
}

export default LoginPage
