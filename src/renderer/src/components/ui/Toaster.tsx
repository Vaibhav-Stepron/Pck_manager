import { useEffect, useRef } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '@/lib/cn'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'
import { useToastStore, type Toast, type ToastKind } from '@/store/toast'
import { IconButton } from './Button'

const ICONS: Record<ToastKind, typeof Info> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info
}

const TONES: Record<ToastKind, string> = {
  success: 'border-success/35 text-success',
  error: 'border-danger/35 text-danger',
  warning: 'border-warning/35 text-warning',
  info: 'border-info/35 text-info'
}

function ToastRow({ toast }: { toast: Toast }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const dismiss = useToastStore((state) => state.dismiss)
  const Icon = ICONS[toast.kind]

  useEffect(() => {
    const element = ref.current
    if (!element || prefersReducedMotion()) return

    const tween = gsap.fromTo(
      element,
      { opacity: 0, x: 24, scale: 0.97 },
      { opacity: 1, x: 0, scale: 1, duration: 0.34, ease: EASE.out, clearProps: 'transform' }
    )
    return () => {
      tween.kill()
    }
  }, [])

  return (
    <div
      ref={ref}
      role="status"
      className="pointer-events-auto flex w-80 items-start gap-2.5 rounded-card border border-line bg-surface-1 p-3.5 shadow-float"
    >
      <span className={cn('mt-px shrink-0', TONES[toast.kind])}>
        <Icon className="size-[1.1rem]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.8rem] font-medium leading-tight text-primary">{toast.title}</p>
        {toast.description && (
          <p
            className="mt-1 break-words text-xs leading-relaxed text-secondary"
            data-selectable
          >
            {toast.description}
          </p>
        )}
      </div>
      <IconButton label="Dismiss" size="sm" className="-mr-1 -mt-1" onClick={() => dismiss(toast.id)}>
        <X />
      </IconButton>
    </div>
  )
}

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts)

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col-reverse gap-2">
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} />
      ))}
    </div>
  )
}
