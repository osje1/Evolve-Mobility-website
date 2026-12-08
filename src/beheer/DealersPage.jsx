import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import { ApiError } from '../lib/apiClient.js'
import { adminApi, errorMessage } from './adminApi.js'
import BrandCombobox from './BrandCombobox.jsx'
import AddressFields, { EMPTY_ADDRESS, addressFromLocation, addressToBody } from './AddressFields.jsx'
import { ConfirmDialog, CopyButton, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { filterOptions } from '../../shared/search.js'

function describeError(error) {
  if (error instanceof ApiError && error.data?.fields) {
    const details = Object.values(error.data.fields).filter((value) => typeof value === 'string')
    return details.length ? details.join(' ') : error.data.message
  }
  return errorMessage(error)
}

function ErrorText({ error }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  )
}

// Applies a value or an updater function to one item of a list.
function updateAt(list, index, next) {
  return list.map((item, position) => (position === index ? (typeof next === 'function' ? next(item) : next) : item))
}

// Creates a brand from the pick list and returns it, so it can be selected straight away.
function useBrandCreator(onBrandCreated) {
  return async (name) => {
    try {
      const brand = await adminApi('/merken', { method: 'POST', body: { naam: name } })
      onBrandCreated(brand)
      return brand
    } catch {
      return null
    }
  }
}

function LinkBlock({ dealer, highlight = false }) {
  if (!dealer.link) {
    return (
      <p className="text-sm text-red-700">De klantlink kan niet worden getoond (andere ACCESS_CODE_KEY). Vernieuw de code om een nieuwe link te maken.</p>
    )
  }
  return (
    <div className={`grid gap-2 rounded-2xl p-3 sm:p-4 ${highlight ? 'border border-emerald-200 bg-emerald-50' : 'bg-ink-50'}`}>
      <p className="text-sm font-semibold text-ink-800">Klantlink voor {dealer.name}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly
          value={dealer.link}
          className={`${inputClass} font-mono text-xs sm:text-xs`}
          aria-label={`Klantlink ${dealer.name}`}
          onFocus={(event) => event.target.select()}
        />
        <CopyButton text={dealer.link} label="Kopieer link" copiedLabel="Link gekopieerd" variant="primary" size="md" />
      </div>
    </div>
  )
}

function NewDealerForm({ brands, onBrandCreated, onCreated, onCancel }) {
  const [name, setName] = useState('')
  const [brandIds, setBrandIds] = useState([])
  const [locations, setLocations] = useState([EMPTY_ADDRESS])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const createBrand = useBrandCreator(onBrandCreated)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const dealer = await adminApi('/dealers', { method: 'POST', body: { naam: name, merkIds: brandIds, vestigingen: locations.map(addressToBody) } })
      onCreated(dealer)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-5" aria-label="Nieuwe dealer">
      <h2 className="text-xl font-semibold">Nieuwe dealer</h2>
      <ErrorText error={error} />
      <label className="grid gap-1 text-sm font-medium text-ink-700">
        Naam van de dealer
        <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} required placeholder="Bijvoorbeeld Gomes" />
      </label>
      <BrandCombobox label="Merken" options={brands.filter((brand) => brand.active)} value={brandIds} onChange={setBrandIds} multiple onCreate={createBrand} />
      <div className="grid gap-3">
        <h3 className="text-base font-semibold">Vestigingen</h3>
        {locations.map((location, index) => (
          <div key={index} className="grid gap-2">
            <AddressFields title={`Vestiging ${index + 1}`} value={location} onChange={(next) => setLocations((list) => updateAt(list, index, next))} />
            {locations.length > 1 && (
              <ActionButton size="sm" variant="ghost" onClick={() => setLocations((list) => list.filter((_, position) => position !== index))}>
                Vestiging {index + 1} weghalen
              </ActionButton>
            )}
          </div>
        ))}
        <ActionButton size="sm" variant="secondary" onClick={() => setLocations((list) => [...list, EMPTY_ADDRESS])}>
          + Nog een vestiging
        </ActionButton>
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionButton type="submit" disabled={busy}>
          {busy ? 'Bezig...' : 'Dealer aanmaken'}
        </ActionButton>
        <ActionButton variant="secondary" onClick={onCancel}>
          Annuleren
        </ActionButton>
      </div>
    </form>
  )
}

