import { useRef, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, CopyButton, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { formatInstant } from '../../shared/time.js'

function CodeInput({ value, onChange, label = 'Code uit de app' }) {
  return (
    <label className="grid max-w-xs gap-1.5 text-sm font-medium text-ink-700">
      {label}
      <input
        className={`${inputClass} font-heading text-2xl tracking-[0.3em]`}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
      />
    </label>
  )
}

function SecurityPage() {
  const status = useAdminData('/authenticator')
  const [flash, showFlash] = useFlash()
  const [setup, setSetup] = useState(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const disableRef = useRef(null)

  async function start() {
    setBusy(true)
    setError(null)
    setCode('')
    try {
      setSetup(await adminApi('/authenticator/instellen', { method: 'POST', body: {} }))
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      status.setData(await adminApi('/authenticator/bevestigen', { method: 'POST', body: { code } }))
      setSetup(null)
      showFlash('De authenticator is ingesteld. U kunt voortaan inloggen met uw e-mailadres en de code uit de app.')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    try {
      status.setData(await adminApi('/authenticator', { method: 'DELETE' }))
      disableRef.current?.close()
      showFlash('De authenticator staat uit. Inloggen kan weer alleen met een link per e-mail.')
    } catch (caught) {
      showFlash(errorMessage(caught), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader title="Beveiliging" />
      {flash}
      <LoadState state={status}>
        {(data) => (
          <div className="grid max-w-2xl gap-6">
            <Panel>
              <h2 className="text-lg font-semibold">Inloggen met een authenticator-app</h2>
              {data.active ? (
                <div className="mt-3 grid gap-4">
                  <p className="text-ink-700">
                    <span className="font-semibold text-emerald-800">Actief</span> sinds {formatInstant(data.activatedAt)}. U logt in met uw e-mailadres en de
                    code uit de app. De inloglink per e-mail blijft werken als reserve.
                  </p>
                  {!setup && (
                    <div className="flex flex-wrap gap-2">
                      <ActionButton size="sm" variant="secondary" onClick={start} disabled={busy}>
                        Opnieuw instellen (nieuwe telefoon)
                      </ActionButton>
                      <ActionButton size="sm" variant="secondary" onClick={() => disableRef.current?.open()} disabled={busy}>
                        Uitzetten
                      </ActionButton>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-3 grid gap-4">
                  <p className="text-ink-700">
                    Met een authenticator-app (zoals Google Authenticator, Microsoft Authenticator, 1Password of de Wachtwoorden-app op uw iPhone) logt u
                    in met uw e-mailadres en een code van zes cijfers, zonder uw mailbox te openen.
                  </p>
                  {!setup && (
                    <ActionButton onClick={start} disabled={busy}>
                      Authenticator instellen
                    </ActionButton>
                  )}
                </div>
              )}
            </Panel>

            {setup && (
              <Panel aria-label="Authenticator instellen">
                <ol className="grid gap-5">
                  <li className="grid gap-3">
                    <p className="font-semibold text-ink-950">1. Scan deze QR-code met uw authenticator-app</p>
                    <img src={setup.qr} alt="QR-code voor de authenticator-app" width="220" height="220" className="h-56 w-56 rounded-xl border border-ink-100 bg-white p-2" />
                    <p className="text-sm text-ink-600">Lukt scannen niet? Voer dan deze sleutel handmatig in de app in:</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded-lg bg-ink-50 px-3 py-2 font-mono text-sm tracking-wider text-ink-950" data-testid="authenticator-sleutel">
                        {setup.secret.match(/.{1,4}/g).join(' ')}
                      </code>
                      <CopyButton text={setup.secret} label="Kopieer sleutel" copiedLabel="Sleutel gekopieerd" />
                    </div>
                    <p className="text-sm text-ink-600">
                      Bekijkt u deze pagina op de telefoon met uw authenticator-app?{' '}
                      <a href={setup.uri} className="font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
                        Open in authenticator-app
                      </a>
                    </p>
                  </li>
                  <li>
                    <form onSubmit={confirm} className="grid gap-3" aria-label="Authenticator bevestigen">
                      <p className="font-semibold text-ink-950">2. Vul de code in die de app nu toont</p>
                      {error && (
                        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                          {error}
                        </p>
                      )}
                      <CodeInput value={code} onChange={setCode} />
                      <div className="flex flex-wrap gap-2">
                        <ActionButton type="submit" disabled={busy || code.length !== 6}>
                          {busy ? 'Bezig...' : 'Activeren'}
                        </ActionButton>
                        <ActionButton variant="secondary" onClick={() => setSetup(null)}>
                          Annuleren
                        </ActionButton>
                      </div>
                    </form>
                  </li>
                </ol>
              </Panel>
            )}

            <ConfirmDialog ref={disableRef} title="Authenticator uitzetten" confirmLabel="Uitzetten" confirmVariant="danger" busy={busy} onConfirm={disable}>
              <p className="text-ink-700">Daarna kunt u alleen nog inloggen met een link per e-mail. U kunt de authenticator later opnieuw instellen.</p>
            </ConfirmDialog>
          </div>
        )}
      </LoadState>
    </div>
  )
}

export default SecurityPage
