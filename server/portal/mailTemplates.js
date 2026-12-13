// Mails to contractors, in the house style of the other mails. Contractors are addressed with "je".
// Every value from the database is escaped by the building blocks.
import { mailParts } from '../mail/templates.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { formatDateLong } from '../../shared/time.js'
import { formatEuro } from '../../shared/portal.js'
import { addressLine, buildMailIcs, googleCalendarLink, portalDayUrl } from './ics.js'

const { p, heading, button, link, layout, escapeHtml, detailsTable } = mailParts

const SIGNATURE_HTML = p('Met vriendelijke groet,<br>Oscar<br>Evolve Mobility')
const SIGNATURE_TEXT = 'Met vriendelijke groet,\nOscar\nEvolve Mobility'

export function resetMail({ firstName, url, minutes }) {
  const title = 'Nieuw wachtwoord instellen'
  const html = layout({
    title,
    preheader: 'Stel een nieuw wachtwoord in voor Evolve Trainer.',
    content: [
      heading(title),
      p(`Hoi ${escapeHtml(firstName)},`),
      p(`Je hebt gevraagd om een nieuw wachtwoord voor Evolve Trainer. Deze link werkt ${minutes} minuten en één keer.`),
      button(url, 'Nieuw wachtwoord instellen'),
      p('Heb je dit niet zelf gevraagd? Dan kun je deze mail negeren. Je wachtwoord blijft dan hetzelfde.'),
      SIGNATURE_HTML,
    ].join('\n'),
  })
  const text = `Hoi ${firstName},

Je hebt gevraagd om een nieuw wachtwoord voor Evolve Trainer. Deze link werkt ${minutes} minuten en één keer:
${url}

Heb je dit niet zelf gevraagd? Dan kun je deze mail negeren. Je wachtwoord blijft dan hetzelfde.

${SIGNATURE_TEXT}`
  return { subject: 'Nieuw wachtwoord voor Evolve Trainer', html, text }
}

function feeLabel(planning) {
  return `${formatEuro(planning.feeCents)}${planning.kind === 'zzp' ? ' (excl. btw)' : ''}`
}

const INTROS = {
  ingepland: 'Je bent ingepland voor een trainingsdag.',
  gewijzigd: 'Er is iets veranderd aan een dag waarop je bent ingepland. Hieronder staat de nieuwe situatie.',
  geannuleerd: 'Een dag waarop je was ingepland, gaat niet door. Je hoeft die dag niet te komen.',
  vergoeding: 'De vergoeding voor een van je dagen is aangepast.',
  herinnering: 'Morgen ben je ingepland. Hieronder staan de gegevens nog een keer.',
}

const HEADINGS = {
  ingepland: 'Je bent ingepland',
  gewijzigd: 'Wijziging in je planning',
  geannuleerd: 'Dag geannuleerd',
  vergoeding: 'Vergoeding aangepast',
  herinnering: 'Morgen ben je ingepland',
}

export function noticeSubject(type, planning, { shortNotice }) {
  const day = formatDateLong(planning.date)
  const where = `${planning.dealerName}, ${planning.location.city}`
  const subjects = {
    ingepland: `Ingepland: ${day}, ${where}`,
    gewijzigd: `Wijziging: ${day}, ${where}`,
    geannuleerd: `Geannuleerd: ${day}, ${where}`,
    vergoeding: `Vergoeding aangepast: ${day}`,
    herinnering: `Morgen: ${where}, vanaf ${planning.startTime}`,
  }
  const subject = subjects[type]
  return shortNotice && type !== 'herinnering' ? `Wijziging op korte termijn. ${subject}` : subject
}

