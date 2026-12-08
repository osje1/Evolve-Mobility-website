import { describe, it, expect } from 'vitest'
import {
  normalizeLicensePlate,
  isValidLicensePlate,
  formatLicensePlate,
  normalizeMobile,
  formatMobile,
  normalizePostalCode,
  normalizeEmail,
  bookingRequestSchema,
  customerDetailsSchema,
  fieldErrors,
  validateCustomerField,
  MESSAGES,
} from '../../shared/validation.js'

describe('license plates', () => {
  it('normalise to upper case without dashes or spaces', () => {
    expect(normalizeLicensePlate('ab-123-c')).toBe('AB123C')
    expect(normalizeLicensePlate(' 1-abc-23 ')).toBe('1ABC23')
    expect(normalizeLicensePlate('gb.xx.12')).toBe('GBXX12')
  })

  it('need exactly 6 letters and digits, with at least one of each', () => {
    for (const ok of ['AB123C', '1ABC23', 'GBXX12', '99XXX9', 'XX99XX']) expect(isValidLicensePlate(ok)).toBe(true)
    for (const bad of ['', 'AB12C', 'AB123CD', 'ABCDEF', '123456', 'AB 12C']) expect(isValidLicensePlate(bad)).toBe(false)
  })

  it('are displayed in Dutch notation', () => {
    expect(formatLicensePlate('AB123C')).toBe('AB-123-C')
    expect(formatLicensePlate('1abc23')).toBe('1-ABC-23')
    expect(formatLicensePlate('GBXX12')).toBe('GB-XX-12')
    expect(formatLicensePlate('12ABCD')).toBe('12-AB-CD')
    expect(formatLicensePlate('XX99XX')).toBe('XX-99-XX')
    expect(formatLicensePlate('99XXX9')).toBe('99-XXX-9')
    expect(formatLicensePlate('XXX99X')).toBe('XXX-99-X')
  })
})

describe('mobile numbers', () => {
  it('accept 06, +316 and 00316 with spaces or dashes', () => {
    for (const input of ['0612345678', '06 12345678', '06-12 34 56 78', '+31612345678', '+31 6 12345678', '0031612345678', '0031 6-1234-5678', '+31 (0)6 12345678']) {
      expect(normalizeMobile(input)).toEqual({ ok: true, value: '0612345678' })
    }
  })

  it('recognise landlines and other non mobile numbers', () => {
    for (const input of ['020-1234567', '0201234567', '+31201234567', '088 1234567', '0031 30 1234567']) {
      expect(normalizeMobile(input)).toEqual({ ok: false, reason: 'not_mobile' })
    }
  })

  it('reject other input', () => {
    expect(normalizeMobile('')).toEqual({ ok: false, reason: 'empty' })
    expect(normalizeMobile('   ')).toEqual({ ok: false, reason: 'empty' })
    for (const input of ['061234567', '06123456789', '+32470123456', '+4915112345678', 'zes', '0612345abc']) {
      expect(normalizeMobile(input).reason).toBe('invalid')
    }
  })

  it('format for display', () => {
    expect(formatMobile('+31612345678')).toBe('06 12345678')
  })
})

describe('postal codes', () => {
  it('normalise valid Dutch postal codes', () => {
    expect(normalizePostalCode('1234ab')).toBe('1234 AB')
    expect(normalizePostalCode(' 1234  AB ')).toBe('1234 AB')
    expect(normalizePostalCode('9999 ZZ')).toBe('9999 ZZ')
  })

  it('reject invalid ones', () => {
    for (const bad of ['', '0123 AB', '123 AB', '12345 AB', '1234 A', '1234 SS', '1234 SA', '1234 SD', 'ABCD 12']) {
      expect(normalizePostalCode(bad)).toBeNull()
    }
  })
})

