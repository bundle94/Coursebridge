import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, MoreVertical, Radio } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/ui/EmptyState'
import { InfoTooltip } from '../../components/ui/InfoTooltip'
import { liveApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { usePreferences } from '../../store/preferences'
import { cn } from '../../lib/cn'
import type { LiveClass } from '../../lib/types'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/**
 * The timeline covers the whole day. It used to run 07-21 and pin anything outside that
 * to the nearest end, which put a class at 01.00 in the 07.00 row - a wrong time, stated
 * confidently. A creator can schedule at any hour, so every hour gets a row.
 */
const FIRST_HOUR = 0
const LAST_HOUR = 23
const HOURS = LAST_HOUR - FIRST_HOUR + 1

/** Pixels per hour. A block's height is its duration, so 90 minutes is 1.5 of these. */
const HOUR_HEIGHT = 56
/** Enough for the title line, so a 15-minute class is still readable. */
const MIN_BLOCK_HEIGHT = 26

/** The calendar day an instant falls on in the viewer's zone, as YYYY-MM-DD. */
function dayKeyIn(date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(date)
}

const keyOf = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/**
 * A schedule: the chosen day's classes on the left, the month and its hours on the right.
 *
 * The same board serves both sides of the product. A creator sees only what they host -
 * the calendar endpoint also returns what they are enrolled in as a student, which does
 * not belong on the board they teach from - while a student sees every class they may
 * attend, hosted by whoever.
 */
export function ClassBoard({
  viewerId,
  hostedOnly,
  onChanged,
  reloadKey,
}: {
  /** The signed-in user, so their own classes can be told from everyone else's. */
  viewerId: string
  /** Creator view: drop anything this person is merely enrolled in. */
  hostedOnly?: boolean
  onChanged: () => void
  /** Bumped by the page when a class is scheduled, so the board refetches. */
  reloadKey: number
}) {
  const timeZone = usePreferences((state) => state.preferences?.timeZoneId)
  const today = new Date()

  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const [selected, setSelected] = useState(() => dayKeyIn(today, timeZone))
  const [loaded, setLoaded] = useState<{ key: string; classes: LiveClass[] } | null>(null)

  const viewKey = `${view.year}-${view.month}-${reloadKey}`

  useEffect(() => {
    let live = true

    // Padded two days each end: the month's edges in the viewer's zone are not the same
    // instants as they are here.
    const from = new Date(view.year, view.month, 1)
    from.setDate(from.getDate() - 2)
    const to = new Date(view.year, view.month + 1, 1)
    to.setDate(to.getDate() + 2)

    void liveApi
      .calendar(from, to)
      .then((all) => live && setLoaded({
        key: viewKey,
        classes: hostedOnly ? all.filter((c) => c.hostId === viewerId) : all,
      }))
      .catch(() => live && setLoaded({ key: viewKey, classes: [] }))

    return () => {
      live = false
    }
  }, [view.year, view.month, viewKey, viewerId, hostedOnly])

  const classes = loaded?.key === viewKey ? loaded.classes : null

  const byDay = useMemo(() => {
    const map = new Map<string, LiveClass[]>()
    for (const item of classes ?? []) {
      const key = dayKeyIn(new Date(item.scheduledFor), timeZone)
      const bucket = map.get(key)
      if (bucket) bucket.push(item)
      else map.set(key, [item])
    }
    return map
  }, [classes, timeZone])

  /**
   * The chosen day's classes, still-to-come first and soonest at the top, then the
   * finished ones most recent first. Scoped to the day rather than the month so the two
   * panels answer the same question - picking the 30th and still reading a month of
   * cards made the day strip look broken.
   */
  // Read from the render's own clock rather than calling Date.now() inside the memo:
  // the compiler treats that as an impure call during render.
  const nowMs = today.getTime()

  // Memoised because the ordering below depends on it: `?? []` would hand back a new
  // array identity every render and recompute the sort each time.
  const onThisDay = useMemo(() => byDay.get(selected) ?? [], [byDay, selected])

  const ordered = useMemo(() => {
    if (!classes) return null
    const now = nowMs
    const endOf = (c: LiveClass) =>
      new Date(c.scheduledFor).getTime() + c.durationMinutes * 60_000
    const live = onThisDay.filter((c) => endOf(c) > now && c.status !== 'Cancelled')
    const done = onThisDay.filter((c) => !(endOf(c) > now && c.status !== 'Cancelled'))
    live.sort((a, b) => +new Date(a.scheduledFor) - +new Date(b.scheduledFor))
    done.sort((a, b) => +new Date(b.scheduledFor) - +new Date(a.scheduledFor))
    return [...live, ...done]
  }, [classes, onThisDay, nowMs])

  const hours = Array.from({ length: HOURS }, (_, i) => FIRST_HOUR + i)

  /**
   * Each class placed against the hour grid: a block starts where it starts and is as
   * tall as it is long, so 01.00-02.30 reaches halfway through the 02.00 band instead of
   * sitting inside the 01.00 one. Classes that clash are dealt onto side-by-side lanes.
   */
  const placed = useMemo(() => {
    const spans = onThisDay
      .map((item) => {
        const start = hourIn(item.scheduledFor, timeZone) * 60 + minuteIn(item.scheduledFor, timeZone)
        // A class running past midnight stops at the bottom; the rest belongs to tomorrow.
        const end = Math.min(start + item.durationMinutes, HOURS * 60)
        return { item, start, end }
      })
      .sort((a, b) => a.start - b.start || a.end - b.end)

    // Lanes are worked out per clash, not per day: a lone morning class should stay full
    // width even when two evening ones overlap each other.
    type Block = { item: LiveClass; start: number; end: number; lane: number; lanes: number }
    const blocks: Block[] = []
    let cluster: Block[] = []
    let clusterEnd = -1

    const flush = () => {
      const lanes = cluster.reduce((max, block) => Math.max(max, block.lane + 1), 1)
      for (const block of cluster) blocks.push({ ...block, lanes })
      cluster = []
    }

    for (const span of spans) {
      if (span.start >= clusterEnd) flush()
      // Greedy: reuse the first lane that has finished before this class begins.
      let lane = 0
      while (cluster.some((block) => block.lane === lane && block.end > span.start)) lane++
      cluster.push({ ...span, lane, lanes: 1 })
      clusterEnd = Math.max(clusterEnd, span.end)
    }
    flush()

    return blocks.map(({ item, start, end, lane, lanes }) => ({
      item,
      lane,
      lanes,
      top: (start / 60) * HOUR_HEIGHT,
      height: Math.max(MIN_BLOCK_HEIGHT, ((end - start) / 60) * HOUR_HEIGHT - 4),
    }))
  }, [onThisDay, timeZone])

  /**
   * A full day does not fit the box, so an evening class would sit below the fold with an
   * empty morning showing. Open on the day's first class; days with nothing stay at midnight.
   */
  const timelineRef = useRef<HTMLDivElement | null>(null)
  const firstTop = placed.length ? Math.min(...placed.map((block) => block.top)) : null

  useEffect(() => {
    const box = timelineRef.current
    if (!box) return
    box.scrollTop = firstTop === null ? 0 : Math.max(0, firstTop - 6)
  }, [firstTop, selected])

  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)

  const shiftYear = (by: number) => {
    const year = view.year + by
    setView((v) => ({ ...v, year }))
    // Same day of the same month, so stepping a year does not also change the month.
    setSelected(keyOf(year, view.month, 1))
  }

  const shiftMonth = (month: number) => {
    setView((v) => ({ ...v, month }))
    // Land on the first day that has anything, so a month change is not a dead end.
    setSelected(keyOf(view.year, month, 1))
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
      {/* Left: the chosen day's classes */}
      <div className="space-y-3">
        {/*
          Names the day the cards belong to. Without it the column silently changes
          content when the day strip is touched, and there is nothing on screen saying
          which day you are looking at.
        */}
        <h2 className="font-display text-[15px] font-semibold text-ink">
          {new Date(`${selected}T12:00:00`).toLocaleDateString('en-IE', {
            weekday: 'long', day: 'numeric', month: 'long',
          })}
        </h2>

        {ordered === null ? (
          <>
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </>
        ) : ordered.length === 0 ? (
          <EmptyState
            icon={<Radio className="h-5 w-5" />}
            title="Nothing on this day"
            description={
              hostedOnly
                ? 'Pick a day with a dot under it, or schedule a class for this one.'
                : 'Pick a day with a dot under it. Classes appear here when a creator schedules one for a course you are on.'
            }
          />
        ) : (
          ordered.map((item) => (
            <ClassCard
              key={item.id}
              liveClass={item}
              timeZone={timeZone}
              isHost={item.hostId === viewerId}
              showHost={!hostedOnly}
              onChanged={onChanged}
            />
          ))
        )}
      </div>

      {/*
        Right: the calendar. min-w-0 matters here: a grid item defaults to min-width
        auto, so the wide day strip inside would push this track past 1fr and give the
        whole page a horizontal scrollbar instead of scrolling within itself.
      */}
      <section className="card min-w-0 p-5">
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-ink">Calendar</h2>
          {/* The month strip below only moves within a year, so without these a series
              running into January is unreachable from December. */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftYear(-1)}
              aria-label={`Go to ${view.year - 1}`}
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-sunken hover:text-ink"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="rounded-full border border-line px-4 py-1.5 text-[13px] font-medium text-ink">
              {MONTHS[view.month]} {view.year}
            </span>
            <button
              type="button"
              onClick={() => shiftYear(1)}
              aria-label={`Go to ${view.year + 1}`}
              className="rounded-lg p-1.5 text-ink-muted transition hover:bg-sunken hover:text-ink"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Months. The ones either side read as context rather than as choices you cannot make. */}
        <div className="-mx-1 mb-3 flex gap-5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {MONTHS.map((name, index) => (
            <button
              key={name}
              onClick={() => shiftMonth(index)}
              aria-pressed={index === view.month}
              className={cn(
                'shrink-0 text-[14px] transition',
                index === view.month
                  ? 'font-semibold text-teal-700'
                  : 'text-ink-faint hover:text-ink',
              )}
            >
              {name}
            </button>
          ))}
        </div>

        {/* Days */}
        <div className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {days.map((day) => {
            const key = keyOf(view.year, view.month, day)
            const has = (byDay.get(key)?.length ?? 0) > 0
            const isSelected = key === selected
            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                aria-pressed={isSelected}
                aria-label={`${day} ${MONTHS[view.month]}${has ? ', has classes' : ''}`}
                className={cn(
                  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] tabular-nums transition',
                  isSelected
                    ? 'bg-teal-600 font-semibold text-white'
                    : 'text-ink-muted hover:bg-sunken',
                )}
              >
                {day}
                {/* A dot, not a ring: the ring is the selection, and two rings on one
                    circle cannot be told apart at this size. */}
                {has && !isSelected && (
                  <span className="absolute bottom-1 h-1 w-1 rounded-full bg-amber-600" />
                )}
              </button>
            )
          })}
        </div>

        {/* The selected day, hour by hour */}
        <div ref={timelineRef} className="mt-3 max-h-[460px] overflow-y-auto scrollbar-slim pr-1">
          <div className="relative flex gap-4" style={{ height: HOURS * HOUR_HEIGHT }}>
            {/* The hour labels, one band each. */}
            <div className="relative w-14 shrink-0">
              {hours.map((hour) => (
                <span
                  key={hour}
                  data-hour={hour}
                  className="absolute left-0 pt-1 text-[13px] font-medium tabular-nums text-ink-muted"
                  style={{ top: (hour - FIRST_HOUR) * HOUR_HEIGHT }}
                >
                  {String(hour).padStart(2, '0')}.00
                </span>
              ))}
            </div>

            {/* The lane the blocks are positioned in. */}
            <div className="relative min-w-0 flex-1">
              {hours.map((hour) => (
                <span
                  key={hour}
                  aria-hidden
                  className="absolute inset-x-0 border-t border-dashed border-line/70"
                  style={{ top: (hour - FIRST_HOUR) * HOUR_HEIGHT }}
                />
              ))}

              {placed.map(({ item, top, height, lane, lanes }) => (
                <TimelineBlock
                  key={item.id}
                  liveClass={item}
                  timeZone={timeZone}
                  // Under about an hour there is no room for a second line, and a clipped
                  // half-line of text reads as a rendering fault.
                  compact={height < 44}
                  style={{
                    top,
                    height,
                    left: `${(lane / lanes) * 100}%`,
                    width: `calc(${100 / lanes}% - 4px)`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

/** The hour a class starts, in the viewer's zone. Always 0-23, so it always has a row. */
function hourIn(iso: string, timeZone?: string) {
  const text = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', hour12: false, ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso))
  // "24" is how en-GB spells midnight at the end of a day; it is hour 0.
  return Number(text) % 24
}

/** The minute past the hour a class starts, in the viewer's zone. */
function minuteIn(iso: string, timeZone?: string) {
  const text = new Intl.DateTimeFormat('en-GB', {
    minute: '2-digit', hour12: false, ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso))
  return Number(text)
}

function clockIn(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso)).replace(':', '.')
}

function TimelineBlock({
  liveClass,
  timeZone,
  style,
  compact,
}: {
  liveClass: LiveClass
  timeZone?: string
  /** Where it sits on the hour grid, and how tall its duration makes it. */
  style: React.CSSProperties
  /** Too short for two lines: title and time share one row instead. */
  compact?: boolean
}) {
  const start = clockIn(liveClass.scheduledFor, timeZone)
  const end = clockIn(
    new Date(new Date(liveClass.scheduledFor).getTime() + liveClass.durationMinutes * 60_000).toISOString(),
    timeZone,
  )

  return (
    <div
      className="absolute flex items-start gap-2 overflow-hidden rounded-lg bg-teal-50 px-3 py-1.5"
      style={style}
    >
      {compact ? (
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate text-[13px] font-semibold text-ink">{liveClass.title}</span>
          <span className="shrink-0 text-[11.5px] tabular-nums text-ink-muted">
            {start} - {end}
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-ink">
            {liveClass.title}
          </span>
          <span className="mt-0.5 block text-[12px] tabular-nums text-ink-muted">
            {start} - {end}
          </span>
        </span>
      )}
      <MoreVertical className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
    </div>
  )
}

/** One class, as the cards down the left. */
function ClassCard({
  liveClass, timeZone, isHost, showHost, onChanged,
}: {
  liveClass: LiveClass
  timeZone?: string
  /** Hosting it or attending it: only the host opens the room or ends the class. */
  isHost: boolean
  /**
   * Off on the creator's board, where every card is their own class and their own face
   * on all of them says nothing. On the student board it is the one thing that does.
   */
  showHost: boolean
  onChanged: () => void
}) {
  const endsAt = new Date(new Date(liveClass.scheduledFor).getTime() + liveClass.durationMinutes * 60_000)
  const isOver = liveClass.status === 'Ended' || liveClass.status === 'Cancelled' || endsAt <= new Date()
  const live = liveClass.status === 'Live' && !isOver

  const endClass = async () => {
    try {
      await liveApi.end(liveClass.id)
      toast.success('Class ended.')
      onChanged()
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  return (
    <article className={cn('rounded-2xl p-5', isOver ? 'bg-sunken' : 'bg-teal-500/90')}>
      <div className="flex items-center gap-2">
        {showHost ? (
          <>
            <Avatar name={liveClass.hostName} src={liveClass.hostAvatarUrl} size="sm" ring />
            <span className={cn('min-w-0 flex-1 truncate text-[13px] font-medium', isOver ? 'text-ink-muted' : 'text-white')}>
              {liveClass.hostName}
              {isHost && <span className={isOver ? ' text-ink-faint' : ' text-white/70'}> (you)</span>}
            </span>
          </>
        ) : (
          // Keeps the badge and the button where they are on every card.
          <span className="min-w-0 flex-1" />
        )}

        {live && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            Live
          </span>
        )}

        {/* A finished class has no room worth opening. The host opens it; everyone else
            joins a live one or waits in the lobby for a scheduled one. */}
        {!isOver && (
          <Link
            to={`/app/live/${liveClass.id}/room`}
            className="shrink-0 rounded-full bg-amber-500 px-3 py-1.5 text-[12.5px] font-semibold text-white transition hover:bg-amber-600"
          >
            {isHost ? 'Open room' : live ? 'Join now' : 'Enter lobby'}
          </Link>
        )}
      </div>

      {/*
        The blurb is no longer on the card, so the title's tooltip is the only place the
        creator's "what will you cover?" text can be read.
        tabIndex makes the heading reachable by keyboard, which is the only way the panel
        opens without a pointer.
      */}
      {liveClass.description ? (
        <InfoTooltip
          title="What it covers"
          placement="bottom"
          align="left"
          className="mt-3 w-full"
          trigger={
            <h3
              tabIndex={0}
              className={cn(
                'w-full rounded text-left font-display text-[16px] font-semibold leading-snug',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                isOver ? 'text-ink' : 'text-white',
              )}
            >
              {liveClass.title}
            </h3>
          }
        >
          {liveClass.description}
        </InfoTooltip>
      ) : (
        <h3 className={cn('mt-3 font-display text-[16px] font-semibold leading-snug', isOver ? 'text-ink' : 'text-white')}>
          {liveClass.title}
        </h3>
      )}

      {/* The blurb used to live here, clamped to two lines. It is in the title's tooltip
          now, so this line says which course the class belongs to instead. */}
      <p className={cn('mt-1 truncate text-[13.5px] leading-relaxed', isOver ? 'text-ink-muted' : 'text-white/85')}>
        {liveClass.courseTitle}
      </p>

      <div className="mt-4 flex items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink">
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          {clockIn(liveClass.scheduledFor, timeZone)} · {liveClass.durationMinutes} min
        </span>

        {live && isHost && (
          <button
            onClick={() => void endClass()}
            className="rounded-full bg-surface/90 px-3 py-1.5 text-[12.5px] font-medium text-ink transition hover:bg-surface"
          >
            End
          </button>
        )}
      </div>
    </article>
  )
}
