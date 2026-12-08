import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.js'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'api',
          include: ['tests/api/**/*.test.js'],
          environment: 'node',
          globalSetup: ['tests/api/globalSetup.js'],
          setupFiles: ['tests/api/setup.js'],
          // All API test files share one database, so they run one after the other.
          fileParallelism: false,
          pool: 'forks',
          poolOptions: { forks: { singleFork: true } },
          testTimeout: 60000,
          hookTimeout: 120000,
        },
      },
    ],
  },
})
