// Search engine data per site page: the title (browser tab and Google result) and the description under
// the link in Google. Used by PageMeta in the browser and by scripts/prerender.mjs at build time, so both
// always agree. None of this is visible text on the page itself.
export const SITE_URL = 'https://www.evolvemobility.nl'
export const DEFAULT_IMAGE = `${SITE_URL}/videos/problem-section-poster.jpg`

export const SEO_PAGES = {
  '/': {
    title: 'Training elektrisch rijden en EV-gebruikerstraining | Evolve Mobility',
    description:
      "Gebruikerstraining elektrische auto: persoonlijke uitleg over laden, actieradius en rijhulpsystemen. Landelijk netwerk van eigen trainers, samen met dealers.",
  },
  '/wie-zijn-wij': {
    title: 'Wie zijn wij: EV-trainers door heel Nederland | Evolve Mobility',
    description:
      "Het team achter Evolve Mobility: een landelijk netwerk van gespecialiseerde EV-trainers voor gebruikerstraining elektrische auto, met één aanspreekpunt.",
  },
  '/voor-wie': {
    title: 'Voor wie: EV-training voor dealers en rijders | Evolve Mobility',
    description:
      "Gebruikerstraining en uitleg over elektrische auto's voor dealers en dealergroepen, EV-rijders via aangesloten dealers en importeurs met evenementen.",
  },
  '/voor-particulieren': {
    title: 'Training elektrisch rijden voor particulieren | Evolve Mobility',
    description:
      'Persoonlijke training van circa 75 minuten over je elektrische auto: laden, actieradius, rijhulpsystemen en efficiënt rijden. Via een aangesloten dealer.',
  },
  '/voor-dealers': {
    title: 'Gebruikerstraining elektrische auto voor dealers | Evolve Mobility',
    description:
      'EV-gebruikerstraining voor de klanten van dealers en dealergroepen: wij regelen planning, trainer, uitvoering en kwaliteitsbewaking, door heel Nederland.',
  },
  '/contact': {
    title: 'Contact | Evolve Mobility, training elektrisch rijden',
    description:
      "Neem contact op over een gebruikerstraining voor elektrische auto's, dealerintroducties of ons landelijke netwerk van EV-trainers.",
  },
}

export function canonicalUrl(path) {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`
}
