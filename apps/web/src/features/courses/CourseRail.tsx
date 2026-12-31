import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { CoverArt, PlayBadge } from '../../components/CourseCard'
import { Skeleton } from '../../components/ui/Skeleton'
import { duration } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { CourseListItem } from '../../lib/types'

/**
 * A horizontal row of course cards with arrow paging.
 *
 * Shared by every recommendation row on the catalogue, so they scroll, snap and disable
 * their arrows identically - three hand-rolled scrollers would drift apart on the first
 * change to any of them.
 */
export function CourseRail({
  title,
  pills,
  courses,
  footnote,
}: {
  title: string
  /** Optional controls under the heading - the category tabs, for instance. */
  pills?: React.ReactNode
  /** Null while loading. */
  courses: CourseListItem[] | null
  /** The line under each title. */
  footnote: (course: CourseListItem) => string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  /**
   * Which arrows are usable. The tolerance is not cosmetic: the track is padded by 4px
   * so card hovers are not clipped, and snapping rests the first card at that offset
   * rather than at zero. Fractional device pixels need the slack too.
   */
  const measure = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    const edge = 8
    const max = el.scrollWidth - el.clientWidth
    setEdges({ start: el.scrollLeft <= edge, end: el.scrollLeft >= max - edge })
  }, [])

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const frame = requestAnimationFrame(measure)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [measure, courses])

  const nudge = (direction: -1 | 1) => {
    const el = trackRef.current
    if (!el) return
    // Just under a full view, so the card at the edge stays partly visible and the row
    // reads as continuous rather than paging through separate screens.
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  // A heading over an empty rail is worse than no section at all.
  if (courses !== null && courses.length === 0) return null

  return (
    <section className="card mb-3 p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[19px] font-semibold tracking-tight text-ink">{title}</h2>
          {pills && <div className="mt-2.5 flex flex-wrap gap-2">{pills}</div>}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ArrowButton direction="left" disabled={edges.start} onClick={() => nudge(-1)} />
          <ArrowButton direction="right" disabled={edges.end} onClick={() => nudge(1)} />
        </div>
      </div>

      <div
        ref={trackRef}
        onScroll={measure}
        // snap-x without mandatory: strict snapping fights programmatic scrolling and
        // pulls the track back to the first card. Scrollbar hidden - the arrows are the
        // control, and a bar under the cards fights the card shadows.
        className="-mx-1 flex snap-x gap-4 overflow-x-auto scroll-smooth px-1 pb-1
                   [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {courses === null
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="w-[232px] shrink-0">
                <Skeleton className="aspect-[16/9] w-full rounded-xl" />
                <Skeleton className="mt-3 h-3 w-16" />
                <Skeleton className="mt-2 h-4 w-4/5" />
              </div>
            ))
          : courses.map((course) => (
              <Link
                key={course.id}
                to={`/app/courses/${course.slug}`}
                className="group w-[232px] shrink-0 snap-start"
              >
                <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-line">
                  <CoverArt
                    title={course.title}
                    category={course.category}
                    src={course.thumbnailUrl}
                    compact
                  />
                  <PlayBadge size="sm" />
                  {course.totalDurationSeconds > 0 && (
                    <span
                      className="absolute bottom-0 right-0 rounded-tl-lg bg-stage-900/85 px-2 py-1
                                 text-[12px] font-medium tabular-nums text-white"
                    >
                      {duration(course.totalDurationSeconds)}
                    </span>
                  )}
                </div>

                <p className="mt-2.5 text-[13px] text-ink-faint">Course</p>
                <h3 className="mt-0.5 line-clamp-2 font-display text-[15px] font-semibold leading-snug text-ink transition-colors group-hover:text-teal-700">
                  {course.title}
                </h3>
                <p className="mt-1.5 truncate text-[13px] text-ink-muted">{footnote(course)}</p>
              </Link>
            ))}
      </div>
    </section>
  )
}

function ArrowButton({
  direction,
  disabled,
  onClick,
}: {
  direction: 'left' | 'right'
  disabled: boolean
  onClick: () => void
}) {
  const Icon = direction === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === 'left' ? 'Previous' : 'More'}
      className={cn(
        'flex h-9 w-9 items-center justify-center rounded-full border transition',
        disabled
          ? 'cursor-not-allowed border-line bg-sunken text-ink-faint'
          : 'border-line bg-surface text-ink hover:bg-sunken',
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}
