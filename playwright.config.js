import { defineConfig } from '@playwright/test'

const API_PORT = '3101'
const WEB_PORT = '5174'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  // One shared test database: tests run one after another and each starts from an empty database.
  workers: 1,
  fullyParallel: false,
  timeout: 60000,
  expect: { timeout: 10000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
  },
  projects: [
    {
      name: 'mobiel',
      use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
    // The trainer portal also on an iPhone sized WebKit (Safari engine) and a tablet.
    {
      name: 'portal-iphone',
      testMatch: /portal-.*\.spec\.js/,
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'portal-tablet',
      testMatch: /portal-.*\.spec\.js/,
      use: { browserName: 'chromium', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
  ],
  webServer: [
    {
      command: 'node scripts/dev-api.mjs --test',
      url: `http://localhost:${API_PORT}/api/gezondheid`,
      env: { API_PORT, MAIL_OUTBOX_DIR: '.mail-outbox/e2e', APP_BASE_URL: `http://localhost:${WEB_PORT}` },
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PORT },
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
})
