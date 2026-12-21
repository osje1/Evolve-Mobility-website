import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import logo from '../assets/evolve-mobility-logo.png'
import { api } from '../lib/apiClient.js'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { NAV_PAGES, prefetchPage, prefetchPages } from './pages.js'

const NAV = [
  { to: '/beheer', label: 'Home', end: true },
  { to: '/beheer/agenda', label: 'Agenda' },
  { to: '/beheer/boekingen', label: 'Boekingen' },
  { to: '/beheer/dealers', label: 'Dealers en merken' },
  { to: '/beheer/opdrachtnemers', label: 'Opdrachtnemers' },
  { to: '/beheer/presentie', label: 'Presentie' },
  { to: '/beheer/mailing', label: 'Mailing' },
  { to: '/beheer/opruimen', label: 'Opruimen' },
  { to: '/beheer/beveiliging', label: 'Beveiliging' },
]

async function logout() {
  try {
    await api('/api/beheer/uitloggen', { method: 'POST', body: {} })
  } finally {
    window.location.assign('/beheer/inloggen')
  }
}

function AdminLayout() {
  usePrivatePageMeta('Beheer | Evolve Mobility')
  // The code of the other tabs is fetched in the background, so switching tabs only waits for data.
  useEffect(() => prefetchPages(), [])
  return (
    <div className="flex min-h-screen flex-col bg-ink-50 supports-[height:100dvh]:min-h-dvh">
      <header className="bg-black text-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Evolve Mobility" className="h-5 w-auto sm:h-6" width="164" height="24" />
            <span className="text-sm font-medium text-ink-300">Beheer</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="rounded-full border border-white/25 px-4 py-2 text-sm font-semibold text-white transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-white/60 focus-visible:ring-offset-black"
          >
            Uitloggen
          </button>
        </div>
        <nav aria-label="Beheer navigatie" className="mx-auto max-w-6xl overflow-x-auto px-2 sm:px-4">
          <ul className="flex min-w-max gap-1 pb-2">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onPointerEnter={() => prefetchPage(NAV_PAGES[item.to])}
                  onFocus={() => prefetchPage(NAV_PAGES[item.to])}
                  className={({ isActive }) =>
                    `block rounded-full px-4 py-2 text-sm font-medium focus-visible:ring-offset-black ${
                      isActive ? 'bg-white text-ink-950' : 'text-ink-200 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  )
}

export default AdminLayout
