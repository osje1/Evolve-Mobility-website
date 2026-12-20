// Runs after `vite build` and the SSR build of src/entry-server.jsx. Writes every site page as real HTML
// (text, title, description, canonical, Open Graph) into dist, so search engines and link previews do not
// depend on JavaScript. dist/app.html is the empty app for everything else (booking, dashboard, unknown
// addresses) and is marked noindex; vercel.json points those addresses to it.
import { readFile, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SEO_PAGES, canonicalUrl } from '../src/seo/pages.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const ssrDir = path.join(root, 'dist-ssr')

const escapeAttr = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const escapeText = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// Replaces exactly one occurrence; a template that changed shape stops the build instead of producing
// pages with wrong data.
function replaceOnce(html, pattern, replacement, label) {
  const matches = html.match(new RegExp(pattern.source, 'g')) ?? []
  if (matches.length !== 1) throw new Error(`prerender: expected one ${label} in dist/index.html, found ${matches.length}`)
  return html.replace(pattern, replacement)
}

function withHead(template, pagePath) {
  const { title, description } = SEO_PAGES[pagePath]
  const url = canonicalUrl(pagePath)
  let html = template
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeText(title)}</title>`, 'title')
  html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeAttr(description)}" />`, 'description')
  html = replaceOnce(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, 'canonical')
  html = replaceOnce(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`, 'og:url')
  html = replaceOnce(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeAttr(title)}" />`, 'og:title')
  html = replaceOnce(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${escapeAttr(description)}" />`, 'og:description')
  html = replaceOnce(html, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${escapeAttr(title)}" />`, 'twitter:title')
  html = replaceOnce(html, /<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${escapeAttr(description)}" />`, 'twitter:description')
  return html
}

const template = await readFile(path.join(dist, 'index.html'), 'utf8')
replaceOnce(template, /<div id="root"><\/div>/, '', 'empty root')

// The empty app: same scripts and styles, not for search engines.
let shell = replaceOnce(template, /<meta name="viewport"[^>]*\/>/, (tag) => `${tag}\n    <meta name="robots" content="noindex" />`, 'viewport')
// No canonical to the home page here: these addresses are not the home page and are not for search engines.
shell = replaceOnce(shell, /\s*<link rel="canonical" href="[^"]*" \/>/, '', 'canonical')
await writeFile(path.join(dist, 'app.html'), shell)

const { render } = await import(pathToFileURL(path.join(ssrDir, 'entry-server.js')).href)
for (const pagePath of Object.keys(SEO_PAGES)) {
  const body = await render(pagePath)
  if (!body || body.length < 500) throw new Error(`prerender: ${pagePath} rendered almost nothing`)
  const html = withHead(template, pagePath).replace('<div id="root"></div>', `<div id="root">${body}</div>`)
  const file = pagePath === '/' ? 'index.html' : `${pagePath.slice(1)}.html`
  await writeFile(path.join(dist, file), html)
  console.log(`prerender: ${pagePath} -> dist/${file} (${Math.round(html.length / 1024)} kB)`)
}
await rm(ssrDir, { recursive: true, force: true })
