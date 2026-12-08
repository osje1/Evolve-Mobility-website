// Sends the three Standaard mailing mails (invitation, reminder 1, reminder 2) through Resend to
// info@evolvemobility.nl, with fictitious customer data, so the layout can be judged in a real mail client.
// Refuses any other recipient. The text between square brackets is still in the mails on purpose.
// Usage: node scripts/send-mailing-test-mails.mjs
import { loadLocalEnv } from './env.mjs'

loadLocalEnv()
const RECIPIENT = 'info@evolvemobility.nl'
process.env.MAIL_TRANSPORT = 'resend'

const { sendMail } = await import('../server/mail/mailer.js')
const { DEFAULT_TEMPLATES } = await import('../server/mailing/defaults.js')
const { buildMailingMail, unsubscribeUrls } = await import('../server/mailing/render.js')
const { emailHash } = await import('../server/mailing/crypto.js')
const { renderTemplate, templateValues } = await import('../shared/mailingTemplate.js')
const { MAILING_FROM, MAILING_REPLY_TO, MAILING_STEP_LABELS } = await import('../shared/config.js')

const link = 'https://www.evolvemobility.nl/datuminplannen/voorbeeld'
const values = templateValues({ firstName: 'Jan', lastName: 'de Vries', licensePlate: 'CU-123-P', brand: 'Cupra', model: 'Born', dealer: 'Voorbeelddealer', link })
const unsubscribe = unsubscribeUrls(emailHash(RECIPIENT))

for (const template of DEFAULT_TEMPLATES) {
  const rendered = renderTemplate(template, values)
  const mail = buildMailingMail({ subject: rendered.subject, body: rendered.body, buttonText: rendered.buttonText, link }, { dealerName: 'Voorbeelddealer', unsubscribe })
  const message = { ...mail, to: RECIPIENT, subject: `[TEST] ${mail.subject}`, from: MAILING_FROM, replyTo: MAILING_REPLY_TO }
  if (message.to !== RECIPIENT) throw new Error('Refusing to send to another address')
  const result = await sendMail(message)
  console.log(`${result.ok ? 'verzonden' : 'MISLUKT'}: ${MAILING_STEP_LABELS[template.step]}, ${message.subject}${result.ok ? '' : ` (${result.error})`}`)
}
