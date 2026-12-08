// Where mailing mails go. Only in production (VERCEL_ENV=production) do they reach customers. Everywhere
// else (preview, local, tests) they go to ADMIN_EMAIL with [TEST] in the subject, or into a file with
// MAIL_TRANSPORT=file. Test mails to Oscar himself always carry [TEST].
export const TEST_PREFIX = '[TEST] '

export function isProduction() {
  return process.env.VERCEL_ENV === 'production'
}

// Preview and production share one database. Processing the queue on a preview would mark real
// customers as mailed while their mail went to the admin address, so a preview never processes.
// Local runs use their own database (evolve_test, evolve_proef) and do process, with redirected mail.
export function processingAllowed() {
  return isProduction() || !process.env.VERCEL_ENV
}

// Returns { to, subjectPrefix, redirected } or null when there is no address to send to.
export function mailingTarget(customerEmail) {
  if (isProduction()) return { to: customerEmail, subjectPrefix: '', redirected: false }
  const admin = process.env.ADMIN_EMAIL
  return admin ? { to: admin, subjectPrefix: TEST_PREFIX, redirected: true } : null
}

export function selfTestTarget() {
  const admin = process.env.ADMIN_EMAIL
  return admin ? { to: admin, subjectPrefix: TEST_PREFIX, redirected: true } : null
}
