import { Link } from 'react-router-dom'
import { PlayCircle, Star } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Progress } from '../../components/ui/Progress'
import { relativeTime } from '../../lib/format'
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
      {/* Creator avatar at sidebar size, enrolled faces a step below it - the same
          pairing the course cards use, so a row and a card read as the same thing. */}
      <Avatar
        name={item.course.creator.fullName}
        src={item.course.creator.avatarUrl}
        size="sm"
      />

      <div className="min-w-0 flex-1">
        <Link
          to={`/app/courses/${item.course.slug}`}
          onClick={onNavigate}
          className="truncate text-[14.5px] font-medium text-ink underline-offset-2 hover:text-teal-700 hover:underline"
        >
          {item.course.title}
        </Link>
        <p className="mt-0.5 truncate text-[12.5px] text-ink-faint">
          {item.course.creator.fullName}
          {' · '}
          {item.state.lessonsCompleted} of {item.state.lessonTotal} lessons
          {item.lastWatchedAt && ` · watched ${relativeTime(item.lastWatchedAt)}`}
        </p>
      </div>

      {/* Rating first, then who else is here - the same pairing and the same single-star
          treatment the course cards use. */}
      {item.course.reviewCount > 0 && (
        <span className="flex shrink-0 items-center gap-1">
          <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
          <span className="text-[13px] font-semibold text-ink">
            {(item.course.averageRating ?? 0).toFixed(1)}
          </span>
        </span>
      )}

      <span className="flex shrink-0 items-center gap-1.5">
        {item.course.enrolledPreview.length > 0 && (
          <span className="flex -space-x-1.5">
            {item.course.enrolledPreview.slice(0, 5).map((student) => (
              <Avatar
                key={student.userId}
                name={student.fullName}
                src={student.avatarUrl}
                size="xs"
                ring
              />
            ))}
          </span>
        )}
        <span className="text-[12.5px] text-ink-faint">
          {item.course.enrollmentCount > 5 && '+'}
          {item.course.enrollmentCount}
        </span>
      </span>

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
