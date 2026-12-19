// Sending portal mails: always from planning@mail.evolvemobility.nl, with replies to info@.
import { sendMail } from '../mail/mailer.js'
import { logInfo } from '../lib/log.js'
import { MAIL_REPLY_TO } from '../../shared/config.js'
import { PORTAL_FROM } from '../../shared/portal.js'

// Never throws: returns the result of sendMail ({ ok } or { ok: false, error }).
export async function sendPortalMail(_db, message) {
  const result = await sendMail({ from: PORTAL_FROM, replyTo: MAIL_REPLY_TO, ...message })
  if (!result.ok) logInfo('portal_mail_failed', { error: result.error })
  return result
}
