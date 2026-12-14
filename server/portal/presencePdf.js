// The presence list as PDF, for the invoice to the dealer: logo, dealer, period and the total of customers
// present at the top; per customer the date, time of registration, location, name, number plate, trainer,
// status and signature. No phone numbers, e-mail addresses, fees or project numbers.
import { PRESENCE_LABELS } from '../../shared/portal.js'
import { formatDateNumeric, formatInstant } from '../../shared/time.js'
import { createListDocument } from '../pdf/document.js'

function timeOf(instant) {
  return new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).format(instant)
}

export function presencePdfName({ from, to }) {
  return `presentie-${from ?? 'begin'}-tot-${to ?? 'nu'}.pdf`
}

export async function presencePdf(days, { from, to, dealerName }, now) {
  const present = days.reduce((sum, day) => sum + day.present, 0)
  const period = from && to ? (from === to ? formatDateNumeric(from) : `${formatDateNumeric(from)} tot en met ${formatDateNumeric(to)}`) : from ? `vanaf ${formatDateNumeric(from)}` : to ? `tot en met ${formatDateNumeric(to)}` : 'alle afgeronde dagen'
  const document = await createListDocument({
    title: 'Presentielijst trainingen',
    landscape: true,
    lines: [`Dealer: ${dealerName ?? 'alle dealers'}`, `Periode: ${period}`, `Totaal aanwezige klanten: ${present}`],
  })
  const lines = days.flatMap((day) => day.lines.map((line) => ({ ...line, location: `${day.dealer.name}, ${day.location.city}` })))
  if (lines.length === 0) {
    document.note('Geen afgeronde dagen in deze selectie.')
    return document.finish(`Gemaakt op ${formatInstant(now)}`)
  }
  const images = new Map()
  for (const line of lines) {
    if (!line.signature) continue
    try {
      images.set(line.bookingId, await document.pdf.embedPng(Buffer.from(line.signature.replace(/^data:image\/png;base64,/, ''), 'base64')))
    } catch {
      // An unreadable image never breaks the whole list; the status is still there.
    }
  }
  const columns = [
    { label: 'Datum', width: 9 },
    { label: 'Geregistreerd', width: 9 },
    { label: 'Locatie', width: 17 },
    { label: 'Klant', width: 16 },
    { label: 'Kenteken', width: 9 },
    { label: 'Trainer', width: 14 },
    { label: 'Status', width: 10 },
    {
      label: 'Handtekening',
      width: 16,
      draw(page, box, row) {
        const image = images.get(row.bookingId)
        if (!image) return false
        const scale = Math.min(box.width / image.width, box.height / image.height)
        page.drawImage(image, { x: box.x, y: box.y, width: image.width * scale, height: image.height * scale })
      },
    },
  ]
  document.table(
    columns,
    lines.map((line) => ({
      bookingId: line.bookingId,
      cells: [
        formatDateNumeric(line.date),
        line.registeredAt ? timeOf(new Date(line.registeredAt)) : '',
        line.location,
        line.customerName,
        line.licensePlateFormatted,
        line.trainer,
        { text: `${PRESENCE_LABELS[line.status]}${line.adjusted ? ' *' : ''}`, bold: line.status === 'aanwezig' },
        line.signature && !images.has(line.bookingId) ? 'Kon niet worden getoond' : '',
      ],
    })),
    { rowHeight: (row) => (images.has(row.bookingId) ? 40 : 22), footer: `Totaal aanwezige klanten: ${present}` },
  )
  if (lines.some((line) => line.adjusted)) document.note('* aangepast door Evolve Mobility na de registratie.')
  return document.finish(`Gemaakt op ${formatInstant(now)}`)
}

