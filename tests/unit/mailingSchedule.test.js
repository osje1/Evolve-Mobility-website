import { describe, it, expect } from 'vitest'
import { afterSend, enabledSteps, nextStepAfter, planSendAt, sendableDate } from '../../shared/mailingSchedule.js'
import { MAILING_DEFAULTS } from '../../shared/config.js'
import { throughput } from '../../server/mailing/sending.js'

const settings = { ...MAILING_DEFAULTS, reminder1Enabled: true, reminder2Enabled: true }
const iso = (date) => date.toISOString()

describe('planning the reminders', () => {
  it('plans reminder 1 seven days after the invitation at 10:00 Amsterdam time', () => {
    // Monday 1 February 2027, 10:30 in Amsterdam (CET, UTC+1).
    expect(iso(planSendAt(new Date('2027-02-01T09:30:00Z'), 'herinnering_1', settings))).toBe('2027-02-08T09:00:00.000Z')
    // Reminder 2: fourteen days after reminder 1.
    expect(iso(planSendAt(new Date('2027-02-08T09:15:00Z'), 'herinnering_2', settings))).toBe('2027-02-22T09:00:00.000Z')
  })

  it('counts days in Amsterdam, also for a mail sent just after midnight', () => {
    // 00:30 on Tuesday 2 February in Amsterdam is still Monday in UTC.
    expect(iso(planSendAt(new Date('2027-02-01T23:30:00Z'), 'herinnering_1', settings))).toBe('2027-02-09T09:00:00.000Z')
  })

  it('moves a reminder that falls in the weekend to Monday, unless weekends are allowed', () => {
    const three = { ...settings, reminder1Days: 3 }
    // Thursday 4 February + 3 = Sunday 7 February.
    expect(iso(planSendAt(new Date('2027-02-04T10:00:00Z'), 'herinnering_1', three))).toBe('2027-02-08T09:00:00.000Z')
    expect(iso(planSendAt(new Date('2027-02-04T10:00:00Z'), 'herinnering_1', { ...three, weekdaysOnly: false }))).toBe('2027-02-07T09:00:00.000Z')
    expect(sendableDate('2027-02-06', settings)).toBe('2027-02-08')
    expect(sendableDate('2027-02-05', settings)).toBe('2027-02-05')
  })

  it('keeps 10:00 local time across the change to and from summer time', () => {
    // Summer time starts on 28 March 2027: 10:00 CEST is 08:00 UTC.
    expect(iso(planSendAt(new Date('2027-03-22T09:30:00Z'), 'herinnering_1', settings))).toBe('2027-03-29T08:00:00.000Z')
    // Winter time from 31 October 2027: 10:00 CET is 09:00 UTC.
    expect(iso(planSendAt(new Date('2027-10-25T08:30:00Z'), 'herinnering_1', settings))).toBe('2027-11-01T09:00:00.000Z')
  })

  it('the daily cron at 09:00 UTC always runs at or after 10:00 in Amsterdam', () => {
    const cronWinter = new Date('2027-02-08T09:00:00Z')
    const cronSummer = new Date('2027-06-07T09:00:00Z')
    expect(planSendAt(new Date('2027-02-01T09:30:00Z'), 'herinnering_1', settings) <= cronWinter).toBe(true)
    expect(planSendAt(new Date('2027-05-31T08:30:00Z'), 'herinnering_1', settings) <= cronSummer).toBe(true)
  })

  it('uses the send time from the settings', () => {
    expect(iso(planSendAt(new Date('2027-02-01T09:30:00Z'), 'herinnering_1', { ...settings, sendTime: '14:30' }))).toBe('2027-02-08T13:30:00.000Z')
  })
})

describe('steps', () => {
  it('runs invitation, reminder 1, reminder 2 and then ends', () => {
    expect(enabledSteps(settings)).toEqual(['uitnodiging', 'herinnering_1', 'herinnering_2'])
    expect(nextStepAfter('uitnodiging', settings)).toBe('herinnering_1')
    expect(nextStepAfter('herinnering_1', settings)).toBe('herinnering_2')
    expect(afterSend('herinnering_2', new Date('2027-02-22T09:15:00Z'), settings)).toEqual({ nextStep: null, nextSendAt: null })
  })

  it('skips a disabled reminder, counting its days from the previous mail', () => {
    const noFirst = { ...settings, reminder1Enabled: false }
    expect(nextStepAfter('uitnodiging', noFirst)).toBe('herinnering_2')
    expect(iso(afterSend('uitnodiging', new Date('2027-02-01T09:30:00Z'), noFirst).nextSendAt)).toBe('2027-02-15T09:00:00.000Z')
    expect(afterSend('uitnodiging', new Date('2027-02-01T09:30:00Z'), { ...settings, reminder1Enabled: false, reminder2Enabled: false })).toEqual({ nextStep: null, nextSendAt: null })
  })
})

describe('throughput with the daily limit', () => {
  const limits = { dailyLimit: 80, weekdaysOnly: true }
  it('fits in today when there is room', () => {
    expect(throughput(40, limits, '2027-02-05', 30)).toEqual({ days: 1, lastDate: '2027-02-05' })
    expect(throughput(0, limits, '2027-02-05', 0)).toEqual({ days: 0, lastDate: '2027-02-05' })
  })

  it('spreads over working days, skipping the weekend', () => {
    // Friday: 50 left today, then Monday 80, Tuesday the rest.
    expect(throughput(200, limits, '2027-02-05', 30)).toEqual({ days: 3, lastDate: '2027-02-09' })
    expect(throughput(200, { ...limits, weekdaysOnly: false }, '2027-02-05', 30)).toEqual({ days: 3, lastDate: '2027-02-07' })
  })

  it('starts tomorrow when today is full', () => {
    expect(throughput(10, limits, '2027-02-04', 80)).toEqual({ days: 2, lastDate: '2027-02-05' })
  })
})
