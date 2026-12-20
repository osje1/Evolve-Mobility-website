// Renders a site page to HTML at build time (scripts/prerender.mjs), so search engines and link previews get
// the full text, title and description of each page without running JavaScript. The tree is the same as in
// src/main.jsx, so the browser can take over the HTML (hydration) without rebuilding it.
import React from 'react'
import { Writable } from 'node:stream'
import { renderToPipeableStream } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import App from './App.jsx'

export function render(url) {
  return new Promise((resolve, reject) => {
    let html = ''
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        html += chunk.toString()
        callback()
      },
    })
    sink.on('finish', () => resolve(html))
    const { pipe } = renderToPipeableStream(
      <React.StrictMode>
        <StaticRouter location={url}>
          <App />
        </StaticRouter>
      </React.StrictMode>,
      {
        // Wait for the lazily loaded page, so its text is in the HTML.
        onAllReady() {
          pipe(sink)
        },
        onShellError: reject,
        onError: reject,
      },
    )
  })
}