describe('e-mail addresses', () => {
  it('accept normal addresses and trim them', () => {
    expect(normalizeEmail(' jan.jansen@voorbeeld.nl ')).toBe('jan.jansen@voorbeeld.nl')
    expect(normalizeEmail('a+b@sub.example.com')).toBe('a+b@sub.example.com')
  })

  it('reject invalid ones', () => {
    for (const bad of ['', 'jan', 'jan@', '@voorbeeld.nl', 'jan@voorbeeld', 'jan @voorbeeld.nl', `${'a'.repeat(250)}@x.nl`]) {
      expect(normalizeEmail(bad)).toBeNull()
    }
  })
})

const validRequest = {
  date: '2027-02-10',
  startTime: '09:00',
  firstName: ' Jan ',
  lastName: 'de Vries',
  street: 'Dorpsstraat 1',
  postalCode: '1234ab',
  city: 'Aalsmeer',
  email: 'jan@voorbeeld.nl',
  mobile: '+31 6 12345678',
  licensePlate: 'ab-123-c',
  brandId: '2',
  model: '',
  note: '  Graag uitleg over laden.\r\nDank u.  ',
  privacyAccepted: true,
}

describe('booking request schema', () => {
  it('normalises a valid request', () => {
    const result = bookingRequestSchema.safeParse(validRequest)
    expect(result.success).toBe(true)
    expect(result.data).toEqual({
      date: '2027-02-10',
      startTime: '09:00',
      firstName: 'Jan',
      lastName: 'de Vries',
      street: 'Dorpsstraat 1',
      postalCode: '1234 AB',
      city: 'Aalsmeer',
      email: 'jan@voorbeeld.nl',
      mobile: '0612345678',
      licensePlate: 'AB123C',
      brandId: 2,
      model: null,
      note: 'Graag uitleg over laden.\nDank u.',
      privacyAccepted: true,
    })
  })

  it('reports a message per field', () => {
    const result = bookingRequestSchema.safeParse({
      date: '2027-02-30',
      startTime: '9',
      firstName: '  ',
      mobile: '020-1234567',
      licensePlate: 'ABC',
      postalCode: '12',
      email: 'geen-adres',
      privacyAccepted: false,
    })
    expect(result.success).toBe(false)
    expect(fieldErrors(result.error)).toEqual({
      date: MESSAGES.date,
      startTime: MESSAGES.time,
      firstName: MESSAGES.firstName,
      lastName: MESSAGES.lastName,
      street: MESSAGES.street,
      postalCode: MESSAGES.postalCodeInvalid,
      city: MESSAGES.city,
      email: MESSAGES.emailInvalid,
      mobile: 'Dit lijkt geen mobiel nummer. Vul een nummer in dat met 06 begint.',
      licensePlate: MESSAGES.plateInvalid,
      privacyAccepted: MESSAGES.privacy,
    })
  })

  it('rejects overly long input and strips control characters', () => {
    const long = bookingRequestSchema.safeParse({ ...validRequest, firstName: 'x'.repeat(101), note: 'y'.repeat(1001) })
    expect(fieldErrors(long.error)).toEqual({ firstName: MESSAGES.tooLong, note: MESSAGES.tooLong })
    const cleaned = bookingRequestSchema.parse({ ...validRequest, lastName: 'de\u0000 Vries\n' })
    expect(cleaned.lastName).toBe('de Vries')
  })

  it('rejects wrong types instead of crashing', () => {
    const result = bookingRequestSchema.safeParse({ ...validRequest, firstName: 42, licensePlate: ['AB123C'], brandId: 'abc' })
    expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(['brandId', 'firstName', 'licensePlate'])
  })

  it('validates single fields for inline feedback', () => {
    expect(validateCustomerField('mobile', '0201234567')).toBe(MESSAGES.mobileNotMobile)
    expect(validateCustomerField('mobile', '0612345678')).toBeNull()
    expect(validateCustomerField('licensePlate', '')).toBe(MESSAGES.plateRequired)
    expect(validateCustomerField('unknown', 'x')).toBeNull()
    expect(Object.keys(customerDetailsSchema.shape)).not.toContain('date')
  })
})
