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
  smallint,
  pgSequence,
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
    // Several locations per day are possible (trainers via the portal), but at most one location per dealer
    // per day, so a customer link always shows one location for a date.
    date: date('datum', { mode: 'string' }).notNull(),
    locationId: integer('vestiging_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    // Filled by a database trigger from the location (see drizzle/0007_portal.sql), for the rule above.
    dealerId: integer('dealer_id').references(() => dealers.id, { onDelete: 'restrict' }),
    breakEnabled: boolean('pauze_aan').notNull().default(true),
    // Start times ('HH:MM') of slots that are switched off for this day.
    disabledSlots: text('uitgeschakelde_sloten').array().notNull().default(sql`'{}'::text[]`),
    active: boolean('actief').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('beschikbaarheidsdagen_vestiging_idx').on(t.locationId),
    uniqueIndex('beschikbaarheidsdagen_datum_vestiging_uniek').on(t.date, t.locationId),
    uniqueIndex('beschikbaarheidsdagen_datum_dealer_uniek').on(t.date, t.dealerId),
  ],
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
    // Seat within the time slot: with several trainers at a location, as many customers as trainers can
    // book the same slot (seat 1, 2, ...). Without trainers there is one seat, as before.
    seat: smallint('plek').notNull().default(1),
  },
  (t) => [
    check(
      'boekingen_status_geldig',
      sql`${t.status} in ('te_controleren', 'goedgekeurd', 'afgewezen', 'geannuleerd')`,
    ),
    // Makes double booking technically impossible: only bookings that hold the slot take part.
    uniqueIndex('boekingen_plek_bezet_uniek')
      .on(t.date, t.locationId, t.startTime, t.seat)
      .where(sql`${t.status} in ('te_controleren', 'goedgekeurd')`),
    check('boekingen_plek_geldig', sql`${t.seat} >= 1`),
    index('boekingen_status_idx').on(t.status),
    index('boekingen_datum_idx').on(t.date),
    index('boekingen_dealer_idx').on(t.dealerId),
    // For the mailing status (is a customer on the list booked?) and the day and presence views.
    index('boekingen_dealer_kenteken_idx').on(t.dealerId, t.licensePlate),
    index('boekingen_dealer_email_idx').on(t.dealerId, sql`lower(${t.email})`),
    index('boekingen_datum_vestiging_idx').on(t.date, t.locationId),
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
    // Who stopped the invitations: beheer (Stop uitnodigingen), klant (unsubscribe link or spam
    // complaint) or systeem (unusable address). Null while not stopped.
    stoppedBy: text('gestopt_door'),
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
    index('mailing_klanten_verwijderd_idx').on(t.deletedAt).where(sql`${t.deletedAt} is not null`),
    index('mailing_klanten_dealer_email_idx').on(t.dealerId, t.email),
    check('mailing_klanten_stap_geldig', sql`${t.nextStep} is null or ${t.nextStep} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`),
    check(
      'mailing_klanten_laatste_stap_geldig',
      sql`${t.lastStep} is null or ${t.lastStep} in ('uitnodiging', 'herinnering_1', 'herinnering_2')`,
    ),
    check(
      'mailing_klanten_reden_geldig',
      sql`${t.stopReason} is null or ${t.stopReason} in ('handmatig', 'afgemeld', 'klacht', 'onbruikbaar')`,
    ),
    check('mailing_klanten_door_geldig', sql`${t.stoppedBy} is null or ${t.stoppedBy} in ('beheer', 'klant', 'systeem')`),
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
    index('mailing_verzendingen_geclaimd_idx').on(t.claimedAt),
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

// Every mail to a customer, exactly as it was sent ("Verzonden" in the dashboard): mailing invitations
// and reminders and the booking mails (confirmation, rejection, cancellation). Kept for one month, then
// removed by the daily cron and whenever Verzonden is opened. Removed together with the mailing customer
// or the booking it belongs to.
export const sentMails = pgTable(
  'verzonden_mails',
  {
    id: serial('id').primaryKey(),
    // uitnodiging, herinnering_1, herinnering_2, bevestiging_klant, afwijzing, annulering
    kind: text('soort').notNull(),
    // verzonden, mislukt, onbekend (no answer from the mail service; may have been delivered)
    status: text('status').notNull(),
    recipientEmail: text('ontvanger_email').notNull(),
    recipientName: text('ontvanger_naam'),
    sender: text('afzender').notNull(),
    replyTo: text('antwoord_naar'),
    subject: text('onderwerp').notNull(),
    html: text('html').notNull(),
    text: text('tekst').notNull(),
    attachments: jsonb('bijlagen'),
    sentAt: timestamp('verstuurd_op', { withTimezone: true }).notNull(),
    // True outside production: the mail went to the admin address with [TEST] instead of the customer.
    redirected: boolean('omgeleid').notNull().default(false),
    // True for mailing mails from before this table existed, rebuilt from the stored text of the send log.
    rebuilt: boolean('herbouwd').notNull().default(false),
    error: text('fout'),
    customerId: integer('mailing_klant_id').references(() => mailingCustomers.id, { onDelete: 'cascade' }),
    bookingId: integer('boeking_id').references(() => bookings.id, { onDelete: 'cascade' }),
    sendId: integer('mailing_verzending_id').references(() => mailingSends.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('verzonden_mails_verstuurd_idx').on(t.sentAt),
    index('verzonden_mails_klant_idx').on(t.customerId),
    index('verzonden_mails_boeking_idx').on(t.bookingId),
    uniqueIndex('verzonden_mails_verzending_uniek').on(t.sendId),
    check('verzonden_mails_status_geldig', sql`${t.status} in ('verzonden', 'mislukt', 'onbekend')`),
    check(
      'verzonden_mails_soort_geldig',
      sql`${t.kind} in ('uitnodiging', 'herinnering_1', 'herinnering_2', 'bevestiging_klant', 'afwijzing', 'annulering')`,
    ),
  ],
)

// Portal for contractors (opdrachtnemers): trainers that give trainings for Evolve Mobility.

// Order of sign up; the fixed letter (A, B, ..., Z, AA, ...) is derived from it and never reused.
export const contractorNumbers = pgSequence('opdrachtnemer_volgnummer_seq', { startWith: 1 })

export const contractors = pgTable(
  'opdrachtnemers',
  {
    id: serial('id').primaryKey(),
    firstName: text('voornaam').notNull(),
    lastName: text('achternaam').notNull(),
    // Lower case and trimmed.
    email: text('email').notNull(),
    phone: text('telefoon').notNull(),
    // scrypt, see server/portal/password.js.
    passwordHash: text('wachtwoord_hash').notNull(),
    number: integer('volgnummer').notNull(),
    letter: text('letter').notNull(),
    defaultFeeCents: integer('standaard_vergoeding_centen').notNull().default(0),
    // zzp or loondienst: only decides the "excl. btw" text and a filter.
    kind: text('soort').notNull().default('zzp'),
    status: text('status').notNull().default('actief'),
    blockedAt: timestamp('geblokkeerd_op', { withTimezone: true }),
    // Authenticator app (TOTP), encrypted with ACCESS_CODE_KEY. lastStep blocks reuse of a code.
    totpSecretEncrypted: text('totp_geheim_versleuteld'),
    totpPendingEncrypted: text('totp_nieuw_geheim_versleuteld'),
    totpLastStep: bigint('totp_laatste_stap', { mode: 'number' }).notNull().default(-1),
    // Calendar feed: hash for lookups, encrypted copy so the portal can show the link again.
    calendarTokenHash: text('agenda_token_hash'),
    calendarTokenEncrypted: text('agenda_token_versleuteld'),
    calendarFetchedAt: timestamp('agenda_opgehaald_op', { withTimezone: true }),
    calendarNoticeDismissedAt: timestamp('agenda_melding_weg_op', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('opdrachtnemers_email_uniek').on(sql`lower(${t.email})`),
    uniqueIndex('opdrachtnemers_letter_uniek').on(t.letter),
    uniqueIndex('opdrachtnemers_volgnummer_uniek').on(t.number),
    uniqueIndex('opdrachtnemers_agenda_token_uniek').on(t.calendarTokenHash),
    check('opdrachtnemers_status_geldig', sql`${t.status} in ('actief', 'geblokkeerd')`),
    check('opdrachtnemers_soort_geldig', sql`${t.kind} in ('zzp', 'loondienst')`),
    check('opdrachtnemers_vergoeding_geldig', sql`${t.defaultFeeCents} >= 0`),
  ],
)

// Invitation links. Valid for 7 days and once.
export const contractorInvites = pgTable(
  'opdrachtnemer_uitnodigingen',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull(),
    tokenEncrypted: text('token_versleuteld').notNull(),
    note: text('notitie'),
    createdAt: createdAt(),
    expiresAt: timestamp('verloopt_op', { withTimezone: true }).notNull(),
    usedAt: timestamp('gebruikt_op', { withTimezone: true }),
    revokedAt: timestamp('ingetrokken_op', { withTimezone: true }),
    contractorId: integer('opdrachtnemer_id').references(() => contractors.id, { onDelete: 'restrict' }),
  },
  (t) => [uniqueIndex('opdrachtnemer_uitnodigingen_token_uniek').on(t.tokenHash)],
)

// Sessions: valid for 30 days after the last use.
export const contractorSessions = pgTable(
  'opdrachtnemer_sessies',
  {
    id: serial('id').primaryKey(),
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('laatst_gebruikt_op', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('verloopt_op', { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex('opdrachtnemer_sessies_token_uniek').on(t.tokenHash), index('opdrachtnemer_sessies_opdrachtnemer_idx').on(t.contractorId)],
)

// Short lived one time tokens: password reset links and the second login step (authenticator code).
export const contractorTokens = pgTable(
  'opdrachtnemer_tokens',
  {
    id: serial('id').primaryKey(),
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp('verloopt_op', { withTimezone: true }).notNull(),
    usedAt: timestamp('gebruikt_op', { withTimezone: true }),
  },
  (t) => [uniqueIndex('opdrachtnemer_tokens_token_uniek').on(t.tokenHash), check('opdrachtnemer_tokens_type_geldig', sql`${t.type} in ('reset', 'inlogstap')`)],
)

// Whole days on which a contractor is available.
export const contractorAvailability = pgTable(
  'opdrachtnemer_beschikbaarheid',
  {
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'cascade' }),
    date: date('datum', { mode: 'string' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.contractorId, t.date] }), index('opdrachtnemer_beschikbaarheid_datum_idx').on(t.date)],
)

// One row per person per day: a contractor, or Oscar himself (owner, no letter, number or fee).
export const plannings = pgTable(
  'planningen',
  {
    id: serial('id').primaryKey(),
    date: date('datum', { mode: 'string' }).notNull(),
    locationId: integer('vestiging_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    contractorId: integer('opdrachtnemer_id').references(() => contractors.id, { onDelete: 'restrict' }),
    owner: boolean('eigenaar').notNull().default(false),
    feeCents: integer('vergoeding_centen').notNull().default(0),
    // concept: not yet confirmed (the contractor sees nothing). bevestigd. geannuleerd (kept for history).
    status: text('status').notNull().default('concept'),
    // Given once on the first confirmation and never changed or reused.
    projectNumber: text('projectnummer'),
    confirmedAt: timestamp('bevestigd_op', { withTimezone: true }),
    cancelledAt: timestamp('geannuleerd_op', { withTimezone: true }),
    // Raised on every change the contractor should see; the SEQUENCE of the calendar item.
    version: integer('versie').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One location per person per day.
    uniqueIndex('planningen_opdrachtnemer_datum_uniek')
      .on(t.contractorId, t.date)
      .where(sql`${t.status} <> 'geannuleerd' and ${t.contractorId} is not null`),
    uniqueIndex('planningen_eigenaar_datum_uniek')
      .on(t.date)
      .where(sql`${t.status} <> 'geannuleerd' and ${t.owner}`),
    uniqueIndex('planningen_projectnummer_uniek').on(t.projectNumber),
    index('planningen_datum_vestiging_idx').on(t.date, t.locationId),
    index('planningen_opdrachtnemer_idx').on(t.contractorId),
    check('planningen_status_geldig', sql`${t.status} in ('concept', 'bevestigd', 'geannuleerd')`),
    check('planningen_persoon_geldig', sql`(${t.owner} and ${t.contractorId} is null) or (not ${t.owner} and ${t.contractorId} is not null)`),
    check('planningen_vergoeding_geldig', sql`${t.feeCents} >= 0`),
    check('planningen_eigenaar_zonder_nummer', sql`not ${t.owner} or (${t.projectNumber} is null and ${t.feeCents} = 0)`),
  ],
)

// Last sequence number given per contractor per month of the work day. Never lowered, so a number
// is never given twice, also not after a cancellation.
export const projectCounters = pgTable(
  'projectnummer_tellers',
  {
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'restrict' }),
    year: integer('jaar').notNull(),
    month: integer('maand').notNull(),
    last: integer('laatste').notNull(),
  },
  (t) => [primaryKey({ columns: [t.contractorId, t.year, t.month] })],
)

// Presence report per location per day: closed with "Dag afronden".
export const presenceDays = pgTable(
  'presentie_dagen',
  {
    date: date('datum', { mode: 'string' }).notNull(),
    locationId: integer('vestiging_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    finalizedAt: timestamp('afgerond_op', { withTimezone: true }),
    finalizedByContractorId: integer('afgerond_door_opdrachtnemer_id').references(() => contractors.id, { onDelete: 'restrict' }),
    finalizedByOwner: boolean('afgerond_door_eigenaar').notNull().default(false),
    // Last time this day was part of a downloaded presence PDF (Opruimen warns when it never was).
    pdfDownloadedAt: timestamp('pdf_gedownload_op', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.date, t.locationId] }), index('presentie_dagen_afgerond_idx').on(t.finalizedAt).where(sql`${t.finalizedAt} is not null`)],
)

