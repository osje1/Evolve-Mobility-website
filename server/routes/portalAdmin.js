// Dashboard API about contractors (/api/beheer/opdrachtnemers). Requires the dashboard session like every
// other /api/beheer route (enforced in server/app.js).
import { json, notFound } from '../http.js'
import { blockContractor, createInvite, listOpenInvites, revokeInvite, unblockContractor } from '../portal/auth.js'
import { getContractor, listContractors, updateContractor } from '../portal/contractors.js'
import { contractorUpdateSchema, inviteSchema } from '../portal/schemas.js'
import { handled, parseBody, toId } from './portalCommon.js'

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
]
