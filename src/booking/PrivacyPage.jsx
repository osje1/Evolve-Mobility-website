import BookingLayout from './BookingLayout.jsx'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { CONTACT_EMAIL, DEFAULT_CLEANUP_MONTHS } from '../../shared/config.js'

// Placeholder text. Oscar replaces this with the final privacy statement before going live.
// Concept sentence about keeping sent mails for one month (Verzonden in the dashboard). Oscar wants it in the
// concept text but not live yet: it only shows on the local development server until he approves it.
const SHOW_DRAFT_RETENTION = import.meta.env.DEV

function PrivacyPage() {
  usePrivatePageMeta('Privacyverklaring | Evolve Mobility')
  return (
    <BookingLayout>
      <article className="mx-auto max-w-3xl px-5 py-10 sm:px-6 sm:py-16">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Privacyverklaring</h1>
        <p className="mt-4 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
          Dit is een voorlopige tekst. De definitieve privacyverklaring volgt.
        </p>
        <div className="mt-8 grid gap-8 leading-relaxed text-ink-700">
          <section>
            <h2 className="text-xl font-semibold">Wie zijn wij</h2>
            <p className="mt-2">
              Evolve Mobility verzorgt persoonlijke trainingen Elektrisch rijden voor klanten van autodealers. Voor vragen over
              privacy kunt u mailen naar {CONTACT_EMAIL}.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Welke gegevens wij verwerken</h2>
            <p className="mt-2">
              Als u een afspraak maakt, vragen wij uw naam, adres, e-mailadres, mobiele telefoonnummer, het kenteken van uw auto
              en eventueel het merk, het model en een opmerking.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Waarvoor wij uw gegevens gebruiken</h2>
            <p className="mt-2">
              Om uw afspraak in te plannen en te bevestigen, om met de dealer te controleren of u recht heeft op de training, en
              om u te bereiken als er iets verandert aan uw afspraak.
            </p>
            <p className="mt-2">
              Om fouten bij het invullen te voorkomen, zoeken wij uw adres op bij het openbare adressenregister van de overheid (PDOK)
              en het merk, model, de kleur en de brandstof van uw auto bij de openbare gegevens van de RDW. Daarvoor sturen wij alleen
              uw postcode en huisnummer, en uw kenteken. Uw naam en andere gegevens worden daarbij niet gedeeld.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Uitnodiging namens uw dealer</h2>
            {/* Concept: Oscar checks this section (role towards the dealer, retention period). */}
            <p className="mt-2 rounded-xl border border-flare-200 bg-flare-50 p-3 text-sm text-flare-900">Concepttekst, wordt nog gecontroleerd.</p>
            <p className="mt-2">
              Heeft u een nieuwe auto gekocht bij een dealer waarmee wij samenwerken, dan ontvangen wij van die dealer uw naam, e-mailadres, kenteken en het
              merk van uw auto. Wij gebruiken deze gegevens alleen om u in opdracht van de dealer uit te nodigen voor de gratis training, met daarna hoogstens
              twee herinneringen. Het merk, model, de brandstof en de datum van tenaamstelling van uw auto zoeken wij op bij de openbare gegevens van de RDW.
            </p>
            <p className="mt-2">
              In deze mails gebruiken wij geen tracking: wij zien niet of u een mail opent of op een link klikt. Onderaan elke mail kunt u zich afmelden. Daarna
              bewaren wij alleen een onherleidbare code van uw e-mailadres, zodat u geen mail meer van ons ontvangt. Gegevens van klanten die geen afspraak maken,
              verwijderen wij uiterlijk {DEFAULT_CLEANUP_MONTHS} maanden na de laatste mail.
            </p>
            {SHOW_DRAFT_RETENTION && (
              <p className="mt-2" data-testid="concept-bewaren-mails">
                Een kopie van elke mail die wij u sturen (de uitnodiging, de herinneringen en de mails over uw afspraak) bewaren wij één maand, zodat wij bij vragen
                kunnen nagaan wat u van ons heeft ontvangen. Daarna wordt de kopie automatisch verwijderd.
              </p>
            )}
          </section>
          <section>
            <h2 className="text-xl font-semibold">Hoe lang wij uw gegevens bewaren</h2>
            <p className="mt-2">
              Uw persoonsgegevens worden uiterlijk {DEFAULT_CLEANUP_MONTHS} maanden na de datum van uw afspraak verwijderd.
            </p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Cookies en tracking</h2>
            <p className="mt-2">Op de pagina's voor het maken van een afspraak gebruiken wij geen tracking en geen analytische cookies.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold">Uw rechten</h2>
            <p className="mt-2">
              U kunt uw gegevens inzien, laten aanpassen of laten verwijderen door te mailen naar {CONTACT_EMAIL}.
            </p>
          </section>
        </div>
      </article>
    </BookingLayout>
  )
}

export default PrivacyPage
