// Generates the app icons and iPhone/iPad start screens of the trainer portal (Evolve Trainer) from the
// logo: the E with the underline, in the accent colour #F2611A on the dark base. Run: node scripts/portal-icons.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const OUT = 'public/portal/icons'
const BACKGROUND = '#0A0B0E'
const ACCENT = '#F2611A'
// Part of the logo (1752 x 257 px) with the E and the underline below it, cut to the width of the E.
const CROP = { x: 110, y: 33, width: 117, height: 197 }

// iPhone and iPad start screens: [css width, css height, pixel ratio]
const SPLASH = [
  [375, 667, 2],
  [414, 896, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [414, 896, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
  [402, 874, 3],
  [768, 1024, 2],
  [810, 1080, 2],
  [820, 1180, 2],
  [834, 1194, 2],
  [1024, 1366, 2],
]

function html(logo, { width, height, glyph }) {
  const scale = glyph / CROP.height
  return `<!doctype html><html><body style="margin:0">
  <div style="width:${width}px;height:${height}px;background:${BACKGROUND};display:grid;place-items:center">
    <div style="width:${CROP.width * scale}px;height:${glyph}px;background:${ACCENT};
      -webkit-mask-image:url(${logo});mask-image:url(${logo});
      -webkit-mask-size:${1752 * scale}px ${257 * scale}px;mask-size:${1752 * scale}px ${257 * scale}px;
      -webkit-mask-position:${-CROP.x * scale}px ${-CROP.y * scale}px;mask-position:${-CROP.x * scale}px ${-CROP.y * scale}px;
      -webkit-mask-repeat:no-repeat;mask-repeat:no-repeat"></div>
  </div></body></html>`
}

async function render(page, logo, path, width, height, glyph) {
  await page.setViewportSize({ width, height })
  await page.setContent(html(logo, { width, height, glyph }))
  await page.screenshot({ path, clip: { x: 0, y: 0, width, height }, omitBackground: false })
}

const logo = `data:image/png;base64,${(await readFile('src/assets/evolve-mobility-logo.png')).toString('base64')}`
await mkdir(OUT, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage()

// Regular icons: the mark fills about 62% of the square. Maskable: within the 80% safe zone (about 48%).
await render(page, logo, `${OUT}/icon-192.png`, 192, 192, 120)
await render(page, logo, `${OUT}/icon-512.png`, 512, 512, 318)
await render(page, logo, `${OUT}/maskable-512.png`, 512, 512, 246)
await render(page, logo, `${OUT}/apple-touch-icon.png`, 180, 180, 108)
await render(page, logo, `${OUT}/favicon-32.png`, 32, 32, 22)

for (const [width, height, ratio] of SPLASH) {
  const context = await browser.newContext({ deviceScaleFactor: ratio })
  const splash = await context.newPage()
  await render(splash, logo, `${OUT}/splash-${width}x${height}@${ratio}x.png`, width, height, Math.round(width * 0.22))
  await context.close()
}
await browser.close()

// Link tags for portal/index.html (portrait only).
for (const [width, height, ratio] of SPLASH) {
  console.log(
    `<link rel="apple-touch-startup-image" media="(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)" href="/portal/icons/splash-${width}x${height}@${ratio}x.png" />`,
  )
}
