import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Adds a hover lift; use for cards that are themselves clickable. */
  interactive?: boolean
  padded?: boolean
  tone?: 'default' | 'accent' | 'danger' | 'success' | 'warning'
}

const TONES: Record<NonNullable<CardProps['tone']>, string> = {
  default: 'bg-surface-1 border-subtle',
  accent: 'border-accent/35 bg-accent-soft',
  danger: 'border-danger/35 bg-danger-soft',
  success: 'border-success/35 bg-success-soft',
  warning: 'border-warning/35 bg-warning-soft'
}

export function Card({
  interactive = false,
  padded = true,
  tone = 'default',
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border shadow-card',
        TONES[tone],
        padded && 'p-4',
        interactive &&
          'cursor-pointer transition-all duration-200 ease-out hover:-translate-y-1 hover:border-accent/45 hover:shadow-raised',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  description,
  action,
  icon,
  className
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-control border border-accent/25 bg-accent-soft text-accent [&>svg]:size-[1.1rem]">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-primary">{title}</h3>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** A single headline number with a label and optional trailing detail. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  className
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: CardProps['tone']
  className?: string
}) {
  return (
    <Card tone={tone} className={cn('flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <p className="text-[0.69rem] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
        <p className="tabular mt-2 text-[1.75rem] font-bold leading-none tracking-[-0.02em] text-primary">
          {value}
        </p>
        {hint && <p className="mt-1.5 truncate text-xs text-secondary">{hint}</p>}
      </div>
      {icon && (
        <span className="grid size-9 shrink-0 place-items-center rounded-control border border-subtle bg-surface-2 text-secondary [&>svg]:size-[1.05rem]">
          {icon}
        </span>
      )}
    </Card>
  )
}

export function Panel({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-panel border border-subtle bg-surface-1 shadow-card', className)}
      {...rest}
    >
      {children}
    </div>
  )
}
