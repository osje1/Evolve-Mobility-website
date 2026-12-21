import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi } from '../adminApi.js'
import { LoadState, Panel, inputClass, useAdminData } from '../ui.jsx'
import { SENT_MAIL_KIND_LABELS, SENT_MAIL_STATUS_LABELS } from '../../../shared/config.js'
import { SentStatusBadge, TestBadge } from './SentBadges.jsx'
import { when } from './format.js'

const FILTERS = ['zoek', 'soort', 'status']

// Verzonden: every mail to a customer of the last month, newest first, 50 at a time. Like a Sent folder:
// click a mail to see it exactly as it was sent.
function SentTab() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useMemo(() => {
    const params = new URLSearchParams()
    for (const name of FILTERS) if (searchParams.get(name)) params.set(name, searchParams.get(name))
    return params.toString()
  }, [searchParams])
  const list = useAdminData(`/mailing/verzonden${query ? `?${query}` : ''}`)
  const [pages, setPages] = useState([])
  const [loadingMore, setLoadingMore] = useState(false)
  useEffect(() => setPages([]), [list.data])

  const [search, setSearch] = useState(searchParams.get('zoek') ?? '')
  const searchTimer = useRef(null)
  // The delayed search uses the setFilter of the latest render: an older one would put back the filters of
  // that moment and undo a filter chosen while typing.
  const latestSetFilter = useRef(setFilter)
  latestSetFilter.current = setFilter
  useEffect(() => () => clearTimeout(searchTimer.current), [])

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

  function onSearch(value) {
    setSearch(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => latestSetFilter.current('zoek', value.trim()), 300)
  }

  async function loadMore() {
    setLoadingMore(true)
    try {
      const offset = (list.data?.mails.length ?? 0) + pages.reduce((sum, page) => sum + page.mails.length, 0)
      const next = await adminApi(`/mailing/verzonden?${query ? `${query}&` : ''}offset=${offset}`)
      setPages((current) => [...current, next])
    } catch {
      // The button stays, so loading can be tried again.
    } finally {
      setLoadingMore(false)
    }
  }

  const last = pages.at(-1) ?? list.data
  return (
    <div className="grid gap-4">
      <Panel>
        <form role="search" onSubmit={(event) => event.preventDefault()} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className="col-span-2 grid gap-1 text-sm font-medium text-ink-700">
            Zoeken op naam, e-mail of onderwerp
            <input type="search" className={inputClass} value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Soort
            <select className={inputClass} value={searchParams.get('soort') ?? ''} onChange={(event) => setFilter('soort', event.target.value)}>
              <option value="">Alle</option>
              {Object.entries(SENT_MAIL_KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink-700">
            Status
            <select className={inputClass} value={searchParams.get('status') ?? ''} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">Alle</option>
              {Object.entries(SENT_MAIL_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </form>
      </Panel>

      <LoadState state={list}>
        {(data) => {
          const mails = [...data.mails, ...pages.flatMap((page) => page.mails)]
          if (mails.length === 0) {
            return <p className="text-ink-700">{query ? 'Geen mails gevonden.' : 'Er zijn de afgelopen maand geen mails naar klanten verstuurd.'}</p>
          }
          return (
            <>
              <p className="text-sm text-ink-500" role="status">
                {mails.length < data.total ? `${mails.length} van ${data.total} mails getoond` : `${data.total} ${data.total === 1 ? 'mail' : 'mails'}`}. Mails worden een maand
                bewaard.
              </p>
              <ul className="grid gap-2" aria-label="Verzonden mails">
                {mails.map((mail) => (
                  <li key={mail.id}>
                    <Link
                      to={`/beheer/mailing/verzonden/${mail.id}${query ? `?${query}` : ''}`}
                      className="grid gap-1 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500 sm:grid-cols-[9rem_minmax(0,0.9fr)_minmax(0,1.4fr)_auto] sm:items-center sm:gap-4"
                    >
                      <span className="text-sm text-ink-600">{when(mail.sentAt)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink-950">{mail.recipientName || 'Geen naam'}</span>
                        <span className="block truncate text-sm text-ink-600">{mail.recipientEmail}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink-900">{mail.subject}</span>
                        <span className="block text-xs text-ink-500">{mail.kindLabel}</span>
                      </span>
                      <span className="flex flex-wrap gap-1 sm:justify-end">
                        <SentStatusBadge status={mail.status} label={mail.statusLabel} />
                        {mail.redirected && <TestBadge />}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {last?.hasMore && (
                <div className="flex justify-center">
                  <ActionButton size="sm" variant="secondary" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? 'Bezig met laden...' : `Meer laden (nog ${data.total - mails.length})`}
                  </ActionButton>
                </div>
              )}
            </>
          )
        }}
      </LoadState>
    </div>
  )
}

export default SentTab
