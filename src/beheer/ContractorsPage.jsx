import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'
import { ConfirmDialog, CopyButton, LoadState, PageHeader, Panel, inputClass, useAdminData, useFlash } from './ui.jsx'
import { CONTRACTOR_KIND_LABELS, formatEuro, parseEuroToCents } from '../../shared/portal.js'
import { formatDateLong, todayInAmsterdam } from '../../shared/time.js'

const INVITE_STATE = { open: 'Open', verlopen: 'Verlopen' }

function dateText(value) {
  // The calendar day in the Netherlands of a moment.
  return value ? formatDateLong(todayInAmsterdam(new Date(value))) : ''
}

function StatusLabel({ status }) {
  return status === 'geblokkeerd' ? (
    <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">Geblokkeerd</span>
  ) : (
    <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Actief</span>
  )
}

function Invites({ invites, onChanged, flash }) {
  const [note, setNote] = useState('')
  const [created, setCreated] = useState(null)
  const [busy, setBusy] = useState(false)

  async function create(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const invite = await adminApi('/opdrachtnemers/uitnodigingen', { method: 'POST', body: { notitie: note } })
      setCreated(invite)
      setNote('')
      onChanged()
    } catch (error) {
      flash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(id) {
    try {
      await adminApi(`/opdrachtnemers/uitnodigingen/${id}`, { method: 'DELETE' })
      if (created?.id === id) setCreated(null)
      flash('De uitnodiging is ingetrokken.')
      onChanged()
    } catch (error) {
      flash(errorMessage(error), 'error')
    }
  }

  return (
    <Panel className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">Uitnodigen</h2>
        <p className="mt-1 text-sm text-ink-600">Een uitnodigingslink werkt 7 dagen en kan één keer worden gebruikt. Stuur de link zelf door, bijvoorbeeld via WhatsApp of e-mail.</p>
      </div>
      <form onSubmit={create} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="grid flex-1 gap-1 text-sm font-medium text-ink-700">
          Notitie voor uzelf (optioneel)
          <input className={inputClass} value={note} maxLength={100} onChange={(event) => setNote(event.target.value)} placeholder="Bijvoorbeeld de naam van de trainer" />
        </label>
        <ActionButton type="submit" size="sm" disabled={busy}>
          {busy ? 'Bezig...' : 'Nieuwe uitnodigingslink'}
        </ActionButton>
      </form>
      {created && (
        <div className="grid gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 sm:p-4">
          <p className="text-sm font-semibold text-ink-800">Nieuwe link{created.note ? ` voor ${created.note}` : ''}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={created.url} aria-label="Uitnodigingslink" className={`${inputClass} font-mono text-xs sm:text-xs`} onFocus={(event) => event.target.select()} />
            <CopyButton text={created.url} label="Kopieer link" copiedLabel="Link gekopieerd" variant="primary" size="md" />
          </div>
        </div>
      )}
      {invites.length > 0 && (
        <ul className="grid gap-2">
          {invites.map((invite) => (
            <li key={invite.id} className="flex flex-col gap-2 rounded-2xl bg-ink-50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium text-ink-900">{invite.note || 'Uitnodiging zonder notitie'}</p>
                <p className="text-ink-600">
                  {INVITE_STATE[invite.state]}, {invite.state === 'verlopen' ? 'verlopen op' : 'geldig tot'} {dateText(invite.expiresAt)}
                </p>
              </div>
              <div className="flex gap-2">
                {invite.state === 'open' && invite.url && <CopyButton text={invite.url} label="Kopieer link" copiedLabel="Gekopieerd" />}
                <ActionButton size="sm" variant="ghost" onClick={() => revoke(invite.id)}>
                  {invite.state === 'open' ? 'Intrekken' : 'Weghalen'}
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export function ContractorsPage() {
  const state = useAdminData('/opdrachtnemers')
  const [flashElement, flash] = useFlash()
  const [filter, setFilter] = useState('alle')
  return (
    <div>
      <PageHeader title="Opdrachtnemers">
        <ActionButton to="/beheer/vergoedingen" variant="secondary" size="sm">
          Vergoedingen per maand
        </ActionButton>
      </PageHeader>
      {flashElement}
      <LoadState state={state}>
        {(data) => {
          const shown = data.contractors.filter((row) => filter === 'alle' || row.kind === filter)
          return (
            <div className="grid grid-cols-1 gap-6">
              <Invites invites={data.invites} onChanged={state.reload} flash={flash} />
              <Panel className="grid grid-cols-1 gap-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="text-lg font-semibold">Trainers ({data.contractors.length})</h2>
                  <label className="flex items-center gap-2 text-sm text-ink-700">
                    Toon
                    <select className={`${inputClass} w-auto`} value={filter} onChange={(event) => setFilter(event.target.value)}>
                      <option value="alle">Iedereen</option>
                      <option value="zzp">Zzp</option>
                      <option value="loondienst">Loondienst</option>
                    </select>
                  </label>
                </div>
                {shown.length === 0 ? (
                  <p className="text-sm text-ink-600">{data.contractors.length === 0 ? 'Nog niemand heeft een account gemaakt.' : 'Niemand in deze selectie.'}</p>
                ) : (
                  <ul className="divide-y divide-ink-100">
                    {shown.map((row) => (
                      <li key={row.id}>
                        <Link
                          to={`/beheer/opdrachtnemers/${row.id}`}
                          className="flex items-center gap-4 rounded-xl px-2 py-3 hover:bg-ink-50 focus-visible:ring-inset"
                        >
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-950 font-heading text-sm font-semibold text-white">{row.letter}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium text-ink-900">{row.name}</span>
                            <span className="block truncate text-sm text-ink-600">
                              {row.phoneFormatted} · {row.email}
                            </span>
                          </span>
                          <span className="hidden text-right text-sm text-ink-600 sm:block">
                            {CONTRACTOR_KIND_LABELS[row.kind]}
                            <br />
                            {formatEuro(row.defaultFeeCents)}
                          </span>
                          <StatusLabel status={row.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}

function SettingsForm({ contractor, onSaved, flash }) {
  const [fee, setFee] = useState(formatEuro(contractor.defaultFeeCents).replace('€ ', ''))
  const [kind, setKind] = useState(contractor.kind)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    const cents = parseEuroToCents(fee)
    if (cents === null) {
      setError('Vul een geldig bedrag in, bijvoorbeeld 320 of 320,50.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const saved = await adminApi(`/opdrachtnemers/${contractor.id}`, { method: 'PATCH', body: { standaardVergoedingCenten: cents, soort: kind } })
      onSaved(saved)
      flash('Opgeslagen. Bestaande planningen houden hun eigen vergoeding.')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel>
      <form onSubmit={save} className="grid gap-4">
        <h2 className="text-lg font-semibold">Vergoeding en soort</h2>
        <label className="grid gap-1 text-sm font-medium text-ink-700">
          Standaardvergoeding per dag (excl. btw)
          <span className="flex items-center gap-2">
            <span aria-hidden="true">€</span>
            <input className={`${inputClass} max-w-40`} inputMode="decimal" value={fee} onChange={(event) => setFee(event.target.value)} aria-invalid={error ? true : undefined} />
          </span>
        </label>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium text-ink-700">Soort</legend>
          <div className="flex gap-4">
            {Object.entries(CONTRACTOR_KIND_LABELS).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input type="radio" name="soort" value={value} checked={kind === value} onChange={() => setKind(value)} className="h-5 w-5 accent-flare-700" />
                {label}
              </label>
            ))}
          </div>
          <p className="text-sm text-ink-500">Bij zzp staat bij bedragen &quot;excl. btw&quot;.</p>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <ActionButton type="submit" size="sm" disabled={busy}>
          {busy ? 'Bezig...' : 'Opslaan'}
        </ActionButton>
      </form>
    </Panel>
  )
}

export function ContractorDetailPage() {
  const { id } = useParams()
  const state = useAdminData(`/opdrachtnemers/${id}`)
  const [flashElement, flash] = useFlash()
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)

  async function toggleBlock(contractor) {
    setBusy(true)
    try {
      const action = contractor.status === 'geblokkeerd' ? 'deblokkeren' : 'blokkeren'
      state.setData(await adminApi(`/opdrachtnemers/${contractor.id}/${action}`, { method: 'POST', body: {} }))
      flash(action === 'blokkeren' ? 'Geblokkeerd. Deze persoon is overal uitgelogd.' : 'De blokkade is opgeheven.')
      dialog.current?.close()
    } catch (error) {
      flash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <ActionButton to="/beheer/opdrachtnemers" variant="ghost" size="sm" className="mb-4">
        Terug naar Opdrachtnemers
      </ActionButton>
      {flashElement}
      <LoadState state={state}>
        {(contractor) => (
          <div className="grid grid-cols-1 gap-6">
            <PageHeader title={`${contractor.name} (${contractor.letter})`}>
              <span className="flex items-center gap-3">
                <StatusLabel status={contractor.status} />
                <ActionButton to={`/beheer/vergoedingen?opdrachtnemer=${contractor.id}`} variant="secondary" size="sm">
                  Vergoedingen
                </ActionButton>
              </span>
            </PageHeader>
            <Panel>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-ink-500">E-mailadres</dt>
                  <dd className="break-all font-medium">{contractor.email}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Telefoon</dt>
                  <dd className="font-medium">{contractor.phoneFormatted}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Account gemaakt op</dt>
                  <dd className="font-medium">{dateText(contractor.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Authenticator-app</dt>
                  <dd className="font-medium">{contractor.authenticator ? 'Aan' : 'Uit'}</dd>
                </div>
              </dl>
            </Panel>
            <SettingsForm key={contractor.id} contractor={contractor} onSaved={state.setData} flash={flash} />
            <Panel className="grid gap-3">
              <h2 className="text-lg font-semibold">{contractor.status === 'geblokkeerd' ? 'Geblokkeerd' : 'Blokkeren'}</h2>
              <p className="text-sm text-ink-600">
                {contractor.status === 'geblokkeerd'
                  ? `Geblokkeerd op ${dateText(contractor.blockedAt)}. Deze persoon kan niet inloggen en wordt niet ingepland.`
                  : 'Na blokkeren is deze persoon direct overal uitgelogd en kan niet meer inloggen. De agenda-koppeling en meldingen stoppen. Planningen, projectnummers, vergoedingen en presentie blijven bewaard.'}
              </p>
              {contractor.status === 'geblokkeerd' ? (
                <ActionButton size="sm" variant="secondary" disabled={busy} onClick={() => toggleBlock(contractor)}>
                  Blokkade opheffen
                </ActionButton>
              ) : (
                <ActionButton size="sm" variant="danger" onClick={() => dialog.current?.open()}>
                  Blokkeren
                </ActionButton>
              )}
              <ConfirmDialog ref={dialog} title={`${contractor.name} blokkeren?`} confirmLabel="Blokkeren" confirmVariant="danger" busy={busy} onConfirm={() => toggleBlock(contractor)}>
                <p className="text-sm text-ink-700">Deze persoon wordt direct op alle apparaten uitgelogd en kan niet meer inloggen tot u de blokkade opheft.</p>
              </ConfirmDialog>
            </Panel>
          </div>
        )}
      </LoadState>
    </div>
  )
}
