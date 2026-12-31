import type { CourseSection, Lesson } from './types'

/**
 * One section heading and the lessons filed under it. A null section is the run of
 * ungrouped lessons, which always comes last.
 */
export interface LessonGroup {
  section: CourseSection | null
  lessons: Lesson[]
}

/**
 * Sections and lessons as the curriculum reads top to bottom.
 *
 * The server renumbers `position` across the whole course after any change, so the
 * lessons already arrive in the order a student moves through them and grouping is
 * only ever a question of where the headings fall. A course with no sections comes
 * back as a single unnamed group, so a caller can render it without a special case.
 *
 * Empty sections are kept: a creator who has just added a heading needs to see it to
 * file anything under it.
 */
export function groupLessons(
  sections: CourseSection[],
  lessons: Lesson[],
): LessonGroup[] {
  const ordered = lessons.slice().sort((a, b) => a.position - b.position)
  if (sections.length === 0) return [{ section: null, lessons: ordered }]

  const groups: LessonGroup[] = sections
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((section) => ({
      section,
      lessons: ordered.filter((l) => l.sectionId === section.id),
    }))

  const known = new Set(sections.map((s) => s.id))
  const loose = ordered.filter((l) => !l.sectionId || !known.has(l.sectionId))
  if (loose.length > 0) groups.push({ section: null, lessons: loose })

  return groups
}

/** Total runtime of a run of lessons, in seconds. */
export function groupSeconds(lessons: Lesson[]): number {
  return lessons.reduce((total, l) => total + l.durationSeconds, 0)
}
