// Database schema. Table and column names are Dutch (as agreed in the brief), JavaScript identifiers are English.
import { sql } from 'drizzle-orm'
import {
  pgTable,
  serial,
  integer,
  bigint,
  text,
  boolean,
  date,
  time,
  timestamp,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core'

const createdAt = () => timestamp('aangemaakt_op', { withTimezone: true }).notNull().defaultNow()

export const brands = pgTable(
  'merken',
  {
    id: serial('id').primaryKey(),
    name: text('naam').notNull(),
    active: boolean('actief').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('merken_naam_uniek').on(sql`lower(${t.name})`)],
)

export const dealers = pgTable(
  'dealers',
  {
    id: serial('id').primaryKey(),
    name: text('naam').notNull(),
    // SHA-256 of the access code, used for lookups. The code itself is stored encrypted (AES-256-GCM)
    // so the dashboard can always show the customer link again.
    accessCodeHash: text('toegangscode_hash').notNull(),
    accessCodeEncrypted: text('toegangscode_versleuteld').notNull(),
    accessCodeRenewedAt: timestamp('toegangscode_vernieuwd_op', { withTimezone: true }).notNull().defaultNow(),
    contactPerson: text('contactpersoon'),
    contactEmail: text('contact_email'),
    notes: text('notities'),
    active: boolean('actief').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('dealers_toegangscode_hash_uniek').on(t.accessCodeHash)],
)

export const dealerBrands = pgTable(
  'dealer_merken',
  {
    dealerId: integer('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'cascade' }),
    brandId: integer('merk_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.dealerId, t.brandId] })],
)

export const locations = pgTable(
  'vestigingen',
  {
    id: serial('id').primaryKey(),
    dealerId: integer('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'restrict' }),
    name: text('naam').notNull(),
    street: text('straat_huisnummer').notNull(),
    postalCode: text('postcode').notNull(),
    city: text('plaats').notNull(),
    directions: text('aanwijzingen'),
    active: boolean('actief').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('vestigingen_dealer_idx').on(t.dealerId)],
)

export const availabilityDays = pgTable(
  'beschikbaarheidsdagen',
  {
    id: serial('id').primaryKey(),
    // One location per day: Oscar can only be in one place at a time.
    date: date('datum', { mode: 'string' }).notNull().unique('beschikbaarheidsdagen_datum_uniek'),
    locationId: integer('vestiging_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    breakEnabled: boolean('pauze_aan').notNull().default(true),
    // Start times ('HH:MM') of slots that are switched off for this day.
    disabledSlots: text('uitgeschakelde_sloten').array().notNull().default(sql`'{}'::text[]`),
    active: boolean('actief').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('beschikbaarheidsdagen_vestiging_idx').on(t.locationId)],
)

export const bookings = pgTable(
  'boekingen',
  {
    id: serial('id').primaryKey(),
    date: date('datum', { mode: 'string' }).notNull(),
    startTime: time('starttijd').notNull(),
    endTime: time('eindtijd').notNull(),
    locationId: integer('vestiging_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    // Recorded at booking time, so a later change of the location's dealer does not rewrite history.
    dealerId: integer('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'restrict' }),
    brandId: integer('merk_id').references(() => brands.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('te_controleren'),
    // Personal data. Nullable so the cleanup can anonymise old bookings; required on insert by validation.
    firstName: text('voornaam'),
    lastName: text('achternaam'),
    street: text('straat_huisnummer'),
    postalCode: text('postcode'),
    city: text('woonplaats'),
    email: text('email'),
    mobile: text('mobiel'),
    licensePlate: text('kenteken'),
    model: text('model'),
    customerNote: text('opmerking'),
    internalNote: text('interne_notitie'),
    reason: text('reden'),
    createdAt: createdAt(),
    checkedAt: timestamp('gecontroleerd_op', { withTimezone: true }),
    cancelledAt: timestamp('geannuleerd_op', { withTimezone: true }),
    anonymizedAt: timestamp('geanonimiseerd_op', { withTimezone: true }),
    // Vehicle data looked up at the RDW after booking. Status: gevonden, niet_gevonden, niet_bereikbaar.
    rdwStatus: text('rdw_status'),
    rdwBrand: text('rdw_merk'),
    rdwModel: text('rdw_model'),
    rdwColor: text('rdw_kleur'),
    rdwFuel: text('rdw_brandstof'),
    rdwCheckedAt: timestamp('rdw_opgehaald_op', { withTimezone: true }),
  },
  (t) => [
    check(
      'boekingen_status_geldig',
      sql`${t.status} in ('te_controleren', 'goedgekeurd', 'afgewezen', 'geannuleerd')`,
    ),
    // Makes double booking technically impossible: only bookings that hold the slot take part.
    uniqueIndex('boekingen_slot_bezet_uniek')
      .on(t.date, t.startTime)
      .where(sql`${t.status} in ('te_controleren', 'goedgekeurd')`),
    index('boekingen_status_idx').on(t.status),
    index('boekingen_datum_idx').on(t.date),
    index('boekingen_dealer_idx').on(t.dealerId),
  ],
)

// Audit trail: who did what and when. Details never contain personal data.
export const bookingEvents = pgTable(
  'boeking_gebeurtenissen',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('boeking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    occurredAt: timestamp('tijdstip', { withTimezone: true }).notNull().defaultNow(),
    actor: text('actor').notNull(),
    type: text('type').notNull(),
    details: jsonb('details'),
  },
  (t) => [
    index('boeking_gebeurtenissen_boeking_idx').on(t.bookingId),
    check('boeking_gebeurtenissen_actor_geldig', sql`${t.actor} in ('klant', 'beheerder', 'systeem')`),
  ],
)

// Delivery status per mail per booking.
export const bookingMails = pgTable(
  'boeking_mails',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('boeking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    status: text('status').notNull(),
    attempts: integer('pogingen').notNull().default(0),
    lastAttemptAt: timestamp('laatste_poging_op', { withTimezone: true }),
    sentAt: timestamp('verzonden_op', { withTimezone: true }),
    // Short technical error code only, never the message body or addresses.
    error: text('fout'),
    providerId: text('provider_id'),
  },
  (t) => [
    uniqueIndex('boeking_mails_boeking_type_uniek').on(t.bookingId, t.type),
    check('boeking_mails_status_geldig', sql`${t.status} in ('verzonden', 'mislukt')`),
  ],
)

export const loginLinks = pgTable('inloglinks', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique('inloglinks_token_hash_uniek'),
  createdAt: createdAt(),
  expiresAt: timestamp('verloopt_op', { withTimezone: true }).notNull(),
  usedAt: timestamp('gebruikt_op', { withTimezone: true }),
})

export const sessions = pgTable('sessies', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique('sessies_token_hash_uniek'),
  createdAt: createdAt(),
  expiresAt: timestamp('verloopt_op', { withTimezone: true }).notNull(),
})

// Fixed window counters. Lives in the database because serverless functions share no memory.
export const rateLimits = pgTable(
  'ratelimits',
  {
    key: text('sleutel').notNull(),
    windowStart: timestamp('venster_start', { withTimezone: true }).notNull(),
    count: integer('aantal').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
)

// Authenticator app (TOTP) for the dashboard login. One row (id 1): there is one admin.
// Secrets are stored encrypted with ACCESS_CODE_KEY. lastStep blocks reuse of a code.
export const authenticators = pgTable('beheer_authenticator', {
  id: integer('id').primaryKey(),
  secretEncrypted: text('geheim_versleuteld'),
  pendingSecretEncrypted: text('nieuw_geheim_versleuteld'),
  lastStep: bigint('laatste_stap', { mode: 'number' }).notNull().default(-1),
  activatedAt: timestamp('geactiveerd_op', { withTimezone: true }),
  pendingCreatedAt: timestamp('nieuw_aangemaakt_op', { withTimezone: true }),
})
