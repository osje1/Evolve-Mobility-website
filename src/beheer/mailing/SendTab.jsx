import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { Panel, inputClass, useAdminData, useFlash } from '../ui.jsx'
import SendDialog from './SendDialog.jsx'
import LogTab from './LogTab.jsx'
import { runSummaryText } from './format.js'

function Figure({ label, value, testId }) {
  return (
    <div className="rounded-xl bg-ink-50 px-3 py-2">
      <dt className="text-xs font-medium text-ink-600">{label}</dt>
      <dd className="font-heading text-2xl font-semibold text-ink-950" data-testid={testId}>
        {value ?? '…'}
      </dd>
    </div>
  )
}

// Versturen: what is waiting, "Nu verwerken", sending the invitation to a dealer, brand or list (the same
// confirmation window as in Klanten), and the send log.
function SendTab({ overview, onChange }) {
  const location = useLocation()
  const figures = useAdminData('/mailing/kengetallen')
  const listNames = useAdminData('/mailing/lijsten')
  const [flash, showFlash] = useFlash()
  const [processing, setProcessing] = useState(false)
  const [choice, setChoice] = useState({ dealer: '', merk: '', lijst: '' })
  const [logKey, setLogKey] = useState(0)
  const sendRef = useRef(null)

  // /beheer/mailing/log (old address) and links to the log land on the log.
  useEffect(() => {
    if (location.hash === '#verzendlog') document.getElementById('verzendlog')?.scrollIntoView()
  }, [location.hash])

  function refresh() {
    figures.reload()
    setLogKey((key) => key + 1)
    onChange()
  }

  async function processNow() {
    setProcessing(true)
    try {
      const run = await adminApi('/mailing/verwerken', { method: 'POST', body: {} })
      showFlash(runSummaryText(run), run.stopped === 'mailservice' ? 'error' : 'success')
      refresh()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setProcessing(false)
    }
  }

  const filters = Object.fromEntries(Object.entries(choice).filter(([, value]) => value))
  const dealer = overview.dealers.find((item) => String(item.id) === choice.dealer)
  const brandOptions = dealer ? dealer.brands : overview.brands.filter((brand) => brand.active)
  const data = figures.data?.figures
  return (
    <div className="grid gap-6">
      {flash}
      <Panel aria-labelledby="versturen-wachtrij">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="versturen-wachtrij" className="text-lg font-semibold">
              Wachtrij en planning
            </h2>
            <p className="text-sm text-ink-600">Herinneringen gaan elke werkdag automatisch uit. Met Nu verwerken gaat alles wat aan de beurt is direct.</p>
          </div>
          <ActionButton size="sm" variant="secondary" onClick={processNow} disabled={processing || !overview.processingAllowed}>
            {processing ? 'Bezig met verwerken...' : 'Nu verwerken'}
          </ActionButton>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Figure label="In de wachtrij" value={data?.queue} testId="versturen-wachtrij" />
          <Figure label="Herinneringen nu aan de beurt" value={data?.dueNow} testId="versturen-nu" />
          <Figure label="Herinneringen komende 7 dagen" value={data?.upcomingWeek} testId="versturen-komend" />
          <Figure label="Vandaag verstuurd" value={overview.dailyLimit ? `${overview.usedToday}/${overview.dailyLimit}` : null} testId="versturen-vandaag" />
        </dl>
      </Panel>

      <Panel aria-labelledby="versturen-uitnodigingen">
        <h2 id="versturen-uitnodigingen" className="mb-1 text-lg font-semibold">
          Uitnodigingen versturen
        </h2>
        <p className="mb-4 text-sm text-ink-600">
          Kies een dealer, merk of lijst. U ziet eerst hoeveel klanten de uitnodiging krijgen, wie wordt overgeslagen en een voorbeeld. Een klant kiezen kan ook bij Klanten.
        </p>
        <form
          className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            sendRef.current?.open()
          }}
        >
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Dealer
            <select className={inputClass} value={choice.dealer} onChange={(event) => setChoice({ ...choice, dealer: event.target.value, merk: '' })}>
              <option value="">Alle</option>
              {overview.dealers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Merk
            <select className={inputClass} value={choice.merk} onChange={(event) => setChoice({ ...choice, merk: event.target.value })}>
              <option value="">Alle</option>
              {brandOptions.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Lijst
            <select className={inputClass} value={choice.lijst} onChange={(event) => setChoice({ ...choice, lijst: event.target.value })}>
              <option value="">Alle</option>
              {(listNames.data?.lists ?? [])
                .filter((item) => item.name)
                .map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} ({item.count})
                  </option>
                ))}
            </select>
          </label>
          <ActionButton type="submit" size="sm">
            Uitnodigingen versturen
          </ActionButton>
        </form>
      </Panel>

      <section id="verzendlog" aria-labelledby="versturen-verzendlog" className="scroll-mt-4">
        <h2 id="versturen-verzendlog" className="mb-3 text-lg font-semibold">
          Verzendlog
        </h2>
        <LogTab key={logKey} />
      </section>

      <SendDialog
        ref={sendRef}
        selection={{ filters }}
        onSent={(result) => {
          const queued = `${result.queued} ${result.queued === 1 ? 'uitnodiging' : 'uitnodigingen'} in de wachtrij gezet.`
          showFlash([queued, runSummaryText(result.run)].filter(Boolean).join(' '), result.run?.stopped === 'mailservice' ? 'error' : 'success')
          refresh()
        }}
      />
    </div>
  )
}

export default SendTab
