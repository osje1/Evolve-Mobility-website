import { describe, it, expect } from 'vitest'
import {
  adminNotificationMail,
  cancellationMail,
  customerConfirmationMail,
  escapeHtml,
  loginLinkMail,
  rejectionMail,
} from '../../server/mail/templates.js'

const booking = {
  id: 12,
  date: '2027-03-28',
  startTime: '13:15',
  endTime: '14:30',
  firstName: 'Jan <script>alert(1)</script>',
  lastName: 'de "Vries"',
  street: 'Dorpsstraat 1',
  postalCode: '1234 AB',
  city: 'Aalsmeer',
  email: 'jan@voorbeeld.nl',
  mobile: '0612345678',
  licensePlate: 'AB123C',
  model: 'Kuga & co',
  customerNote: 'Regel 1\nRegel 2 <b>vet</b>',
}
const location = {
  name: 'Gomes Aalsmeer',
  street: 'Stationsweg 10',
  postalCode: '1431 AA',
  city: 'Aalsmeer',
  directions: 'Meld u bij de receptie.',
}

const all = [
  customerConfirmationMail(booking, location),
  adminNotificationMail(booking, location, { dealerName: 'Gomes', brandName: 'Mercedes', dashboardUrl: 'https://example.nl/beheer/boekingen/12' }),
  rejectionMail(booking, location, 'Kenteken <onbekend> bij de dealer.'),
  rejectionMail(booking, location, null),
  cancellationMail(booking, location, 'Ik ben ziek.'),
  cancellationMail(booking, location, ''),
  loginLinkMail('https://example.nl/beheer/inloggen#token=abc', 15),
]

describe('mail templates', () => {
  it('have the agreed subjects', () => {
    expect(all[0].subject).toBe('Bevestiging van uw afspraak Elektrisch rijden')
    expect(all[1].subject).toBe('Nieuwe reservering te controleren: AB-123-C, 28-03-2027')
    expect(all[2].subject).toBe('Uw reservering kon niet worden bevestigd')
    expect(all[4].subject).toBe('Uw afspraak is geannuleerd')
  })

  it('escape every value in the HTML version', () => {
    for (const mail of all) {
      expect(mail.html).not.toContain('<script>')
      expect(mail.html).not.toContain('<b>vet</b>')
      expect(mail.html).not.toContain('<onbekend>')
    }
    expect(all[0].html).toContain('Jan &lt;script&gt;alert(1)&lt;/script&gt; de &quot;Vries&quot;')
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;')
  })

  it('contain the required content in both HTML and text', () => {
    const [confirmation] = all
    for (const body of [confirmation.html, confirmation.text]) {
      expect(body).toContain('zondag 28 maart 2027')
      expect(body).toContain('13:15 tot 14:30 (1 uur en 15 minuten)')
      expect(body).toContain('Gomes Aalsmeer')
      expect(body).toContain('Stationsweg 10')
      expect(body).toContain('1431 AA Aalsmeer')
      expect(body).toContain('Meld u bij de receptie.')
      expect(body).toContain('AB-123-C')
      expect(body).toContain('persoonlijke uitleg in uw eigen auto')
      expect(body).toContain('info@evolvemobility.nl')
      expect(body).toContain('06 12345678')
      expect(body).toContain('agendabestand')
    }
    expect(all[1].text).toContain('Dealer: Gomes')
    expect(all[1].text).toContain('https://example.nl/beheer/boekingen/12')
    expect(all[1].text).toContain('Regel 1\nRegel 2')
    expect(all[2].text).toContain('niet kunnen terugvinden in de gegevens van de dealer')
    expect(all[2].text).toContain('Toelichting:\nKenteken <onbekend> bij de dealer.')
    expect(all[3].text).not.toContain('Toelichting')
    expect(all[4].text).toContain('Ik ben ziek.')
    expect(all[5].text).not.toContain('Toelichting')
    expect(all[6].text).toContain('https://example.nl/beheer/inloggen#token=abc')
    expect(all[6].text).toContain('15 minuten')
  })

  it('never use dashes as punctuation (writing rule)', () => {
    for (const mail of all) {
      for (const body of [mail.subject, mail.html, mail.text]) {
        expect(body).not.toMatch(/[–—]/)
        expect(body).not.toMatch(/ -- | - /)
      }
    }
  })

  it('address the customer formally', () => {
    for (const mail of [all[0], all[2], all[4]]) {
      expect(mail.text).toMatch(/\b(u|uw|U)\b/)
      expect(mail.text).not.toMatch(/\b(je|jij|jouw)\b/i)
    }
  })

  it('use the dark theme and the logo file the live site serves', () => {
    for (const mail of all) {
      expect(mail.html).toContain('src="https://www.evolvemobility.nl/assets/evolve-mobility-logo-')
      expect(mail.html).toContain('bgcolor="#0A0B0E"')
      expect(mail.html).toContain('<meta name="color-scheme" content="dark">')
      expect(mail.html).toContain('format-detection')
    }
    expect(all[6].html).toContain('background:#F2611A')
  })

  it('keep text white in the Gmail app dark mode', () => {
    for (const mail of all) {
      // Gmail matches these through the <u> it puts before the body, so the class must stay on <body>.
      expect(mail.html).toContain('<body class="body"')
      expect(mail.html).toContain('u + .body .gm-screen')
      expect(mail.html).toContain('u + .body .gm-diff')
      // Every paragraph and heading is wrapped in both blend layers.
      for (const block of mail.html.match(/<(p|h1)\s[^>]*>.{0,60}/g)) expect(block).toContain('<span class="gm-screen"><span class="gm-diff">')
    }
  })

  it('never use dark text: every paragraph, heading, cell link and text colour is light', () => {
    const brightness = (hex) => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][k], 0)
    for (const mail of all) {
      const textColors = [...mail.html.matchAll(/(?<![-\w])(?:-webkit-text-fill-color|color):\s*(#[0-9A-Fa-f]{6})/g)].map((match) => match[1])
      expect(textColors.length).toBeGreaterThan(0)
      for (const color of textColors) expect(brightness(color), color).toBeGreaterThan(120)
      for (const tag of mail.html.match(/<(p|h1|a)\s[^>]*>/g)) expect(tag).toContain('-webkit-text-fill-color:')
    }
  })
})

