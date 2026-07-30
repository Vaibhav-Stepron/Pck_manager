import { useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'

export interface ProgressBarProps {
  /** 0..1, or null for an indeterminate bar. */
  value: number | null
  tone?: 'accent' | 'success' | 'danger' | 'warning'
  size?: 'sm' | 'md'
  className?: string
  label?: string
}

const FILL_TONES = {
  // Accent uses the blue→violet gradient; status tones stay solid so they read
  // unambiguously as success/failure.
  accent: 'bg-accent',
  success: 'bg-success',
  danger: 'bg-danger',
  warning: 'bg-warning'
} as const

/**
 * Determinate and indeterminate progress in one component.
 *
 * The determinate fill is tweened with GSAP rather than transitioned with CSS
 * because progress arrives in irregular jumps — a manager can go from 12% to 60%
 * in one event — and easing each jump reads as smooth motion instead of a snap.
 */
export function ProgressBar({
  value,
  tone = 'accent',
  size = 'md',
  className,
  label
}: ProgressBarProps) {
  const fillRef = useRef<HTMLDivElement | null>(null)
  const indeterminate = value === null

  useEffect(() => {
    const fill = fillRef.current
    if (!fill || indeterminate) return

    const target = Math.max(0, Math.min(1, value))
    if (prefersReducedMotion()) {
      gsap.set(fill, { scaleX: target })
      return
    }

    const tween = gsap.to(fill, {
      scaleX: target,
      duration: 0.55,
      ease: EASE.out,
      overwrite: 'auto'
    })
    return () => {
      tween.kill()
    }
  }, [value, indeterminate])

  // 4px is the design's default track; `sm` halves it for inline use.
  const height = size === 'sm' ? 'h-0.5' : 'h-1'

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      // Omitted while indeterminate so screen readers announce "busy" instead of
      // a misleading percentage.
      aria-valuenow={indeterminate ? undefined : Math.round((value ?? 0) * 100)}
      className={cn('relative w-full overflow-hidden rounded-full bg-surface-2', height, className)}
    >
      {indeterminate ? (
        <div
          className={cn('absolute inset-y-0 left-0 w-full origin-left rounded-full', FILL_TONES[tone])}
          style={{ animation: 'var(--animate-indeterminate)' }}
        />
      ) : (
        <div
          ref={fillRef}
          className={cn('absolute inset-y-0 left-0 w-full origin-left rounded-full', FILL_TONES[tone])}
          style={{ transform: 'scaleX(0)' }}
        />
      )}
    </div>
  )
}

/**
 * Circular progress used in the task console header.
 *
 * Sized in px rather than rem so the stroke geometry stays exact when the user
 * changes the font scale.
 */
export function ProgressRing({
  value,
  size = 44,
  strokeWidth = 4,
  tone = 'accent',
  children,
  className
}: {
  value: number | null
  size?: number
  strokeWidth?: number
  tone?: 'accent' | 'success' | 'danger' | 'warning'
  children?: React.ReactNode
  className?: string
}) {
  const circleRef = useRef<SVGCircleElement | null>(null)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const indeterminate = value === null

  const strokeColor = {
    accent: 'stroke-accent',
    success: 'stroke-success',
    danger: 'stroke-danger',
    warning: 'stroke-warning'
  }[tone]

  useEffect(() => {
    const circle = circleRef.current
    if (!circle) return

    if (indeterminate) {
      // A quarter-arc spinning: conveys activity without implying an amount.
      gsap.set(circle, { strokeDashoffset: circumference * 0.75 })
      if (prefersReducedMotion()) return
      const spin = gsap.to(circle, {
        rotation: 360,
        duration: 1.1,
        repeat: -1,
        ease: 'none',
        transformOrigin: 'center'
      })
      return () => {
        spin.kill()
      }
    }

    const offset = circumference * (1 - Math.max(0, Math.min(1, value)))
    if (prefersReducedMotion()) {
      gsap.set(circle, { strokeDashoffset: offset, rotation: 0 })
      return
    }
    const tween = gsap.to(circle, {
      strokeDashoffset: offset,
      rotation: 0,
      duration: 0.6,
      ease: EASE.out,
      overwrite: 'auto'
    })
    return () => {
      tween.kill()
    }
  }, [value, indeterminate, circumference])

  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-surface-2"
        />
        <circle
          ref={circleRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference}
          className={strokeColor}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 grid place-items-center text-[0.65rem] font-semibold tabular">
          {children}
        </div>
      )}
    </div>
  )
}

/** Skeleton block for loading states. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('shimmer-surface rounded-lg bg-surface-2', className)}
      style={{ animation: 'var(--animate-shimmer)' }}
      aria-hidden
    />
  )
}
