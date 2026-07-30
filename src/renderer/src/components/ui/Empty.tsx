import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Placeholder for an empty list or an unavailable feature. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact = false
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-2 px-4 py-8' : 'gap-3 px-6 py-14',
        className
      )}
    >
      {icon && (
        <span
          className={cn(
            'grid place-items-center rounded-panel border border-subtle bg-surface-2 text-muted',
            compact ? 'size-10 [&>svg]:size-5' : 'size-14 [&>svg]:size-6'
          )}
        >
          {icon}
        </span>
      )}
      <div>
        <p className={cn('font-medium text-primary', compact ? 'text-sm' : 'text-base')}>{title}</p>
        {description && (
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">{description}</p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

/** Inline notice for a recoverable problem, e.g. a manager that lacks a command. */
export function Notice({
  tone = 'info',
  icon,
  children,
  className
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success'
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  const tones = {
    info: 'border-info/30 bg-info-soft text-info',
    warning: 'border-warning/30 bg-warning-soft text-warning',
    danger: 'border-danger/30 bg-danger-soft text-danger',
    success: 'border-success/30 bg-success-soft text-success'
  } as const

  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-control border px-3.5 py-2.5 text-xs leading-relaxed',
        tones[tone],
        className
      )}
    >
      {icon && <span className="mt-px shrink-0 [&>svg]:size-4">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
