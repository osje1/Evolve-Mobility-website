import { useRef, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { formatDateLong } from '../../shared/time.js'
import { DEFAULT_CLEANUP_MONTHS } from '../../shared/config.js'
import MailingCleanupPanel from './mailing/MailingCleanupPanel.jsx'
import PresencePdfWarning from './PresencePdfWarning.jsx'

function CleanupPage() {
  const [months, setMonths] = useState(DEFAULT_CLEANUP_MONTHS)
  const valid = Number.isInteger(months) && months >= 1 && months <= 120
  const preview = useAdminData(`/opruimen?maanden=${valid ? months : DEFAULT_CLEANUP_MONTHS}`)
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef(null)

  async function run() {
    setBusy(true)
    try {
      const result = await adminApi('/opruimen', { method: 'POST', body: { maanden: months } })
      showFlash(`${result.count} ${result.count === 1 ? 'boeking' : 'boekingen'} opgeruimd.`)
      preview.reload()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
      dialogRef.current?.close()
    }
  }

  return (
    <div>
      <PageHeader title="Persoonsgegevens opruimen" />
      {flash}
      <Panel className="max-w-2xl">
        <p className="text-ink-700">
          Van boekingen waarvan de afspraak langer geleden is dan het gekozen aantal maanden, worden naam, adres, e-mail, telefoon, kenteken, model,
          opmerking, notitie, toelichting en de handtekening bij de presentie gewist. Datum, tijd, vestiging, dealer en status blijven
          bewaard.
        </p>
        <label className="mt-5 grid max-w-xs gap-1.5 text-sm font-medium text-ink-700">
          Aantal maanden na de afspraakdatum
          <input type="number" min={1} max={120} className={inputClass} value={Number.isNaN(months) ? '' : months} onChange={(event) => setMonths(event.target.valueAsNumber)} />
        </label>
        {!valid && <p className="mt-2 text-sm font-medium text-red-700">Kies een aantal tussen 1 en 120.</p>}
        {valid && <PresencePdfWarning months={months} />}
        <LoadState state={preview}>
          {(data) => (
            <div className="mt-5">
              <p className="text-ink-800" role="status">
                Afspraken van voor {formatDateLong(data.cutoff)}: <strong>{data.count}</strong> {data.count === 1 ? 'boeking' : 'boekingen'} met persoonsgegevens.
              </p>
              <ActionButton variant="danger" className="mt-4" disabled={!valid || data.count === 0 || busy} onClick={() => dialogRef.current?.open()}>
                Persoonsgegevens opruimen
              </ActionButton>
              <ConfirmDialog ref={dialogRef} title="Persoonsgegevens opruimen" confirmLabel="Definitief opruimen" confirmVariant="danger" busy={busy} onConfirm={run}>
                <p className="text-ink-700">
                  Van {data.count} {data.count === 1 ? 'boeking' : 'boekingen'} worden de persoonsgegevens definitief gewist. Dit kan niet ongedaan worden gemaakt.
                </p>
              </ConfirmDialog>
            </div>
          )}
        </LoadState>
      </Panel>
      <MailingCleanupPanel />
    </div>
  )
}

export default CleanupPage
