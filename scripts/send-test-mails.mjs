// Sends one real example of every mail type through Resend to info@evolvemobility.nl, so the layout can
// be judged in a real mail client. Uses fictitious customer data. Refuses any other recipient.
// Usage: node scripts/send-test-mails.mjs [logo-url]
import { loadLocalEnv } from './env.mjs'
import { buildIcs } from '../server/mail/ics.js'
import { adminNotificationMail, cancellationMail, customerConfirmationMail, loginLinkMail, rejectionMail } from '../server/mail/templates.js'

loadLocalEnv()
const RECIPIENT = 'info@evolvemobility.nl'
process.env.MAIL_TRANSPORT = 'resend'
if (process.argv[2]) process.env.MAIL_LOGO_URL = process.argv[2]
const { sendMail } = await import('../server/mail/mailer.js')

const booking = {
  id: 0,
  date: '2027-03-30',
  startTime: '13:15',
  endTime: '14:30',
  firstName: 'Jan',
  lastName: 'de Vries (voorbeeld)',
  street: 'Dorpsstraat 1',
  postalCode: '1234 AB',
  city: 'Aalsmeer',
  email: RECIPIENT,
  mobile: '0612345678',
  licensePlate: 'AB123C',
  model: 'Explorer',
  customerNote: 'Ik wil graag meer weten over laden onderweg.',
}
const location = {
  name: 'Gomes Aalsmeer',
  street: 'Stationsweg 10',
  postalCode: '1431 AA',
  city: 'Aalsmeer',
  directions: 'Meld u bij de receptie van de showroom.',
}
const ics = buildIcs({
  uid: 'testmail@evolvemobility.nl',
  date: booking.date,
  startTime: booking.startTime,
  endTime: booking.endTime,
  summary: 'Training Elektrisch rijden (Evolve Mobility)',
  location: 'Gomes Aalsmeer, Stationsweg 10, 1431 AA Aalsmeer',
  description: 'Testmail: voorbeeld van de agendabijlage.',
})

const mails = [
  { ...customerConfirmationMail(booking, location), attachments: [{ filename: 'afspraak-elektrisch-rijden.ics', content: ics, contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }] },
  adminNotificationMail(booking, location, { dealerName: 'Gomes', brandName: 'Mercedes', dashboardUrl: 'https://www.evolvemobility.nl/beheer/boekingen/0' }),
  rejectionMail(booking, location, 'Voorbeeld van een eigen toelichting bij de afwijzing.'),
  cancellationMail(booking, location, 'Voorbeeld van een eigen toelichting bij de annulering.'),
  loginLinkMail('https://www.evolvemobility.nl/beheer/inloggen#token=VOORBEELD', 15),
]

for (const mail of mails) {
  const message = { ...mail, to: RECIPIENT, subject: `[${process.env.TEST_LABEL ?? 'Test'}] ${mail.subject}` }
  if (message.to !== RECIPIENT) throw new Error('Refusing to send to another address')
  const result = await sendMail(message)
  console.log(`${result.ok ? 'verzonden' : 'MISLUKT'}: ${message.subject}${result.ok ? '' : ` (${result.error})`}`)
}
