import { lazy, Suspense } from 'react'
import { Navigate, Routes, Route, useParams } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import ScrollToTop from './components/ScrollToTop.jsx'

// Elke pagina in een eigen chunk: een bezoeker downloadt zo alleen de pagina die hij
// opent, in plaats van de hele site in één keer. Layout (navbar/footer) blijft gewoon
// direct geladen, dus die verandert nooit van uiterlijk of gedrag.
const Home = lazy(() => import('./pages/Home.jsx'))
const WieZijnWij = lazy(() => import('./pages/WieZijnWij.jsx'))
const VoorWie = lazy(() => import('./pages/VoorWie.jsx'))
const VoorParticulieren = lazy(() => import('./pages/VoorParticulieren.jsx'))
const VoorDealers = lazy(() => import('./pages/VoorDealers.jsx'))
const Contact = lazy(() => import('./pages/Contact.jsx'))

// Booking system: own layout without the site navigation, loaded only when visited.
const BookingPage = lazy(() => import('./booking/BookingPage.jsx'))
const PrivacyPage = lazy(() => import('./booking/PrivacyPage.jsx'))
const UnsubscribePage = lazy(() => import('./booking/UnsubscribePage.jsx'))
const AdminApp = lazy(() => import('./beheer/AdminApp.jsx'))

function Site() {
  return (
    <Layout>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/wie-zijn-wij" element={<WieZijnWij />} />
          <Route path="/voor-wie" element={<VoorWie />} />
          <Route path="/voor-particulieren" element={<VoorParticulieren />} />
          <Route path="/voor-dealers" element={<VoorDealers />} />
          <Route path="/contact" element={<Contact />} />
        </Routes>
      </Suspense>
    </Layout>
  )
}

// Easy to remember address for the dashboard (www.evolvemobility.nl/dashboard). On Vercel vercel.json
// redirects it before the page loads; this route does the same during local development.
function DashboardRedirect() {
  const rest = useParams()['*']
  return <Navigate to={rest ? `/beheer/${rest}` : '/beheer'} replace />
}

function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/datuminplannen/:code" element={<BookingPage />} />
          <Route path="/privacyverklaring" element={<PrivacyPage />} />
          <Route path="/afmelden/:token" element={<UnsubscribePage />} />
          <Route path="/beheer/*" element={<AdminApp />} />
          <Route path="/dashboard/*" element={<DashboardRedirect />} />
          <Route path="/Dashboard/*" element={<DashboardRedirect />} />
          <Route path="*" element={<Site />} />
        </Routes>
      </Suspense>
    </>
  )
}

export default App
