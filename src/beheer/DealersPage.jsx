import { useRef, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import { ApiError } from '../lib/apiClient.js'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, CopyButton, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'

function describeError(error) {
  if (error instanceof ApiError && error.data?.fields) {
    const details = Object.values(error.data.fields).filter((value) => typeof value === 'string')
    return details.length ? details.join(' ') : error.data.message
  }
  return errorMessage(error)
}

function Input({ label, optional, ...props }) {
  return (
    <label className="grid gap-1 text-sm font-medium text-ink-700">
      <span>
        {label}
        {optional && <span className="font-normal text-ink-500"> (optioneel)</span>}
      </span>
      <input className={inputClass} {...props} />
    </label>
  )
}

function ErrorText({ error }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {error}
    </p>
  )
}

function BrandCheckboxes({ brands, value, onChange }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-ink-700">Merken</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {brands.map((brand) => (
          <label key={brand.id} className="flex items-center gap-2 text-sm text-ink-800">
            <input
              type="checkbox"
              className="h-5 w-5 accent-flare-700"
              checked={value.includes(brand.id)}
              onChange={(event) => onChange(event.target.checked ? [...value, brand.id] : value.filter((id) => id !== brand.id))}
            />
            {brand.name}
            {!brand.active && <span className="text-xs text-ink-500">(niet actief)</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const emptyLocation = { naam: '', straat: '', postcode: '', plaats: '', aanwijzingen: '' }

function LocationFields({ value, onChange, prefix }) {
  const set = (field) => (event) => onChange({ ...value, [field]: event.target.value })
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Input label={`${prefix}naam`} value={value.naam} onChange={set('naam')} required />
      <Input label="Straat en huisnummer" value={value.straat} onChange={set('straat')} required />
      <Input label="Postcode" value={value.postcode} onChange={set('postcode')} required />
      <Input label="Plaats" value={value.plaats} onChange={set('plaats')} required />
      <label className="grid gap-1 text-sm font-medium text-ink-700 sm:col-span-2">
        <span>
          Aanwijzingen voor de klant <span className="font-normal text-ink-500">(optioneel, bijvoorbeeld: meld u bij de receptie)</span>
        </span>
        <textarea rows={2} className={inputClass} value={value.aanwijzingen ?? ''} onChange={set('aanwijzingen')} maxLength={500} />
      </label>
    </div>
  )
}

function NewDealerForm({ brands, onCreated }) {
  const [form, setForm] = useState({ naam: '', merkIds: [], contactpersoon: '', contactEmail: '', notities: '' })
  const [location, setLocation] = useState(emptyLocation)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const dealer = await adminApi('/dealers', { method: 'POST', body: { ...form, vestiging: location } })
      onCreated(dealer)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" aria-label="Nieuwe dealer">
      <h2 className="text-lg font-semibold">Nieuwe dealer</h2>
      <ErrorText error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Naam van de dealer" value={form.naam} onChange={set('naam')} required />
        <Input label="Contactpersoon" optional value={form.contactpersoon} onChange={set('contactpersoon')} />
        <Input label="E-mail contactpersoon" optional type="email" value={form.contactEmail} onChange={set('contactEmail')} />
        <Input label="Notities" optional value={form.notities} onChange={set('notities')} />
      </div>
      <BrandCheckboxes brands={brands} value={form.merkIds} onChange={(merkIds) => setForm({ ...form, merkIds })} />
      <h3 className="pt-2 text-base font-semibold">Eerste vestiging</h3>
      <LocationFields value={location} onChange={setLocation} prefix="Vestiging" />
      <ActionButton type="submit" disabled={busy}>
        {busy ? 'Bezig...' : 'Dealer aanmaken'}
      </ActionButton>
    </form>
  )
}

function LocationItem({ location, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  function start() {
    setForm({ naam: location.name, straat: location.street, postcode: location.postalCode, plaats: location.city, aanwijzingen: location.directions ?? '', actief: location.active })
    setEditing(true)
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const dealer = await adminApi(`/vestigingen/${location.id}`, { method: 'PATCH', body: form })
      setEditing(false)
      onSaved(dealer, `Vestiging ${form.naam} opgeslagen.`)
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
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
        <ActionButton size="sm" variant="secondary" onClick={start} aria-label={`Vestiging ${location.name} bewerken`}>
          Bewerken
        </ActionButton>
      </li>
    )
  }
  return (
    <li className="rounded-xl border border-flare-200 p-3">
      <form onSubmit={save} className="grid gap-3" aria-label={`Vestiging ${location.name} bewerken`}>
        <ErrorText error={error} />
        <LocationFields value={form} onChange={setForm} prefix="Vestiging" />
        <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
          <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={form.actief} onChange={(event) => setForm({ ...form, actief: event.target.checked })} />
          Actief
        </label>
        <div className="flex gap-2">
          <ActionButton type="submit" size="sm" disabled={busy}>
            Opslaan
          </ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => setEditing(false)}>
            Annuleren
          </ActionButton>
        </div>
      </form>
    </li>
  )
}

