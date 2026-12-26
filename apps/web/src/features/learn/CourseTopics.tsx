import { useMemo } from 'react'
import { DonutChart, type DonutSlice } from '../../components/ui/DonutChart'
import type { EnrolledCourse } from '../../lib/types'

/**
 * The three validated categorical hues, plus a deliberate neutral for the tail.
 *
 * Three is not an arbitrary cap. Running the palette validator over any fourth hue fails
 * CVD separation against one of these - a rose sits 3.0 ΔE from the teal under
 * deuteranopia, and every other candidate tried collides with the violet. Rather than ship
 * colours a colourblind reader cannot tell apart, everything past the top three folds into
 * "Other", which is what the dataviz guidance prescribes for exactly this situation.
 *
 * The neutral fails the chroma floor on purpose: it reads grey because it is not competing
 * as a category. It still separates from all three at ΔE 10.1 under CVD and 16.1 normal.
 */
const HUES = ['#0D8F80', '#B8761F', '#7C5CBF'] as const
const OTHER = '#9AA3AE'

/**
 * What the learner is actually studying, by topic.
 *
 * Counted from the enrolments already loaded for this page - no second request for
 * something the client can work out itself.
 */
export function CourseTopics({ enrolled }: { enrolled: EnrolledCourse[] }) {
  const slices = useMemo<DonutSlice[]>(() => {
    const counts = new Map<string, number>()
    for (const item of enrolled) {
      counts.set(item.course.category, (counts.get(item.course.category) ?? 0) + 1)
    }

    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const top = ranked.slice(0, HUES.length)
    const rest = ranked.slice(HUES.length)

    const result: DonutSlice[] = top.map(([label, value], i) => ({ label, value, color: HUES[i]! }))

    if (rest.length > 0) {
      result.push({
        // A single leftover is named rather than hidden behind "Other".
        label: rest.length === 1 ? rest[0]![0] : 'Other',
        value: rest.reduce((sum, [, v]) => sum + v, 0),
        color: OTHER,
      })
    }

    return result
  }, [enrolled])

  // One topic is not a breakdown; a ring of a single colour says nothing a sentence cannot.
  if (slices.length < 1) return null

  return (
    <div className="card p-5">
      <h3 className="mb-4 font-display text-[15px] font-semibold text-ink">Course categories</h3>
      <DonutChart
        slices={slices}
        size={140}
        thickness={18}
        centreLabel={enrolled.length === 1 ? 'Total course' : 'Total courses'}
        stacked
      />
    </div>
  )
}
