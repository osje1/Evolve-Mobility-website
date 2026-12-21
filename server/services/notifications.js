// Sends booking related mails and records the delivery status per booking and mail type.
// A failing mail never makes a booking or status change fail: errors are recorded and logged.
import { eq, sql } from 'drizzle-orm'
import { bookingEvents, bookingMails, bookings, brands, dealers, locations } from '../db/schema.js'
import { sendMail } from '../mail/mailer.js'
import { buildIcs } from '../mail/ics.js'
import {
  adminNotificationMail,
  cancellationMail,
  customerConfirmationMail,
  rejectionMail,
} from '../mail/templates.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { logError, logInfo } from '../lib/log.js'
import { MAIL_FROM, MAIL_REPLY_TO, MAIL_TYPES } from '../../shared/config.js'
import { recordSentMail } from '../mailing/sentMails.js'
import { normalizeTime } from '../../shared/time.js'
import { formatLicensePlate } from '../../shared/validation.js'

async function loadBooking(db, bookingId) {
  const [row] = await db
    .select({
      booking: bookings,
      location: {
        name: locations.name,
        street: locations.street,
        postalCode: locations.postalCode,
        city: locations.city,
        directions: locations.directions,
      },
      dealerName: dealers.name,
      brandName: brands.name,
    })
    .from(bookings)
    .innerJoin(locations, eq(locations.id, bookings.locationId))
    .innerJoin(dealers, eq(dealers.id, bookings.dealerId))
    .leftJoin(brands, eq(brands.id, bookings.brandId))
    .where(eq(bookings.id, bookingId))
  if (!row) return null
  return {
    ...row,
    booking: { ...row.booking, startTime: normalizeTime(row.booking.startTime), endTime: normalizeTime(row.booking.endTime) },
  }
}

function calendarAttachment(booking, location) {
  const content = buildIcs({
    uid: `boeking-${booking.id}@evolvemobility.nl`,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    summary: 'Training Elektrisch rijden (Evolve Mobility)',
    location: [location.name, location.street, `${location.postalCode} ${location.city}`].join(', '),
    description: [
      `Persoonlijke training Elektrisch rijden in uw eigen auto, kenteken ${formatLicensePlate(booking.licensePlate)}.`,
      location.directions ?? '',
      'Wijzigen? Mail naar info@evolvemobility.nl.',
    ]
      .filter(Boolean)
      .join('\n'),
  })
  return { filename: 'afspraak-elektrisch-rijden.ics', content, contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }
}

function buildMessage(type, data) {
  const { booking, location } = data
  switch (type) {
    case MAIL_TYPES.CUSTOMER_CONFIRMATION:
      return { to: booking.email, ...customerConfirmationMail(booking, location), attachments: [calendarAttachment(booking, location)] }
    case MAIL_TYPES.ADMIN_NOTIFICATION:
      return {
        to: process.env.ADMIN_EMAIL,
        ...adminNotificationMail(booking, location, {
          dealerName: data.dealerName,
          brandName: data.brandName,
          dashboardUrl: `${appBaseUrl()}/beheer/boekingen/${booking.id}`,
        }),
      }
    case MAIL_TYPES.REJECTION:
      return { to: booking.email, ...rejectionMail(booking, location, booking.reason) }
    case MAIL_TYPES.CANCELLATION:
      return { to: booking.email, ...cancellationMail(booking, location, booking.reason) }
    default:
      throw new Error(`Unknown mail type ${type}`)
  }
}

async function recordResult(db, bookingId, type, result) {
  const now = new Date()
  await db
    .insert(bookingMails)
    .values({
      bookingId,
      type,
      status: result.ok ? 'verzonden' : 'mislukt',
      attempts: 1,
      lastAttemptAt: now,
      sentAt: result.ok ? now : null,
      error: result.ok ? null : result.error,
      providerId: result.ok ? result.id : null,
    })
    .onConflictDoUpdate({
      target: [bookingMails.bookingId, bookingMails.type],
      set: {
        status: result.ok ? 'verzonden' : 'mislukt',
        attempts: sql`${bookingMails.attempts} + 1`,
        lastAttemptAt: now,
        sentAt: result.ok ? now : sql`${bookingMails.sentAt}`,
        error: result.ok ? null : result.error,
        providerId: result.ok ? result.id : sql`${bookingMails.providerId}`,
      },
    })
  await db.insert(bookingEvents).values({
    bookingId,
    actor: 'systeem',
    type: result.ok ? 'mail_verzonden' : 'mail_mislukt',
    details: result.ok ? { mail: type } : { mail: type, fout: result.error },
  })
}

// Mails to the customer (not the notification to the admin) are kept in Verzonden.
const CUSTOMER_TYPES = new Set([MAIL_TYPES.CUSTOMER_CONFIRMATION, MAIL_TYPES.REJECTION, MAIL_TYPES.CANCELLATION])

function recordCustomerMail(db, booking, type, message, result, sentAt) {
  return recordSentMail(db, {
    kind: type,
    status: result.ok ? 'verzonden' : result.outcome === 'unknown' ? 'onbekend' : 'mislukt',
    recipientEmail: message.to,
    recipientName: [booking.firstName, booking.lastName].filter(Boolean).join(' '),
    sender: message.from ?? MAIL_FROM,
    replyTo: message.replyTo ?? MAIL_REPLY_TO,
    subject: message.subject,
    html: message.html,
    text: message.text,
    attachments: (message.attachments ?? []).map((attachment) => ({ filename: attachment.filename })),
    sentAt,
    error: result.ok ? null : result.error,
    bookingId: booking.id,
  })
}

// Sends one mail for a booking. Returns { ok, error? }. Never throws. `now` (the app clock) is
// the moment stored in Verzonden.
export async function sendBookingMail(db, bookingId, type, { now } = {}) {
  try {
    const data = await loadBooking(db, bookingId)
    if (!data) return { ok: false, error: 'booking_not_found' }
    if (data.booking.anonymizedAt) return { ok: false, error: 'anonymized' }
    if (type === MAIL_TYPES.ADMIN_NOTIFICATION && !process.env.ADMIN_EMAIL) {
      const result = { ok: false, error: 'admin_email_not_set' }
      await recordResult(db, bookingId, type, result)
      return result
    }
    let message
    try {
      message = buildMessage(type, data)
    } catch (error) {
      logError(`mail_build_${type}`, error)
      const result = { ok: false, error: 'build_failed' }
      await recordResult(db, bookingId, type, result)
      return result
    }
    const sentAt = now ?? new Date()
    const result = await sendMail(message)
    if (!result.ok) logInfo('mail_failed', { type, error: result.error, bookingId })
    await recordResult(db, bookingId, type, result)
    if (CUSTOMER_TYPES.has(type)) await recordCustomerMail(db, data.booking, type, message, result, sentAt)
    return result
  } catch (error) {
    logError(`mail_${type}`, error)
    return { ok: false, error: 'exception' }
  }
}

export async function sendNewBookingMails(db, bookingId, options = {}) {
  await Promise.all([
    sendBookingMail(db, bookingId, MAIL_TYPES.CUSTOMER_CONFIRMATION, options),
    sendBookingMail(db, bookingId, MAIL_TYPES.ADMIN_NOTIFICATION, options),
  ])
}
