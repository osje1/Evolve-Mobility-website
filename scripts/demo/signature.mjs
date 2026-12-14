// DEMO ONLY (remove before going live). Draws a fictive handwritten-looking signature as a real PNG
// (600 by 200 pixels, transparent background), like the signature pad in the portal makes.
import { crc32, deflateSync } from 'node:zlib'

const WIDTH = 600
const HEIGHT = 200

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

function encodePng(pixels) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(WIDTH, 0)
  header.writeUInt32BE(HEIGHT, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const rows = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT)
  for (let y = 0; y < HEIGHT; y++) pixels.copy(rows, y * (WIDTH * 4 + 1) + 1, y * WIDTH * 4, (y + 1) * WIDTH * 4)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

function dot(pixels, cx, cy, radius) {
  for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
    for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
      if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue
      const coverage = Math.max(0, Math.min(1, radius + 0.5 - Math.hypot(x - cx, y - cy)))
      if (coverage === 0) continue
      const index = (y * WIDTH + x) * 4
      // Ink colour of the site (ink-950), alpha as coverage.
      pixels[index] = 10
      pixels[index + 1] = 11
      pixels[index + 2] = 14
      pixels[index + 3] = Math.max(pixels[index + 3], Math.round(coverage * 255))
    }
  }
}

// seed: any number; the same seed gives the same signature.
export function signaturePng(seed) {
  let state = seed * 9301 + 49297
  const random = () => {
    state = (state * 9301 + 49297) % 233280
    return state / 233280
  }
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)
  const loops = 4 + Math.floor(random() * 3)
  let previous = null
  for (let step = 0; step <= 400; step++) {
    const t = step / 400
    const x = 50 + t * 480
    const y = 105 + Math.sin(t * Math.PI * loops + random() * 0.15) * (35 + 15 * random()) * (1 - t * 0.5) + Math.cos(t * Math.PI * 2) * 12
    if (previous) {
      const distance = Math.hypot(x - previous.x, y - previous.y)
      for (let i = 0; i <= distance; i += 0.5) dot(pixels, previous.x + ((x - previous.x) * i) / distance, previous.y + ((y - previous.y) * i) / distance, 2.2)
    }
    previous = { x, y }
  }
  // An underline.
  for (let x = 70; x < 500; x += 0.5) dot(pixels, x, 170 + Math.sin(x / 60) * 3, 1.6)
  return `data:image/png;base64,${encodePng(pixels).toString('base64')}`
}
