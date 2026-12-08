// Planning of the mailing series: which step comes next and when it is due.
// Rules:
// - The invitation goes out as soon as Oscar sends (no planning).
// - A reminder is due a number of days after the previous mail, at the send time in Amsterdam.
// - With "only weekdays" a reminder that would fall on a Saturday or Sunday moves to Monday.
// - A disabled reminder is skipped; after the last enabled step the series ends.
// - Changed settings apply to steps that have not been sent yet: last send date plus the current number of days.
import { MAILING_STEPS } from './config.js'
import { addDays, amsterdamToInstant, todayInAmsterdam, weekdayIndex } from './time.js'

export function isStepEnabled(step, settings) {
  if (step === 'uitnodiging') return true
  if (step === 'herinnering_1') return Boolean(settings.reminder1Enabled)
  if (step === 'herinnering_2') return Boolean(settings.reminder2Enabled)
  return false
}

export function enabledSteps(settings) {
  return MAILING_STEPS.filter((step) => isStepEnabled(step, settings))
}

// The next enabled step after the given one, or null when the series ends.
export function nextStepAfter(step, settings) {
  const index = MAILING_STEPS.indexOf(step)
  return MAILING_STEPS.slice(index + 1).find((candidate) => isStepEnabled(candidate, settings)) ?? null
}

export function stepDelayDays(step, settings) {
  if (step === 'herinnering_1') return settings.reminder1Days
  if (step === 'herinnering_2') return settings.reminder2Days
  return 0
}

// First allowed date on or after the given one.
export function sendableDate(date, settings) {
  let day = date
  if (settings.weekdaysOnly) {
    while (weekdayIndex(day) >= 5) day = addDays(day, 1)
  }
  return day
}

// When a reminder is due: Amsterdam date of the previous mail plus the delay, at the send time.
export function planSendAt(previousSentAt, step, settings) {
  const date = sendableDate(addDays(todayInAmsterdam(new Date(previousSentAt)), stepDelayDays(step, settings)), settings)
  return amsterdamToInstant(date, settings.sendTime)
}

// Next step and its moment after a mail for `step` was sent at `sentAt`.
export function afterSend(step, sentAt, settings) {
  const nextStep = nextStepAfter(step, settings)
  return { nextStep, nextSendAt: nextStep ? planSendAt(sentAt, nextStep, settings) : null }
}

export function isWeekend(date) {
  return weekdayIndex(date) >= 5
}
