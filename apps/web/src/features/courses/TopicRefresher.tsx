import { useEffect, useState } from 'react'
import { CourseRail } from './CourseRail'
import { coursesApi } from '../../api/endpoints'
import { cn } from '../../lib/cn'
import type { CourseListItem } from '../../lib/types'

/**
 * What else there is to take in the subjects this person is already learning.
 *
 * One tab per category they hold an enrolment in, and each tab lists only courses they
 * have *not* enrolled in. Both halves are the point: the old version tabbed on stated
 * interests and fell back to the whole catalogue, so it addressed people as followers of
 * topics they had never picked and offered them courses they were already taking.
 *
 * Nothing to show for someone with no enrolments, so the row removes itself.
 */
export function TopicRefresher() {
  const [topics, setTopics] = useState<string[]>([])
  const [active, setActive] = useState<string | null>(null)
  // Keyed by the topic it answers, so a slow response for one tab cannot land after -
  // and overwrite - a faster one for the tab the reader has since moved to.
  const [loaded, setLoaded] = useState<{ topic: string; items: CourseListItem[] } | null>(null)

  useEffect(() => {
    let live = true
    void coursesApi
      .enrolledCategories()
      .then((list) => {
        if (!live) return
        setTopics(list)
        // Opens on the first topic rather than waiting to be told which.
        setActive(list[0] ?? null)
      })
      .catch(() => live && setTopics([]))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!active) return
    let live = true
    void coursesApi
      .browse({ category: [active], excludeEnrolled: true, pageSize: 10 })
      .then((r) => live && setLoaded({ topic: active, items: r.items }))
      .catch(() => live && setLoaded({ topic: active, items: [] }))
    return () => {
      live = false
    }
  }, [active])

  // Null while the chosen tab's courses are still on their way, which is what the rail
  // reads as "loading".
  const courses = loaded && loaded.topic === active ? loaded.items : null

  if (topics.length === 0) return null

  return (
    <CourseRail
      title="More to learn in your subjects"
      pills={topics.map((topic) => (
        <button
          key={topic}
          onClick={() => setActive(topic)}
          aria-pressed={topic === active}
          className={cn(
            'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition',
            topic === active
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
          )}
        >
          {topic}
        </button>
      ))}
      courses={courses}
      footnote={(course) => `By: ${course.creator.fullName}`}
    />
  )
}
