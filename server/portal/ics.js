// Calendar data for contractors: the subscription feed and the attachment in planning mails.
// No customer data and no fee: the feed ends up on the servers of Google, Apple or Microsoft.
// Every item has a fixed UID per planning, so calendar apps update an item instead of adding a second one.
import { VTIMEZONE, foldLine, localStamp, utcStamp } from '../mail/ics.js'
import { appBaseUrl } from '../lib/baseUrl.js'

export function escapeText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

export const planningUid = (id) => `planning-${id}@evolvemobility.nl`

export function portalDayUrl(id) {
  return `${appBaseUrl()}/portal/dag/${id}`
}

export function addressLine(location) {
  return [location.name, location.street, [location.postalCode, location.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

export function eventSummary(planning) {
  return `Training Evolve Mobility: ${planning.dealerName}, ${planning.location.city}`
}

// planning: { id, date, startTime, endTime, dealerName, location, version, updatedAt }
function eventLines(planning, { now, cancelled = false }) {
  const url = portalDayUrl(planning.id)
  return [
    'BEGIN:VEVENT',
    `UID:${planningUid(planning.id)}`,
    `DTSTAMP:${utcStamp(now)}`,
    `LAST-MODIFIED:${utcStamp(planning.updatedAt ?? now)}`,
    `SEQUENCE:${planning.version ?? 0}`,
    `DTSTART;TZID=Europe/Amsterdam:${localStamp(planning.date, planning.startTime)}`,
    `DTEND;TZID=Europe/Amsterdam:${localStamp(planning.date, planning.endTime)}`,
    `SUMMARY:${escapeText(eventSummary(planning))}`,
    `LOCATION:${escapeText(addressLine(planning.location))}`,
    `DESCRIPTION:${escapeText(`Je planning en klanten van deze dag: ${url}`)}`,
    `URL:${url}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    'END:VEVENT',
  ]
}

function calendar(lines, { method, name }) {
  return `${[
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Evolve Mobility//Portal//NL',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    ...(name
      ? [
          `X-WR-CALNAME:${escapeText(name)}`,
          'X-WR-TIMEZONE:Europe/Amsterdam',
          // Ask calendar apps to check for changes every hour (RFC 7986 and the older Microsoft property).
          'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
          'X-PUBLISHED-TTL:PT1H',
        ]
      : []),
    ...VTIMEZONE,
    ...lines,
    'END:VCALENDAR',
  ]
    .map(foldLine)
    .join('\r\n')}\r\n`
}

// The subscription feed: all confirmed plannings (cancelled ones are left out, so they disappear).
export function buildFeed(plannings, now) {
  return calendar(
    plannings.flatMap((planning) => eventLines(planning, { now })),
    { method: 'PUBLISH', name: 'Evolve Mobility trainingen' },
  )
}

// Attachment in a planning mail. A cancellation uses METHOD:CANCEL with the same UID.
export function buildMailIcs(planning, { now, cancelled = false }) {
  return calendar(eventLines(planning, { now, cancelled }), { method: cancelled ? 'CANCEL' : 'PUBLISH' })
}

// "Toevoegen aan Google Agenda" link with the same data.
export function googleCalendarLink(planning) {
  const dates = `${localStamp(planning.date, planning.startTime)}/${localStamp(planning.date, planning.endTime)}`
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: eventSummary(planning),
    dates,
    ctz: 'Europe/Amsterdam',
    location: addressLine(planning.location),
    details: `Je planning en klanten van deze dag: ${portalDayUrl(planning.id)}`,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

// Subscribe links for the "Agenda koppelen" screen.
export function subscribeLinks(feedUrl) {
  const webcal = feedUrl.replace(/^https?:\/\//, 'webcal://')
  return {
    feed: feedUrl,
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feedUrl)}&name=${encodeURIComponent('Evolve Mobility trainingen')}`,
    outlookWork: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(feedUrl)}&name=${encodeURIComponent('Evolve Mobility trainingen')}`,
  }
}
