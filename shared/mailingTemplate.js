// Mailing templates: variables, plain text formatting and the checks that block saving or sending.
// Shared by the browser (live preview) and the server (the real mail), so both show the same thing.
//
// Formatting in plain text:
// - an empty line starts a new paragraph
// - a line that starts with "## " is a heading
// - lines that start with "• " form a bulleted list
// No HTML: everything is escaped when the mail is built.

export const TEMPLATE_VARIABLES = Object.freeze(['aanhef', 'voornaam', 'achternaam', 'naam', 'kenteken', 'merk', 'model', 'auto', 'dealer', 'link'])

export const TEMPLATE_LIMITS = Object.freeze({ subject: 200, body: 10000, buttonText: 60 })

const VARIABLE_RE = /\{\{\s*([^{}]*?)\s*\}\}/g
const BRACKET_RE = /\[[^\]\n]*\]?/g
const FIELD_LABELS = { subject: 'Onderwerp', body: 'Tekst', buttonText: 'Knoptekst' }

export function findVariables(text) {
  return [...String(text ?? '').matchAll(VARIABLE_RE)].map((match) => match[1])
}

// Problems that prevent saving: empty fields, too long, unknown or broken variables.
// Problems that prevent sending (blockers): text between square brackets, which marks a placeholder.
export function checkTemplate({ subject, body, buttonText }) {
  const errors = {}
  const blockers = []
  const fields = { subject, body, buttonText }
  for (const [field, raw] of Object.entries(fields)) {
    const value = String(raw ?? '')
    const label = FIELD_LABELS[field]
    if (value.trim() === '') {
      errors[field] = `${label} is verplicht.`
      continue
    }
    if (value.length > TEMPLATE_LIMITS[field]) {
      errors[field] = `${label} is te lang (maximaal ${TEMPLATE_LIMITS[field]} tekens).`
      continue
    }
    const unknown = findVariables(value).filter((name) => !TEMPLATE_VARIABLES.includes(name))
    if (unknown.length > 0) {
      errors[field] = `Onbekende variabele ${unknown.map((name) => `{{${name}}}`).join(', ')}. Mogelijk: ${TEMPLATE_VARIABLES.map((name) => `{{${name}}}`).join(' ')}.`
      continue
    }
    // Braces left over after removing the valid variables are a typo, such as "{{merk}" or "{merk}}".
    if (/[{}]/.test(value.replace(VARIABLE_RE, ''))) {
      errors[field] = `${label} bevat een onvolledige variabele. Schrijf variabelen als {{merk}}.`
      continue
    }
    for (const match of value.matchAll(BRACKET_RE)) {
      blockers.push({ field, text: match[0] })
    }
  }
  return { errors, blockers, ok: Object.keys(errors).length === 0, sendable: Object.keys(errors).length === 0 && blockers.length === 0 }
}

export function blockerMessage(blockers) {
  if (!blockers.length) return null
  return `Vervang eerst de tekst tussen vierkante haken: ${blockers.map((blocker) => blocker.text).join(', ')}`
}

// Values for one customer. Missing first name: the greeting becomes "klant" ("Beste klant,").
export function templateValues({ firstName, lastName, licensePlate, brand, model, dealer, link }) {
  const first = String(firstName ?? '').trim()
  const last = String(lastName ?? '').trim()
  return {
    aanhef: first || 'klant',
    voornaam: first,
    achternaam: last,
    naam: [first, last].filter(Boolean).join(' '),
    kenteken: String(licensePlate ?? ''),
    merk: String(brand ?? ''),
    model: String(model ?? ''),
    // Brand and model together ("Mercedes-Benz C 300 E"), only the brand when the model is unknown.
    auto: [String(brand ?? '').trim(), String(model ?? '').trim()].filter(Boolean).join(' '),
    dealer: String(dealer ?? ''),
    link: String(link ?? ''),
  }
}

// Fills in the variables. Values are single line text; HTML escaping happens later, per output format.
export function fillVariables(text, values) {
  return String(text ?? '').replace(VARIABLE_RE, (whole, name) => (Object.hasOwn(values, name) ? String(values[name]).replace(/[\r\n]+/g, ' ') : whole))
}

// Splits the body into blocks: { type: 'heading', text }, { type: 'paragraph', lines }, { type: 'list', items }.
export function parseBody(text) {
  const blocks = []
  let current = null
  const close = () => {
    current = null
  }
  for (const rawLine of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim()
    if (line === '') {
      close()
      continue
    }
    if (line.startsWith('## ')) {
      close()
      blocks.push({ type: 'heading', text: line.slice(3).trim() })
      continue
    }
    if (line.startsWith('• ')) {
      if (current?.type !== 'list') {
        current = { type: 'list', items: [] }
        blocks.push(current)
      }
      current.items.push(line.slice(2).trim())
      continue
    }
    if (current?.type !== 'paragraph') {
      current = { type: 'paragraph', lines: [] }
      blocks.push(current)
    }
    current.lines.push(line)
  }
  return blocks
}

// Plain text version of the blocks, for the text part of the mail.
export function blocksToText(blocks) {
  return blocks
    .map((block) => {
      if (block.type === 'heading') return block.text
      if (block.type === 'list') return block.items.map((item) => `• ${item}`).join('\n')
      return block.lines.join('\n')
    })
    .join('\n\n')
}

// The template for one customer: subject, button text and body with the variables filled in.
export function renderTemplate(template, values) {
  const body = fillVariables(template.body, values)
  return {
    subject: fillVariables(template.subject, values).replace(/\s+/g, ' ').trim(),
    buttonText: fillVariables(template.buttonText, values).replace(/\s+/g, ' ').trim(),
    body,
    blocks: parseBody(body),
  }
}
