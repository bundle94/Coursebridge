import { useEffect, useState } from 'react'
import { TrendChart, type TrendSeries } from '../../components/ui/TrendChart'
import { Skeleton } from '../../components/ui/Skeleton'
import { Select } from '../../components/ui/Select'
import { enrollmentsApi } from '../../api/endpoints'
import { watchTime } from '../../lib/format'
import type { WatchRange, WatchSeries } from '../../lib/types'

/**
 * Validated categorical hues, in fixed order - the same set the course-topics donut uses,
 * so a category keeps its colour across the page. Three plus a neutral "Other": a fourth
 * hue cannot be kept distinguishable from these under deuteranopia.
 */
const HUES = ['#0D8F80', '#B8761F', '#7C5CBF'] as const
const OTHER = '#9AA3AE'

const RANGES: { key: WatchRange; label: string }[] = [
  { key: 'Week', label: 'This week' },
  { key: 'Month', label: 'This month' },
  { key: 'Year', label: 'This year' },
]

/**
 * Gridline steps that read as time: a quarter hour up to a full day. Decimal rounding
 * would put the axis at 17m and 33m, which is not how anyone thinks about watch time.
 */
const STEPS = [
  5 * 60, 15 * 60, 30 * 60,
  3600, 2 * 3600, 3 * 3600, 6 * 3600, 12 * 3600, 24 * 3600, 48 * 3600,
]

/** Axis gutter: whole hours once there are any, minutes while the history is short. */
const tick = (seconds: number) =>
  seconds === 0 ? '0' : seconds >= 3600 ? `${seconds / 3600}h` : `${Math.round(seconds / 60)}m`

export function WatchTrend() {
  const [range, setRange] = useState<WatchRange>('Week')
  // The range it was fetched for is held alongside it, so switching reads as loading
  // without the effect having to blank the state first.
  const [loaded, setLoaded] = useState<{ range: WatchRange; data: WatchSeries | null } | null>(null)

  useEffect(() => {
    let current = true

    void enrollmentsApi
      .watchSeries(range)
      .then((data) => current && setLoaded({ range, data }))
      .catch(() => current && setLoaded({ range, data: null }))

    return () => {
      current = false
    }
  }, [range])

  const data = loaded?.range === range ? loaded.data : null
  const failed = loaded?.range === range && loaded.data === null

  // An empty range still renders: hiding the card would take the dropdown with it, and a
  // quiet week is exactly when someone wants to switch to the month. Whether the card
  // belongs on the page at all is the caller's call - it knows about enrolments.
  if (failed) return null

  const series: TrendSeries[] = (data?.series ?? []).map((entry, i) => ({
    key: entry.category,
    label: entry.category,
    color: entry.category === 'Other' ? OTHER : HUES[i] ?? OTHER,
    values: entry.seconds,
  }))

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-ink">Learning time</h3>
          <p className="mt-0.5 text-[13px] text-ink-faint">
            Time spent per course category
          </p>
        </div>

        <div>
          <Select<WatchRange>
            id="watch-range"
            ariaLabel="Range"
            className="w-[150px]"
            value={range}
            options={RANGES.map((o) => ({ value: o.key, label: o.label }))}
            onChange={setRange}
          />
        </div>
      </div>

      {data === null ? (
        <Skeleton className="h-[220px] w-full rounded-xl" />
      ) : (
        <>
          <TrendChart
            labels={data.labels}
            series={series}
            formatValue={watchTime}
            formatTick={tick}
            stepSizes={STEPS}
            emptyMessage="Nothing watched in this period yet."
          />

          {series.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
              {series.map((s) => (
                <li key={s.key} className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
                  <span
                    aria-hidden
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.label}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
