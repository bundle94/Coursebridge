import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Skeleton } from '../../components/ui/Skeleton'
import { coursesApi } from '../../api/endpoints'
import { money } from '../../lib/format'
import { resolveMedia } from '../../lib/media'
import type { CourseRecommendation } from '../../lib/types'

/**
 * What to look at next, with the reason attached.
 *
 * The reason is the point. A list of courses in a sidebar is an advert; the same list
 * saying "you said you are interested in Engineering" is the platform showing its working,
 * and it is also the only way someone can tell a good suggestion from a random one.
 */
export function RecommendedCourses({ idOrSlug }: { idOrSlug: string }) {
  const [items, setItems] = useState<CourseRecommendation[] | null>(null)

  useEffect(() => {
    let active = true
    setItems(null)
    void coursesApi
      .recommendations(idOrSlug)
      .then((r) => active && setItems(r))
      .catch(() => active && setItems([]))

    return () => {
      active = false
    }
  }, [idOrSlug])

  // Nothing to suggest is a reason to show nothing, not an empty box.
  if (items !== null && items.length === 0) return null

  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="font-display text-[15px] font-semibold text-ink">Recommendations</h3>
      </div>

      {items === null ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : (
        <ul className="space-y-3.5">
          {items.map(({ course, reason }) => (
            <li key={course.id}>
              <Link to={`/app/courses/${course.slug}`} className="group flex gap-3">
                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-sunken">
                  {course.thumbnailUrl ? (
                    <img src={resolveMedia(course.thumbnailUrl)} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                      {course.category.slice(0, 3)}
                    </span>
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium text-ink transition group-hover:text-teal-700">
                    {course.title}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-faint">
                    {course.averageRating != null && (
                      <>
                        {/*<StarRating value={course.averageRating} size="sm" />*/}
                        Rated <span className="tabular-nums">{course.averageRating.toFixed(1)}</span>
                        <span>·</span>
                      </>
                    )}
                    {course.isFree ? 'Free' : money(course.price, course.currency)}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-snug text-ink-faint">{reason}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
