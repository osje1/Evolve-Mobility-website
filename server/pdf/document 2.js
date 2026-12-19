// Small layout helper on top of pdf-lib for the A4 lists (fees, presence): logo and title block on the
// first page, a table that continues on new pages with its header repeated, and page numbers.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { LOGO_HEIGHT, LOGO_PNG_BASE64, LOGO_WIDTH } from './logo.js'

const A4 = [595.28, 841.89]
const MARGIN = 48
const INK = rgb(0.04, 0.043, 0.055)
const MUTED = rgb(0.38, 0.4, 0.44)
const LINE = rgb(0.86, 0.87, 0.89)
const ACCENT = rgb(0.949, 0.38, 0.102)

// Letters that do not split into a base letter and an accent.
const LOOKALIKE = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', ı: 'i', Ħ: 'H', ħ: 'h', Ŧ: 'T', ŧ: 't' }

// The standard PDF fonts only know the Western European characters. Anything else is written without
// its accent (or as "?"), so a name never makes the PDF fail.
export function safeText(font, value) {
  // Non-breaking spaces (as in "€ 320,00" from Intl) are drawn without width by the standard fonts.
  const text = String(value ?? '').replace(/[\u00a0\u202f]/g, ' ')
  let out = ''
  for (const char of text) {
    if (canEncode(font, char)) out += char
    else {
      const plain = (LOOKALIKE[char] ?? char).normalize('NFD').replace(/[̀-ͯ]/g, '')
      out += plain && [...plain].every((part) => canEncode(font, part)) ? plain : '?'
    }
  }
  return out
}

function canEncode(font, char) {
  if (char === '\n' || char === '\t') return false
  try {
    font.encodeText(char)
    return true
  } catch {
    return false
  }
}

// Cuts text to the width, ending with "..." when it was too long.
function fit(font, size, text, width) {
  if (font.widthOfTextAtSize(text, size) <= width) return text
  let cut = text
  while (cut.length > 1 && font.widthOfTextAtSize(`${cut}...`, size) > width) cut = cut.slice(0, -1)
  return `${cut}...`
}

export async function createListDocument({ title, lines = [], author = 'Evolve Mobility', landscape = false }) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  pdf.setAuthor(author)
  pdf.setCreator(author)
  pdf.setProducer(author)
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'))
  const size = landscape ? [A4[1], A4[0]] : A4
  const [width, height] = size
  const contentWidth = width - 2 * MARGIN

  let page = pdf.addPage(size)
  let y = height - MARGIN
  const logoWidth = 170
  const logoHeight = (LOGO_HEIGHT / LOGO_WIDTH) * logoWidth
  page.drawImage(logo, { x: MARGIN, y: y - logoHeight, width: logoWidth, height: logoHeight })
  y -= logoHeight + 28
  page.drawText(safeText(bold, title), { x: MARGIN, y, size: 18, font: bold, color: INK })
  y -= 22
  for (const line of lines) {
    page.drawText(safeText(regular, line), { x: MARGIN, y, size: 10.5, font: regular, color: MUTED })
    y -= 15
  }
  y -= 14

  function newPage() {
    page = pdf.addPage(size)
    y = height - MARGIN
  }

  // columns: [{ label, width (share of the content width), align: 'left' | 'right', draw? }]
  // rows: arrays of strings, or of { text, bold } per cell. A column with draw(page, box, row) draws itself,
  // unless draw returns false.
  function table(columns, rows, { rowHeight = 22, footer } = {}) {
    const total = columns.reduce((sum, column) => sum + column.width, 0)
    const widths = columns.map((column) => (column.width / total) * contentWidth)
    const xs = widths.map((_, index) => MARGIN + widths.slice(0, index).reduce((sum, value) => sum + value, 0))
    const cellText = (index, value, font, size, color, baseline) => {
      const text = fit(font, size, safeText(font, value), widths[index] - 8)
      const textWidth = font.widthOfTextAtSize(text, size)
      const x = columns[index].align === 'right' ? xs[index] + widths[index] - 4 - textWidth : xs[index] + 4
      page.drawText(text, { x, y: baseline, size, font, color })
    }
    const header = () => {
      columns.forEach((column, index) => cellText(index, column.label, bold, 9, MUTED, y - 12))
      y -= 18
      page.drawLine({ start: { x: MARGIN, y }, end: { x: width - MARGIN, y }, thickness: 1, color: INK })
    }
    header()
    for (const row of rows) {
      const heightOfRow = typeof rowHeight === 'function' ? rowHeight(row) : rowHeight
      if (y - heightOfRow < MARGIN + 30) {
        newPage()
        header()
      }
      columns.forEach((column, index) => {
        // A draw function that returns false falls back to the text of the cell.
        if (column.draw && column.draw(page, { x: xs[index] + 4, y: y - heightOfRow + 3, width: widths[index] - 8, height: heightOfRow - 6 }, row) !== false) return
        const cell = row.cells[index]
        const rich = typeof cell === 'object' && cell !== null
        cellText(index, rich ? cell.text : cell, rich && cell.bold ? bold : regular, 10, INK, y - Math.min(heightOfRow, 22) + 8)
      })
      y -= heightOfRow
      page.drawLine({ start: { x: MARGIN, y }, end: { x: width - MARGIN, y }, thickness: 0.5, color: LINE })
    }
    if (footer) {
      if (y - 26 < MARGIN + 30) newPage()
      y -= 4
      page.drawLine({ start: { x: MARGIN, y }, end: { x: width - MARGIN, y }, thickness: 1, color: INK })
      // A single text runs over the whole width; an array follows the columns.
      if (typeof footer === 'string') page.drawText(safeText(bold, footer), { x: MARGIN + 4, y: y - 16, size: 10.5, font: bold, color: INK })
      else footer.forEach((value, index) => value && cellText(index, value, bold, 10.5, INK, y - 16))
      y -= 26
    }
  }

  function note(text) {
    if (y - 20 < MARGIN + 30) newPage()
    y -= 8
    page.drawText(safeText(regular, text), { x: MARGIN, y: y - 10, size: 9.5, font: regular, color: MUTED })
    y -= 18
  }

  async function finish(generatedOn) {
    const pages = pdf.getPages()
    pages.forEach((item, index) => {
      const label = `Pagina ${index + 1} van ${pages.length}`
      item.drawText(label, { x: width - MARGIN - regular.widthOfTextAtSize(label, 8.5), y: MARGIN / 2, size: 8.5, font: regular, color: MUTED })
      if (generatedOn) item.drawText(safeText(regular, generatedOn), { x: MARGIN, y: MARGIN / 2, size: 8.5, font: regular, color: MUTED })
      item.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: ACCENT })
    })
    return pdf.save()
  }

  return { pdf, table, note, finish, fonts: { regular, bold } }
}
