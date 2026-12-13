// E-mail templates: simple table based HTML in the house style (black header with logo, flare accent),
// readable on mobile, plus a plain text version. Every value from the database is escaped.
import { BOOKING_STATUS, CONTACT_EMAIL, MAIL_LOGO_URL, TRAINING_DURATION_LABEL } from '../../shared/config.js'
import { formatDateLong, formatDateNumeric } from '../../shared/time.js'
import { formatSlot } from '../../shared/slots.js'
import { formatLicensePlate, formatMobile } from '../../shared/validation.js'
import { FUEL_LABELS, vehicleDisplay } from '../../shared/vehicle.js'

// Dark theme in the house style: black page, dark card, white headings, orange accents (site colours).
const COLORS = {
  page: '#0A0B0E',
  card: '#121419',
  border: '#282C34',
  text: '#FFFFFF',
  heading: '#FFFFFF',
  muted: '#C7CBD1',
  link: '#FF7D33',
  button: '#F2611A',
  panel: '#1C1F25',
}
// Text colour set twice: mail apps that rewrite "color" in their dark mode usually leave
// -webkit-text-fill-color alone.
const ink = (color) => `color:${color};-webkit-text-fill-color:${color};`
// Gmail's iOS app inverts text colours in dark mode but keeps our gradient backgrounds, which leaves dark
// text on a dark card. These two blend layers turn the inverted text white again. The CSS only matches in
// Gmail (it inserts a <u> before the body), so other mail apps see two plain spans.
const gmailWhite = (html) => `<span class="gm-screen"><span class="gm-diff">${html}</span></span>`
const GMAIL_CSS = `u + .body .gm-screen { display:block; background:#000000; mix-blend-mode:screen; }
u + .body .gm-diff { display:block; background:#000000; mix-blend-mode:difference; }
u + .body .gm-diff, u + .body .gm-diff * { color:#FFFFFF !important; -webkit-text-fill-color:#FFFFFF !important; }`
const FONT = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif"
const HEADING_FONT = "'Space Grotesk', Inter, 'Segoe UI', Helvetica, Arial, sans-serif"

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function paragraphs(text) {
  return escapeHtml(text).replace(/\r?\n/g, '<br>')
}

function p(html) {
  return `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.6;${ink(COLORS.text)}">${gmailWhite(html)}</p>`
}

function heading(text) {
  return `<h1 style="margin:0 0 20px;font-family:${HEADING_FONT};font-size:24px;line-height:1.3;font-weight:600;${ink(COLORS.heading)}">${gmailWhite(escapeHtml(text))}</h1>`
}

function link(href, label = href) {
  return `<a href="${escapeHtml(href)}" style="${ink(COLORS.link)}font-weight:600;text-decoration:underline;">${escapeHtml(label)}</a>`
}

// White text on the site's orange: 18px bold counts as large text, which keeps the contrast sufficient.
function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td bgcolor="${COLORS.button}" style="border-radius:999px;background:${COLORS.button};background-image:linear-gradient(${COLORS.button},${COLORS.button});">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 30px;font-family:${FONT};font-size:18px;font-weight:700;line-height:1.2;${ink('#FFFFFF')}text-decoration:none;border-radius:999px;">${gmailWhite(escapeHtml(label))}</a>
</td></tr></table>`
}

// rows: [[label, htmlValue]]
function detailsTable(rows) {
  const body = rows
    .map(
      ([label, value]) => `<tr>
<td style="padding:8px 12px 8px 0;vertical-align:top;font-family:${FONT};font-size:14px;line-height:1.5;${ink(COLORS.muted)}white-space:nowrap;">${gmailWhite(escapeHtml(label))}</td>
<td style="padding:8px 0;vertical-align:top;font-family:${FONT};font-size:15px;line-height:1.5;${ink(COLORS.heading)}">${gmailWhite(value)}</td>
</tr>`,
    )
    .join('')
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.panel}" style="margin:0 0 24px;background:${COLORS.panel};background-image:linear-gradient(${COLORS.panel},${COLORS.panel});border:1px solid ${COLORS.border};border-radius:16px;">
<tr><td style="padding:16px 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table></td></tr></table>`
}

