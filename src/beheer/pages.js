// The dashboard pages, each in its own chunk. The same loaders are used to render a page (lazy) and to
// fetch its code ahead of time (prefetchPages), so switching tabs does not wait for code.
export const pageLoaders = {
  home: () => import('./HomePage.jsx'),
  review: () => import('./ReviewPage.jsx'),
  agenda: () => import('./AgendaPage.jsx'),
  bookings: () => import('./BookingsPage.jsx'),
  bookingDetail: () => import('./BookingDetailPage.jsx'),
  dayPlan: () => import('./DayPlanPage.jsx'),
  dayView: () => import('./DayViewPage.jsx'),
  fees: () => import('./FeesPage.jsx'),
  presence: () => import('./PresenceReportPage.jsx'),
  dealers: () => import('./DealersPage.jsx'),
  mailing: () => import('./mailing/MailingPage.jsx'),
  cleanup: () => import('./CleanupPage.jsx'),
  security: () => import('./SecurityPage.jsx'),
  contractors: () => import('./ContractorsPage.jsx'),
}

// Navigation path to the loader of its page.
export const NAV_PAGES = {
  '/beheer': 'home',
  '/beheer/agenda': 'agenda',
  '/beheer/boekingen': 'bookings',
  '/beheer/dealers': 'dealers',
  '/beheer/opdrachtnemers': 'contractors',
  '/beheer/presentie': 'presence',
  '/beheer/mailing': 'mailing',
  '/beheer/opruimen': 'cleanup',
  '/beheer/beveiliging': 'security',
}

export function prefetchPage(name) {
  pageLoaders[name]?.().catch(() => {})
}

// Loads the code of every page when the browser has nothing else to do.
export function prefetchPages(names = Object.keys(pageLoaders)) {
  const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 300))
  idle(() => names.forEach(prefetchPage))
}
