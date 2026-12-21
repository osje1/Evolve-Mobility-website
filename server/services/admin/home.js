// Dashboard home page: a little of everything (bookings to check, the agenda, recent bookings, mailing).
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { bookings, mailingSends } from '../../db/schema.js'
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

// The four booking figures of the home page in one query.
async function bookingCounts(db, today, weekAgo) {
  const { rows } = await db.execute(sql`select
    (select count(*)::int from boekingen where status = ${BOOKING_STATUS.PENDING}) as te_controleren,
    (select count(*)::int from boekingen where datum >= ${today} and status = ${BOOKING_STATUS.APPROVED}) as goedgekeurd,
    (select count(*)::int from boekingen where aangemaakt_op >= ${weekAgo}) as vorige_week,
    (select count(distinct bm.boeking_id)::int from boeking_mails bm join boekingen b on b.id = bm.boeking_id
      where bm.status = 'mislukt' and b.datum >= ${today}) as mislukt`)
  return rows[0]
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
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const [nextRows, recentRows, counts] = await Promise.all([
    baseQuery(db)
      .where(and(gte(bookings.date, today), inArray(bookings.status, HOLDING_STATUSES)))
      .orderBy(asc(bookings.date), asc(bookings.startTime), asc(bookings.id))
      .limit(NEXT_BOOKINGS),
    baseQuery(db).orderBy(desc(bookings.createdAt), desc(bookings.id)).limit(RECENT_BOOKINGS),
    bookingCounts(db, today, weekAgo),
  ])
  const failed = await failedMailBookingIds(db, [...nextRows, ...recentRows].map((row) => row.booking.id))
  return {
    pendingReview: counts.te_controleren,
    upcomingApproved: counts.goedgekeurd,
    createdLastWeek: counts.vorige_week,
    failedMails: counts.mislukt,
    next: nextRows.map((row) => bookingSummary(row, failed)),
    recent: recentRows.map((row) => bookingSummary(row, failed)),
  }
}

async function mailingPart(db, today) {
  const [settings, lastRows, usedToday, counts, failed, recent] = await Promise.all([
    loadSettings(db),
    // The last day on which mailing mails went out, and how many.
    db
      .select({ day: mailingSends.day, count: sql`count(*)::int`, lastAt: sql`max(${mailingSends.sentAt})` })
      .from(mailingSends)
      .where(eq(mailingSends.status, 'verzonden'))
      .groupBy(mailingSends.day)
      .orderBy(desc(mailingSends.day))
      .limit(1),
    sentToday(db, today),
    statusCounts(db),
    count(db, mailingSends, eq(mailingSends.status, 'mislukt')),
    sendLog(db, { limit: RECENT_SENDS }),
  ])
  const [last] = lastRows
  return {
    paused: settings.paused,
    dailyLimit: settings.dailyLimit,
    usedToday,
    counts,
    lastRun: last ? { day: last.day, sent: last.count, lastAt: last.lastAt } : null,
    failed,
    recent: recent.map((send) => ({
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
  // The three parts are independent: fetched side by side.
  const [bookingsData, days, mailing] = await Promise.all([bookingsPart(db, today, now), upcomingDays(db, today, UPCOMING_DAYS), mailingPart(db, today)])
  return { today, tomorrow: addDays(today, 1), bookings: bookingsData, days, mailing }
}
