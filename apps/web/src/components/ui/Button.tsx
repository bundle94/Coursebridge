import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg' | 'field'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
}

const variants: Record<Variant, string> = {
  primary:
    'bg-teal-600 text-white shadow-sm hover:bg-teal-700 active:bg-teal-800 '
    // Disabled keeps the faded teal fill and a white label, matching the enabled
    // state. Chosen deliberately: white on teal-600/40 measures 1.9:1, so the label
    // is faint by design rather than by accident - deepening the fill would fix the
    // contrast but make a disabled button look enabled.
    + 'disabled:bg-teal-600/40 disabled:text-white disabled:shadow-none',
  accent:
    'bg-amber-500 text-white shadow-sm hover:bg-amber-600 active:bg-amber-700 '
    // Same approach as primary, in its own hue: 6.3:1.
    + 'disabled:bg-amber-500/40 disabled:text-amber-900 disabled:shadow-none',
  secondary:
    'bg-surface text-ink border border-line hover:bg-sunken active:bg-line disabled:text-ink-faint',
  ghost:
    'text-ink-muted hover:bg-sunken hover:text-ink active:bg-line disabled:text-ink-faint',
  danger:
    'bg-surface text-amber-700 border border-amber-200 hover:bg-amber-50 active:bg-amber-100',
}

const sizes: Record<Size, string> = {
  /**
   * No height of its own - it stretches to whatever it sits beside, which is how a
   * button lines up with a `.field` input next to it. A fixed height would have to be
   * kept in step with the field's padding by hand, and a second height class cannot
   * simply be added on top: cn() here is plain clsx, so both would survive and the
   * stylesheet would pick the winner.
   */
  field: 'self-stretch px-4 text-sm gap-2 rounded-xl',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150',
        'disabled:cursor-not-allowed select-none',
        'active:scale-[0.98]',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})
