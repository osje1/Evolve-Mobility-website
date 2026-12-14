// DEMO ONLY (remove before going live). The normal Vite config plus permission for the temporary
// Cloudflare tunnel address, so the production build of the demo can be opened on a phone over https.
// Usage: see scripts/demo/telefoon.sh
import base from '../../vite.config.js'

export default {
  ...base,
  preview: { ...base.preview, port: 4173, strictPort: true, allowedHosts: ['.trycloudflare.com'] },
}
