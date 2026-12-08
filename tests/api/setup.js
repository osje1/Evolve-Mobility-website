import { useTestDatabase } from '../../scripts/env.mjs'

useTestDatabase()
process.env.MAIL_TRANSPORT = 'memory'
process.env.APP_BASE_URL = 'http://localhost:5173'
process.env.ADMIN_EMAIL = 'info@evolvemobility.nl'
process.env.VEHICLE_LOOKUP = 'fake'
