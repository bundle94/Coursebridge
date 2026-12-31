import { useEffect, useState } from 'react'
import { CourseRail } from './CourseRail'
import { coursesApi } from '../../api/endpoints'
import { useAuth } from '../../store/auth'
import type { CourseListItem } from '../../lib/types'

/**
 * Personalised row at the top of the catalogue, from the same ranking that powers
 * "New for you" and the between-lesson promos - interests, the categories you already
 * study, and recency, with anything you are enrolled in and your own courses removed.
 *
 * Students only. The ranking is built from a learner profile a creator account cannot
 * have, so for them it was addressing somebody who does not exist - "Top picks for Lena"
 * on courses Lena cannot enrol in.
 */
export function TopPicks() {
  const user = useAuth((s) => s.user)
  const isStudent = user?.role === 'Student'
  const [picks, setPicks] = useState<CourseListItem[] | null>(null)

  useEffect(() => {
    if (!isStudent) return
    let active = true
    void coursesApi
      .forYou(10)
      .then((r) => active && setPicks(r.map((entry) => entry.course)))
      .catch(() => active && setPicks([]))
    return () => {
      active = false
    }
  }, [isStudent])

  const firstName = user?.fullName.split(' ')[0]

  if (!isStudent) return null

  return (
    <CourseRail
      title={firstName ? `Top picks for ${firstName}` : 'Top picks for you'}
      courses={picks}
      footnote={(course) => `By: ${course.creator.fullName}`}
    />
  )
}
