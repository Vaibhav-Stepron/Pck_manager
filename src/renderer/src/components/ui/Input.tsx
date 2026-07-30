import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/cn'

const FIELD_BASE =
  'w-full rounded-control border border-subtle bg-surface-2 text-sm text-primary placeholder:text-placeholder ' +
  'transition-[border-color,box-shadow] duration-150 outline-none ' +
  'hover:border-line focus:border-accent focus:shadow-[0_0_0_3px_var(--app-accent-ring)] ' +
  'disabled:pointer-events-none disabled:opacity-50'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode
  suffix?: ReactNode
  invalid?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon, suffix, invalid, className, ...rest },
  ref
) {
  return (
    <div className="relative flex items-center">
      {icon && (
        <span className="pointer-events-none absolute left-3.5 text-muted [&>svg]:size-4">{icon}</span>
      )}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          FIELD_BASE,
          'h-11',
          icon ? 'pl-10' : 'pl-3.5',
          suffix ? 'pr-20' : 'pr-3.5',
          invalid && 'border-danger focus:border-danger focus:shadow-[0_0_0_3px_var(--app-danger-soft)]',
          className
        )}
        {...rest}
      />
      {suffix && <span className="absolute right-2 flex items-center gap-1">{suffix}</span>}
    </div>
  )
})

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options: { value: string; label: string; disabled?: boolean }[]
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { options, className, ...rest },
  ref
) {
  return (
    <select
      ref={ref}
      className={cn(
        FIELD_BASE,
        'h-11 cursor-pointer appearance-none bg-no-repeat px-3.5 pr-9',
        className
      )}
      style={{
        // Inline SVG chevron so the control doesn't need an extra wrapper element.
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%237c8699' stroke-width='2.5' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundPosition: 'right 0.65rem center'
      }}
      {...rest}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  )
})

/** Checkbox with a custom indicator; the native input stays for a11y and focus. */
export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
  className
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
  className?: string
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 text-sm',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
    >
      <span className="relative mt-px flex size-[1.05rem] shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer size-full cursor-pointer appearance-none rounded-[6px] border border-line bg-surface-2 transition-colors checked:border-accent checked:bg-accent"
        />
        <Check
          className="pointer-events-none absolute size-3 scale-50 text-accent-fg opacity-0 transition-all duration-150 peer-checked:scale-100 peer-checked:opacity-100"
          strokeWidth={3.5}
          aria-hidden
        />
      </span>
      <span className="min-w-0">
        <span className="block leading-tight text-primary">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-snug text-muted">{description}</span>}
      </span>
    </label>
  )
}

/** Sliding switch for boolean settings. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}) {
  return (
    <div className={cn('flex items-center justify-between gap-4', disabled && 'opacity-50')}>
      <div className="min-w-0">
        <p className="text-sm leading-tight text-primary">{label}</p>
        {description && <p className="mt-0.5 text-xs leading-snug text-muted">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === 'string' ? label : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:pointer-events-none',
          checked ? 'bg-accent' : 'border border-line bg-surface-3'
        )}
      >
        <span
          className={cn(
            'absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-white shadow-card transition-[left] duration-200 ease-out',
            checked ? 'left-[1.6rem]' : 'left-1'
          )}
        />
      </button>
    </div>
  )
}

/** Segmented control — used for theme choice and dependency-kind filters. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md'
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: ReactNode; icon?: ReactNode }[]
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-control border border-subtle bg-surface-2 p-0.5',
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[0.65rem] font-medium transition-all duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[0.8rem]',
              active
                ? 'border border-subtle bg-surface-1 text-primary shadow-card'
                : 'border border-transparent text-muted hover:text-secondary'
            )}
          >
            {option.icon && <span className="[&>svg]:size-3.5">{option.icon}</span>}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
