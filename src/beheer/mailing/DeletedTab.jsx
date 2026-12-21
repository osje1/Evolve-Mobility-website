import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, LoadState, useAdminData, useFlash } from '../ui.jsx'
import { formatDateMedium } from '../../../shared/time.js'

// "Recent verwijderd": removed customers stay here for 30 days and can be put back. After that they are
// removed for good, with their send history.
function DeletedTab({ onChange }) {
  const list = useAdminData('/mailing/verwijderd')
  const [flash, showFlash] = useFlash()
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef(null)

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function restore() {
    setBusy(true)
    try {
      const result = await adminApi('/mailing/verwijderd/terugzetten', { method: 'POST', body: { ids: [...selected] } })
      showFlash(`${result.count} ${result.count === 1 ? 'klant' : 'klanten'} teruggezet in de lijst.`)
      setSelected(new Set())
      list.reload()
      onChange()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function purge() {
    setBusy(true)
    try {
      const result = await adminApi('/mailing/verwijderd/definitief', { method: 'POST', body: { ids: [...selected] } })
      dialogRef.current?.close()
      showFlash(`${result.count} ${result.count === 1 ? 'klant' : 'klanten'} definitief verwijderd.`)
      setSelected(new Set())
      list.reload()
      onChange()
    } catch (error) {
      dialogRef.current?.close()
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="mb-4">
        <Link to="/beheer/mailing/klanten" className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800">
          Terug naar klanten
        </Link>
      </p>
      <h2 className="text-xl font-semibold tracking-tight">Recent verwijderd</h2>
      <p className="mb-4 mt-1 text-sm text-ink-700">
        Verwijderde klanten krijgen geen mail en blijven hier 30 dagen staan. Zet ze terug om ze weer in de lijst te zetten; de reeks gaat dan verder waar hij was. Na 30
        dagen worden ze definitief verwijderd.
      </p>
      {flash}
      <LoadState state={list}>
        {(data) => {
          const customers = data.customers
          if (customers.length === 0) return <p className="text-ink-700">Er staan geen verwijderde klanten klaar.</p>
          const allSelected = customers.every((customer) => selected.has(customer.id))
          return (
            <>
              <label className="mb-3 flex items-center gap-2 text-sm font-medium text-ink-800">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-flare-700"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(customers.map((customer) => customer.id)))}
                />
                Alles selecteren ({customers.length})
              </label>
              <ul className="grid gap-2 pb-24" aria-label="Recent verwijderde klanten">
                {customers.map((customer) => (
                  <li key={customer.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-base">
                    <input
                      type="checkbox"
                      aria-label={`Selecteer ${customer.name || customer.licensePlateFormatted}`}
                      className="mt-1 h-5 w-5 accent-flare-700"
                      checked={selected.has(customer.id)}
                      onChange={() => toggle(customer.id)}
                    />
                    <div className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1.3fr)_8rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink-950">{customer.name || 'Geen naam'}</span>
                        <span className="block truncate text-sm text-ink-600">{customer.email}</span>
                      </span>
                      <span className="font-heading font-semibold tracking-wider text-ink-950">{customer.licensePlateFormatted}</span>
                      <span className="min-w-0 truncate text-sm text-ink-600">
                        {customer.dealer.name}, {customer.brand.name}
                      </span>
                      <span className="text-sm text-ink-600 sm:text-right">
                        <span className="block">Verwijderd op {formatDateMedium(customer.deletedOn)}</span>
                        <span className="block font-medium text-ink-800">Definitief weg op {formatDateMedium(customer.purgeOn)}</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )
        }}
      </LoadState>
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-200 bg-white/95 shadow-floating backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="text-sm font-medium text-ink-900" role="status">
              {selected.size} {selected.size === 1 ? 'klant' : 'klanten'} geselecteerd
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Selectie wissen
              </ActionButton>
              <ActionButton size="sm" variant="danger" onClick={() => dialogRef.current?.open()} disabled={busy}>
                Definitief verwijderen
              </ActionButton>
              <ActionButton size="sm" onClick={restore} disabled={busy}>
                {busy ? 'Bezig...' : 'Terugzetten'}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog ref={dialogRef} title="Definitief verwijderen" confirmLabel="Definitief verwijderen" confirmVariant="danger" busy={busy} onConfirm={purge}>
        <p className="text-ink-700">
          {selected.size} {selected.size === 1 ? 'klant wordt' : 'klanten worden'} nu definitief verwijderd, met de verzendgeschiedenis. Dit kan niet ongedaan worden gemaakt.
        </p>
      </ConfirmDialog>
    </div>
  )
}

export default DeletedTab
