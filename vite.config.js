import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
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
