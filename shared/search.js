// Search helpers for pick lists: case and accent insensitive ("citroen" finds "Citroën").

export function normalizeSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

// Options whose label starts with the query come first, then those that contain it elsewhere.
export function filterOptions(options, query, getLabel = (option) => option.name) {
  const needle = normalizeSearch(query)
  if (!needle) return options
  const starts = []
  const contains = []
  for (const option of options) {
    const label = normalizeSearch(getLabel(option))
    if (label.startsWith(needle) || label.split(/[\s-]+/).some((word) => word.startsWith(needle))) starts.push(option)
    else if (label.includes(needle)) contains.push(option)
  }
  return [...starts, ...contains]
}
