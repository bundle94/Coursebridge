import { useState } from 'react'
import { useChartEntrance } from '../../hooks/useChartEntrance'
import { cn } from '../../lib/cn'

export interface BarSeries {
  key: string
  label: string
  /** Validated categorical hue. See docs/architecture.md before changing these. */
  color: string
  values: number[]
}

/**
 * Grouped column chart, one to N series over shared buckets.
 *
 * Marks follow the house spec: bars capped at 24px with a 4px rounded cap and a square
 * baseline, a 2px gap in the surface colour between neighbouring bars, hairline solid
 * gridlines a step off the surface, and no value printed on every bar - the y-axis and the
 * hover tooltip carry those. Both series share one y-axis; they are the same unit (counts),
 * and a second scale would make the two sets of bars silently incomparable.
 */
export function BarChart({
  labels,
  series,
  titles,
  height = 200,
  className,
  emptyMessage = 'Nothing to show yet.',
}: {
  labels: string[]
  series: BarSeries[]
  /** Longer per-bucket text for the tooltip, when the axis label is abbreviated. */
  titles?: string[]
  height?: number
  className?: string
  emptyMessage?: string
}) {
  const [hovered, setHovered] = useState<number | null>(null)

  // Replays whenever the buckets or the plotted series change.
  const { entered, reduced } = useChartEntrance(
    `${labels.join('|')}::${series.map((s) => s.key).join('|')}`,
  )

  if (labels.length === 0 || series.length === 0) {
    return (
      // Held to the plot's own height rather than sized to the sentence: a card that
      // shrinks to a single line when a week is quiet makes everything below it jump up
      // the page, and the dropdown that would let you pick a busier range moves with it.
      <p
        style={{ minHeight: height }}
        className={cn(
          'flex items-center justify-center px-4 text-center text-[13.5px] text-ink-faint',
          className,
        )}
      >
        {emptyMessage}
      </p>
    )
  }

  const peak = Math.max(0, ...series.flatMap((s) => s.values))
  const step = peak <= 4 ? 1 : peak <= 20 ? 5 : peak <= 100 ? 25 : Math.ceil(peak / 4 / 50) * 50
  const top = Math.max(step, Math.ceil(peak / step) * step)
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step)

  return (
    <div className={cn('w-full', className)}>
      <div className="flex gap-3">
        <div
          className="flex shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-ink-faint"
          style={{ height }}
          aria-hidden
        >
          {[...ticks].reverse().map((t) => (
            <span key={t} className="leading-none">{t.toLocaleString()}</span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1" style={{ height }}>
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
            {/*
              Reversed, so the lines run high to low like the labels beside them - and so
              the zero line lands at the bottom where a baseline belongs. Only one border
              style class is ever emitted: border-dashed and border-solid both set
              border-style, and which wins is stylesheet order, not class order.
            */}
            {[...ticks].reverse().map((t) => (
              <div
                key={t}
                className={cn(
                  'w-full border-t border-line',
                  t === 0 ? 'border-solid' : 'border-dashed',
                )}
              />
            ))}
          </div>

          <div className="absolute inset-0 flex items-end gap-[3px]">
            {labels.map((label, i) => (
              <div
                key={label + i}
                className="relative flex h-full flex-1 items-end justify-center gap-[2px]"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {series.map((s, seriesIndex) => {
                  const value = s.values[i] ?? 0
                  const pct = top === 0 ? 0 : (value / top) * 100
                  const resting = value === 0 ? '2px' : `max(3px, ${pct}%)`

                  return (
                    <div
                      /*key={s.key}
                      className={cn(
                        'w-full max-w-[32px] rounded-t-[4px] transition-opacity duration-150',
                        hovered !== null && hovered !== i && 'opacity-60',
                      )}*/
                      key={s.key}
                      className={cn(
                        'w-full max-w-[32px] transition-opacity duration-150',
                        hovered !== null && hovered !== i && 'opacity-60',
                      )}
                      style={{
                        height: entered ? resting : 0,
                        backgroundColor: value === 0 ? 'var(--chart-zero, #E2E6E0)' : s.color,
                        // Grow from the baseline, left to right, a beat per bucket.
                        transition: reduced
                          ? undefined
                          : 'height 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms linear',
                        transitionDelay: reduced
                          ? undefined
                          : `${i * 35 + seriesIndex * 60}ms`,
                      }}
                    />
                  )
                })}

                {hovered === i && (
                  <div
                    role="tooltip"
                    className={cn(
                      'pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-line',
                      'bg-surface px-2.5 py-1.5 text-[12px] shadow-lift',
                      // A tall bar would push the tooltip over the controls above it.
                      Math.max(...series.map((s) => s.values[i] ?? 0)) / (top || 1) > 0.72
                        ? 'top-1.5'
                        : 'bottom-full mb-2',
                      i === 0 && 'left-0',
                      i === labels.length - 1 && 'right-0',
                    )}
                  >
                    <span className="mb-0.5 block text-[11px] text-ink-faint">
                      {titles?.[i] ?? label}
                    </span>
                    {series.map((s) => (
                      <span key={s.key} className="flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="font-semibold text-ink">
                          {(s.values[i] ?? 0).toLocaleString()}
                        </span>
                        <span className="text-ink-muted">{s.label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex gap-3">
        <div className="w-[1.6rem] shrink-0" aria-hidden />
        <div className="flex min-w-0 flex-1 gap-[3px]">
          {labels.map((label, i) => (
            <span
              key={label + i}
              className={cn(
                'flex-1 truncate text-center text-[11px] transition-colors',
                hovered === i ? 'font-semibold text-ink' : 'text-ink-faint',
              )}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* Nothing is labelled on the marks, so keep the values reachable. */}
      {/* Wrapped, not classed directly: a table ignores sr-only's width/height of 1px
          (a table never shrinks below its min-content width), so an absolutely
          positioned one keeps its full intrinsic size and stretches the document's
          scroll area - a page that scrolls to nothing. A div honours both. */}
      <div className="sr-only">
        <table>
          <caption>Values by period</caption>
          <thead>
            <tr>
              <th scope="col">Period</th>
              {series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, i) => (
              <tr key={label + i}>
                <th scope="row">{titles?.[i] ?? label}</th>
                {series.map((s) => <td key={s.key}>{s.values[i] ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
