import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, PlayCircle } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { StarRating } from '../../components/ui/StarRating'
import { duration, money } from '../../lib/format'
import { resolveMedia } from '../../lib/media'
import type { Promo } from '../../lib/types'

/**
 * A course from the catalogue, shown in the player's place.
 *
 * It occupies the same 16:9 box the video would, so starting and finishing a promo does
 * not shunt the page around. The skip control appears on a timer the server sets rather
 * than one the client picks, but nothing here traps anyone: the lesson list, the course
 * and the rest of the app stay reachable the whole time.
 */
export function CoursePromo({
  promo,
  label,
  onDone,
  doneLabel,
}: {
  promo: Promo
  /** Why this is on screen, e.g. "Before this lesson". */
  label: string
  onDone: () => void
  doneLabel: string
}) {
  const [remaining, setRemaining] = useState(promo.skipAfterSeconds)

  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setRemaining((n) => n - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [remaining])

  const course = promo.course

  return (
    <section
      aria-label="Course promotion"
      className="relative flex aspect-video w-full flex-col justify-end overflow-hidden rounded-2xl bg-stage-900"
    >
      {course.thumbnailUrl ? (
        <img
          src={resolveMedia(course.thumbnailUrl)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-teal-800 to-stage-900" aria-hidden />
      )}

      <div className="absolute left-4 top-4 flex items-center gap-2">
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-white/90">
          {label}
        </span>
        <Badge tone="amber">{course.category}</Badge>
      </div>

      <div className="relative p-5 sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
          {promo.reason}
        </p>

        <h3 className="mt-2 max-w-xl font-display text-[22px] font-semibold leading-snug text-white sm:text-[26px]">
          {course.title}
        </h3>

        {course.summary && (
          <p className="mt-1.5 line-clamp-2 max-w-xl text-[14px] leading-relaxed text-white/75">
            {course.summary}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-4 text-[13px] text-white/75">
          <span className="inline-flex items-center gap-1.5">
            <Avatar name={course.creator.fullName} src={course.creator.avatarUrl} size="xs" />
            {course.creator.fullName}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <PlayCircle className="h-3.5 w-3.5" />
            {course.lessonCount} lessons
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {duration(course.totalDurationSeconds)}
          </span>
          {course.reviewCount > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <StarRating value={course.averageRating ?? 0} size="xs" />
              <span className="font-semibold text-white">
                {(course.averageRating ?? 0).toFixed(1)}
              </span>
            </span>
          )}
          <span className="font-semibold text-white">
            {course.isFree ? 'Free' : money(course.price, course.currency)}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link to={`/app/courses/${course.slug}`}>
            <Button variant="accent">
              See the course
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>

          {remaining > 0 ? (
            <span className="rounded-xl border border-white/25 px-4 py-2 text-[13.5px] tabular-nums text-white/70">
              {doneLabel} in {remaining}s
            </span>
          ) : (
            <button
              onClick={onDone}
              className="rounded-xl border border-white/30 px-4 py-2 text-[13.5px] font-medium
                         text-white transition hover:bg-white/10"
            >
              {doneLabel}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
