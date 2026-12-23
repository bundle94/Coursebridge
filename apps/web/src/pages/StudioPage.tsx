import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookPlus, PlayCircle, Radio, Users } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { ReviewStatusBadge } from '../components/ui/ReviewStatusBadge'
import { EmptyState } from '../components/ui/EmptyState'
import { CourseCardSkeleton } from '../components/ui/Skeleton'
import { coursesApi } from '../api/endpoints'
import { useAuth } from '../store/auth'
import { duration, money } from '../lib/format'
import type { CourseListItem } from '../lib/types'

export function StudioPage() {
  const { can } = useAuth()
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)

  useEffect(() => {
    void coursesApi.mine().then(setCourses).catch(() => setCourses([]))
  }, [])

  const published = (courses ?? []).filter((c) => c.isPublished)
  const inReview = (courses ?? []).filter((c) => c.reviewStatus === 'PendingReview').length
  const totalStudents = (courses ?? []).reduce((acc, c) => acc + c.enrollmentCount, 0)
  const revenue = (courses ?? []).reduce((acc, c) => acc + c.price * c.enrollmentCount, 0)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Creator studio"
        title="Your courses"
        description="Build the lessons, attach the videos and worksheets, then publish when it is ready."
        actions={
          <Link to="/app/studio/courses/new">
            <Button icon={<BookPlus className="h-4 w-4" />}>New course</Button>
          </Link>
        }
      />

      <div className="mb-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Courses"
          value={(courses?.length ?? 0).toString()}
          hint={
            inReview > 0
              ? `${published.length} published · ${inReview} in review`
              : `${published.length} published`
          }
        />
        <Tile label="Students" value={totalStudents.toString()} hint="total enrolments" />
        <Tile label="Revenue" value={money(revenue)} hint="gross, all time" />
        <Tile
          label="Live classes"
          value={can('HostLiveClass') ? 'Enabled' : 'Pro only'}
          hint={can('HostLiveClass') ? 'host any time' : 'upgrade to host'}
        />
      </div>

      {courses === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <CourseCardSkeleton key={i} />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<BookPlus className="h-5 w-5" />}
          title="No courses yet"
          description="A course needs a title, a description and at least one lesson. You can save a draft and come back to it."
          action={
            <Link to="/app/studio/courses/new">
              <Button>Create your first course</Button>
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                to={`/app/studio/courses/${course.id}`}
                className="card flex flex-wrap items-center gap-5 p-5 transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ReviewStatusBadge status={course.reviewStatus} isPublished={course.isPublished} />
                    <Badge tone="neutral">{course.category}</Badge>
                    {!course.isFree && (
                      <span className="text-[12.5px] font-semibold text-ink-muted">
                        {money(course.price, course.currency)}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 font-display text-[17px] font-semibold text-ink">
                    {course.title}
                  </h3>

                  {course.summary && (
                    <p className="mt-1 line-clamp-1 text-[14px] text-ink-muted">{course.summary}</p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[13px] text-ink-faint">
                    <span className="inline-flex items-center gap-1.5">
                      <PlayCircle className="h-3.5 w-3.5" />
                      {course.lessonCount} lessons · {duration(course.totalDurationSeconds)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" />
                      {course.enrollmentCount} enrolled
                    </span>
                  </div>
                </div>

                <Button variant="secondary" size="sm">
                  Edit
                </Button>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {!can('HostLiveClass') && (
        <div className="mt-7 flex flex-wrap items-center gap-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-5">
          <Radio className="h-5 w-5 shrink-0 text-teal-700" />
          <p className="min-w-0 flex-1 text-[14px] leading-relaxed text-teal-900">
            <span className="font-semibold">Hosting live classes is part of Pro.</span> Run group
            sessions for your students in the browser, with screen sharing and a text side-channel.
          </p>
          <Link to="/billing">
            <Button size="sm">See plans</Button>
          </Link>
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="card p-4">
      <p className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-1.5 font-display text-[22px] font-semibold tracking-tight text-ink">{value}</p>
      <p className="text-[12.5px] text-ink-faint">{hint}</p>
    </div>
  )
}
