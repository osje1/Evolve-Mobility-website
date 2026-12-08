function Card({ as: Tag = 'div', className = '', children, ...rest }) {
  return (
    <Tag className={`rounded-3xl border border-ink-100 bg-white p-5 shadow-raised sm:p-8 ${className}`} {...rest}>
      {children}
    </Tag>
  )
}

export default Card
