import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The trainer portal is a separate page (portal/index.html) with its own scripts, manifest and service
// worker. Every /portal address without a file extension is served that page, in development and preview,
// as vercel.json does in production.
function portalFallback() {
  const rewrite = (req, _res, next) => {
    const path = (req.url ?? '').split('?')[0]
    if ((path === '/portal' || path.startsWith('/portal/')) && !/\.[a-z0-9]+$/i.test(path)) req.url = '/portal/index.html'
    next()
  }
  return {
    name: 'portal-fallback',
    // Block bodies on purpose: a returned function would be run as a hook after Vite's own middleware.
    configureServer(server) {
      server.middlewares.use(rewrite)
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite)
    },
  }
}

// Builds /portal-sw.js from src/portal/sw-template.js with the version and every file the portal needs:
// the page, all its scripts (also the ones loaded later), styles, fonts, manifest and icons. Only for the
// production build; during development there is no service worker.
function portalServiceWorker() {
  return {
    name: 'portal-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find((item) => item.type === 'chunk' && item.isEntry && item.name === 'portal')
      if (!entry) return
      // Of the fonts only the Latin subsets in woff2: what a phone in the Netherlands actually loads.
      const wantedAsset = (name) => !/\.(woff2?|ttf)$/.test(name) || (name.endsWith('.woff2') && /-latin(-ext)?-\d/.test(name))
      const files = new Set()
      const visit = (fileName) => {
        const chunk = bundle[fileName]
        if (!chunk || files.has(`/${fileName}`)) return
        files.add(`/${fileName}`)
        if (chunk.type !== 'chunk') return
        for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(`/${css}`)
        for (const asset of chunk.viteMetadata?.importedAssets ?? []) if (wantedAsset(asset)) files.add(`/${asset}`)
        for (const next of [...chunk.imports, ...chunk.dynamicImports]) visit(next)
      }
      visit(entry.fileName)
      const icons = readdirSync(fileURLToPath(new URL('./public/portal/icons', import.meta.url)))
        .filter((name) => !name.startsWith('splash-'))
        .map((name) => `/portal/icons/${name}`)
      const precache = ['/portal/index.html', '/portal/manifest.webmanifest', ...icons, ...[...files].sort()]
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12)
      const template = readFileSync(fileURLToPath(new URL('./src/portal/sw-template.js', import.meta.url)), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'portal-sw.js',
        source: template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(precache, null, 2)),
      })
    },
  }
}

export default defineConfig({
  plugins: [portalFallback(), portalServiceWorker(), react()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        portal: fileURLToPath(new URL('./portal/index.html', import.meta.url)),
      },
    },
  },
  server: {
    host: true,
    // The booking system API runs separately in development (npm run dev:api).
    // changeOrigin stays false so the Host header reaches the API unchanged, as on Vercel; the dashboard
    // API compares it with the Origin header.
    proxy: {
      '/api': { target: `http://localhost:${process.env.API_PORT ?? 3001}`, changeOrigin: false },
    },
  },
})