function LocationItem({ location, onSaved }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const dealer = await adminApi(`/vestigingen/${location.id}`, { method: 'PATCH', body: { ...addressToBody(form), actief: form.actief } })
      setForm(null)
      onSaved(dealer, `Vestiging ${form.naam} opgeslagen.`)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  if (!form) {
    return (
      <li className="flex flex-col gap-2 rounded-xl border border-ink-100 p-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="text-sm">
          <p className="font-semibold text-ink-950">
            {location.name} {!location.active && <span className="text-xs font-semibold text-ink-500">(niet actief)</span>}
          </p>
          <p className="text-ink-700">
            {location.street}, {location.postalCode} {location.city}
          </p>
          {location.directions && <p className="text-ink-500">{location.directions}</p>}
        </div>
        <ActionButton
          size="sm"
          variant="secondary"
          onClick={() => setForm({ ...addressFromLocation(location), actief: location.active })}
          aria-label={`Vestiging ${location.name} bewerken`}
        >
          Bewerken
        </ActionButton>
      </li>
    )
  }
  return (
    <li>
      <form onSubmit={save} className="grid gap-3" aria-label={`Vestiging ${location.name} bewerken`}>
        <ErrorText error={error} />
        <AddressFields value={form} onChange={(next) => setForm((current) => (typeof next === 'function' ? next(current) : next))} />
        <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
          <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={form.actief} onChange={(event) => setForm({ ...form, actief: event.target.checked })} />
          Actief (klanten kunnen deze vestiging kiezen)
        </label>
        <div className="flex gap-2">
          <ActionButton type="submit" size="sm" disabled={busy}>
            Opslaan
          </ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => setForm(null)}>
            Annuleren
          </ActionButton>
        </div>
      </form>
    </li>
  )
}

