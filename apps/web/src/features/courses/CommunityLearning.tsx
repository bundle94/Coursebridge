import { useEffect, useState } from 'react'
import { CourseRail } from './CourseRail'
import { coursesApi } from '../../api/endpoints'
import { useAuth } from '../../store/auth'
import type { Trending } from '../../lib/types'

/**
 * What the platform is actually working through.
 *
 * Ranked by how many distinct people watched each course this week, which is the
 * question the heading asks. A quiet week falls back to all-time enrolments, and the
 * wording follows the data rather than the other way round - the server says which
 * figure it gave us, so the row never claims "this week" about an all-time number.
 */
export function CommunityLearning() {
  // A creator is not in the community of learners this row counts. The figures are still
  // worth their while - it is the closest thing the platform offers to a market view -
  // so the row stays and only the claim of membership goes.
  const isLearner = useAuth((s) => s.user?.role) === 'Student'
  const [data, setData] = useState<Trending | null>(null)

  useEffect(() => {
    let live = true
    void coursesApi
      .trending(10)
      .then((r) => live && setData(r))
      .catch(() => live && setData({ items: [], thisWeek: false }))
    return () => {
      live = false
    }
  }, [])

  const weekly = data?.thisWeek ?? false
  const counts = new Map(data?.items.map((i) => [i.course.id, i.learners]))

  return (
    <CourseRail
      title={
        isLearner
          ? weekly
            ? 'See what your community is learning this week'
            : 'See what your community is learning'
          : weekly
            ? 'What the platform is learning this week'
            : 'What the platform is learning'
      }
      courses={data ? data.items.map((i) => i.course) : null}
      footnote={(course) => {
        const n = counts.get(course.id) ?? 0
        const people = `${n} ${n === 1 ? 'person' : 'people'}`
        return weekly ? `${people} learning this week` : `${people} enrolled`
      }}
    />
  )
}
