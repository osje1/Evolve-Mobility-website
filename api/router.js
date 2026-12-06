// Single Vercel function for the whole API (Vercel Hobby allows at most 12 functions per deployment).
// vercel.json rewrites /api/* to this file; the routing itself happens in server/app.js.
import { createApp } from '../server/app.js'

const app = createApp()

export const GET = app
export const POST = app
export const PUT = app
export const PATCH = app
export const DELETE = app
