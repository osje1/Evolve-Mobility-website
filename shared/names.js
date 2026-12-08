// Splits a full name from a dealer list into first and last name. Dutch names first:
// - "de Vries, Jan" becomes Jan / de Vries
// - "Jan de Vries" and "Jan Peter van der Berg" split at the first prefix (de, van, van der, ...)
// - without a prefix the last word is the last name: "Jan Peter Jansen" becomes Jan Peter / Jansen
// - initials ("J. de Vries", "J.P. Jansen") and a single word give no first name: the greeting becomes "klant"
// `uncertain` marks names worth a look in the preview.

const PREFIXES = new Set(['van', 'de', 'der', 'den', 'het', 'ter', 'ten', 'te', 'in', "'t", 't', 'op', 'uit', 'la', 'le', 'du', 'di', 'da', 'del', 'des', 'von', 'vd', 'v.d.', 'v/d', 'el', 'al', 'bin'])

const cleanName = (value) =>
  String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function isInitials(word) {
  return /^([A-Za-zÀ-ÿ]\.)+[A-Za-zÀ-ÿ]?\.?$/.test(word)
}

// Lists in capitals ("JAN DE VRIES") become "Jan de Vries"; mixed case is kept as written.
function fixCapitals(name) {
  if (!/[A-ZÀ-Þ]/.test(name) || name !== name.toUpperCase()) return name
  return name
    .toLowerCase()
    .split(' ')
    .map((word) => (PREFIXES.has(word) ? word : word.replace(/(^|[-'])(\p{L})/gu, (all, sep, letter) => sep + letter.toUpperCase())))
    .join(' ')
}

export function splitName(value) {
  const name = fixCapitals(cleanName(value))
  if (!name) return { firstName: null, lastName: null, uncertain: true }

  const comma = name.indexOf(',')
  if (comma > 0) {
    // Each side on its own, so "JANSEN, Piet" (surname in capitals, common in dealer exports) becomes "Jansen".
    const last = fixCapitals(cleanName(name.slice(0, comma)))
    const first = fixCapitals(cleanName(name.slice(comma + 1)))
    // "Vries, Jan de" keeps the prefix with the last name.
    const words = first.split(' ')
    const trailing = []
    while (words.length > 1 && PREFIXES.has(words.at(-1).toLowerCase())) trailing.unshift(words.pop())
    const firstName = words.join(' ')
    const lastName = cleanName([...trailing, last].join(' '))
    if (!firstName || firstName.split(' ').every(isInitials)) return { firstName: null, lastName: cleanName(`${firstName} ${lastName}`), uncertain: true }
    return { firstName, lastName, uncertain: false }
  }

  const words = name.split(' ')
  if (words.length === 1) return { firstName: null, lastName: name, uncertain: true }
  if (isInitials(words[0]) || PREFIXES.has(words[0].toLowerCase())) return { firstName: null, lastName: name, uncertain: true }

  const prefixAt = words.findIndex((word, index) => index > 0 && PREFIXES.has(word.toLowerCase()))
  if (prefixAt > 0 && prefixAt < words.length - 1) {
    return { firstName: words.slice(0, prefixAt).join(' '), lastName: words.slice(prefixAt).join(' '), uncertain: false }
  }
  return { firstName: words.slice(0, -1).join(' '), lastName: words.at(-1), uncertain: words.length > 2 }
}
