import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Radio } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { liveApi } from '../../api/endpoints'
import { usePreferences } from '../../store/preferences'
import { cn } from '../../lib/cn'
import type { LiveClass } from '../../lib/types'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * The calendar day an instant falls on, in the viewer's chosen zone, as "YYYY-MM-DD".
 *
 * Bucketing has to happen in that zone rather than UTC: a class at 00:30 Dublin time in
 * summer is the previous day in UTC, and circling the wrong square is the one thing a
 * calendar must not do. en-CA is used purely because it formats as YYYY-MM-DD.
 */
function dayKeyIn(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(date)
}

const keyOf = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

export function ClassCalendar() {
  const timeZone = usePreferences((state) => state.preferences?.timeZoneId)

  const today = new Date()
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const [selected, setSelected] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ key: string; classes: LiveClass[] } | null>(null)

  const viewKey = `${view.year}-${view.month}`

  useEffect(() => {
    let current = true

    // Padded by two days at each end: the month's edges in the viewer's zone are not the
    // same instants as the month's edges here, and a class on the 1st must not be missed.
    const from = new Date(view.year, view.month, 1)
    from.setDate(from.getDate() - 2)
    const to = new Date(view.year, view.month + 1, 1)
    to.setDate(to.getDate() + 2)

    void liveApi
      .calendar(from, to)
      .then((classes) => current && setLoaded({ key: viewKey, classes }))
      .catch(() => current && setLoaded({ key: viewKey, classes: [] }))

    return () => {
      current = false
    }
  }, [view.year, view.month, viewKey])

  const classes = loaded?.key === viewKey ? loaded.classes : null

  // dayKey -> that day's classes, already in start order from the server.
  const byDay = useMemo(() => {
    const map = new Map<string, LiveClass[]>()
    for (const liveClass of classes ?? []) {
      const key = dayKeyIn(new Date(liveClass.scheduledFor), timeZone)
      const bucket = map.get(key)
      if (bucket) bucket.push(liveClass)
      else map.set(key, [liveClass])
    }
    return map
  }, [classes, timeZone])

  const monthName = new Date(view.year, view.month, 1)
    .toLocaleDateString('en-IE', { month: 'long', ...(view.year !== today.getFullYear() ? { year: 'numeric' } : {}) })

  const shift = (by: number) => {
    setSelected(null)
    setView((v) => {
      const next = new Date(v.year, v.month + by, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  if (selected) {
    return (
      <DayClasses
        dayKey={selected}
        classes={byDay.get(selected) ?? []}
        timeZone={timeZone}
        onBack={() => setSelected(null)}
      />
    )
  }

  // Leading blanks, then the month, then enough trailing days to finish the last week.
  const firstWeekday = new Date(view.year, view.month, 1).getDay()
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const cells: { day: number; key: string | null }[] = []

  const previousMonthDays = new Date(view.year, view.month, 0).getDate()
  for (let i = firstWeekday - 1; i >= 0; i--) {
    cells.push({ day: previousMonthDays - i, key: null })
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, key: keyOf(view.year, view.month, day) })
  }
  for (let day = 1; cells.length % 7 !== 0; day++) {
    cells.push({ day, key: null })
  }

  const todayKey = dayKeyIn(today, timeZone)

  return (
    <section className="card p-5">
      <header className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="Previous month"
          className="rounded-lg p-1 text-ink-faint transition hover:bg-sunken hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <h3 className="font-display text-[15px] font-semibold text-teal-800">{monthName}</h3>

        <button
          type="button"
          onClick={() => shift(1)}
          aria-label="Next month"
          className="rounded-lg p-1 text-ink-faint transition hover:bg-sunken hover:text-ink"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </header>

      <div className="grid grid-cols-7 gap-y-1">
        {WEEKDAYS.map((weekday) => (
          <span
            key={weekday}
            className="pb-1 text-center text-[11px] font-medium text-ink-faint"
          >
            {weekday}
          </span>
        ))}

        {cells.map((cell, i) => {
          if (!cell.key) {
            return (
              <span
                key={`pad-${i}`}
                className="py-1 text-center text-[12.5px] text-ink-faint/45"
                aria-hidden
              >
                {cell.day}
              </span>
            )
          }

          const scheduled = byDay.get(cell.key)?.length ?? 0
          const isToday = cell.key === todayKey

          const square = (
            <span
              className={cn(
                'mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[12.5px] tabular-nums',
                isToday ? 'bg-ink font-semibold text-white' : 'text-ink',
                // The brown ring marks a day with a class. Offset so it reads as a circle
                // around the number rather than a border on a filled chip.
                scheduled > 0 && 'ring-2 ring-amber-700 ring-offset-1 ring-offset-surface',
                scheduled > 0 && !isToday && 'font-semibold text-amber-800',
              )}
            >
              {cell.day}
            </span>
          )

          if (scheduled === 0) {
            return <span key={cell.key} className="py-1">{square}</span>
          }

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => setSelected(cell.key)}
              className="rounded-lg py-1 transition hover:bg-sunken"
              aria-label={`${scheduled} ${scheduled === 1 ? 'class' : 'classes'} on ${cell.key}`}
            >
              {square}
            </button>
          )
        })}
      </div>

      {classes === null ? (
        <Skeleton className="mt-3 h-4 w-2/3" />
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-faint">
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-amber-700"
          />
          {byDay.size === 0
            ? 'No classes this month'
            : 'Days with a live class — tap one to see it'}
        </p>
      )}
    </section>
  )
}

/** One day's classes, reached by tapping a circled date. */
function DayClasses({
  dayKey, classes, timeZone, onBack,
}: {
  dayKey: string
  classes: LiveClass[]
  timeZone?: string
  onBack: () => void
}) {
  // Parsed as midday so the label cannot slide into the neighbouring day.
  const heading = new Date(`${dayKey}T12:00:00`).toLocaleDateString('en-IE', {
    weekday: 'long', day: 'numeric', month: 'long',
  })

  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IE', {
      hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}),
    })

  return (
    <section className="card p-5">
      <header className="mb-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to the calendar"
          className="rounded-lg p-1 text-ink-faint transition hover:bg-sunken hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h3 className="font-display text-[15px] font-semibold text-ink">{heading}</h3>
      </header>

      {classes.length === 0 ? (
        <p className="text-[13.5px] text-ink-muted">Nothing scheduled on this day.</p>
      ) : (
        <ul className="space-y-4">
          {classes.map((liveClass) => (
            <li key={liveClass.id}>
              <Link to="/app/live" className="group block">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums text-amber-800">
                    <CalendarDays className="h-3 w-3" />
                    {time(liveClass.scheduledFor)}
                  </span>
                  {liveClass.status === 'Live' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-teal-700">
                      <Radio className="h-3 w-3" />
                      Live
                    </span>
                  )}
                </div>

                <p className="mt-1 text-[14px] font-medium leading-snug text-ink group-hover:text-teal-700">
                  {liveClass.title}
                </p>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-faint">
                  {liveClass.courseTitle}
                </p>

                <div className="mt-2 flex items-center gap-2">
                  <Avatar name={liveClass.hostName} src={liveClass.hostAvatarUrl} size="xs" />
                  <span className="text-[12.5px] text-ink-muted">{liveClass.hostName}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
