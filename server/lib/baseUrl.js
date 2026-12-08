// Base address used in links in e-mails. Never derived from request headers (host header injection).
export function appBaseUrl() {
  const env = process.env
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`
  if (env.APP_BASE_URL) return env.APP_BASE_URL.replace(/\/+$/, '')
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
  throw new Error('APP_BASE_URL is not set')
}
