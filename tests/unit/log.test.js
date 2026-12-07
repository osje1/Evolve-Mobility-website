import { describe, it, expect, vi, afterEach } from 'vitest'
import { logError } from '../../server/lib/log.js'

afterEach(() => vi.restoreAllMocks())

function captured(error) {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  logError('test', error)
  return spy.mock.calls.map((call) => call.join(' ')).join('\n')
}

describe('logError', () => {
  it('never logs query parameters, which can contain personal data', () => {
    const queryError = new Error('Failed query: insert into "boekingen" ("email") values ($1)\nparams: jan@voorbeeld.nl,0612345678')
    queryError.cause = Object.assign(new Error('duplicate key value violates unique constraint "x"'), { code: '23505', constraint: 'x' })
    const output = captured(queryError)
    expect(output).not.toContain('jan@voorbeeld.nl')
    expect(output).not.toContain('0612345678')
    expect(output).toContain('23505')
  })

  it('also hides parameters when the error is named DrizzleQueryError', () => {
    const error = Object.assign(new Error('select ... params: geheim@voorbeeld.nl'), { name: 'DrizzleQueryError' })
    expect(captured(error)).not.toContain('geheim@voorbeeld.nl')
  })

  it('logs the message of ordinary errors', () => {
    expect(captured(new Error('APP_BASE_URL is not set'))).toContain('APP_BASE_URL is not set')
  })
})
