import { useRef, useState } from 'react'
import { adminApi, errorMessage } from '../adminApi.js'
import { ConfirmDialog, useFlash } from '../ui.jsx'
import { formatEuro } from '../../../shared/portal.js'

function deliveryText({ sent, failed }) {
  if (failed > 0) return `${failed === 1 ? '1 mail is' : `${failed} mails zijn`} niet verstuurd; zie de melding op Home. Het systeem probeert het opnieuw.`
  if (sent > 0) return `${sent === 1 ? '1 melding' : `${sent} meldingen`} verstuurd.`
  return ''
}

// Changes to a day in the dashboard (Agenda panel and day view): runs a request, shows the new day and a
// message, and confirms plannings, asking first when a fee is zero. Confirming sends the contractors
// their message and calendar item.
export function useDayActions({ date, state, onChanged }) {
  const [flashElement, flash] = useFlash()
  const [busy, setBusy] = useState(false)
  const [zero, setZero] = useState({ names: [], message: 'Bevestigd.' })
  const zeroRef = useRef(null)

  function show(data) {
    state.setData(data)
    onChanged?.()
  }

  async function confirmDay(message = 'Bevestigd.', zeroConfirmed = false) {
    setBusy(true)
    try {
      const data = await adminApi(`/dag/${date}/bevestigen`, { method: 'POST', body: { nulBevestigd: zeroConfirmed } })
      zeroRef.current?.close()
      show(data)
      flash([message, deliveryText(data.delivery)].filter(Boolean).join(' '), data.delivery.failed > 0 ? 'error' : 'success')
      return true
    } catch (error) {
      if (error?.data?.error === 'zero_fee') {
        setZero({ names: error.data.names ?? [], message })
        zeroRef.current?.open()
        return true
      }
      flash(errorMessage(error), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  // Runs a change that answers with the new day. With confirmAfter the day is confirmed right after.
  // When it fails halfway (a location added, the person not), the day is loaded again to show what is there.
  // message: a text, or a function of the answer that gives { text, tone }.
  async function act(action, message, { confirmAfter = false } = {}) {
    setBusy(true)
    let data
    try {
      data = await action()
    } catch (error) {
      flash(errorMessage(error), 'error')
      setBusy(false)
      await state.reload()
      onChanged?.()
      return false
    }
    show(data)
    setBusy(false)
    if (confirmAfter) return confirmDay(message)
    if (typeof message === 'function') {
      const { text, tone } = message(data)
      flash(text, tone)
    } else if (message) {
      flash(message)
    }
    return true
  }

  const zeroDialog = (
    <ConfirmDialog ref={zeroRef} title={`Vergoeding is ${formatEuro(0)}, klopt dat?`} confirmLabel="Ja, bevestigen" busy={busy} onConfirm={() => confirmDay(zero.message, true)}>
      <p className="text-sm text-ink-700">Geen vergoeding voor: {zero.names.join(', ')}.</p>
    </ConfirmDialog>
  )

  return { busy, act, confirmDay, flashElement, zeroDialog }
}
