// Mailing settings and the emergency stop. Changed intervals apply to steps that have not been sent yet:
// the next mail is planned again from the last send date with the current number of days.
import { eq, sql } from 'drizzle-orm'
import { mailingSettings } from '../db/schema.js'
import { nextStepAfter, planSendAt } from '../../shared/mailingSchedule.js'
import { loadSettings } from './common.js'

export function toSettings(row) {
  return {
    paused: row.paused,
    reminder1Enabled: row.reminder1Enabled,
    reminder1Days: row.reminder1Days,
    reminder2Enabled: row.reminder2Enabled,
    reminder2Days: row.reminder2Days,
    sendTime: row.sendTime,
    weekdaysOnly: row.weekdaysOnly,
    dailyLimit: row.dailyLimit,
    cleanupMonths: row.cleanupMonths,
    updatedAt: row.updatedAt,
  }
}

export async function getSettings(db) {
  return toSettings(await loadSettings(db))
}

// Plans the next step again for every customer whose series is running (a reminder is waiting).
// Series that already ended stay ended; queued invitations are not touched.
export async function replanActiveSeries(tx, settings, now) {
  const { rows } = await tx.execute(sql`select id, laatste_stap, laatste_verzending_op from mailing_klanten
    where gestopt_reden is null and laatste_stap is not null and volgende_stap in ('herinnering_1', 'herinnering_2')`)
  if (rows.length === 0) return 0
  const ids = []
  const steps = []
  const moments = []
  for (const row of rows) {
    const next = nextStepAfter(row.laatste_stap, settings)
    ids.push(row.id)
    steps.push(next)
    moments.push(next ? planSendAt(row.laatste_verzending_op, next, settings).toISOString() : null)
  }
  await tx.execute(sql`update mailing_klanten k set volgende_stap = v.stap, volgende_verzending_op = v.op, bijgewerkt_op = ${now}
    from unnest(${sql.param(ids)}::int[], ${sql.param(steps)}::text[], ${sql.param(moments)}::timestamptz[]) as v(id, stap, op) where k.id = v.id`)
  return rows.length
}

export async function updateSettings(db, input, now) {
  await loadSettings(db)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(mailingSettings)
      .set({
        reminder1Enabled: input.reminder1Enabled,
        reminder1Days: input.reminder1Days,
        reminder2Enabled: input.reminder2Enabled,
        reminder2Days: input.reminder2Days,
        sendTime: input.sendTime,
        weekdaysOnly: input.weekdaysOnly,
        dailyLimit: input.dailyLimit,
        cleanupMonths: input.cleanupMonths,
        updatedAt: now,
      })
      .where(eq(mailingSettings.id, 1))
      .returning()
    const replanned = await replanActiveSeries(tx, row, now)
    return { settings: toSettings(row), replanned }
  })
}

export async function setPaused(db, paused, now) {
  await loadSettings(db)
  const [row] = await db.update(mailingSettings).set({ paused, updatedAt: now }).where(eq(mailingSettings.id, 1)).returning()
  return toSettings(row)
}
