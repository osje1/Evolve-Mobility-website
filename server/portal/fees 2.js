// "Mijn vergoedingen" in the portal and the month overview in the dashboard: confirmed days with project
// number, location and fee, and the total of the month in whole cents. A contractor only ever gets his own.
import { contractorName, formatEuro } from '../../shared/portal.js'
import { formatDateMedium, formatInstant, formatMonth, todayInAmsterdam } from '../../shared/time.js'
import { feeOverview } from './contractors.js'
import { createListDocument } from '../pdf/document.js'

export function currentMonth(now) {
  return todayInAmsterdam(now).slice(0, 7)
}

// The contractor's own fees of a month. The contractor id comes from the session, never from the request.
export async function contractorFees(db, contractor, month) {
  const overview = await feeOverview(db, { month, contractorId: contractor.id })
  const group = overview.groups[0]
  return {
    month,
    kind: contractor.kind,
    days: group?.days ?? [],
    totalCents: group?.totalCents ?? 0,
  }
}

function monthTitle(month) {
  const [year, number] = month.split('-').map(Number)
  return formatMonth(year, number)
}

export function feesPdfName(contractor, month) {
  return `vergoedingen-${contractor.letter ?? 'x'}-${month}.pdf`
}

// The month overview as an A4 PDF, for the contractor's invoice to Evolve Mobility.
export async function feesPdf(contractor, fees, now) {
  const vat = contractor.kind === 'zzp'
  const document = await createListDocument({
    title: `Vergoedingen ${monthTitle(fees.month)}`,
    lines: [
      `${contractorName(contractor)}${contractor.letter ? ` (${contractor.letter})` : ''}`,
      vat ? 'Bedragen exclusief btw.' : 'Bedragen per gewerkte dag.',
    ],
  })
  const columns = [
    { label: 'Datum', width: 22 },
    { label: 'Locatie', width: 40 },
    { label: 'Projectnummer', width: 20 },
    { label: 'Vergoeding', width: 18, align: 'right' },
  ]
  const rows = fees.days.map((day) => ({
    cells: [formatDateMedium(day.date), `${day.dealerName}, ${day.location.city}`, day.projectNumber ?? '', formatEuro(day.feeCents)],
  }))
  if (rows.length === 0) {
    document.note('In deze maand zijn geen bevestigde dagen.')
  } else {
    document.table(columns, rows, {
      footer: [`Totaal (${fees.days.length} ${fees.days.length === 1 ? 'dag' : 'dagen'})`, '', '', formatEuro(fees.totalCents)],
    })
  }
  return document.finish(`Gemaakt op ${formatInstant(now)}`)
}
