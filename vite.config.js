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

export default defineConfig({
  plugins: [portalFallback(), react()],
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
