import { useEffect, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'

const DISMISSED_KEY = 'em_portal_installatie_weg'

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
}

function isPhoneOrTablet() {
  return window.matchMedia('(pointer: coarse)').matches
}

function isApple() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

// Short explanation how to put the app on the home screen. Shown on phones and tablets as long as the app is
// opened in the browser, until the trainer closes it. iPhone has no install button, Android sometimes has.
function InstallHint() {
  const [visible, setVisible] = useState(() => {
    try {
      return isPhoneOrTablet() && !isStandalone() && !localStorage.getItem(DISMISSED_KEY)
    } catch {
      return false
    }
  })
  const [prompt, setPrompt] = useState(null)

  useEffect(() => {
    const capture = (event) => {
      event.preventDefault()
      setPrompt(event)
    }
    window.addEventListener('beforeinstallprompt', capture)
    return () => window.removeEventListener('beforeinstallprompt', capture)
  }, [])

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, new Date().toISOString())
    } catch {
      // Private mode: the hint simply comes back next time.
    }
    setVisible(false)
  }

  async function install() {
    prompt.prompt()
    const choice = await prompt.userChoice.catch(() => null)
    setPrompt(null)
    if (choice?.outcome === 'accepted') dismiss()
  }

  if (!visible) return null
  const apple = isApple()
  return (
    <section aria-labelledby="installatie-titel" className="rounded-3xl border border-ink-100 bg-white p-5 shadow-raised">
      <h2 id="installatie-titel" className="text-lg font-semibold">
        Zet de app op je beginscherm
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-600">Dan open je Evolve Trainer met één tik, zonder adresbalk, en blijf je ingelogd.</p>
      {apple ? (
        <ol className="mt-3 grid list-decimal gap-1 pl-5 text-sm leading-relaxed text-ink-800">
          <li>Open deze pagina in Safari.</li>
          <li>Tik onderin (of op iPad bovenin) op de knop Deel: het vierkantje met het pijltje omhoog.</li>
          <li>Kies &quot;Zet op beginscherm&quot; en tik op &quot;Voeg toe&quot;.</li>
          <li>Open de app daarna via het icoon en log één keer in.</li>
        </ol>
      ) : (
        <ol className="mt-3 grid list-decimal gap-1 pl-5 text-sm leading-relaxed text-ink-800">
          <li>Tik in Chrome rechtsboven op de drie puntjes.</li>
          <li>Kies &quot;App installeren&quot; of &quot;Toevoegen aan startscherm&quot;.</li>
          <li>Open de app daarna via het icoon.</li>
        </ol>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {prompt && (
          <ActionButton size="sm" onClick={install}>
            Installeren
          </ActionButton>
        )}
        <ActionButton size="sm" variant="secondary" onClick={dismiss}>
          Sluiten
        </ActionButton>
      </div>
    </section>
  )
}

export default InstallHint
