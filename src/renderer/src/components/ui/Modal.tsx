import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'
import { IconButton } from './Button'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Hides the close affordances for a step the user must answer. */
  mandatory?: boolean
}

const SIZES = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  mandatory = false
}: ModalProps) {
  const backdropRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  // Escape to close, and focus trapped inside while open.
  useEffect(() => {
    if (!open || mandatory) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, mandatory, onClose])

  // Move focus into the dialog on open and restore it on close, otherwise focus
  // stays on the trigger behind the backdrop and Tab walks the hidden page.
  useEffect(() => {
    if (!open) return
    previouslyFocused.current = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const focusable = panel?.querySelector<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
    )
    focusable?.focus()

    return () => {
      previouslyFocused.current?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const backdrop = backdropRef.current
    const panel = panelRef.current
    if (!backdrop || !panel) return

    if (prefersReducedMotion()) {
      gsap.set([backdrop, panel], { opacity: 1, y: 0, scale: 1 })
      return
    }

    const timeline = gsap.timeline()
    timeline
      .fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: EASE.soft })
      .fromTo(
        panel,
        { opacity: 0, y: 16, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: EASE.out, clearProps: 'transform' },
        0.03
      )
    return () => {
      timeline.kill()
    }
  }, [open])

  const onBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // Only a click on the backdrop itself dismisses; clicks inside bubble here too.
      if (event.target === event.currentTarget && !mandatory) onClose()
    },
    [mandatory, onClose]
  )

  if (!open) return null

  return createPortal(
    <div
      ref={backdropRef}
      onClick={onBackdropClick}
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-overlay p-6"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        className={cn(
          'w-full rounded-panel border border-line bg-surface-1 shadow-float',
          SIZES[size]
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-subtle p-5">
          <div className="min-w-0">
            <h2 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-primary">{title}</h2>
            {description && (
              <p className="mt-1 text-sm leading-relaxed text-secondary">{description}</p>
            )}
          </div>
          {!mandatory && (
            <IconButton label="Close" size="sm" onClick={onClose}>
              <X />
            </IconButton>
          )}
        </div>

        {children && <div className="p-5">{children}</div>}

        {footer && (
          <div className="flex items-center justify-end gap-2 rounded-b-panel border-t border-subtle bg-surface-2 p-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
