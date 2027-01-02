import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { coursesApi } from '../../api/endpoints'
import { money, shortDate } from '../../lib/format'
import type { CourseRecommendation } from '../../lib/types'

/**
 * New courses worth a look, as a table.
 *
 * Ordering is the server's: the same signals that drive the per-course recommendations,
 * with recency settling the draws. A student who has filled nothing in and enrolled in
 * nothing scores everything equally, so the list is simply the newest first - which is
 * why this renders the same either way and says nothing about why a row is here.
 */
/** Enough to suggest something without turning the dashboard into a catalogue. */
const ROWS = 5

export function NewForYou() {
  const [rows, setRows] = useState<CourseRecommendation[] | null>(null)

  useEffect(() => {
    let current = true
    void coursesApi
      .forYou(ROWS)
      .then((result) => current && setRows(result))
      .catch(() => current && setRows([]))
    return () => {
      current = false
    }
  }, [])

  // Nothing to suggest - every published course is already theirs, or the catalogue is bare.
  if (rows?.length === 0) return null

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-5">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-ink">New for you</h3>
          <p className="mt-0.5 text-[13px] text-ink-faint">
            Fresh in the catalogue, matched to what you are into
          </p>
        </div>
        <Link to="/app/browse" className="text-sm font-medium text-teal-700 hover:underline">
          Browse all
        </Link>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[620px] text-left">
          <thead>
            <tr className="border-y border-line bg-canvas">
              {['Creator', 'Category', 'Name', 'Fee', 'Rating', 'Enrolled'].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows === null
              ? Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="border-b border-dashed border-line last:border-0">
                    <td colSpan={5} className="px-4 py-3.5">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))
              : rows.map(({ course }) => (
                  <tr
                    key={course.id}
                    className="border-b border-dashed border-line transition-colors last:border-0 hover:bg-sunken/60"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={course.creator.fullName}
                          src={course.creator.avatarUrl}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-ink">
                            {course.creator.fullName}
                          </p>
                          <p className="text-[12px] text-ink-faint">{shortDate(course.createdAt)}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <Badge tone="teal">{course.category}</Badge>
                    </td>

                    <td className="px-4 py-3">
                      <Link
                        to={`/app/courses/${course.slug}`}
                        className="text-[14px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
                      >
                        <span className="text-[12.5px]">{course.title}</span>
                      </Link>
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-[12.5px] text-ink-faint">
                        {course.isFree ? 'Free' : money(course.price, course.currency)}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      {course.reviewCount === 0 ? (
                        <span className="text-[13px] text-ink-faint">—</span>
                      ) : (
                        /* One star and the score, as on the browse cards. The five-star
                           row and the review count were both restating the figure beside
                           them, in a column that has little width to spare. */
                        <span
                          className="flex items-center gap-1 whitespace-nowrap"
                          title={`${(course.averageRating ?? 0).toFixed(1)} from ${course.reviewCount} ${course.reviewCount === 1 ? 'review' : 'reviews'}`}
                        >
                          <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                          <span className="text-[12.5px] font-semibold text-ink-muted">
                            {(course.averageRating ?? 0).toFixed(1)}
                          </span>
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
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
                        <span className="text-[12.5px] text-ink-faint">
                          {course.enrollmentCount > 5 && '+'}
                          {course.enrollmentCount}
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
