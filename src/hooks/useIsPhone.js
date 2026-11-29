// Phones only: iPads and laptops cannot place a call themselves, so they are excluded.
// Screen width or touch support cannot tell a phone from a tablet, hence the user agent check.
// iPadOS identifies as a Mac and Android tablets omit "Mobile", so neither matches.
const PHONE_USER_AGENT = /iPhone|iPod|Android.*Mobile|Windows Phone/i

function useIsPhone() {
  return typeof navigator !== 'undefined' && PHONE_USER_AGENT.test(navigator.userAgent)
}

export default useIsPhone
