import { Link } from 'react-router-dom'

// Button in the site's style (rounded, semibold, lift on hover). The primary variant uses flare-700
// instead of the site's flare-500 so white text meets the WCAG AA contrast ratio (5.8:1).
const variants = {
  primary: 'bg-flare-700 text-white shadow-raised hover:bg-flare-800',
  secondary: 'border border-ink-300 bg-white text-ink-900 hover:border-ink-900',
  dark: 'bg-ink-950 text-white shadow-raised hover:bg-ink-800',
  danger: 'bg-red-700 text-white shadow-raised hover:bg-red-800',
  ghost: 'text-ink-700 hover:bg-ink-100',
}

const sizes = {
  md: 'min-h-12 px-7 py-3 text-sm',
  sm: 'min-h-10 px-4 py-2 text-sm',
}

export function buttonClasses({ variant = 'primary', size = 'md', fullWidth = false, className = '' } = {}) {
  return [
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold',
    'transition-transform duration-200 ease-premium hover:-translate-y-0.5 active:translate-y-0',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-flare-500 focus-visible:ring-offset-2',
    'disabled:pointer-events-none disabled:opacity-60',
    variants[variant],
    sizes[size],
    fullWidth ? 'w-full' : 'w-fit',
    className,
  ].join(' ')
}

function ActionButton({ to, href, type = 'button', variant, size, fullWidth, className, children, ...rest }) {
  const classes = buttonClasses({ variant, size, fullWidth, className })
  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    )
  }
  if (href) {
    return (
      <a href={href} className={classes} {...rest}>
        {children}
      </a>
    )
  }
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  )
}

export default ActionButton
