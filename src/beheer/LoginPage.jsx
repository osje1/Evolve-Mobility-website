import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import logo from '../assets/evolve-mobility-logo.png'
import ActionButton from '../ui/ActionButton.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import { TextField } from '../ui/Field.jsx'
import { api, ApiError } from '../lib/apiClient.js'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'

const EMAIL_KEY = 'em_beheer_email'

function readToken() {
  const match = /(?:^|[#&])token=([A-Za-z0-9_-]+)/.exec(window.location.hash)
  return match ? match[1] : null
}

function LoginPage() {
  usePrivatePageMeta('Inloggen | Beheer Evolve Mobility')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const back = searchParams.get('terug')
  const [token, setToken] = useState(readToken)
  // The address is remembered on this device, so next time only the code has to be typed.
  const [email, setEmail] = useState(() => localStorage.getItem(EMAIL_KEY) ?? '')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState('code')
  const [state, setState] = useState({ status: 'idle' })

  function goBack() {
    navigate(back && back.startsWith('/beheer') ? back : '/beheer', { replace: true })
  }

  async function loginWithCode(event) {
    event.preventDefault()
    setState({ status: 'busy' })
    try {
      await api('/api/beheer/inloggen/code', { method: 'POST', body: { email, code } })
      localStorage.setItem(EMAIL_KEY, email.trim())
      goBack()
    } catch (error) {
      setCode('')
      setState({ status: 'error', message: error instanceof ApiError ? error.data?.message : 'Er ging iets mis. Probeer het opnieuw.' })
    }
  }

  function switchMode(next) {
    setMode(next)
    setState({ status: 'idle' })
  }

  // A link opened in the same tab as this page only changes the fragment, which does not reload the page.
  useEffect(() => {
    function onHashChange() {
      setToken(readToken())
      setState({ status: 'idle' })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  async function requestLink(event) {
    event.preventDefault()
    setState({ status: 'busy' })
    try {
      const result = await api('/api/beheer/inloggen', { method: 'POST', body: { email, terug: back ?? undefined } })
      setState({ status: 'sent', message: result.message })
    } catch (error) {
      setState({ status: 'error', message: error instanceof ApiError ? error.data?.message : 'Er ging iets mis. Probeer het opnieuw.' })
    }
  }

  async function confirm() {
    setState({ status: 'busy' })
    try {
      await api('/api/beheer/inloggen/bevestigen', { method: 'POST', body: { token } })
      // Remove the token from the address bar and history.
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      goBack()
    } catch (error) {
      setState({ status: 'error', message: error instanceof ApiError ? error.data?.message : 'Er ging iets mis. Probeer het opnieuw.' })
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-ink-50 supports-[height:100dvh]:min-h-dvh">
      <header className="bg-black">
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-4">
          <img src={logo} alt="Evolve Mobility" className="h-6 w-auto" width="164" height="24" />
          <span className="text-sm font-medium text-ink-300">Beheer</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-12">
        <Card>
          <h1 className="text-2xl font-semibold tracking-tight">Inloggen</h1>
          {token ? (
            <div className="mt-6 grid gap-5">
              <p className="text-ink-700">Klik op de knop om in te loggen op het dashboard.</p>
              {state.status === 'error' && (
                <Notice tone="error">
                  {state.message}{' '}
                  <a href="/beheer/inloggen" className="font-semibold underline underline-offset-4">
                    Nieuwe link aanvragen
                  </a>
                </Notice>
              )}
              <ActionButton onClick={confirm} disabled={state.status === 'busy'} fullWidth>
                {state.status === 'busy' ? 'Bezig met inloggen...' : 'Inloggen'}
              </ActionButton>
            </div>
          ) : state.status === 'sent' ? (
            <div className="mt-6">
              <Notice tone="success">{state.message}</Notice>
              <p className="mt-4 text-sm text-ink-600">De link is 15 minuten geldig en werkt een keer.</p>
            </div>
          ) : mode === 'code' ? (
            <form onSubmit={loginWithCode} className="mt-6 grid gap-5" aria-label="Inloggen met code">
              <p className="text-ink-700">Vul uw e-mailadres en de code uit uw authenticator app in.</p>
              {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
              <TextField
                label="E-mailadres"
                type="email"
                inputMode="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <TextField
                label="Code uit de app"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus={Boolean(email)}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="font-heading text-2xl tracking-[0.3em]"
              />
              <ActionButton type="submit" disabled={state.status === 'busy' || code.length !== 6} fullWidth>
                {state.status === 'busy' ? 'Bezig met inloggen...' : 'Inloggen'}
              </ActionButton>
              <p className="text-sm text-ink-600">
                Nog geen authenticator ingesteld, of uw telefoon niet bij de hand?{' '}
                <button type="button" onClick={() => switchMode('link')} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                  Stuur een inloglink per e-mail
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={requestLink} className="mt-6 grid gap-5">
              <p className="text-ink-700">Vul uw e-mailadres in. U ontvangt een link om in te loggen.</p>
              {state.status === 'error' && <Notice tone="error">{state.message}</Notice>}
              <TextField
                label="E-mailadres"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <ActionButton type="submit" disabled={state.status === 'busy'} fullWidth>
                {state.status === 'busy' ? 'Bezig...' : 'Stuur inloglink'}
              </ActionButton>
              <p className="text-sm text-ink-600">
                <button type="button" onClick={() => switchMode('code')} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                  Inloggen met een code uit uw authenticator app
                </button>
              </p>
            </form>
          )}
        </Card>
      </main>
    </div>
  )
}

export default LoginPage
