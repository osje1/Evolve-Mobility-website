import { resetTestDatabase } from '../../scripts/test-db.mjs'

// Fresh, migrated test database before every API test run.
export default async function setup() {
  await resetTestDatabase()
}