function DealerCard({ dealer, brands, onSaved, onBrandCreated, highlight }) {
  const [editing, setEditing] = useState(null)
  const [newLocation, setNewLocation] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const renewRef = useRef(null)
  const createBrand = useBrandCreator(onBrandCreated)

  async function call(path, method, body, message, after) {
    setBusy(true)
    setError(null)
    try {
      const updated = await adminApi(path, { method, body })
      after?.()
      onSaved(updated, message)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel aria-label={`Dealer ${dealer.name}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">
            {dealer.name}{' '}
            {!dealer.active && <span className="ml-1 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-semibold text-ink-700">niet actief</span>}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Merken van ${dealer.name}`}>
            {dealer.brands.length === 0 && <li className="text-sm text-ink-500">Nog geen merk gekoppeld</li>}
            {dealer.brands.map((brand) => (
              <li key={brand.id} className="rounded-full border border-flare-200 bg-flare-50 px-3 py-1 text-sm font-medium text-flare-900">
                {brand.name}
              </li>
            ))}
          </ul>
        </div>
        {!editing && (
          <ActionButton
            size="sm"
            variant="secondary"
            onClick={() => setEditing({ naam: dealer.name, merkIds: dealer.brands.map((brand) => brand.id), actief: dealer.active })}
            aria-label={`Dealer ${dealer.name} bewerken`}
          >
            Naam en merken
          </ActionButton>
        )}
      </div>

      <ErrorText error={error} />

      {editing && (
        <form
          className="mt-4 grid gap-4 rounded-xl border border-flare-200 p-3 sm:p-4"
          aria-label={`Dealer ${dealer.name} bewerken`}
          onSubmit={(event) => {
            event.preventDefault()
            call(`/dealers/${dealer.id}`, 'PATCH', editing, `Dealer ${editing.naam} opgeslagen.`, () => setEditing(null))
          }}
        >
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Naam van de dealer
            <input className={inputClass} value={editing.naam} onChange={(event) => setEditing({ ...editing, naam: event.target.value })} required />
          </label>
          <BrandCombobox
            label="Merken"
            options={brands.filter((brand) => brand.active)}
            value={editing.merkIds}
            onChange={(merkIds) => setEditing((current) => ({ ...current, merkIds }))}
            multiple
            onCreate={createBrand}
          />
          <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
            <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={editing.actief} onChange={(event) => setEditing({ ...editing, actief: event.target.checked })} />
            Actief (bij uit werkt de klantlink niet)
          </label>
          <div className="flex gap-2">
            <ActionButton type="submit" size="sm" disabled={busy}>
              Opslaan
            </ActionButton>
            <ActionButton size="sm" variant="secondary" onClick={() => setEditing(null)}>
              Annuleren
            </ActionButton>
          </div>
        </form>
      )}

      <div className="mt-4">
        <LinkBlock dealer={dealer} highlight={highlight} />
        <button
          type="button"
          onClick={() => renewRef.current?.open()}
          className="mt-2 text-sm font-medium text-ink-600 underline underline-offset-4 hover:text-ink-950"
        >
          Code vernieuwen
        </button>
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-sm font-semibold text-ink-700">Vestigingen</h3>
        <ul className="grid gap-2">
          {dealer.locations.map((location) => (
            <LocationItem key={location.id} location={location} onSaved={onSaved} />
          ))}
        </ul>
        {newLocation ? (
          <form
            className="mt-3 grid gap-3"
            aria-label={`Vestiging toevoegen aan ${dealer.name}`}
            onSubmit={(event) => {
              event.preventDefault()
              call(`/dealers/${dealer.id}/vestigingen`, 'POST', addressToBody(newLocation), `Vestiging ${newLocation.naam} toegevoegd.`, () => setNewLocation(null))
            }}
          >
            <AddressFields title="Nieuwe vestiging" value={newLocation} onChange={(next) => setNewLocation((current) => (typeof next === 'function' ? next(current) : next))} />
            <div className="flex gap-2">
              <ActionButton type="submit" size="sm" disabled={busy}>
                Toevoegen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => setNewLocation(null)}>
                Annuleren
              </ActionButton>
            </div>
          </form>
        ) : (
          <ActionButton size="sm" variant="ghost" className="mt-2" onClick={() => setNewLocation(EMPTY_ADDRESS)}>
            + Vestiging toevoegen
          </ActionButton>
        )}
      </div>

      <ConfirmDialog
        ref={renewRef}
        title="Code vernieuwen"
        confirmLabel="Code vernieuwen"
        confirmVariant="danger"
        busy={busy}
        onConfirm={() => call(`/dealers/${dealer.id}/code-vernieuwen`, 'POST', {}, `Nieuwe link voor ${dealer.name} aangemaakt.`, () => renewRef.current?.close())}
      >
        <p className="text-ink-700">
          Er komt een nieuwe link voor {dealer.name}. <strong>De oude link werkt daarna direct niet meer.</strong> Klanten die de oude link nog hebben, moeten de
          nieuwe krijgen. Bestaande boekingen blijven gewoon staan.
        </p>
      </ConfirmDialog>
    </Panel>
  )
}

