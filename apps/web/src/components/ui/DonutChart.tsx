import { useState } from 'react'
import { useChartEntrance } from '../../hooks/useChartEntrance'
import { cn } from '../../lib/cn'

export interface DonutSlice {
  label: string
  value: number
  /** Validated categorical hue. See docs/architecture.md before changing these. */
  color: string
}

/**
 * Part-to-whole donut for a handful of categories.
 *
 * Segments are stroke arcs on one circle, separated by a 2px gap in the surface colour
 * rather than a border. Identity never rests on colour alone: every slice is named in the
 * legend beside its swatch, count and share, and the values are also in a hidden table.
 */
export function DonutChart({
  slices,
  centreLabel,
  className,
  size = 168,
  thickness = 22,
  stacked,
}: {
  slices: DonutSlice[]
  /** Small caption under the total in the middle. */
  centreLabel?: string
  className?: string
  size?: number
  thickness?: number
  /** Legend below the ring rather than beside it, for a narrow column. */
  stacked?: boolean
}) {
  const [hovered, setHovered] = useState<number | null>(null)

  const total = slices.reduce((sum, s) => sum + s.value, 0)

  // Replays when the figures change - switching the time range, for instance.
  const { entered, reduced } = useChartEntrance(slices.map((s) => `${s.label}:${s.value}`).join('|'))
  const present = slices.filter((s) => s.value > 0)

  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  // The 2px surface gap, expressed along the arc. Only meaningful with 2+ visible slices.
  const gap = present.length > 1 ? 2 : 0

  // Cumulative offsets computed without mutating anything across the map: each slice
  // starts where the fractions before it end.
  const fractions = slices.map((s) => (total === 0 ? 0 : s.value / total))
  const arcs = slices.map((slice, i) => ({
    slice,
    length: Math.max(0, fractions[i] * circumference - gap),
    offset: fractions.slice(0, i).reduce((sum, f) => sum + f, 0) * circumference,
  }))

  return (
    <div
      className={cn(
        'flex gap-6',
        stacked ? 'flex-col items-center' : 'flex-wrap items-center',
        className,
      )}
    >
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="presentation">
          {/* Track, so an empty or partial ring still reads as a ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={thickness}
            className="stroke-sunken"
          />
          <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            {arcs.map(({ slice, length, offset: start }, i) =>
              slice.value === 0 ? null : (
                <circle
                  key={slice.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={hovered === i ? thickness + 4 : thickness}
                  // Each arc sweeps out from nothing to its share of the ring.
                  strokeDasharray={entered ? `${length} ${circumference - length}` : `0 ${circumference}`}
                  strokeDashoffset={-start}
                  onMouseEnter={() => setHovered(i)}
                  onMouseLeave={() => setHovered(null)}
                  style={{
                    cursor: 'pointer',
                    transition: reduced
                      ? 'stroke-width 150ms ease'
                      : 'stroke-dasharray 620ms cubic-bezier(0.22, 1, 0.36, 1), stroke-width 150ms ease',
                    // Slices arrive in order, so the ring fills round rather than all at once.
                    transitionDelay: reduced ? undefined : `${i * 110}ms`,
                  }}
                />
              ),
            )}
          </g>
        </svg>

        {/* Centre reading: the hovered slice, or the total */}
        <div
          className={cn(
            'pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center',
            !reduced && 'transition-opacity duration-500',
            !reduced && !entered && 'opacity-0',
          )}
          style={!reduced ? { transitionDelay: '220ms' } : undefined}
        >
          <span className="font-display text-[26px] font-semibold leading-none text-ink">
            {hovered !== null && slices[hovered]
              ? slices[hovered].value.toLocaleString()
              : total.toLocaleString()}
          </span>
          <span className="mt-1 max-w-[80px] text-[11px] leading-tight text-ink-faint">
            {hovered !== null && slices[hovered] ? slices[hovered].label : centreLabel}
          </span>
        </div>
      </div>

      {/* Legend - always present, and the only place identity is stated in words */}
      <ul className={cn('min-w-0 space-y-2.5', stacked ? 'w-full' : 'flex-1')}>
        {slices.map((slice, i) => {
          const share = total === 0 ? 0 : Math.round((slice.value / total) * 100)
          return (
            <li
              key={slice.label}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors',
                hovered === i && 'bg-sunken/70',
              )}
            >
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{slice.label}</span>
              <span className="shrink-0 text-[13.5px] font-semibold tabular-nums text-ink">
                {slice.value.toLocaleString()}
              </span>
              <span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-ink-faint">
                {share}%
              </span>
            </li>
          )
        })}
      </ul>

      {/* Wrapped, not classed directly: a table ignores sr-only's width/height of 1px
          (a table never shrinks below its min-content width), so an absolutely
          positioned one keeps its full intrinsic size and stretches the document's
          scroll area - a page that scrolls to nothing. A div honours both. */}
      <div className="sr-only">
        <table>
          <caption>{centreLabel ?? 'Breakdown'}</caption>
          <thead>
            <tr><th scope="col">Category</th><th scope="col">Count</th></tr>
          </thead>
          <tbody>
            {slices.map((s) => (
              <tr key={s.label}><th scope="row">{s.label}</th><td>{s.value}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
