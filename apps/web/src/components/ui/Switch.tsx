import { useId } from 'react'
import { cn } from '../../lib/cn'

/**
 * Accessible on/off switch.
 *
 * A real <button role="switch"> rather than a styled checkbox: it is keyboard operable
 * for free (Space and Enter), announces its state through aria-checked, and leaves no
 * native control to fight with visually.
 */
export function Switch({
  checked,
  onChange,
  label,
  ariaLabel,
  description,
  disabled,
  size = 'md',
  className,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  /** Visible text beside the switch. Doubles as the accessible name. */
  label?: string
  /** Accessible name when there is no visible label - e.g. when text flanks the switch. */
  ariaLabel?: string
  description?: string
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
}) {
  const labelId = useId()

  // Standard spacing scale only - no arbitrary values, which are easy for a stale
  // Tailwind scanner to miss. The track's p-0.5 inset gives the thumb its gap, so the
  // travel is simply (track width - 2x padding - thumb width).
  const track = size === 'sm' ? 'h-5 w-9 p-0.5' : 'h-6 w-11 p-0.5'
  const thumb = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
  const travel = size === 'sm' ? 'translate-x-4' : 'translate-x-5'

  const control = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={label ? labelId : undefined}
      aria-label={label ? undefined : (ariaLabel ?? 'Toggle')}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border border-transparent',
        'transition-colors duration-200 ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2',
        'focus-visible:ring-offset-surface',
        track,
        checked ? 'bg-teal-600' : 'bg-line',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none inline-block transform rounded-full bg-white shadow-sm',
          'transition-transform duration-200 ease-out',
          thumb,
          checked ? travel : 'translate-x-0',
        )}
      />
    </button>
  )

  if (!label) return <span className={className}>{control}</span>

  return (
    <div className={cn('flex items-start gap-3', className)}>
      {control}
      <span className="min-w-0">
        <span
          id={labelId}
          onClick={() => !disabled && onChange(!checked)}
          className={cn(
            'block text-[14px] font-medium text-ink',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          )}
        >
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-faint">{description}</span>
        )}
      </span>
    </div>
  )
}