function BrandsPanel({ brands, onChanged }) {
  const [search, setSearch] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)

  async function run(path, method, body, message, after) {
    setBusy(true)
    setError(null)
    try {
      await adminApi(path, { method, body })
      after?.()
      onChanged(message)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  const visible = filterOptions(brands, search)
  return (
    <Panel aria-label="Merken beheren">
      <details>
        <summary className="cursor-pointer text-lg font-semibold">Merken beheren ({brands.length})</summary>
        <div className="mt-4 grid gap-3">
          <p className="text-sm text-ink-600">Hernoem een merk, zet het uit als het niet meer gekozen mag worden, of voeg een merk toe dat ontbreekt.</p>
          <ErrorText error={error} />
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Zoek of voeg toe
            <input className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          {search.trim() && !brands.some((brand) => brand.name.toLowerCase() === search.trim().toLowerCase()) && (
            <ActionButton size="sm" disabled={busy} onClick={() => run('/merken', 'POST', { naam: search.trim() }, `Merk ${search.trim()} toegevoegd.`, () => setSearch(''))}>
              Merk "{search.trim()}" toevoegen
            </ActionButton>
          )}
          <ul className="grid max-h-96 gap-1 overflow-auto">
            {visible.map((brand) => (
              <li key={brand.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-100 p-2 pl-3">
                {editing?.id === brand.id ? (
                  <form
                    className="flex flex-1 flex-wrap items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      run(`/merken/${brand.id}`, 'PATCH', { naam: editing.naam, actief: brand.active }, `Merk ${editing.naam} opgeslagen.`, () => setEditing(null))
                    }}
                  >
                    <input className={`${inputClass} max-w-xs`} aria-label="Naam van het merk" value={editing.naam} onChange={(event) => setEditing({ ...editing, naam: event.target.value })} required />
                    <ActionButton type="submit" size="sm" disabled={busy}>
                      Opslaan
                    </ActionButton>
                    <ActionButton size="sm" variant="secondary" onClick={() => setEditing(null)}>
                      Annuleren
                    </ActionButton>
                  </form>
                ) : (
                  <>
                    <span className="text-sm font-medium text-ink-950">
                      {brand.name} {!brand.active && <span className="text-xs text-ink-500">(uit)</span>}
                    </span>
                    <span className="flex gap-1">
                      <ActionButton size="sm" variant="ghost" onClick={() => setEditing({ id: brand.id, naam: brand.name })} aria-label={`Merk ${brand.name} hernoemen`}>
                        Hernoemen
                      </ActionButton>
                      <ActionButton
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Merk ${brand.name} ${brand.active ? 'uitzetten' : 'aanzetten'}`}
                        onClick={() => run(`/merken/${brand.id}`, 'PATCH', { naam: brand.name, actief: !brand.active }, `Merk ${brand.name} ${brand.active ? 'uitgezet' : 'aangezet'}.`)}
                      >
                        {brand.active ? 'Uitzetten' : 'Aanzetten'}
                      </ActionButton>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      </details>
    </Panel>
  )
}

function DealersPage() {
  const state = useAdminData('/dealers')
  const [flash, showFlash] = useFlash()
  const [creating, setCreating] = useState(false)
  const [createdId, setCreatedId] = useState(null)

  function replaceDealer(updated, message) {
    const data = state.data
    const exists = data.dealers.some((dealer) => dealer.id === updated.id)
    const dealers = exists ? data.dealers.map((dealer) => (dealer.id === updated.id ? updated : dealer)) : [...data.dealers, updated]
    state.setData({ ...data, dealers: dealers.sort((x, y) => x.name.localeCompare(y.name, 'nl')) })
    if (message) showFlash(message)
  }

  function addBrand(brand) {
    const data = state.data
    state.setData({ ...data, brands: [...data.brands, brand].sort((x, y) => x.name.localeCompare(y.name, 'nl')) })
  }

  return (
    <div>
      <PageHeader title="Dealers en merken">
        {!creating && (
          <ActionButton size="sm" onClick={() => setCreating(true)}>
            Nieuwe dealer toevoegen
          </ActionButton>
        )}
      </PageHeader>
      {flash}
      <LoadState state={state}>
        {(data) => {
          const created = data.dealers.find((dealer) => dealer.id === createdId)
          const others = data.dealers.filter((dealer) => dealer.id !== createdId)
          return (
            <div className="grid gap-6">
              {creating && (
                <Panel>
                  <NewDealerForm
                    brands={data.brands}
                    onBrandCreated={addBrand}
                    onCancel={() => setCreating(false)}
                    onCreated={(dealer) => {
                      setCreating(false)
                      setCreatedId(dealer.id)
                      replaceDealer(dealer, null)
                      window.scrollTo({ top: 0 })
                    }}
                  />
                </Panel>
              )}
              {created && (
                <div className="grid gap-3">
                  <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                    <p className="font-semibold">Dealer {created.name} is aangemaakt. De klantlink werkt direct.</p>
                    <p className="mt-1 text-sm">
                      Zet nu een dag open in de{' '}
                      <Link to="/beheer/agenda" className="font-semibold underline underline-offset-4">
                        Agenda
                      </Link>
                      , anders ziet de klant nog geen datums.
                    </p>
                  </div>
                  <DealerCard dealer={created} brands={data.brands} onSaved={replaceDealer} onBrandCreated={addBrand} highlight />
                </div>
              )}
              {data.dealers.length === 0 && !creating && (
                <Panel>
                  <p className="text-ink-700">Er zijn nog geen dealers. Klik op "Nieuwe dealer toevoegen" om te beginnen.</p>
                </Panel>
              )}
              {others.map((dealer) => (
                <DealerCard key={dealer.id} dealer={dealer} brands={data.brands} onSaved={replaceDealer} onBrandCreated={addBrand} />
              ))}
              <BrandsPanel
                brands={data.brands}
                onChanged={(message) => {
                  showFlash(message)
                  state.reload()
                }}
              />
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

export default DealersPage
