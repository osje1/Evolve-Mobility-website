import { Link } from 'react-router-dom'
import logo from '../assets/evolve-mobility-logo.png'
import { CONTACT_EMAIL } from '../../shared/config.js'

// Calm layout for customer pages: only the logo, no navigation to the rest of the site.
function BookingLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-ink-50 supports-[height:100dvh]:min-h-dvh">
      <header className="bg-black">
        <div className="mx-auto flex max-w-3xl items-center px-5 py-4 sm:px-6">
          <img src={logo} alt="Evolve Mobility" className="h-6 w-auto" width="164" height="24" />
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="bg-ink-950 text-ink-300">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-5 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Vragen over uw afspraak? Mail naar{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-flare-400 underline-offset-4 hover:underline focus-visible:ring-offset-ink-950">
              {CONTACT_EMAIL}
            </a>
          </p>
          <p className="flex gap-4 text-ink-400">
            <Link to="/privacyverklaring" target="_blank" rel="noopener" className="hover:text-white hover:underline focus-visible:ring-offset-ink-950">
              Privacyverklaring
            </Link>
            <span>&copy; {new Date().getFullYear()} Evolve Mobility</span>
          </p>
        </div>
      </footer>
    </div>
  )
}

export default BookingLayout
