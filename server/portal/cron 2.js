// Daily job of the portal (Vercel Cron, 16:00 UTC: 17:00 in winter and 18:00 in summer in Amsterdam).
// Reminders for tomorrow, another try for failed planning mails, and housekeeping of expired tokens.
import { cleanupPortalTokens } from './auth.js'
import { retryFailedNotices, sendReminders } from './notices.js'

export async function runPortalCron(db, now) {
  const retried = await retryFailedNotices(db, now)
  const reminders = await sendReminders(db, now)
  await cleanupPortalTokens(db, now)
  return { reminders, retried }
}
