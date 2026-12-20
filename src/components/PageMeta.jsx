import { useEffect } from 'react'
import { DEFAULT_IMAGE, SEO_PAGES, canonicalUrl as canonicalOf } from '../seo/pages.js'

function setMetaByName(name, content) {
  let tag = document.querySelector(`meta[name="${name}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute('name', name)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function setMetaByProperty(property, content) {
  let tag = document.querySelector(`meta[property="${property}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute('property', property)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function setCanonical(href) {
  let tag = document.querySelector('link[rel="canonical"]')
  if (!tag) {
    tag = document.createElement('link')
    tag.setAttribute('rel', 'canonical')
    document.head.appendChild(tag)
  }
  tag.setAttribute('href', href)
}

// path: the path from the root as in App.jsx, for example "/voor-dealers" (home is "/"). Title and
// description live in src/seo/pages.js; the build already puts the same data in the HTML of every page.
function PageMeta({ path = '/' }) {
  const { title, description } = SEO_PAGES[path]
  useEffect(() => {
    const canonicalUrl = canonicalOf(path)

    document.title = title
    setMetaByName('description', description)
    setCanonical(canonicalUrl)

    setMetaByProperty('og:title', title)
    setMetaByProperty('og:description', description)
    setMetaByProperty('og:url', canonicalUrl)
    setMetaByProperty('og:image', DEFAULT_IMAGE)

    setMetaByName('twitter:title', title)
    setMetaByName('twitter:description', description)
    setMetaByName('twitter:image', DEFAULT_IMAGE)
  }, [title, description, path])

  return null
}

export default PageMeta
