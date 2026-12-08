// Server side validation of dashboard input.
import { z } from 'zod'
import { normalizeEmail, normalizePostalCode } from '../../../shared/validation.js'
import { isValidDate, normalizeTime } from '../../../shared/time.js'

const clean = (value) => String(value ?? '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').trim()

const requiredText = (label, max = 100) =>
  z
    .string({ error: `${label} is verplicht.` })
    .transform(clean)
    .pipe(z.string().min(1, `${label} is verplicht.`).max(max, `${label} is te lang.`))

const optionalText = (label, max) =>
  z
    .string()
    .nullish()
    .transform((value) => clean(value))
    .pipe(z.string().max(max, `${label} is te lang.`))
    .transform((value) => (value === '' ? null : value))

const id = z.coerce.number().int().positive()

export const explanationSchema = z.object({ toelichting: optionalText('De toelichting', 1000) })

export const noteSchema = z.object({ interneNotitie: optionalText('De notitie', 2000) })

export const locationSchema = z.object({
  naam: requiredText('De naam'),
  straat: requiredText('Straat en huisnummer', 150),
  postcode: z.string({ error: 'Vul een geldige postcode in.' }).transform((value, ctx) => {
    const postalCode = normalizePostalCode(value)
    if (!postalCode) {
      ctx.addIssue({ code: 'custom', message: 'Vul een geldige postcode in, bijvoorbeeld 1234 AB.' })
      return z.NEVER
    }
    return postalCode
  }),
  plaats: requiredText('De plaats'),
  aanwijzingen: optionalText('De aanwijzingen', 500),
  actief: z.boolean().optional(),
})

const optionalEmail = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    const text = clean(value)
    if (text === '') return null
    const email = normalizeEmail(text)
    if (!email) {
      ctx.addIssue({ code: 'custom', message: 'Vul een geldig e-mailadres in.' })
      return z.NEVER
    }
    return email
  })

export const dealerSchema = z.object({
  naam: requiredText('De naam van de dealer'),
  merkIds: z.array(id).max(50).default([]),
  contactpersoon: optionalText('De contactpersoon', 100),
  contactEmail: optionalEmail,
  notities: optionalText('De notities', 2000),
  actief: z.boolean().optional(),
})

export const newDealerSchema = dealerSchema.extend({
  vestiging: locationSchema.optional(),
  vestigingen: z.array(locationSchema).max(20, 'Maximaal 20 vestigingen tegelijk.').optional(),
})

export const brandSchema = z.object({
  naam: requiredText('De naam van het merk', 60),
  actief: z.boolean().optional(),
})

const dateString = z.string().refine(isValidDate, 'Ongeldige datum.')
const timeString = z.string().transform((value, ctx) => {
  const time = normalizeTime(value)
  if (!time) {
    ctx.addIssue({ code: 'custom', message: 'Ongeldig tijdstip.' })
    return z.NEVER
  }
  return time
})

export const availabilitySchema = z.object({
  vestigingId: id,
  pauzeAan: z.boolean().default(true),
  uitgeschakeldeSloten: z.array(timeString).max(20).default([]),
  actief: z.boolean().default(true),
})

export const bulkAvailabilitySchema = z.object({
  datums: z.array(dateString).min(1, 'Kies minstens een datum.').max(100, 'Kies maximaal 100 datums tegelijk.'),
  vestigingId: id,
  pauzeAan: z.boolean().default(true),
})

export const cleanupSchema = z.object({ maanden: z.coerce.number().int().min(1).max(120) })

export const mailTypeSchema = z.object({
  type: z.enum(['bevestiging_klant', 'melding_beheer', 'afwijzing', 'annulering']),
})
