import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { OWNER_NAME, parseEuroToCents } from '../../../shared/portal.js'
import { ErrorText, FEE_HINT, FeeField, centsToInput } from './fee.jsx'

export const OWNER_CHOICE = 'eigenaar'

const cardClass =
  'flex cursor-pointer items-center gap-3 rounded-xl border border-ink-200 bg-white p-3 text-sm transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 has-[:checked]:border-flare-500 has-[:checked]:bg-flare-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-flare-500'

// Who can still be planned on a day: available contractors that are not planned elsewhere, and Oscar.
export function plannable(data) {
  return { candidates: data.available.filter((person) => !person.plannedLocationId), ownerFree: !data.owner.plannedLocationId }
}

// State of the contractor choice. body(vestigingId) gives the planning request, null when nobody is
// chosen, or false when the fee is not valid (the error is shown then).
export function useContractorChoice(data) {
  const { candidates } = plannable(data)
  const [choice, setChoice] = useState('')
  const [fee, setFee] = useState('')
  const [asDefault, setAsDefault] = useState(false)
  const [error, setError] = useState(null)
  const chosen = candidates.find((person) => String(person.id) === choice) ?? null

  function pick(value) {
    setChoice(value)
    setError(null)
    setAsDefault(false)
    const person = candidates.find((item) => String(item.id) === value)
    setFee(person ? centsToInput(person.defaultFeeCents) : '')
  }

  function body(vestigingId) {
    if (!choice) return null
    if (choice === OWNER_CHOICE) return { vestigingId, opdrachtnemerId: null }
    const cents = parseEuroToCents(fee)
    if (cents === null) {
      setError(FEE_HINT)
      return false
    }
    return { vestigingId, opdrachtnemerId: Number(choice), vergoedingCenten: cents, alsStandaard: asDefault }
  }

  const name = choice === OWNER_CHOICE ? OWNER_NAME : (chosen?.name ?? null)
  return { choice, chosen, name, isOwner: choice === OWNER_CHOICE, fee, setFee, asDefault, setAsDefault, error, pick, body }
}

// "Opdrachtnemer selecteren": folds open to the people who can work that day.
export function ContractorPicker({ data, state, label = 'Opdrachtnemer selecteren' }) {
  const [open, setOpen] = useState(Boolean(state.choice))
  const listId = useId()
  const groupId = useId()
  const { candidates, ownerFree } = plannable(data)
  if (candidates.length === 0 && !ownerFree) return <p className="text-sm text-ink-600">Er is deze dag niemand meer beschikbaar om in te plannen.</p>
  const summary = state.name ?? 'Nog niemand gekozen'
  return (
    <div className="grid gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white px-4 py-2 text-left text-sm hover:border-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500"
      >
        <span className="grid">
          <span className="font-semibold text-ink-950">{label}</span>
          <span className="text-ink-600">{summary}</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-ink-600 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <fieldset id={listId} className="grid gap-2">
          <legend className="mb-1 text-xs text-ink-600">
            {candidates.length === 0 ? 'Geen opdrachtnemer heeft deze dag nog beschikbaarheid opengezet (of ze staan al ingepland).' : 'Alleen wie deze dag beschikbaar is en nog nergens staat ingepland.'}
          </legend>
          <label className={cardClass}>
            <input type="radio" name={groupId} className="h-5 w-5 accent-flare-700" checked={state.choice === ''} onChange={() => state.pick('')} />
            <span className="text-ink-700">Nog niemand</span>
          </label>
          {ownerFree && (
            <label className={cardClass}>
              <input type="radio" name={groupId} className="h-5 w-5 accent-flare-700" checked={state.choice === OWNER_CHOICE} onChange={() => state.pick(OWNER_CHOICE)} />
              <span className="font-semibold text-ink-950">{OWNER_NAME} (uzelf)</span>
            </label>
          )}
          {candidates.map((person) => (
            <label key={person.id} className={cardClass}>
              <input type="radio" name={groupId} className="h-5 w-5 accent-flare-700" checked={state.choice === String(person.id)} onChange={() => state.pick(String(person.id))} />
              <span>
                <span className="font-semibold text-ink-950">
                  {person.letter}. {person.name}
                </span>
                {person.kind === 'loondienst' && <span className="text-ink-600"> (loondienst)</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {state.chosen && (
        <>
          <FeeField label={`Vergoeding voor deze dag${state.chosen.kind === 'zzp' ? ' (excl. btw)' : ''}`} value={state.fee} onChange={state.setFee} error={state.error} />
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={state.asDefault} onChange={(event) => state.setAsDefault(event.target.checked)} />
            Maak dit de standaardvergoeding van {state.chosen.name}
          </label>
        </>
      )}
      <ErrorText error={state.error} />
    </div>
  )
}
