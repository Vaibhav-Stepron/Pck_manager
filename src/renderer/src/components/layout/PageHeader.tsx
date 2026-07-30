import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Consistent page heading: title, supporting copy, and right-aligned actions. */
export function PageHeader({
  title,
  description,
  actions,
  className,
  children
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0 flex-1">
        <h1 className="text-[1.375rem] font-semibold leading-tight tracking-[-0.02em] text-primary">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[0.84rem] leading-relaxed text-secondary">{description}</p>
        )}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Section divider with a label, for grouping inside a page. */
export function SectionTitle({
  title,
  action,
  className
}: {
  title: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="text-[0.69rem] font-semibold uppercase tracking-[0.08em] text-muted">{title}</h2>
      {action}
    </div>
  )
}
