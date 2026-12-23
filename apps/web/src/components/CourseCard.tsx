import { Link } from 'react-router-dom'
import { Clock, PlayCircle, Star } from 'lucide-react'
import type { CourseListItem, EnrollmentState } from '../lib/types'
import { Avatar } from './ui/Avatar'
import { Badge } from './ui/Badge'
import { Progress } from './ui/Progress'
import { duration, money } from '../lib/format'
import { cn } from '../lib/cn'
import { resolveMedia } from '../lib/media'

/** Deterministic cover gradient, so a course without a thumbnail still looks intentional. */
function CoverArt({ title, category, src }: { title: string; category: string; src?: string | null }) {
  const palettes = [
    'from-teal-600 to-teal-800',
    'from-amber-400 to-amber-600',
    'from-stage-700 to-stage-900',
    'from-teal-500 to-stage-800',
    'from-amber-500 to-teal-700',
  ]
  const palette = palettes[[...title].reduce((a, c) => a + c.charCodeAt(0), 0) % palettes.length]

  if (src) return <img src={resolveMedia(src)} alt="" className="h-full w-full object-cover" />

  return (
    <div className={cn('relative flex h-full w-full items-end bg-gradient-to-br p-4', palette)}>
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(255,255,255,.5) 0, transparent 45%), radial-gradient(circle at 85% 70%, rgba(255,255,255,.3) 0, transparent 40%)',
        }}
        aria-hidden
      />
      <span className="relative text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
        {category}
      </span>
    </div>
  )
}

export function CourseCard({
  course,
  state,
  to,
}: {
  course: CourseListItem
  state?: EnrollmentState
  to?: string
}) {
  return (
    <Link
      to={to ?? `/app/courses/${course.slug}`}
      className="group card flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
    >
      <div className="relative h-52 overflow-hidden">
        <CoverArt title={course.title} category={course.category} src={course.thumbnailUrl} />
        <div className="absolute right-3 top-3">
          {course.isFree ? (
            <Badge tone="success">Free</Badge>
          ) : (
            <span className="rounded-full bg-surface/95 px-2.5 py-1 text-[12px] font-semibold text-ink shadow-sm">
              {money(course.price, course.currency)}
            </span>
          )}
        </div>
        {!course.isPublished && (
          <div className="absolute left-3 top-3">
            <Badge tone="amber">Draft</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-[16px] font-semibold leading-snug text-ink transition-colors group-hover:text-teal-700">
          {course.title}
        </h3>

        {course.summary && (
          <p className="mt-1.5 line-clamp-2 text-[14px] leading-relaxed text-ink-muted">
            {course.summary}
          </p>
        )}

        <div className="mt-3 flex items-center gap-3 text-[12.5px] text-ink-faint">
          <span className="inline-flex items-center gap-1">
            <PlayCircle className="h-3.5 w-3.5" />
            {course.lessonCount} lessons
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {duration(course.totalDurationSeconds)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {course.enrolledPreview.length > 0 && (
              <span className="flex -space-x-1.5">
                {course.enrolledPreview.slice(0, 5).map((student) => (
                  <Avatar
                    key={student.userId}
                    name={student.fullName}
                    src={student.avatarUrl}
                    size="xs"
                    ring
                  />
                ))}
              </span>
            )}
            <span>
              {course.enrollmentCount > 5 && '+'}
              {course.enrollmentCount} Enrolled
            </span>
          </span>
        </div>

        {state && (
          <div className="mt-4">
            <Progress value={state.percentComplete} showLabel animateOnMount />
            <p className="mt-1.5 text-[12px] text-ink-faint">
              {state.lessonsCompleted} of {state.lessonTotal} lessons done
            </p>
          </div>
        )}

        <div className="mt-auto flex items-center gap-2.5 pt-4">
          <Avatar name={course.creator.fullName} src={course.creator.avatarUrl} size="md" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink-muted">
            {course.creator.fullName}
          </span>

          {/* One star and the figure. The full five-star row was repeating in miniature
              what the number already says, and it crowded the line it sat on. */}
          {course.reviewCount > 0 && (
            <span
              className="flex shrink-0 items-center gap-1"
              title={`${(course.averageRating ?? 0).toFixed(1)} from ${course.reviewCount} ${course.reviewCount === 1 ? 'review' : 'reviews'}`}
            >
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              <span className="text-[13px] font-semibold text-ink">
                {(course.averageRating ?? 0).toFixed(1)}
              </span>
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
