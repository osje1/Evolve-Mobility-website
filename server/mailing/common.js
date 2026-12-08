// Shared pieces of the mailing: settings, templates, the dealer link, and the "ingepland" check.
import { sql } from 'drizzle-orm'
import { mailingSettings, mailingTemplates } from '../db/schema.js'
import { ensureMailingDefaults } from './defaults.js'
import { decryptAccessCode } from '../lib/accessCode.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { formatLicensePlate } from '../../shared/validation.js'
import { templateValues } from '../../shared/mailingTemplate.js'
import { rdwVehicleDisplay } from '../../shared/brandAliases.js'

export class MailingError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export async function loadSettings(db) {
  let [row] = await db.select().from(mailingSettings)
  if (!row) {
    await ensureMailingDefaults(db)
    ;[row] = await db.select().from(mailingSettings)
  }
  return row
}

export async function loadTemplates(db) {
  await ensureMailingDefaults(db)
  return db.select().from(mailingTemplates)
}

// The brand's own template for a step, otherwise the Standaard one. { template, own }.
export function resolveTemplate(templates, brandId, step) {
  const own = templates.find((row) => row.brandId === brandId && row.step === step)
  if (own) return { template: own, own: true }
  return { template: templates.find((row) => row.brandId === null && row.step === step) ?? null, own: false }
}

// Customer link of a dealer, or null when the code cannot be decrypted.
export function dealerLink(accessCodeEncrypted) {
  const code = decryptAccessCode(accessCodeEncrypted)
  return code ? `${appBaseUrl()}/datuminplannen/${code}` : null
}

// Values for the template variables of one customer row.
export function customerTemplateValues(customer, { brandName, dealerName, link }) {
  const model = customer.model ? customer.model : customer.rdwModel ? rdwVehicleDisplay({ brand: customer.rdwBrand, model: customer.rdwModel }).model : ''
  return templateValues({
    firstName: customer.firstName,
    lastName: customer.lastName,
    licensePlate: formatLicensePlate(customer.licensePlate),
    brand: brandName,
    model,
    dealer: dealerName,
    link,
  })
}

// A customer counts as "ingepland" when the same dealer has a booking that holds a slot (te_controleren or
// goedgekeurd) with the same license plate or the same e-mail address. Rejected and cancelled bookings do
// not count. `alias` is the SQL alias of mailing_klanten in the surrounding query.
export function bookedByPlate(alias) {
  return sql.raw(`exists (select 1 from boekingen bo where bo.dealer_id = ${alias}.dealer_id
    and bo.status in ('te_controleren', 'goedgekeurd') and bo.kenteken = ${alias}.kenteken)`)
}

export function bookedByEmail(alias) {
  return sql.raw(`exists (select 1 from boekingen bo where bo.dealer_id = ${alias}.dealer_id
    and bo.status in ('te_controleren', 'goedgekeurd') and lower(bo.email) = ${alias}.email)`)
}

// Derived status of a customer, in SQL. Order matters: an unsubscribe always wins, then a booking.
export function statusSql(alias) {
  return sql`case
    when ${sql.raw(alias)}.gestopt_reden in ('afgemeld', 'klacht') then 'afgemeld'
    when ${bookedByPlate(alias)} or ${bookedByEmail(alias)} then 'ingepland'
    when ${sql.raw(alias)}.gestopt_reden = 'handmatig' then 'gestopt'
    when ${sql.raw(alias)}.gestopt_reden = 'onbruikbaar' then 'onbruikbaar'
    when ${sql.raw(alias)}.volgende_stap = 'uitnodiging' then 'wachtrij'
    when ${sql.raw(alias)}.laatste_stap is null then 'nieuw'
    when ${sql.raw(alias)}.volgende_stap is null and ${sql.raw(alias)}.laatste_stap = 'herinnering_2' then 'herinnering_2'
    when ${sql.raw(alias)}.volgende_stap is null then 'afgelopen'
    when ${sql.raw(alias)}.laatste_stap = 'uitnodiging' then 'uitnodiging'
    else 'herinnering_1'
  end`
}

export function bookedBySql(alias) {
  return sql`case when ${bookedByPlate(alias)} then 'kenteken' when ${bookedByEmail(alias)} then 'email' else null end`
}