function DealerCard({ dealer, brands, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(null)
  const [adding, setAdding] = useState(false)
  const [newLocation, setNewLocation] = useState(emptyLocation)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const renewRef = useRef(null)

  function startEdit() {
    setForm({
      naam: dealer.name,
      merkIds: dealer.brands.map((brand) => brand.id),
      contactpersoon: dealer.contactPerson ?? '',
      contactEmail: dealer.contactEmail ?? '',
      notities: dealer.notes ?? '',
      actief: dealer.active,
    })
    setEditing(true)
  }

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

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value })

  return (
    <Panel aria-label={`Dealer ${dealer.name}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">
            {dealer.name} {!dealer.active && <span className="ml-1 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-semibold text-ink-700">niet actief</span>}
          </h2>
          <p className="text-sm text-ink-600">{dealer.brands.map((brand) => brand.name).join(', ') || 'Geen merken gekoppeld'}</p>
          {(dealer.contactPerson || dealer.contactEmail) && (
            <p className="text-sm text-ink-600">{[dealer.contactPerson, dealer.contactEmail].filter(Boolean).join(', ')}</p>
          )}
          {dealer.notes && <p className="mt-1 text-sm text-ink-500">{dealer.notes}</p>}
        </div>
        {!editing && (
          <ActionButton size="sm" variant="secondary" onClick={startEdit} aria-label={`Dealer ${dealer.name} bewerken`}>
            Bewerken
          </ActionButton>
        )}
      </div>

      <ErrorText error={error} />

      <div className="mt-4 grid gap-2">
        <p className="text-sm font-medium text-ink-700">Klantlink</p>
        {dealer.link ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={dealer.link} className={`${inputClass} font-mono text-xs sm:text-xs`} aria-label={`Klantlink ${dealer.name}`} onFocus={(event) => event.target.select()} />
            <div className="flex gap-2">
              <CopyButton text={dealer.link} label="Kopieer link" copiedLabel="Link gekopieerd" />
              <ActionButton size="sm" variant="secondary" onClick={() => renewRef.current?.open()}>
                Code vernieuwen
              </ActionButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p className="text-sm text-red-700">De link kan niet worden getoond (andere ACCESS_CODE_KEY). Vernieuw de code om een nieuwe link te maken.</p>
            <ActionButton size="sm" variant="secondary" onClick={() => renewRef.current?.open()}>
              Code vernieuwen
            </ActionButton>
          </div>
        )}
      </div>

      {editing && (
        <form
          className="mt-5 grid gap-3 rounded-xl border border-flare-200 p-3"
          aria-label={`Dealer ${dealer.name} bewerken`}
          onSubmit={(event) => {
            event.preventDefault()
            call(`/dealers/${dealer.id}`, 'PATCH', form, `Dealer ${form.naam} opgeslagen.`, () => setEditing(false))
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Naam van de dealer" value={form.naam} onChange={set('naam')} required />
            <Input label="Contactpersoon" optional value={form.contactpersoon} onChange={set('contactpersoon')} />
            <Input label="E-mail contactpersoon" optional type="email" value={form.contactEmail} onChange={set('contactEmail')} />
            <Input label="Notities" optional value={form.notities} onChange={set('notities')} />
          </div>
          <BrandCheckboxes brands={brands} value={form.merkIds} onChange={(merkIds) => setForm({ ...form, merkIds })} />
          <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
            <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={form.actief} onChange={(event) => setForm({ ...form, actief: event.target.checked })} />
            Actief (bij uit werkt de klantlink niet)
          </label>
          <div className="flex gap-2">
            <ActionButton type="submit" size="sm" disabled={busy}>
              Opslaan
            </ActionButton>
            <ActionButton size="sm" variant="secondary" onClick={() => setEditing(false)}>
              Annuleren
            </ActionButton>
          </div>
        </form>
      )}

      <div className="mt-5">
        <h3 className="mb-2 text-sm font-semibold text-ink-700">Vestigingen</h3>
        <ul className="grid gap-2">
          {dealer.locations.map((location) => (
            <LocationItem key={location.id} location={location} onSaved={onSaved} />
          ))}
        </ul>
        {adding ? (
          <form
            className="mt-3 grid gap-3 rounded-xl border border-flare-200 p-3"
            aria-label={`Vestiging toevoegen aan ${dealer.name}`}
            onSubmit={(event) => {
              event.preventDefault()
              call(`/dealers/${dealer.id}/vestigingen`, 'POST', newLocation, `Vestiging ${newLocation.naam} toegevoegd.`, () => {
                setAdding(false)
                setNewLocation(emptyLocation)
              })
            }}
          >
            <LocationFields value={newLocation} onChange={setNewLocation} prefix="Vestiging" />
            <div className="flex gap-2">
              <ActionButton type="submit" size="sm" disabled={busy}>
                Toevoegen
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => setAdding(false)}>
                Annuleren
              </ActionButton>
            </div>
          </form>
        ) : (
          <ActionButton size="sm" variant="ghost" className="mt-2" onClick={() => setAdding(true)}>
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
          Er komt een nieuwe link voor {dealer.name}. <strong>De oude link werkt daarna direct niet meer.</strong> Klanten die de oude link nog hebben, moeten
          de nieuwe krijgen. Bestaande boekingen blijven gewoon staan.
        </p>
      </ConfirmDialog>
    </Panel>
  )
}

function BrandsPanel({ brands, onChanged }) {
  const [name, setName] = useState('')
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

  return (
    <Panel aria-label="Merken">
      <h2 className="mb-3 text-xl font-semibold">Merken</h2>
      <ErrorText error={error} />
      <ul className="mt-2 grid gap-2">
        {brands.map((brand) => (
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
                  {brand.name} {!brand.active && <span className="text-xs text-ink-500">(niet actief)</span>}
                </span>
                <span className="flex gap-2">
                  <ActionButton size="sm" variant="ghost" onClick={() => setEditing({ id: brand.id, naam: brand.name })} aria-label={`Merk ${brand.name} hernoemen`}>
                    Hernoemen
                  </ActionButton>
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    disabled={busy}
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
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          run('/merken', 'POST', { naam: name }, `Merk ${name} toegevoegd.`, () => setName(''))
        }}
      >
        <Input label="Nieuw merk" value={name} onChange={(event) => setName(event.target.value)} required />
        <ActionButton type="submit" size="sm" disabled={busy}>
          Merk toevoegen
        </ActionButton>
      </form>
    </Panel>
  )
}

function DealersPage() {
  const state = useAdminData('/dealers')
  const [flash, showFlash] = useFlash()
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState(null)

  function replaceDealer(updated, message) {
    const data = state.data
    const exists = data.dealers.some((dealer) => dealer.id === updated.id)
    const dealers = exists ? data.dealers.map((dealer) => (dealer.id === updated.id ? updated : dealer)) : [...data.dealers, updated]
    state.setData({ ...data, dealers: dealers.sort((x, y) => x.name.localeCompare(y.name, 'nl')) })
    showFlash(message)
  }

  return (
    <div>
      <PageHeader title="Dealers en merken">
        {!creating && (
          <ActionButton size="sm" onClick={() => { setCreating(true); setCreated(null) }}>
            Nieuwe dealer toevoegen
          </ActionButton>
        )}
      </PageHeader>
      {flash}
      <LoadState state={state}>
        {(data) => (
          <div className="grid gap-6">
            {created && (
              <Panel className="border-emerald-200 bg-emerald-50">
                <p className="font-semibold text-emerald-900">Dealer {created.name} is aangemaakt. De klantlink werkt direct:</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input readOnly value={created.link ?? ''} className={`${inputClass} font-mono text-xs sm:text-xs`} aria-label="Nieuwe klantlink" />
                  <CopyButton text={created.link ?? ''} label="Kopieer link" copiedLabel="Link gekopieerd" />
                </div>
                <p className="mt-2 text-sm text-emerald-900">Zet nog beschikbaarheid open voor deze vestiging, anders ziet de klant geen datums.</p>
              </Panel>
            )}
            {creating && (
              <Panel>
                <NewDealerForm
                  brands={data.brands}
                  onCreated={(dealer) => {
                    setCreating(false)
                    setCreated(dealer)
                    replaceDealer(dealer, `Dealer ${dealer.name} aangemaakt.`)
                  }}
                />
                <ActionButton size="sm" variant="ghost" className="mt-2" onClick={() => setCreating(false)}>
                  Annuleren
                </ActionButton>
              </Panel>
            )}
            {data.dealers.map((dealer) => (
              <DealerCard key={dealer.id} dealer={dealer} brands={data.brands} onSaved={replaceDealer} />
            ))}
            <BrandsPanel
              brands={data.brands}
              onChanged={(message) => {
                showFlash(message)
                state.reload()
              }}
            />
          </div>
        )}
      </LoadState>
    </div>
  )
}

export default DealersPage
