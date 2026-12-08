import { useId, useState } from 'react'
import ActionButton from '../../ui/ActionButton.jsx'
import { adminApi, errorMessage } from '../adminApi.js'
import { LoadState, Panel, inputClass, useAdminData, useFlash } from '../ui.jsx'

function NumberField({ label, value, onChange, error, suffix, min = 1, max }) {
  const id = useId()
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-700">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input id={id} type="number" inputMode="numeric" min={min} max={max} className={`${inputClass} max-w-28`} value={value} onChange={(event) => onChange(event.target.value)} />
        {suffix && <span className="text-sm text-ink-600">{suffix}</span>}
      </div>
      {error && <p className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  )
}

function Toggle({ label, checked, onChange, hint }) {
  return (
    <label className="flex items-start gap-3 text-ink-900">
      <input type="checkbox" className="mt-0.5 h-5 w-5 accent-flare-700" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-sm text-ink-600">{hint}</span>}
      </span>
    </label>
  )
}

function SettingsForm({ initial, onSaved }) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [flash, showFlash] = useFlash()
  const timeId = useId()
  const set = (name) => (value) => setValues((current) => ({ ...current, [name]: value }))

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const result = await adminApi('/mailing/instellingen', {
        method: 'PUT',
        body: {
          reminder1Enabled: values.reminder1Enabled,
          reminder1Days: values.reminder1Days,
          reminder2Enabled: values.reminder2Enabled,
          reminder2Days: values.reminder2Days,
          sendTime: values.sendTime,
          weekdaysOnly: values.weekdaysOnly,
          dailyLimit: values.dailyLimit,
          cleanupMonths: values.cleanupMonths,
        },
      })
      setValues(result.settings)
      onSaved(result.settings)
      showFlash(result.replanned ? `Opgeslagen. De volgende herinnering van ${result.replanned} ${result.replanned === 1 ? 'klant is' : 'klanten zijn'} opnieuw gepland.` : 'Opgeslagen.')
    } catch (error) {
      setErrors(error.data?.fields ?? {})
      showFlash(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate className="grid gap-6">
      {flash}
      <Panel className="grid gap-5">
        <h2 className="text-lg font-semibold">Herinneringen</h2>
        <p className="text-sm text-ink-700" data-testid="interval-uitleg">
          Een gewijzigd aantal dagen geldt voor elke herinnering die nog niet is verstuurd, gerekend vanaf de laatst verstuurde mail.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-3">
            <Toggle label="Herinnering 1 versturen" checked={values.reminder1Enabled} onChange={set('reminder1Enabled')} />
            <NumberField label="Dagen na de uitnodiging" value={values.reminder1Days} onChange={set('reminder1Days')} error={errors.reminder1Days} suffix="dagen" max={90} />
          </div>
          <div className="grid content-start gap-3">
            <Toggle label="Herinnering 2 versturen" checked={values.reminder2Enabled} onChange={set('reminder2Enabled')} />
            <NumberField
              label={values.reminder1Enabled ? 'Dagen na herinnering 1' : 'Dagen na de uitnodiging'}
              value={values.reminder2Days}
              onChange={set('reminder2Days')}
              error={errors.reminder2Days}
              suffix="dagen"
              max={90}
            />
          </div>
        </div>
      </Panel>
      <Panel className="grid gap-5">
        <h2 className="text-lg font-semibold">Verzenden</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor={timeId} className="text-sm font-medium text-ink-700">
              Verzendtijd herinneringen (Nederlandse tijd)
            </label>
            <input id={timeId} type="time" className={`${inputClass} max-w-36`} value={values.sendTime} onChange={(event) => set('sendTime')(event.target.value)} />
            <p className="text-xs text-ink-500">De dagelijkse automatische ronde draait rond 10:00 (in de zomer rond 11:00). Herinneringen gaan mee in de eerste ronde na dit tijdstip.</p>
            {errors.sendTime && <p className="text-sm font-medium text-red-700">{errors.sendTime}</p>}
          </div>
          <NumberField label="Maximaal per dag" value={values.dailyLimit} onChange={set('dailyLimit')} error={errors.dailyLimit} suffix="mails" max={1000} />
        </div>
        <Toggle label="Alleen op werkdagen" hint="Een herinnering die in het weekend zou vallen, gaat op maandag." checked={values.weekdaysOnly} onChange={set('weekdaysOnly')} />
      </Panel>
      <Panel className="grid gap-5">
        <h2 className="text-lg font-semibold">Bewaren</h2>
        <NumberField
          label="Klanten opruimen na"
          value={values.cleanupMonths}
          onChange={set('cleanupMonths')}
          error={errors.cleanupMonths}
          suffix="maanden zonder mail of afspraak"
          max={120}
        />
        <p className="text-sm text-ink-600">Opruimen gebeurt alleen als u dat zelf doet bij Opruimen, na een bevestiging.</p>
      </Panel>
      <ActionButton type="submit" disabled={busy}>
        {busy ? 'Bezig...' : 'Opslaan'}
      </ActionButton>
    </form>
  )
}

function SettingsTab({ onChange }) {
  const settings = useAdminData('/mailing/instellingen')
  return <LoadState state={settings}>{(data) => <SettingsForm initial={data} onSaved={onChange} />}</LoadState>
}

export default SettingsTab
