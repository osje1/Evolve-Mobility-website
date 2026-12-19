import { useCallback, useRef, useState } from 'react'
import { useInView, useReducedMotion } from 'framer-motion'

// Op smalle (telefoon-)schermen is de sectie eromheen vaak veel hoger dan breed. Met
// object-cover moet een liggende video dan zo sterk bijgesneden worden om die hoogte te
// vullen dat hij overdreven ingezoomd oogt. object-contain laat op die breedtes het hele
// beeld zien (geen crop); vanaf sm: (tablet/desktop) blijft het bestaande object-cover
// gedrag ongewijzigd.
const MEDIA_CLASSNAME =
  'absolute inset-0 h-full w-full object-contain object-top sm:object-cover sm:object-center'

function VideoBackground({ src, poster, overlayClassName = 'bg-ink-950/80', className = '' }) {
  const ref = useRef(null)
  const isInView = useInView(ref, { once: true, margin: '800px' })
  const prefersReducedMotion = useReducedMotion()
  const shouldLoadVideo = isInView && !prefersReducedMotion
  // The video only becomes visible once it really plays. When a phone blocks autoplay (iOS Low Power
  // Mode, Android data saver, some in-app browsers such as Instagram or LinkedIn), the poster image
  // underneath stays in view instead of a play icon or an empty area.
  const [playing, setPlaying] = useState(false)

  // Some browsers only allow autoplay when the muted property is set before playing, and some in-app
  // browsers ignore the autoplay attribute on an element added later; so mute and start it explicitly.
  // A refused play() is fine: the poster stays.
  const startVideo = useCallback((video) => {
    if (!video) return
    video.muted = true
    video.defaultMuted = true
    const attempt = video.play()
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
  }, [])

  return (
    <div ref={ref} className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden="true">
      {poster && <img src={poster} alt="" loading="lazy" decoding="async" className={MEDIA_CLASSNAME} />}

      {shouldLoadVideo && (
        <video
          ref={startVideo}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster={poster}
          aria-hidden="true"
          disablePictureInPicture
          disableRemotePlayback
          onPlaying={() => setPlaying(true)}
          data-playing={playing ? 'true' : 'false'}
          className={`${MEDIA_CLASSNAME} transition-opacity duration-500 ease-premium ${playing ? 'opacity-100' : 'opacity-0'}`}
        >
          <source src={src} type="video/mp4" />
        </video>
      )}

      <div className={`absolute inset-0 ${overlayClassName}`} />
    </div>
  )
}

export default VideoBackground
