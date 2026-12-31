import { Link } from 'react-router-dom'
import { Skeleton } from '../../components/ui/Skeleton'
import { money } from '../../lib/format'
import { resolveMedia } from '../../lib/media'
import type { CourseListItem } from '../../lib/types'

/**
 * The creator's five biggest courses, ranked by enrolments.
 *
 * Enrolments rather than revenue, because a free course that reached four hundred people
 * is not out-performed by a paid one that reached three - and revenue is shown on the row
 * anyway, so nothing is hidden by the choice of sort.
 *
 * Derived from the course list the page already loaded. A separate endpoint would be a
 * second round trip to re-rank data that is sitting in state.
 */
export function TopPerformingCourses({ courses }: { courses: CourseListItem[] | null }) {
  if (courses === null) {
    return (
      <div className="card p-5">
        <h3 className="mb-3 font-display text-[15px] font-semibold text-ink">Top performing</h3>
        <div className="space-y-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    )
  }

  // A ranking needs something to rank. One course, or none with a single enrolment
  // between them, is a list that tells the creator nothing they cannot already see.
  const ranked = courses
    .filter((c) => c.enrollmentCount > 0)
    .sort((a, b) => b.enrollmentCount - a.enrollmentCount)
    .slice(0, 5)

  if (ranked.length === 0) return null

  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="font-display text-[15px] font-semibold text-ink">Top performing</h3>
      </div>

      <ul className="space-y-3.5">
        {ranked.map((course, i) => (
          <li key={course.id}>
            <Link to={`/app/studio/courses/${course.id}`} className="group flex gap-3">
              <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-sunken">
                {course.thumbnailUrl ? (
                  <img src={resolveMedia(course.thumbnailUrl)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                    {course.category.slice(0, 3)}
                  </span>
                )}
                {/* The rank, on the artwork rather than in its own column - five rows do
                    not need a gutter spent on five single digits. */}
                <span className="absolute left-0 top-0 flex h-4 w-4 items-center justify-center rounded-br-lg bg-stage-900/70 text-[10px] font-bold text-white">
                  {i + 1}
                </span>
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-ink transition group-hover:text-teal-700">
                  {course.title}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-faint">
                  <span className="tabular-nums">{course.enrollmentCount}</span>
                  {course.enrollmentCount === 1 ? 'student' : 'students'}
                  <span>·</span>
                  {course.isFree
                    ? 'Free'
                    : money(course.price * course.enrollmentCount, course.currency)}
                </span>
                {course.averageRating != null && (
                  <span className="mt-1 block text-[11.5px] leading-snug text-ink-faint">
                    Rated {course.averageRating.toFixed(1)} by {course.reviewCount}{' '}
                    {course.reviewCount === 1 ? 'student' : 'students'}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
