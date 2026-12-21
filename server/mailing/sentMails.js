// "Verzonden": every mail to a customer, stored exactly as it was sent (subject, sender, recipient, HTML,
// text and the names of attachments). Recorded by the mailing run (process.js) and by the booking mails
// (services/notifications.js). Kept for one month (SENT_MAIL_RETENTION_MONTHS).
//
// Mailing mails from before this table existed are rebuilt once from the snapshot in mailing_verzendingen
// (the same text and the same code that built the mail when it was sent) and marked "herbouwd". Booking
// mails from before that time are not shown: their content was never stored.
import { and, eq, sql } from 'drizzle-orm'
import { sentMails } from '../db/schema.js'
import { MAILING_FROM, MAILING_REPLY_TO, SENT_MAIL_KIND_LABELS, SENT_MAIL_RETENTION_MONTHS, SENT_MAIL_STATUS_LABELS } from '../../shared/config.js'
import { logError } from '../lib/log.js'
import { TEST_PREFIX } from './delivery.js'
import { buildMailingMail, unsubscribeUrls } from './render.js'

export const SENT_PAGE_SIZE = 50
const REBUILD_BATCH = 200

function cutoffSql(now) {
  return sql`(${now}::timestamptz - make_interval(months => ${SENT_MAIL_RETENTION_MONTHS}))`
}

// entry: { kind, status, recipientEmail, recipientName, sender, replyTo, subject, html, text, attachments,
//          sentAt, redirected, error, customerId, bookingId, sendId }. Never throws: a failure to record
// must never undo or repeat a mail.
export async function recordSentMail(db, entry) {
  try {
    const values = {
      kind: entry.kind,
      status: entry.status,
      recipientEmail: entry.recipientEmail,
      recipientName: entry.recipientName || null,
      sender: entry.sender,
      replyTo: entry.replyTo ?? null,
      subject: entry.subject,
      html: entry.html ?? '',
      text: entry.text ?? '',
      attachments: entry.attachments?.length ? entry.attachments : null,
      sentAt: entry.sentAt,
      redirected: Boolean(entry.redirected),
      rebuilt: false,
      error: entry.error ?? null,
      customerId: entry.customerId ?? null,
      bookingId: entry.bookingId ?? null,
      sendId: entry.sendId ?? null,
    }
    if (values.sendId) {
      // A rebuilt row for the same send (made a moment earlier) is replaced by the real one.
      const { sendId, ...update } = values
      await db.insert(sentMails).values(values).onConflictDoUpdate({ target: sentMails.sendId, set: update })
    } else {
      await db.insert(sentMails).values(values)
    }
  } catch (error) {
    logError('sent_mail_record', error)
  }
}

// Removes mails older than one month.
export async function purgeSentMails(db, now) {
  const result = await db.execute(sql`delete from verzonden_mails where verstuurd_op < ${cutoffSql(now)}`)
  return { count: result.rowCount ?? 0 }
}

// Mailing mails of the last month that have no row yet (sent before Verzonden existed): rebuilt from the
// stored snapshot. Mails still being sent ("bezig") are left alone.
export async function rebuildMailingSends(db, now) {
  const { rows } = await db.execute(sql`
    select v.id, v.stap, v.onderwerp, v.tekst, v.knoptekst, v.link, v.status, v.fout, v.omgeleid, v.geclaimd_op,
      v.verzonden_op, v.email_hash, v.klant_id, k.email, k.voornaam, k.achternaam, d.naam as dealer_naam
    from mailing_verzendingen v
    join mailing_klanten k on k.id = v.klant_id
    join dealers d on d.id = k.dealer_id
    where v.status in ('verzonden', 'mislukt', 'onbekend') and coalesce(v.verzonden_op, v.geclaimd_op) >= ${cutoffSql(now)}
      and not exists (select 1 from verzonden_mails m where m.mailing_verzending_id = v.id)
    order by v.id
    limit ${REBUILD_BATCH}`)
  for (const row of rows) {
    const mail = buildMailingMail(
      { subject: row.onderwerp, body: row.tekst, buttonText: row.knoptekst, link: row.link },
      { dealerName: row.dealer_naam, unsubscribe: unsubscribeUrls(row.email_hash) },
    )
    await db
      .insert(sentMails)
      .values({
        kind: row.stap,
        status: row.status,
        recipientEmail: row.email,
        recipientName: [row.voornaam, row.achternaam].filter(Boolean).join(' ') || null,
        sender: MAILING_FROM,
        replyTo: MAILING_REPLY_TO,
        subject: `${row.omgeleid ? TEST_PREFIX : ''}${mail.subject}`,
        html: mail.html,
        text: mail.text,
        sentAt: new Date(row.verzonden_op ?? row.geclaimd_op),
        redirected: row.omgeleid,
        rebuilt: true,
        error: row.status === 'mislukt' ? row.fout : null,
        customerId: row.klant_id,
        sendId: row.id,
      })
      .onConflictDoNothing()
  }
  return { count: rows.length }
}

