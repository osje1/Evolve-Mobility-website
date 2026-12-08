import { defineConfig } from 'drizzle-kit'

// Only used to generate migration files (npx drizzle-kit generate). Migrations are applied with
// scripts/migrate.mjs, never automatically during a build.
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.js',
  out: './drizzle',
})
