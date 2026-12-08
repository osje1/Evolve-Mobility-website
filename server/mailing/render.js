// Builds a mailing mail (HTML and text) in the house style of the other mails: logo on top, the template
// text, the button with the dealer's customer link, a fixed closing and the fixed footer with the
// unsubscribe link. The template text is plain text; every value is escaped here.
import { mailParts } from '../mail/templates.js'
import { blocksToText, fillVariables, parseBody } from '../../shared/mailingTemplate.js'
import { MAILING_CLOSING, MAILING_FOOTER } from '../../shared/config.js'
import { appBaseUrl } from '../lib/baseUrl.js'
import { unsubscribeToken } from './crypto.js'

const { p, subheading, bulletList, button, link, layout, escapeHtml } = mailParts

export function unsubscribeUrls(emailHashHex) {
  const token = unsubscribeToken(emailHashHex)
  const base = appBaseUrl()
  // page: what the link in the mail opens (a page with a button). oneClick: for the List-Unsubscribe header.
  return { page: `${base}/afmelden/${token}`, oneClick: `${base}/api/mailing/afmelden/${token}` }
}

export function footerText(dealerName) {
  return fillVariables(MAILING_FOOTER.text, { dealer: dealerName })
}

// snapshot: { subject, body, buttonText, link } with the variables already filled in.
export function buildMailingMail(snapshot, { dealerName, unsubscribe }) {
  const blocks = parseBody(snapshot.body)
  const bodyHtml = blocks
    .map((block) => {
      if (block.type === 'heading') return subheading(block.text)
      if (block.type === 'list') return bulletList(block.items)
      return p(block.lines.map(escapeHtml).join('<br>'))
    })
    .join('\n')
  const footer = footerText(dealerName)
  const html = layout({
    title: snapshot.subject,
    preheader: snapshot.subject,
    content: [bodyHtml, button(snapshot.link, snapshot.buttonText), p(MAILING_CLOSING.map(escapeHtml).join('<br>'))].join('\n'),
    footerHtml: `${escapeHtml(footer)} ${link(unsubscribe.page, MAILING_FOOTER.linkText)}.`,
  })
  const text = [
    blocksToText(blocks),
    '',
    `${snapshot.buttonText}: ${snapshot.link}`,
    '',
    MAILING_CLOSING.join('\n'),
    '',
    '',
    `${footer} ${MAILING_FOOTER.linkText}: ${unsubscribe.page}`,
  ].join('\n')
  return {
    subject: snapshot.subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${unsubscribe.oneClick}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}
