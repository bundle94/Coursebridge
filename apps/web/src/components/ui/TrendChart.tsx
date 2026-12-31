import { useId, useState } from 'react'
import { useChartEntrance } from '../../hooks/useChartEntrance'
import { cn } from '../../lib/cn'

export interface TrendSeries {
  key: string
  label: string
  /** Validated categorical hue. See docs/architecture.md before changing these. */
  color: string
  values: number[]
}

/**
 * Smoothed line chart over shared buckets, with the leading series shaded.
 *
 * The curve is a monotone cubic rather than a plain spline: a Catmull-Rom through these
 * points overshoots, which on a time-spent chart would draw dips below zero on days
 * nothing was watched. Monotone interpolation cannot invent a turn the data does not have.
 *
 * Geometry lives in a unit viewBox stretched to fit, so the plot always fills its column;
 * strokes carry `vector-effect` so that stretch never makes them uneven. Axis text and
 * gridlines stay in HTML beside it, where they cannot be scaled.
 */
export function TrendChart({
  labels,
  series,
  titles,
  height = 220,
  formatValue = (n) => n.toLocaleString(),
  formatTick,
  stepSizes,
  className,
  emptyMessage = 'Nothing to show yet.',
}: {
  labels: string[]
  series: TrendSeries[]
  /** Longer per-bucket text for the tooltip, when the axis label is abbreviated. */
  titles?: string[]
  height?: number
  /** Tooltip rendering of a value. */
  formatValue?: (value: number) => string
  /** Axis rendering, when the tooltip's form is too long for the gutter. */
  formatTick?: (value: number) => string
  /**
   * Candidate gridline steps, smallest first. Supply these when the unit is not decimal -
   * seconds round to 15m and 1h, never to 1000.
   */
  stepSizes?: number[]
  className?: string
  emptyMessage?: string
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  // Scoped so two charts on one page cannot claim each other's defs.
  const uid = useId().replace(/:/g, '')
  const fadeId = `trend-fade-${uid}`
  const revealId = `trend-reveal-${uid}`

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
  const step = stepSizes ? chooseStep(peak, stepSizes) : niceStep(peak)
  const top = Math.max(step, Math.ceil(peak / step) * step)
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step)

  const x = (i: number) => (labels.length === 1 ? 50 : (i / (labels.length - 1)) * 100)
  const y = (value: number) => 100 - (value / top) * 100

  // The shaded series is the largest, so a smaller one is never hidden underneath it.
  const leading = series.reduce(
    (best, s) => (sum(s.values) > sum(best.values) ? s : best),
    series[0]!,
  )

  return (
    <div className={cn('w-full', className)}>
      <div className="flex gap-3">
        <div
          className="flex shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-ink-faint"
          style={{ height }}
          aria-hidden
        >
          {[...ticks].reverse().map((t) => (
            <span key={t} className="leading-none">{(formatTick ?? formatValue)(t)}</span>
          ))}
        </div>

        <div
          className="relative min-w-0 flex-1"
          style={{ height }}
          onMouseLeave={() => setHovered(null)}
        >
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

          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden
          >
            <defs>
              <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={leading.color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={leading.color} stopOpacity={0.02} />
              </linearGradient>
              <clipPath id={revealId} clipPathUnits="objectBoundingBox">
                {/* Wipes the plot in from the left; width is the only animated property. */}
                <rect
                  x="0"
                  y="-0.5"
                  height="2"
                  width={entered ? 1 : 0}
                  style={{
                    transition: reduced ? undefined : 'width 900ms cubic-bezier(0.33, 1, 0.68, 1)',
                  }}
                />
              </clipPath>
            </defs>

            <g clipPath={`url(#${revealId})`}>
              <path
                d={`${smoothPath(leading.values.map((v, i) => [x(i), y(v)]))} L 100 100 L 0 100 Z`}
                fill={`url(#${fadeId})`}
              />
              {series.map((s) => (
                <path
                  key={s.key}
                  d={smoothPath(s.values.map((v, i) => [x(i), y(v)]))}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>

            {hovered !== null && (
              <line
                x1={x(hovered)}
                x2={x(hovered)}
                y1={0}
                y2={100}
                stroke="currentColor"
                className="text-ink-faint"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {/* Markers sit outside the SVG so the stretch cannot turn them into ovals. */}
          {hovered !== null &&
            series.map((s) => (
              <span
                key={s.key}
                aria-hidden
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2
                           rounded-full border-2 border-surface"
                style={{
                  left: `${x(hovered)}%`,
                  top: `${y(s.values[hovered] ?? 0)}%`,
                  backgroundColor: s.color,
                }}
              />
            ))}

          {/*
            Hit areas, each centred on its point rather than on an equal slice of the
            width: the points sit at i/(n-1), so equal slices would only line up in the
            middle and be half a bucket out at the ends.
          */}
          <div className="absolute inset-0">
            {labels.map((label, i) => {
              const left = i === 0 ? 0 : (x(i) + x(i - 1)) / 2
              const right = i === labels.length - 1 ? 100 : (x(i) + x(i + 1)) / 2
              return (
                <div
                  key={label + i}
                  className="absolute top-0 h-full"
                  style={{ left: `${left}%`, width: `${right - left}%` }}
                  onMouseEnter={() => setHovered(i)}
                />
              )
            })}
          </div>

          {hovered !== null && (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 whitespace-nowrap
                         rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] shadow-lift"
              style={{
                left: `${Math.min(84, Math.max(16, x(hovered)))}%`,
              }}
            >
              <span className="mb-0.5 block text-[11px] text-ink-faint">
                {titles?.[hovered] ?? labels[hovered]}
              </span>
              {series.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="font-semibold text-ink">
                    {formatValue(s.values[hovered] ?? 0)}
                  </span>
                  <span className="text-ink-muted">{s.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 flex gap-3">
        <div className="w-[2.2rem] shrink-0" aria-hidden />
        <div className="relative min-w-0 flex-1 h-4">
          {labels.map((label, i) => (
            <span
              key={label + i}
              className={cn(
                'absolute top-0 whitespace-nowrap text-[11px] transition-colors',
                hovered === i ? 'font-semibold text-ink' : 'text-ink-faint',
                // The end labels anchor to the edges; a centred one would hang off.
                i === 0 ? 'left-0' : i === labels.length - 1 ? 'right-0' : '-translate-x-1/2',
              )}
              style={i === 0 || i === labels.length - 1 ? undefined : { left: `${x(i)}%` }}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* The curve carries no printed values, so keep them reachable. */}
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
                {series.map((s) => <td key={s.key}>{formatValue(s.values[i] ?? 0)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** The smallest supplied step that keeps the gridlines to five or fewer. */
function chooseStep(peak: number, sizes: number[]) {
  const ordered = [...sizes].sort((a, b) => a - b)
  return ordered.find((size) => Math.ceil(peak / size) <= 4) ?? ordered[ordered.length - 1]!
}

/** A round-numbered gridline step, four or five lines regardless of the magnitude. */
function niceStep(peak: number) {
  if (peak <= 0) return 1
  const rough = peak / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const normalised = rough / magnitude
  const snapped = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10
  return snapped * magnitude
}

/**
 * Monotone cubic through the points, as an SVG path.
 *
 * Tangents are Fritsch-Carlson: a segment whose neighbours disagree in direction gets a
 * flat tangent, which is what stops the curve bulging past the points around it.
 */
function smoothPath(points: [number, number][]) {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0]![0]} ${points[0]![1]}`

  const n = points.length
  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    slopes.push((y1 - y0) / (x1 - x0 || 1))
  }

  const tangents: number[] = new Array(n)
  tangents[0] = slopes[0]!
  tangents[n - 1] = slopes[n - 2]!
  for (let i = 1; i < n - 1; i++) {
    const previous = slopes[i - 1]!
    const next = slopes[i]!
    tangents[i] = previous * next <= 0 ? 0 : (previous + next) / 2
  }

  // Clamp so a tangent cannot carry the curve past the next point.
  for (let i = 0; i < n - 1; i++) {
    const slope = slopes[i]!
    if (slope === 0) {
      tangents[i] = 0
      tangents[i + 1] = 0
      continue
    }
    const a = tangents[i]! / slope
    const b = tangents[i + 1]! / slope
    const magnitude = Math.hypot(a, b)
    if (magnitude > 3) {
      tangents[i] = ((3 / magnitude) * a) * slope
      tangents[i + 1] = ((3 / magnitude) * b) * slope
    }
  }

  let d = `M ${points[0]![0]} ${points[0]![1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const dx = (x1 - x0) / 3
    d += ` C ${x0 + dx} ${y0 + dx * tangents[i]!},`
      + ` ${x1 - dx} ${y1 - dx * tangents[i + 1]!},`
      + ` ${x1} ${y1}`
  }
  return d
}
