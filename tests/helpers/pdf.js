// Reads the text of a PDF made with pdf-lib (standard fonts): inflates the content streams and decodes the
// hex strings of the text operators. Enough to check what is (and what is not) in a generated PDF.
import { inflateSync } from 'node:zlib'

export function pdfText(bytes) {
  const buffer = Buffer.from(bytes)
  const parts = []
  let index = 0
  for (;;) {
    const start = buffer.indexOf('stream', index, 'latin1')
    if (start === -1) break
    let dataStart = start + 'stream'.length
    if (buffer[dataStart] === 0x0d) dataStart += 1
    if (buffer[dataStart] === 0x0a) dataStart += 1
    const end = buffer.indexOf('endstream', dataStart, 'latin1')
    if (end === -1) break
    const raw = buffer.subarray(dataStart, end)
    let content
    try {
      content = inflateSync(raw).toString('latin1')
    } catch {
      content = raw.toString('latin1')
    }
    for (const match of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) parts.push(Buffer.from(match[1], 'hex').toString('latin1'))
    index = end + 'endstream'.length
  }
  return parts.join('\n').replace(/\x80/g, '€')
}

export async function fetchPdf(app, path, cookie) {
  const response = await app(new Request(`http://localhost:5173${path}`, { headers: { host: 'localhost:5173', cookie, 'x-forwarded-for': '203.0.113.9' } }))
  return { status: response.status, headers: response.headers, bytes: new Uint8Array(await response.arrayBuffer()) }
}
