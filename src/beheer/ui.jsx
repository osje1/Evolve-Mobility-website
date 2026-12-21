import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import ActionButton from '../ui/ActionButton.jsx'
import { adminApi, errorMessage } from './adminApi.js'

export const STATUS_LABELS = {
  te_controleren: 'Te controleren',
  goedgekeurd: 'Goedgekeurd',
  afgewezen: 'Afgewezen',
  geannuleerd: 'Geannuleerd',
}

const STATUS_STYLES = {
  te_controleren: 'bg-flare-50 text-flare-800 border-flare-200',
  goedgekeurd: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  afgewezen: 'bg-red-50 text-red-800 border-red-200',
  geannuleerd: 'bg-ink-100 text-ink-700 border-ink-200',
}

export const MAIL_LABELS = {
  bevestiging_klant: 'Bevestiging aan klant',
  melding_beheer: 'Melding aan beheer',
  afwijzing: 'Afwijzingsmail',
  annulering: 'Annuleringsmail',
}

export function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

export function MailFailedBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">
      Mail niet verzonden
    </span>
  )
}

export function PageHeader({ title, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function Panel({ className = '', children, ...rest }) {
  return (
    <section className={`rounded-2xl border border-ink-100 bg-white p-4 shadow-base sm:p-6 ${className}`} {...rest}>
      {children}
    </section>
  )
}

// Loads data from the dashboard API, always fresh; reload() fetches again. path null: nothing is loaded.
export function useAdminData(path) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  // Only the newest request may update the state, so a slow older answer never overwrites a newer one.
  const sequence = useRef(0)
  const load = useCallback(async () => {
    if (path === null) return null
    const request = ++sequence.current
    try {
      const data = await adminApi(path)
      if (request === sequence.current) setState({ status: 'ready', data, error: null })
      return data
    } catch (error) {
      if (request === sequence.current) setState((current) => ({ ...current, status: 'error', error: errorMessage(error) }))
      return null
    }
  }, [path])
  useEffect(() => {
    setState((current) => ({ ...current, status: current.data ? 'ready' : 'loading' }))
    load()
  }, [load])
  return { ...state, reload: load, setData: (data) => setState({ status: 'ready', data, error: null }) }
}

const SKELETON_WIDTHS = ['w-2/5', 'w-1/3', 'w-1/2', 'w-1/4']

// Grey placeholders in the place of the content while it loads (instead of an empty screen). Screen
// readers hear "Bezig met laden...".
export function Skeleton({ rows = 5, className = '' }) {
  return (
    <div role="status" data-skeleton="" className={`grid gap-2 ${className}`}>
      <span className="sr-only">Bezig met laden...</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex h-16 items-center gap-4 rounded-2xl border border-ink-100 bg-white px-4 shadow-base">
          <span className={`h-3 rounded-full bg-ink-100 motion-safe:animate-pulse ${SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]}`} />
          <span className="ml-auto h-3 w-16 rounded-full bg-ink-100 motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  )
}

// While the code of a page loads: the title and the content as placeholders.
export function PageSkeleton() {
  return (
    <div data-skeleton="">
      <div aria-hidden="true" className="mb-6 h-9 w-56 rounded-xl bg-ink-100 motion-safe:animate-pulse" />
      <Skeleton />
    </div>
  )
}

export function LoadState({ state, children, skeleton }) {
  if (state.status === 'loading' && !state.data) {
    return skeleton ?? <Skeleton className="py-2" />
  }
  if (state.status === 'error' && !state.data) {
    return (
      <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        {state.error}
      </p>
    )
  }
  return children(state.data)
}

// Short status message read out by screen readers, disappears after a few seconds.
export function useFlash() {
  const [message, setMessage] = useState(null)
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [message])
  const element = (
    <div aria-live="polite" role="status" className="min-h-0">
      {message && (
        <p className={`mb-4 rounded-2xl border p-3 text-sm font-medium ${message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
  return [element, (text, tone = 'success') => setMessage({ text, tone })]
}

async function writeClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  document.execCommand('copy')
  area.remove()
}

export function CopyButton({ text, label = 'Kopieer', copiedLabel = 'Gekopieerd', size = 'sm', variant = 'secondary', disabled, className = '' }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await writeClipboard(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <ActionButton size={size} variant={variant} onClick={copy} disabled={disabled} className={`shrink-0 whitespace-nowrap ${className}`}>
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </ActionButton>
  )
}

// Modal confirmation built on the native <dialog> element (focus trap and Escape for free).
export const ConfirmDialog = forwardRef(function ConfirmDialog({ title, children, confirmLabel, confirmVariant = 'primary', onConfirm, busy }, ref) {
  const dialogRef = useRef(null)
  const titleId = useId()
  useImperativeHandle(ref, () => ({
    open: () => dialogRef.current?.showModal(),
    close: () => dialogRef.current?.close(),
  }))
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-ink-100 bg-white p-0 text-ink-800 shadow-floating backdrop:bg-ink-950/50"
    >
      <form
        method="dialog"
        className="grid gap-5 p-6"
        onSubmit={(event) => {
          event.preventDefault()
          onConfirm()
        }}
      >
        <h2 id={titleId} className="text-xl font-semibold tracking-tight">
          {title}
        </h2>
        {children}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <ActionButton variant="secondary" onClick={() => dialogRef.current?.close()}>
            Terug
          </ActionButton>
          <ActionButton type="submit" variant={confirmVariant} disabled={busy}>
            {busy ? 'Bezig...' : confirmLabel}
          </ActionButton>
        </div>
      </form>
    </dialog>
  )
})

export const inputClass =
  'w-full min-w-0 rounded-lg border border-ink-200 bg-white px-3 py-2 text-base text-ink-900 shadow-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 sm:text-sm'
