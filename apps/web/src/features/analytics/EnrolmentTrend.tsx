import { useMemo, useState } from 'react'
import { TrendChart } from '../../components/ui/TrendChart'
import { Select } from '../../components/ui/Select'

/** The one validated hue the brand uses for a primary series. */
const TEAL = '#0D8F80'

type Grain = 'day' | 'week' | 'month'
type RangeKey = '7d' | '30d' | '12w' | '12m'

/**
 * The window and the bucket size are separate: two of these count days and differ only in
 * how far back they reach, so the key identifies the range and `grain` says how to cut it.
 */
const RANGES: { key: RangeKey; label: string; grain: Grain; buckets: number }[] = [
  { key: '7d', label: 'Last 7 days', grain: 'day', buckets: 7 },
  { key: '30d', label: 'Last 30 days', grain: 'day', buckets: 30 },
  { key: '12w', label: 'Last 12 weeks', grain: 'week', buckets: 12 },
  { key: '12m', label: 'Last 12 months', grain: 'month', buckets: 12 },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Midnight local, so a bucket is a day as the reader experienced it, not as UTC did. */
function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Monday, matching the calendar elsewhere in the product. */
function startOfWeek(d: Date) {
  const day = startOfDay(d)
  const shift = (day.getDay() + 6) % 7
  day.setDate(day.getDate() - shift)
  return day
}

/**
 * The buckets a range covers, oldest first, each with the label the axis shows.
 *
 * Built from today backwards rather than from the first enrolment: a course that sold
 * nothing last week should show a flat line at zero, not a chart that silently starts
 * at the last thing that happened.
 */
function buildBuckets(grain: Grain, count: number) {
  const now = new Date()
  const out: { start: Date; end: Date; label: string; title: string }[] = []

  for (let i = count - 1; i >= 0; i--) {
    let start: Date
    let end: Date

    if (grain === 'day') {
      start = startOfDay(now)
      start.setDate(start.getDate() - i)
      end = new Date(start)
      end.setDate(end.getDate() + 1)
    } else if (grain === 'week') {
      start = startOfWeek(now)
      start.setDate(start.getDate() - i * 7)
      end = new Date(start)
      end.setDate(end.getDate() + 7)
    } else {
      start = new Date(now.getFullYear(), now.getMonth() - i, 1)
      end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
    }

    const label =
      grain === 'month'
        ? MONTHS[start.getMonth()]
        : grain === 'week'
          ? `${start.getDate()} ${MONTHS[start.getMonth()]}`
          : String(start.getDate())

    const title =
      grain === 'month'
        ? `${MONTHS[start.getMonth()]} ${start.getFullYear()}`
        : grain === 'week'
          ? `Week of ${start.getDate()} ${MONTHS[start.getMonth()]}`
          : `${start.getDate()} ${MONTHS[start.getMonth()]}`

    out.push({ start, end, label, title })
  }

  return out
}

/**
 * Enrolments over time, as a line.
 *
 * Counted rather than cumulated: a running total only ever goes up, which makes every
 * course look healthy and hides the week the sign-ups stopped. The question a creator is
 * asking here is whether interest is growing, and only the per-period count answers it.
 *
 * Derived in the browser from the enrolment dates already on the page - no second request,
 * and switching range is instant.
 */
export function EnrolmentTrend({ enrolledAt }: { enrolledAt: string[] }) {
  const [rangeKey, setRangeKey] = useState<RangeKey>('12w')

  const { labels, titles, values, total } = useMemo(() => {
    const range = RANGES.find((r) => r.key === rangeKey)!
    const buckets = buildBuckets(range.grain, range.buckets)
    const stamps = enrolledAt.map((iso) => new Date(iso).getTime())

    const counts = buckets.map(
      (b) => stamps.filter((t) => t >= b.start.getTime() && t < b.end.getTime()).length,
    )

    return {
      labels: buckets.map((b) => b.label),
      titles: buckets.map((b) => b.title),
      values: counts,
      total: counts.reduce((a, b) => a + b, 0),
    }
  }, [enrolledAt, rangeKey])

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-ink">Enrolments over time</h3>
          <p className="mt-0.5 text-[13px] text-ink-faint">
            {total} {total === 1 ? 'enrolment' : 'enrolments'} in this period
          </p>
        </div>

        <Select<RangeKey>
          ariaLabel="Range"
          className="w-[160px]"
          value={rangeKey}
          options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
          onChange={setRangeKey}
        />
      </div>

      <TrendChart
        labels={labels}
        titles={titles}
        series={[{ key: 'enrolments', label: 'Enrolments', color: TEAL, values }]}
        height={220}
        // Counts are whole people; a gridline at 2.5 students would be nonsense.
        stepSizes={[1, 2, 5, 10, 25, 50, 100, 250]}
        formatValue={(n) => `${n} ${n === 1 ? 'enrolment' : 'enrolments'}`}
        // The gutter is four characters wide; the word belongs in the tooltip, not here.
        formatTick={(n) => String(n)}
        emptyMessage="Nobody enrolled in this period."
      />
    </section>
  )
}
