// Presence registrations, also without internet (answer 8). Every registration gets its own key, so sending it
// twice stores it once. Without a connection it waits on the phone (per account) and is sent as soon as there
// is a connection again. "Dag afronden" waits until nothing is left unsent.
import { useEffect, useState } from 'react'
import { ApiError } from '../lib/apiClient.js'
import { portalApi } from './portalApi.js'

const PREFIX = 'em_portal_wachtrij:'
const EVENT = 'em-portal-wachtrij'

function storageKey(contractorId) {
  return `${PREFIX}${contractorId}`
}

function read(contractorId) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(contractorId)) ?? '{"items":[],"failed":[]}')
  } catch {
    return { items: [], failed: [] }
  }
}

function write(contractorId, state) {
  try {
    if (state.items.length === 0 && state.failed.length === 0) localStorage.removeItem(storageKey(contractorId))
    else localStorage.setItem(storageKey(contractorId), JSON.stringify(state))
  } catch {
    // Storage full: the registration stays in memory for this session only.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: contractorId }))
}

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function isOffline(error) {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500)
}

function send(entry) {
  return portalApi(`/presentie/${entry.bookingId}`, {
    method: 'POST',
    body: { sleutel: entry.key, status: entry.status, handtekening: entry.signature ?? null, tijdstip: entry.time },
  })
}

// Registers presence. Returns { sent: true, presence } or { sent: false } when it waits for a connection.
// Other refusals (for example a finished day) are thrown as they are.
export async function submitPresence(contractorId, { planningId, bookingId, customerName, status, signature }) {
  const entry = { key: newKey(), planningId: Number(planningId), bookingId: Number(bookingId), customerName, status, signature: signature ?? null, time: new Date().toISOString() }
  try {
    const result = await send(entry)
    return { sent: true, presence: result.presence }
  } catch (error) {
    if (!isOffline(error)) throw error
    const state = read(contractorId)
    // A newer registration for the same customer replaces a waiting one.
    state.items = [...state.items.filter((item) => item.bookingId !== entry.bookingId), entry]
    write(contractorId, state)
    return { sent: false }
  }
}

let flushing = false

// Sends what is waiting. Stops at the first connection problem; a refusal is kept aside with its reason.
export async function flushQueue(contractorId) {
  if (flushing) return
  flushing = true
  try {
    for (;;) {
      const state = read(contractorId)
      const entry = state.items[0]
      if (!entry) break
      try {
        await send(entry)
        state.items = state.items.slice(1)
      } catch (error) {
        if (isOffline(error)) break
        state.items = state.items.slice(1)
        state.failed = [...state.failed, { ...entry, signature: null, reason: error?.data?.message ?? 'Deze registratie kon niet worden opgeslagen.' }]
      }
      write(contractorId, state)
    }
  } finally {
    flushing = false
  }
}

export function dismissFailed(contractorId) {
  const state = read(contractorId)
  write(contractorId, { ...state, failed: [] })
}

export function clearQueue(contractorId) {
  write(contractorId, { items: [], failed: [] })
}

export function pendingCount(contractorId) {
  return read(contractorId).items.length
}

// The waiting registrations of this account; sends them when the connection comes back and every 30 seconds.
export function usePresenceQueue(contractorId) {
  const [state, setState] = useState(() => read(contractorId))
  useEffect(() => {
    const update = () => setState(read(contractorId))
    const flush = () => flushQueue(contractorId).finally(update)
    const onChange = (event) => event.detail === contractorId && update()
    window.addEventListener(EVENT, onChange)
    window.addEventListener('online', flush)
    const timer = setInterval(() => read(contractorId).items.length > 0 && flush(), 30000)
    flush()
    return () => {
      window.removeEventListener(EVENT, onChange)
      window.removeEventListener('online', flush)
      clearInterval(timer)
    }
  }, [contractorId])
  return state
}

// Shows the waiting status over the status from the server.
export function withQueued(customers, queue) {
  const waiting = new Map(queue.items.map((item) => [item.bookingId, item]))
  return customers.map((customer) => (waiting.has(customer.id) ? { ...customer, presence: waiting.get(customer.id).status, unsent: true } : customer))
}
