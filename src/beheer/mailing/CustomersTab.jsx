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
import ResumeDialog, { resumeResultText } from './ResumeDialog.jsx'
import MailingStatusBadge from './MailingStatusBadge.jsx'
import { runSummaryText, stoppedText, when } from './format.js'

const FILTERS = ['dealer', 'merk', 'status', 'lijst', 'zoek', 'uitnodigingen', 'sort']
// The list loads in parts; "Meer laden" shows the next part.
const PAGE_SIZE = 50
const MAX_SHOWN = 2000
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
  const [shown, setShown] = useState(PAGE_SIZE)
  const list = useAdminData(`/mailing/klanten?${query ? `${query}&` : ''}limit=${shown}`)
  const [flash, showFlash] = useFlash()
  const [panel, setPanel] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [allInFilter, setAllInFilter] = useState(false)
  const [processing, setProcessing] = useState(false)
  const sendRef = useRef(null)
  const deleteRef = useRef(null)
  const stopRef = useRef(null)
  const resumeRef = useRef(null)
  const [deleting, setDeleting] = useState(false)
  const [stopping, setStopping] = useState(false)
  // The list names come with the first part only; kept while more parts load.
  const [lists, setLists] = useState([])
  useEffect(() => {
    if (list.data?.lists) setLists(list.data.lists)
  }, [list.data])

  // A new filter starts a new selection and the first part of the list.
  useEffect(() => {
    setSelected(new Set())
    setAllInFilter(false)
    setShown(PAGE_SIZE)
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
  // The delayed search uses the setFilter of the latest render: an older one would put back the filters of
  // that moment and undo a filter chosen while typing.
  const latestSetFilter = useRef(setFilter)
  latestSetFilter.current = setFilter
  useEffect(() => () => clearTimeout(searchTimer.current), [])
  function onSearch(value) {
    setSearch(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => latestSetFilter.current('zoek', value.trim()), 300)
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
  const total = list.data?.total ?? customers.length
  const loadingMore = Boolean(list.data?.hasMore) && customers.length < shown
  const filters = Object.fromEntries(FILTERS.filter((name) => name !== 'sort' && searchParams.get(name)).map((name) => [name, searchParams.get(name)]))
  // "All in this filter" is handled by the server, so it also covers customers that are not loaded yet.
  const selection = allInFilter ? { filters } : { ids: [...selected] }
  const selectedCount = allInFilter ? total : selected.size
  const allSelected = allInFilter || (customers.length > 0 && total === customers.length && customers.every((customer) => selected.has(customer.id)))

  function clearSelection() {
    setSelected(new Set())
    setAllInFilter(false)
  }

  // Removing goes to "Recent verwijderd" (30 days, can be put back).
  async function removeSelected() {
    setDeleting(true)
    try {
      const result = await adminApi('/mailing/klanten/verwijderen', { method: 'POST', body: selection })
      deleteRef.current?.close()
      showFlash(`${result.count} ${result.count === 1 ? 'klant' : 'klanten'} verwijderd. Terugzetten kan 30 dagen onder Recent verwijderd.`)
      clearSelection()
      refresh()
    } catch (error) {
      deleteRef.current?.close()
      showFlash(errorMessage(error), 'error')
    } finally {
      setDeleting(false)
    }
  }

  // Stop uitnodigingen: no invitation and no reminder any more, also not automatically.
  async function stopSelected() {
    setStopping(true)
    try {
      const result = await adminApi('/mailing/klanten/stoppen', { method: 'POST', body: selection })
      stopRef.current?.close()
      const parts = [`Uitnodigingen gestopt voor ${result.stopped} ${result.stopped === 1 ? 'klant' : 'klanten'}.`]
      if (result.alreadyStopped) parts.push(`${result.alreadyStopped} ${result.alreadyStopped === 1 ? 'was' : 'waren'} al gestopt.`)
      if (result.unsubscribed) parts.push(`${result.unsubscribed} ${result.unsubscribed === 1 ? 'heeft' : 'hebben'} zich zelf afgemeld.`)
      showFlash(parts.join(' '))
      clearSelection()
      refresh()
    } catch (error) {
      stopRef.current?.close()
      showFlash(errorMessage(error), 'error')
    } finally {
      setStopping(false)
    }
  }

  function toggle(id) {
    // Unticking one customer after "all in this filter": the loaded customers stay selected, except this one.
    const base = allInFilter ? new Set(customers.map((customer) => customer.id)) : selected
    setAllInFilter(false)
    const next = new Set(base)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  return (
    <div>
      {flash}
      <div className="mb-4 flex flex-wrap gap-2">
        <ActionButton
          size="sm"
          variant={panel === 'add' ? 'dark' : 'secondary'}
          onClick={() => setPanel(panel === 'add' ? null : 'add')}
          aria-expanded={panel === 'add'}
          disabled={!overview.loaded}
        >
          Klant toevoegen
        </ActionButton>
        <ActionButton
          size="sm"
          variant={panel === 'import' ? 'dark' : 'secondary'}
          onClick={() => setPanel(panel === 'import' ? null : 'import')}
          aria-expanded={panel === 'import'}
          disabled={!overview.loaded}
        >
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
        <form role="search" onSubmit={(event) => event.preventDefault()} className="grid grid-cols-2 gap-3 lg:grid-cols-8">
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
            Uitnodigingen
            <select className={inputClass} value={searchParams.get('uitnodigingen') ?? ''} onChange={(event) => setFilter('uitnodigingen', event.target.value)}>
              <option value="">Alle</option>
              <option value="actief">Uitnodigingen actief</option>
              <option value="gestopt">Uitnodigingen gestopt</option>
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
                    checked={allSelected}
                    onChange={() => {
                      if (allSelected) clearSelection()
                      else {
                        setSelected(new Set())
                        setAllInFilter(true)
                      }
                    }}
                  />
                  Alles in deze filter selecteren ({total})
                </label>
                <p className="text-sm text-ink-500" role="status">
                  {data.customers.length < total ? `${data.customers.length} van ${total} klanten getoond` : `${total} ${total === 1 ? 'klant' : 'klanten'}`}
                </p>
              </div>
              <ul className="grid gap-2">
                {data.customers.map((customer) => {
                  const stopped = stoppedText(customer)
                  return (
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
                          {stopped && (
                            <span className="mt-0.5 block text-xs font-medium text-red-800" data-testid="gestopt-label">
                              {stopped}
                            </span>
                          )}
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
                  )
                })}
              </ul>
              {data.hasMore && shown < MAX_SHOWN && (
                <div className="mt-4 flex justify-center">
                  <ActionButton size="sm" variant="secondary" onClick={() => setShown((current) => Math.min(MAX_SHOWN, current + PAGE_SIZE))} disabled={loadingMore}>
                    {loadingMore ? 'Bezig met laden...' : `Meer laden (nog ${total - data.customers.length})`}
                  </ActionButton>
                </div>
              )}
              {data.hasMore && shown >= MAX_SHOWN && <p className="mt-4 text-center text-sm text-ink-600">De eerste {MAX_SHOWN} worden getoond. Verfijn de filters.</p>}
              <div className="h-24" aria-hidden="true" />
            </>
          )
        }
      </LoadState>

      {selectedCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-200 bg-white/95 shadow-floating backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="text-sm font-medium text-ink-900" role="status">
              {selectedCount} {selectedCount === 1 ? 'klant' : 'klanten'} geselecteerd
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton size="sm" variant="ghost" onClick={clearSelection}>
                Selectie wissen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => deleteRef.current?.open()}>
                Verwijderen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => stopRef.current?.open()}>
                Stop uitnodigingen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => resumeRef.current?.open()}>
                Hervat uitnodigingen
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
      <ConfirmDialog
        ref={stopRef}
        title={`Uitnodigingen stoppen voor ${selectedCount} ${selectedCount === 1 ? 'klant' : 'klanten'}?`}
        confirmLabel="Stop uitnodigingen"
        onConfirm={stopSelected}
        busy={stopping}
      >
        <p>
          {selectedCount === 1 ? 'Deze klant krijgt' : 'Deze klanten krijgen'} geen uitnodiging en geen herinnering meer, ook niet automatisch. Een mail die al klaarstaat,
          wordt overgeslagen. Boekt een klant toch, dan gaat de bevestiging van de afspraak gewoon uit. Hervatten kan altijd.
        </p>
      </ConfirmDialog>
      <ResumeDialog
        ref={resumeRef}
        selection={selection}
        onDone={(result) => {
          showFlash(resumeResultText(result))
          clearSelection()
          refresh()
        }}
      />
      <SendDialog
        ref={sendRef}
        selection={selection}
        onSent={(result) => {
          const queued = `${result.queued} ${result.queued === 1 ? 'uitnodiging' : 'uitnodigingen'} in de wachtrij gezet.`
          showFlash([queued, runSummaryText(result.run)].filter(Boolean).join(' '), result.run?.stopped === 'mailservice' ? 'error' : 'success')
          clearSelection()
          refresh()
        }}
      />
    </div>
  )
}

export default CustomersTab
