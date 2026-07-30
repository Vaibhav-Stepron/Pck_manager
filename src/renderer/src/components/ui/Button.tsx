import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'success'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  // Flat solid purple — ClickUp's primary CTA has no gradient or glow, just a
  // one-step darken on hover and press.
  primary: 'bg-accent text-accent-fg hover:bg-accent-strong active:brightness-95',
  // Secondary is a solid neutral fill with a hairline border, not transparent.
  secondary:
    'border border-line bg-surface-1 text-primary hover:bg-surface-2 active:bg-surface-3',
  ghost: 'text-secondary hover:bg-surface-2 hover:text-primary',
  outline: 'border border-line bg-transparent text-primary hover:border-accent hover:text-accent',
  danger: 'bg-danger text-white hover:brightness-110 active:brightness-95',
  success: 'bg-success text-inverse hover:brightness-110 active:brightness-95'
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-7 gap-1.5 rounded-control px-2.5 text-xs',
  md: 'h-8 gap-2 rounded-control px-3.5 text-[0.83rem]',
  lg: 'h-10 gap-2.5 rounded-control px-5 text-sm'
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
  iconRight?: ReactNode
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    icon,
    iconRight,
    block = false,
    className,
    children,
    disabled,
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      // A loading button must not be clickable, but callers shouldn't have to
      // remember to pass both props.
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium',
        'transition-[background-color,background-image,color,border-color,box-shadow,transform] duration-150 ease-out',
        'disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
      ) : (
        icon && <span className="shrink-0 [&>svg]:size-4">{icon}</span>
      )}
      {children}
      {iconRight && !loading && <span className="shrink-0 [&>svg]:size-4">{iconRight}</span>}
    </button>
  )
})

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Required: an icon-only control needs an accessible name. */
  label: string
  active?: boolean
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', size = 'md', label, active = false, className, children, ...rest },
  ref
) {
  const box =
    size === 'sm'
      ? 'size-8 rounded-lg'
      : size === 'lg'
        ? 'size-[2.875rem] rounded-control'
        : 'size-[2.375rem] rounded-control'

  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center transition-all duration-150',
        'disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant],
        box,
        active && 'bg-accent-soft text-accent',
        '[&>svg]:size-[1.05rem]',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  )
})
