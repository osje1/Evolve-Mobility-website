import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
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

const page = (element) => <Suspense fallback={<Skeleton />}>{element}</Suspense>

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
        <Route path="beschikbaarheid" element={page(<AvailabilityPage />)} />
        <Route path="account" element={page(<AccountPage />)} />
        <Route path="*" element={<Navigate to="/portal" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/portal" replace />} />
    </Routes>
  )
}

export default PortalApp
