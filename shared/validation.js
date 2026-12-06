// Validation and normalisation shared by the browser and the server. The server always validates again.
import { z } from 'zod'
import { isValidDate, normalizeTime } from './time.js'

export const MESSAGES = Object.freeze({
  firstName: 'Vul uw voornaam in.',
  lastName: 'Vul uw achternaam in.',
  street: 'Vul uw straat en huisnummer in.',
  postalCodeRequired: 'Vul uw postcode in.',
  postalCodeInvalid: 'Vul een geldige postcode in, bijvoorbeeld 1234 AB.',
  city: 'Vul uw woonplaats in.',
  emailRequired: 'Vul uw e-mailadres in.',
  emailInvalid: 'Vul een geldig e-mailadres in, bijvoorbeeld naam@voorbeeld.nl.',
  mobileRequired: 'Vul uw mobiele telefoonnummer in.',
  mobileNotMobile: 'Dit lijkt geen mobiel nummer. Vul een nummer in dat met 06 begint.',
  mobileInvalid: 'Vul een geldig mobiel telefoonnummer in dat met 06 begint.',
  plateRequired: 'Vul het kenteken van uw nieuwe auto in.',
  plateInvalid: 'Vul een geldig kenteken in: 6 letters en cijfers, bijvoorbeeld AB-123-C.',
  brandRequired: 'Kies het merk van uw auto.',
  privacy: 'U moet akkoord gaan met de privacyverklaring om te kunnen reserveren.',
  tooLong: 'Deze invoer is te lang.',
  date: 'Kies een geldige datum.',
  time: 'Kies een geldig tijdstip.',
})

// Removes control characters (including line breaks for single line fields).
function cleanSingleLine(value) {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
}

function cleanMultiLine(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
    .trim()
}

// License plates

export function normalizeLicensePlate(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isValidLicensePlate(normalized) {
  return /^[A-Z0-9]{6}$/.test(normalized) && /[A-Z]/.test(normalized) && /[0-9]/.test(normalized)
}

// Dutch notation: dashes between groups of letters and digits ("AB123C" becomes "AB-123-C",
// "ABCD12" becomes "AB-CD-12").
export function formatLicensePlate(value) {
  const plate = normalizeLicensePlate(value)
  if (!isValidLicensePlate(plate)) return plate
  const groups = plate.match(/[A-Z]+|[0-9]+/g)
  if (groups.length === 3) return groups.join('-')
  if (groups.length === 2) {
    return groups.flatMap((group) => (group.length === 4 ? [group.slice(0, 2), group.slice(2)] : [group])).join('-')
  }
  return plate
}

// Mobile phone numbers (Dutch only)

export function normalizeMobile(value) {
  let digits = String(value ?? '').trim().replace(/[\s\-.()/]/g, '')
  if (digits === '') return { ok: false, reason: 'empty' }
  if (digits.startsWith('+31')) digits = `0${digits.slice(3)}`
  else if (digits.startsWith('0031')) digits = `0${digits.slice(4)}`
  // "+31 (0)6 ..." leaves a double zero after the conversion above.
  if (digits.startsWith('00') && /^00[1-9]\d{8}$/.test(digits)) digits = digits.slice(1)
  if (/^06\d{8}$/.test(digits)) return { ok: true, value: digits }
  if (/^0[1-9]\d{8}$/.test(digits)) return { ok: false, reason: 'not_mobile' }
  return { ok: false, reason: 'invalid' }
}

// "0612345678" becomes "06 12345678"
export function formatMobile(value) {
  const result = normalizeMobile(value)
  return result.ok ? `${result.value.slice(0, 2)} ${result.value.slice(2)}` : String(value ?? '')
}

// Postal codes

export function normalizePostalCode(value) {
  const compact = String(value ?? '').toUpperCase().replace(/\s+/g, '')
  const match = /^([1-9][0-9]{3})([A-Z]{2})$/.exec(compact)
  if (!match || ['SA', 'SD', 'SS'].includes(match[2])) return null
  return `${match[1]} ${match[2]}`
}

// E-mail

const emailSchema = z.email()

export function normalizeEmail(value) {
  const email = String(value ?? '').trim()
  if (email.length > 254 || !emailSchema.safeParse(email).success) return null
  return email
}

// Zod building blocks

function requiredText(message, max = 100) {
  return z
    .string({ error: message })
    .transform(cleanSingleLine)
    .pipe(z.string().min(1, message).max(max, MESSAGES.tooLong))
}

function optionalText(max, { multiLine = false } = {}) {
  return z
    .string({ error: MESSAGES.tooLong })
    .nullish()
    .transform((value) => (multiLine ? cleanMultiLine(value) : cleanSingleLine(value)))
    .pipe(z.string().max(max, MESSAGES.tooLong))
    .transform((value) => (value === '' ? null : value))
}

function fromNormalizer(requiredMessage, normalize, invalidMessage) {
  return z.string({ error: requiredMessage }).transform((value, ctx) => {
    if (String(value).trim() === '') {
      ctx.addIssue({ code: 'custom', message: requiredMessage })
      return z.NEVER
    }
    const normalized = normalize(value)
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: invalidMessage })
      return z.NEVER
    }
    return normalized
  })
}

