import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/**
 * Lightweight CSS tooltip.
 *
 * Deliberately not a floating-ui popper: every tooltip in this app hangs off a
 * small control in a predictable direction, so the dependency and the
 * measure-on-open reflow aren't worth it.
 */
export function Tooltip({
  content,
  side = 'top',
  children,
  className
}: {
  content: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactNode
  className?: string
}) {
  const [visible, setVisible] = useState(false)

  const positions = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
    left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
    right: 'left-full top-1/2 -translate-y-1/2 ml-1.5'
  } as const

  return (
    <span
      className={cn('relative inline-flex', className)}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {content && (
        <span
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-50 max-w-[16rem] whitespace-pre-line rounded-lg border border-line bg-surface-3 px-2.5 py-1.5',
            'text-[0.7rem] font-normal leading-snug text-primary shadow-raised',
            'transition-opacity duration-150',
            positions[side],
            visible ? 'opacity-100' : 'opacity-0'
          )}
        >
          {content}
        </span>
      )}
    </span>
  )
}
