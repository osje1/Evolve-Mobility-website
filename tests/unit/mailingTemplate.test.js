import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { blockerMessage, checkTemplate, parseBody, renderTemplate, templateValues } from '../../shared/mailingTemplate.js'
import { DEFAULT_TEMPLATES } from '../../server/mailing/defaults.js'

const KEYS = { ACCESS_CODE_KEY: 'a'.repeat(64), SESSION_SECRET: 's'.repeat(48), APP_BASE_URL: 'https://www.evolvemobility.nl' }
const saved = {}
beforeEach(() => {
  for (const [name, value] of Object.entries(KEYS)) {
    saved[name] = process.env[name]
    process.env[name] = value
  }
})
afterEach(() => {
  for (const name of [...Object.keys(KEYS), 'VERCEL_ENV', 'ADMIN_EMAIL']) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
})

const { buildMailingMail, unsubscribeUrls, footerText } = await import('../../server/mailing/render.js')
const { emailHash, normalizeMailingEmail, readUnsubscribeToken, unsubscribeToken } = await import('../../server/mailing/crypto.js')
const { mailingTarget, processingAllowed, selfTestTarget } = await import('../../server/mailing/delivery.js')

const valid = { subject: 'Training voor uw {{merk}}', body: 'Beste {{aanhef}},\n\nWelkom.', buttonText: 'Plan uw training in' }

describe('checkTemplate', () => {
  it('accepts a template with known variables', () => {
    expect(checkTemplate(valid)).toMatchObject({ ok: true, sendable: true, errors: {}, blockers: [] })
  })

  it('refuses unknown variables, naming the allowed ones', () => {
    const result = checkTemplate({ ...valid, body: 'Beste {{klantnaam}}' })
    expect(result.ok).toBe(false)
    expect(result.errors.body).toContain('{{klantnaam}}')
    expect(result.errors.body).toContain('{{aanhef}}')
  })

  it.each([['Beste {{aanhef}'], ['Beste {aanhef}}'], ['Beste {aanhef}']])('refuses a broken variable: %s', (body) => {
    expect(checkTemplate({ ...valid, body }).errors.body).toContain('onvolledige variabele')
  })

  it('refuses empty and too long fields', () => {
    const result = checkTemplate({ subject: ' ', body: 'x'.repeat(10001), buttonText: 'x'.repeat(61) })
    expect(Object.keys(result.errors).sort()).toEqual(['body', 'buttonText', 'subject'])
  })

  it('allows saving text between square brackets but blocks sending', () => {
    const result = checkTemplate({ ...valid, body: 'Geldig tot [datum invullen].' })
    expect(result.ok).toBe(true)
    expect(result.sendable).toBe(false)
    expect(blockerMessage(result.blockers)).toContain('[datum invullen]')
  })

  it('blocks an unclosed bracket too', () => {
    expect(checkTemplate({ ...valid, subject: 'Training [concept' }).sendable).toBe(false)
  })

  it('lets the default templates be sent as they are', () => {
    for (const template of DEFAULT_TEMPLATES) {
      const result = checkTemplate(template)
      expect(result.ok, template.step).toBe(true)
      expect(result.sendable, template.step).toBe(true)
      expect(template.buttonText).toBe('Plan uw training in')
    }
  })
})

describe('the car in the invitation', () => {
  it('fills {{auto}} with brand and model, or only the brand when the model is unknown', () => {
    expect(templateValues({ brand: 'Mercedes-Benz', model: 'C 300 E' }).auto).toBe('Mercedes-Benz C 300 E')
    expect(templateValues({ brand: 'Mercedes-Benz', model: '' }).auto).toBe('Mercedes-Benz')
    expect(templateValues({ brand: 'Cupra', model: null }).auto).toBe('Cupra')
  })

  it('opens the invitation with a congratulation on the new car', () => {
    const invitation = DEFAULT_TEMPLATES.find((template) => template.step === 'uitnodiging')
    expect(invitation.body).toContain('Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe {{auto}}.')
    const rendered = renderTemplate(invitation, templateValues({ firstName: 'Wim', brand: 'Mercedes-Benz', model: 'C300e' }))
    expect(JSON.stringify(rendered.blocks)).toContain('Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe Mercedes-Benz C300e.')
  })
})

describe('parseBody and renderTemplate', () => {
  it('turns empty lines, "## " and "• " into paragraphs, subheadings and lists', () => {
    expect(parseBody('Regel 1\nRegel 2\n\n## Kop\n• Een\n• Twee\nNa de lijst')).toEqual([
      { type: 'paragraph', lines: ['Regel 1', 'Regel 2'] },
      { type: 'heading', text: 'Kop' },
      { type: 'list', items: ['Een', 'Twee'] },
      { type: 'paragraph', lines: ['Na de lijst'] },
    ])
  })

  it('greets with "klant" when there is no first name', () => {
    const values = templateValues({ firstName: null, lastName: 'Jansen', licensePlate: 'AB-123-C', brand: 'Cupra', model: 'Born', dealer: 'Van Mossel', link: 'https://x' })
    expect(renderTemplate(valid, values).body).toContain('Beste klant,')
    expect(values.naam).toBe('Jansen')
  })

  it('fills every variable and keeps values on one line', () => {
    const values = templateValues({ firstName: 'Anna\nX', lastName: 'Jansen', licensePlate: 'AB-123-C', brand: 'Cupra', model: 'Born', dealer: 'Van Mossel', link: 'https://x/l' })
    const all = '{{aanhef}}|{{voornaam}}|{{achternaam}}|{{naam}}|{{kenteken}}|{{merk}}|{{model}}|{{dealer}}|{{link}}'
    expect(renderTemplate({ ...valid, body: all }, values).body).toBe('Anna X|Anna X|Jansen|Anna X Jansen|AB-123-C|Cupra|Born|Van Mossel|https://x/l')
    expect(renderTemplate(valid, values).subject).toBe('Training voor uw Cupra')
  })
})

