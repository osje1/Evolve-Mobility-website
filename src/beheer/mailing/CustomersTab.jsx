import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ActionButton, { buttonClasses } from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, LoadState, Panel, inputClass, useAdminData, useFlash } from '../ui.jsx'
import { FuelIcons } from '../VehicleInfo.jsx'
import { MAILING_STATUS_LABELS, MAILING_STEP_LABELS } from '../../../shared/config.js'
import CustomerForm from './CustomerForm.jsx'
import ImportPanel from './ImportPanel.jsx'
import SendDialog from './SendDialog.jsx'
import MailingStatusBadge from './MailingStatusBadge.jsx'
import { runSummaryText, when } from './format.js'

const FILTERS = ['dealer', 'merk', 'status', 'lijst', 'zoek', 'sort']
const SORTS = [
  ['naam', 'Naam'],
  ['nieuwste', 'Laatst toegevoegd'],
  ['laatste_mail', 'Laatste mail'],
  ['volgende_mail', 'Volgende mail'],
  ['status', 'Status'],
]

function CustomersTab({ overview, onChange }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useMemo(() => {
    const params = new URLSearchParams()
    for (const name of FILTERS) if (searchParams.get(name)) params.set(name, searchParams.get(name))
    return params.toString()
  }, [searchParams])
  const list = useAdminData(`/mailing/klanten${query ? `?${query}` : ''}`)
  const [flash, showFlash] = useFlash()
  const [panel, setPanel] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [allInFilter, setAllInFilter] = useState(false)
  const [processing, setProcessing] = useState(false)
  const sendRef = useRef(null)
  const deleteRef = useRef(null)
  const [deleting, setDeleting] = useState(false)

  // A new filter starts a new selection.
  useEffect(() => {
    setSelected(new Set())
    setAllInFilter(false)
  }, [query])

  function setFilter(name, value) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  const [search, setSearch] = useState(searchParams.get('zoek') ?? '')
  const searchTimer = useRef(null)
  useEffect(() => () => clearTimeout(searchTimer.current), [])
  function onSearch(value) {
    setSearch(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setFilter('zoek', value.trim()), 300)
  }

  function refresh() {
    list.reload()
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

  const customers = list.data?.customers ?? []
  const lists = list.data?.lists ?? []
  const filters = Object.fromEntries(FILTERS.filter((name) => name !== 'sort' && searchParams.get(name)).map((name) => [name, searchParams.get(name)]))
  const selection = allInFilter ? { filters } : { ids: [...selected] }
  const selectedCount = allInFilter ? customers.length : selected.size
  const allOnPage = customers.length > 0 && customers.every((customer) => selected.has(customer.id))

  // Removing goes to "Recent verwijderd" (30 days, can be put back). With "all in this filter" it takes the
  // customers shown in the list.
  async function removeSelected() {
    const ids = allInFilter ? customers.map((customer) => customer.id) : [...selected]
    setDeleting(true)
    try {
      const result = await adminApi('/mailing/klanten/verwijderen', { method: 'POST', body: { ids } })
      deleteRef.current?.close()
      showFlash(`${result.count} ${result.count === 1 ? 'klant' : 'klanten'} verwijderd. Terugzetten kan 30 dagen onder Recent verwijderd.`)
      setSelected(new Set())
      setAllInFilter(false)
      refresh()
    } catch (error) {
      deleteRef.current?.close()
      showFlash(errorMessage(error), 'error')
    } finally {
      setDeleting(false)
    }
  }

  function toggle(id) {
    setAllInFilter(false)
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div>
      {flash}
      <div className="mb-4 flex flex-wrap gap-2">
        <ActionButton size="sm" variant={panel === 'add' ? 'dark' : 'secondary'} onClick={() => setPanel(panel === 'add' ? null : 'add')} aria-expanded={panel === 'add'}>
          Klant toevoegen
        </ActionButton>
        <ActionButton size="sm" variant={panel === 'import' ? 'dark' : 'secondary'} onClick={() => setPanel(panel === 'import' ? null : 'import')} aria-expanded={panel === 'import'}>
          Importeren
        </ActionButton>
        <ActionButton size="sm" variant="secondary" onClick={processNow} disabled={processing || !overview.processingAllowed}>
          {processing ? 'Bezig met verwerken...' : 'Nu verwerken'}
        </ActionButton>
        <a href={`/api/beheer/mailing/klanten.csv${query ? `?${query}` : ''}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })} download>
          CSV van deze selectie
        </a>
        <Link to="/beheer/mailing/verwijderd" className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          Recent verwijderd ({overview.deletedCount ?? 0})
        </Link>
      </div>

      {panel === 'add' && (
        <Panel className="mb-6">
          <h2 className="mb-4 text-lg font-semibold">Klant toevoegen</h2>
          <CustomerForm
            overview={overview}
            lists={lists}
            onCancel={() => setPanel(null)}
            onSaved={(result) => {
              showFlash(['Klant toegevoegd.', ...result.warnings].join(' '), result.warnings.length ? 'error' : 'success')
              setPanel(null)
              refresh()
            }}
          />
        </Panel>
      )}
      {panel === 'import' && (
        <Panel className="mb-6">
          <ImportPanel
            overview={overview}
            lists={lists}
            onDone={(result) => {
              showFlash(`${result.added} ${result.added === 1 ? 'klant' : 'klanten'} geïmporteerd${result.skipped.length ? `, ${result.skipped.length} overgeslagen` : ''}. Er is nog niets verstuurd.`)
              setPanel(null)
              refresh()
            }}
          />
        </Panel>
      )}

      <Panel className="mb-6">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <label className="col-span-2 grid gap-1 text-sm font-medium text-ink-700">
            Zoeken op naam, e-mail of kenteken
            <input type="search" className={inputClass} value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Dealer
            <select className={inputClass} value={searchParams.get('dealer') ?? ''} onChange={(event) => setFilter('dealer', event.target.value)}>
              <option value="">Alle</option>
              {overview.dealers.map((dealer) => (
                <option key={dealer.id} value={dealer.id}>
                  {dealer.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Merk
            <select className={inputClass} value={searchParams.get('merk') ?? ''} onChange={(event) => setFilter('merk', event.target.value)}>
              <option value="">Alle</option>
              {overview.brands
                .filter((brand) => brand.active)
                .map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Status
            <select className={inputClass} value={searchParams.get('status') ?? ''} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">Alle</option>
              {Object.entries(MAILING_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Lijst
            <select className={inputClass} value={searchParams.get('lijst') ?? ''} onChange={(event) => setFilter('lijst', event.target.value)}>
              <option value="">Alle</option>
              {lists
                .filter((item) => item.name)
                .map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} ({item.count})
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Sorteren
            <select className={inputClass} value={searchParams.get('sort') ?? 'naam'} onChange={(event) => setFilter('sort', event.target.value === 'naam' ? '' : event.target.value)}>
              {SORTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {query && (
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSearchParams({}, { replace: true })
                }}
                className="text-sm font-semibold text-flare-700 underline underline-offset-4 hover:text-flare-800"
              >
                Filters wissen
              </button>
            </div>
          )}
        </form>
      </Panel>

      <LoadState state={list}>
        {(data) =>
          data.customers.length === 0 ? (
            <p className="text-ink-700">Geen klanten gevonden.</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm font-medium text-ink-800">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-flare-700"
                    checked={allOnPage}
                    onChange={() => {
                      setAllInFilter(false)
                      setSelected(allOnPage ? new Set() : new Set(customers.map((customer) => customer.id)))
                    }}
                  />
                  Alles in deze filter selecteren ({data.customers.length}
                  {data.truncated ? '+' : ''})
                </label>
                <p className="text-sm text-ink-500" role="status">
                  {data.customers.length} {data.customers.length === 1 ? 'klant' : 'klanten'}
                  {data.truncated ? ' (alleen de eerste 2000, verfijn de filters)' : ''}
                </p>
              </div>
              {allOnPage && data.truncated && !allInFilter && (
                <p className="mb-3 text-sm">
                  <button type="button" onClick={() => setAllInFilter(true)} className="font-semibold text-flare-700 underline underline-offset-4">
                    Selecteer alle klanten in deze filter, ook die niet getoond worden
                  </button>
                </p>
              )}
              <ul className="grid gap-2 pb-24">
                {data.customers.map((customer) => (
                  <li
                    key={customer.id}
                    className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-base"
                  >
                    <input
                      type="checkbox"
                      aria-label={`Selecteer ${customer.name || customer.licensePlateFormatted}`}
                      className="mt-1 h-5 w-5 accent-flare-700"
                      checked={allInFilter || selected.has(customer.id)}
                      onChange={() => toggle(customer.id)}
                    />
                    <Link
                      to={`/beheer/mailing/klanten/${customer.id}`}
                      className="grid min-w-0 gap-1 rounded-lg focus-visible:ring-offset-white sm:grid-cols-[minmax(0,1.3fr)_8rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink-950">{customer.name || 'Geen naam'}</span>
                        <span className="block truncate text-sm text-ink-600">{customer.email}</span>
                      </span>
                      <span className="flex items-center gap-1.5 font-heading font-semibold tracking-wider text-ink-950">
                        {customer.licensePlateFormatted}
                        <FuelIcons fuel={customer.rdw.fuel} />
                      </span>
                      <span className="min-w-0 text-sm text-ink-600">
                        <span className="block truncate">
                          {customer.dealer.name}, {customer.brand.name}
                        </span>
                        {customer.list && <span className="block truncate">Lijst: {customer.list}</span>}
                      </span>
                      <span className="grid justify-items-start gap-1 sm:justify-items-end">
                        <MailingStatusBadge status={customer.status} bookedBy={customer.bookedBy} />
                        {customer.nextStep && customer.status !== 'ingepland' && (
                          <span className="text-xs text-ink-500">
                            {MAILING_STEP_LABELS[customer.nextStep]}: {customer.nextStep === 'uitnodiging' ? 'bij de volgende ronde' : when(customer.nextSendAt)}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </LoadState>

      {selectedCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-200 bg-white/95 shadow-floating backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="text-sm font-medium text-ink-900" role="status">
              {allInFilter ? 'Alle klanten in deze filter' : `${selectedCount} ${selectedCount === 1 ? 'klant' : 'klanten'}`} geselecteerd
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelected(new Set())
                  setAllInFilter(false)
                }}
              >
                Selectie wissen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => deleteRef.current?.open()}>
                Verwijderen
              </ActionButton>
              <ActionButton size="sm" onClick={() => sendRef.current?.open()}>
                Uitnodiging versturen
              </ActionButton>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        ref={deleteRef}
        title={`${selectedCount} ${selectedCount === 1 ? 'klant' : 'klanten'} verwijderen?`}
        confirmLabel="Verwijderen"
        confirmVariant="danger"
        onConfirm={removeSelected}
        busy={deleting}
      >
        <p>
          {selectedCount === 1 ? 'De klant staat' : 'Ze staan'} 30 dagen onder Recent verwijderd en {selectedCount === 1 ? 'kan' : 'kunnen'} daar worden teruggezet. Er
          gaan geen mails meer naar {selectedCount === 1 ? 'deze klant' : 'deze klanten'}. Daarna {selectedCount === 1 ? 'wordt de klant' : 'worden ze'} definitief verwijderd.
        </p>
      </ConfirmDialog>
      <SendDialog
        ref={sendRef}
        selection={selection}
        onSent={(result) => {
          const queued = `${result.queued} ${result.queued === 1 ? 'uitnodiging' : 'uitnodigingen'} in de wachtrij gezet.`
          showFlash([queued, runSummaryText(result.run)].filter(Boolean).join(' '), result.run?.stopped === 'mailservice' ? 'error' : 'success')
          setSelected(new Set())
          setAllInFilter(false)
          refresh()
        }}
      />
    </div>
  )
}

export default CustomersTab
