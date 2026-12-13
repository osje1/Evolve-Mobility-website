import { useProfile } from './PortalApp.jsx'

// Start screen. Today, the outlook and the past follow in the next part.
function HomePage() {
  const { profile } = useProfile()
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Hoi {profile.firstName}</h1>
      <p className="mt-2 text-ink-600">Hier zie je straks je planning.</p>
    </div>
  )
}

export default HomePage