// planning: { id, date, startTime, endTime, dealerName, location, projectNumber, feeCents, kind, version, firstName }
export function planningMail(type, planning, { shortNotice = false, now }) {
  const cancelled = type === 'geannuleerd'
  const reminder = type === 'herinnering'
  const subject = noticeSubject(type, planning, { shortNotice })
  const dayUrl = cancelled ? `${appBaseUrl()}/portal/` : portalDayUrl(planning.id)
  const rows = [
    ['Datum', escapeHtml(formatDateLong(planning.date))],
    ['Locatie', escapeHtml(addressLine({ ...planning.location, name: `${planning.dealerName}, ${planning.location.name}` }))],
    ['Begintijd', escapeHtml(`${planning.startTime} (eerste klant), klaar om ${planning.endTime}`)],
  ]
  if (!reminder && planning.projectNumber) rows.push(['Projectnummer', escapeHtml(planning.projectNumber)])
  if (!reminder) rows.push(['Vergoeding', escapeHtml(feeLabel(planning))])
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressLine(planning.location))}`
  const content = [
    heading(shortNotice && !reminder ? `${HEADINGS[type]} (korte termijn)` : HEADINGS[type]),
    p(`Hoi ${escapeHtml(planning.firstName)},`),
    p(escapeHtml(INTROS[type])),
    detailsTable(rows),
    cancelled
      ? p('Het agenda-item verdwijnt vanzelf uit je gekoppelde agenda. Heb je het item met de hand toegevoegd? Verwijder het dan zelf, of open de bijlage.')
      : p(`De actuele eerste afspraak en je klanten zie je in de app. ${link(mapsUrl, 'Route plannen')}`),
    button(dayUrl, cancelled ? 'Open Evolve Trainer' : 'Bekijk deze dag'),
    cancelled || reminder ? '' : p(`Geen agenda gekoppeld? ${link(googleCalendarLink(planning), 'Toevoegen aan Google Agenda')}, of open de bijlage voor Apple Agenda en Outlook.`),
    SIGNATURE_HTML,
  ].join('\n')
  const html = layout({ title: subject, preheader: `${formatDateLong(planning.date)}, ${planning.dealerName}`, content })
  const lines = [
    `Hoi ${planning.firstName},`,
    '',
    INTROS[type],
    '',
    `Datum: ${formatDateLong(planning.date)}`,
    `Locatie: ${planning.dealerName}, ${addressLine(planning.location)}`,
    `Begintijd: ${planning.startTime} (eerste klant), klaar om ${planning.endTime}`,
    ...(!reminder && planning.projectNumber ? [`Projectnummer: ${planning.projectNumber}`] : []),
    ...(!reminder ? [`Vergoeding: ${feeLabel(planning)}`] : []),
    '',
    cancelled ? `Evolve Trainer: ${dayUrl}` : `Bekijk deze dag: ${dayUrl}`,
    ...(cancelled || reminder ? [] : [`Toevoegen aan Google Agenda: ${googleCalendarLink(planning)}`]),
    '',
    SIGNATURE_TEXT,
  ]
  const attachments = reminder
    ? []
    : [{ filename: cancelled ? 'geannuleerd.ics' : 'training.ics', content: buildMailIcs(planning, { now, cancelled }), contentType: `text/calendar; charset=utf-8; method=${cancelled ? 'CANCEL' : 'PUBLISH'}` }]
  return { subject, html, text: lines.join('\n'), attachments }
}

// Push texts: short, no customer data.
export function pushMessage(type, planning, { shortNotice = false } = {}) {
  const day = formatDateLong(planning.date)
  const where = `${planning.dealerName}, ${planning.location.city}`
  const bodies = {
    ingepland: `Je bent ingepland op ${day} bij ${where}.`,
    gewijzigd: `Je dag op ${day} is gewijzigd. Bekijk de nieuwe gegevens.`,
    geannuleerd: `Je dag op ${day} bij ${where} gaat niet door.`,
    vergoeding: `De vergoeding voor ${day} is aangepast.`,
    herinnering: `Morgen om ${planning.startTime}: ${where}.`,
  }
  return {
    title: shortNotice && type !== 'herinnering' ? 'Wijziging op korte termijn' : HEADINGS[type],
    body: bodies[type],
    url: type === 'geannuleerd' ? '/portal/' : `/portal/dag/${planning.id}`,
  }
}
