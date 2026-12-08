import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import BookingLayout from './BookingLayout.jsx'
import NotFoundPage from './NotFoundPage.jsx'
import Calendar from './Calendar.jsx'
import SlotPicker from './SlotPicker.jsx'
import DetailsForm, { EMPTY_FORM, streetOf } from './DetailsForm.jsx'
import Confirmation from './Confirmation.jsx'
import StepHeading from './StepHeading.jsx'
import Card from '../ui/Card.jsx'
import Notice from '../ui/Notice.jsx'
import ActionButton from '../ui/ActionButton.jsx'
import { api, ApiError } from '../lib/apiClient.js'
import usePrivatePageMeta from '../lib/usePrivatePageMeta.js'
import { CONTACT_EMAIL } from '../../shared/config.js'
import { isValidDate, normalizeTime } from '../../shared/time.js'

const GENERIC_ERROR = 'Er ging iets mis. Probeer het opnieuw.'

function Loading() {
  return (
    <p className="py-10 text-center text-ink-500" role="status">
      Bezig met laden...
    </p>
  )
}

// Steps live in the URL (?datum=...&tijd=...) so the browser back button works as expected.
// The entered details live in this component, so they survive going back and forth between steps.
function BookingPage() {
  usePrivatePageMeta('Afspraak inplannen | Evolve Mobility')
  const { code } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const date = isValidDate(searchParams.get('datum')) ? searchParams.get('datum') : null
  const time = date ? normalizeTime(searchParams.get('tijd') ?? '') : null

  const [calendar, setCalendar] = useState({ status: 'loading' })
  const [day, setDay] = useState({ status: 'idle' })
  const [notice, setNotice] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmed, setConfirmed] = useState(null)
  const headingRef = useRef(null)
  const base = `/api/boeken/${encodeURIComponent(code)}`

  const loadCalendar = useCallback(async () => {
    try {
      setCalendar({ status: 'ready', data: await api(base) })
    } catch (error) {
      setCalendar({ status: error instanceof ApiError && error.status === 404 ? 'notfound' : 'error' })
    }
  }, [base])

  // setSearchParams changes identity on every URL change in React Router 6. Keeping it in a ref keeps
  // loadDay stable, so moving from step 2 to step 3 does not reload the day (which would briefly
  // unmount the form and lose focus).
  const setSearchParamsRef = useRef(setSearchParams)
  setSearchParamsRef.current = setSearchParams

  const loadDay = useCallback(
    async (targetDate) => {
      // Keep showing the current data while refreshing the same day.
      setDay((current) => (current.status === 'ready' && current.date === targetDate ? current : { status: 'loading', date: targetDate }))
      try {
        setDay({ status: 'ready', date: targetDate, data: await api(`${base}/dagen/${targetDate}`) })
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          setNotice({ tone: 'warning', text: 'Deze datum is niet meer beschikbaar. Kies een andere datum.' })
          setSearchParamsRef.current({}, { replace: true })
          loadCalendar()
        } else {
          setDay({ status: 'error', date: targetDate })
        }
      }
    },
    [base, loadCalendar],
  )

  useEffect(() => {
    loadCalendar()
  }, [loadCalendar])

  useEffect(() => {
    if (date && !confirmed) loadDay(date)
  }, [date, confirmed, loadDay])

  const step = confirmed ? 4 : date && time ? 3 : date ? 2 : 1

  // Focus the heading of each new step and bring it into view. A layout effect runs before the browser
  // paints, so focus can never jump back to the heading after the user has already moved on.
  useLayoutEffect(() => {
    if (calendar.status !== 'ready') return
    headingRef.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [step, calendar.status])

  function chooseDate(nextDate) {
    setNotice(null)
    setSearchParams({ datum: nextDate })
  }

  function chooseSlot(start) {
    setNotice(null)
    setFormError(null)
    setSearchParams({ datum: date, tijd: start })
  }

  function backToCalendar() {
    setNotice(null)
    setSearchParams({})
    loadCalendar()
  }

  function backToSlots() {
    setNotice(null)
    setSearchParams({ datum: date })
  }

  async function submit() {
    setSubmitting(true)
    setFormError(null)
    try {
      const body = { ...form, street: streetOf(form), date, startTime: time, brandId: form.brandId === '' ? null : Number(form.brandId) }
      const result = await api(`${base}/boekingen`, { method: 'POST', body })
      setConfirmed(result.booking)
      setSearchParams({}, { replace: true })
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      const code = error.data?.error
      if (error.status === 409 && code === 'slot_taken') {
        setNotice({ tone: 'warning', text: error.data.message })
        setSearchParams({ datum: date }, { replace: true })
        loadDay(date)
        loadCalendar()
      } else if (error.status === 409) {
        setNotice({ tone: 'warning', text: error.data?.message ?? GENERIC_ERROR })
        setSearchParams({}, { replace: true })
        loadCalendar()
      } else if (error.status === 422 && error.data?.fields) {
        // The API checks street and house number together; show that message at the street field.
        const { street, ...fields } = error.data.fields
        setErrors(street ? { ...fields, streetName: street } : fields)
        setFormError('Controleer de gemarkeerde velden.')
      } else if (error.status === 404) {
        setCalendar({ status: 'notfound' })
      } else {
        setFormError(error.data?.message ?? GENERIC_ERROR)
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (calendar.status === 'notfound') return <NotFoundPage />

  const data = calendar.data
  const dayReady = day.status === 'ready' && day.date === date ? day.data : null
  const slot = dayReady && time ? dayReady.slots.find((item) => item.start === time) : null

  let content
  if (calendar.status === 'loading') {
    content = <Loading />
  } else if (calendar.status === 'error') {
    content = (
      <div className="grid gap-4">
        <Notice tone="error">De beschikbare datums konden niet worden geladen.</Notice>
        <ActionButton variant="secondary" onClick={loadCalendar}>
          Opnieuw proberen
        </ActionButton>
      </div>
    )
  } else if (step === 4) {
    content = <Confirmation booking={confirmed} headingRef={headingRef} />
  } else if (step === 1) {
    const bookable = data.days.filter((item) => !item.full)
    content = (
      <div className="grid gap-6">
        <StepHeading ref={headingRef} step={1} title="Kies een datum" />
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {data.days.length === 0 ? (
          <Notice tone="info" title="Er zijn op dit moment geen datums beschikbaar">
            Neem contact op via{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-flare-700 underline underline-offset-4">
              {CONTACT_EMAIL}
            </a>
            , dan zoeken we samen naar een moment.
          </Notice>
        ) : (
          <>
            {bookable.length === 0 && (
              <Notice tone="info" title="Alle datums zijn op dit moment vol">
                Neem contact op via{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-flare-700 underline underline-offset-4">
                  {CONTACT_EMAIL}
                </a>
                , dan zoeken we samen naar een moment.
              </Notice>
            )}
            <Calendar days={data.days} window={data.window} onSelect={chooseDate} />
          </>
        )}
      </div>
    )
  } else {
    const title = step === 2 ? 'Kies een tijd' : 'Uw gegevens'
    let body
    if (day.status === 'error') {
      body = (
        <div className="grid gap-4">
          <Notice tone="error">De tijden konden niet worden geladen.</Notice>
          <ActionButton variant="secondary" onClick={() => loadDay(date)}>
            Opnieuw proberen
          </ActionButton>
        </div>
      )
    } else if (!dayReady) {
      body = <Loading />
    } else if (step === 2 || !slot) {
      body = <SlotPicker day={dayReady} onSelect={chooseSlot} onBack={backToCalendar} />
    } else {
      body = (
        <DetailsForm
          apiBase={base}
          day={dayReady}
          slot={slot}
          brands={data.brands}
          form={form}
          setForm={setForm}
          errors={errors}
          setErrors={setErrors}
          formError={formError}
          submitting={submitting}
          onSubmit={submit}
          onChangeSlot={backToSlots}
        />
      )
    }
    content = (
      <div className="grid gap-6">
        <StepHeading ref={headingRef} step={step === 3 && dayReady && !slot ? 2 : step} title={step === 3 && dayReady && !slot ? 'Kies een tijd' : title} />
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {step === 3 && dayReady && !slot && !notice && (
          <Notice tone="warning">Dit tijdstip is niet meer beschikbaar. Kies een ander tijdstip.</Notice>
        )}
        {body}
      </div>
    )
  }

  return (
    <BookingLayout>
      <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-14">
        <h1 className="px-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Training Elektrisch rijden{data && ' '}
          {data && <span className="block text-lg font-medium text-ink-600 sm:text-xl">voor klanten van {data.dealer.name}</span>}
        </h1>
        <Card className="mt-6 sm:mt-8">{content}</Card>
      </section>
    </BookingLayout>
  )
}

export default BookingPage
