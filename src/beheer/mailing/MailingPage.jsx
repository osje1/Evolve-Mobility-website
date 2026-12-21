import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { PageHeader, Skeleton, useAdminData, useFlash } from '../ui.jsx'

const loaders = {
  overview: () => import('./OverviewTab.jsx'),
  customers: () => import('./CustomersTab.jsx'),
  customer: () => import('./CustomerDetail.jsx'),
  send: () => import('./SendTab.jsx'),
  sent: () => import('./SentTab.jsx'),
  sentMail: () => import('./SentMailDetail.jsx'),
  templates: () => import('./TemplatesTab.jsx'),
  template: () => import('./TemplateEditor.jsx'),
  settings: () => import('./SettingsTab.jsx'),
  deleted: () => import('./DeletedTab.jsx'),
}
const OverviewTab = lazy(loaders.overview)
const CustomersTab = lazy(loaders.customers)
const CustomerDetail = lazy(loaders.customer)
const SendTab = lazy(loaders.send)
const SentTab = lazy(loaders.sent)
const SentMailDetail = lazy(loaders.sentMail)
const TemplatesTab = lazy(loaders.templates)
const TemplateEditor = lazy(loaders.template)
const SettingsTab = lazy(loaders.settings)
const DeletedTab = lazy(loaders.deleted)

// match: extra paths (below /beheer/mailing) that belong to the tab.
const TABS = [
  { to: '/beheer/mailing', label: 'Overzicht', end: true },
  { to: '/beheer/mailing/klanten', label: 'Klanten', match: ['/beheer/mailing/verwijderd'] },
  { to: '/beheer/mailing/versturen', label: 'Versturen', match: ['/beheer/mailing/log'] },
  { to: '/beheer/mailing/verzonden', label: 'Verzonden' },
  { to: '/beheer/mailing/templates', label: 'Templates' },
  { to: '/beheer/mailing/instellingen', label: 'Instellingen' },
]

// Filters of the customer list. An old link such as /beheer/mailing?status=nieuw opens Klanten with that filter.
const CUSTOMER_FILTERS = ['status', 'dealer', 'merk', 'lijst', 'zoek', 'sort', 'uitnodigingen']

function OverviewOrOldLink(props) {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  if (CUSTOMER_FILTERS.some((name) => params.has(name))) return <Navigate to={`/beheer/mailing/klanten${location.search}`} replace />
  return <OverviewTab {...props} />
}

function MailingTabs() {
  const location = useLocation()
  return (
    <nav aria-label="Mailing onderdelen" className="mb-6 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b border-ink-200">
        {TABS.map((tab) => {
          const extra = tab.match?.some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`))
          return (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `-mb-px block border-b-2 px-4 py-2 text-sm font-semibold ${isActive || extra ? 'border-flare-700 text-ink-950' : 'border-transparent text-ink-600 hover:text-ink-950'}`
                }
              >
                {tab.label}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

// Mailing: the emergency stop and the notices on top, then six tabs. The top (status) and the open tab load
// their data at the same time, so a tab never waits for the top.
function MailingPage() {
  const status = useAdminData('/mailing/status')
  const choices = useAdminData('/mailing/keuzes')
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)

  // The code of the other tabs is fetched in the background.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 300))
    idle(() => Object.values(loaders).forEach((load) => load().catch(() => {})))
  }, [])

  // What the tabs need from the top: status, dealers and brands.
  const overview = useMemo(
    () => ({
      ...(status.data ?? {}),
      dealers: choices.data?.dealers ?? [],
      brands: choices.data?.brands ?? [],
      loaded: Boolean(status.data && choices.data),
    }),
    [status.data, choices.data],
  )
  const onChange = status.reload

  async function setPaused(paused) {
    setBusy(true)
    try {
      await adminApi('/mailing/noodrem', { method: 'POST', body: { gepauzeerd: paused } })
      showFlash(paused ? 'Mailing is gepauzeerd. Er gaan geen mails meer uit.' : 'Mailing is hervat.')
      status.reload()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const data = status.data
  return (
    <div>
      <PageHeader title="Mailing">
        {data &&
          (data.paused ? (
            <ActionButton size="sm" onClick={() => setPaused(false)} disabled={busy}>
              Mailing hervatten
            </ActionButton>
          ) : (
            <ActionButton size="sm" variant="danger" onClick={() => setPaused(true)} disabled={busy}>
              Mailing pauzeren
            </ActionButton>
          ))}
      </PageHeader>
      {flash}
      {status.status === 'error' && !data && (
        <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {status.error}
        </p>
      )}
      {data?.paused && (
        <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          Mailing is gepauzeerd. Er gaan geen mails uit, ook geen geplande herinneringen, tot u op Mailing hervatten klikt.
        </p>
      )}
      {data && !data.processingAllowed && (
        <p className="mb-4 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
          Dit is een preview. Deze deelt de database met de live site, daarom worden mails hier niet verwerkt. Klanten toevoegen en testmails naar uzelf
          werken wel.
        </p>
      )}
      {data && data.processingAllowed && !data.production && (
        <p className="mb-4 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
          Testomgeving: mails gaan niet naar klanten maar naar het beheeradres, met [TEST] in het onderwerp.
        </p>
      )}
      <MailingTabs />
      <Suspense fallback={<Skeleton />}>
        <Routes>
          <Route index element={<OverviewOrOldLink overview={overview} />} />
          <Route path="klanten" element={<CustomersTab overview={overview} onChange={onChange} />} />
          <Route path="klanten/:id" element={<CustomerDetail overview={overview} onChange={onChange} />} />
          <Route path="versturen" element={<SendTab overview={overview} onChange={onChange} />} />
          <Route path="log" element={<Navigate to="/beheer/mailing/versturen#verzendlog" replace />} />
          <Route path="verzonden" element={<SentTab />} />
          <Route path="verzonden/:id" element={<SentMailDetail onChange={onChange} />} />
          <Route path="templates" element={<TemplatesTab />} />
          <Route path="templates/:brand/:step" element={<TemplateEditor />} />
          <Route path="instellingen" element={<SettingsTab onChange={onChange} />} />
          <Route path="verwijderd" element={<DeletedTab onChange={onChange} />} />
          <Route path="*" element={<p className="text-ink-700">Pagina niet gevonden.</p>} />
        </Routes>
      </Suspense>
    </div>
  )
}

export default MailingPage
