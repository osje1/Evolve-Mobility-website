import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'

const INK = '#0A0B0E'
const EXPORT_WIDTH = 600
const LINE = 2.6

// Signature with a finger, pen or mouse. The page never scrolls or zooms while drawing (touch-action none and
// cancelled touch events). Strokes are kept relative to the size, so turning the device redraws them.
// ref: { clear(), isEmpty(), toPng() } where toPng() gives a small PNG data URL on a transparent background.
const SignaturePad = forwardRef(function SignaturePad({ label, onChange, className = '' }, ref) {
  const canvasRef = useRef(null)
  const strokes = useRef([])
  const drawing = useRef(null)
  const [empty, setEmpty] = useState(true)

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = window.devicePixelRatio || 1
    const { width, height } = canvas.getBoundingClientRect()
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const context = canvas.getContext('2d')
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    paint(context, strokes.current, width, height, LINE)
  }, [])

  useEffect(() => {
    redraw()
    const canvas = canvasRef.current
    const observer = new ResizeObserver(() => redraw())
    observer.observe(canvas)
    // iOS Safari: stop scrolling and pinch zoom that start on the pad.
    const stop = (event) => event.preventDefault()
    canvas.addEventListener('touchstart', stop, { passive: false })
    canvas.addEventListener('touchmove', stop, { passive: false })
    return () => {
      observer.disconnect()
      canvas.removeEventListener('touchstart', stop)
      canvas.removeEventListener('touchmove', stop)
    }
  }, [redraw])

  function point(event) {
    const box = canvasRef.current.getBoundingClientRect()
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]
  }

  function down(event) {
    event.preventDefault()
    canvasRef.current.setPointerCapture?.(event.pointerId)
    drawing.current = [point(event)]
    strokes.current.push(drawing.current)
    redraw()
  }

  function move(event) {
    if (!drawing.current) return
    event.preventDefault()
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event]
    for (const item of events) drawing.current.push(point(item))
    redraw()
  }

  function up() {
    if (!drawing.current) return
    drawing.current = null
    if (empty) {
      setEmpty(false)
      onChange?.(false)
    }
  }

  useImperativeHandle(ref, () => ({
    clear() {
      strokes.current = []
      setEmpty(true)
      onChange?.(true)
      redraw()
    },
    isEmpty: () => strokes.current.length === 0,
    toPng() {
      const box = canvasRef.current.getBoundingClientRect()
      const height = Math.round((EXPORT_WIDTH * box.height) / box.width)
      const out = document.createElement('canvas')
      out.width = EXPORT_WIDTH
      out.height = height
      paint(out.getContext('2d'), strokes.current, EXPORT_WIDTH, height, (LINE * EXPORT_WIDTH) / box.width)
      return out.toDataURL('image/png')
    },
  }))

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      data-testid="handtekening"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      style={{ touchAction: 'none' }}
      className={`block w-full touch-none select-none rounded-2xl border-2 border-dashed border-ink-200 bg-white ${className}`}
    />
  )
})

function paint(context, strokes, width, height, lineWidth) {
  context.clearRect(0, 0, width, height)
  context.strokeStyle = INK
  context.fillStyle = INK
  context.lineWidth = lineWidth
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const stroke of strokes) {
    const points = stroke.map(([x, y]) => [x * width, y * height])
    if (points.length === 1) {
      context.beginPath()
      context.arc(points[0][0], points[0][1], lineWidth / 2, 0, Math.PI * 2)
      context.fill()
      continue
    }
    context.beginPath()
    context.moveTo(points[0][0], points[0][1])
    // Smooth curve through the midpoints.
    for (let index = 1; index < points.length - 1; index++) {
      const [x, y] = points[index]
      const [nx, ny] = points[index + 1]
      context.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
    }
    const last = points[points.length - 1]
    context.lineTo(last[0], last[1])
    context.stroke()
  }
}

export default SignaturePad
