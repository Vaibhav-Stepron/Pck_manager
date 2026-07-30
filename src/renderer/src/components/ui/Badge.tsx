import type { HTMLAttributes, ReactNode } from 'react'
import type { PackageManagerId } from '@shared/types'
import { cn } from '@/lib/cn'

export type BadgeTone =
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'outline'

const TONES: Record<BadgeTone, string> = {
  neutral: 'border border-subtle bg-surface-2 text-secondary',
  accent: 'border border-accent/25 bg-accent-soft text-accent',
  success: 'border border-success/25 bg-success-soft text-success',
  warning: 'border border-warning/25 bg-warning-soft text-warning',
  danger: 'border border-danger/25 bg-danger-soft text-danger',
  info: 'border border-info/25 bg-info-soft text-info',
  outline: 'border border-line text-secondary'
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
  size?: 'xs' | 'sm'
  icon?: ReactNode
  mono?: boolean
}

export function Badge({
  tone = 'neutral',
  size = 'sm',
  icon,
  mono = false,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full font-semibold leading-none',
        size === 'xs' ? 'px-2 py-0.5 text-[0.65rem]' : 'px-2.5 py-1 text-[0.69rem]',
        mono && 'font-mono',
        TONES[tone],
        className
      )}
      {...rest}
    >
      {icon && <span className="[&>svg]:size-3">{icon}</span>}
      {children}
    </span>
  )
}

/** Per-manager colour chip. Colours come from the theme's brand tokens. */
const MANAGER_STYLES: Record<PackageManagerId, string> = {
  npm: 'text-npm border-npm/35 bg-npm/10',
  yarn: 'text-yarn border-yarn/35 bg-yarn/10',
  pnpm: 'text-pnpm border-pnpm/35 bg-pnpm/10',
  bun: 'text-bun border-bun/35 bg-bun/10',
  deno: 'text-deno border-deno/35 bg-deno/10'
}

export function ManagerBadge({
  manager,
  version,
  className
}: {
  manager: PackageManagerId
  version?: string | null
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.69rem] font-semibold leading-none',
        MANAGER_STYLES[manager],
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {manager}
      {version && <span className="font-mono font-normal opacity-70">{version}</span>}
    </span>
  )
}

/** Small dot + label for live status. */
export function StatusDot({
  status,
  className
}: {
  status: 'running' | 'success' | 'error' | 'cancelled' | 'pending' | 'idle'
  className?: string
}) {
  const styles: Record<typeof status, string> = {
    running: 'bg-accent animate-breathe',
    success: 'bg-success',
    error: 'bg-danger',
    cancelled: 'bg-muted',
    pending: 'bg-warning',
    idle: 'bg-muted'
  }
  return <span className={cn('size-2 shrink-0 rounded-full', styles[status], className)} aria-hidden />
}
