import { useEffect, useRef, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, LoadState, Panel, inputClass, useAdminData, useFlash } from '../ui.jsx'
import { formatDateLong } from '../../../shared/time.js'

// Cleanup of the mailing data on the Opruimen page: customers without activity for N months, and a whole list.
function MailingCleanupPanel() {
  const settings = useAdminData('/mailing/instellingen')
  const [months, setMonths] = useState(null)
  useEffect(() => {
    if (months === null && settings.data) setMonths(settings.data.cleanupMonths)
  }, [months, settings.data])
  const valid = Number.isInteger(months) && months >= 1 && months <= 120
  const preview = useAdminData(`/mailing/opruimen?maanden=${valid ? months : 6}`)
  const listData = useAdminData('/mailing/lijsten')
  const [list, setList] = useState('')
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)
  const cleanupRef = useRef(null)
  const listRef = useRef(null)

  async function cleanup() {
    setBusy(true)
    try {
      const result = await adminApi('/mailing/opruimen', { method: 'POST', body: { maanden: months } })
      showFlash(`${result.customers} ${result.customers === 1 ? 'mailingklant' : 'mailingklanten'} en ${result.logRows} ${result.logRows === 1 ? 'logregel' : 'logregels'} opgeruimd.`)
      preview.reload()
      listData.reload()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
      cleanupRef.current?.close()
    }
  }

  async function removeList() {
    setBusy(true)
    try {
      const result = await adminApi('/mailing/lijsten/verwijderen', { method: 'POST', body: { lijst: list } })
      showFlash(`Lijst ${list} verwijderd: ${result.count} ${result.count === 1 ? 'klant' : 'klanten'}.`)
      setList('')
      preview.reload()
      listData.reload()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
      listRef.current?.close()
    }
  }

  const lists = (listData.data?.lists ?? []).filter((item) => item.name)
  const chosen = lists.find((item) => item.name === list)
  return (
    <Panel className="mt-6 max-w-2xl" aria-labelledby="mailing-opruimen">
      <h2 id="mailing-opruimen" className="text-xl font-semibold tracking-tight">
        Mailing
      </h2>
      {flash}
      <p className="mt-2 text-ink-700">
        Klanten uit de mailinglijsten zonder nieuwe mail, afspraak of toevoeging in het gekozen aantal maanden worden verwijderd, met hun verzendlog. Van afgemelde
        adressen blijft alleen een onherleidbare code bewaard, zodat zij ook na een nieuwe import geen mail krijgen.
      </p>
      <label className="mt-5 grid max-w-xs gap-1.5 text-sm font-medium text-ink-700">
        Aantal maanden zonder activiteit
        <input type="number" min={1} max={120} className={inputClass} value={months ?? ''} onChange={(event) => setMonths(event.target.valueAsNumber)} />
      </label>
      {months !== null && !valid && <p className="mt-2 text-sm font-medium text-red-700">Kies een aantal tussen 1 en 120.</p>}
      <LoadState state={preview}>
        {(data) => (
          <div className="mt-5">
            <p className="text-ink-800" role="status">
              Geen activiteit sinds {formatDateLong(data.cutoff)}: <strong>{data.customers}</strong> {data.customers === 1 ? 'klant' : 'klanten'}, {data.logRows}{' '}
              {data.logRows === 1 ? 'logregel' : 'logregels'}.
            </p>
            <ActionButton variant="danger" className="mt-4" disabled={!valid || (data.customers === 0 && data.logRows === 0) || busy} onClick={() => cleanupRef.current?.open()}>
              Mailinggegevens opruimen
            </ActionButton>
            <ConfirmDialog ref={cleanupRef} title="Mailinggegevens opruimen" confirmLabel="Definitief opruimen" confirmVariant="danger" busy={busy} onConfirm={cleanup}>
              <p className="text-ink-700">
                {data.customers} {data.customers === 1 ? 'klant wordt' : 'klanten worden'} definitief verwijderd. Dit kan niet ongedaan worden gemaakt.
              </p>
            </ConfirmDialog>
          </div>
        )}
      </LoadState>

      <h3 className="mt-8 text-lg font-semibold">Lijst verwijderen</h3>
      <p className="mt-1 text-sm text-ink-700">Verwijdert alle klanten van een lijst, ongeacht hun status. Afmeldingen blijven bewaard.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="grid min-w-56 gap-1.5 text-sm font-medium text-ink-700">
          Lijst
          <select className={inputClass} value={list} onChange={(event) => setList(event.target.value)}>
            <option value="">Kies een lijst</option>
            {lists.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name} ({item.count})
              </option>
            ))}
          </select>
        </label>
        <ActionButton variant="danger" size="sm" disabled={!chosen || busy} onClick={() => listRef.current?.open()}>
          Lijst verwijderen
        </ActionButton>
      </div>
      <ConfirmDialog ref={listRef} title="Lijst verwijderen" confirmLabel="Definitief verwijderen" confirmVariant="danger" busy={busy} onConfirm={removeList}>
        <p className="text-ink-700">
          Lijst {list} met {chosen?.count ?? 0} {chosen?.count === 1 ? 'klant' : 'klanten'} wordt definitief verwijderd. Dit kan niet ongedaan worden gemaakt.
        </p>
      </ConfirmDialog>
    </Panel>
  )
}

export default MailingCleanupPanel
