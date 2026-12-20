import { useLayoutEffect, useRef } from 'react'
import { motion, useMotionValue, useSpring, useTransform, useReducedMotion } from 'framer-motion'

function TiltCard({ children, className = '' }) {
  const ref = useRef(null)
  const prefersReducedMotion = useReducedMotion()

  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const rotateX = useSpring(useTransform(y, [-0.5, 0.5], [6, -6]), { stiffness: 300, damping: 30 })
  const rotateY = useSpring(useTransform(x, [-0.5, 0.5], [-6, 6]), { stiffness: 300, damping: 30 })

  // The prerendered HTML is made without knowing the visitor's motion setting, so it carries the tilt
  // perspective. React keeps that attribute when it takes over the page; for visitors who prefer reduced
  // motion it is removed here, so the card is exactly as without prerendering.
  useLayoutEffect(() => {
    const element = ref.current
    if (!prefersReducedMotion || !element) return
    element.style.removeProperty('transform')
    if (!element.getAttribute('style')) element.removeAttribute('style')
  }, [prefersReducedMotion])

  function handleMouseMove(event) {
    if (prefersReducedMotion || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    x.set((event.clientX - rect.left) / rect.width - 0.5)
    y.set((event.clientY - rect.top) / rect.height - 0.5)
  }

  function handleMouseLeave() {
    x.set(0)
    y.set(0)
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={prefersReducedMotion ? undefined : { rotateX, rotateY, transformPerspective: 900 }}
      whileHover={prefersReducedMotion ? undefined : { y: -6, scale: 1.015 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26 }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export default TiltCard
