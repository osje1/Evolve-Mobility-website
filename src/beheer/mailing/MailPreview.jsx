import { MAILING_CLOSING, MAILING_FOOTER } from '../../../shared/config.js'

// A rendered mailing mail as the customer sees it: body blocks, button, fixed closing and fixed footer.
// Text is rendered as React text nodes, so nothing in a template can inject markup.
function MailPreview({ subject, blocks, buttonText, dealerName }) {
  const footer = MAILING_FOOTER.text.replace('{{dealer}}', dealerName || 'uw dealer')
  return (
    <figure className="overflow-hidden rounded-2xl border border-ink-200 bg-ink-50" aria-label="Voorbeeld van de mail">
      <figcaption className="border-b border-ink-200 bg-white px-4 py-3 text-sm">
        <span className="text-ink-500">Onderwerp: </span>
        <span className="font-semibold text-ink-950">{subject || '(geen onderwerp)'}</span>
      </figcaption>
      <div className="p-3 sm:p-5">
        <div className="mx-auto max-w-xl rounded-xl bg-white p-5 text-[15px] leading-relaxed text-ink-900 shadow-base sm:p-7">
          <p className="mb-5 font-heading text-lg font-semibold tracking-tight text-ink-950">Evolve Mobility</p>
          {blocks.map((block, index) => {
            if (block.type === 'heading') {
              return (
                <h3 key={index} className="mb-2 mt-5 text-base font-semibold text-ink-950">
                  {block.text}
                </h3>
              )
            }
            if (block.type === 'list') {
              return (
                <ul key={index} className="mb-4 list-disc space-y-1 pl-5">
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex}>{item}</li>
                  ))}
                </ul>
              )
            }
            return (
              <p key={index} className="mb-4">
                {block.lines.map((line, lineIndex) => (
                  <span key={lineIndex}>
                    {lineIndex > 0 && <br />}
                    {line}
                  </span>
                ))}
              </p>
            )
          })}
          {buttonText && (
            <p className="my-6">
              <span className="inline-block rounded-full bg-flare-700 px-6 py-3 text-sm font-semibold text-white">{buttonText}</span>
            </p>
          )}
          <p className="mb-6">
            {MAILING_CLOSING.map((line, index) => (
              <span key={line}>
                {index > 0 && <br />}
                {line}
              </span>
            ))}
          </p>
          <p className="border-t border-ink-100 pt-4 text-xs leading-relaxed text-ink-600">
            {footer} <span className="underline">{MAILING_FOOTER.linkText}</span>.
          </p>
        </div>
      </div>
    </figure>
  )
}

export default MailPreview
