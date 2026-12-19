import { useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi } from '../adminApi.js'
import { daySlots, formatSlot } from '../../../shared/slots.js'

// Break, time slots and visibility of one location on a day. run(action, message) does the request.
export function LocationSettings({ location, date, run }) {
  const [open, setOpen] = useState(false)
  const [breakEnabled, setBreakEnabled] = useState(location.breakEnabled)
  const [disabled, setDisabled] = useState(location.disabledSlots)
  const [active, setActive] = useState(location.active)
  const booked = new Set(location.slots.filter((slot) => slot.bookedCount > 0).map((slot) => slot.start))
  const slots = daySlots({ breakEnabled })
  if (!open) {
    return (
      <ActionButton size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Tijdsloten en zichtbaarheid
      </ActionButton>
    )
  }
  return (
    <form
      className="grid gap-3 rounded-2xl bg-ink-50 p-3"
      onSubmit={async (event) => {
        event.preventDefault()
        const valid = new Set(slots.map((slot) => slot.start))
        const ok = await run(
          () => adminApi(`/dag/${date}/locaties/${location.location.id}`, { method: 'PUT', body: { pauzeAan: breakEnabled, uitgeschakeldeSloten: disabled.filter((start) => valid.has(start)), actief: active } }),
          'Instellingen opgeslagen.',
        )
        if (ok) setOpen(false)
      }}
    >
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={breakEnabled} onChange={(event) => setBreakEnabled(event.target.checked)} />
        Lunchpauze van 30 minuten na het derde tijdslot
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-ink-700">Tijdsloten (uitvinken om een slot uit te zetten)</legend>
        {slots.map((slot) => (
          <label key={slot.start} className="flex items-center gap-3 text-sm text-ink-800">
            <input
              type="checkbox"
              className="h-5 w-5 accent-flare-700"
              checked={!disabled.includes(slot.start)}
              disabled={booked.has(slot.start)}
              onChange={() => setDisabled((current) => (current.includes(slot.start) ? current.filter((item) => item !== slot.start) : [...current, slot.start]))}
            />
            {formatSlot(slot)}
            {booked.has(slot.start) && <span className="text-xs font-semibold text-flare-800">geboekt</span>}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-3 text-sm font-medium text-ink-700">
        <input type="checkbox" className="h-5 w-5 accent-flare-700" checked={active} onChange={(event) => setActive(event.target.checked)} />
        Zichtbaar voor klanten
      </label>
      <div className="flex gap-2">
        <ActionButton type="submit" size="sm">
          Opslaan
        </ActionButton>
        <ActionButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Sluiten
        </ActionButton>
      </div>
    </form>
  )
}
