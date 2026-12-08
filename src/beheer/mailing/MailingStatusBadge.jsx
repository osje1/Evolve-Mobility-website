import { MAILING_STATUS_LABELS } from '../../../shared/config.js'

const STYLES = {
  nieuw: 'bg-white text-ink-800 border-ink-300',
  wachtrij: 'bg-flare-50 text-flare-800 border-flare-200',
  uitnodiging: 'bg-ink-900 text-white border-ink-900',
  herinnering_1: 'bg-ink-900 text-white border-ink-900',
  herinnering_2: 'bg-ink-900 text-white border-ink-900',
  ingepland: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  afgemeld: 'bg-ink-100 text-ink-700 border-ink-200',
  gestopt: 'bg-ink-100 text-ink-700 border-ink-200',
  onbruikbaar: 'bg-red-50 text-red-800 border-red-200',
  afgelopen: 'bg-ink-100 text-ink-700 border-ink-200',
}

function MailingStatusBadge({ status, bookedBy }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STYLES[status] ?? STYLES.nieuw}`}>
      {MAILING_STATUS_LABELS[status] ?? status}
      {status === 'ingepland' && bookedBy === 'email' ? ' (op e-mail)' : ''}
    </span>
  )
}

export default MailingStatusBadge
