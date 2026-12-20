import { useEffect, useState } from 'react'

// Phones only: iPads and laptops cannot place a call themselves, so they are excluded.
// Screen width or touch support cannot tell a phone from a tablet, hence the user agent check.
// iPadOS identifies as a Mac and Android tablets omit "Mobile", so neither matches.
const PHONE_USER_AGENT = /iPhone|iPod|Android.*Mobile|Windows Phone/i

// Starts as false (as in the prerendered HTML, which does not know the device) and is set right after the
// page is taken over, so the first render matches the HTML (hydration).
function useIsPhone() {
  const [isPhone, setIsPhone] = useState(false)
  useEffect(() => {
    setIsPhone(PHONE_USER_AGENT.test(navigator.userAgent))
  }, [])
  return isPhone
}

export default useIsPhone
