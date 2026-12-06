const tones = {
  info: 'border-ink-200 bg-white text-ink-800',
  warning: 'border-flare-200 bg-flare-50 text-flare-900',
  error: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
}

function Notice({ tone = 'info', title, children, className = '' }) {
  const role = tone === 'error' || tone === 'warning' ? 'alert' : 'status'
  return (
    <div role={role} className={`rounded-2xl border p-4 text-sm leading-relaxed sm:p-5 ${tones[tone]} ${className}`}>
      {title && <p className="font-heading text-base font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}

export default Notice
