// Dashboard home page: a little of everything (bookings to check, the agenda, recent bookings, mailing).
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { bookingMails, bookings, mailingSends } from '../../db/schema.js'
import { BOOKING_STATUS, HOLDING_STATUSES } from '../../../shared/config.js'
import { addDays, todayInAmsterdam } from '../../../shared/time.js'
import { baseQuery, failedMailBookingIds, toAdminBooking } from './bookings.js'
import { upcomingDays } from './availability.js'
import { loadSettings } from '../../mailing/common.js'
import { statusCounts } from '../../mailing/customers.js'
import { sentToday } from '../../mailing/process.js'
import { sendLog } from '../../mailing/sending.js'

const UPCOMING_DAYS = 5
const NEXT_BOOKINGS = 6
const RECENT_BOOKINGS = 5
const RECENT_SENDS = 5

async function count(db, table, where) {
  const [row] = await db.select({ count: sql`count(*)::int` }).from(table).where(where)
  return row.count
}

function bookingSummary(row, failed) {
  const booking = toAdminBooking(row, failed)
  return {
    id: booking.id,
    status: booking.status,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    firstName: booking.firstName,
    lastName: booking.lastName,
    licensePlateFormatted: booking.licensePlateFormatted,
    dealer: booking.dealer,
    location: { name: booking.location.name },
    createdAt: booking.createdAt,
    mailFailed: booking.mailFailed,
  }
}

async function bookingsPart(db, today, now) {
  const nextRows = await baseQuery(db)
    .where(and(gte(bookings.date, today), inArray(bookings.status, HOLDING_STATUSES)))
    .orderBy(asc(bookings.date), asc(bookings.startTime), asc(bookings.id))
    .limit(NEXT_BOOKINGS)
  const recentRows = await baseQuery(db).orderBy(desc(bookings.createdAt), desc(bookings.id)).limit(RECENT_BOOKINGS)
  const failed = await failedMailBookingIds(db, [...nextRows, ...recentRows].map((row) => row.booking.id))
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  return {
    pendingReview: await count(db, bookings, eq(bookings.status, BOOKING_STATUS.PENDING)),
    upcomingApproved: await count(db, bookings, and(gte(bookings.date, today), eq(bookings.status, BOOKING_STATUS.APPROVED))),
    createdLastWeek: await count(db, bookings, gte(bookings.createdAt, weekAgo)),
    failedMails: (
      await db
        .selectDistinct({ bookingId: bookingMails.bookingId })
        .from(bookingMails)
        .innerJoin(bookings, eq(bookings.id, bookingMails.bookingId))
        .where(and(eq(bookingMails.status, 'mislukt'), gte(bookings.date, today)))
    ).length,
    next: nextRows.map((row) => bookingSummary(row, failed)),
    recent: recentRows.map((row) => bookingSummary(row, failed)),
  }
}

async function mailingPart(db, today) {
  const settings = await loadSettings(db)
  // The last day on which mailing mails went out, and how many.
  const [last] = await db
    .select({ day: mailingSends.day, count: sql`count(*)::int`, lastAt: sql`max(${mailingSends.sentAt})` })
    .from(mailingSends)
    .where(eq(mailingSends.status, 'verzonden'))
    .groupBy(mailingSends.day)
    .orderBy(desc(mailingSends.day))
    .limit(1)
  return {
    paused: settings.paused,
    dailyLimit: settings.dailyLimit,
    usedToday: await sentToday(db, today),
    counts: await statusCounts(db),
    lastRun: last ? { day: last.day, sent: last.count, lastAt: last.lastAt } : null,
    failed: await count(db, mailingSends, eq(mailingSends.status, 'mislukt')),
    recent: (await sendLog(db, { limit: RECENT_SENDS })).map((send) => ({
      id: send.id,
      customerId: send.customerId,
      customerName: send.customerName,
      licensePlateFormatted: send.licensePlateFormatted,
      stepLabel: send.stepLabel,
      status: send.status,
      redirected: send.redirected,
      at: send.sentAt ?? send.claimedAt,
    })),
  }
}

export async function homeOverview(db, now) {
  const today = todayInAmsterdam(now)
  return {
    today,
    tomorrow: addDays(today, 1),
    bookings: await bookingsPart(db, today, now),
    days: await upcomingDays(db, today, UPCOMING_DAYS),
    mailing: await mailingPart(db, today),
  }
}
