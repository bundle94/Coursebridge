import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ChevronLeft, ChevronRight, Radio } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { liveApi } from '../../api/endpoints'
import { usePreferences } from '../../store/preferences'
import { useAuth } from '../../store/auth'
import { InfoTooltip } from '../../components/ui/InfoTooltip'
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
  // Padded to a full six rows, not merely to a whole week. A 28-day February needs four
  // rows and a 31-day month starting on a Saturday needs six; without this the card
  // changes height as you page through the year.
  for (let day = 1; cells.length < 42; day++) {
    cells.push({ day, key: null })
  }

  const todayKey = dayKeyIn(today, timeZone)

  // Only days still to come are marked, so the legend has to count those rather than
  // every day that ever held a class.
  const upcomingDays = [...byDay.keys()].filter((key) => key >= todayKey).length

  if (selected) {
    return (
      <Face view={selected}>
        <DayClasses
          dayKey={selected}
          classes={byDay.get(selected) ?? []}
          timeZone={timeZone}
          onBack={() => setSelected(null)}
        />
      </Face>
    )
  }

  return (
    <Face view="grid">
    <section className="p-5">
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
            // Same box as a real day, not bare text: a row is as tall as its tallest
            // cell, so a month with more leading blanks would otherwise come out a
            // different height from one with fewer.
            return (
              <span key={`pad-${i}`} className="py-1" aria-hidden>
                <span className="mx-auto flex h-7 w-7 items-center justify-center text-[12.5px] text-ink-faint/45">
                  {cell.day}
                </span>
              </span>
            )
          }

          // A day that has been and gone is left as a plain number. The class it held
          // cannot be joined or planned for, so circling it only invites a tap that
          // leads nowhere useful. YYYY-MM-DD compares lexicographically, which is also
          // chronologically.
          const isPast = cell.key < todayKey
          const scheduled = isPast ? 0 : (byDay.get(cell.key)?.length ?? 0)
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
          {upcomingDays > 0
            ? 'Days with a live class — tap one to see it'
            : byDay.size === 0
              // Nothing at all, versus everything already over: the second is a
              // different fact, and "no classes this month" would read as wrong to
              // somebody who attended one on the 3rd.
              ? 'No classes this month'
              : 'No upcoming classes this month'}
        </p>
      )}
    </section>
    </Face>
  )
}

/**
 * The card both views live in, pinned to the height of a six-row month.
 *
 * Fixed rather than fitted: a day with one class is far shorter than the grid, and
 * letting the card shrink would jerk everything below it up the page the moment you
 * tapped a date. A day with more classes than fit scrolls inside instead.
 */
function Face({ view, children }: { view: string; children: React.ReactNode }) {
  return (
    <section className="card h-[369px] overflow-hidden">
      <motion.div
        // Keyed on the view so swapping grid for day list replays the animation.
        key={view}
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="h-full overflow-y-auto scrollbar-slim"
      >
        {children}
      </motion.div>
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
  // Joining a class is a Pro permission. Someone on Free can see what is scheduled -
  // that is the point of a calendar - but following the link would only land them on a
  // page that turns them away, so say why here instead.
  const { can } = useAuth()
  const canJoin = can('JoinLiveClass')
  // Parsed as midday so the label cannot slide into the neighbouring day.
  const heading = new Date(`${dayKey}T12:00:00`).toLocaleDateString('en-IE', {
    weekday: 'long', day: 'numeric', month: 'long',
  })

  /** Split so the chip can stack the clock over the meridiem, as "09:00" above "AM". */
  const timeParts = (iso: string) => {
    const text = new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit', minute: '2-digit', hour12: true, ...(timeZone ? { timeZone } : {}),
    })
    const [clockPart, meridiem] = text.split(' ')
    return { clock: clockPart ?? text, meridiem: meridiem ?? '' }
  }

  return (
    <section className="p-5">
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
              {/* Time first, in the same chip the recommendation rows use for a cover:
                  the start time is what you scan a day's list for. */}
              <ClassRow canJoin={canJoin} classId={liveClass.id}>
                <span className="flex h-11 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-sunken leading-none">
                  <span className="text-[12px] font-semibold tabular-nums text-ink">
                    {timeParts(liveClass.scheduledFor).clock}
                  </span>
                  <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-faint">
                    {timeParts(liveClass.scheduledFor).meridiem}
                  </span>
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink transition group-hover:text-teal-700">
                      {liveClass.title}
                    </span>
                    {liveClass.status === 'Live' && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-teal-700">
                        <Radio className="h-3 w-3" />
                        Live
                      </span>
                    )}
                  </span>

                  <span className="mt-0.5 block truncate text-[12px] text-ink-faint">
                    {liveClass.courseTitle}
                  </span>

                  <span className="mt-1.5 flex items-center gap-1.5">
                    <Avatar name={liveClass.hostName} src={liveClass.hostAvatarUrl} size="xs" />
                    <span className="truncate text-[12px] text-ink-muted">{liveClass.hostName}</span>
                  </span>
                </span>
              </ClassRow>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * A class row, linked for those who can join and explained for those who cannot.
 *
 * The tooltip wraps the whole row rather than sitting beside it: the row is the thing
 * being hovered, and a question mark next to every class would be three or four of them
 * stacked down a narrow card.
 */
function ClassRow({
  canJoin, classId, children,
}: { canJoin: boolean; classId: string; children: React.ReactNode }) {
  if (canJoin) {
    // Straight into that class's own room rather than the list of all of them: you
    // clicked a specific class on a specific day, so the list is a detour.
    return (
      <Link to={`/app/live/${classId}/room`} className="group flex gap-3">
        {children}
      </Link>
    )
  }

  return (
    <InfoTooltip
      className="w-full"
      placement="bottom"
      align="left"
      title="Live classes are on Pro"
      trigger={<span className="group flex w-full cursor-default gap-3 opacity-80">{children}</span>}
      action={{ label: 'Upgrade', to: '/billing' }}
    >
      Your plan covers the catalogue, your lessons and your progress. Joining a class in
      the browser is part of Pro.
      You can keep seeing what is scheduled either way.
    </InfoTooltip>
  )
}
