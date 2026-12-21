// Central configuration for the booking system. Change values here, not in the code that uses them.

export const TIME_ZONE = 'Europe/Amsterdam'

// Daily slot layout. With the break enabled the day looks like:
// 09:00, 10:15, 11:30, (break 12:45 to 13:15), 13:15, 14:30, 15:45.
export const SLOT_CONFIG = Object.freeze({
  slotMinutes: 75,
  firstStart: '09:00',
  slotCount: 6,
  breakAfterSlot: 3,
  breakMinutes: 30,
})

// Customers cannot book a slot that starts within this many hours from now.
export const MIN_LEAD_HOURS = 24
// Customers can see and book this many days ahead (counted from today in Amsterdam).
export const MAX_DAYS_AHEAD = 90

// Training duration as shown to customers.
export const TRAINING_DURATION_LABEL = '1 uur en 15 minuten'

// Booking statuses. Only the "holding" statuses keep a slot occupied.
export const BOOKING_STATUS = Object.freeze({
  PENDING: 'te_controleren',
  APPROVED: 'goedgekeurd',
  REJECTED: 'afgewezen',
  CANCELLED: 'geannuleerd',
})
export const HOLDING_STATUSES = Object.freeze([BOOKING_STATUS.PENDING, BOOKING_STATUS.APPROVED])

// Rate limits: maximum number of attempts per window.
export const RATE_LIMITS = Object.freeze({
  bookingPerIp: { limit: 10, windowSeconds: 60 * 60 },
  loginPerIp: { limit: 5, windowSeconds: 60 * 60 },
  loginPerEmail: { limit: 5, windowSeconds: 60 * 60 },
  verifyPerIp: { limit: 20, windowSeconds: 60 * 60 },
  // Address and license plate lookups from the booking form (each change of postcode or plate is one lookup).
  lookupPerIp: { limit: 60, windowSeconds: 60 * 60 },
  // Authenticator codes: attempts per device, and wrong codes per day in total (after that only the mail link works).
  totpPerIp: { limit: 5, windowSeconds: 15 * 60 },
  totpFailuresPerDay: { limit: 10, windowSeconds: 24 * 60 * 60 },
  // Portal for contractors.
  portalLoginPerIp: { limit: 20, windowSeconds: 15 * 60 },
  portalLoginPerEmail: { limit: 10, windowSeconds: 15 * 60 },
  portalResetPerEmail: { limit: 3, windowSeconds: 60 * 60 },
  portalResetPerIp: { limit: 10, windowSeconds: 60 * 60 },
  portalSignupPerIp: { limit: 20, windowSeconds: 60 * 60 },
  portalCodePerIp: { limit: 10, windowSeconds: 15 * 60 },
})

export const LOGIN_LINK_MINUTES = 15
export const SESSION_DAYS = 30
export const SESSION_COOKIE = 'em_beheer'

// Access codes: 18 random bytes encode to 24 URL safe characters.
export const ACCESS_CODE_BYTES = 18

// Personal data cleanup: default number of months after the appointment date.
export const DEFAULT_CLEANUP_MONTHS = 6

// E-mail
export const MAIL_FROM = 'Evolve Mobility <afspraken@mail.evolvemobility.nl>'
export const MAIL_REPLY_TO = 'info@evolvemobility.nl'
export const CONTACT_EMAIL = 'info@evolvemobility.nl'
// Logo used in e-mails. It must be reachable from the public internet, so it points to the logo file the
// live site already serves (white on transparent). Vite names it after its content, so the name stays the
// same as long as src/assets/evolve-mobility-logo.png is unchanged. After a new logo: build, look up the
// new name in dist/assets and update it here.
export const MAIL_LOGO_URL = 'https://www.evolvemobility.nl/assets/evolve-mobility-logo-BWZL1Ywx.png'

export const MAIL_TYPES = Object.freeze({
  CUSTOMER_CONFIRMATION: 'bevestiging_klant',
  ADMIN_NOTIFICATION: 'melding_beheer',
  REJECTION: 'afwijzing',
  CANCELLATION: 'annulering',
})

// Mailing (invitations and reminders). Sender and reply-to live here and nowhere else.
export const MAILING_FROM = 'Evolve Mobility <training@mail.evolvemobility.nl>'
export const MAILING_REPLY_TO = 'info@evolvemobility.nl'
export const MAILING_STEPS = Object.freeze(['uitnodiging', 'herinnering_1', 'herinnering_2'])
export const MAILING_STEP_LABELS = Object.freeze({
  uitnodiging: 'Uitnodiging',
  herinnering_1: 'Herinnering 1',
  herinnering_2: 'Herinnering 2',
})
// Defaults for the settings row. The daily limit leaves room for booking mails within Resend's free
// plan (100 mails per day, 3,000 per month, booking mails included).
export const MAILING_DEFAULTS = Object.freeze({
  reminder1Days: 7,
  reminder2Days: 14,
  sendTime: '10:00',
  weekdaysOnly: true,
  dailyLimit: 80,
  cleanupMonths: 6,
})
// Fixed footer of every mailing mail. {{dealer}} is filled in; the last words become the unsubscribe link.
export const MAILING_FOOTER = Object.freeze({
  text: 'U ontvangt deze e-mail in opdracht van uw dealer {{dealer}}, omdat u een nieuwe auto heeft gekocht. Wilt u geen herinneringen meer ontvangen? Meld u dan af via',
  linkText: 'deze link',
})
// Fixed closing below the button of every mailing mail.
export const MAILING_CLOSING = Object.freeze(['Met vriendelijke groet,', 'Evolve Mobility', 'info@evolvemobility.nl'])
// Derived statuses of a mailing customer, in the order of the series.
export const MAILING_STATUS_LABELS = Object.freeze({
  nieuw: 'Nieuw',
  wachtrij: 'In wachtrij',
  uitnodiging: 'Uitnodiging verstuurd',
  herinnering_1: 'Herinnering 1 verstuurd',
  herinnering_2: 'Herinnering 2 verstuurd',
  ingepland: 'Ingepland',
  afgemeld: 'Afgemeld',
  gestopt: 'Gestopt',
  onbruikbaar: 'E-mail onbruikbaar',
  afgelopen: 'Reeks afgelopen',
})
// Mails to customers in "Verzonden": kinds, statuses and how long they are kept.
export const SENT_MAIL_KIND_LABELS = Object.freeze({
  uitnodiging: 'Uitnodiging',
  herinnering_1: 'Herinnering 1',
  herinnering_2: 'Herinnering 2',
  bevestiging_klant: 'Bevestiging afspraak',
  afwijzing: 'Afwijzing',
  annulering: 'Annulering',
})
export const SENT_MAIL_STATUS_LABELS = Object.freeze({
  verzonden: 'Verzonden',
  mislukt: 'Mislukt',
  onbekend: 'Onbekend',
})
export const SENT_MAIL_RETENTION_MONTHS = 1
// Who stopped the invitations of a mailing customer.
export const MAILING_STOPPED_BY_LABELS = Object.freeze({
  beheer: 'door u',
  klant: 'door de klant',
  systeem: 'automatisch',
})
