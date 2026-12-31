import { useEffect, useState } from 'react'
import {
  ArrowLeft, CheckCircle2, Clock, FileText, MessageSquareWarning, PlayCircle, ShieldCheck, XCircle,
} from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { RichText } from '../../components/ui/RichText'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Textarea } from '../../components/ui/Field'
import { ReviewStatusBadge } from '../../components/ui/ReviewStatusBadge'
import { moderationApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { resolveMedia } from '../../lib/media'
import { LessonVideoModal } from '../../components/LessonVideoModal'
import { toast } from '../../store/toast'
import { useAdminBadges } from '../../store/adminBadges'
import { clock, duration, money, relativeTime } from '../../lib/format'
import { cn } from '../../lib/cn'
import type { CourseReviewStatus, Lesson, ModerationDetail, ModerationQueueItem } from '../../lib/types'



/** The review queue, and the review screen itself. */
export function ModerationPanel() {
  const [queue, setQueue] = useState<ModerationQueueItem[] | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const refreshBadges = useAdminBadges((state) => state.refresh)

  const load = () => {
    void moderationApi.queue().then(setQueue).catch(() => setQueue([]))
  }

  useEffect(load, [])

  if (reviewing) {
    return (
      <ReviewScreen
        courseId={reviewing}
        onDone={() => {
          setReviewing(null)
          load()
          // A decided course has left the queue the nav badge counts.
          void refreshBadges()
        }}
      />
    )
  }

  if (queue === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    )
  }

  if (queue.length === 0) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Nothing waiting"
        description="Courses submitted by creators appear here for review before they reach students."
      />
    )
  }

  return (
    <ul className="space-y-3">
      {queue.map((course) => (
        <li key={course.id} className="card flex flex-wrap items-center gap-5 p-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <ReviewStatusBadge status={course.reviewStatus} />
              <Badge tone="neutral">{course.category}</Badge>
              {course.reviewedBefore && <Badge tone="neutral">Edited after approval</Badge>}
              {course.timesReturned > 0 && (
                <Badge tone="amber">Returned {course.timesReturned}×</Badge>
              )}
            </div>

            <h3 className="mt-2 font-display text-[17px] font-semibold text-ink">{course.title}</h3>

            <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px] text-ink-faint">
              <span className="inline-flex items-center gap-1.5">
                <Avatar name={course.creator.fullName} src={course.creator.avatarUrl} size="xs" />
                {course.creator.fullName}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <PlayCircle className="h-3.5 w-3.5" />
                {course.lessonCount} lessons · {duration(course.totalDurationSeconds)}
              </span>
              <span>{course.isFree ? 'Free' : money(course.price)}</span>
              {course.submittedForReviewAt && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  waiting {relativeTime(course.submittedForReviewAt)}
                </span>
              )}
            </div>
          </div>

          <Button onClick={() => setReviewing(course.id)}>Review</Button>
        </li>
      ))}
    </ul>
  )
}

