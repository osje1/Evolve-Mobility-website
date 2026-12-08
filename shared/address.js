// Street and house number are stored together ("Laan 5a"); the dashboard edits them separately.

export function splitStreet(value) {
  const text = String(value ?? '').trim()
  const match = /^(.*\S)\s+(\d{1,5})\s*([A-Za-z0-9]{0,4})$/.exec(text)
  if (!match) return { street: text, number: '', suffix: '' }
  return { street: match[1], number: match[2], suffix: match[3] }
}

export function joinStreet(street, number, suffix = '') {
  return [String(street ?? '').trim(), `${String(number ?? '').trim()}${String(suffix ?? '').trim()}`].filter(Boolean).join(' ')
}
