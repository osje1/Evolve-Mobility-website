// Reads a customer list pasted from Excel (tab separated) or a CSV file (semicolon or comma separated).
// A header row is recognised by its column names; without one, every cell is recognised by its content:
// the cell with an @ is the e-mail address, the cell that is a license plate is the plate, the rest is
// the name. Returns raw rows; checking (errors, duplicates) happens on the server.
import { splitName } from './names.js'
import { isValidLicensePlate, normalizeLicensePlate } from './validation.js'

export const IMPORT_MAX_ROWS = 1000

const HEADER_WORDS = {
  firstName: ['voornaam', 'voornamen', 'first name', 'firstname', 'roepnaam'],
  prefix: ['tussenvoegsel', 'tussenvoegsels', 'tv'],
  lastName: ['achternaam', 'last name', 'lastname', 'surname', 'familienaam'],
  name: ['naam', 'name', 'klant', 'klantnaam', 'volledige naam', 'naam klant', 'contact', 'contactpersoon'],
  email: ['e-mail', 'email', 'e-mailadres', 'emailadres', 'mail', 'e mail', 'e-mail adres'],
  plate: ['kenteken', 'kentekens', 'license plate', 'plate', 'registration'],
}

function headerKind(cell) {
  const text = String(cell ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  for (const [kind, words] of Object.entries(HEADER_WORDS)) if (words.includes(text)) return kind
  return null
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 20).join('\n')
  if (sample.includes('\t')) return '\t'
  const semicolons = (sample.match(/;/g) ?? []).length
  const commas = (sample.match(/,/g) ?? []).length
  if (semicolons > 0 && semicolons >= commas / 2) return ';'
  // A comma is only a separator when the lines also contain an e-mail address after one;
  // "de Vries, Jan" on its own is a name.
  return commas > 0 && lines.some((line) => /,[^,]*@/.test(line) || /@[^,]*,/.test(line)) ? ',' : null
}

// Splits one line, honouring double quotes ("de Vries, Jan";jan@...).
function splitLine(line, delimiter) {
  if (!delimiter) return [line]
  const cells = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && cell.trim() === '') quoted = true
    else if (char === delimiter) {
      cells.push(cell)
      cell = ''
    } else cell += char
  }
  cells.push(cell)
  return cells.map((value) => value.replace(/\s+/g, ' ').trim())
}

const looksLikeEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const looksLikePlate = (value) => /^[A-Za-z0-9 -]{6,10}$/.test(value) && isValidLicensePlate(normalizeLicensePlate(value))

function fromCells(cells, columns) {
  if (columns) {
    const get = (kind) => (columns[kind] === undefined ? '' : (cells[columns[kind]] ?? ''))
    const first = get('firstName')
    const last = [get('prefix'), get('lastName')].filter(Boolean).join(' ')
    const split = first || last ? { firstName: first || null, lastName: last || null, uncertain: !first } : splitName(get('name'))
    return { name: get('name') || [first, last].filter(Boolean).join(' '), ...split, email: get('email'), plate: get('plate') }
  }
  // Without a header: recognise the cells by their content. Several cells with text are one name.
  let email = ''
  let plate = ''
  const nameParts = []
  for (const cell of cells) {
    if (!cell) continue
    if (!email && looksLikeEmail(cell)) email = cell
    else if (!plate && looksLikePlate(cell)) plate = cell
    else if (cell.includes('@')) email ||= cell
    else nameParts.push(cell)
  }
  const name = nameParts.join(' ')
  return { name, ...splitName(name), email, plate }
}

// Returns { rows: [{ line, name, firstName, lastName, uncertain, email, plate }], header: boolean, tooMany }.
export function parseImportText(text) {
  const lines = String(text ?? '')
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  const filled = lines.map((line, index) => ({ line: index + 1, text: line })).filter((entry) => entry.text.trim() !== '')
  if (filled.length === 0) return { rows: [], header: false, tooMany: false }
  const delimiter = detectDelimiter(filled.map((entry) => entry.text))
  const first = splitLine(filled[0].text, delimiter)
  const kinds = first.map(headerKind)
  const recognised = kinds.filter(Boolean)
  let columns = null
  let body = filled
  if (recognised.length >= 2 || (recognised.length === 1 && first.length === 1)) {
    columns = {}
    kinds.forEach((kind, index) => {
      if (kind && columns[kind] === undefined) columns[kind] = index
    })
    body = filled.slice(1)
  }
  const tooMany = body.length > IMPORT_MAX_ROWS
  const rows = body.slice(0, IMPORT_MAX_ROWS).map((entry) => ({ line: entry.line, ...fromCells(splitLine(entry.text, delimiter), columns) }))
  return { rows, header: Boolean(columns), tooMany }
}