describe('buildMailingMail', () => {
  const hash = () => emailHash('jan@voorbeeld.nl')
  const build = (body, dealerName = 'Van Mossel') =>
    buildMailingMail({ subject: 'Onderwerp', body, buttonText: 'Plan uw training in', link: 'https://www.evolvemobility.nl/datuminplannen/abc' }, { dealerName, unsubscribe: unsubscribeUrls(hash()) })

  it('escapes all template text and the dealer name', () => {
    const mail = build('<script>alert(1)</script>\n## <b>kop</b>\n• <i>punt</i>', 'Dealer <img src=x>')
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).not.toContain('<b>kop')
    expect(mail.html).not.toContain('<i>punt')
    expect(mail.html).not.toContain('<img src=x>')
    expect(mail.html).toContain('&lt;script&gt;')
  })

  it('has the button, the fixed closing, the footer with the unsubscribe link and the headers', () => {
    const mail = build('Beste Jan,')
    const urls = unsubscribeUrls(hash())
    expect(mail.html).toContain('https://www.evolvemobility.nl/datuminplannen/abc')
    expect(mail.html).toContain('Plan uw training in')
    expect(mail.text).toContain('Met vriendelijke groet,\nEvolve Mobility\ninfo@evolvemobility.nl')
    expect(footerText('Van Mossel')).toBe(
      'U ontvangt deze e-mail in opdracht van uw dealer Van Mossel, omdat u een nieuwe auto heeft gekocht. Wilt u geen herinneringen meer ontvangen? Meld u dan af via',
    )
    expect(mail.text).toContain(`${footerText('Van Mossel')} deze link: ${urls.page}`)
    expect(mail.html).toContain(urls.page)
    expect(mail.headers).toEqual({ 'List-Unsubscribe': `<${urls.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
    expect(urls.page).toMatch(/^https:\/\/www\.evolvemobility\.nl\/afmelden\//)
    expect(urls.oneClick).toMatch(/^https:\/\/www\.evolvemobility\.nl\/api\/mailing\/afmelden\//)
  })

  it('contains no tracking pixels or redirect links', () => {
    const mail = build('Beste Jan,')
    const links = [...mail.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1])
    for (const href of links) expect(href).toMatch(/^(https:\/\/www\.evolvemobility\.nl\/|mailto:)/)
  })
})

describe('email hash and unsubscribe token', () => {
  it('normalises the address before hashing', () => {
    expect(normalizeMailingEmail(' Jan@Voorbeeld.NL ')).toBe('jan@voorbeeld.nl')
    expect(emailHash('jan@voorbeeld.nl')).toMatch(/^[0-9a-f]{64}$/)
    expect(emailHash('jan@voorbeeld.nl')).toBe(emailHash('jan@voorbeeld.nl'))
  })

  it('depends on the secret pepper', () => {
    const first = emailHash('jan@voorbeeld.nl')
    process.env.ACCESS_CODE_KEY = 'b'.repeat(64)
    expect(emailHash('jan@voorbeeld.nl')).not.toBe(first)
  })

  it('round trips a token and rejects a changed one', () => {
    const hash = emailHash('jan@voorbeeld.nl')
    const token = unsubscribeToken(hash)
    expect(readUnsubscribeToken(token)).toBe(hash)
    const other = unsubscribeToken(emailHash('piet@voorbeeld.nl'))
    expect(readUnsubscribeToken(`${token.split('.')[0]}.${other.split('.')[1]}`)).toBeNull()
    expect(readUnsubscribeToken(`${token}x`)).toBeNull()
    expect(readUnsubscribeToken('')).toBeNull()
    process.env.SESSION_SECRET = 't'.repeat(48)
    expect(readUnsubscribeToken(token)).toBeNull()
  })
})

describe('delivery outside production', () => {
  it('sends to the customer only in production', () => {
    process.env.ADMIN_EMAIL = 'info@evolvemobility.nl'
    process.env.VERCEL_ENV = 'production'
    expect(mailingTarget('klant@voorbeeld.nl')).toEqual({ to: 'klant@voorbeeld.nl', subjectPrefix: '', redirected: false })
    expect(processingAllowed()).toBe(true)
    for (const env of ['preview', 'development', undefined]) {
      if (env) process.env.VERCEL_ENV = env
      else delete process.env.VERCEL_ENV
      expect(mailingTarget('klant@voorbeeld.nl')).toEqual({ to: 'info@evolvemobility.nl', subjectPrefix: '[TEST] ', redirected: true })
    }
  })

  it('never processes on a preview, which shares the live database', () => {
    process.env.VERCEL_ENV = 'preview'
    expect(processingAllowed()).toBe(false)
    delete process.env.VERCEL_ENV
    expect(processingAllowed()).toBe(true)
  })

  it('has no target without an admin address outside production, and test mails always carry [TEST]', () => {
    delete process.env.VERCEL_ENV
    delete process.env.ADMIN_EMAIL
    expect(mailingTarget('klant@voorbeeld.nl')).toBeNull()
    expect(selfTestTarget()).toBeNull()
    process.env.VERCEL_ENV = 'production'
    process.env.ADMIN_EMAIL = 'info@evolvemobility.nl'
    expect(selfTestTarget().subjectPrefix).toBe('[TEST] ')
  })
})
