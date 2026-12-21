// Display helpers for the mailing screens.
import { formatDateMedium, formatInstant, todayInAmsterdam } from '../../../shared/time.js'

// "Cupra Born, elektrisch, tenaamgesteld op 12 november 2026"
export function rdwSummary(rdw) {
  if (!rdw || !rdw.status) return null
  if (rdw.status !== 'gevonden') return null
  const fuel = rdw.fuel === 'elektrisch' ? 'elektrisch' : rdw.fuelLabel ? rdw.fuelLabel.toLowerCase() : null
  return [[rdw.brand, rdw.model].filter(Boolean).join(' '), fuel, rdw.registeredOn ? `tenaamgesteld op ${formatDateMedium(rdw.registeredOn)}` : null]
    .filter(Boolean)
    .join(', ')
}

// A warning about the RDW result, or null when the car is electric and known.
export function rdwWarning(rdw) {
  if (!rdw || !rdw.status) return null
  if (rdw.status === 'niet_gevonden') return 'Kenteken niet gevonden bij de RDW.'
  if (rdw.status === 'niet_bereikbaar') return 'De RDW was niet bereikbaar. U kunt gewoon doorgaan.'
  if (rdw.status === 'ongeldig') return 'Geen geldig kenteken.'
  if (rdw.electric === false) return `Let op: volgens de RDW niet volledig elektrisch (${rdw.fuelLabel?.toLowerCase() ?? 'onbekend'}).`
  if (rdw.electric === null || rdw.electric === undefined) return 'Brandstof onbekend bij de RDW.'
  return null
}

export function when(instant) {
  return instant ? formatInstant(instant) : ''
}

const STOP_TEXTS = {
  gepauzeerd: 'Mailing is gepauzeerd, er is niets verstuurd.',
  dagelijkse_limiet: 'Het maximum per dag is bereikt. De rest gaat de volgende werkdag.',
  tijd: 'De tijd voor deze ronde was op. De rest volgt bij de volgende ronde.',
  mailservice: 'De maildienst gaf een fout. De rest volgt bij de volgende ronde.',
  preview: 'Op een preview worden mails niet verwerkt.',
  weekend: 'In het weekend wordt niet verstuurd.',
}

const SKIP_TEXTS = {
  template: 'template nog niet compleet',
  dealerlink: 'klantlink van de dealer ontbreekt',
  adres_vandaag: 'dit adres kreeg vandaag al een mail',
  al_geclaimd: 'al in behandeling',
  afgemeld: 'net afgemeld',
  gestopt: 'net gestopt',
  ingepland: 'heeft net een afspraak ingepland',
  stap_gewijzigd: 'planning net gewijzigd',
  verwijderd: 'net verwijderd',
}

// One sentence about a processing run.
export function runSummaryText(run) {
  if (!run) return ''
  const parts = [`${run.sent} ${run.sent === 1 ? 'mail' : 'mails'} verstuurd${run.redirected ? ' (naar het beheeradres, testomgeving)' : ''}.`]
  if (run.failed) parts.push(`${run.failed} niet gelukt, volgt later opnieuw.`)
  if (run.unknown) parts.push(`${run.unknown} zonder antwoord van de maildienst, volgt later opnieuw.`)
  if (run.unusable) parts.push(`${run.unusable} met een onbruikbaar e-mailadres.`)
  const skipped = Object.entries(run.skipped ?? {})
  if (skipped.length) parts.push(`Overgeslagen: ${skipped.map(([reason, count]) => `${count} (${SKIP_TEXTS[reason] ?? reason})`).join(', ')}.`)
  if (run.stopped && STOP_TEXTS[run.stopped]) parts.push(STOP_TEXTS[run.stopped])
  return parts.join(' ')
}

const STOPPED_BY = {
  handmatig: 'door u',
  afgemeld: 'door de klant (afgemeld)',
  klacht: 'door de klant (als spam gemeld)',
}

// "Uitnodigingen gestopt op 12 dec. 2026, door u", or null when the invitations are not stopped.
export function stoppedText(customer) {
  if (!customer?.invitationsStopped) return null
  const on = customer.stoppedAt ? ` op ${formatDateMedium(todayInAmsterdam(new Date(customer.stoppedAt)))}` : ''
  return `Uitnodigingen gestopt${on}, ${STOPPED_BY[customer.stopReason] ?? 'door u'}`
}
