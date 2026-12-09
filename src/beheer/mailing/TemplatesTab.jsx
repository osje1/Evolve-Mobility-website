import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadState, inputClass, useAdminData } from '../ui.jsx'
import { MAILING_STEP_LABELS, MAILING_STEPS } from '../../../shared/config.js'
import { filterOptions } from '../../../shared/search.js'

function Cell({ to, label, own, check, testId }) {
  const problem = !check.ok ? 'Bevat fouten' : !check.sendable ? 'Nog niet compleet' : null
  return (
    <Link
      to={to}
      data-testid={testId}
      className="flex h-full flex-col justify-center gap-1 rounded-xl border border-ink-100 bg-white px-3 py-2 shadow-base transition-transform duration-200 ease-premium hover:-translate-y-0.5 hover:border-flare-500"
    >
      <span className="text-xs text-ink-500 sm:hidden">{label}</span>
      <span className={`text-sm font-semibold ${own ? 'text-ink-950' : 'text-ink-500'}`}>{own ? 'Eigen tekst' : 'Standaard'}</span>
      {problem && <span className="text-xs font-medium text-red-700">{problem}</span>}
    </Link>
  )
}

// Matrix of brands (plus Standaard) against the three steps. A brand without its own text uses Standaard.
function TemplatesTab() {
  const matrix = useAdminData('/mailing/templates')
  const [query, setQuery] = useState('')
  const searchId = useId()
  return (
    <LoadState state={matrix}>
      {(data) => {
        // Typing a brand brings it to the top: names that start with the text first, then the rest that contain it.
        const rows = filterOptions(data.rows, query, (row) => row.brand.name)
        return (
        <div className="grid gap-4">
          <p className="text-sm text-ink-700">
            Per merk kunt u een eigen tekst maken. Heeft een merk geen eigen tekst, dan gebruikt de mail de Standaard tekst. Het logo, de afsluiting en de afmeldregel
            onderaan staan vast. Een tekst met iets tussen vierkante haken kan niet worden verstuurd.
          </p>
          <div className="grid max-w-sm gap-1.5">
            <label htmlFor={searchId} className="text-sm font-medium text-ink-700">
              Zoek een merk
            </label>
            <input
              id={searchId}
              type="search"
              className={inputClass}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Bijvoorbeeld Mercedes"
              autoComplete="off"
            />
          </div>
          <div className="hidden grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-ink-500 sm:grid">
            <span>Merk</span>
            {MAILING_STEPS.map((step) => (
              <span key={step}>{MAILING_STEP_LABELS[step]}</span>
            ))}
          </div>
          <ul className="grid gap-3 sm:gap-2">
            <li className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] sm:items-stretch">
              <span className="self-center font-semibold text-ink-950">Standaard</span>
              <div className="grid grid-cols-3 gap-2 sm:contents">
                {data.standard.map((cell) => (
                  <Cell
                    key={cell.step}
                    to={`/beheer/mailing/templates/standaard/${cell.step}`}
                    label={MAILING_STEP_LABELS[cell.step]}
                    own
                    check={cell.check}
                    testId={`template-standaard-${cell.step}`}
                  />
                ))}
              </div>
            </li>
            {rows.map((row) => (
              <li key={row.brand.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] sm:items-stretch">
                <span className="self-center font-medium text-ink-900">{row.brand.name}</span>
                <div className="grid grid-cols-3 gap-2 sm:contents">
                  {row.cells.map((cell) => (
                    <Cell
                      key={cell.step}
                      to={`/beheer/mailing/templates/${row.brand.id}/${cell.step}`}
                      label={MAILING_STEP_LABELS[cell.step]}
                      own={cell.own}
                      check={cell.check}
                      testId={`template-${row.brand.id}-${cell.step}`}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {query && rows.length === 0 && <p className="text-sm text-ink-600">Geen merk gevonden met &quot;{query}&quot;.</p>}
        </div>
        )
      }}
    </LoadState>
  )
}

export default TemplatesTab