// Purge and rebuild, run whenever Verzonden is opened and by the daily cron.
export async function maintainSentMails(db, now) {
  await purgeSentMails(db, now)
  await rebuildMailingSends(db, now)
}

function whereClause(filters, now) {
  const parts = [sql`m.verstuurd_op >= ${cutoffSql(now)}`]
  if (filters.soort && SENT_MAIL_KIND_LABELS[filters.soort]) parts.push(sql`m.soort = ${filters.soort}`)
  if (filters.status && SENT_MAIL_STATUS_LABELS[filters.status]) parts.push(sql`m.status = ${filters.status}`)
  if (filters.klant) {
    const id = Number(filters.klant)
    if (Number.isInteger(id) && id > 0) parts.push(sql`m.mailing_klant_id = ${id}`)
  }
  const search = String(filters.zoek ?? '').trim().slice(0, 100)
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
    parts.push(sql`(coalesce(m.ontvanger_naam, '') ilike ${like} or m.ontvanger_email ilike ${like} or m.onderwerp ilike ${like})`)
  }
  return sql.join(parts, sql` and `)
}

function toListItem(row) {
  return {
    id: row.id,
    kind: row.soort,
    kindLabel: SENT_MAIL_KIND_LABELS[row.soort] ?? row.soort,
    status: row.status,
    statusLabel: SENT_MAIL_STATUS_LABELS[row.status] ?? row.status,
    recipientEmail: row.ontvanger_email,
    recipientName: row.ontvanger_naam,
    subject: row.onderwerp,
    sentAt: new Date(row.verstuurd_op),
    redirected: row.omgeleid,
    rebuilt: row.herbouwd,
    customerId: row.mailing_klant_id,
    bookingId: row.boeking_id,
  }
}

// filters: { zoek, soort, status, klant, offset }. Newest first, SENT_PAGE_SIZE at a time.
export async function listSentMails(db, filters, now) {
  const offset = Math.max(0, Math.min(100000, Number.parseInt(filters.offset ?? '0', 10) || 0))
  const { rows } = await db.execute(sql`
    select m.id, m.soort, m.status, m.ontvanger_email, m.ontvanger_naam, m.onderwerp, m.verstuurd_op, m.omgeleid,
      m.herbouwd, m.mailing_klant_id, m.boeking_id, count(*) over ()::int as totaal
    from verzonden_mails m
    where ${whereClause(filters, now)}
    order by m.verstuurd_op desc, m.id desc
    limit ${SENT_PAGE_SIZE} offset ${offset}`)
  const total = rows[0]?.totaal ?? (offset > 0 ? (await countSent(db, filters, now)) : 0)
  return { mails: rows.map(toListItem), total, offset, hasMore: offset + rows.length < total }
}

async function countSent(db, filters, now) {
  const { rows } = await db.execute(sql`select count(*)::int as totaal from verzonden_mails m where ${whereClause(filters, now)}`)
  return rows[0].totaal
}

// One mail with its content (text) and what it belongs to. The mailing customer of a booking mail is the
// one on the dealer's list with the same plate or address, so "Stop uitnodigingen" works from both.
export async function getSentMail(db, id, now) {
  const { rows } = await db.execute(sql`
    select m.*, coalesce(m.mailing_klant_id, (
        select k.id from boekingen bo join mailing_klanten k on k.dealer_id = bo.dealer_id
          and (k.kenteken = bo.kenteken or k.email = lower(bo.email))
        where bo.id = m.boeking_id and k.verwijderd_op is null
        order by (k.kenteken = bo.kenteken) desc, k.id limit 1)) as klant_id_gekoppeld
    from verzonden_mails m
    where m.id = ${id} and m.verstuurd_op >= ${cutoffSql(now)}`)
  const row = rows[0]
  if (!row) return null
  let customer = null
  if (row.klant_id_gekoppeld) {
    const result = await db.execute(sql`select id, voornaam, achternaam, gestopt_reden, gestopt_op, gestopt_door, verwijderd_op
      from mailing_klanten where id = ${row.klant_id_gekoppeld}`)
    const found = result.rows[0]
    if (found) {
      customer = {
        id: found.id,
        name: [found.voornaam, found.achternaam].filter(Boolean).join(' '),
        stopReason: found.gestopt_reden,
        stoppedAt: found.gestopt_op ? new Date(found.gestopt_op) : null,
        stoppedBy: found.gestopt_door,
        deleted: Boolean(found.verwijderd_op),
      }
    }
  }
  return {
    ...toListItem(row),
    sender: row.afzender,
    replyTo: row.antwoord_naar,
    text: row.tekst,
    attachments: (row.bijlagen ?? []).map((item) => item.filename ?? item),
    error: row.fout,
    mailingCustomer: customer,
  }
}

export async function sentMailHtml(db, id, now) {
  const [row] = await db
    .select({ html: sentMails.html })
    .from(sentMails)
    .where(and(eq(sentMails.id, id), sql`${sentMails.sentAt} >= ${cutoffSql(now)}`))
  return row?.html ?? null
}
