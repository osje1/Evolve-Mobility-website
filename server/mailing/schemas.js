// Validation of mailing input from the dashboard.
import { z } from 'zod'
import { licensePlateField } from '../../shared/validation.js'
import { isValidDate, normalizeTime } from '../../shared/time.js'
import { FUEL_LABELS } from '../../shared/vehicle.js'
import { IMPORT_MAX_ROWS } from '../../shared/mailingImport.js'
import { normalizeMailingEmail } from './crypto.js'

const clean = (value) => String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
const id = z.coerce.number({ error: 'Maak een keuze.' }).int().positive('Maak een keuze.')

const optionalName = (label) =>
  z
    .string()
    .nullish()
    .transform(clean)
    .pipe(z.string().max(100, `${label} is te lang.`))
    .transform((value) => (value === '' ? null : value))

const emailField = z.string({ error: 'Vul een e-mailadres in.' }).transform((value, ctx) => {
  const email = normalizeMailingEmail(value)
  if (!email) {
    ctx.addIssue({ code: 'custom', message: clean(value) ? 'Vul een geldig e-mailadres in.' : 'Vul een e-mailadres in.' })
    return z.NEVER
  }
  return email
})

const listField = z
  .string()
  .nullish()
  .transform(clean)
  .pipe(z.string().max(100, 'De naam van de lijst is te lang.'))

const shortText = z.string().max(100).nullish()

export const rdwSchema = z
  .object({
    status: z.enum(['gevonden', 'niet_gevonden', 'niet_bereikbaar', 'ongeldig']),
    rawBrand: shortText,
    rawModel: shortText,
    brand: shortText,
    model: shortText,
    fuel: z.enum(Object.keys(FUEL_LABELS)).nullish(),
    registeredOn: z.string().refine(isValidDate).nullish(),
  })
  .nullish()

export const customerSchema = z.object({
  dealerId: id,
  merkId: id,
  voornaam: optionalName('De voornaam'),
  achternaam: optionalName('De achternaam'),
  email: emailField,
  kenteken: licensePlateField,
  lijst: listField,
  model: z.string().trim().max(100, 'Het model is te lang.').nullish(),
  rdw: rdwSchema,
})

export const idsSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1, 'Selecteer eerst klanten.').max(5000),
})

export const plateListSchema = z.object({
  kentekens: z.array(z.string().max(20)).min(1).max(10, 'Maximaal 10 kentekens tegelijk.'),
})

export const importPreviewSchema = z.object({
  dealerId: id,
  tekst: z.string({ error: 'Plak eerst de lijst.' }).min(1, 'Plak eerst de lijst.').max(300000, 'De lijst is te groot. Importeer hem in delen.'),
})

export const importSchema = z.object({
  dealerId: id,
  merkId: id,
  lijst: listField,
  rijen: z
    .array(
      z.object({
        voornaam: optionalName('De voornaam'),
        achternaam: optionalName('De achternaam'),
        email: emailField,
        kenteken: licensePlateField,
        merkId: id.nullish(),
        rdw: rdwSchema,
      }),
    )
    .min(1, 'Er zijn geen klanten om te importeren.')
    .max(IMPORT_MAX_ROWS, `Maximaal ${IMPORT_MAX_ROWS} klanten tegelijk.`),
})

const filtersSchema = z
  .object({
    dealer: z.coerce.string().optional(),
    merk: z.coerce.string().optional(),
    status: z.string().optional(),
    lijst: z.string().optional(),
    zoek: z.string().max(100).optional(),
    uitnodigingen: z.enum(['actief', 'gestopt', '']).optional(),
  })
  .partial()

const selectionFields = {
  ids: z.array(z.coerce.number().int().positive()).max(5000).optional(),
  filters: filtersSchema.optional(),
}
const hasSelection = (value) => value.ids || value.filters

export const selectionSchema = z.object(selectionFields).refine(hasSelection, 'Selecteer eerst klanten.')

// Hervat uitnodigingen. bevestigAfmelding: the admin confirmed that customers who unsubscribed themselves
// asked to receive the invitations again.
export const resumeSchema = z
  .object({ ...selectionFields, bevestigAfmelding: z.boolean().optional() })
  .refine(hasSelection, 'Selecteer eerst klanten.')
export const resumeOneSchema = z.object({ bevestigAfmelding: z.boolean().optional() })

export const templateSchema = z.object({
  subject: z.string({ error: 'Onderwerp is verplicht.' }),
  body: z.string({ error: 'Tekst is verplicht.' }),
  buttonText: z.string({ error: 'Knoptekst is verplicht.' }),
})

const timeField = z.string().transform((value, ctx) => {
  const time = normalizeTime(value)
  if (!time) {
    ctx.addIssue({ code: 'custom', message: 'Vul een tijd in, bijvoorbeeld 10:00.' })
    return z.NEVER
  }
  return time
})

const days = (label) => z.coerce.number({ error: `${label}: vul een aantal dagen in.` }).int(`${label}: vul een heel aantal dagen in.`).min(1, `${label}: minimaal 1 dag.`).max(90, `${label}: maximaal 90 dagen.`)

export const settingsSchema = z.object({
  reminder1Enabled: z.boolean(),
  reminder1Days: days('Herinnering 1'),
  reminder2Enabled: z.boolean(),
  reminder2Days: days('Herinnering 2'),
  sendTime: timeField,
  weekdaysOnly: z.boolean(),
  dailyLimit: z.coerce.number({ error: 'Vul een maximum in.' }).int().min(1, 'Minimaal 1 per dag.').max(1000, 'Maximaal 1000 per dag.'),
  cleanupMonths: z.coerce.number().int().min(1, 'Minimaal 1 maand.').max(120, 'Maximaal 120 maanden.'),
})

export const pauseSchema = z.object({ gepauzeerd: z.boolean() })
export const listNameSchema = z.object({ lijst: z.string().max(100) })
export const monthsSchema = z.object({ maanden: z.coerce.number().int().min(1).max(120) })
