import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LoginPage from './LoginPage.jsx'
import AdminLayout from './AdminLayout.jsx'
import { PageSkeleton } from './ui.jsx'
import { pageLoaders } from './pages.js'
import { api, ApiError } from '../lib/apiClient.js'

const HomePage = lazy(pageLoaders.home)
const ReviewPage = lazy(pageLoaders.review)
const AgendaPage = lazy(pageLoaders.agenda)
const BookingsPage = lazy(pageLoaders.bookings)
const BookingDetailPage = lazy(pageLoaders.bookingDetail)
const DayPlanPage = lazy(pageLoaders.dayPlan)
const DayViewPage = lazy(pageLoaders.dayView)
const FeesPage = lazy(pageLoaders.fees)
const PresenceReportPage = lazy(pageLoaders.presence)
const DealersPage = lazy(pageLoaders.dealers)
const MailingPage = lazy(pageLoaders.mailing)
const CleanupPage = lazy(pageLoaders.cleanup)
const SecurityPage = lazy(pageLoaders.security)
const ContractorsPage = lazy(() => pageLoaders.contractors().then((module) => ({ default: module.ContractorsPage })))
const ContractorDetailPage = lazy(() => pageLoaders.contractors().then((module) => ({ default: module.ContractorDetailPage })))

// Checks the session once; without one the user goes to the login page and returns afterwards. The page
// itself loads at the same time (no waiting chain): every dashboard request needs the session as well, so
// nothing is shown without one, and a 401 on any request also leads to the login page.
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
        <Route index element={<Suspense fallback={<PageSkeleton />}><HomePage /></Suspense>} />
        <Route path="te-controleren" element={<Suspense fallback={<PageSkeleton />}><ReviewPage /></Suspense>} />
        <Route path="agenda" element={<Suspense fallback={<PageSkeleton />}><AgendaPage /></Suspense>} />
        {/* Former pages, now part of the agenda: old links keep working. */}
        <Route path="overzicht" element={<Navigate to="/beheer/agenda" replace />} />
        <Route path="beschikbaarheid" element={<Navigate to="/beheer/agenda" replace />} />
        <Route path="boekingen" element={<Suspense fallback={<PageSkeleton />}><BookingsPage /></Suspense>} />
        <Route path="boekingen/:id" element={<Suspense fallback={<PageSkeleton />}><BookingDetailPage /></Suspense>} />
        <Route path="dagplanning/:date" element={<Suspense fallback={<PageSkeleton />}><DayPlanPage /></Suspense>} />
        <Route path="dag/:date" element={<Suspense fallback={<PageSkeleton />}><DayViewPage /></Suspense>} />
        <Route path="dealers" element={<Suspense fallback={<PageSkeleton />}><DealersPage /></Suspense>} />
        <Route path="mailing/*" element={<Suspense fallback={<PageSkeleton />}><MailingPage /></Suspense>} />
        <Route path="opdrachtnemers" element={<Suspense fallback={<PageSkeleton />}><ContractorsPage /></Suspense>} />
        <Route path="presentie" element={<Suspense fallback={<PageSkeleton />}><PresenceReportPage /></Suspense>} />
        <Route path="vergoedingen" element={<Suspense fallback={<PageSkeleton />}><FeesPage /></Suspense>} />
        <Route path="opdrachtnemers/:id" element={<Suspense fallback={<PageSkeleton />}><ContractorDetailPage /></Suspense>} />
        <Route path="opruimen" element={<Suspense fallback={<PageSkeleton />}><CleanupPage /></Suspense>} />
        <Route path="beveiliging" element={<Suspense fallback={<PageSkeleton />}><SecurityPage /></Suspense>} />
        <Route path="*" element={<p className="text-ink-700">Pagina niet gevonden.</p>} />
      </Route>
    </Routes>
  )
}

export default AdminApp
