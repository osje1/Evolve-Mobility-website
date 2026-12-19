// Validation of portal input (contractors and the dashboard parts about contractors).
import { z } from 'zod'
import { isValidDate } from '../../shared/time.js'
import { PASSWORD_MIN_LENGTH } from '../../shared/portal.js'

const clean = (value) => String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
const id = z.coerce.number({ error: 'Maak een keuze.' }).int().positive('Maak een keuze.').max(2147483647)
const dateField = z.string({ error: 'Kies een datum.' }).refine(isValidDate, 'Kies een geldige datum.')

const name = (label) =>
  z
    .string({ error: `Vul je ${label} in.` })
    .transform(clean)
    .pipe(z.string().min(1, `Vul je ${label} in.`).max(80, `Je ${label} is te lang.`))

export const emailField = z.string({ error: 'Vul je e-mailadres in.' }).transform((value, ctx) => {
  const email = String(value ?? '').trim().toLowerCase()
  if (!email) {
    ctx.addIssue({ code: 'custom', message: 'Vul je e-mailadres in.' })
    return z.NEVER
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    ctx.addIssue({ code: 'custom', message: 'Vul een geldig e-mailadres in.' })
    return z.NEVER
  }
  return email
})

// Dutch phone number, stored as 10 digits starting with 0 (+31 and 0031 are accepted).
export function normalizePhone(value) {
  let digits = String(value ?? '').replace(/[\s().-]/g, '')
  if (digits.startsWith('+31')) digits = `0${digits.slice(3)}`
  else if (digits.startsWith('0031')) digits = `0${digits.slice(4)}`
  return /^0[1-9]\d{8}$/.test(digits) ? digits : null
}

export const phoneField = z.string({ error: 'Vul je telefoonnummer in.' }).transform((value, ctx) => {
  const phone = normalizePhone(value)
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: clean(value) ? 'Vul een geldig Nederlands telefoonnummer in, bijvoorbeeld 06 12345678.' : 'Vul je telefoonnummer in.' })
    return z.NEVER
  }
  return phone
})

const passwordField = z
  .string({ error: 'Kies een wachtwoord.' })
  .min(PASSWORD_MIN_LENGTH, `Kies een wachtwoord van minimaal ${PASSWORD_MIN_LENGTH} tekens.`)
  .max(200, 'Dit wachtwoord is te lang.')

function withRepeat(schema) {
  return schema.superRefine((value, ctx) => {
    if (value.wachtwoord !== value.wachtwoordHerhalen) {
      ctx.addIssue({ code: 'custom', path: ['wachtwoordHerhalen'], message: 'De wachtwoorden zijn niet gelijk.' })
    }
  })
}

const token = z.string().max(100)

export const signupSchema = withRepeat(
  z.object({
    token,
    voornaam: name('voornaam'),
    achternaam: name('achternaam'),
    email: emailField,
    telefoon: phoneField,
    wachtwoord: passwordField,
    wachtwoordHerhalen: z.string({ error: 'Herhaal je wachtwoord.' }),
  }),
)

export const loginSchema = z.object({
  email: z.string().max(300).default(''),
  wachtwoord: z.string().max(200).default(''),
})

export const codeSchema = z.object({
  token,
  code: z.string().max(20).default(''),
})

export const resetRequestSchema = z.object({ email: z.string().max(300).default('') })

export const resetSchema = withRepeat(
  z.object({
    token,
    wachtwoord: passwordField,
    wachtwoordHerhalen: z.string({ error: 'Herhaal je wachtwoord.' }),
  }),
)

export const changePasswordSchema = withRepeat(
  z.object({
    huidigWachtwoord: z.string().max(200).default(''),
    wachtwoord: passwordField,
    wachtwoordHerhalen: z.string({ error: 'Herhaal je wachtwoord.' }),
  }),
)

export const totpCodeSchema = z.object({ code: z.string().max(20).default('') })
export const passwordOnlySchema = z.object({ wachtwoord: z.string().max(200).default('') })

// Availability: single dates, a period, or a weekly rule.
export const availabilitySchema = z.discriminatedUnion('soort', [
  z.object({ soort: z.literal('datums'), open: z.boolean(), datums: z.array(dateField).min(1, 'Kies minimaal één dag.').max(400) }),
  z.object({ soort: z.literal('periode'), open: z.boolean(), van: dateField, tot: dateField }),
  z.object({
    soort: z.literal('herhalend'),
    open: z.boolean(),
    van: dateField,
    tot: dateField,
    weekdagen: z.array(z.number().int().min(0).max(6)).min(1, 'Kies minimaal één dag van de week.').max(7),
  }),
])

export const monthQuery = /^\d{4}-(0[1-9]|1[0-2])$/

// Push subscription as the browser gives it.
export const pushSchema = z.object({
  endpoint: z.string().url().max(1000).refine((value) => value.startsWith('https://'), 'Ongeldig adres.'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
})

export const pushRemoveSchema = z.object({ endpoint: z.string().max(1000) })

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
function isPng(dataUrl) {
  return Buffer.from(dataUrl.slice('data:image/png;base64,'.length, 'data:image/png;base64,'.length + 12), 'base64').subarray(0, 8).equals(PNG_MAGIC)
}

// Presence: the app sends a key per registration, so a repeated request is stored once.
export const presenceSchema = z.object({
  sleutel: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Ongeldige sleutel.'),
  status: z.enum(['aanwezig', 'niet_aanwezig']),
  // PNG data URL of the signature (required for "aanwezig").
  handtekening: z
    .string()
    .max(400000, 'De handtekening is te groot.')
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Ongeldige handtekening.')
    .refine(isPng, 'Ongeldige handtekening.')
    .nullish(),
  // When it happened on the phone (ISO), for registrations sent later without internet.
  tijdstip: z.string().datetime({ offset: true }).nullish(),
})

// Dashboard

const feeCents = z.coerce.number({ error: 'Vul een bedrag in.' }).int('Vul een bedrag in hele centen in.').min(0, 'Een vergoeding kan niet negatief zijn.').max(100000000)

export const inviteSchema = z.object({
  notitie: z
    .string()
    .nullish()
    .transform(clean)
    .pipe(z.string().max(100, 'De notitie is te lang.')),
})

export const contractorUpdateSchema = z.object({
  standaardVergoedingCenten: feeCents.optional(),
  soort: z.enum(['zzp', 'loondienst']).optional(),
})

export const addLocationSchema = z.object({ vestigingId: id, pauzeAan: z.boolean().default(true) })

export const planSchema = z.object({
  vestigingId: id,
  // null: Oscar himself.
  opdrachtnemerId: id.nullable(),
  vergoedingCenten: feeCents.optional(),
  alsStandaard: z.boolean().default(false),
})

export const planningUpdateSchema = z.object({
  vestigingId: id.optional(),
  vergoedingCenten: feeCents.optional(),
  alsStandaard: z.boolean().default(false),
})

export const confirmSchema = z.object({
  // Required when someone has a fee of 0: "Vergoeding is € 0,00, klopt dat?"
  nulBevestigd: z.boolean().default(false),
})

export const adminPresenceSchema = z.object({
  status: z.enum(['aanwezig', 'niet_aanwezig', 'open']),
  handtekening: presenceSchema.shape.handtekening,
  sleutel: presenceSchema.shape.sleutel.nullish(),
})

export const presenceFilterSchema = z.object({
  van: dateField.optional(),
  tot: dateField.optional(),
  dealer: id.optional(),
  vestiging: id.optional(),
  opdrachtnemer: z.union([id, z.literal('eigenaar')]).optional(),
})
