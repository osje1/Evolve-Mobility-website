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
