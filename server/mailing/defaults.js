// Standaard templates (brand empty) as agreed with Oscar. The validity sentence used to be a placeholder
// between square brackets; Oscar chose to send it as it is, so it is now plain text.
import { and, eq, isNull, sql } from 'drizzle-orm'
import { mailingSettings, mailingTemplates } from '../db/schema.js'

const BUTTON = 'Plan uw training in'
const VALIDITY = 'Let op: dit aanbod is geldig tot 3 maanden na de tenaamstelling van uw {{merk}}.'
const OLD_VALIDITY = `[${VALIDITY}]`
// Earlier opening sentence of the invitation, replaced by a personal congratulation with brand and model.
const OLD_OPENING = 'U heeft gekozen voor een elektrische {{merk}}.'
const OPENING = 'Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe {{auto}}.'
// Exact text replacements in saved templates (Standaard and own brand texts). Only these sentences change.
const TEXT_UPDATES = [
  [OLD_VALIDITY, VALIDITY],
  [OLD_OPENING, OPENING],
]

export const DEFAULT_TEMPLATES = Object.freeze([
  {
    step: 'uitnodiging',
    subject: 'Uw gratis training Elektrisch Rijden voor uw {{merk}}',
    buttonText: BUTTON,
    body: `Beste {{aanhef}},

Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe {{auto}}. Weet u ook hoe u er alles uit haalt? Daarom nodigen we u graag uit voor een gratis training Elektrisch Rijden, speciaal voor nieuwe {{merk}}-rijders.

## Wat kunt u verwachten?
Tijdens de training maakt u kennis met de functies van uw {{merk}} en leert u hoe u zelfverzekerd, veilig en met plezier elektrisch rijdt. We behandelen onder andere:
• Slim en efficiënt laden
• Uw actieradius optimaal benutten
• De belangrijkste instellingen in het infotainmentsysteem
• De werking van de rijhulpsystemen
• Handige tips voor dagelijks gebruik
• Veelgestelde vragen van andere {{merk}}-rijders

## Persoonlijk en praktisch
De training duurt ongeveer 1 uur en 15 minuten en vindt plaats in uw eigen {{merk}}. U leert direct hoe u alles uit uw eigen auto haalt, afgestemd op uw rijstijl. Er is ruimte om vragen te stellen en om een korte rit te maken.

## Waarom deze training volgen?
• U raakt sneller vertrouwd met uw elektrische {{merk}}
• U rijdt efficiënter en veiliger
• U krijgt antwoord op vragen die u misschien nog niet had

## Aanmelden
U kunt zich eenvoudig aanmelden via de onderstaande knop. Daar ziet u de beschikbare data, tijden en locaties.

${VALIDITY}`,
  },
  {
    step: 'herinnering_1',
    subject: 'Herinnering: plan uw training Elektrisch Rijden voor uw {{merk}}',
    buttonText: BUTTON,
    body: `Beste {{aanhef}},

Onlangs hebben we u uitgenodigd voor een gratis training Elektrisch Rijden voor uw {{merk}}. We zien dat u zich nog niet heeft aangemeld.

De training duurt ongeveer 1 uur en 15 minuten, vindt plaats in uw eigen {{merk}} en is afgestemd op uw rijstijl. U leert onder andere slim laden, uw actieradius optimaal benutten en de belangrijkste instellingen en rijhulpsystemen gebruiken. Via de onderstaande knop kiest u eenvoudig een datum, tijd en locatie.

${VALIDITY}

Heeft u zich al aangemeld? Dan kunt u deze mail negeren.`,
  },
  {
    step: 'herinnering_2',
    subject: 'Laatste herinnering: plan uw training Elektrisch Rijden',
    buttonText: BUTTON,
    body: `Beste {{aanhef}},

Dit is de laatste herinnering voor uw gratis training Elektrisch Rijden voor uw {{merk}}. U kunt zich nog steeds aanmelden via de onderstaande knop, waar u de beschikbare data, tijden en locaties ziet.

${VALIDITY}

Na deze mail sturen we u geen herinneringen meer. Heeft u zich al aangemeld? Dan kunt u deze mail negeren.`,
  },
])

// Creates the settings row and the three Standaard templates when they are missing. Existing rows are
// only touched for the exact sentences in TEXT_UPDATES, nothing else, so it is
// safe on every request and in the seed.
export async function ensureMailingDefaults(db) {
  await db.insert(mailingSettings).values({ id: 1 }).onConflictDoNothing()
  for (const [from, to] of TEXT_UPDATES) {
    await db
      .update(mailingTemplates)
      .set({ body: sql`replace(${mailingTemplates.body}, ${from}, ${to})`, updatedAt: new Date() })
      .where(sql`position(${from} in ${mailingTemplates.body}) > 0`)
  }
  const existing = await db.select({ step: mailingTemplates.step }).from(mailingTemplates).where(isNull(mailingTemplates.brandId))
  const have = new Set(existing.map((row) => row.step))
  const missing = DEFAULT_TEMPLATES.filter((template) => !have.has(template.step))
  if (missing.length > 0) {
    await db
      .insert(mailingTemplates)
      .values(missing.map((template) => ({ brandId: null, ...template })))
      .onConflictDoNothing()
  }
  return missing.map((template) => `template ${template.step}`)
}

export async function findDefaultTemplate(db, step) {
  const [row] = await db.select().from(mailingTemplates).where(and(isNull(mailingTemplates.brandId), eq(mailingTemplates.step, step)))
  return row ?? null
}
