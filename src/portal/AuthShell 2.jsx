import logo from '../assets/evolve-mobility-logo.png'

// Layout of the screens before logging in: dark band with the logo, one card in the middle.
function AuthShell({ title, intro, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-ink-50 supports-[height:100dvh]:min-h-dvh">
      <header className="bg-black pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-4">
          <img src={logo} alt="Evolve Mobility" className="h-5 w-auto" width="164" height="24" />
          <span className="text-sm font-medium text-ink-300">Trainer</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {intro && <p className="mt-2 leading-relaxed text-ink-600">{intro}</p>}
        <div className="mt-6">{children}</div>
      </main>
    </div>
  )
}

export default AuthShell