function ReviewScreen({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [course, setCourse] = useState<ModerationDetail | null>(null)
  const [overall, setOverall] = useState('')
  const [lessonNotes, setLessonNotes] = useState<Record<string, string>>({})
  const [deciding, setDeciding] = useState<CourseReviewStatus | null>(null)
  // Watched in place: sending a reviewer to a raw video tab loses the notes they are writing.
  const [watching, setWatching] = useState<Lesson | null>(null)

  useEffect(() => {
    void moderationApi.detail(courseId).then(setCourse).catch(() => onDone())
    // onDone is stable for this screen's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId])

  const decide = async (decision: CourseReviewStatus) => {
    const notes = Object.entries(lessonNotes)
      .filter(([, body]) => body.trim())
      .map(([lessonId, body]) => ({ lessonId, body: body.trim() }))

    if (decision !== 'Approved' && !overall.trim() && notes.length === 0) {
      toast.error('Say what needs to change, either overall or against a lesson.')
      return
    }

    setDeciding(decision)
    try {
      await moderationApi.decide(courseId, {
        decision,
        note: overall.trim() || undefined,
        lessonNotes: notes,
      })
      toast.success(
        decision === 'Approved'
          ? `${course?.title} is live.`
          : decision === 'Rejected'
            ? 'Course rejected; the creator has your notes.'
            : 'Sent back with your feedback.',
      )
      onDone()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setDeciding(null)
    }
  }

  if (!course) return <Skeleton className="h-96 w-full rounded-2xl" />

  return (
    <>
      <button
        onClick={onDone}
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted transition hover:text-teal-700"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to the queue
      </button>

      {/* What is being reviewed */}
      <section className="card mb-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ReviewStatusBadge status={course.reviewStatus} />
              <Badge tone="neutral">{course.category}</Badge>
              <span className="text-[13px] text-ink-faint">
                {course.isFree ? 'Free' : money(course.price, course.currency)}
              </span>
            </div>
            <h2 className="mt-2 font-display text-[22px] font-semibold tracking-tight text-ink">
              {course.title}
            </h2>
            <div className="mt-2 flex items-center gap-2">
              <Avatar name={course.creator.fullName} src={course.creator.avatarUrl} size="xs" />
              <span className="text-[13px] text-ink-muted">{course.creator.fullName}</span>
            </div>
          </div>
        </div>

        <RichText html={course.description} className="mt-4 text-[14.5px]" />

        {course.prerequisites.length > 0 && (
          <p className="mt-3 text-[13px] text-ink-faint">
            Prerequisites: {course.prerequisites.map((p) => p.text).join(' · ')}
          </p>
        )}
      </section>

      {/* Lesson-by-lesson, each with its own note box */}
      <h3 className="mb-3 font-display text-[16px] font-semibold text-ink">
        Lessons ({course.lessons.length})
      </h3>

      <ol className="mb-5 space-y-3">
        {course.lessons.map((lesson) => (
          <li key={lesson.id} className="card p-5">
            <div className="flex flex-wrap items-start gap-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[13px] font-semibold text-teal-700">
                {lesson.position}
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink">{lesson.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[12.5px] text-ink-faint">
                  <span>{clock(lesson.durationSeconds)}</span>
                  {lesson.isPreview && <Badge tone="amber">Free preview</Badge>}
                  {lesson.videoUrl && (
                    <button
                      type="button"
                      onClick={() => setWatching(lesson)}
                      className="inline-flex items-center gap-1 font-medium text-teal-700 underline-offset-2 hover:underline"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      Watch the video
                    </button>
                  )}
                  {lesson.resources.map((r) => (
                    <a
                      key={r.id}
                      href={resolveMedia(r.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-teal-700 underline-offset-2 hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {r.title}
                    </a>
                  ))}
                </div>

                {lesson.description && (
                  <p className="mt-2.5 whitespace-pre-line text-[14px] leading-relaxed text-ink-muted">
                    {lesson.description}
                  </p>
                )}

                <input
                  value={lessonNotes[lesson.id] ?? ''}
                  onChange={(e) =>
                    setLessonNotes((n) => ({ ...n, [lesson.id]: e.target.value }))
                  }
                  placeholder="Note on this lesson (optional)"
                  aria-label={`Feedback on ${lesson.title}`}
                  className={cn(
                    'field mt-3 h-9 text-[13.5px]',
                    lessonNotes[lesson.id]?.trim() && 'border-amber-400 bg-amber-50/40',
                  )}
                />
              </div>
            </div>
          </li>
        ))}
      </ol>

      {/* Decision */}
      <section className="card p-6">
        <h3 className="font-display text-[16px] font-semibold text-ink">Your decision</h3>
        <p className="mt-1 text-[13.5px] text-ink-muted">
          Approving publishes the course immediately. Anything else keeps it hidden and sends
          the creator your notes.
        </p>

        <div className="mt-4">
          <Textarea
            label="Overall feedback"
            rows={3}
            maxLength={2000}
            placeholder="What stood out, and what needs to change."
            hint="Required unless you are approving."
            value={overall}
            onChange={(e) => setOverall(e.target.value)}
          />
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            variant="danger"
            loading={deciding === 'Rejected'}
            onClick={() => void decide('Rejected')}
            icon={<XCircle className="h-4 w-4" />}
          >
            Reject
          </Button>
          <Button
            variant="secondary"
            loading={deciding === 'ChangesRequested'}
            onClick={() => void decide('ChangesRequested')}
            icon={<MessageSquareWarning className="h-4 w-4" />}
          >
            Request changes
          </Button>
          <Button
            loading={deciding === 'Approved'}
            onClick={() => void decide('Approved')}
            icon={<CheckCircle2 className="h-4 w-4" />}
          >
            Approve and publish
          </Button>
        </div>
      </section>

      {/* Earlier rounds */}
      {course.notes.length > 0 && (
        <section className="mt-4 card p-5">
          <h3 className="mb-3 font-display text-[15px] font-semibold text-ink">Previous feedback</h3>
          <ul className="space-y-2.5">
            {course.notes.map((note) => (
              <li key={note.id} className="text-[13.5px] leading-relaxed">
                {note.lessonTitle && (
                  <span className="mr-1.5 font-semibold text-ink-muted">{note.lessonTitle}:</span>
                )}
                <span className="text-ink-muted">{note.body}</span>
                <span className="ml-1.5 text-[12px] text-ink-faint">
                  — {note.authorName}, {relativeTime(note.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <LessonVideoModal lesson={watching} onClose={() => setWatching(null)} />
    </>
  )
}
