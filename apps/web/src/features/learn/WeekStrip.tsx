import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { LearningWeek } from '../../lib/types'

/** Monday-first initials. Two of them repeat, which is why the key is the date, not this. */
const INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/**
 * The week in progress, one circle per day.
 *
 * A watched day wears the same filled tick a completed lesson does, and today wears the
 * ring the lesson you are on wears - borrowed deliberately, so the two reinforce each
 * other rather than teaching two vocabularies for "done" and "here".
 */
export function WeekStrip({ week }: { week: LearningWeek }) {
  return (
    <ul className="mt-2.5 flex items-start gap-2">
      {week.days.map((day, index) => (
        <li key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
          <span className="text-[11px] font-semibold text-ink-faint" aria-hidden>
            {INITIALS[index]}
          </span>

          <span
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full',
              day.active
                ? 'bg-teal-600 text-white'
                : day.isToday
                  ? 'bg-teal-600/10 ring-2 ring-teal-600'
                  : 'bg-sunken',
              // Today that has also been watched keeps the tick and gains the ring, so
              // "where I am" is never lost to "what I have done".
              day.active && day.isToday && 'ring-2 ring-teal-600 ring-offset-2 ring-offset-surface',
            )}
          >
            {day.active && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
            <span className="sr-only">
              {new Date(day.date).toLocaleDateString(undefined, { weekday: 'long' })}
              {day.isToday && ' (today)'}
              {day.active ? ' - watched' : ' - nothing watched'}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}
