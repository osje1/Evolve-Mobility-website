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

// Mailing: invitations and reminders for customers on a dealer's list. Statuses are derived from the
// columns below (see server/mailing/status.js), so there is no separate status column to keep in sync.
export const mailingCustomers = pgTable(
  'mailing_klanten',
  {
    id: serial('id').primaryKey(),
    dealerId: integer('dealer_id')
      .notNull()
      .references(() => dealers.id, { onDelete: 'restrict' }),
    brandId: integer('merk_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
    firstName: text('voornaam'),
    lastName: text('achternaam'),
    // Lower case and trimmed. email_hash is the peppered hash used for unsubscribes and the per day limit.
    email: text('email').notNull(),
    emailHash: text('email_hash').notNull(),
    licensePlate: text('kenteken').notNull(),
    list: text('lijst').notNull().default(''),
    // Model as entered in the dashboard (prefilled from the RDW, may be corrected). Null: use the RDW model.
    model: text('model'),
    rdwStatus: text('rdw_status'),
    rdwBrand: text('rdw_merk'),
    rdwModel: text('rdw_model'),
    rdwFuel: text('rdw_brandstof'),
    rdwElectric: boolean('rdw_elektrisch'),
    rdwRegisteredOn: date('rdw_datum_tenaamstelling', { mode: 'string' }),
    rdwCheckedAt: timestamp('rdw_opgehaald_op', { withTimezone: true }),
    // Series state: the next step to send and when, the last step sent and when.
    nextStep: text('volgende_stap'),
    nextSendAt: timestamp('volgende_verzending_op', { withTimezone: true }),
    lastStep: text('laatste_stap'),
    lastSentAt: timestamp('laatste_verzending_op', { withTimezone: true }),
    // handmatig, afgemeld, klacht, onbruikbaar. Null while the series may continue.
    stopReason: text('gestopt_reden'),
    stoppedAt: timestamp('gestopt_op', { withTimezone: true }),
    // Set when removed from the list: shown under "Recent verwijderd" and removed for good after 30 days.
    deletedAt: timestamp('verwijderd_op', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mailing_klanten_dealer_kenteken_uniek').on(t.dealerId, t.licensePlate),
    index('mailing_klanten_email_hash_idx').on(t.emailHash),
    index('mailing_klanten_lijst_idx').on(t.list),
    index('mailing_klanten_volgende_idx').on(t.nextSendAt).where(sql`${t.nextStep} is not null`),
    check('mailing_klanten_stap_geldig', sql`${t.nextStep} is null or ${t.nextStep} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`),
    check(
      'mailing_klanten_laatste_stap_geldig',
      sql`${t.lastStep} is null or ${t.lastStep} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`,
    ),
    check(
      'mailing_klanten_reden_geldig',
      sql`${t.stopReason} is null or ${t.stopReason} in ('handmatig', 'afgemeld', 'klacht', 'onbruikbaar')`,
    ),
  ],
)

// Templates per brand and step. brand_id null is the Standaard template that applies without an own one.
export const mailingTemplates = pgTable(
  'mailing_templates',
  {
    id: serial('id').primaryKey(),
    brandId: integer('merk_id').references(() => brands.id, { onDelete: 'cascade' }),
    step: text('stap').notNull(),
    subject: text('onderwerp').notNull(),
    body: text('tekst').notNull(),
    buttonText: text('knoptekst').notNull(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mailing_templates_merk_stap_uniek').on(sql`coalesce(${t.brandId}, 0)`, t.step),
    check('mailing_templates_stap_geldig', sql`${t.step} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`),
  ],
)

// Send log and the basis for idempotency: at most one row per customer and step that holds the step
// (bezig, verzonden, onbekend), and at most one per address per day.
export const mailingSends = pgTable(
  'mailing_verzendingen',
  {
    id: serial('id').primaryKey(),
    customerId: integer('klant_id')
      .notNull()
      .references(() => mailingCustomers.id, { onDelete: 'cascade' }),
    step: text('stap').notNull(),
    // Snapshot of what was sent (variables filled in), so a retry sends exactly the same mail.
    subject: text('onderwerp').notNull(),
    body: text('tekst').notNull(),
    buttonText: text('knoptekst').notNull(),
    link: text('link').notNull(),
    // bezig: claimed, being sent. verzonden. mislukt: refused by the mail service (the step stays due).
    // onbekend: claimed long ago without a result; treated as sent so a customer never gets a mail twice.
    status: text('status').notNull(),
    error: text('fout'),
    resendId: text('resend_id'),
    // True when the mail went to the admin address instead of the customer (outside production).
    redirected: boolean('omgeleid').notNull().default(false),
    plannedFor: timestamp('gepland_voor', { withTimezone: true }),
    claimedAt: timestamp('geclaimd_op', { withTimezone: true }).notNull(),
    sentAt: timestamp('verzonden_op', { withTimezone: true }),
    // Amsterdam date of the claim, for the daily limit and the one mail per address per day rule.
    day: date('dag', { mode: 'string' }).notNull(),
    emailHash: text('email_hash').notNull(),
  },
  (t) => [
    uniqueIndex('mailing_verzendingen_klant_stap_uniek')
      .on(t.customerId, t.step)
      .where(sql`${t.status} in ('bezig', 'verzonden', 'onbekend')`),
    uniqueIndex('mailing_verzendingen_adres_dag_uniek')
      .on(t.emailHash, t.day)
      .where(sql`${t.status} in ('bezig', 'verzonden', 'onbekend')`),
    index('mailing_verzendingen_klant_idx').on(t.customerId),
    index('mailing_verzendingen_dag_idx').on(t.day),
    index('mailing_verzendingen_resend_idx').on(t.resendId),
    check('mailing_verzendingen_status_geldig', sql`${t.status} in ('bezig', 'verzonden', 'mislukt', 'onbekend')`),
    check('mailing_verzendingen_stap_geldig', sql`${t.step} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`),
  ],
)

// One row (id 1) with the mailing settings and the emergency stop.
export const mailingSettings = pgTable(
  'mailing_instellingen',
  {
    id: integer('id').primaryKey(),
    paused: boolean('gepauzeerd').notNull().default(false),
    reminder1Enabled: boolean('herinnering_1_aan').notNull().default(true),
    reminder1Days: integer('herinnering_1_dagen').notNull().default(7),
    reminder2Enabled: boolean('herinnering_2_aan').notNull().default(true),
    reminder2Days: integer('herinnering_2_dagen').notNull().default(14),
    sendTime: text('verzendtijd').notNull().default('10:00'),
    weekdaysOnly: boolean('alleen_werkdagen').notNull().default(true),
    dailyLimit: integer('max_per_dag').notNull().default(80),
    cleanupMonths: integer('opruimen_maanden').notNull().default(6),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('mailing_instellingen_een_rij', sql`${t.id} = 1`)],
)

// Unsubscribed addresses. Only a peppered hash of the normalised address is kept.
export const mailingUnsubscribes = pgTable('mailing_afmeldingen', {
  emailHash: text('email_hash').primaryKey(),
  // afmelding (link or one click header) or klacht (spam complaint via the webhook).
  source: text('bron').notNull(),
  createdAt: createdAt(),
})
