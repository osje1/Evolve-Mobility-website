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