export const licensePlateField = z.string({ error: MESSAGES.plateRequired }).transform((value, ctx) => {
  const plate = normalizeLicensePlate(value)
  if (plate === '') {
    ctx.addIssue({ code: 'custom', message: MESSAGES.plateRequired })
    return z.NEVER
  }
  if (!isValidLicensePlate(plate)) {
    ctx.addIssue({ code: 'custom', message: MESSAGES.plateInvalid })
    return z.NEVER
  }
  return plate
})

export const mobileField = z.string({ error: MESSAGES.mobileRequired }).transform((value, ctx) => {
  const result = normalizeMobile(value)
  if (result.ok) return result.value
  const message =
    result.reason === 'empty'
      ? MESSAGES.mobileRequired
      : result.reason === 'not_mobile'
        ? MESSAGES.mobileNotMobile
        : MESSAGES.mobileInvalid
  ctx.addIssue({ code: 'custom', message })
  return z.NEVER
})

export const emailField = fromNormalizer(MESSAGES.emailRequired, normalizeEmail, MESSAGES.emailInvalid)
export const postalCodeField = fromNormalizer(MESSAGES.postalCodeRequired, normalizePostalCode, MESSAGES.postalCodeInvalid)

export const dateField = z.string({ error: MESSAGES.date }).refine(isValidDate, MESSAGES.date)
export const timeField = z
  .string({ error: MESSAGES.time })
  .transform((value, ctx) => {
    const time = normalizeTime(value)
    if (!time) {
      ctx.addIssue({ code: 'custom', message: MESSAGES.time })
      return z.NEVER
    }
    return time
  })

const brandIdField = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value, ctx) => {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    if (!Number.isInteger(number) || number <= 0) {
      ctx.addIssue({ code: 'custom', message: MESSAGES.brandRequired })
      return z.NEVER
    }
    return number
  })

// Customer details entered in step 3 of the booking flow.
export const customerDetailsSchema = z.object({
  firstName: requiredText(MESSAGES.firstName),
  lastName: requiredText(MESSAGES.lastName),
  street: requiredText(MESSAGES.street, 150),
  postalCode: postalCodeField,
  city: requiredText(MESSAGES.city),
  email: emailField,
  mobile: mobileField,
  licensePlate: licensePlateField,
  brandId: brandIdField,
  model: optionalText(100),
  note: optionalText(1000, { multiLine: true }),
  privacyAccepted: z.literal(true, { error: MESSAGES.privacy }),
})

// Full booking request as sent to the API.
export const bookingRequestSchema = customerDetailsSchema.extend({
  date: dateField,
  startTime: timeField,
})

// First message per field, as { field: message }.
export function fieldErrors(zodError) {
  const errors = {}
  for (const issue of zodError.issues) {
    const field = issue.path[0] ?? '_form'
    if (!(field in errors)) errors[field] = issue.message
  }
  return errors
}

// Validates a single field of the customer details (used for inline feedback in the browser).
export function validateCustomerField(field, value) {
  const fieldSchema = customerDetailsSchema.shape[field]
  if (!fieldSchema) return null
  const result = fieldSchema.safeParse(value)
  return result.success ? null : result.error.issues[0]?.message ?? null
}
