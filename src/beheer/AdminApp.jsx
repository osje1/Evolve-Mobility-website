import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LoginPage from './LoginPage.jsx'
import AdminLayout from './AdminLayout.jsx'
import { api, ApiError } from '../lib/apiClient.js'

const HomePage = lazy(() => import('./HomePage.jsx'))
const ReviewPage = lazy(() => import('./ReviewPage.jsx'))
const AgendaPage = lazy(() => import('./AgendaPage.jsx'))
const BookingsPage = lazy(() => import('./BookingsPage.jsx'))
const BookingDetailPage = lazy(() => import('./BookingDetailPage.jsx'))
const DayPlanPage = lazy(() => import('./DayPlanPage.jsx'))
const DayViewPage = lazy(() => import('./DayViewPage.jsx'))
const FeesPage = lazy(() => import('./FeesPage.jsx'))
const PresenceReportPage = lazy(() => import('./PresenceReportPage.jsx'))
const DealersPage = lazy(() => import('./DealersPage.jsx'))
const MailingPage = lazy(() => import('./mailing/MailingPage.jsx'))
const CleanupPage = lazy(() => import('./CleanupPage.jsx'))
const SecurityPage = lazy(() => import('./SecurityPage.jsx'))
const ContractorsPage = lazy(() => import('./ContractorsPage.jsx').then((module) => ({ default: module.ContractorsPage })))
const ContractorDetailPage = lazy(() => import('./ContractorsPage.jsx').then((module) => ({ default: module.ContractorDetailPage })))

// Checks the session once; without one the user goes to the login page and returns afterwards.
function RequireSession({ children }) {
  const location = useLocation()
  const [status, setStatus] = useState('checking')

  useEffect(() => {
    let cancelled = false
    api('/api/beheer/sessie')
      .then(() => !cancelled && setStatus('ok'))
      .catch((error) => {
        if (cancelled) return
        if (error instanceof ApiError && error.status === 401) {
          const back = location.pathname + location.search
          window.location.replace(`/beheer/inloggen?terug=${encodeURIComponent(back)}`)
        } else {
          setStatus('error')
        }
      })
    return () => {
      cancelled = true
    }
    // Only on first load; later 401s are handled per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (status === 'checking') return null
  if (status === 'error') {
    return <p className="p-8 text-center text-ink-700">Het dashboard kon niet worden geladen. Vernieuw de pagina.</p>
  }
  return children
}

function AdminApp() {
  return (
    <Routes>
      <Route path="inloggen" element={<LoginPage />} />
      <Route
        element={
          <RequireSession>
            <AdminLayout />
          </RequireSession>
        }
      >
        <Route index element={<Suspense fallback={null}><HomePage /></Suspense>} />
        <Route path="te-controleren" element={<Suspense fallback={null}><ReviewPage /></Suspense>} />
        <Route path="agenda" element={<Suspense fallback={null}><AgendaPage /></Suspense>} />
        {/* Former pages, now part of the agenda: old links keep working. */}
        <Route path="overzicht" element={<Navigate to="/beheer/agenda" replace />} />
        <Route path="beschikbaarheid" element={<Navigate to="/beheer/agenda" replace />} />
        <Route path="boekingen" element={<Suspense fallback={null}><BookingsPage /></Suspense>} />
        <Route path="boekingen/:id" element={<Suspense fallback={null}><BookingDetailPage /></Suspense>} />
        <Route path="dagplanning/:date" element={<Suspense fallback={null}><DayPlanPage /></Suspense>} />
        <Route path="dag/:date" element={<Suspense fallback={null}><DayViewPage /></Suspense>} />
        <Route path="dealers" element={<Suspense fallback={null}><DealersPage /></Suspense>} />
        <Route path="mailing/*" element={<Suspense fallback={null}><MailingPage /></Suspense>} />
        <Route path="opdrachtnemers" element={<Suspense fallback={null}><ContractorsPage /></Suspense>} />
        <Route path="presentie" element={<Suspense fallback={null}><PresenceReportPage /></Suspense>} />
        <Route path="vergoedingen" element={<Suspense fallback={null}><FeesPage /></Suspense>} />
        <Route path="opdrachtnemers/:id" element={<Suspense fallback={null}><ContractorDetailPage /></Suspense>} />
        <Route path="opruimen" element={<Suspense fallback={null}><CleanupPage /></Suspense>} />
        <Route path="beveiliging" element={<Suspense fallback={null}><SecurityPage /></Suspense>} />
        <Route path="*" element={<p className="text-ink-700">Pagina niet gevonden.</p>} />
      </Route>
    </Routes>
  )
}

export default AdminApp
