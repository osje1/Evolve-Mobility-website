import { useEffect } from 'react'

// Title and robots meta for booking and dashboard pages. They must never be indexed; the
// X-Robots-Tag header in vercel.json does the same on the server side.
function usePrivatePageMeta(title) {
  useEffect(() => {
    document.title = title
    let tag = document.querySelector('meta[name="robots"]')
    const created = !tag
    if (!tag) {
      tag = document.createElement('meta')
      tag.setAttribute('name', 'robots')
      document.head.appendChild(tag)
    }
    const previous = tag.getAttribute('content')
    tag.setAttribute('content', 'noindex, nofollow')
    return () => {
      if (created) tag.remove()
      else if (previous !== null) tag.setAttribute('content', previous)
    }
  }, [title])
}

export default usePrivatePageMeta
