import { useEffect, useState } from 'react'

const DESKTOP_QUERY = '(min-width: 1024px)'

// Starts as false on the server and in the first browser render, so the prerendered HTML and the first
// render match (hydration); the real value follows right after. Only used for the size of decorative motion.
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(false)

  useEffect(() => {
    const mediaQuery = window.matchMedia(DESKTOP_QUERY)
    setIsDesktop(mediaQuery.matches)
    const handleChange = (event) => setIsDesktop(event.matches)

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  return isDesktop
}

export default useIsDesktop
