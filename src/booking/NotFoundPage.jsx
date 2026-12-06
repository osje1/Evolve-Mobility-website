import BookingLayout from './BookingLayout.jsx'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'

function NotFoundPage() {
  usePrivatePageMeta('Pagina niet gevonden | Evolve Mobility')
  return (
    <BookingLayout>
      <section className="mx-auto max-w-3xl px-5 py-20 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Pagina niet gevonden</h1>
        <p className="mt-4 text-lg text-ink-600">Deze pagina bestaat niet.</p>
      </section>
    </BookingLayout>
  )
}

export default NotFoundPage
