import { NavLink, Outlet } from 'react-router-dom'
import logo from '../assets/evolve-mobility-logo.png'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { AppNotices } from './AppNotices.jsx'

const NAV = [
  { to: '/portal', label: 'Home', end: true },
  { to: '/portal/beschikbaarheid', label: 'Beschikbaar' },
  { to: '/portal/account', label: 'Account' },
]

// Mobile first: header at the top, tabs at the bottom within reach of the thumb. Safe areas keep the
// content clear of the notch and the home bar when the app runs from the home screen.
function PortalLayout() {
  usePrivatePageMeta('Evolve Trainer')
  return (
    <div className="flex min-h-screen flex-col bg-ink-50 supports-[height:100dvh]:min-h-dvh">
      <header className="sticky top-0 z-20 bg-black pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-3">
          <img src={logo} alt="Evolve Mobility" className="h-5 w-auto" width="164" height="24" />
          <span className="text-sm font-medium text-ink-300">Trainer</span>
        </div>
        <AppNotices />
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
        <Outlet />
      </main>
      <nav aria-label="Hoofdmenu" className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 bg-white pb-[env(safe-area-inset-bottom)] shadow-floating">
        <ul className="mx-auto flex max-w-3xl">
          {NAV.map((item) => (
            <li key={item.to} className="flex-1">
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-14 items-center justify-center px-2 text-sm font-semibold focus-visible:ring-inset ${isActive ? 'text-flare-700' : 'text-ink-600 hover:text-ink-950'}`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

export default PortalLayout
