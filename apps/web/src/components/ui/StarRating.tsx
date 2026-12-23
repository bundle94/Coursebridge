import { useId, useState } from 'react'
import { Star } from 'lucide-react'
import { cn } from '../../lib/cn'

const sizes = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-[18px] w-[18px]',
  lg: 'h-6 w-6',
  xl: 'h-8 w-8',
}

/**
 * Read-only star display. Supports fractional values by clipping a filled layer over the
 * outlines, so an average of 4.3 actually looks like 4.3.
 */
export function StarRating({
  value,
  size = 'sm',
  className,
  label,
}: {
  value: number
  size?: keyof typeof sizes
  className?: string
  label?: string
}) {
  const clamped = Math.max(0, Math.min(5, value))
  const clipId = useId()

  return (
    <span
      className={cn('relative inline-flex shrink-0', className)}
      role="img"
      aria-label={label ?? `${clamped.toFixed(1)} out of 5 stars`}
    >
      {/* Outline layer */}
      <span className="flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, i) => (
          <Star key={i} className={cn(sizes[size], 'text-amber-300')} strokeWidth={1.75} />
        ))}
      </span>

      {/* Filled layer, clipped to the value */}
      <span
        className="absolute inset-0 flex gap-0.5 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - (clamped / 5) * 100}% 0 0)` }}
        aria-hidden
        data-clip={clipId}
      >
        {Array.from({ length: 5 }).map((_, i) => (
          <Star
            key={i}
            className={cn(sizes[size], 'text-amber-500')}
            fill="currentColor"
            strokeWidth={1.75}
          />
        ))}
      </span>
    </span>
  )
}

/**
 * Interactive star picker. A real radio group underneath, so it is keyboard operable
 * and announces properly; the stars are the visual layer.
 */
export function StarInput({
  value,
  onChange,
  size = 'lg',
  disabled,
  name,
}: {
  value: number
  onChange: (next: number) => void
  size?: keyof typeof sizes
  disabled?: boolean
  name?: string
}) {
  const [hovered, setHovered] = useState(0)
  const groupName = useId()
  const shown = hovered || value

  const labels = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']

  return (
    <div className="flex items-center gap-3">
      <div
        role="radiogroup"
        aria-label="Your rating"
        className="flex items-center gap-1"
        onMouseLeave={() => setHovered(0)}
      >
        {Array.from({ length: 5 }).map((_, index) => {
          const star = index + 1
          const active = star <= shown

          return (
            <label
              key={star}
              onMouseEnter={() => !disabled && setHovered(star)}
              className={cn(
                'rounded-md p-0.5 transition-transform',
                disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:scale-110',
              )}
            >
              <input
                type="radio"
                name={name ?? groupName}
                value={star}
                checked={value === star}
                disabled={disabled}
                onChange={() => onChange(star)}
                className="sr-only"
                aria-label={`${star} star${star > 1 ? 's' : ''} - ${labels[index]}`}
              />
              <Star
                className={cn(
                  sizes[size],
                  'transition-colors',
                  active ? 'text-amber-500' : 'text-line',
                  disabled && 'opacity-60',
                )}
                fill={active ? 'currentColor' : 'none'}
                strokeWidth={1.75}
              />
            </label>
          )
        })}
      </div>

      <span
        className={cn(
          'text-[13px] font-medium transition-colors',
          shown ? 'text-ink-muted' : 'text-ink-faint',
        )}
      >
        {shown ? labels[shown - 1] : 'Tap a star'}
      </span>
    </div>
  )
}

/** The 5→1 horizontal breakdown bars. */
export function RatingBreakdown({
  distribution,
  total,
  active,
  onSelect,
}: {
  distribution: Record<string, number>
  total: number
  active?: number | null
  onSelect?: (stars: number | null) => void
}) {
  return (
    <div className="space-y-1.5">
      {[5, 4, 3, 2, 1].map((star) => {
        const count = distribution[String(star)] ?? 0
        const pct = total === 0 ? 0 : (count / total) * 100
        const selected = active === star
        const interactive = !!onSelect && count > 0

        return (
          <button
            key={star}
            type="button"
            disabled={!interactive}
            onClick={() => onSelect?.(selected ? null : star)}
            aria-pressed={selected}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-1.5 py-0.5 text-left transition',
              interactive && 'hover:bg-sunken',
              !interactive && 'cursor-default',
              selected && 'bg-amber-50',
            )}
          >
            <span className="w-7 shrink-0 text-right text-[12.5px] tabular-nums text-ink-muted">
              {star}★
            </span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
              <span
                className={cn(
                  'block h-full rounded-full transition-[width] duration-500',
                  selected ? 'bg-amber-600' : 'bg-amber-400',
                )}
                style={{ width: `${pct}%` }}
              />
            </span>
            <span className="w-7 shrink-0 text-[12.5px] tabular-nums text-ink-faint">{count}</span>
          </button>
        )
      })}
    </div>
  )
}
