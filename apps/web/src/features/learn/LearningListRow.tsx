import { Link } from 'react-router-dom'
import { PlayCircle } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { CoverArt, PlayBadge } from '../../components/CourseCard'
import { Button } from '../../components/ui/Button'
import { Progress } from '../../components/ui/Progress'
import { duration, relativeTime } from '../../lib/format'
import type { EnrolledCourse } from '../../lib/types'

/** One enrolment as a compact row. Shared by the My learning list and the overview drawer. */
export function LearningListRow({
  item,
  onNavigate,
}: {
  item: EnrolledCourse
  /** Called when a link in the row is followed - the drawer uses it to close itself. */
  onNavigate?: () => void
}) {
  const done = item.state.percentComplete === 100

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0">
      {/*
        The course first, the person second. A row of identical creator avatars told you
        very little; the cover is what someone recognises a course by, and the creator
        still rides on it.

        Padding on the right and bottom of the wrapper, not negative offsets on the
        avatar: the badge overhangs the artwork while staying inside the row's own box,
        so it cannot be clipped by the list or collide with the text beside it.
      */}
      <div className="relative shrink-0 pb-1.5 pr-1.5">
        <div className="relative h-14 w-24 overflow-hidden rounded-lg border border-line">
          <CoverArt
            title={item.course.title}
            category={item.course.category}
            src={item.course.thumbnailUrl}
            compact
          />
          <PlayBadge size="xs" />
        </div>

        {/*
          Positioned by a wrapper, not by a class on the Avatar: Avatar hard-codes
          `relative`, and cn() here is plain clsx with no tailwind-merge, so an
          `absolute` passed in loses to it on stylesheet order and the badge quietly
          stays in the flow.
        */}
        <span className="absolute bottom-0 right-0">
          <Avatar
            name={item.course.creator.fullName}
            src={item.course.creator.avatarUrl}
            size="xs"
            ring
          />
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <Link
          to={`/app/courses/${item.course.slug}`}
          onClick={onNavigate}
          className="truncate text-[14.5px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
        >
          {item.course.title}
        </Link>

        {/*
          What to do next, not who else is here. A rating and a row of other students'
          faces help somebody decide whether to enrol; on a list of courses already paid
          for they were taking the widest part of the row and answering nothing.
        */}
        {done ? (
          <p className="mt-0.5 truncate text-[12.5px] text-ink-faint">
            {item.course.creator.fullName}
            {/* Finished is the fact that matters here; "watched 3 weeks ago" and a full
                bar are both saying the same thing a third time. */}
            {item.state.completedAt && ` · finished ${relativeTime(item.state.completedAt)}`}
          </p>
        ) : (
          <>
            <p className="mt-0.5 truncate text-[13px] text-ink-muted">
              {item.nextLessonTitle ? (
                <>
                  <span className="text-ink-faint">Next:</span> {item.nextLessonTitle}
                </>
              ) : (
                item.course.creator.fullName
              )}
            </p>
            <p className="mt-0.5 truncate text-[12.5px] text-ink-faint">
              {item.state.lessonsCompleted} of {item.state.lessonTotal} lessons
              {item.remainingSeconds > 0 && ` · ${duration(item.remainingSeconds)} left`}
              {item.lastWatchedAt && ` · watched ${relativeTime(item.lastWatchedAt)}`}
            </p>
          </>
        )}
      </div>

      <div className="w-32 shrink-0">
        <Progress value={item.state.percentComplete} showLabel />
      </div>

      {done ? (
        <span className="shrink-0 text-[12.5px] font-medium text-teal-700">Complete</span>
      ) : item.state.nextLessonId ? (
        <Link
          to={`/app/courses/${item.course.id}/learn/${item.state.nextLessonId}`}
          onClick={onNavigate}
          className="shrink-0"
        >
          <Button variant="secondary" size="sm" icon={<PlayCircle className="h-3.5 w-3.5" />}>
            {item.state.lessonsCompleted > 0 ? 'Resume' : 'Start'}
          </Button>
        </Link>
      ) : null}
    </li>
  )
}
