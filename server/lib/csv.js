// CSV for Dutch Excel: semicolon separated, UTF-8 with BOM, CRLF line endings.
// Cells that start with = + - @ or a control character get a leading apostrophe, so a spreadsheet never
// interprets customer input as a formula (CSV injection).

function cell(value) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[";\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`
  return text
}

export function toCsv(headers, rows) {
  const lines = [headers.map(cell).join(';'), ...rows.map((row) => row.map(cell).join(';'))]
  return `﻿${lines.join('\r\n')}\r\n`
}
