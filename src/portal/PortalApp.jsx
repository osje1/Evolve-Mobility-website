import { Component, createContext, lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LoginPage from './LoginPage.jsx'
import SignupPage from './SignupPage.jsx'
import { ForgotPasswordPage, ResetPasswordPage } from './PasswordPages.jsx'
import PortalLayout from './PortalLayout.jsx'
import { Skeleton } from './ui.jsx'
import { portalApi } from './portalApi.js'
import { ApiError } from '../lib/apiClient.js'
import { clearPortalCache } from './usePortalData.js'

const PROFILE_KEY = 'em_portal_cache:profiel'

function storeProfile(profile) {
  try {
    const stored = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null')
    // Another account on this phone: forget what the previous one stored.
    if (stored && stored.id !== profile.id) clearPortalCache()
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
  } catch {
    // Storage not available.
  }
}

function readStoredProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null')
  } catch {
    return null
  }
}

const HomePage = lazy(() => import('./HomePage.jsx'))
const AccountPage = lazy(() => import('./AccountPage.jsx'))
const DayPage = lazy(() => import('./DayPage.jsx'))
const AvailabilityPage = lazy(() => import('./AvailabilityPage.jsx'))
const FeesPage = lazy(() => import('./FeesPage.jsx'))
const CalendarPage = lazy(() => import('./CalendarPage.jsx'))
const PresencePage = lazy(() => import('./PresencePage.jsx'))

const ProfileContext = createContext(null)
export const useProfile = () => useContext(ProfileContext)

// Loads the own profile once; without a session the contractor goes to the login page.
function RequireSession({ children }) {
  const [state, setState] = useState({ status: 'checking' })
  useEffect(() => {
    let cancelled = false
    portalApi('/ik', { public: true })
      .then((profile) => {
        if (cancelled) return
        storeProfile(profile)
        setState({ status: 'ok', profile })
      })
      .catch((error) => {
        if (cancelled) return
        if (error instanceof ApiError && error.status === 401) {
          clearPortalCache()
          window.location.replace('/portal/inloggen')
          return
        }
        // Without internet the app still opens with the profile and data stored on this phone.
        const stored = readStoredProfile()
        if (error instanceof ApiError && error.status === 0 && stored) setState({ status: 'ok', profile: stored })
        else setState({ status: 'error', message: error.message })
      })
    return () => {
      cancelled = true
    }
  }, [])
  if (state.status === 'checking') return null
  if (state.status === 'error') {
    return (
      <p role="alert" className="p-8 text-center text-ink-700">
        {state.message || 'Het portaal kon niet worden geladen.'} Vernieuw de pagina.
      </p>
    )
  }
  return <ProfileContext.Provider value={{ profile: state.profile, setProfile: (profile) => setState({ status: 'ok', profile }) }}>{children}</ProfileContext.Provider>
}

// A screen that cannot be loaded (for example its script without internet, before the app is stored on
// the phone) shows a plain message instead of an empty app.
class PageBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="grid gap-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-base">
        <h1 className="text-xl font-semibold">Deze pagina kon niet worden geladen</h1>
        <p className="leading-relaxed text-ink-700">Controleer je internetverbinding en probeer het opnieuw. Wat je al hebt geregistreerd, blijft bewaard.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="inline-flex min-h-12 items-center rounded-full bg-flare-700 px-6 text-sm font-semibold text-white shadow-raised transition-transform duration-150 ease-premium active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2"
            onClick={() => window.location.reload()}
          >
            Opnieuw proberen
          </button>
          <Link
            to="/portal"
            className="inline-flex min-h-12 items-center rounded-full border border-ink-300 px-6 text-sm font-semibold text-ink-900 transition-transform duration-150 ease-premium hover:bg-ink-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2"
          >
            Naar home
          </Link>
        </div>
      </div>
    )
  }
}

// A new boundary per address, so going to another screen tries again.
function Page({ children }) {
  const { pathname } = useLocation()
  return (
    <PageBoundary key={pathname}>
      <Suspense fallback={<Skeleton />}>{children}</Suspense>
    </PageBoundary>
  )
}

const page = (element) => <Page>{element}</Page>

function PortalApp() {
  return (
    <Routes>
      <Route path="/portal/inloggen" element={<LoginPage />} />
      <Route path="/portal/aanmelden" element={<SignupPage />} />
      <Route path="/portal/wachtwoord-vergeten" element={<ForgotPasswordPage />} />
      <Route path="/portal/wachtwoord-herstellen" element={<ResetPasswordPage />} />
      <Route
        path="/portal"
        element={
          <RequireSession>
            <PortalLayout />
          </RequireSession>
        }
      >
        <Route index element={page(<HomePage />)} />
        <Route path="dag/:id" element={page(<DayPage />)} />
        <Route path="dag/:id/klant/:bookingId" element={page(<PresencePage />)} />
        <Route path="beschikbaarheid" element={page(<AvailabilityPage />)} />
        <Route path="vergoedingen" element={page(<FeesPage />)} />
        <Route path="agenda" element={page(<CalendarPage />)} />
        <Route path="account" element={page(<AccountPage />)} />
        <Route path="*" element={<Navigate to="/portal" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/portal" replace />} />
    </Routes>
  )
}

export default PortalApp
