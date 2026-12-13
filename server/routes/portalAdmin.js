// Dashboard API about contractors (/api/beheer/opdrachtnemers). Requires the dashboard session like every
// other /api/beheer route (enforced in server/app.js).
import { json, notFound } from '../http.js'
import { blockContractor, createInvite, listOpenInvites, revokeInvite, unblockContractor } from '../portal/auth.js'
import { getContractor, listContractors, updateContractor } from '../portal/contractors.js'
import { addLocationSchema, confirmSchema, contractorUpdateSchema, inviteSchema, planSchema, planningUpdateSchema } from '../portal/schemas.js'
import { addLocation, cancelPlanning, confirmDay, dayView, planPerson, removeLocation, updatePlanning } from '../portal/planning.js'
import { saveLocationDay } from '../services/admin/availability.js'
import { availabilitySchema } from '../services/admin/schemas.js'
import { handled, parseBody, toDate, toId } from './portalCommon.js'

const locationSettingsSchema = availabilitySchema.omit({ vestigingId: true })

const route = (method, pattern, handler) => ({ method, pattern, handler: handled(handler) })

export const portalAdminRoutes = [
  route('GET', /^\/api\/beheer\/opdrachtnemers$/, async ({ db, ctx }) =>
    json(200, { contractors: await listContractors(db), invites: await listOpenInvites(db, ctx.now()) }),
  ),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/uitnodigingen$/, async ({ db, request, ctx }) => {
    const input = await parseBody(inviteSchema, request)
    return json(201, await createInvite(db, { note: input.notitie }, ctx.now()))
  }),
  route('DELETE', /^\/api\/beheer\/opdrachtnemers\/uitnodigingen\/(\d+)$/, async ({ db, params: [id], ctx }) =>
    (await revokeInvite(db, toId(id), ctx.now())) ? json(200, { ok: true }) : notFound(),
  ),
  route('GET', /^\/api\/beheer\/opdrachtnemers\/(\d+)$/, async ({ db, params: [id] }) => {
    const contractor = await getContractor(db, toId(id))
    return contractor ? json(200, contractor) : notFound()
  }),
  route('PATCH', /^\/api\/beheer\/opdrachtnemers\/(\d+)$/, async ({ db, request, params: [id], ctx }) => {
    const contractor = await updateContractor(db, toId(id), await parseBody(contractorUpdateSchema, request), ctx.now())
    return contractor ? json(200, contractor) : notFound()
  }),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/(\d+)\/blokkeren$/, async ({ db, params: [id], ctx }) => {
    if (!(await blockContractor(db, toId(id), ctx.now()))) return notFound()
    return json(200, await getContractor(db, toId(id)))
  }),
  route('POST', /^\/api\/beheer\/opdrachtnemers\/(\d+)\/deblokkeren$/, async ({ db, params: [id], ctx }) => {
    if (!(await unblockContractor(db, toId(id), ctx.now()))) return notFound()
    return json(200, await getContractor(db, toId(id)))
  }),


  // Day view in the agenda: locations of a day, planning people, fees, confirming.
  route('GET', /^\/api\/beheer\/dag\/([^/]+)$/, async ({ db, params: [date], ctx }) => json(200, await dayView(db, toDate(date), ctx.now()))),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/locaties$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await addLocation(db, toDate(date), await parseBody(addLocationSchema, request), ctx.now())),
  ),
  route('PUT', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)$/, async ({ db, request, params: [date, locationId], ctx }) => {
    await saveLocationDay(db, toDate(date), toId(locationId), await parseBody(locationSettingsSchema, request), ctx.now())
    return json(200, await dayView(db, date, ctx.now()))
  }),
  route('DELETE', /^\/api\/beheer\/dag\/([^/]+)\/locaties\/(\d+)$/, async ({ db, params: [date, locationId], ctx }) =>
    json(200, await removeLocation(db, toDate(date), toId(locationId), ctx.now())),
  ),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/planningen$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await planPerson(db, toDate(date), await parseBody(planSchema, request), ctx.now())),
  ),
  route('POST', /^\/api\/beheer\/dag\/([^/]+)\/bevestigen$/, async ({ db, request, params: [date], ctx }) =>
    json(200, await confirmDay(db, toDate(date), await parseBody(confirmSchema, request), ctx.now())),
  ),
  route('PATCH', /^\/api\/beheer\/planningen\/(\d+)$/, async ({ db, request, params: [id], ctx }) =>
    json(200, await updatePlanning(db, toId(id), await parseBody(planningUpdateSchema, request), ctx.now())),
  ),
  route('DELETE', /^\/api\/beheer\/planningen\/(\d+)$/, async ({ db, params: [id], ctx }) => json(200, await cancelPlanning(db, toId(id), ctx.now()))),
]