function layout({ title, preheader, content, footerHtml }) {
  return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<meta name="format-detection" content="telephone=no, address=no, date=no, email=no">
<title>${escapeHtml(title)}</title>
<style>
:root { color-scheme: dark; supported-color-schemes: dark; }
[data-ogsc] p, [data-ogsc] h1, [data-ogsc] td { color: ${COLORS.text} !important; }
[data-ogsc] a { color: ${COLORS.link} !important; }
/* Phones turn addresses and dates into blue links, which are hard to read on dark: keep the text colour. */
a[x-apple-data-detectors], u + .body a:not([style]) { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
${GMAIL_CSS}
</style>
</head>
<body class="body" bgcolor="${COLORS.page}" style="margin:0;padding:0;background:${COLORS.page};background-image:linear-gradient(${COLORS.page},${COLORS.page});">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.page}" style="background:${COLORS.page};background-image:linear-gradient(${COLORS.page},${COLORS.page});">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td bgcolor="#000000" style="background:#000000;background-image:linear-gradient(#000000,#000000);border:1px solid ${COLORS.border};border-bottom:0;border-radius:20px 20px 0 0;padding:24px 28px;">
<img src="${escapeHtml(process.env.MAIL_LOGO_URL ?? MAIL_LOGO_URL)}" width="164" height="24" alt="Evolve Mobility" style="display:block;border:0;height:24px;width:164px;${ink('#FFFFFF')}font-family:${HEADING_FONT};font-size:18px;font-weight:600;">
</td></tr>
<tr><td bgcolor="${COLORS.card}" style="background:${COLORS.card};background-image:linear-gradient(${COLORS.card},${COLORS.card});border:1px solid ${COLORS.border};border-top:0;border-radius:0 0 20px 20px;padding:32px 28px;">
${content}
</td></tr>
<tr><td style="padding:20px 28px;font-family:${FONT};font-size:13px;line-height:1.5;${ink(COLORS.muted)}text-align:center;">
${gmailWhite(footerHtml ?? `Evolve Mobility, ${link(`mailto:${CONTACT_EMAIL}`, CONTACT_EMAIL)}`)}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

// Building blocks for other mail types (mailing), so every mail shares one look.
function subheading(text) {
  return `<h2 style="margin:24px 0 10px;font-family:${HEADING_FONT};font-size:18px;line-height:1.35;font-weight:600;${ink(COLORS.heading)}">${gmailWhite(escapeHtml(text))}</h2>`
}

function bulletList(items) {
  const rows = items
    .map(
      (item) => `<tr><td style="padding:0 10px 8px 0;vertical-align:top;font-family:${FONT};font-size:16px;line-height:1.6;${ink(COLORS.link)}">${gmailWhite('&#8226;')}</td>
<td style="padding:0 0 8px;vertical-align:top;font-family:${FONT};font-size:16px;line-height:1.6;${ink(COLORS.text)}">${gmailWhite(escapeHtml(item))}</td></tr>`,
    )
    .join('')
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">${rows}</table>`
}

export const mailParts = { p, heading, subheading, bulletList, button, link, layout, escapeHtml, ink, COLORS, FONT, detailsTable }

function locationLines(location) {
  return [location.name, location.street, `${location.postalCode} ${location.city}`]
}

function locationHtml(location) {
  const lines = locationLines(location).map(escapeHtml).join('<br>')
  return location.directions ? `${lines}<br><span style="${ink(COLORS.muted)}">${paragraphs(location.directions)}</span>` : lines
}

function locationText(location) {
  const lines = locationLines(location)
  if (location.directions) lines.push(location.directions)
  return lines.join('\n')
}

function timeLabel(booking) {
  return `${formatSlot({ start: booking.startTime, end: booking.endTime })} (${TRAINING_DURATION_LABEL})`
}

function fullName(booking) {
  return `${booking.firstName} ${booking.lastName}`.trim()
}

// The booking is checked against the dealer's list afterwards; only a problem leads to another mail.
const KENTEKEN_CHECK = 'Wij controleren uw kenteken nog bij de dealer. Klopt er iets niet, dan hoort u van ons. Anders hoeft u niets te doen.'

// Approved bookings (for example a plate from the dealer's mailing list) need no check, so no check sentence.
const needsCheck = (booking) => booking.status !== BOOKING_STATUS.APPROVED

const SIGNATURE_HTML = p('Met vriendelijke groet,<br>Oscar<br>Evolve Mobility')
const SIGNATURE_TEXT = 'Met vriendelijke groet,\nOscar\nEvolve Mobility'

// booking: { id, date, startTime ('HH:MM'), endTime, firstName, lastName, email, mobile, licensePlate, ... }
// location: { name, street, postalCode, city, directions }

export function customerConfirmationMail(booking, location) {
  const subject = 'Bevestiging van uw afspraak Elektrisch rijden'
  const date = formatDateLong(booking.date)
  const plate = formatLicensePlate(booking.licensePlate)
  const mobile = formatMobile(booking.mobile)
  const html = layout({
    title: subject,
    preheader: `Uw afspraak op ${date} om ${booking.startTime}.`,
    content: [
      heading('Uw afspraak is ingepland'),
      p(`Beste ${escapeHtml(fullName(booking))},`),
      p('Bedankt voor uw reservering. Hierbij bevestigen wij uw afspraak voor de training Elektrisch rijden.'),
      detailsTable([
        ['Datum', escapeHtml(date)],
        ['Tijd', escapeHtml(timeLabel(booking))],
        ['Locatie', locationHtml(location)],
        ['Kenteken', escapeHtml(plate)],
      ]),
      p('Tijdens de training krijgt u persoonlijke uitleg in uw eigen auto. We nemen rustig de functies en instellingen door die voor u belangrijk zijn.'),
      needsCheck(booking) ? p(KENTEKEN_CHECK) : '',
      p(`Wilt u iets wijzigen? Reageer dan op deze e-mail of mail naar ${link(`mailto:${CONTACT_EMAIL}`, CONTACT_EMAIL)}. Verandert er aan onze kant iets, dan bellen of appen wij u op ${escapeHtml(mobile)}.`),
      p('In de bijlage vindt u de afspraak als agendabestand.'),
      SIGNATURE_HTML,
    ].join('\n'),
  })
  const text = [
    `Beste ${fullName(booking)},`,
    '',
    'Bedankt voor uw reservering. Hierbij bevestigen wij uw afspraak voor de training Elektrisch rijden.',
    '',
    `Datum: ${date}`,
    `Tijd: ${timeLabel(booking)}`,
    `Locatie:\n${locationText(location)}`,
    `Kenteken: ${plate}`,
    '',
    'Tijdens de training krijgt u persoonlijke uitleg in uw eigen auto. We nemen rustig de functies en instellingen door die voor u belangrijk zijn.',
    '',
    ...(needsCheck(booking) ? [KENTEKEN_CHECK, ''] : []),
    `Wilt u iets wijzigen? Reageer dan op deze e-mail of mail naar ${CONTACT_EMAIL}. Verandert er aan onze kant iets, dan bellen of appen wij u op ${mobile}.`,
    '',
    'In de bijlage vindt u de afspraak als agendabestand.',
    '',
    SIGNATURE_TEXT,
  ].join('\n')
  return { subject, html, text }
}

function rdwLine(booking) {
  if (booking.rdwStatus === 'gevonden') {
    const display = vehicleDisplay({ brand: booking.rdwBrand, model: booking.rdwModel })
    return [display.brand, display.model].filter(Boolean).join(' ') + (booking.rdwFuel ? ` (${FUEL_LABELS[booking.rdwFuel].toLowerCase()})` : '')
  }
  if (booking.rdwStatus === 'niet_gevonden') return 'Kenteken niet gevonden bij de RDW'
  return 'Niet opgehaald (RDW niet bereikbaar)'
}

export function adminNotificationMail(booking, location, { dealerName, brandName, dashboardUrl }) {
  const plate = formatLicensePlate(booking.licensePlate)
  const vehicle = rdwLine(booking)
  // A booking approved at creation has a plate from the dealer's mailing list.
  const autoApproved = booking.status === BOOKING_STATUS.APPROVED
  const title = autoApproved ? 'Nieuwe reservering (automatisch goedgekeurd)' : 'Nieuwe reservering te controleren'
  const subject = `${title}: ${plate}, ${formatDateNumeric(booking.date)}`
  const listNote = `Kenteken staat in de mailinglijst van ${dealerName}.`
  const rows = [
    ...(autoApproved ? [['Status', escapeHtml(listNote)]] : []),
    ['Kenteken', `<strong>${escapeHtml(plate)}</strong>`],
    ['Auto (RDW)', escapeHtml(vehicle)],
    ['Naam', escapeHtml(fullName(booking))],
    ['Dealer', escapeHtml(dealerName)],
    ['Merk', escapeHtml(brandName ?? 'Onbekend')],
    ['Model', escapeHtml(booking.model ?? '')],
    ['Datum', escapeHtml(formatDateLong(booking.date))],
    ['Tijd', escapeHtml(formatSlot({ start: booking.startTime, end: booking.endTime }))],
    ['Vestiging', locationHtml(location)],
    ['Adres klant', `${escapeHtml(booking.street)}<br>${escapeHtml(booking.postalCode)} ${escapeHtml(booking.city)}`],
    ['E-mail', escapeHtml(booking.email)],
    ['Mobiel', escapeHtml(formatMobile(booking.mobile))],
    ['Opmerking', booking.customerNote ? paragraphs(booking.customerNote) : ''],
  ]
  const html = layout({
    title: subject,
    preheader: `${plate}, ${fullName(booking)}, ${dealerName}`,
    content: [heading(title), detailsTable(rows), button(dashboardUrl, 'Bekijk in het dashboard')].join('\n'),
  })
  const text = [
    title,
    '',
    ...(autoApproved ? [`Status: ${listNote}`] : []),
    `Kenteken: ${plate}`,
    `Auto (RDW): ${vehicle}`,
    `Naam: ${fullName(booking)}`,
    `Dealer: ${dealerName}`,
    `Merk: ${brandName ?? 'Onbekend'}`,
    `Model: ${booking.model ?? ''}`,
    `Datum: ${formatDateLong(booking.date)}`,
    `Tijd: ${formatSlot({ start: booking.startTime, end: booking.endTime })}`,
    `Vestiging:\n${locationText(location)}`,
    `Adres klant: ${booking.street}, ${booking.postalCode} ${booking.city}`,
    `E-mail: ${booking.email}`,
    `Mobiel: ${formatMobile(booking.mobile)}`,
    `Opmerking: ${booking.customerNote ?? ''}`,
    '',
    `Bekijk in het dashboard: ${dashboardUrl}`,
  ].join('\n')
  return { subject, html, text }
}

function explanationBlocks(explanation) {
  if (!explanation) return { html: '', text: [] }
  return {
    html: detailsTable([['Toelichting', paragraphs(explanation)]]),
    text: ['Toelichting:', explanation, ''],
  }
}

export function rejectionMail(booking, location, explanation) {
  const subject = 'Uw reservering kon niet worden bevestigd'
  const date = formatDateLong(booking.date)
  const plate = formatLicensePlate(booking.licensePlate)
  const extra = explanationBlocks(explanation)
  const html = layout({
    title: subject,
    preheader: 'Uw reservering voor de training Elektrisch rijden kon niet worden bevestigd.',
    content: [
      heading(subject),
      p(`Beste ${escapeHtml(fullName(booking))},`),
      p(
        `U heeft een afspraak gereserveerd voor de training Elektrisch rijden op ${escapeHtml(date)} om ${escapeHtml(booking.startTime)} bij ${escapeHtml(location.name)}. Wij hebben het kenteken ${escapeHtml(plate)} niet kunnen terugvinden in de gegevens van de dealer. De afspraak is daarom vervallen.`,
      ),
      extra.html,
      p(`Denkt u dat dit een vergissing is? Neem dan contact op via ${link(`mailto:${CONTACT_EMAIL}`, CONTACT_EMAIL)} of reageer op deze e-mail.`),
      SIGNATURE_HTML,
    ].join('\n'),
  })
  const text = [
    `Beste ${fullName(booking)},`,
    '',
    `U heeft een afspraak gereserveerd voor de training Elektrisch rijden op ${date} om ${booking.startTime} bij ${location.name}. Wij hebben het kenteken ${plate} niet kunnen terugvinden in de gegevens van de dealer. De afspraak is daarom vervallen.`,
    '',
    ...extra.text,
    `Denkt u dat dit een vergissing is? Neem dan contact op via ${CONTACT_EMAIL} of reageer op deze e-mail.`,
    '',
    SIGNATURE_TEXT,
  ].join('\n')
  return { subject, html, text }
}

export function cancellationMail(booking, location, explanation) {
  const subject = 'Uw afspraak is geannuleerd'
  const date = formatDateLong(booking.date)
  const extra = explanationBlocks(explanation)
  const html = layout({
    title: subject,
    preheader: `Uw afspraak op ${date} is geannuleerd.`,
    content: [
      heading(subject),
      p(`Beste ${escapeHtml(fullName(booking))},`),
      p('Uw afspraak voor de training Elektrisch rijden is geannuleerd. Het ging om deze afspraak:'),
      detailsTable([
        ['Datum', escapeHtml(date)],
        ['Tijd', escapeHtml(timeLabel(booking))],
        ['Locatie', locationHtml(location)],
        ['Kenteken', escapeHtml(formatLicensePlate(booking.licensePlate))],
      ]),
      extra.html,
      p(`Heeft u vragen of wilt u een nieuwe afspraak maken? Neem dan contact op via ${link(`mailto:${CONTACT_EMAIL}`, CONTACT_EMAIL)} of reageer op deze e-mail.`),
      SIGNATURE_HTML,
    ].join('\n'),
  })
  const text = [
    `Beste ${fullName(booking)},`,
    '',
    'Uw afspraak voor de training Elektrisch rijden is geannuleerd. Het ging om deze afspraak:',
    '',
    `Datum: ${date}`,
    `Tijd: ${timeLabel(booking)}`,
    `Locatie:\n${locationText(location)}`,
    `Kenteken: ${formatLicensePlate(booking.licensePlate)}`,
    '',
    ...extra.text,
    `Heeft u vragen of wilt u een nieuwe afspraak maken? Neem dan contact op via ${CONTACT_EMAIL} of reageer op deze e-mail.`,
    '',
    SIGNATURE_TEXT,
  ].join('\n')
  return { subject, html, text }
}

export function loginLinkMail(loginUrl, minutes) {
  const subject = 'Inloggen op het dashboard van Evolve Mobility'
  const html = layout({
    title: subject,
    preheader: `Uw inloglink is ${minutes} minuten geldig.`,
    content: [
      heading('Inloggen op het dashboard'),
      p(`Gebruik de knop hieronder om in te loggen. De link is ${minutes} minuten geldig en werkt één keer.`),
      button(loginUrl, 'Inloggen'),
      p(`Werkt de knop niet? Kopieer dan deze link in uw browser:<br><span style="word-break:break-all;">${link(loginUrl)}</span>`),
      p('Heeft u deze e-mail niet aangevraagd? Dan kunt u hem negeren.'),
    ].join('\n'),
  })
  const text = [
    'Inloggen op het dashboard',
    '',
    `Open deze link om in te loggen. De link is ${minutes} minuten geldig en werkt één keer:`,
    loginUrl,
    '',
    'Heeft u deze e-mail niet aangevraagd? Dan kunt u hem negeren.',
  ].join('\n')
  return { subject, html, text }
}