// Presence of one booking: present (with signature) or not present.
export const presence = pgTable(
  'presentie',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('boeking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    // When it happened on the phone (may be earlier than when it reached the server, when offline).
    registeredAt: timestamp('geregistreerd_op', { withTimezone: true }).notNull(),
    receivedAt: timestamp('ontvangen_op', { withTimezone: true }).notNull().defaultNow(),
    contractorId: integer('opdrachtnemer_id').references(() => contractors.id, { onDelete: 'restrict' }),
    byOwner: boolean('door_eigenaar').notNull().default(false),
    // PNG as a data URL. Removed by Opruimen together with the customer data.
    signature: text('handtekening'),
    adjustedByAdminAt: timestamp('aangepast_door_beheer_op', { withTimezone: true }),
    updatedAt: timestamp('bijgewerkt_op', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('presentie_boeking_uniek').on(t.bookingId),
    check('presentie_status_geldig', sql`${t.status} in ('aanwezig', 'niet_aanwezig')`),
  ],
)

// Registrations already handled, by the key the app sent (also for "Nee" taps and changes).
export const presenceKeys = pgTable('presentie_sleutels', {
  key: text('sleutel').primaryKey(),
  bookingId: integer('boeking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
})

// Web Push subscriptions per device.
export const pushSubscriptions = pgTable(
  'push_abonnementen',
  {
    id: serial('id').primaryKey(),
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('push_abonnementen_endpoint_uniek').on(t.endpoint)],
)

// Every message to a contractor about a planning, so nothing disappears silently. A failed mail stays
// "mislukt" and is tried again by the cron and the button in the dashboard, unless a newer message about
// the same planning replaced it.
export const planningNotices = pgTable(
  'planning_meldingen',
  {
    id: serial('id').primaryKey(),
    planningId: integer('planning_id')
      .notNull()
      .references(() => plannings.id, { onDelete: 'cascade' }),
    contractorId: integer('opdrachtnemer_id')
      .notNull()
      .references(() => contractors.id, { onDelete: 'restrict' }),
    // ingepland, gewijzigd, geannuleerd, vergoeding, herinnering
    type: text('type').notNull(),
    channel: text('kanaal').notNull(),
    // wachtrij, verzonden, mislukt, vervangen (a newer message about the same planning went out)
    status: text('status').notNull().default('wachtrij'),
    // Short code only (for example daily_quota_exceeded), never addresses or content.
    error: text('fout'),
    attempts: integer('pogingen').notNull().default(0),
    // Reminders: one per planning and date.
    dedupeKey: text('sleutel'),
    createdAt: createdAt(),
    lastAttemptAt: timestamp('laatste_poging_op', { withTimezone: true }),
    sentAt: timestamp('verzonden_op', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('planning_meldingen_sleutel_uniek').on(t.dedupeKey),
    index('planning_meldingen_status_idx').on(t.status),
    check('planning_meldingen_type_geldig', sql`${t.type} in ('ingepland', 'gewijzigd', 'geannuleerd', 'vergoeding', 'herinnering')`),
    check('planning_meldingen_kanaal_geldig', sql`${t.channel} in ('mail', 'push')`),
    check('planning_meldingen_status_geldig', sql`${t.status} in ('wachtrij', 'verzonden', 'mislukt', 'vervangen')`),
  ],
)
