import { MessageSquareWarning } from 'lucide-react'
import { relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { CourseReviewStatus, ReviewNote } from '../../lib/types'

/**
 * Reviewer feedback shown to a course's creator. Grouped so overall notes read first and
 * per-lesson notes sit with their lesson's name.
 *
 * Whether it shouts depends on the course's *current* status, not on the notes. A note
 * written when changes were requested stops being an outstanding ask the moment the
 * course is approved - leaving the amber panel up after that tells a creator to go and
 * fix something that has already been accepted and published. Past rounds stay reachable
 * behind a quiet summary instead of disappearing.
 */
export function ReviewFeedback({
  notes,
  status,
  className,
}: {
  notes: ReviewNote[]
  /** The course's status now. Feedback is only actionable while it sits with the creator. */
  status: CourseReviewStatus
  className?: string
}) {
  if (notes.length === 0) return null

  const actionable = status === 'ChangesRequested' || status === 'Rejected'

  const latest = notes[0]?.createdAt
  // Everything from the most recent decision, so old rounds do not drown the current ask.
  const current = notes.filter(
    (n) => latest && Math.abs(new Date(n.createdAt).getTime() - new Date(latest).getTime()) < 5000,
  )
  const earlier = notes.filter((n) => !current.includes(n))

  const Note = ({ note }: { note: ReviewNote }) => (
    <li className="flex gap-3">
      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden />
      <div className="min-w-0">
        {note.lessonTitle && (
          <p className="text-[12px] font-semibold uppercase tracking-wide text-amber-700">
            {note.lessonTitle}
          </p>
        )}
        <p className="text-[14px] leading-relaxed text-ink">{note.body}</p>
        <p className="mt-0.5 text-[12px] text-ink-faint">
          {note.authorName} · {relativeTime(note.createdAt)}
        </p>
      </div>
    </li>
  )

  if (!actionable) {
    return (
      <details className={cn('rounded-2xl border border-line bg-canvas px-5 py-3.5', className)}>
        <summary className="flex cursor-pointer items-center gap-2 text-[13.5px] font-medium text-ink-muted">
          <MessageSquareWarning className="h-4 w-4 text-ink-faint" />
          Past reviewer notes ({notes.length})
        </summary>
        <ul className="mt-3 space-y-3">
          {notes.map((note) => (
            <Note key={note.id} note={note} />
          ))}
        </ul>
      </details>
    )
  }

  return (
    <section className={cn('rounded-2xl border border-amber-200 bg-amber-50/60 p-5', className)}>
      <div className="mb-3 flex items-center gap-2">
        <MessageSquareWarning className="h-4 w-4 text-amber-700" />
        <h3 className="font-display text-[15px] font-semibold text-ink">Reviewer feedback</h3>
      </div>

      <ul className="space-y-3">
        {current.map((note) => (
          <Note key={note.id} note={note} />
        ))}
      </ul>

      {earlier.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-[13px] font-medium text-amber-800">
            Earlier rounds ({earlier.length})
          </summary>
          <ul className="mt-3 space-y-3 opacity-70">
            {earlier.map((note) => (
              <Note key={note.id} note={note} />
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
