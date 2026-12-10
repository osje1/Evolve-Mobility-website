import { lazy, Suspense, useState } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { LoadState, PageHeader, useAdminData, useFlash } from '../ui.jsx'
import { MAILING_STATUS_LABELS } from '../../../shared/config.js'

const CustomersTab = lazy(() => import('./CustomersTab.jsx'))
const CustomerDetail = lazy(() => import('./CustomerDetail.jsx'))
const TemplatesTab = lazy(() => import('./TemplatesTab.jsx'))
const TemplateEditor = lazy(() => import('./TemplateEditor.jsx'))
const SettingsTab = lazy(() => import('./SettingsTab.jsx'))
const LogTab = lazy(() => import('./LogTab.jsx'))
const DeletedTab = lazy(() => import('./DeletedTab.jsx'))

const TABS = [
  { to: '/beheer/mailing', label: 'Klanten', end: true },
  { to: '/beheer/mailing/templates', label: 'Templates' },
  { to: '/beheer/mailing/instellingen', label: 'Instellingen' },
  { to: '/beheer/mailing/log', label: 'Verzendlog' },
]

function Counts({ counts }) {
  return (
    <ul className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Aantal klanten per status">
      {Object.entries(MAILING_STATUS_LABELS).map(([status, label]) => (
        <li key={status}>
          <Link
            to={`/beheer/mailing?status=${status}`}
            className="flex h-full items-baseline justify-between gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500"
          >
            <span className="text-xs font-medium text-ink-600">{label}</span>
            <span className="font-heading text-lg font-semibold text-ink-950" data-testid={`aantal-${status}`}>
              {counts[status] ?? 0}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function MailingPage() {
  const overview = useAdminData('/mailing/overzicht')
  const [flash, showFlash] = useFlash()
  const [busy, setBusy] = useState(false)

  async function setPaused(paused) {
    setBusy(true)
    try {
      await adminApi('/mailing/noodrem', { method: 'POST', body: { gepauzeerd: paused } })
      showFlash(paused ? 'Mailing is gepauzeerd. Er gaan geen mails meer uit.' : 'Mailing is hervat.')
      overview.reload()
    } catch (error) {
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader title="Mailing">
        {overview.data &&
          (overview.data.paused ? (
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
      <LoadState state={overview}>
        {(data) => (
          <>
            {data.paused && (
              <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
                Mailing is gepauzeerd. Er gaan geen mails uit, ook geen geplande herinneringen, tot u op Mailing hervatten klikt.
              </p>
            )}
            {!data.processingAllowed && (
              <p className="mb-4 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
                Dit is een preview. Deze deelt de database met de live site, daarom worden mails hier niet verwerkt. Klanten toevoegen en testmails naar
                uzelf werken wel.
              </p>
            )}
            {data.processingAllowed && !data.production && (
              <p className="mb-4 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
                Testomgeving: mails gaan niet naar klanten maar naar het beheeradres, met [TEST] in het onderwerp.
              </p>
            )}
            <Counts counts={data.counts} />
            <nav aria-label="Mailing onderdelen" className="mb-6 overflow-x-auto">
              <ul className="flex min-w-max gap-1 border-b border-ink-200">
                {TABS.map((tab) => (
                  <li key={tab.to}>
                    <NavLink
                      to={tab.to}
                      end={tab.end}
                      className={({ isActive }) =>
                        `-mb-px block border-b-2 px-4 py-2 text-sm font-semibold ${isActive ? 'border-flare-700 text-ink-950' : 'border-transparent text-ink-600 hover:text-ink-950'}`
                      }
                    >
                      {tab.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <Suspense fallback={null}>
              <Routes>
                <Route index element={<CustomersTab overview={data} onChange={overview.reload} />} />
                <Route path="klanten/:id" element={<CustomerDetail overview={data} onChange={overview.reload} />} />
                <Route path="templates" element={<TemplatesTab />} />
                <Route path="templates/:brand/:step" element={<TemplateEditor />} />
                <Route path="instellingen" element={<SettingsTab onChange={overview.reload} />} />
                <Route path="log" element={<LogTab />} />
                <Route path="verwijderd" element={<DeletedTab onChange={overview.reload} />} />
                <Route path="*" element={<p className="text-ink-700">Pagina niet gevonden.</p>} />
              </Routes>
            </Suspense>
          </>
        )}
      </LoadState>
    </div>
  )
}

export default MailingPage
