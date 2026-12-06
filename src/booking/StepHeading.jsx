import { forwardRef } from 'react'

const STEPS = ['Datum', 'Tijd', 'Gegevens']

// Step indicator plus the heading of the current step. The heading receives focus on every step
// change, so screen reader and keyboard users start at the top of the new step.
const StepHeading = forwardRef(function StepHeading({ step, title }, ref) {
  return (
    <div>
      <p className="text-sm font-medium text-ink-500">
        Stap {step} van {STEPS.length}: {STEPS[step - 1]}
      </p>
      <ol className="mt-3 grid grid-cols-3 gap-2" aria-hidden="true">
        {STEPS.map((label, index) => (
          <li key={label} className={`h-1.5 rounded-full ${index < step ? 'bg-flare-500' : 'bg-ink-200'}`} />
        ))}
      </ol>
      <h2 ref={ref} tabIndex={-1} className="mt-6 text-2xl font-semibold tracking-tight focus:outline-none sm:text-3xl">
        {title}
      </h2>
    </div>
  )
})

export default StepHeading
