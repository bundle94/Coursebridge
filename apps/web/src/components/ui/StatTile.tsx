import { Skeleton } from './Skeleton'
import { cn } from '../../lib/cn'

/**
 * Tinted icon chips, one tone per tile.
 *
 * The tones are decorative - they separate the tiles at a glance and carry no meaning, so
 * they are drawn from the brand ramps rather than the status colours, which are reserved
 * for saying whether something is actually good or bad.
 */
const statTones = {
  teal: 'bg-teal-50 text-teal-700',
  amber: 'bg-amber-50 text-amber-700',
  violet: 'bg-violet-50 text-violet-700',
  sky: 'bg-sky-50 text-sky-700',
} as const

export function StatTile({
  icon,
  label,
  value,
  hint,
  tone = 'teal',
  loading,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
  tone?: keyof typeof statTones
  /** Only the figure is unknown while loading - the chip, label and hint are all static. */
  loading?: boolean
}) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span
        aria-hidden
        className={cn(
          'flex h-16 w-16 shrink-0 items-center justify-center rounded-xl',
          statTones[tone],
        )}
      >
        {icon}
      </span>

      <div className="min-w-0">
        <p className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">{label}</p>
        {loading ? (
          // Sized to the line it replaces, so the figure arriving does not move the card.
          <Skeleton className="my-[5px] h-[18px] w-16 rounded" />
        ) : (
          <p className="font-display text-[22px] font-semibold leading-tight tracking-tight text-ink">
            {value}
          </p>
        )}
        <p className="truncate text-[12.5px] text-ink-faint">{hint}</p>
      </div>
    </div>
  )
}
