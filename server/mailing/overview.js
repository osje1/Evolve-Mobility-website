// Figures for the Mailing tabs: the light status for the top of every tab, the choices for the filters,
// and the Overzicht with counts per status and the key figures. Each in as few queries as possible.
import { asc, eq, sql } from 'drizzle-orm'
import { brands, dealerBrands, dealers } from '../db/schema.js'
import { MAILING_STATUS_LABELS, SENT_MAIL_RETENTION_MONTHS } from '../../shared/config.js'
import { todayInAmsterdam } from '../../shared/time.js'
import { loadSettings, statusSql } from './common.js'
import { isProduction, processingAllowed } from './delivery.js'
import { purgeDeletedCustomers } from './customers.js'

const DAY_MS = 86400000

// Paused, the daily limit and its use, the environment and the number of customers under Recent verwijderd.
export async function mailingStatus(db, now) {
  await purgeDeletedCustomers(db, now)
  const today = todayInAmsterdam(now)
  const [settings, { rows }] = await Promise.all([
    loadSettings(db),
    db.execute(sql`select
      (select count(*)::int from mailing_verzendingen where dag = ${today} and status in ('bezig', 'verzonden', 'onbekend')) as vandaag,
      (select count(*)::int from mailing_klanten where verwijderd_op is not null) as verwijderd`),
  ])
  return {
    paused: settings.paused,
    dailyLimit: settings.dailyLimit,
    usedToday: rows[0].vandaag,
    deletedCount: rows[0].verwijderd,
    production: isProduction(),
    processingAllowed: processingAllowed(),
  }
}

// Dealers (with their brands) and brands, for the filters and forms.
export async function mailingChoices(db) {
  const [dealerRows, links, brandRows] = await Promise.all([
    db.select({ id: dealers.id, name: dealers.name, active: dealers.active }).from(dealers).orderBy(asc(dealers.name)),
    db
      .select({ dealerId: dealerBrands.dealerId, id: brands.id, name: brands.name })
      .from(dealerBrands)
      .innerJoin(brands, eq(brands.id, dealerBrands.brandId))
      .orderBy(asc(brands.name)),
    db.select({ id: brands.id, name: brands.name, active: brands.active }).from(brands).orderBy(asc(brands.name)),
  ])
  return {
    dealers: dealerRows.map((dealer) => ({ ...dealer, brands: links.filter((link) => link.dealerId === dealer.id).map(({ id, name }) => ({ id, name })) })),
    brands: brandRows,
  }
}

// Counts per status and the key figures of the Overzicht, from two queries.
export async function mailingFigures(db, now) {
  const weekAhead = new Date(now.getTime() + 7 * DAY_MS)
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS)
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS)
  const [customers, sends] = await Promise.all([
    db.execute(sql`
      select status, gestopt_reden, gestopt_door, count(*)::int as aantal,
        count(*) filter (where volgende_stap in ('herinnering_1', 'herinnering_2') and volgende_verzending_op <= ${now})::int as nu,
        count(*) filter (where volgende_stap in ('herinnering_1', 'herinnering_2') and volgende_verzending_op > ${now}
          and volgende_verzending_op <= ${weekAhead})::int as komend
      from (select k.*, ${statusSql('k')} as status from mailing_klanten k where k.verwijderd_op is null) k
      group by status, gestopt_reden, gestopt_door`),
    db.execute(sql`
      select stap, status,
        count(*) filter (where coalesce(verzonden_op, geclaimd_op) >= ${weekAgo})::int as week,
        count(*)::int as maand
      from mailing_verzendingen
      where coalesce(verzonden_op, geclaimd_op) >= ${monthAgo}
      group by stap, status`),
  ])
  const counts = Object.fromEntries(Object.keys(MAILING_STATUS_LABELS).map((status) => [status, 0]))
  const figures = {
    queue: 0,
    dueNow: 0,
    upcomingWeek: 0,
    notBooked: 0,
    stoppedByAdmin: 0,
    stoppedByCustomer: 0,
    unusable: 0,
    sent: { week: { invitations: 0, reminders: 0 }, month: { invitations: 0, reminders: 0 } },
    failedMonth: 0,
  }
  for (const row of customers.rows) {
    counts[row.status] = (counts[row.status] ?? 0) + row.aantal
    if (row.status !== 'ingepland') {
      figures.dueNow += row.nu
      figures.upcomingWeek += row.komend
    }
    if (row.status === 'wachtrij') figures.queue += row.aantal
    if (['uitnodiging', 'herinnering_1', 'herinnering_2', 'afgelopen'].includes(row.status)) figures.notBooked += row.aantal
    if (row.gestopt_reden === 'handmatig') figures.stoppedByAdmin += row.aantal
    if (row.gestopt_reden === 'afgemeld' || row.gestopt_reden === 'klacht') figures.stoppedByCustomer += row.aantal
    if (row.status === 'onbruikbaar') figures.unusable += row.aantal
  }
  for (const row of sends.rows) {
    if (row.status === 'mislukt') {
      figures.failedMonth += row.maand
      continue
    }
    if (row.status === 'bezig') continue
    const key = row.stap === 'uitnodiging' ? 'invitations' : 'reminders'
    figures.sent.week[key] += row.week
    figures.sent.month[key] += row.maand
  }
  return { counts, figures, retentionMonths: SENT_MAIL_RETENTION_MONTHS }
}
