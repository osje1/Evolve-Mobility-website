import { Link } from 'react-router-dom'
import { useAdminData } from './ui.jsx'
import { formatDateLong } from '../../shared/time.js'

// On "Opruimen": warns when finished days before the cutoff have a presence list that was never downloaded
// as PDF. Opruimen wipes the signatures of those customers.
function PresencePdfWarning({ months }) {
  const state = useAdminData(`/presentie/opruimen?maanden=${months}`)
  const data = state.data
  if (!data || data.undownloaded === 0) return null
  return (
    <p role="alert" className="mt-5 rounded-2xl border border-flare-200 bg-flare-50 p-4 text-sm text-flare-900">
      Van {data.undownloaded === 1 ? '1 afgeronde dag' : `${data.undownloaded} afgeronde dagen`} van voor {formatDateLong(data.cutoff)} is de presentielijst nog nooit als PDF gedownload.
      Opruimen wist ook de handtekeningen.{' '}
      <Link to={`/beheer/presentie?tot=${data.cutoff}`} className="font-semibold underline underline-offset-4">
        Download eerst de presentielijst
      </Link>
      .
    </p>
  )
}

export default PresencePdfWarning
