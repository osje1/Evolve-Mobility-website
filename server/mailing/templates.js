// Mailing templates in the dashboard: the matrix (brands by steps), saving, resetting to Standaard,
// a preview with real or example values and a test mail to the admin address.
import { and, asc, eq, isNull } from 'drizzle-orm'
import { brands, dealers, mailingCustomers, mailingTemplates } from '../db/schema.js'
import { sendMail } from '../mail/mailer.js'
import { MAILING_FROM, MAILING_REPLY_TO, MAILING_STEPS } from '../../shared/config.js'
import { blockerMessage, checkTemplate, renderTemplate, templateValues } from '../../shared/mailingTemplate.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { customerTemplateValues, dealerLink, loadTemplates, MailingError, resolveTemplate } from './common.js'
import { emailHash } from './crypto.js'
import { selfTestTarget } from './delivery.js'
import { buildMailingMail, unsubscribeUrls } from './render.js'

function toTemplate(row) {
  return { id: row.id, brandId: row.brandId, step: row.step, subject: row.subject, body: row.body, buttonText: row.buttonText, updatedAt: row.updatedAt }
}

// Matrix: one row per active brand plus Standaard; per step the brand's own template or "Standaard".
export async function templateMatrix(db) {
  const templates = await loadTemplates(db)
  const brandRows = await db.select({ id: brands.id, name: brands.name }).from(brands).where(eq(brands.active, true)).orderBy(asc(brands.name))
  const check = (template) => {
    const result = checkTemplate(template)
    return { ok: result.ok, sendable: result.sendable, blockers: result.blockers, blockerMessage: blockerMessage(result.blockers) }
  }
  const standard = MAILING_STEPS.map((step) => {
    const template = templates.find((row) => row.brandId === null && row.step === step)
    return { step, template: toTemplate(template), check: check(template) }
  })
  const rows = brandRows.map((brand) => ({
    brand,
    cells: MAILING_STEPS.map((step) => {
      const own = templates.find((row) => row.brandId === brand.id && row.step === step)
      const effective = own ?? templates.find((row) => row.brandId === null && row.step === step)
      return { step, own: Boolean(own), template: own ? toTemplate(own) : null, check: check(effective) }
    }),
  }))
  return { standard, rows }
}

export async function getTemplate(db, brandId, step) {
  const templates = await loadTemplates(db)
  const { template, own } = resolveTemplate(templates, brandId, step)
  return { template: toTemplate(template), own, brandId, step }
}

// Saves the template of a brand (or Standaard when brandId is null). Unknown variables are refused.
export async function saveTemplate(db, brandId, step, input, now) {
  const result = checkTemplate(input)
  if (!result.ok) throw new MailingError(422, 'validation', 'Controleer de gemarkeerde velden.', { fields: result.errors })
  if (brandId !== null) {
    const [brand] = await db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId))
    if (!brand) throw new MailingError(404, 'not_found', 'Merk niet gevonden.')
  }
  const values = { subject: input.subject, body: input.body, buttonText: input.buttonText, updatedAt: now }
  const where = and(brandId === null ? isNull(mailingTemplates.brandId) : eq(mailingTemplates.brandId, brandId), eq(mailingTemplates.step, step))
  const updated = await db.update(mailingTemplates).set(values).where(where).returning()
  const row = updated[0] ?? (await db.insert(mailingTemplates).values({ brandId, step, ...values }).returning())[0]
  return { template: toTemplate(row), own: brandId !== null, check: { ...result, blockerMessage: blockerMessage(result.blockers) } }
}

// Removes a brand's own template, so Standaard applies again.
export async function resetTemplate(db, brandId, step) {
  if (brandId === null) throw new MailingError(422, 'validation', 'De Standaard template kan niet worden teruggezet.')
  await db.delete(mailingTemplates).where(and(eq(mailingTemplates.brandId, brandId), eq(mailingTemplates.step, step)))
  return getTemplate(db, brandId, step)
}

// Example values: the first customer of this brand when there is one, otherwise fictitious ones.
async function exampleValues(db, brandId) {
  const [customer] = await db
    .select({ customer: mailingCustomers, brandName: brands.name, dealerName: dealers.name, code: dealers.accessCodeEncrypted })
    .from(mailingCustomers)
    .innerJoin(brands, eq(brands.id, mailingCustomers.brandId))
    .innerJoin(dealers, eq(dealers.id, mailingCustomers.dealerId))
    .where(brandId === null ? isNull(mailingCustomers.deletedAt) : and(eq(mailingCustomers.brandId, brandId), isNull(mailingCustomers.deletedAt)))
    .orderBy(asc(mailingCustomers.id))
    .limit(1)
  if (customer) {
    const link = dealerLink(customer.code) ?? `${appBaseUrl()}/datuminplannen/voorbeeld`
    return {
      values: customerTemplateValues(customer.customer, { brandName: customer.brandName, dealerName: customer.dealerName, link }),
      dealerName: customer.dealerName,
      example: false,
    }
  }
  const [brand] = brandId === null ? [] : await db.select({ name: brands.name }).from(brands).where(eq(brands.id, brandId))
  return {
    values: templateValues({
      firstName: 'Jan',
      lastName: 'de Vries',
      licensePlate: 'AB-123-C',
      brand: brand?.name ?? 'Cupra',
      // The example model only fits the example brand.
      model: brand ? '' : 'Born',
      dealer: 'Voorbeelddealer',
      link: `${appBaseUrl()}/datuminplannen/voorbeeld`,
    }),
    dealerName: 'Voorbeelddealer',
    example: true,
  }
}

export async function previewValues(db, brandId) {
  return exampleValues(db, brandId)
}

// Test mail of a (possibly unsaved) template to the admin address, always with [TEST] in the subject.
export async function sendTemplateTest(db, brandId, input) {
  const result = checkTemplate(input)
  if (!result.ok) throw new MailingError(422, 'validation', 'Controleer de gemarkeerde velden.', { fields: result.errors })
  const target = selfTestTarget()
  if (!target) throw new MailingError(503, 'admin_email_not_set', 'Er is geen beheeradres ingesteld (ADMIN_EMAIL).')
  const { values, dealerName } = await exampleValues(db, brandId)
  const rendered = renderTemplate(input, values)
  const mail = buildMailingMail(
    { subject: rendered.subject, body: rendered.body, buttonText: rendered.buttonText, link: values.link },
    { dealerName, unsubscribe: unsubscribeUrls(emailHash(target.to.toLowerCase())) },
  )
  const sent = await sendMail({ ...mail, to: target.to, subject: `${target.subjectPrefix}${mail.subject}`, from: MAILING_FROM, replyTo: MAILING_REPLY_TO })
  if (!sent.ok) throw new MailingError(502, 'mail_failed', 'De testmail kon niet worden verstuurd. Probeer het later opnieuw.')
  return { ok: true, to: target.to }
}
